# Infinity OS: запуск графического сеанса на tty1.
# Пользовательская оболочка — zsh, поэтому .bash_profile не читается:
# автозапуск должен быть здесь. Логика та же, что была в .bash_profile.
if [ "$(tty)" = "/dev/tty1" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
    exec /usr/local/bin/infinity-domicile-session
fi
