/* InfinityOS companion helper: offline Arch/InfinityOS manual, macros and /help. */
(() => {
  "use strict";

  const SETTINGS_KEY = "infinityos.domicile.settings.v2";

  const S = {
    shortcuts: [
      ["Win+Space", "Лаунчер приложений"],
      ["Win+K", "Шпаргалка по всем сочетаниям"],
      ["Win+Shift+W", "Быстрый выбор обоев"],
      ["Win+Shift+C", "Центр кастомизации"],
      ["Win+N", "Уведомления"],
      ["Win+L", "Заблокировать сеанс"],
      ["Win+T", "Включить/выключить тайлинг"],
      ["Win+Tab", "Обзор окон"],
      ["Win+Q", "Закрыть активное окно"],
      ["Win+F", "Развернуть окно"],
      ["Win+M", "Свернуть окно"],
      ["Win+1…9", "Переключить рабочий стол"],
      ["Win+Shift+1…9", "Перенести окно на рабочий стол"],
      ["Alt+Shift", "Сменить раскладку"],
      ["Print", "Снимок экрана"],
      ["Shift+Print", "Снимок области"],
      ["Win+Shift+R", "Запись экрана"],
      ["Win+Return", "Терминал"],
      ["Win+Shift+K", "Экранная клавиатура"],
      ["Win+Shift+N", "Быстрая заметка"],
      ["Win+Shift+O", "Заметки"],
      ["Win+Shift+A", "IAGENT"],
      ["Win+Shift+S", "Прочитать выделенное"],
      ["Win+Shift+D", "Голосовой ввод"],
    ],
    tools: [
      ["infinityos-diagnose", "собрать диагностику GPU, сеанса и журналов"],
      ["infinityos-optimizer status", "состояние памяти, zram, кешей и сервисов"],
      ["infinityos-optimizer clean --preview", "показать, что можно безопасно очистить"],
      ["infinityos-service devices", "список дисков и разделов в JSON"],
      ["infinityos-rescue-shell", "аварийная консоль восстановления"],
      ["journalctl -b -p err --no-pager", "ошибки текущей загрузки"],
      ["journalctl --user -b -p err", "ошибки пользовательского сеанса"],
      ["systemctl --user --failed", "упавшие пользовательские сервисы"],
      ["systemctl --failed", "упавшие системные сервисы"],
      ["nmcli device wifi list", "список Wi-Fi сетей"],
      ["nmcli device status", "состояние сетевых устройств"],
      ["wpctl status", "аудиоустройства PipeWire"],
      ["pavucontrol", "графический микшер"],
      ["bluetoothctl", "управление Bluetooth"],
      ["fwupdmgr get-updates", "обновления прошивок"],
      ["pacman -Syu", "обновить систему"],
      ["pacman -Ss имя", "найти пакет"],
      ["pacman -Qo /путь/файл", "узнать, какому пакету принадлежит файл"],
      ["timeshift --list", "точки восстановления"],
      ["gocryptfs", "зашифрованные папки"],
      ["compsize", "размер btrfs-сжатия"],
    ],
    problems: [
      ["чёрный экран / не стартует Domicile", "Загрузитесь с пунктом CPU graphics или добавьте domicile.software=1 в параметры ядра. Проверьте journalctl -b -p err и /tmp/domicile-session.log. Для старых AMD SI/CIK используйте radeon.si_support=1 radeon.cik_support=1 amdgpu.si_support=0 amdgpu.cik_support=0."],
      ["тормозит рабочий стол", "Включите Lite-режим (infinityos.lite=1), отключите blur/анимации в настройках, проверьте GPU: infinityos-diagnose. На старых GPU поможет DOMICILE_SOFTWARE_COMPOSITING=yes."],
      ["нет звука", "Проверьте wpctl status, pactl list short sinks, громкость и mute. Перезапустите pipewire: systemctl --user restart pipewire pipewire-pulse wireplumber. Убедитесь, что выбрано правильное устройство в pavucontrol."],
      ["не работает Wi-Fi", "nmcli device status, nmcli radio wifi on, nmcli device wifi list. Для скрытой сети: nmcli device wifi connect \"SSID\" password \"пароль\". Проверьте rfkill list."],
      ["не работает Bluetooth", "systemctl status bluetooth, bluetoothctl power on, scan on, pair MAC, connect MAC. Проверьте rfkill list bluetooth."],
      ["не печатает принтер", "systemctl status cups, откройте http://localhost:631, добавьте принтер. Проверьте lpstat -p -d и очередь: cancel -a."],
      ["закончилось место", "df -h, infinityos-optimizer status, очистите кеш pacman: pacman -Sc. Timeshift-снимки: timeshift --list. Не удаляйте разделы с данными."],
      ["не устанавливается пакет", "pacman -Syu, проверьте свободное место и интернет. Ошибка подписи: pacman-key --refresh-keys. Конфликт файлов: pacman -Qo /путь/файл."],
      ["слетела загрузка", "Загрузитесь с ISO, смонтируйте корень, проверьте efibootmgr -v, grub-install, mkinitcpio -P. Для btrfs проверьте btrfs check --readonly."],
      ["забыл пароль", "Загрузитесь в rescue, смонтируйте корень, chroot, passwd пользователя. Для шифрованного диска сначала откройте cryptsetup."],
    ],
    arch: [
      ["Обновление системы", "sudo pacman -Syu. Не используйте -Sy без -u: частичное обновление часто ломает зависимости. Перед крупным обновлением сделайте снимок Timeshift или btrfs."],
      ["Поиск и установка пакетов", "pacman -Ss запрос — поиск; sudo pacman -S пакет — установка; pacman -Si пакет — сведения; pacman -Qs запрос — поиск среди установленных."],
      ["Удаление пакетов", "sudo pacman -Rns пакет — удалить пакет, зависимости и осиротевшие конфиги. pacman -Rsc пакет — удалить вместе с зависимыми пакетами, применяйте осторожно."],
      ["AUR и yay/paru", "AUR не входит в официальные репозитории. Установите yay или paru, затем yay -S имя. Проверяйте PKGBUILD перед сборкой. Для обновления AUR: yay -Sua."],
      ["Ошибка ключей pacman", "sudo pacman-key --init; sudo pacman-key --populate archlinux; sudo pacman-key --refresh-keys. Ошибка 'invalid or corrupted package' часто лечит очистка кеша: sudo pacman -Sc."],
      ["Зеркала pacman", "reflector --country Russia --latest 10 --sort rate --save /etc/pacman.d/mirrorlist. Или выберите зеркала через reflector --verbose. После смены зеркал выполните sudo pacman -Syyu."],
      ["Кеш pacman и место", "pacman -Sc удаляет устаревшие пакеты; paccache -r оставляет 3 версии; paccache -rk1 оставляет одну. df -h, du -sh ~/.cache, ncdu / — найти тяжёлые каталоги."],
      ["Осиротевшие пакеты", "pacman -Qtdq | sudo pacman -Rns - удаляет пакеты, которые больше никому не нужны. Сначала проверьте список: pacman -Qtdq."],
      ["Журналы и ошибки", "journalctl -b -p err --no-pager — ошибки загрузки; journalctl -xe — контекст последних ошибок; dmesg -T — сообщения ядра; journalctl --user -b -p err — ошибки сеанса."],
      ["Systemd сервисы", "systemctl status имя; systemctl --failed; systemctl restart имя; systemctl --user --failed; systemctl enable --now имя. Для логов: journalctl -u имя -b."],
      ["GRUB", "sudo grub-mkconfig -o /boot/grub/grub.cfg обновляет меню. Для EFI: sudo grub-install --target=x86_64-efi --efi-directory=/boot --bootloader-id=GRUB. Проверьте efibootmgr -v."],
      ["initramfs", "sudo mkinitcpio -P пересобирает все initramfs. Это нужно после смены ядра, драйверов, mkinitcpio.conf, шифрования или btrfs."],
      ["Ядро и linux-lts", "uname -r — текущее ядро; pacman -Q linux linux-lts — установленные версии. Для запасного ядра: sudo pacman -S linux-lts linux-lts-headers, затем mkinitcpio -P."],
      ["fstab и монтирование", "blkid — UUID; mount -a — проверить fstab; genfstab -U /mnt >> /mnt/etc/fstab — при установке из live-среды. Ошибка в fstab может привести к emergency shell."],
      ["Btrfs", "btrfs filesystem df /; btrfs filesystem usage /; btrfs scrub start /; btrfs check --readonly /dev/...; compsize / — сжатие. Не запускайте btrfs check --repair без резервной копии."],
      ["Timeshift", "timeshift --list — снимки; sudo timeshift --create --comments \"before update\"; восстановление лучше из live-среды. Для btrfs Timeshift использует subvolume snapshots."],
      ["Сеть", "ip a; nmcli device status; nmcli connection show; ping -c 3 1.1.1.1; resolvectl status; nmcli connection up \"имя\". Если ping по IP работает, а сайты нет — проверьте DNS."],
      ["Wi-Fi", "nmcli radio wifi on; nmcli device wifi list; nmcli device wifi connect \"SSID\" password \"пароль\"; rfkill list; nmcli device status. Для скрытой сети добавьте hidden yes."],
      ["Bluetooth", "systemctl status bluetooth; bluetoothctl power on; bluetoothctl scan on; bluetoothctl pair MAC; bluetoothctl connect MAC; bluetoothctl trust MAC. Проверьте rfkill list bluetooth."],
      ["Звук PipeWire", "wpctl status; pactl list short sinks; pavucontrol. Перезапуск: systemctl --user restart pipewire pipewire-pulse wireplumber. Проверьте mute и профиль устройства."],
      ["GPU и драйверы", "lspci -k | grep -A3 VGA; glxinfo -B; vulkaninfo --summary; pacman -Qs mesa; pacman -Qs vulkan. Для AMD: mesa, vulkan-radeon, libva-mesa-driver."],
      ["AMD SI/CIK", "Для старых AMD используйте radeon: radeon.si_support=1 radeon.cik_support=1 amdgpu.si_support=0 amdgpu.cik_support=0. Проверьте dmesg | grep -i radeon и не ставьте amdgpu для SI/CIK."],
      ["NVIDIA", "Установите nvidia, nvidia-utils, nvidia-settings. Добавьте nvidia_drm.modeset=1 в параметры ядра и выполните sudo mkinitcpio -P. Проверьте nvidia-smi и journalctl -b -p err."],
      ["Принтер CUPS", "systemctl status cups; откройте http://localhost:631; lpstat -p -d; lpstat -o; cancel -a. Для HP может понадобиться hplip, для Brother — драйверы AUR."],
      ["Локали и время", "localectl status; localectl set-locale LANG=ru_RU.UTF-8; locale-gen; timedatectl; timedatectl set-timezone Europe/Moscow; timedatectl set-ntp true."],
      ["Пользователи и группы", "passwd пользователь; usermod -aG wheel,audio,video,network,storage пользователь; groups пользователь; id. Группа wheel должна быть разрешена в sudoers."],
      ["Права и владельцы", "chown -R пользователь:пользователь каталог; chmod -R u+rwX каталог; getfacl; setfacl. Не делайте chmod -R 777 для системных каталогов."],
      ["Какому пакету принадлежит файл", "pacman -Qo /usr/bin/имя; pacman -Ql пакет — список файлов; pacman -Qkk пакет — проверка целостности; pacman -Fy — обновить базу файлов."],
      ["Восстановление загрузки", "Загрузитесь с ISO, смонтируйте корень в /mnt, arch-chroot /mnt, проверьте efibootmgr -v, mkinitcpio -P, grub-mkconfig. Для btrfs сначала проверьте subvolumes и fstab."],
      ["Снимки btrfs", "btrfs subvolume snapshot -r / /.snapshots/$(date +%F); btrfs subvolume list /; btrfs subvolume delete путь. Timeshift удобнее для автоматических снимков."],
      ["Логи Domicile", "journalctl --user -b --no-pager | grep -i domicile; cat /tmp/domicile-session.log; infinityos-diagnose. При падении сеанса проверьте GPU и compositor."],
      ["Проверка диска", "smartctl -a /dev/sdX; nvme smart-log /dev/nvme0; fsck -f /dev/sdX — только для unmounted раздела; btrfs check --readonly. Не проверяйте смонтированный ext4 через fsck."],
      ["Пакеты и зависимости", "pacman -Qi пакет; pactree пакет; pacman -Qdtq; pacman -Dk; checkdepends. Для конфликтов используйте pacman -Qo и pacman -Ql."],
      ["Безопасность обновлений", "Читайте вывод pacman перед подтверждением. Не обновляйте частично. Для критичных систем сначала Timeshift. После обновления ядра перезагрузитесь и проверьте dmesg."],
    ],
    infinity: [
      ["Диагностика InfinityOS", "infinityos-diagnose собирает сведения о GPU, сеансе, ядре, журналах и окружении. Запускайте первым при чёрном экране, лагах, проблемах с GPU или Domicile."],
      ["Оптимизатор", "infinityos-optimizer status показывает память, zram, кеши и сервисы. infinityos-optimizer clean --preview показывает безопасные очистки; применяйте только после проверки."],
      ["Сервисные команды", "infinityos-service devices — диски и разделы в JSON; infinityos-rescue-shell — аварийная консоль; infinityos-settings — настройки, если доступны в сборке."],
      ["Lite-режим", "Добавьте infinityos.lite=1 в параметры ядра. Отключаются тяжёлые эффекты и лишние анимации. Также можно отключить blur и анимации в Центре кастомизации."],
      ["Софтверный рендеринг", "Если GPU не тянет, добавьте domicile.software=1 в параметры ядра или запустите сеанс с DOMICILE_SOFTWARE_COMPOSITING=yes. Это медленнее, но помогает на старых GPU."],
      ["AMD SI/CIK", "Для старых AMD нужен radeon, а не amdgpu: radeon.si_support=1 radeon.cik_support=1 amdgpu.si_support=0 amdgpu.cik_support=0. Проверьте dmesg | grep -i radeon."],
      ["NVIDIA", "Для NVIDIA добавьте nvidia_drm.modeset=1, установите nvidia и nvidia-utils, выполните mkinitcpio -P. Проверьте nvidia-smi и journalctl -b -p err."],
      ["Параметры загрузки", "В меню GRUB/systemd-boot доступны обычная загрузка, LTS-ядро и CPU graphics. CPU graphics использует программный рендеринг и помогает, если GPU-драйвер сломан."],
      ["Журнал сеанса", "Проверьте /tmp/domicile-session.log, journalctl --user -b -p err и journalctl -b -p err. Ошибки Domicile обычно видны в пользовательском журнале."],
      ["Настройки оболочки", "Win+Shift+C или Центр кастомизации. Там меняются тема, обои, панель, док, окна, тайлинг, рабочие столы, виджеты, компаньон и макросы."],
      ["Обои", "Win+Shift+W открывает быстрый выбор обоев. В настройках можно выбрать встроенные обои, свою картинку или папку со слайдшоу."],
      ["Тайлинг", "Win+T включает и выключает тайлинг. В Minimal он не включается автоматически. Правила приложений и отступы настраиваются в Центре кастомизации."],
      ["Рабочий стол и файлы", "Файлы и папки лежат в ~/Desktop. Правый клик по столу: создать папку/файл, вставить, сортировка, размер значков, терминал, настройки, свойства."],
      ["Компаньон LUMEN", "Включается в Настройки → Компаньон. На рабочем столе видны только существа; настройки LUMEN остаются во вкладке «Компаньон»."],
      ["Макросы компаньона", "Настройки → Компаньон → Макросы. Добавьте фразы (например, «открой браузер») и команду (firefox). Команда выполняется через sh -lc с правами пользователя."],
      ["Слэш-команды", "/help — справка; /help arch — Arch Linux; /help infinity — InfinityOS; /help макросы — ваши макросы; /system — сведения; /run <команда> — выполнить с подтверждением."],
      ["Быстрый запуск команд", "Пример: /firefirefox запускает Firefox, если макрос включён. Свои слэш-команды добавляйте в триггеры макроса, например /firefox."],
      ["AI и агент", "Галочки «Подключить ИИ» и «Подключить агента» включают локальный AI и Hermes-агента. Без движка компаньон отвечает из встроенной базы /help."],
      ["Резервные копии", "Центр кастомизации → Резервные копии. Сохраняйте настройки, дизайн, обои, виджеты и пользовательский код перед крупными изменениями."],
      ["Приложения", "Лаунчер: Win+Space. Магазин приложений и установка пакетов доступны из оболочки. Для консоли: Win+Return или foot."],
      ["Безопасность", "Не запускайте неизвестные команды из интернета. Проверяйте PKGBUILD AUR, права sudo и макросы. Опасные команды в компаньоне требуют подтверждения."],
      ["Обновление InfinityOS", "Обновляйте систему через pacman -Syu и перезагружайтесь после ядра. Перед обновлением сделайте снимок Timeshift или btrfs."],
      ["Загрузка с ISO", "Если система не стартует, загрузитесь с ISO, выберите rescue/CPU graphics, смонтируйте корень и используйте arch-chroot. Не форматируйте разделы без резервной копии."],
      ["Терминал и консоль", "Win+Return открывает терминал. В консоли работают pacman, systemctl, journalctl, nmcli, wpctl, bluetoothctl и фирменные infinityos-* команды."],
    ],
  };

  const FALLBACK_MACROS = [
    {
      id: "open-browser",
      name: "Открыть браузер",
      triggers: ["открой браузер", "открыть браузер", "запусти браузер", "браузер", "/firefox", "/firefirefox", "firefirefox"],
      command: "firefox",
      confirm: false,
      enabled: true,
    },
    {
      id: "open-terminal",
      name: "Открыть терминал",
      triggers: ["открой терминал", "открыть терминал", "запусти терминал", "терминал", "/terminal", "/foot"],
      command: "foot",
      confirm: false,
      enabled: true,
    },
    {
      id: "open-files",
      name: "Открыть файлы",
      triggers: ["открой файлы", "открыть файлы", "файловый менеджер", "/files", "/nautilus"],
      command: "xdg-open ~",
      confirm: false,
      enabled: true,
    },
    {
      id: "open-settings",
      name: "Открыть настройки",
      triggers: ["открой настройки", "настройки системы", "настройки", "/settings"],
      command: "shell:settings",
      confirm: false,
      enabled: true,
    },
    {
      id: "lock-session",
      name: "Заблокировать сеанс",
      triggers: ["заблокируй", "заблокировать", "lock", "/lock"],
      command: "shell:lock",
      confirm: false,
      enabled: true,
    },
  ];

  const MACRO_ACTION_LABELS = {
    command: "команда",
    js: "JavaScript",
    python: "Python",
    text: "текст",
  };

  const STOP_WORDS = new Set([
    "arch", "linux", "infinity", "infinityos", "domicile", "system", "система",
    "систему", "системе", "можно", "нужно", "помоги", "подскажи", "пожалуйста",
    "почему", "зачем", "который", "которая", "тоже", "очень", "просто", "делать",
    "сделать", "работает", "работать", "ошибка", "ошибки", "проблема", "проблемы",
    "помощь",
  ]);

  function normalizeText(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/wi[-\s]?fi/g, "wifi")
      .replace(/[^\p{L}\p{N}/]+/gu, " ")
      .trim();
  }

  function bullet(items) {
    return items.map(([a, b]) => `• ${a} — ${b}`).join("\n");
  }

  function usableMacros(list) {
    return list.filter((macro) =>
      macro &&
      macro.enabled !== false &&
      typeof macro.command === "string" &&
      macro.command.trim() !== "" &&
      Array.isArray(macro.triggers) &&
      macro.triggers.length > 0
    );
  }

  function readMacros() {
    // The desktop shell forwards its macro list in the configure message.
    // This works both same-origin (shared localStorage) and when the scene
    // falls back to the cross-origin HTTP mirror.
    if (Array.isArray(window.__LUMEN_MACROS__)) {
      return usableMacros(window.__LUMEN_MACROS__);
    }
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return FALLBACK_MACROS;
      const data = JSON.parse(raw);
      if (!Array.isArray(data.companionMacros)) return FALLBACK_MACROS;
      return usableMacros(data.companionMacros);
    } catch (error) {
      return FALLBACK_MACROS;
    }
  }

  function macroListText() {
    const macros = readMacros();
    if (macros.length === 0) {
      return "Макросов пока нет. Добавьте их в Настройки → Компаньон → Макросы.";
    }
    return macros
      .map((macro) => {
        const action = macro.action || "command";
        const preview =
          action === "text"
            ? String(macro.command).split(/[\n,;|]+/).map((part) => part.trim()).filter(Boolean)[0] || macro.command
            : macro.command;
        return `• ${macro.name} [${MACRO_ACTION_LABELS[action] || action}]\n  ${macro.triggers.join(" · ")} → ${preview}`;
      })
      .join("\n\n");
  }

  function matchMacro(text) {
    const value = normalizeText(text);
    if (value === "") return null;
    const slash = value.startsWith("/");
    let best = null;
    let bestScore = 0;
    for (const macro of readMacros()) {
      const candidates = [...macro.triggers, macro.name];
      for (const trigger of candidates) {
        const normalized = normalizeText(trigger);
        if (normalized === "") continue;
        let score = 0;
        if (value === normalized) score = 1000 + normalized.length;
        else if (slash && normalized.startsWith("/") && value === normalized) score = 900 + normalized.length;
        else if (!slash && !normalized.startsWith("/") && normalized.length >= 3 && value.includes(normalized)) {
          score = 500 + normalized.length;
        }
        if (score > bestScore) {
          bestScore = score;
          best = macro;
        }
      }
    }
    return best;
  }

  function postCommand(command, macro, action = "command") {
    if (window.parent === window) return false;
    try {
      window.parent.postMessage(
        {
          type: "infinity-companion-command",
          command,
          action,
          label: (macro && macro.name) || command,
          macroId: (macro && macro.id) || "",
          confirm: macro && macro.confirm === true,
        },
        "*",
      );
      return true;
    } catch (error) {
      return false;
    }
  }

  function wordsMatch(haystack, words) {
    return words.some((word) => {
      if (haystack.includes(word)) return true;
      const stem = word.length > 6 ? word.slice(0, 5) : word;
      return stem.length >= 4 && haystack.includes(stem);
    });
  }

  function textVariants(value) {
    return String(value || "")
      .split(/[\n,;|]+/)
      .map((part) => part.trim())
      .filter((part) => part !== "");
  }

  function runJsMacro(macro, pet, respond) {
    const app = window.LUMEN_APP;
    if (!app) {
      respond("JavaScript недоступен: LUMEN ещё не загружен.");
      return;
    }
    if (macro.confirm === true && !window.confirm(`Выполнить JS-макрос «${macro.name}»?`)) {
      respond("Отменено.");
      return;
    }
    window.__LUMEN_MACRO_RUNNING__ = true;
    try {
      const fn = new Function(
        "app",
        "WORLD",
        "CHAT",
        "pet",
        "macro",
        `"use strict";\n${macro.command}`,
      );
      const result = fn(app, app.WORLD, app.CHAT, pet, macro);
      Promise.resolve(result)
        .then((value) => {
          const text =
            value === undefined || value === null || value === ""
              ? "JavaScript выполнен."
              : String(value);
          respond(text.slice(0, 4000));
        })
        .catch((error) => {
          respond("JavaScript ошибка: " + ((error && error.message) || error));
        })
        .finally(() => {
          window.__LUMEN_MACRO_RUNNING__ = false;
        });
    } catch (error) {
      window.__LUMEN_MACRO_RUNNING__ = false;
      respond("JavaScript ошибка: " + ((error && error.message) || error));
    }
  }

  function runMacro(macro, pet, respond) {
    const action = macro.action || "command";
    if (action === "text") {
      const variants = textVariants(macro.command);
      respond(variants.length > 0 ? variants[Math.floor(Math.random() * variants.length)] : macro.command);
      return;
    }
    if (action === "js") {
      runJsMacro(macro, pet, respond);
      return;
    }
    if (action === "python") {
      if (postCommand(macro.command, macro, "python")) {
        respond(`Выполняю Python:\n${macro.command}`);
      } else {
        respond("Python доступен только внутри оболочки InfinityOS.");
      }
      return;
    }
    if (postCommand(macro.command, macro, "command")) {
      respond(`Выполняю: ${macro.name}\n${macro.command}`);
    } else {
      respond("Команды доступны только внутри оболочки InfinityOS.");
    }
  }

  function filterEntries(entries, query) {
    const words = normalizeText(query)
      .split(/\s+/)
      .filter((word) => word.length > 3 && !STOP_WORDS.has(word));
    if (words.length === 0) return entries;
    const found = entries.filter(([title, body]) => {
      const haystack = normalizeText(title + " " + body);
      return wordsMatch(haystack, words);
    });
    return found.length > 0 ? found : entries;
  }

  function sectionText(title, entries) {
    return title + "\n\n" + entries.map(([name, text]) => `■ ${name}\n${text}`).join("\n\n");
  }

  function helpText(query) {
    const q = normalizeText(query);
    if (/макрос|macro|команд.*запуск|запуск.*команд/.test(q)) {
      return "МАКРОСЫ КОМПАНЬОНА\n\n" +
        "Настройки → Компаньон → Макросы. Укажите фразы и команду.\n" +
        "Пример: «открой браузер» или /firefirefox → firefox.\n\n" +
        macroListText() +
        "\n\nКоманды выполняются через sh -lc с правами пользователя.\n" +
        "Для опасных команд включите подтверждение в макросе.";
    }
    if (/^(arch|арч|pacman|пакман|aur|mkinitcpio|grub|btrfs|systemd|systemctl|ядро|загрузчик)/.test(q) ||
        /(arch|pacman|aur|mkinitcpio|grub|btrfs|systemd|systemctl)/.test(q)) {
      return sectionText("ARCH LINUX · СПРАВОЧНИК", filterEntries(S.arch, q));
    }
    if (/^(infinity|инфинити|infinityos|domicile|домицил|оболоч|shell)/.test(q) ||
        /(infinityos|domicile|компаньон|lumen|minimal|оболоч)/.test(q)) {
      return sectionText("INFINITYOS · СПРАВОЧНИК", filterEntries(S.infinity, q));
    }
    if (/клавиш|сочетан|shortcut|key/.test(q)) {
      return "СОЧЕТАНИЯ КЛАВИШ INFINITYOS\n\n" + bullet(S.shortcuts) +
        "\n\nПолную шпаргалку также открывает Win+K.";
    }
    if (/консол|програм|terminal|tool/.test(q)) {
      return "КОНСОЛЬНЫЕ ПРОГРАММЫ INFINITYOS\n\n" + bullet(S.tools) +
        "\n\nСовет: добавляйте --help к любой команде. Для диагностики начните с infinityos-diagnose.";
    }
    if (/проблем|ошиб|звук|wifi|wi-fi|bluetooth|принтер|тормоз|экран|загруз|место|пароль/.test(q)) {
      return sectionText("РЕШЕНИЯ ТИПОВЫХ ПРОБЛЕМ", filterEntries(S.problems, q));
    }
    return "ПОМОЩЬ INFINITYOS\n\n" +
      "Встроенная база по Arch Linux и InfinityOS работает без LLM.\n\n" +
      "КОМАНДЫ\n" +
      "• /help — этот список\n" +
      "• /help arch — Arch Linux: pacman, systemd, GRUB, btrfs, сеть, GPU\n" +
      "• /help infinity — InfinityOS: Domicile, LUMEN, Lite, драйверы\n" +
      "• /help клавиши — все сочетания\n" +
      "• /help консоль — консольные программы\n" +
      "• /help проблемы — решения неполадок\n" +
      "• /help макросы — ваши макросы\n" +
      "• /system — сведения о системе\n" +
      "• /run <команда> — выполнить команду с подтверждением\n\n" +
      "КЛАВИШИ\n" + bullet(S.shortcuts.slice(0, 12)) +
      "\n\nПРИМЕРЫ\n" +
      "• как обновить систему\n" +
      "• не работает wi-fi\n" +
      "• как собрать initramfs\n" +
      "• открой браузер\n" +
      "• /firefirefox";
  }

  function systemText() {
    const nav = navigator.userAgent;
    const macros = readMacros();
    return "СИСТЕМА\n" +
      "• InfinityOS / Domicile, рабочий стол LUMEN\n" +
      "• Браузер: " + nav.split(") ")[0] + ")\n" +
      "• Настройки оболочки: Win+Shift+C\n" +
      "• Диагностика: infinityos-diagnose\n" +
      "• Оптимизация: infinityos-optimizer status\n" +
      "• Справка: /help, /help arch, /help infinity, /help макросы\n" +
      "• AI: " + (window.__LUMEN_FLAGS?.ai ? "подключён" : "выключен") +
      " · Агент: " + (window.__LUMEN_FLAGS?.agent ? "подключён" : "выключен") +
      " · Макросов: " + macros.length;
  }

  function lookupSystemAnswer(text) {
    const q = normalizeText(text);
    if (q === "") return null;
    if (!/(как|что|где|почему|зачем|можно|помоги|подскажи|не работает|ошибка|сломал|запустить|открыть|настроить|обновить|установить)/.test(q) && !q.includes("?")) {
      return null;
    }
    const words = q.split(/\s+/).filter((word) => word.length > 3 && !STOP_WORDS.has(word));
    if (words.length === 0) return null;
    const entries = [
      ...S.problems.map(([title, body]) => ({ title, body })),
      ...S.arch.map(([title, body]) => ({ title, body })),
      ...S.infinity.map(([title, body]) => ({ title, body })),
      ...S.tools.map(([title, body]) => ({ title, body })),
    ];
    let best = null;
    let bestScore = 0;
    for (const entry of entries) {
      const title = normalizeText(entry.title);
      const body = normalizeText(entry.body);
      let score = 0;
      let titleHits = 0;
      for (const word of words) {
        const stem = word.length > 6 ? word.slice(0, 5) : word;
        const inTitle = title.includes(word) || (stem.length >= 4 && title.includes(stem));
        const inBody = body.includes(word) || (stem.length >= 4 && body.includes(stem));
        if (inTitle) {
          score += 3;
          titleHits += 1;
        } else if (inBody) {
          score += 1;
        }
      }
      // A body-only hit on a generic verb ("открыть", "запустить") is not
      // enough; otherwise "как открыть браузер" would answer about wallpaper.
      if (titleHits === 0 && score < 2) continue;
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    if (best === null || bestScore < 1) return null;
    return `■ ${best.title}\n${best.body}`;
  }

  function nativeAsk(text, pet) {
    const value = String(text || "").trim();
    if (value === "") return null;
    if (/^\/(help|справка)(\s|$)/i.test(value)) {
      const topic = value.replace(/^\/(help|справка)\s*/i, "");
      return { text: helpText(topic), mood: "happy" };
    }
    if (/^\/(system|система)(\s|$)/i.test(value)) {
      return { text: systemText(), mood: "happy" };
    }
    const lookup = lookupSystemAnswer(value);
    if (lookup !== null) return { text: lookup, mood: "happy" };
    const app = window.LUMEN_APP;
    if (!app || typeof app.engine !== "function" || !pet) return null;
    try {
      return app.engine(value, pet);
    } catch (error) {
      return { text: "Не получилось ответить. Попробуй ещё раз или /help." };
    }
  }

  window.LUMEN_NATIVE = { ask: nativeAsk, help: helpText, system: systemText };

  let mediaGrooveTimer = null;
  let mediaGrooveKind = "media";
  let lastVolumeEvent = 0;

  function petList() {
    const app = window.LUMEN_APP;
    return app && app.WORLD && Array.isArray(app.WORLD.pets) ? app.WORLD.pets : [];
  }

  function pickPets(count) {
    const list = petList().slice();
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list.slice(0, Math.max(1, count));
  }

  function canAct() {
    const app = window.LUMEN_APP;
    return !app || !app.S || app.S.actions !== false;
  }

  function canEmote() {
    const app = window.LUMEN_APP;
    return !app || !app.S || app.S.emotes !== false;
  }

  function note(pet) {
    if (!pet || pet.preview || !canEmote()) return;
    pet.emote?.("♪");
    try {
      const app = window.LUMEN_APP;
      if (app && app.WORLD && app.WORLD.spark) {
        app.WORLD.spark(pet.pos.x, pet.pos.y - pet.rCur, pet.hue, 0, -18, 0.7, 1.2);
      }
    } catch (error) {
      // Visual note is optional.
    }
  }

  function dance(pet) {
    if (!pet || !canAct() || typeof pet.setState !== "function") return;
    pet.setState("dance", 2.8 + Math.random() * 1.6);
    pet.pop = Math.max(pet.pop || 1, 1.18);
    pet.happyT = 2.4;
    pet.joy = Math.min(1, (pet.joy || 0.5) + 0.06);
    note(pet);
  }

  function sing(pet) {
    if (!pet || !canAct() || typeof pet.setState !== "function") return;
    pet.setState("sing", 3.4);
    pet.happyT = 1.8;
    note(pet);
  }

  function curious(pet) {
    if (!pet || !canAct() || typeof pet.setState !== "function") return;
    const app = window.LUMEN_APP;
    const x = (window.innerWidth || 800) / 2 + (Math.random() * 180 - 90);
    const y = (window.innerHeight || 600) / 2 + (Math.random() * 120 - 60);
    pet.setState("curious", 2.6 + Math.random() * 1.4, { x, y });
    pet.emote?.("?");
    if (app && app.WORLD && app.WORLD.spark) {
      app.WORLD.spark(pet.pos.x, pet.pos.y - pet.rCur, pet.hue, 0, -10, 0.5, 1);
    }
  }

  function startle(pet) {
    if (!pet || !canAct() || typeof pet.setState !== "function") return;
    pet.setState("startled", 1.1);
    pet.emote?.("!");
    pet.pop = Math.max(pet.pop || 1, 1.12);
  }

  function cheer(pet) {
    if (!pet) return;
    if (Math.random() < 0.55) dance(pet);
    else sing(pet);
  }

  function startGroove(kind) {
    mediaGrooveKind = kind;
    if (mediaGrooveTimer !== null) return;
    const tick = () => {
      if (petList().length === 0) return;
      const count = 1 + Math.floor(Math.random() * 3);
      pickPets(count).forEach((pet) => {
        const roll = Math.random();
        if (roll < 0.34) dance(pet);
        else if (roll < 0.67) sing(pet);
        else note(pet);
      });
      mediaGrooveTimer = window.setTimeout(tick, 9000 + Math.random() * 9000);
    };
    mediaGrooveTimer = window.setTimeout(tick, 2500 + Math.random() * 4000);
  }

  function stopGroove() {
    if (mediaGrooveTimer !== null) window.clearTimeout(mediaGrooveTimer);
    mediaGrooveTimer = null;
  }

  function react(kind, payload = {}) {
    const app = window.LUMEN_APP;
    if (!app || !app.WORLD) return;
    if (kind === "volume") {
      const now = Date.now();
      if (now - lastVolumeEvent < 250) return;
      lastVolumeEvent = now;
    }
    switch (kind) {
      case "media:play":
      case "video:play": {
        startGroove(kind);
        const pets = pickPets(3 + Math.floor(Math.random() * 3));
        pets.forEach((pet, index) => {
          if (index % 3 === 0) dance(pet);
          else if (index % 3 === 1) sing(pet);
          else note(pet);
        });
        if (kind === "video:play") {
          app.WORLD.gather = {
            x: innerWidth / 2,
            y: innerHeight / 2,
            until: (app.simT || 0) + 7,
          };
        }
        break;
      }
      case "media:track": {
        const pets = pickPets(2 + Math.floor(Math.random() * 2));
        pets.forEach((pet, index) => {
          if (index === 0) dance(pet);
          else if (index === 1) sing(pet);
          else curious(pet);
        });
        break;
      }
      case "media:pause":
        stopGroove();
        pickPets(3).forEach((pet) => {
          if (!pet || typeof pet.setState !== "function") return;
          pet.setState("idle", 1.6);
          pet.emote?.("…");
        });
        break;
      case "volume":
        pickPets(2).forEach((pet) => {
          pet.pop = Math.max(pet.pop || 1, 1.1);
          note(pet);
        });
        break;
      case "mute":
        pickPets(2).forEach((pet) => {
          pet.emote?.(payload.muted ? "…" : "♪");
        });
        break;
      case "screenshot":
        pickPets(3).forEach(startle);
        break;
      case "record:start":
        app.WORLD.gather = {
          x: innerWidth / 2,
          y: innerHeight / 2,
          until: (app.simT || 0) + 6,
        };
        pickPets(3).forEach(curious);
        break;
      case "record:stop":
        app.WORLD.gather = null;
        pickPets(4).forEach(cheer);
        break;
      case "lock":
        stopGroove();
        petList().forEach((pet) => {
          if (pet && typeof pet.setState === "function") pet.setState("nap", 1e9);
        });
        break;
      case "unlock":
        petList().forEach((pet) => {
          if (pet && typeof pet.wake === "function") pet.wake();
          if (pet) pet.emote?.("!");
        });
        break;
      case "wallpaper":
        pickPets(4).forEach((pet) => {
          pet.hueOv = Math.random() * 360;
          pet.pop = Math.max(pet.pop || 1, 1.12);
          note(pet);
        });
        break;
      case "theme":
        pickPets(3).forEach((pet) => {
          pet.pop = Math.max(pet.pop || 1, 1.1);
          pet.emote?.("✦");
        });
        break;
      case "launcher:open":
        pickPets(3).forEach(curious);
        break;
      case "settings:open":
        pickPets(2).forEach(curious);
        break;
      case "notification":
        pickPets(2).forEach(startle);
        break;
      case "command:run":
        pickPets(4).forEach(cheer);
        break;
      case "app:launch":
        pickPets(2).forEach(curious);
        break;
      default:
        break;
    }
  }

  window.LUMEN_REACT = react;

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data) return;
    if (data.type === "infinity-companion-pause") {
      if (window.LUMEN_APP) window.LUMEN_APP.paused = data.paused === true;
      return;
    }
    if (data.type === "infinity-companion-event") {
      react(data.kind, data.payload || {});
      return;
    }
    if (data.type !== "infinity-companion-command-result") return;
    const app = window.LUMEN_APP;
    const text = (data.ok ? "✓ " : "× ") + String(data.message || "");
    const chat = app && app.CHAT;
    if (chat && chat.pet && typeof chat.push === "function") {
      chat.push("pet", text);
      chat.scroll && chat.scroll();
    } else if (app && typeof app.toast === "function") {
      app.toast(text, data.ok ? "" : "warn");
    }
  });

  let patchedChat = null;
  let patchedSend = null;
  function patchChat() {
    const app = window.LUMEN_APP;
    const chat = app && app.CHAT;
    if (window.__LUMEN_FLAGS?.quiet && app && app.S) {
      // Quiet mode suppresses event popups/toasts (CSS) and sound; thoughts,
      // emotes and friendship links are core creature visuals and stay on.
      app.S.sound = false;
    }
    if (!chat) return;
    if (chat === patchedChat && chat.send === patchedSend) return;
    const original = chat.send;
    const wrapped = function (text, ...rest) {
      if (window.__LUMEN_MACRO_RUNNING__) return original.call(this, text, ...rest);
      const value = String(text || "").trim();
      if (value === "") return original.call(this, text, ...rest);
      const respond = (answer) => {
        if (!chat.pet) {
          const pet = app.WORLD && app.WORLD.pets && app.WORLD.pets[0];
          if (pet) chat.open(pet);
        }
        if (chat.pet) {
          chat.push("me", value);
          chat.push("pet", answer);
          chat.input.value = "";
          chat.sendBtn.disabled = true;
          chat.scroll && chat.scroll();
        } else if (app.toast) {
          app.toast(answer, "warn");
        }
      };
      if (/^\/(help|справка)(\s|$)/i.test(value)) {
        const topic = value.replace(/^\/(help|справка)\s*/i, "");
        respond(helpText(topic));
        return;
      }
      if (/^\/(system|система)(\s|$)/i.test(value)) {
        respond(systemText());
        return;
      }
      if (/^\/(macros|макросы)(\s|$)/i.test(value)) {
        respond("МАКРОСЫ КОМПАНЬОНА\n\n" + macroListText() +
          "\n\nДобавить: Настройки → Компаньон → Макросы.");
        return;
      }
      const run = value.match(/^\/(?:run|exec|cmd)\s+([\s\S]+)$/i);
      if (run) {
        const command = run[1].trim();
        if (command !== "") {
          if (postCommand(command, { name: command, confirm: true }, "command")) {
            respond("Запрос на выполнение отправлен. Подтвердите команду в оболочке:\n" + command);
          } else {
            respond("Команды доступны только внутри оболочки InfinityOS.");
          }
          return;
        }
      }
      const normalizedValue = normalizeText(value);
      const questionLike =
        !value.startsWith("/") &&
        (/^(как|что|где|почему|зачем|можно|подскажи|помоги)(\s|$)/.test(normalizedValue) ||
          value.includes("?") ||
          /(^|\s)не\s+/.test(normalizedValue));
      const macro = questionLike ? null : matchMacro(value);
      if (macro) {
        runMacro(macro, chat.pet || (app.WORLD && app.WORLD.pets && app.WORLD.pets[0]), respond);
        return;
      }
      if (!value.startsWith("/")) {
        const lookup = lookupSystemAnswer(value);
        if (lookup !== null) {
          respond(lookup);
          return;
        }
      }
      return original.call(this, text, ...rest);
    };
    chat.send = wrapped;
    chat.__infinitySystemPatched = true;
    patchedChat = chat;
    patchedSend = wrapped;
  }

  function applyDesktopSettings(raw) {
    const app = window.LUMEN_APP;
    if (!app || !app.WORLD) return;
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return;
    }
    if (!parsed || typeof parsed !== "object") return;

    const settings = app.S;
    const world = app.WORLD;
    const before = {
      mix: settings.mix,
      species: settings.species,
      hue: settings.hue,
      individual: settings.individual,
      count: settings.count,
      particles: settings.particles,
    };
    window.__LUMEN_APPLYING_REMOTE = true;
    try {
      for (const key in app.DEFAULTS) {
        if (key in parsed && typeof parsed[key] === typeof app.DEFAULTS[key]) {
          settings[key] = parsed[key];
        }
      }
      settings.count = app.clamp(Math.round(settings.count) || 8, 1, app.MAX_PETS);
      if (window.__LUMEN_FLAGS?.quiet) {
        settings.sound = false;
      }

      const target = settings.count;
      const countChanged = target !== before.count;
      while (world.pets.length > target) {
        const size = world.pets.length;
        world.removeLast();
        if (world.pets.length === size) break;
      }
      while (world.pets.length < target) {
        world.spawn(settings.species, true);
      }

      if (settings.mix !== before.mix || settings.species !== before.species || (countChanged && settings.mix)) {
        if (settings.mix) world.applyMix();
        else world.applyOne(settings.species);
      }
      if (settings.hue !== before.hue || settings.individual !== before.individual || settings.mix !== before.mix) {
        world.clearOverrides();
      }
      if (settings.particles !== before.particles) {
        world.pets.forEach((pet) => {
          if (pet.sp !== "nebula") return;
          const count = 34 + Math.round(settings.particles * 0.5);
          while (pet.motes.length > count) pet.motes.pop();
          while (pet.motes.length < count) {
            pet.motes.push({
              a0: app.rand(Math.PI * 2),
              R: 0.3 + Math.sqrt(Math.random()) * 1.3,
              sp: app.rand(0.2, 1.2) * (Math.random() < 0.5 ? -1 : 1),
              s: app.rand(0.8, 2.6),
              tw: app.rand(1, 3.4),
              ph: app.rand(Math.PI * 2),
              hj: app.rand(-25, 25),
            });
          }
        });
      }
      world.syncCount();
      if (!window.__LUMEN_FLAGS?.quiet && app.AUDIO && app.AUDIO.setOn) {
        app.AUDIO.setOn(!!settings.sound);
      }
      if (app.CHAT && app.CHAT.pet && app.CHAT.updateMeta) app.CHAT.updateMeta();
    } finally {
      window.__LUMEN_APPLYING_REMOTE = false;
    }
  }

  if (window.__LUMEN_FLAGS?.embed === "desktop") {
    window.addEventListener("storage", (event) => {
      if (event.key === "lumen-custom-models-v1" && window.LUMEN_CUSTOM?.restore) {
        try { window.LUMEN_CUSTOM.restore(); } catch (error) { /* ignore */ }
        return;
      }
      if (event.key !== "lumen-v2" || typeof event.newValue !== "string") return;
      applyDesktopSettings(event.newValue);
    });
  }

  setInterval(patchChat, 500);
  patchChat();
})();
