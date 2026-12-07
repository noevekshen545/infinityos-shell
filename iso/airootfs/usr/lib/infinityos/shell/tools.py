"""Small, dependency-free utilities for the InfinityOS tools center.

Everything here is read-only unless the caller names an action explicitly.
No user string is interpolated into a shell; commands are argv lists.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import io
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import struct
import subprocess
import time
import zipfile
from pathlib import Path

HOME = Path.home()
REPORT_DIR = HOME / "InfinityOS" / "reports"
HELPER = "/usr/local/bin/infinityos-service"

_SECRET_LINE = re.compile(
    r"(token|password|passwd|secret|api[_-]?key|authorization|cookie)",
    re.IGNORECASE,
)


def _run(args, timeout=15, input_text=None):
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            text=True,
            errors="replace",
            timeout=max(1, int(timeout)),
            input=input_text,
        )
        return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, "", str(exc)


def _read(path):
    try:
        return Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _read_int(path):
    try:
        return int(_read(path).strip())
    except (TypeError, ValueError):
        return 0


def _redact(text):
    return "\n".join(
        "[redacted]" if _SECRET_LINE.search(line) else line
        for line in (text or "").splitlines()
    )


def _blame():
    rc, out, err = _run(["systemd-analyze", "blame", "--no-pager"], timeout=12)
    if rc != 0:
        return []
    items = []
    for line in out.splitlines():
        match = re.match(r"\s*([0-9.]+)(ms|s|min)\s+(.+)", line)
        if match is None:
            continue
        value = float(match.group(1))
        if match.group(2) == "ms":
            value /= 1000.0
        elif match.group(2) == "min":
            value *= 60.0
        items.append({"unit": match.group(3).strip(), "seconds": round(value, 3)})
    items.sort(key=lambda item: item["seconds"], reverse=True)
    return items


def boot_report():
    rc, total, err = _run(["systemd-analyze"], timeout=8)
    _, critical, _ = _run(["systemd-analyze", "critical-chain", "--no-pager"], timeout=10)
    _, failed, _ = _run(
        ["systemctl", "--failed", "--no-legend", "--no-pager", "--plain"], timeout=8
    )
    failed_units = [
        line.split()[0]
        for line in failed.splitlines()
        if line.strip() and not line.strip().startswith("0 loaded")
    ]
    return {
        "ok": rc == 0,
        "total": total if rc == 0 else "",
        "error": err if rc != 0 else "",
        "blame": _blame()[:15],
        "critical": critical.splitlines()[:20],
        "failed": failed_units,
    }


def _command_block(args, timeout=12):
    rc, out, err = _run(args, timeout=timeout)
    header = "$ " + " ".join(args)
    body = out if rc == 0 else (err or out or "error")
    return header + "\n" + _redact(body), rc


def system_report():
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    target = REPORT_DIR / ("infinityos-report-%s.zip" % time.strftime("%Y%m%d-%H%M%S"))
    commands = [
        (["uname", "-a"], 6),
        (["sh", "-c", "cat /etc/os-release"], 6),
        (["lscpu"], 8),
        (["free", "-h"], 6),
        (["lsblk", "-f"], 8),
        (["lspci", "-nnk"], 12),
        (["df", "-h"], 6),
        (["systemctl", "--failed", "--no-pager", "--plain"], 8),
        (["systemd-analyze"], 8),
        (["systemd-analyze", "blame", "--no-pager"], 10),
        (["journalctl", "-b", "-p", "warning", "--no-pager", "-n", "500"], 15),
        (["pacman", "-Q"], 15),
    ]
    system_parts = ["InfinityOS system report", "generated: %s" % time.strftime("%Y-%m-%d %H:%M:%S"), ""]
    for args, timeout in commands:
        block, _ = _command_block(args, timeout)
        system_parts.append(block)
        system_parts.append("")
    configs = {}
    for rel in (
        ".config/infinityos/domicile/config.json",
        ".config/infinityos/shell.json",
        ".config/infinityos/oobe.json",
    ):
        text = _read(HOME / rel)
        if text:
            configs[rel] = _redact(text)
    try:
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("system.txt", "\n".join(system_parts))
            archive.writestr("packages.txt", _run(["pacman", "-Q"], timeout=20)[1])
            archive.writestr("journal-warnings.txt", _redact(
                _run(["journalctl", "-b", "-p", "warning", "--no-pager", "-n", "1000"],
                     timeout=20)[1]
            ))
            for rel, text in configs.items():
                archive.writestr("configs/" + rel.replace("/", "_"), text)
        size = target.stat().st_size
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": str(target), "bytes": size}


def health_report():
    batteries = []
    for bat in sorted(Path("/sys/class/power_supply").glob("BAT*")):
        def value(name):
            return _read(bat / name).strip()
        full = _read_int(bat / "energy_full")
        design = _read_int(bat / "energy_full_design")
        charge_full = _read_int(bat / "charge_full")
        charge_design = _read_int(bat / "charge_full_design")
        if full <= 0 and charge_full > 0:
            full, design = charge_full, charge_design
        health = round(100.0 * full / design, 1) if design > 0 and full > 0 else None
        batteries.append({
            "name": bat.name,
            "model": value("model_name"),
            "status": value("status"),
            "capacity": _read_int(bat / "capacity"),
            "health": health,
            "cycles": _read_int(bat / "cycle_count") or None,
            "technology": value("technology"),
            "energy_full_wh": round(full / 1_000_000.0, 2) if full > 0 else None,
            "energy_design_wh": round(design / 1_000_000.0, 2) if design > 0 else None,
            "power_w": round(_read_int(bat / "power_now") / 1_000_000.0, 2)
            if _read_int(bat / "power_now") > 0 else None,
            "temp_c": round(_read_int(bat / "temp") / 10.0, 1)
            if _read_int(bat / "temp") > 0 else None,
        })
    temperatures = []
    for zone in sorted(Path("/sys/class/thermal").glob("thermal_zone*")):
        name = _read(zone / "type").strip() or zone.name
        raw = _read_int(zone / "temp")
        if raw == 0:
            continue
        temp = raw / 1000.0 if abs(raw) > 1000 else float(raw)
        temperatures.append({"name": name, "c": round(temp, 1)})
    fans = []
    for hw in sorted(Path("/sys/class/hwmon").glob("hwmon*")):
        chip = _read(hw / "name").strip() or hw.name
        for fan in sorted(hw.glob("fan*_input")):
            rpm = _read_int(fan)
            if rpm > 0:
                fans.append({"chip": chip, "name": fan.stem, "rpm": rpm})
        for temp in sorted(hw.glob("temp*_input")):
            raw = _read_int(temp)
            if raw == 0:
                continue
            label = _read(hw / (temp.stem + "_label")).strip() or temp.stem
            temperatures.append({
                "name": "%s %s" % (chip, label),
                "c": round(raw / 1000.0, 1),
            })
    freq = _read_int("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq")
    return {
        "ok": True,
        "batteries": batteries,
        "temperatures": temperatures[:24],
        "fans": fans[:12],
        "cpu_mhz": round(freq / 1000.0) if freq > 0 else None,
        "governor": _read("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor").strip(),
    }


def _dns_servers():
    servers = []
    for line in _read("/etc/resolv.conf").splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0] == "nameserver":
            try:
                servers.append(str(ipaddress.ip_address(parts[1])))
            except ValueError:
                pass
    for fallback in ("1.1.1.1", "8.8.8.8", "9.9.9.9"):
        if fallback not in servers:
            servers.append(fallback)
    return servers


def _dns_probe(server, name="example.com", timeout=2.0):
    try:
        ipaddress.ip_address(server)
    except ValueError:
        return {"server": server, "ok": False, "ms": 0.0, "error": "bad address"}
    tid = int.from_bytes(os.urandom(2), "big")
    header = struct.pack("!HHHHHH", tid, 0x0100, 1, 0, 0, 0)
    qname = b"".join(bytes([len(part)]) + part.encode("ascii", "ignore")
                     for part in name.split(".")) + b"\x00"
    packet = header + qname + struct.pack("!HH", 1, 1)
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(timeout)
        started = time.perf_counter()
        sock.sendto(packet, (server, 53))
        data, _ = sock.recvfrom(2048)
        elapsed = (time.perf_counter() - started) * 1000.0
        if len(data) < 12:
            return {"server": server, "ok": False, "ms": round(elapsed, 1), "error": "short reply"}
        rid, _flags, _qd, answers, _ns, _ar = struct.unpack("!HHHHHH", data[:12])
        if rid != tid or answers < 1:
            return {"server": server, "ok": False, "ms": round(elapsed, 1), "error": "empty reply"}
        return {"server": server, "ok": True, "ms": round(elapsed, 1), "error": ""}
    except (OSError, socket.timeout) as exc:
        return {"server": server, "ok": False, "ms": 0.0, "error": str(exc)}
    finally:
        sock.close()


def dns_benchmark():
    results = []
    for server in _dns_servers():
        probes = [_dns_probe(server) for _ in range(2)]
        good = [probe["ms"] for probe in probes if probe["ok"]]
        best = min(good) if good else 0.0
        results.append({
            "server": server,
            "ok": bool(good),
            "ms": round(best, 1),
            "error": "" if good else (probes[0].get("error") or "no reply"),
        })
    results.sort(key=lambda item: (not item["ok"], item["ms"] if item["ok"] else 99999))
    return {"ok": True, "servers": results}


def _split_nmcli(line):
    parts = []
    current = []
    escaped = False
    for char in line:
        if escaped:
            current.append(char)
            escaped = False
        elif char == "\\":
            escaped = True
        elif char == ":":
            parts.append("".join(current))
            current = []
        else:
            current.append(char)
    parts.append("".join(current))
    return parts


def _wifi_name():
    rc, out, _ = _run(["nmcli", "-t", "-f", "NAME,TYPE,DEVICE", "connection", "show", "--active"], timeout=8)
    if rc != 0:
        return ""
    for line in out.splitlines():
        parts = _split_nmcli(line)
        if len(parts) >= 2 and parts[1].startswith("802-11-wireless"):
            return parts[0]
    return ""


def _wifi_qr_data_url(text):
    try:
        import qrcode  # type: ignore
        image = qrcode.make(text)
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return base64.b64encode(buffer.getvalue()).decode("ascii")
    except Exception:
        pass
    try:
        proc = subprocess.run(
            ["qrencode", "-t", "PNG", "-o", "-", text],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=6,
        )
        if proc.returncode == 0 and proc.stdout:
            return base64.b64encode(proc.stdout).decode("ascii")
    except (OSError, subprocess.SubprocessError):
        pass
    return ""


def _wifi_escape(value):
    return "".join("\\" + char if char in "\\;,:\"" else char for char in value)


def wifi_qr():
    if shutil.which("nmcli") is None:
        return {"ok": False, "error": "NetworkManager CLI не найден"}
    name = _wifi_name()
    if name == "":
        return {"ok": False, "error": "Нет активного Wi-Fi подключения"}
    ssid = _run(["nmcli", "-g", "802-11-wireless.ssid", "connection", "show", name], timeout=6)[1]
    if ssid == "":
        ssid = name
    keymgmt = _run(
        ["nmcli", "-g", "802-11-wireless-security.key-mgmt", "connection", "show", name],
        timeout=6,
    )[1].strip().lower()
    password = _run(
        ["nmcli", "-s", "-g", "802-11-wireless-security.psk", "connection", "show", name],
        timeout=6,
    )[1].strip()
    security = "WPA" if keymgmt in ("wpa-psk", "wpa-eap", "sae") else (
        "WEP" if keymgmt == "wep" else "nopass"
    )
    text = "WIFI:T:%s;S:%s;" % (security, _wifi_escape(ssid))
    if password:
        text += "P:%s;" % _wifi_escape(password)
    text += ";"
    png = _wifi_qr_data_url(text)
    if png == "":
        return {"ok": False, "error": "Не удалось создать QR (qrencode/qrcode)"}
    return {
        "ok": True,
        "ssid": ssid,
        "security": security,
        "has_password": bool(password),
        "data_url": "data:image/png;base64," + png,
    }


def wake_on_lan(mac):
    cleaned = re.sub(r"[^0-9a-fA-F]", "", str(mac or ""))
    if len(cleaned) != 12:
        return {"ok": False, "error": "Нужен MAC вида AA:BB:CC:DD:EE:FF"}
    payload = b"\xff" * 6 + bytes.fromhex(cleaned) * 16
    targets = ["255.255.255.255"]
    rc, out, _ = _run(["ip", "route", "show", "default"], timeout=5)
    if rc == 0 and out:
        match = re.search(r"default via (\S+) dev (\S+)", out)
        if match:
            gateway, device = match.group(1), match.group(2)
            addr = _run(["ip", "-4", "-o", "addr", "show", "dev", device], timeout=5)[1]
            cidr = re.search(r"inet (\S+)", addr)
            if cidr:
                try:
                    network = ipaddress.ip_interface(cidr.group(1)).network
                    targets.append(str(network.broadcast_address))
                except ValueError:
                    pass
    sent = []
    for target in dict.fromkeys(targets):
        for port in (9, 7):
            try:
                sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
                sock.sendto(payload, (target, port))
                sock.close()
                sent.append("%s:%d" % (target, port))
            except OSError:
                pass
    return {"ok": bool(sent), "mac": cleaned.upper(), "sent": sent,
            "error": "" if sent else "Не удалось отправить magic packet"}


def network_doctor():
    rc, route, _ = _run(["ip", "route", "show", "default"], timeout=5)
    gateway = ""
    match = re.search(r"default via (\S+)", route)
    if match:
        gateway = match.group(1)
    interfaces = _run(["ip", "-brief", "address", "show"], timeout=5)[1].splitlines()
    dns = _dns_servers()
    checks = []
    if gateway:
        rc, out, err = _run(["ping", "-c", "1", "-W", "2", gateway], timeout=5)
        checks.append({"id": "gateway", "label": "Шлюз", "ok": rc == 0,
                       "detail": gateway if rc == 0 else (err or "нет ответа")})
    else:
        checks.append({"id": "gateway", "label": "Шлюз", "ok": False,
                       "detail": "маршрут по умолчанию не найден"})
    rc, out, err = _run(["ping", "-c", "1", "-W", "2", "1.1.1.1"], timeout=5)
    checks.append({"id": "internet", "label": "Интернет (ICMP)", "ok": rc == 0,
                   "detail": "1.1.1.1" if rc == 0 else (err or "нет ответа")})
    rc, out, err = _run(["getent", "hosts", "example.com"], timeout=6)
    checks.append({"id": "dns", "label": "DNS", "ok": rc == 0,
                   "detail": out.splitlines()[0] if rc == 0 and out else (err or "не разрешается")})
    rc, out, err = _run(
        ["curl", "-sS", "-o", "/dev/null", "-w", "%{http_code} %{time_total}",
         "--max-time", "6", "https://example.com"], timeout=9,
    )
    checks.append({"id": "https", "label": "HTTPS", "ok": rc == 0 and out.split()[0:1] not in ([""], ["000"]),
                   "detail": out if out else (err or "нет ответа")})
    return {
        "ok": True,
        "gateway": gateway,
        "interfaces": interfaces,
        "dns": dns,
        "checks": checks,
    }


_SERVICES = {
    22: "SSH", 53: "DNS", 80: "HTTP", 111: "rpcbind", 139: "SMB", 443: "HTTPS",
    445: "SMB", 631: "CUPS", 3389: "RDP", 5353: "mDNS", 5900: "VNC",
    6333: "Qdrant", 6334: "Qdrant gRPC", 8787: "Infinity shell",
}


def open_ports():
    rc, out, err = _run(["ss", "-tulnH"], timeout=8)
    if rc != 0:
        rc, out, err = _run(["ss", "-tuln"], timeout=8)
    ports = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        proto, state, local = parts[0], parts[1], parts[4]
        if local.startswith("["):
            end = local.rfind("]")
            address = local[1:end] if end > 0 else local
            port = local[end + 2:] if end > 0 and local[end + 1:end + 2] == ":" else ""
        else:
            address, _, port = local.rpartition(":")
        if not port.isdigit():
            continue
        number = int(port)
        scope = "all" if address in ("0.0.0.0", "*", "::") else (
            "local" if address.startswith("127.") or address == "::1" else "lan"
        )
        ports.append({
            "proto": proto,
            "state": state,
            "address": address,
            "port": number,
            "service": _SERVICES.get(number, ""),
            "scope": scope,
        })
    ports.sort(key=lambda item: (item["port"], item["proto"]))
    return {"ok": True, "ports": ports, "error": err if rc != 0 else ""}


def login_history():
    last = _run(["last", "-n", "20", "-w"], timeout=8)
    failed = _run(["lastb", "-n", "20", "-w"], timeout=8)
    sessions = _run(["loginctl", "list-sessions", "--no-legend"], timeout=6)
    who = _run(["who", "-a"], timeout=6)
    return {
        "ok": True,
        "last": last[1].splitlines() if last[0] == 0 else [],
        "failed": failed[1].splitlines() if failed[0] == 0 else [],
        "failed_error": "" if failed[0] == 0 else failed[2],
        "sessions": sessions[1].splitlines() if sessions[0] == 0 else [],
        "who": who[1].splitlines() if who[0] == 0 else [],
    }


def permissions_audit():
    world_writable = _run(
        ["find", str(HOME), "-xdev", "-maxdepth", "6", "-type", "f", "-perm", "-0002"],
        timeout=20,
    )[1].splitlines()
    suid = _run(
        ["find", "/usr/bin", "/usr/sbin", "/usr/local/bin", "-xdev", "-type", "f",
         "(", "-perm", "-4000", "-o", "-perm", "-2000", ")", "-print"],
        timeout=15,
    )[1].splitlines()
    crontab = _run(["crontab", "-l"], timeout=6)
    cron_files = []
    for root in ("/etc/cron.d", "/etc/cron.daily", "/etc/cron.weekly", "/etc/cron.monthly"):
        path = Path(root)
        if path.is_dir():
            cron_files.extend(str(item) for item in sorted(path.iterdir()) if item.is_file())
    timers = _run(["systemctl", "list-timers", "--no-pager", "--no-legend"], timeout=8)[1].splitlines()
    user_timers = _run(["systemctl", "--user", "list-timers", "--no-pager", "--no-legend"], timeout=8)[1].splitlines()
    return {
        "ok": True,
        "world_writable": world_writable[:200],
        "world_writable_total": len(world_writable),
        "suid": suid[:200],
        "suid_total": len(suid),
        "crontab": crontab[1].splitlines() if crontab[0] == 0 else [],
        "cron_files": cron_files[:100],
        "timers": timers[:100],
        "user_timers": user_timers[:100],
    }


def startup_impact():
    enabled = _run(
        ["systemctl", "list-unit-files", "--state=enabled", "--no-pager", "--no-legend"],
        timeout=10,
    )[1].splitlines()
    autostart = []
    for root in (HOME / ".config/autostart", Path("/etc/xdg/autostart")):
        if not root.is_dir():
            continue
        for path in sorted(root.glob("*.desktop")):
            text = _read(path)
            name = ""
            exec_line = ""
            hidden = False
            for line in text.splitlines():
                if line.startswith("Name=") and not name:
                    name = line.split("=", 1)[1].strip()
                elif line.startswith("Exec=") and not exec_line:
                    exec_line = line.split("=", 1)[1].strip()
                elif line.startswith("Hidden="):
                    hidden = line.split("=", 1)[1].strip().lower() == "true"
            if not hidden:
                autostart.append({"name": name or path.stem, "exec": exec_line, "path": str(path)})
    return {
        "ok": True,
        "blame": _blame()[:15],
        "enabled": [line.split()[0] for line in enabled if line.strip()][:120],
        "autostart": autostart[:60],
    }


def _du_bytes(path):
    rc, out, _ = _run(["du", "-sb", str(path)], timeout=12)
    if rc != 0 or not out:
        return 0
    try:
        return int(out.split()[0])
    except (ValueError, IndexError):
        return 0


def cleanup_scan():
    items = []
    for item_id, label, path in (
        ("thumbnails", "Кэш миниатюр", HOME / ".cache/thumbnails"),
        ("trash", "Корзина", HOME / ".local/share/Trash"),
        ("journal", "Журнал systemd", Path("/var/log/journal")),
        ("pacman", "Кэш пакетов pacman", Path("/var/cache/pacman/pkg")),
    ):
        size = _du_bytes(path) if path.exists() else 0
        items.append({"id": item_id, "label": label, "bytes": size, "path": str(path)})
    flatpak = _run(["flatpak", "list", "--runtime", "--columns=application"], timeout=12)
    items.append({
        "id": "flatpak",
        "label": "Flatpak: удалить неиспользуемые рантаймы",
        "bytes": 0,
        "path": "",
        "note": "%d runtime" % len([line for line in flatpak[1].splitlines() if line.strip()])
        if flatpak[0] == 0 else "flatpak недоступен",
    })
    docker = _run(["docker", "system", "df"], timeout=20)
    podman = _run(["podman", "system", "df"], timeout=20)
    return {
        "ok": True,
        "items": items,
        "docker": docker[1] if docker[0] == 0 else docker[2],
        "podman": podman[1] if podman[0] == 0 else podman[2],
    }


def _cleanup_journal():
    return _run(["sudo", "-n", HELPER, "cleanup-journal"], timeout=60)


def _cleanup_pacman():
    return _run(["sudo", "-n", HELPER, "cleanup-pacman"], timeout=120)


def cleanup(action, confirm=False):
    if not confirm:
        return {"ok": False, "error": "Нужно подтверждение"}
    action = str(action or "")
    output = ""
    rc = 1
    if action == "thumbnails":
        path = HOME / ".cache/thumbnails"
        shutil.rmtree(path, ignore_errors=True)
        path.mkdir(parents=True, exist_ok=True)
        rc, output = 0, "Кэш миниатюр очищен"
    elif action == "trash":
        for part in ("files", "info", "expunged"):
            path = HOME / ".local/share/Trash" / part
            if path.is_dir():
                for child in path.iterdir():
                    if child.is_symlink() or not child.is_dir():
                        try:
                            child.unlink()
                        except OSError:
                            pass
                    else:
                        shutil.rmtree(child, ignore_errors=True)
        rc, output = 0, "Корзина очищена"
    elif action == "flatpak":
        rc, output, err = _run(["flatpak", "uninstall", "--unused", "-y"], timeout=120)
        output = output or err
    elif action == "journal":
        rc, output, err = _cleanup_journal()
        output = output or err
    elif action == "pacman":
        rc, output, err = _cleanup_pacman()
        output = output or err
    elif action in ("docker", "podman"):
        rc, output, err = _run([action, "system", "prune", "-f"], timeout=120)
        output = output or err
    else:
        return {"ok": False, "error": "Неизвестное действие"}
    return {"ok": rc == 0, "action": action, "output": _redact(output)[-4000:]}


def smart_test(device):
    device = str(device or "").strip()
    if not re.fullmatch(r"/dev/(sd[a-z]|nvme\d+n\d+|vd[a-z]|mmcblk\d+)", device):
        return {"ok": False, "error": "Некорректное имя устройства"}
    if not Path(device).exists():
        return {"ok": False, "error": "Устройство не найдено"}
    rc, out, err = _run(["sudo", "-n", HELPER, "smart-test", device], timeout=25)
    return {"ok": rc == 0, "device": device, "output": _redact(out or err)[-2000:]}


def checksum(path, algorithm="sha256"):
    algorithms = {"md5", "sha1", "sha256", "sha512"}
    algorithm = str(algorithm or "sha256").lower()
    if algorithm not in algorithms:
        return {"ok": False, "error": "Неподдерживаемый алгоритм"}
    raw = str(path or "").strip()
    if raw == "":
        return {"ok": False, "error": "Укажите файл"}
    target = Path(raw).expanduser()
    if not target.is_absolute():
        target = HOME / target
    try:
        target = target.resolve()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    if not target.is_file():
        return {"ok": False, "error": "Файл не найден"}
    digest = hashlib.new(algorithm)
    started = time.perf_counter()
    try:
        with target.open("rb") as handle:
            while True:
                chunk = handle.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
        elapsed = time.perf_counter() - started
        stat = target.stat()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {
        "ok": True,
        "path": str(target),
        "algorithm": algorithm,
        "hash": digest.hexdigest(),
        "bytes": stat.st_size,
        "seconds": round(elapsed, 2),
    }


def ocr_image(path, lang="rus+eng"):
    raw = str(path or "").strip()
    if raw == "":
        return {"ok": False, "error": "Укажите изображение"}
    target = Path(raw).expanduser()
    if not target.is_absolute():
        target = HOME / target
    if not target.is_file():
        return {"ok": False, "error": "Файл не найден"}
    if shutil.which("tesseract") is None:
        return {"ok": False, "error": "Tesseract не установлен"}
    language = str(lang or "rus+eng")
    if language not in ("rus+eng", "rus", "eng"):
        language = "rus+eng"
    available = {item.stem for item in Path("/usr/share/tessdata").glob("*.traineddata")}
    requested = [part for part in language.split("+") if part in available]
    if not requested:
        return {"ok": False, "error": "Нет языковых данных Tesseract"}
    language = "+".join(requested)
    started = time.perf_counter()
    rc, out, err = _run(
        ["tesseract", str(target), "stdout", "-l", language, "--psm", "6"],
        timeout=90,
    )
    if rc != 0:
        return {"ok": False, "error": err or "Tesseract завершился с ошибкой"}
    text = out[:20000]
    return {
        "ok": True,
        "text": text,
        "chars": len(text),
        "language": language,
        "seconds": round(time.perf_counter() - started, 2),
    }


def password_generate(length=20, lower=True, upper=True, digits=True, symbols=True):
    try:
        length = int(length)
    except (TypeError, ValueError):
        length = 20
    length = max(8, min(128, length))
    pools = []
    if lower:
        pools.append("abcdefghijkmnopqrstuvwxyz")
    if upper:
        pools.append("ABCDEFGHJKLMNPQRSTUVWXYZ")
    if digits:
        pools.append("23456789")
    if symbols:
        pools.append("!@#$%^&*()-_=+[]{};:,.?")
    if not pools:
        return {"ok": False, "error": "Выберите хотя бы один набор символов"}
    rng = secrets.SystemRandom()
    chars = [rng.choice(pool) for pool in pools]
    alphabet = "".join(pools)
    chars.extend(rng.choice(alphabet) for _ in range(max(0, length - len(chars))))
    rng.shuffle(chars)
    value = "".join(chars[:length])
    entropy = round(length * (len(alphabet).bit_length() - 1), 1)
    return {"ok": True, "password": value, "length": len(value), "entropy": entropy}


def totp(secret):
    cleaned = re.sub(r"[\s-]+", "", str(secret or "")).upper()
    if cleaned == "":
        return {"ok": False, "error": "Укажите Base32-секрет"}
    padded = cleaned + "=" * ((8 - len(cleaned) % 8) % 8)
    try:
        key = base64.b32decode(padded, casefold=True)
    except (ValueError, binascii.Error):
        return {"ok": False, "error": "Некорректный Base32-секрет"}
    counter = int(time.time()) // 30
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    remaining = 30 - (time.time() % 30)
    return {"ok": True, "code": "%06d" % (code % 1_000_000),
            "remaining": int(remaining), "period": 30}


def docker_usage():
    docker = _run(["docker", "system", "df"], timeout=20)
    podman = _run(["podman", "system", "df"], timeout=20)
    return {
        "ok": True,
        "docker": docker[1] if docker[0] == 0 else docker[2],
        "podman": podman[1] if podman[0] == 0 else podman[2],
    }


def handle_get(tail):
    handlers = {
        "boot": boot_report,
        "health": health_report,
        "network-doctor": network_doctor,
        "dns": dns_benchmark,
        "wifi-qr": wifi_qr,
        "ports": open_ports,
        "logins": login_history,
        "permissions": permissions_audit,
        "startup": startup_impact,
        "cleanup-scan": cleanup_scan,
        "docker": docker_usage,
    }
    handler = handlers.get(tail)
    if handler is None:
        return {"ok": False, "error": "Неизвестная утилита"}
    try:
        return handler()
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def handle_post(tail, data):
    data = data if isinstance(data, dict) else {}
    try:
        if tail == "report":
            return system_report()
        if tail == "wol":
            return wake_on_lan(data.get("mac") or "")
        if tail == "smart-test":
            return smart_test(data.get("device") or "")
        if tail == "cleanup":
            return cleanup(data.get("action") or "", data.get("confirm") is True)
        if tail == "checksum":
            return checksum(data.get("path") or "", data.get("algorithm") or "sha256")
        if tail == "ocr":
            return ocr_image(data.get("path") or "", data.get("lang") or "rus+eng")
        if tail == "password":
            return password_generate(
                data.get("length", 20),
                data.get("lower", True) is not False,
                data.get("upper", True) is not False,
                data.get("digits", True) is not False,
                data.get("symbols", True) is not False,
            )
        if tail == "totp":
            return totp(data.get("secret") or "")
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": "Неизвестная утилита"}
