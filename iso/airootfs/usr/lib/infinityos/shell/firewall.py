"""InfinityOS firewall: a small, predictable nftables front end.

The firewall owns one table, ``inet infinityos``.  It never edits another
table and never runs ``nft flush ruleset``.  A rendered ruleset is written to
``/etc/infinityos/firewall.nft`` and applied by a oneshot systemd unit at
boot, so the last accepted policy survives a reboot.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "security"
CONFIG_FILE = DATA_DIR / "firewall.json"
RULES_FILE = Path("/etc/infinityos/firewall.nft")
ACTIVE_MARK = Path("/run/infinityos-firewall.active")
TABLE = "infinityos"

PRESETS = {
    "off": {
        "label": "Выключен",
        "note": "Входящие соединения не фильтруются.",
        "policy": "accept",
        "mdns": False,
    },
    "home": {
        "label": "Домашняя сеть",
        "note": "Блокирует входящие, разрешает ответы, DHCP, ICMP и mDNS.",
        "policy": "drop",
        "mdns": True,
    },
    "public": {
        "label": "Общественная сеть",
        "note": "Блокирует всё входящее, кроме ответов, DHCP и ICMP.",
        "policy": "drop",
        "mdns": False,
    },
}


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _cfg() -> dict:
    data = _read_json(CONFIG_FILE, {})
    if not isinstance(data, dict):
        data = {}
    preset = str(data.get("preset") or "off")
    if preset not in PRESETS:
        preset = "off"
    rules = data.get("rules")
    return {"preset": preset, "rules": rules if isinstance(rules, list) else []}


def _save_cfg(data: dict) -> None:
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, CONFIG_FILE)


def _which(name: str) -> str:
    return shutil.which(name) or ""


def _run(argv, timeout=60):
    try:
        proc = subprocess.run(argv, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _run_input(argv, text, timeout=120):
    try:
        proc = subprocess.run(argv, input=text, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _clean_comment(value) -> str:
    text = re.sub(r"[\r\n]+", " ", str(value or "")).strip()
    return text[:80]


def _port(value) -> str:
    text = str(value or "").strip()
    if re.fullmatch(r"\d{1,5}(-\d{1,5})?", text):
        low, _, high = text.partition("-")
        if 1 <= int(low) <= 65535 and (not high or 1 <= int(high) <= 65535):
            return text
    return ""


def _rule_rows(rules) -> list[dict]:
    result = []
    for index, item in enumerate(rules if isinstance(rules, list) else []):
        if not isinstance(item, dict):
            continue
        proto = str(item.get("proto") or "tcp").lower()
        if proto not in ("tcp", "udp", "both"):
            continue
        port = _port(item.get("port"))
        action = str(item.get("action") or "allow").lower()
        if not port or action not in ("allow", "block"):
            continue
        result.append({
            "id": str(item.get("id") or "rule-%d" % (index + 1)),
            "action": action,
            "proto": proto,
            "port": port,
            "comment": _clean_comment(item.get("comment")),
            "enabled": item.get("enabled", True) is not False,
        })
    return result


def render(preset: str = "", rules=None) -> str:
    data = _cfg()
    preset = preset or data["preset"]
    preset = preset if preset in PRESETS else "off"
    rows = _rule_rows(rules if rules is not None else data["rules"])
    policy = PRESETS[preset]["policy"]
    lines = [
        "#!/usr/sbin/nft -f",
        "add table inet %s" % TABLE,
        "flush table inet %s" % TABLE,
        "add chain inet %s input { type filter hook input priority 0; policy %s; }"
        % (TABLE, policy),
    ]
    if preset != "off":
        lines += [
            "add rule inet %s input iif lo accept" % TABLE,
            "add rule inet %s input ct state established,related accept" % TABLE,
            "add rule inet %s input ct state invalid drop" % TABLE,
            "add rule inet %s input ip protocol icmp accept" % TABLE,
            "add rule inet %s input ip6 nexthdr icmpv6 accept" % TABLE,
            "add rule inet %s input udp dport 68 accept" % TABLE,
        ]
        if PRESETS[preset]["mdns"]:
            lines.append("add rule inet %s input udp dport 5353 accept" % TABLE)
        for row in rows:
            if not row["enabled"]:
                continue
            protocols = ["tcp", "udp"] if row["proto"] == "both" else [row["proto"]]
            for proto in protocols:
                line = "add rule inet %s input %s dport %s %s" % (
                    TABLE, proto, row["port"],
                    "accept" if row["action"] == "allow" else "drop")
                if row["comment"]:
                    line += ' comment "%s"' % row["comment"].replace('"', "'")
                lines.append(line)
    return "\n".join(lines) + "\n"


def _apply_to_system(text: str) -> tuple[bool, str]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    # The ruleset travels over stdin to one privileged shell.  No user-writable
    # temp file exists between `nft -c` and `nft -f`.
    script = (
        "set -e\n"
        "tmp=$(mktemp /run/infinityos-firewall.XXXXXX)\n"
        "trap 'rm -f \"$tmp\"' EXIT\n"
        "cat > \"$tmp\"\n"
        "nft -c -f \"$tmp\"\n"
        "install -m 0644 \"$tmp\" /etc/infinityos/firewall.nft\n"
        "nft -f /etc/infinityos/firewall.nft\n"
        "touch /run/infinityos-firewall.active\n"
    )
    argv = (["sh", "-c", script] if os.geteuid() == 0
            else ["pkexec", "sh", "-c", script])
    return _run_input(argv, text, timeout=120)


def _quote(value: str) -> str:
    return "'" + str(value).replace("'", "'\\''") + "'"


def status() -> dict:
    data = _cfg()
    code, _output = _run(["nft", "list", "table", "inet", TABLE], timeout=5)
    table_present = code == 0
    return {
        "ok": True,
        "installed": bool(_which("nft")),
        "active": bool(table_present and data["preset"] != "off"),
        "preset": data["preset"],
        "presets": [{"id": key, **value} for key, value in PRESETS.items()],
        "rules": _rule_rows(data["rules"]),
        "ruleset": RULES_FILE.read_text(encoding="utf-8", errors="replace")
        if RULES_FILE.is_file() else "",
        "service": "infinityos-firewall.service",
    }


def apply(preset: str, rules) -> dict:
    if preset == "off":
        result = disable()
        if result.get("ok"):
            rows = _rule_rows(rules) if rules is not None else _cfg()["rules"]
            _save_cfg({"preset": "off", "rules": rows, "updated": time.time()})
            result["rules"] = rows
        return result
    if not _which("nft"):
        return {"ok": False, "error": "модуль nftables не установлен"}
    if preset not in PRESETS:
        return {"ok": False, "error": "неизвестный профиль firewall"}
    raw_rules = rules if isinstance(rules, list) else []
    rows = _rule_rows(raw_rules)
    if len(rows) != len(raw_rules):
        return {"ok": False, "error": (
            "Некорректное правило: нужен порт 1–65535 (или диапазон), "
            "протокол tcp/udp/both и действие allow/block.")}
    text = render(preset, rows)
    ok, output = _apply_to_system(text)
    if not ok:
        return {"ok": False, "error": output[-1200:] or "не удалось применить правила"}
    _save_cfg({"preset": preset, "rules": rows, "updated": time.time()})
    return {"ok": True, "preset": preset, "rules": rows, "output": output[-1200:],
            "persistent": True}


def disable() -> dict:
    script = (
        "rm -f /etc/infinityos/firewall.nft\n"
        "nft delete table inet %s 2>/dev/null || true\n"
        "rm -f /run/infinityos-firewall.active\n"
    ) % TABLE
    argv = (["sh", "-c", script] if os.geteuid() == 0
            else ["pkexec", "sh", "-c", script])
    code, output = _run(argv, timeout=60)
    if code != 0:
        return {"ok": False, "error": output[-1200:] or "не удалось отключить firewall"}
    _save_cfg({"preset": "off", "rules": _cfg()["rules"], "updated": time.time()})
    return {"ok": True, "preset": "off", "persistent": False,
            "output": output[-1200:]}
