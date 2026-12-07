# Ключи расширений Infinity OS (P4-6)

Формат подписи зафиксирован заранее, проверка включается с появлением
магазина расширений. Пока магазина нет, архив без подписи ставится в режиме
**sideload**: установщик возвращает `requires_confirm` и требует явного
подтверждения пользователя.

## Формат

- Архив: обычный `zip` с `extension.json` внутри.
- Подпись: detached-файл `<id>.minisig` в формате `minisign`/`signify`.
- Публичный ключ: `keys/<id>.pub` (для конкретного расширения) или
  `keys/infinityos.pub` (общий ключ образа).

Подпись создаётся офлайн:

```sh
minisign -Sm my-extension.zip -s ~/.minisign/infinityos.key
# появится my-extension.zip.minisig — переименовать в <id>.minisig
```

Проверка выполняется без сети: `minisign -Vm archive.zip -x id.minisig -p keys/<id>.pub`.

## Правила

1. Подмена архива после подписи → `bad_signature`, установка отклоняется.
2. Понижение версии (`downgrade`) → отказ: сравниваются semver-тройки
   установленной и новой версии.
3. Локальный revocation-список: `~/.local/share/infinityos/extensions_revoked.json`
   (или `POST /api/extensions/revoke` с `{id, key, reason}`). Отозванный `id`
   или ключ блокирует установку.
4. `INFINITY_EXT_SIDELOAD=0` выключает установку без подписи (для будущего
   магазина).
