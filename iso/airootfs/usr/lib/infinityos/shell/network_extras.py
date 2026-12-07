"""Сеть: VPN, captive portal, proxy (J9)."""
from __future__ import annotations

import os
import shutil
import subprocess


def _run(args, timeout=6):
    try:
        proc = subprocess.run(args, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=timeout)
        return proc.returncode, proc.stdout.decode("utf-8", "replace"), \
            proc.stderr.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, "", str(exc)


def status():
    result = {"ok": True, "available": shutil.which("nmcli") is not None,
              "vpn": [], "connectivity": "", "captive": False, "proxy": {},
              "modems": modems()}
    if result["available"]:
        rc, out, _ = _run(["nmcli", "-t", "-f", "RUNNING,STATE,CONNECTIVITY",
                           "general"])
        if rc == 0 and out.strip():
            parts = out.strip().split(":")
            result["state"] = parts[1] if len(parts) > 1 else ""
            result["connectivity"] = parts[2] if len(parts) > 2 else ""
        rc, out, _ = _run(["nmcli", "-t", "-f", "NAME,TYPE,DEVICE", "connection",
                           "show"])
        if rc == 0:
            for line in out.splitlines():
                parts = line.split(":")
                if len(parts) >= 2 and (
                    "vpn" in parts[1].lower()
                    or "wireguard" in parts[1].lower()
                ):
                    result["vpn"].append({"name": parts[0], "type": parts[1],
                                          "device": parts[2] if len(parts) > 2 else ""})
    try:
        rc, out, _ = _run(["gsettings", "get", "org.gnome.system.proxy", "mode"])
        if rc == 0:
            result["proxy"]["mode"] = out.strip().strip("'")
    except Exception:
        pass
    result["captive"] = result.get("connectivity", "").lower() in ("portal", "limited")
    return result


def connect_vpn(name, up=True):
    name = str(name or "").strip()
    if not name or not shutil.which("nmcli"):
        return {"ok": False, "error": "VPN не найден"}
    rc, _out, err = _run(["nmcli", "connection", "up" if up else "down", name],
                         timeout=30)
    return {"ok": rc == 0, "error": err.strip()}


def import_vpn(path, name="", kind=""):
    """Import an OpenVPN/WireGuard profile into NetworkManager."""
    path = str(path or "").strip()
    if not path or not shutil.which("nmcli"):
        return {"ok": False, "error": "VPN-профиль не найден"}
    if not os.path.isfile(path):
        return {"ok": False, "error": "файл VPN-профиля не найден"}
    if not kind:
        kind = "wireguard" if path.lower().endswith(".conf") else "openvpn"
    if kind not in ("openvpn", "wireguard"):
        return {"ok": False, "error": "поддерживаются OpenVPN и WireGuard"}
    rc, out, err = _run(["nmcli", "connection", "import", "type", kind,
                         "file", path], timeout=40)
    if rc != 0:
        return {"ok": False, "error": (err or out).strip()}
    imported = ""
    for line in out.splitlines():
        marker = "connection '"
        if marker in line:
            imported = line.split(marker, 1)[1].split("'", 1)[0]
            break
    if imported and name.strip():
        _run(["nmcli", "connection", "modify", imported,
              "connection.id", name.strip()], timeout=15)
        imported = name.strip()
    return {"ok": True, "name": imported, **status()}


def modems():
    """List ModemManager modems without requiring the caller to parse mmcli."""
    if not shutil.which("mmcli"):
        return {"available": False, "items": []}
    rc, out, _ = _run(["mmcli", "-L"], timeout=6)
    ids = []
    if rc == 0:
        for line in out.splitlines():
            marker = "/Modem/"
            if marker in line:
                ids.append(line.split(marker, 1)[1].split()[0].strip())
    items = []
    for ident in ids:
        rc, text, _ = _run(["mmcli", "-m", ident, "--output-keyvalue"], timeout=6)
        if rc != 0:
            continue
        values = {}
        for line in text.splitlines():
            if ":" in line:
                key, value = line.split(":", 1)
                values[key.strip()] = value.strip()
        items.append({
            "id": ident,
            "state": values.get("modem.generic.state", ""),
            "operator": values.get("modem.generic.operator-name", ""),
            "signal": values.get("modem.generic.signal-quality.value", ""),
            "access": values.get("modem.generic.access-technologies", ""),
            "apn": values.get("modem.3gpp.apn", ""),
            "connection": values.get("modem.generic.state", "").lower() == "connected",
        })
    return {"available": True, "items": items}


def modem_action(ident, action, apn=""):
    ident = str(ident or "").strip()
    if not ident.isdigit() or not shutil.which("mmcli"):
        return {"ok": False, "error": "модем не найден"}
    if action == "connect":
        apn = str(apn or "").strip()
        if not apn:
            return {"ok": False, "error": "укажите APN"}
        rc, out, err = _run(["mmcli", "-m", ident,
                             "--simple-connect=apn=%s" % apn], timeout=60)
    elif action == "disconnect":
        rc, out, err = _run(["mmcli", "-m", ident, "--disconnect"], timeout=30)
    else:
        return {"ok": False, "error": "неизвестное действие модема"}
    return {"ok": rc == 0, "error": (err or out).strip(), **status()}


def set_proxy(mode="none", host="", port=0):
    mode = mode if mode in ("none", "manual", "auto") else "none"
    if not shutil.which("gsettings"):
        return {"ok": False, "error": "gsettings недоступен"}
    rc, _, err = _run(["gsettings", "set", "org.gnome.system.proxy", "mode", mode])
    if rc != 0:
        return {"ok": False, "error": err.strip()}
    if mode == "manual":
        _run(["gsettings", "set", "org.gnome.system.proxy.http", "host", str(host)])
        _run(["gsettings", "set", "org.gnome.system.proxy.http", "port", str(int(port or 0))])
        _run(["gsettings", "set", "org.gnome.system.proxy.https", "host", str(host)])
        _run(["gsettings", "set", "org.gnome.system.proxy.https", "port", str(int(port or 0))])
    return {"ok": True, **status()}
