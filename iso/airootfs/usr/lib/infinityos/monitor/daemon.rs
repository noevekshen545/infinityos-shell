// Infinity OS resource monitor daemon.
//
// Reads /proc directly and emits the same JSON shape as
// system.performance_status(), plus per-core CPU, network counters and
// rates. No external crates: builds with plain rustc (musl static).
//
// Usage:
//   infinity-monitor --once            # print one sample to stdout
//   infinity-monitor --out PATH        # write a sample every second

use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::{self, Write};
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const HZ: f64 = 100.0; // Linux USER_HZ for /proc/*/stat
const PAGE: u64 = 4096;

#[derive(Clone, Copy, Default)]
struct CpuTimes {
    total: u64,
    idle: u64,
}

#[derive(Clone)]
struct ProcStat {
    pid: i64,
    ppid: i64,
    name: String,
    state: String,
    uid: u32,
    ticks: u64,
    rss: u64,
    start: u64,
}

#[derive(Clone, Copy, Default)]
struct NetStat {
    rx: u64,
    tx: u64,
}

#[derive(Clone, Default)]
struct AudioState {
    ok: bool,
    volume: u32,
    muted: bool,
}

#[derive(Clone, Default)]
struct MediaState {
    active: bool,
    playing: bool,
    title: String,
    artist: String,
    album: String,
    art: String,
    player: String,
    position: f64,
    duration: f64,
}

#[derive(Clone, Default)]
struct PanelState {
    audio: AudioState,
    media: MediaState,
    ssid: String,
    network_name: String,
    bluetooth: bool,
    battery: u32,
    charging: bool,
    battery_present: bool,
    brightness: u32,
    brightness_present: bool,
    process_count: usize,
}

struct PanelTimes {
    audio: Instant,
    media: Instant,
    network: Instant,
    bluetooth: Instant,
}

impl PanelTimes {
    fn new() -> Self {
        let old = Instant::now()
            .checked_sub(Duration::from_secs(3600))
            .unwrap_or_else(Instant::now);
        Self {
            audio: old,
            media: old,
            network: old,
            bluetooth: old,
        }
    }
}

struct Sample {
    cpu: CpuTimes,
    cores: Vec<CpuTimes>,
    procs: Vec<ProcStat>,
    mem: HashMap<String, u64>,
    load: (f64, f64, f64),
    uptime: f64,
    net: NetStat,
    at: Instant,
}

fn read(path: &str) -> Option<String> {
    fs::read_to_string(path).ok()
}

fn cpu_times(line: &str) -> Option<CpuTimes> {
    let mut vals: Vec<u64> = Vec::new();
    for part in line.split_whitespace().skip(1).take(8) {
        vals.push(part.parse().ok()?);
    }
    if vals.len() < 4 {
        return None;
    }
    let idle = vals[3] + vals.get(4).copied().unwrap_or(0);
    Some(CpuTimes {
        total: vals.iter().sum(),
        idle,
    })
}

fn sample_cpu() -> (CpuTimes, Vec<CpuTimes>) {
    let mut total = CpuTimes::default();
    let mut cores = Vec::new();
    if let Some(text) = read("/proc/stat") {
        for line in text.lines() {
            if line.starts_with("cpu ") {
                total = cpu_times(line).unwrap_or_default();
            } else if line.starts_with("cpu") {
                if let Some(t) = cpu_times(line) {
                    cores.push(t);
                }
            }
        }
    }
    (total, cores)
}

fn sample_procs() -> Vec<ProcStat> {
    let mut out = Vec::new();
    let dir = match fs::read_dir("/proc") {
        Ok(d) => d,
        Err(_) => return out,
    };
    for entry in dir.flatten() {
        let name = entry.file_name();
        let pid: i64 = match name.to_string_lossy().parse() {
            Ok(v) => v,
            Err(_) => continue,
        };
        let text = match read(&format!("/proc/{}/stat", pid)) {
            Some(v) => v,
            None => continue,
        };
        let open = match text.find('(') {
            Some(v) => v,
            None => continue,
        };
        let close = match text.rfind(')') {
            Some(v) => v,
            None => continue,
        };
        if close <= open || close + 2 > text.len() {
            continue;
        }
        let comm = text[open + 1..close].to_string();
        let rest: Vec<&str> = text[close + 2..].split_whitespace().collect();
        if rest.len() < 22 {
            continue;
        }
        let utime: u64 = rest[11].parse().unwrap_or(0);
        let stime: u64 = rest[12].parse().unwrap_or(0);
        let start: u64 = rest[19].parse().unwrap_or(0);
        let rss: u64 = rest[21].parse().unwrap_or(0);
        let ppid = rest[1].parse().unwrap_or(0);
        let state = rest[0].chars().next().unwrap_or('?').to_string();
        let uid = entry.metadata().map(|meta| meta.uid()).unwrap_or(0);
        out.push(ProcStat {
            pid,
            ppid,
            name: comm,
            state,
            uid,
            ticks: utime + stime,
            rss: rss.saturating_mul(PAGE),
            start,
        });
    }
    out
}

fn sample_mem() -> HashMap<String, u64> {
    let mut map = HashMap::new();
    if let Some(text) = read("/proc/meminfo") {
        for line in text.lines() {
            let mut parts = line.split_whitespace();
            let key = match parts.next() {
                Some(v) => v.trim_end_matches(':'),
                None => continue,
            };
            if let Some(raw) = parts.next() {
                if let Ok(kb) = raw.parse::<u64>() {
                    map.insert(key.to_string(), kb.saturating_mul(1024));
                }
            }
        }
    }
    map
}

fn sample_load() -> (f64, f64, f64) {
    match read("/proc/loadavg") {
        Some(text) => {
            let p: Vec<f64> = text
                .split_whitespace()
                .take(3)
                .filter_map(|v| v.parse().ok())
                .collect();
            if p.len() == 3 {
                (p[0], p[1], p[2])
            } else {
                (0.0, 0.0, 0.0)
            }
        }
        None => (0.0, 0.0, 0.0),
    }
}

fn sample_uptime() -> f64 {
    read("/proc/uptime")
        .and_then(|t| t.split_whitespace().next().and_then(|v| v.parse().ok()))
        .unwrap_or(0.0)
}

fn sample_net() -> NetStat {
    let mut net = NetStat::default();
    if let Some(text) = read("/proc/net/dev") {
        for line in text.lines().skip(2) {
            if let Some((iface, data)) = line.split_once(':') {
                if iface.trim() == "lo" {
                    continue;
                }
                let vals: Vec<u64> = data
                    .split_whitespace()
                    .filter_map(|v| v.parse().ok())
                    .collect();
                if vals.len() >= 9 {
                    net.rx = net.rx.saturating_add(vals[0]);
                    net.tx = net.tx.saturating_add(vals[8]);
                }
            }
        }
    }
    net
}

fn sample() -> Sample {
    let (cpu, cores) = sample_cpu();
    Sample {
        cpu,
        cores,
        procs: sample_procs(),
        mem: sample_mem(),
        load: sample_load(),
        uptime: sample_uptime(),
        net: sample_net(),
        at: Instant::now(),
    }
}

fn command_output(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

fn sample_audio() -> AudioState {
    let mut state = AudioState::default();
    if let Some(text) = command_output(
        "pactl",
        &["get-sink-volume", "@DEFAULT_SINK@"],
    ) {
        for token in text.split_whitespace() {
            let clean = token.trim_end_matches(',');
            if let Some(percent) = clean.strip_suffix('%') {
                if let Ok(value) = percent.parse::<u32>() {
                    state.volume = value;
                    state.ok = true;
                    break;
                }
            }
        }
    }
    if state.ok {
        if let Some(text) = command_output(
            "pactl",
            &["get-sink-mute", "@DEFAULT_SINK@"],
        ) {
            state.muted = text.to_ascii_lowercase().contains("yes");
        }
        return state;
    }
    // PipeWire fallback: "Volume: 0.50 [MUTED]".
    if let Some(text) = command_output(
        "wpctl",
        &["get-volume", "@DEFAULT_AUDIO_SINK@"],
    ) {
        let lower = text.to_ascii_lowercase();
        state.muted = lower.contains("muted");
        for token in lower.split_whitespace() {
            if let Ok(value) = token.parse::<f64>() {
                state.volume = (value * 100.0).round().clamp(0.0, 150.0) as u32;
                state.ok = true;
                break;
            }
        }
    }
    state
}

fn sample_media() -> MediaState {
    let format = "{{status}}\t{{title}}\t{{artist}}\t{{album}}\t{{mpris:length}}\t{{mpris:artUrl}}\t{{playerName}}";
    let mut state = MediaState::default();
    let metadata = match command_output("playerctl", &["metadata", "--format", format]) {
        Some(value) => value,
        None => return state,
    };
    let parts: Vec<&str> = metadata
        .trim_end_matches(|character| character == '\r' || character == '\n')
        .split('\t')
        .collect();
    if parts.len() < 2 {
        return state;
    }
    let status = parts[0].trim().to_ascii_lowercase();
    let title = parts[1].trim().to_string();
    if title.is_empty() || status == "stopped" || status == "no players found" {
        return state;
    }
    state.active = true;
    state.playing = status.contains("playing");
    state.title = title;
    state.artist = parts.get(2).map(|v| v.trim().to_string()).unwrap_or_default();
    state.album = parts.get(3).map(|v| v.trim().to_string()).unwrap_or_default();
    state.art = parts
        .get(5)
        .map(|v| v.trim().to_string())
        .filter(|v| v.starts_with("http") || v.starts_with("data:"))
        .unwrap_or_default();
    state.player = parts.get(6).map(|v| v.trim().to_string()).unwrap_or_default();
    let raw_length = parts
        .get(4)
        .and_then(|v| v.trim().parse::<f64>().ok())
        .unwrap_or(0.0);
    state.duration = if raw_length > 100_000.0 {
        raw_length / 1_000_000.0
    } else {
        raw_length
    };
    if let Some(position) = command_output("playerctl", &["position"])
        .and_then(|v| v.trim().parse::<f64>().ok())
    {
        state.position = position.max(0.0);
    }
    if state.duration > 0.0 {
        state.position = state.position.min(state.duration);
    }
    state
}

fn sample_ssid() -> String {
    let text = match command_output(
        "nmcli",
        &["-t", "-f", "ACTIVE,SSID", "dev", "wifi"],
    ) {
        Some(value) => value,
        None => return String::new(),
    };
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("yes:") {
            return rest.trim().replace("\\:", ":").to_string();
        }
    }
    String::new()
}

fn sample_connection() -> String {
    let text = match command_output(
        "nmcli",
        &["-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "status"],
    ) {
        Some(value) => value,
        None => return String::new(),
    };
    for line in text.lines() {
        // `nmcli -t` escapes a colon in a connection name as `\:`; splitn
        // keeps the rest of the line so the name survives.  A device can be
        // "connected (externally)" too, so match the prefix.
        let mut parts = line.splitn(4, ':');
        let device = parts.next().unwrap_or("").trim();
        let _kind = parts.next().unwrap_or("").trim();
        let state = parts.next().unwrap_or("").trim();
        let connection = parts.next().unwrap_or("").trim();
        if !state.starts_with("connected") {
            continue;
        }
        let name = connection.replace("\\:", ":").replace("\\\\", "\\");
        if !name.is_empty() && name != "--" {
            return name;
        }
        if !device.is_empty() {
            return device.to_string();
        }
    }
    String::new()
}

fn sample_bluetooth() -> bool {
    command_output("bluetoothctl", &["show"])
        .map(|text| {
            text.lines().any(|line| {
                line.trim()
                    .to_ascii_lowercase()
                    .starts_with("powered: yes")
            })
        })
        .unwrap_or(false)
}

fn sample_battery() -> (u32, bool, bool) {
    if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
        for entry in entries.flatten() {
            let path = entry.path();
            let kind = read(path.join("type").to_string_lossy().as_ref()).unwrap_or_default();
            if !kind.trim().eq_ignore_ascii_case("Battery") {
                continue;
            }
            let capacity = read(path.join("capacity").to_string_lossy().as_ref())
                .and_then(|v| v.trim().parse::<u32>().ok())
                .unwrap_or(0);
            let status = read(path.join("status").to_string_lossy().as_ref())
                .unwrap_or_default()
                .to_ascii_lowercase();
            return (
                capacity.min(100),
                status.contains("charging"),
                true,
            );
        }
    }
    (0, false, false)
}

fn sample_brightness() -> (u32, bool) {
    if let Ok(entries) = fs::read_dir("/sys/class/backlight") {
        for entry in entries.flatten() {
            let path = entry.path();
            let current = read(path.join("brightness").to_string_lossy().as_ref())
                .and_then(|v| v.trim().parse::<u64>().ok());
            let maximum = read(path.join("max_brightness").to_string_lossy().as_ref())
                .and_then(|v| v.trim().parse::<u64>().ok());
            if let (Some(current), Some(maximum)) = (current, maximum) {
                if maximum > 0 {
                    return (
                        ((current.saturating_mul(100) / maximum).min(100)) as u32,
                        true,
                    );
                }
            }
        }
    }
    (0, false)
}

fn refresh_panel(panel: &mut PanelState, last: &mut PanelTimes) {
    let now = Instant::now();
    if now.duration_since(last.audio) >= Duration::from_secs(2) {
        panel.audio = sample_audio();
        last.audio = now;
    }
    if now.duration_since(last.media) >= Duration::from_secs(2) {
        panel.media = sample_media();
        last.media = now;
    }
    if now.duration_since(last.network) >= Duration::from_secs(10) {
        panel.ssid = sample_ssid();
        panel.network_name = sample_connection();
        last.network = now;
    }
    if now.duration_since(last.bluetooth) >= Duration::from_secs(30) {
        panel.bluetooth = sample_bluetooth();
        last.bluetooth = now;
    }
    let (battery, charging, present) = sample_battery();
    panel.battery = battery;
    panel.charging = charging;
    panel.battery_present = present;
    let (brightness, brightness_present) = sample_brightness();
    panel.brightness = brightness;
    panel.brightness_present = brightness_present;
}

fn pct(total_delta: u64, idle_delta: u64) -> f64 {
    if total_delta == 0 {
        return 0.0;
    }
    let busy = total_delta.saturating_sub(idle_delta);
    (100.0 * busy as f64 / total_delta as f64).clamp(0.0, 100.0)
}

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn user_map() -> HashMap<u32, String> {
    let mut map = HashMap::new();
    if let Some(text) = read("/etc/passwd") {
        for line in text.lines() {
            let parts: Vec<&str> = line.split(':').collect();
            if parts.len() < 3 {
                continue;
            }
            if let Ok(uid) = parts[2].parse::<u32>() {
                map.insert(uid, parts[0].to_string());
            }
        }
    }
    map
}

fn panel_fragment(panel: &PanelState) -> String {
    let media = &panel.media;
    format!(
        "\"process_count\":{},\"audio\":{{\"ok\":{},\"volume\":{},\"muted\":{}}},\"media\":{{\"active\":{},\"playing\":{},\"title\":\"{}\",\"artist\":\"{}\",\"album\":\"{}\",\"art\":\"{}\",\"player\":\"{}\",\"position\":{:.2},\"duration\":{:.2}}},\"network_ssid\":\"{}\",\"network_name\":\"{}\",\"bluetooth\":{{\"powered\":{}}},\"battery\":{{\"present\":{},\"percent\":{},\"charging\":{}}},\"brightness\":{{\"present\":{},\"percent\":{}}}",
        panel.process_count,
        panel.audio.ok,
        panel.audio.volume,
        panel.audio.muted,
        media.active,
        media.playing,
        json_escape(&media.title),
        json_escape(&media.artist),
        json_escape(&media.album),
        json_escape(&media.art),
        json_escape(&media.player),
        media.position,
        media.duration,
        json_escape(&panel.ssid),
        json_escape(&panel.network_name),
        panel.bluetooth,
        panel.battery_present,
        panel.battery,
        panel.charging,
        panel.brightness_present,
        panel.brightness,
    )
}

fn build_panel_file(cur: &Sample, net_prev: &Sample, panel: &PanelState) -> String {
    let net_dt = cur.at.duration_since(net_prev.at).as_secs_f64().max(0.001);
    let rx_rate = (cur.net.rx.saturating_sub(net_prev.net.rx)) as f64 / net_dt;
    let tx_rate = (cur.net.tx.saturating_sub(net_prev.net.tx)) as f64 / net_dt;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let old_map: HashMap<i64, u64> = net_prev.procs.iter().map(|p| (p.pid, p.ticks)).collect();
    let mut top: Vec<(i64, String, f64, u64)> = Vec::new();
    for p in &cur.procs {
        if p.pid <= 0 {
            continue;
        }
        let delta = p.ticks.saturating_sub(old_map.get(&p.pid).copied().unwrap_or(p.ticks));
        let cpu = if old_map.contains_key(&p.pid) {
            delta as f64 / HZ / net_dt * 100.0
        } else {
            let elapsed = (cur.uptime - p.start as f64 / HZ).max(0.001);
            p.ticks as f64 / HZ / elapsed * 100.0
        };
        top.push((p.pid, p.name.clone(), cpu, p.rss));
    }
    top.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));
    top.truncate(8);
    let procs_json = top
        .iter()
        .map(|(pid, name, cpu, rss)| {
            format!(
                "{{\"pid\":{},\"name\":\"{}\",\"cpu\":{:.1},\"rss\":{}}}",
                pid,
                json_escape(name),
                cpu,
                rss
            )
        })
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "{{\"ok\":true,\"timestamp\":{},\"network\":{{\"rx_rate\":{:.0},\"tx_rate\":{:.0}}},{},\"processes\":[{}]}}",
        ts,
        rx_rate,
        tx_rate,
        panel_fragment(panel),
        procs_json
    )
}

fn build_json(prev: &Sample, cur: &Sample, net_prev: &Sample, panel: &PanelState) -> String {
    let dt = cur.at.duration_since(prev.at).as_secs_f64().max(0.001);
    let total_delta = cur.cpu.total.saturating_sub(prev.cpu.total);
    let idle_delta = cur.cpu.idle.saturating_sub(prev.cpu.idle);

    let mut cores_json = String::new();
    for (i, core) in cur.cores.iter().enumerate() {
        if i > 0 {
            cores_json.push(',');
        }
        let old = prev.cores.get(i).copied().unwrap_or_default();
        let inner = format!(
            "{{\"name\":\"cpu{}\",\"percent\":{:.1}}}",
            i,
            pct(core.total.saturating_sub(old.total), core.idle.saturating_sub(old.idle))
        );
        cores_json.push_str(&inner);
    }

    let mem_total = *cur.mem.get("MemTotal").unwrap_or(&0);
    let mem_avail = *cur
        .mem
        .get("MemAvailable")
        .or_else(|| cur.mem.get("MemFree"))
        .unwrap_or(&0);
    let mem_used = mem_total.saturating_sub(mem_avail);
    let swap_total = *cur.mem.get("SwapTotal").unwrap_or(&0);
    let swap_free = *cur.mem.get("SwapFree").unwrap_or(&0);
    let swap_used = swap_total.saturating_sub(swap_free);

    let mut procs: Vec<(i64, i64, String, String, u32, f64, u64)> = Vec::new();
    let old_map: HashMap<i64, u64> = prev.procs.iter().map(|p| (p.pid, p.ticks)).collect();
    let users = user_map();
    for p in &cur.procs {
        if p.pid <= 0 {
            continue;
        }
        let delta = p.ticks.saturating_sub(old_map.get(&p.pid).copied().unwrap_or(p.ticks));
        let cpu = if old_map.contains_key(&p.pid) {
            delta as f64 / HZ / dt * 100.0
        } else {
            let elapsed = (cur.uptime - p.start as f64 / HZ).max(0.001);
            p.ticks as f64 / HZ / elapsed * 100.0
        };
        procs.push((p.pid, p.ppid, p.name.clone(), p.state.clone(), p.uid, cpu, p.rss));
    }
    procs.sort_by(|a, b| b.5.partial_cmp(&a.5).unwrap_or(std::cmp::Ordering::Equal));
    procs.truncate(600);
    let procs_json = procs
        .iter()
        .map(|(pid, ppid, name, state, uid, cpu, rss)| {
            let user = users
                .get(uid)
                .cloned()
                .unwrap_or_else(|| uid.to_string());
            format!(
                "{{\"pid\":{},\"ppid\":{},\"name\":\"{}\",\"state\":\"{}\",\"user\":\"{}\",\"cpu\":{:.1},\"rss\":{}}}",
                pid,
                ppid,
                json_escape(name),
                json_escape(state),
                json_escape(&user),
                cpu,
                rss
            )
        })
        .collect::<Vec<_>>()
        .join(",");

    let panel_json = panel_fragment(panel);

    let net_dt = cur.at.duration_since(net_prev.at).as_secs_f64().max(0.001);
    let rx_rate = (cur.net.rx.saturating_sub(net_prev.net.rx)) as f64 / net_dt;
    let tx_rate = (cur.net.tx.saturating_sub(net_prev.net.tx)) as f64 / net_dt;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    format!(
        "{{\"ok\":true,\"source\":\"rust\",\"timestamp\":{},\"cpu\":{{\"percent\":{:.1},\"cores\":{},\"load\":[{:.2},{:.2},{:.2}],\"per_core\":[{}]}},\"memory\":{{\"total\":{},\"used\":{},\"available\":{},\"free\":{},\"cached\":{},\"buffers\":{},\"percent\":{:.1}}},\"swap\":{{\"total\":{},\"used\":{},\"percent\":{:.1}}},\"network\":{{\"rx_bytes\":{},\"tx_bytes\":{},\"rx_rate\":{:.0},\"tx_rate\":{:.0}}},\"processes\":[{}],{},\"uptime\":{},\"interval\":{:.3}}}",
        ts,
        pct(total_delta, idle_delta),
        cur.cores.len().max(1),
        cur.load.0,
        cur.load.1,
        cur.load.2,
        cores_json,
        mem_total,
        mem_used,
        mem_avail,
        *cur.mem.get("MemFree").unwrap_or(&0),
        *cur.mem.get("Cached").unwrap_or(&0),
        *cur.mem.get("Buffers").unwrap_or(&0),
        if mem_total > 0 { 100.0 * mem_used as f64 / mem_total as f64 } else { 0.0 },
        swap_total,
        swap_used,
        if swap_total > 0 { 100.0 * swap_used as f64 / swap_total as f64 } else { 0.0 },
        cur.net.rx,
        cur.net.tx,
        rx_rate,
        tx_rate,
        procs_json,
        panel_json,
        cur.uptime as u64,
        dt
    )
}

fn write_atomic(path: &str, body: &str) -> io::Result<()> {
    let tmp = format!("{}.tmp", path);
    let mut file = fs::File::create(&tmp)?;
    file.write_all(body.as_bytes())?;
    file.write_all(b"\n")?;
    file.sync_all()?;
    drop(file);
    fs::rename(&tmp, path)
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let once = args.iter().any(|a| a == "--once");
    let mut out: Option<String> = None;
    let mut i = 1;
    while i < args.len() {
        if args[i] == "--out" && i + 1 < args.len() {
            out = Some(args[i + 1].clone());
        }
        i += 1;
    }

    if once {
        let prev = sample();
        let mut panel = PanelState::default();
        let mut times = PanelTimes::new();
        refresh_panel(&mut panel, &mut times);
        panel.process_count = prev.procs.len();
        thread::sleep(Duration::from_millis(250));
        let cur = sample();
        panel.process_count = cur.procs.len();
        println!("{}", build_json(&prev, &cur, &prev, &panel));
        return;
    }

    let target = out.unwrap_or_else(|| "/run/infinity-monitor.json".to_string());
    let panel_target = {
        let derived = target.replace("infinity-monitor.json", "infinity-panel.json");
        if derived == target {
            "/run/user/1000/infinity-panel.json".to_string()
        } else {
            derived
        }
    };
    if let Some(parent) = Path::new(&target).parent() {
        let _ = fs::create_dir_all(parent);
    }

    let mut prev = sample();
    let mut panel = PanelState::default();
    let mut times = PanelTimes::new();
    thread::sleep(Duration::from_millis(1000));
    loop {
        let cur = sample();
        refresh_panel(&mut panel, &mut times);
        panel.process_count = cur.procs.len();
        let body = build_json(&prev, &cur, &prev, &panel);
        if let Err(err) = write_atomic(&target, &body) {
            eprintln!("infinity-monitor: {}: {}", target, err);
        }
        let panel_body = build_panel_file(&cur, &prev, &panel);
        if let Err(err) = write_atomic(&panel_target, &panel_body) {
            eprintln!("infinity-monitor: {}: {}", panel_target, err);
        }
        let total_delta = cur.cpu.total.saturating_sub(prev.cpu.total) as f64;
        let idle_delta = cur.cpu.idle.saturating_sub(prev.cpu.idle) as f64;
        let busy = if total_delta > 0.0 {
            1.0 - (idle_delta / total_delta)
        } else {
            0.0
        };
        let dt = cur.at.duration_since(prev.at).as_secs_f64().max(0.001);
        let net_delta = (cur.net.rx.saturating_add(cur.net.tx))
            .saturating_sub(prev.net.rx.saturating_add(prev.net.tx)) as f64;
        let net_rate = net_delta / dt;
        // Adaptive: 1 s while the desktop is busy or the network is active,
        // 2 s when idle.  The shell's own polls are 2/5/15 s.
        let interval_ms = if busy > 0.20 || net_rate > 2_000_000.0 {
            1000
        } else {
            2000
        };
        prev = cur;
        thread::sleep(Duration::from_millis(interval_ms));
    }
}
