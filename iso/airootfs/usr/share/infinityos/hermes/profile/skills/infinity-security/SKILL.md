---
name: infinity-security
description: "Use for the InfinityOS Security centre: antivirus scans, sandbox profiles, integrity baselines, system audit, YARA rules and access control."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, security, antivirus, sandbox, integrity, audit, yara, apparmor]
    related_skills: [infinity-actions, infinity-api, infinity-files]
---
# Центр безопасности InfinityOS

## Инструменты
- `security_status` — состояние всех модулей, индекс защиты, активная задача.
- `security_scan {"targets":["~"],"quarantine":true,"archives":true,"pua":true}` — антивирусная проверка.
- `security_integrity {"roots":["~"],"excludes":[".cache"]}` — сравнение с эталоном.
- `security_audit` — аудит системы и индекс hardening.
- `security_rules_scan {"target":"~"}` — проверка набором правил.
- `security_quarantine` — список изолированных файлов.

## Порядок работы
1. Вызовите `security_status` и проверьте, какие движки установлены.
2. Перед длительной проверкой убедитесь, что нет активной задачи (`job.active`).
3. Запускайте операции по одной: они используют общую очередь задач.
4. Следите за прогрессом через `security_status.job` (`phase`, `percent`, `error`).
5. Результаты проверок и отчёты сохраняются в `~/.local/share/infinityos/security/`.

## Ограничения
- Полная проверка `/` и аудит системы требуют root; в live-сеансе используется polkit/sudo.
- Базы антивируса не входят в ISO: первое обновление требует сети.
- Карантин перемещает файлы; восстановление возвращает их по исходному пути.
- Эталон целостности хранит хеши и права; его нужно обновлять после намеренных изменений.
- Правила и профили песочницы сохраняются в пользовательских каталогах InfinityOS и firejail.
