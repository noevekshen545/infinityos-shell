[ -f ~/.bashrc ] && . ~/.bashrc

# tty1 — графический сеанс. Запуск и автозапуск живут в
# /usr/local/bin/infinity-domicile-session: даже если настройки Domicile не применились,
# сеанс поднимется, а диагностика попадёт в /tmp/infinityos-session.log.
if [ "$(tty)" = "/dev/tty1" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
    exec /usr/local/bin/infinity-domicile-session
fi
