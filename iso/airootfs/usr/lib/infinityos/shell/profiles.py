"""Сценарии работы: auto / game / battery / balanced (C6).

Сценарий — это один переключатель, который приводит питание, анимации,
агрессивность фоновых таймеров и DND к общему режиму. «auto» вычисляется
по наличию питания и полноэкранному приложению, без постоянного таймера:
состояние пересчитывается при открытии настроек или явном запросе.
"""
from __future__ import annotations

import glob
import os

from . import core
from . import system

SCENARIOS = ("auto", "game", "battery", "balanced")
_LABELS = {
    "auto": "Авто",
    "game": "Игра",
    "battery": "Батарея",
    "balanced": "Сбалансированный",
}


def _on_ac():
    for path in glob.glob("/sys/class/power_supply/*"):
        try:
            with open(os.path.join(path, "type"), "r", encoding="utf-8") as fh:
                kind = fh.read().strip()
        except OSError:
            continue
        if kind not in ("Mains", "AC", "USB"):
            continue
        try:
            with open(os.path.join(path, "online"), "r", encoding="utf-8") as fh:
                if fh.read().strip() == "1":
                    return True
        except OSError:
            continue
    return False


def _battery_percent():
    values = []
    for path in glob.glob("/sys/class/power_supply/*"):
        try:
            with open(os.path.join(path, "type"), "r", encoding="utf-8") as fh:
                if fh.read().strip() != "Battery":
                    continue
            with open(os.path.join(path, "capacity"), "r", encoding="utf-8") as fh:
                values.append(int(fh.read().strip()))
        except (OSError, ValueError):
            continue
    return min(values) if values else 100


def _fullscreen_active():
    try:
        for client in core.list_clients():
            if client.get("hidden"):
                continue
            if client.get("fullscreen"):
                return True
    except Exception:
        pass
    return False


def recommend():
    if _fullscreen_active():
        return "game"
    if not _on_ac() and _battery_percent() <= 35:
        return "battery"
    return "balanced"


def _apply_power(scenario):
    profiles = set(system._power_profiles())
    wanted = {"game": "performance", "battery": "power-saver",
              "balanced": "balanced"}.get(scenario, "")
    if wanted and wanted in profiles:
        try:
            system.set_power({"profile": wanted})
            return wanted
        except Exception:
            pass
    return ""


def apply(name):
    name = str(name or "auto").strip().lower()
    if name not in SCENARIOS:
        return {"ok": False, "error": "неизвестный сценарий"}
    chosen = recommend() if name == "auto" else name
    power = _apply_power(chosen)
    animations = chosen != "battery"
    evict = {"game": 600, "battery": 120}.get(chosen, 300)
    dnd = chosen == "game"
    core.save_config({
        "system": {"scenario": name, "effective_scenario": chosen},
        "appearance": {"animations": animations},
        "performance": {"surface_idle_evict_sec": evict},
        "notifications": {"dnd": dnd},
    })
    return {
        "ok": True,
        "scenario": name,
        "effective": chosen,
        "power_profile": power,
        "animations": animations,
        "dnd": dnd,
        "surface_idle_evict_sec": evict,
    }


def status():
    cfg = core.load_config()
    section = cfg.get("system") if isinstance(cfg.get("system"), dict) else {}
    current = str(section.get("scenario") or "auto")
    if current not in SCENARIOS:
        current = "auto"
    effective = recommend() if current == "auto" else current
    return {
        "ok": True,
        "scenarios": [{"id": key, "label": _LABELS[key]} for key in SCENARIOS],
        "scenario": current,
        "effective": effective,
        "recommended": recommend(),
        "on_ac": _on_ac(),
        "battery": _battery_percent(),
        "fullscreen": _fullscreen_active(),
        "power": system.power_status(),
    }
