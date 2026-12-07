---
name: infinity-docker
description: "Use for the InfinityOS Docker/Podman module: daemon, containers, images, logs and container lifecycle."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, docker, podman, containers, compose]
    related_skills: [infinity-actions, infinity-api]
---
# Docker / Podman в InfinityOS

## Инструменты
- `docker_status` — установлен ли CLI, запущен ли демон, версия, счётчики.
- `docker_containers` / `docker_images` — списки.
- `docker_action {"id","action":"start|stop|restart|pause|unpause|remove"}`.
- `docker_logs {"id","tail"}`.
- `docker_start` / `docker_stop` — демон.
- `docker_run {"image","name","ports":["8080:80"],"volumes":["/host:/data"],"env":{...}}`.
- `docker_remove_image {"id"}`.

## Рабочий цикл
1. `docker_status`. Если `running:false`, предложи `docker_start`.
2. `docker_containers` → найди контейнер по имени/образу.
3. Действие → `docker_logs` для проверки.
4. После `docker_run` покажи имя и порты.

## Ограничения
- В InfinityOS backend — Podman с Docker-совместимым CLI; не удивляйся
  строке `bin` в `docker_status`.
- `docker_action remove` удаляет контейнер безвозвратно. Подтверди.
- Не монтируй `/`, `/etc`, `/usr` и домашний каталог целиком в контейнер.
- Не публикуй порты на `0.0.0.0` без предупреждения.
- Образы и контейнеры живут в пользовательском каталоге данных Docker,
  а не в системном `/var/lib/docker`.
