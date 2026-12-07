#!/usr/bin/env python3
"""Замер производительности оболочки Infinity OS (только stdlib).

Запуск в гостевой системе:

    python3 /usr/share/infinityos/tools/perf_probe.py            # 10 секунд
    python3 /usr/share/infinityos/tools/perf_probe.py --seconds 30
    python3 /usr/share/infinityos/tools/perf_probe.py --json     # только JSON

Сценарии из `optimization.md`: idle (пустой стол), typical (Zen + файлы +
заметки + терминал), heavy (магазин, настройки, агент, мини-плеер, обзор).
Прогон в каждом сценарии даёт строку таблицы «до/после». Результат также
пишется в `~/.local/share/infinityos/perf-<время>.json`.
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

PROC = Path("/proc")
CLK_TCK = os.sysconf("SC_CLK_TCK") if hasattr(os, "sysconf") else 100


def _read(path):
    try:
        return Path(path).read_text(errors="replace")
    except OSError:
        return ""


def _proc_stat(pid):
    """(utime+stime, starttime) из /proc/<pid>/stat, либо None."""
    raw = _read(PROC / str(pid) / "stat").strip()
    if not raw or ")" not in raw:
        return None
    fields = raw.rsplit(")", 1)[1].split()
    # После comm: state=1 ... utime=12, stime=13, starttime=20.
    try:
        return int(fields[11]) + int(fields[12]), int(fields[19])
    except (IndexError, ValueError):
        return None


def _status(pid):
    values = {}
    for line in _read(PROC / str(pid) / "status").splitlines():
        name, _, value = line.partition(":")
        if not _:
            continue
        values[name.strip()] = value.strip()
    return values


def _rss_kb(pid):
    status = _status(pid)
    # PSS честнее для общих библиотек WebKit; без smaps_rollup — RSS.
    pss = _read(PROC / str(pid) / "smaps_rollup")
    for line in pss.splitlines():
        if line.startswith("Pss:"):
            try:
                return int(line.split()[1]), "pss"
            except (IndexError, ValueError):
                break
    try:
        return int(status.get("VmRSS", "0 kB").split()[0]), "rss"
    except (IndexError, ValueError):
        return 0, "rss"


def _cmdline(pid):
    return _read(PROC / str(pid) / "cmdline").replace("\x00", " ").strip()


def shell_pids():
    """Процессы оболочки Domicile и её Python-бэкенда."""
    pids = []
    for entry in PROC.iterdir():
        if not entry.name.isdigit():
            continue
        pid = entry.name
        comm = _read(entry / "comm").strip()
        if comm in ("domicile", "python3", "python", "infinity-open"):
            cmd = _cmdline(pid)
            if ("domicile" in cmd or "infinityos.shell" in cmd
                    or "shell.server" in cmd):
                pids.append(pid)
    return pids


def cpu_totals():
    """(busy, total) jiffies из /proc/stat (все ядра)."""
    parts = _read(PROC / "stat").splitlines()
    if not parts:
        return 0, 0
    values = [int(x) for x in parts[0].split()[1:] if x.isdigit()]
    # user nice system idle iowait irq softirq steal guest guest_nice
    idle = values[3] + (values[4] if len(values) > 4 else 0)
    total = sum(values[:8]) if len(values) >= 8 else sum(values)
    return total - idle, total


def ctxt_total():
    for line in _read(PROC / "stat").splitlines():
        if line.startswith("ctxt "):
            try:
                return int(line.split()[1])
            except (IndexError, ValueError):
                return 0
    return 0


def sample():
    pids = shell_pids()
    data = {}
    for pid in pids:
        stat = _proc_stat(pid)
        if stat is None:
            continue
        rss, kind = _rss_kb(pid)
        status = _status(pid)
        try:
            vol = int(status.get("voluntary_ctxt_switches", "0"))
            invol = int(status.get("nonvoluntary_ctxt_switches", "0"))
        except ValueError:
            vol = invol = 0
        data[pid] = {
            "comm": _read(PROC / pid / "comm").strip(),
            "cpu": stat[0], "start": stat[1], "rss_kb": rss, "rss_kind": kind,
            "ctxt": vol + invol,
        }
    return data, cpu_totals(), ctxt_total()


def collect(seconds):
    first, cpu0, ctxt0 = sample()
    time.sleep(max(1, seconds))
    second, cpu1, ctxt1 = sample()

    elapsed = max(0.001, seconds)
    cores = os.cpu_count() or 1
    busy_delta = max(0, cpu1[0] - cpu0[0])
    total_delta = max(0, cpu1[1] - cpu0[1])
    # Доля CPU в процентах одного ядра (как в top при нескольких ядрах).
    cpu_percent = (busy_delta / total_delta * cores * 100.0) if total_delta else 0.0

    pids = sorted(set(first) | set(second))
    rss_total = sum(second.get(p, first.get(p, {})).get("rss_kb", 0) for p in pids)
    shell_ctxt = sum(max(0, second.get(p, {}).get("ctxt", 0)
                        - first.get(p, {}).get("ctxt", 0)) for p in pids)
    procs = []
    for pid in pids:
        item = second.get(pid) or first.get(pid) or {}
        procs.append({
            "pid": int(pid),
            "comm": item.get("comm", ""),
            "rss_kb": item.get("rss_kb", 0),
            "rss_kind": item.get("rss_kind", "rss"),
        })
    procs.sort(key=lambda p: -p["rss_kb"])

    started = [second[p]["start"] for p in second]
    uptime = (min(started) / float(CLK_TCK)) if started else 0.0

    return {
        "when": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "seconds": seconds,
        "cores": cores,
        "rss_kb": rss_total,
        "rss_kind": "pss" if any(p["rss_kind"] == "pss" for p in procs) else "rss",
        "processes": len(procs),
        "webkit_processes": sum(1 for p in procs
                                if p["comm"].lower().startswith("webkit")),
        "cpu_percent_one_core": round(cpu_percent, 2),
        "ctxt_per_second_shell": round(shell_ctxt / elapsed, 2),
        "ctxt_per_second_system": round(max(0, ctxt1 - ctxt0) / elapsed, 2),
        "shell_started_after_boot_s": round(uptime, 1),
        "list": procs,
    }


def main():
    parser = argparse.ArgumentParser(description="Infinity OS performance probe")
    parser.add_argument("--seconds", type=int, default=10)
    parser.add_argument("--json", action="store_true",
                        help="только JSON, без таблицы")
    args = parser.parse_args()

    report = collect(args.seconds)

    if not args.json:
        print("Infinity OS — замер оболочки (%s, %d с)"
              % (report["when"], report["seconds"]))
        print("  RSS/PSS оболочки и WebKit : %.1f МБ (%s)"
              % (report["rss_kb"] / 1024.0, report["rss_kind"]))
        print("  процессов оболочки        : %d (WebKit: %d)"
              % (report["processes"], report["webkit_processes"]))
        print("  CPU                       : %.2f %% одного ядра"
              % report["cpu_percent_one_core"])
        print("  переключений контекста    : %.1f/с (оболочка), %.1f/с (система)"
              % (report["ctxt_per_second_shell"],
                 report["ctxt_per_second_system"]))
        print("  оболочка стартовала через : %.1f с после загрузки"
              % report["shell_started_after_boot_s"])
        print("  крупнейшие процессы:")
        for proc in report["list"][:8]:
            print("    %6d  %-22s %7.1f МБ"
                  % (proc["pid"], proc["comm"], proc["rss_kb"] / 1024.0))

    if args.save:
        folder = Path(os.path.expanduser("~/.local/share/infinityos"))
        try:
            folder.mkdir(parents=True, exist_ok=True)
            stamp = time.strftime("%Y%m%d-%H%M%S")
            path = folder / ("perf-%s.json" % stamp)
            path.write_text(json.dumps(report, ensure_ascii=False, indent=2),
                            encoding="utf-8")
            if not args.json:
                print("  отчёт: %s" % path)
        except OSError as exc:
            print("  не удалось сохранить отчёт: %s" % exc, file=sys.stderr)

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
