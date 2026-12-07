"""Шина событий оболочки для SSE `/api/events`.

Потребители (панель, поповеры) подписываются на события и обновляются по
ним, а HTTP-опрос остаётся редким fallback. Очередь подписчика
неблокирующая: медленный или зависший WebView теряет старые события, но не
тормозит ни композитор, ни сервер.

`publish(kind, data)` принимает готовое значение **или** callable. Callable
вызывается только когда событие реально уходит (есть подписчики и прошёл
троттлинг), поэтому тяжёлый снимок окон не собирается на каждое событие
перетаскивания окна.

Модуль намеренно не импортирует ничего из пакета: его можно безопасно
подключать из `core` (события окон) и `server` (SSE-обработчик).
"""
import json
import queue
import threading
import time

# Сколько сообщений держать на одного подписчика. Панель обрабатывает их
# мгновенно; очередь нужна только на всплеск (drag окна шлёт десятки
# событий). Переполнение выкидывает самое старое сообщение.
CAPACITY = 64

# Минимальный интервал между отправками одного типа, секунды. События окон
# приходят пачками (перетаскивание, смена размера); без троттлинга панель
# перерисовывалась бы десятки раз в секунду.
THROTTLE = {"clients": 0.25, "workspaces": 0.2}

# Как часто поток-флашер проверяет отложенные события.
FLUSH_INTERVAL = 0.05

_lock = threading.RLock()
_subs = set()
_last = {}
_pending = {}
_thread = None
_wake = threading.Event()


class Subscription:
    """Очередь одного SSE-клиента."""

    __slots__ = ("queue", "closed")

    def __init__(self, capacity=CAPACITY):
        self.queue = queue.Queue(maxsize=capacity)
        self.closed = False

    def push(self, item):
        if self.closed:
            return
        try:
            self.queue.put_nowait(item)
            return
        except queue.Full:
            pass
        # Догоняем: жертвуем самым старым событием, новое важнее.
        try:
            self.queue.get_nowait()
        except queue.Empty:
            pass
        try:
            self.queue.put_nowait(item)
        except queue.Full:
            pass

    def get(self, timeout):
        """Блокируется до события/закрытия. None — таймаут или закрытие."""
        try:
            return self.queue.get(timeout=timeout)
        except queue.Empty:
            return None

    def close(self):
        self.closed = True
        # Разбудить обработчик, который ждёт get().
        try:
            self.queue.put_nowait(None)
        except queue.Full:
            pass


def _deliver(kind, data):
    """Рассылает одно событие всем подписчикам (вне `_lock`)."""
    try:
        value = data() if callable(data) else data
    except Exception:
        return
    if value is None:
        return
    try:
        payload = json.dumps(value, ensure_ascii=False,
                             separators=(",", ":"))
    except (TypeError, ValueError):
        return
    with _lock:
        subs = list(_subs)
    for sub in subs:
        sub.push((kind, payload))


def _flush_loop():
    global _thread
    while True:
        _wake.wait(FLUSH_INTERVAL)
        _wake.clear()
        now = time.monotonic()
        batch = []
        with _lock:
            if not _subs:
                _pending.clear()
                _thread = None
                return
            for kind, data in list(_pending.items()):
                interval = THROTTLE.get(kind, 0.0)
                if interval and now - _last.get(kind, 0.0) < interval:
                    continue
                batch.append((kind, data))
                del _pending[kind]
                _last[kind] = now
        for kind, data in batch:
            _deliver(kind, data)


def _ensure_thread():
    global _thread
    with _lock:
        if _thread is not None and _thread.is_alive():
            return
        _thread = threading.Thread(target=_flush_loop, name="infinity-events",
                                   daemon=True)
        _thread.start()


def subscribe():
    """Новый подписчик. Сразу получает `hello` — сигнал снять снимок."""
    sub = Subscription()
    with _lock:
        _subs.add(sub)
    _wake.set()
    _ensure_thread()
    sub.push(("hello", "{}"))
    return sub


def unsubscribe(sub):
    if sub is None:
        return
    with _lock:
        _subs.discard(sub)
    _wake.set()
    sub.close()
    # A10: после обрыва SSE не держим накопленные события в очереди.
    while True:
        try:
            sub.queue.get_nowait()
        except queue.Empty:
            break
        except Exception:
            break


def publish(kind, data=None):
    """Публикует событие `kind` с данными `data`.

    Без подписчиков работа не выполняется вообще. Если тип троттлится и
    предыдущая отправка была слишком недавно, значение запоминается и
    уйдёт из фонового потока последним (склейка).
    """
    if not kind:
        return
    with _lock:
        if not _subs:
            return
        interval = THROTTLE.get(kind, 0.0)
        now = time.monotonic()
        if interval and now - _last.get(kind, 0.0) < interval:
            _pending[kind] = data
            return
        _last[kind] = now
    _ensure_thread()
    _deliver(kind, data)


def subscriber_count():
    with _lock:
        return len(_subs)
