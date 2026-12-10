/// <reference types="vite/client" />

import { h, icon, replace } from "./dom";
import { monitorPathsForUid, resolveMonitorUid } from "./monitor-paths";
import "./tasks-app.css";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  read: (path: string) => Promise<string>;
  notify: (message: string) => void;
  confirm: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  close: () => void;
};

type ProcessRow = {
  pid: number;
  ppid: number;
  user: string;
  cpu: number;
  mem: number;
  rss: number;
  state: string;
  name: string;
  args: string;
};

type VisibleRow = { row: ProcessRow; depth: number };

type SortKey = "pid" | "name" | "user" | "cpu" | "mem" | "rss";

type CpuSample = {
  total: number;
  idle: number;
  cores: { total: number; idle: number }[];
};

type IoSample = {
  read: number;
  write: number;
  rx: number;
  tx: number;
  time: number;
};

type DaemonProcess = {
  pid?: number;
  ppid?: number;
  name?: string;
  state?: string;
  user?: string;
  cpu?: number;
  rss?: number;
};

type DaemonPayload = {
  ok?: boolean;
  source?: string;
  timestamp?: number;
  cpu?: {
    percent?: number;
    cores?: number;
    load?: number[];
    per_core?: { name?: string; percent?: number }[];
  };
  memory?: {
    total?: number;
    used?: number;
    available?: number;
    percent?: number;
  };
  swap?: { total?: number; used?: number; percent?: number };
  network?: { rx_bytes?: number; tx_bytes?: number; rx_rate?: number; tx_rate?: number };
  processes?: DaemonProcess[];
  uptime?: number;
  interval?: number;
};

type ServiceEntry = {
  name: string;
  load: string;
  active: string;
  sub: string;
  description: string;
};

type StartupEntry = { path: string; name: string; enabled: boolean };

type SensorReading = {
  kind: "temp" | "fan";
  chip: string;
  label: string;
  value: number;
};

type GpuSample = {
  name: string;
  load: number;
  memUsed: number;
  memTotal: number;
  temp: number;
};

type NetIface = { name: string; rx: number; tx: number };
type NetIfaceRate = { name: string; rx: number; tx: number };

type MetricCard = {
  el: HTMLElement;
  value: HTMLElement;
  sub: HTMLElement;
  bar: HTMLElement | null;
  fill: HTMLElement | null;
};

type ChartSeries = {
  label: string;
  color: string;
  values: number[];
};

type ChartCard = {
  card: HTMLElement;
  value: HTMLElement;
  sub: HTMLElement;
  legend: HTMLElement;
  chart: HistoryChart;
  placeholder: HTMLElement;
};

const MAX_SAMPLES = 90;
const SAMPLE_MS = 2000;
const DAEMON_MAX_AGE_SECONDS = 5;

const COLORS = {
  cpu: "#6ea8ff",
  ram: "#b58cff",
  diskRead: "#f2b45f",
  diskWrite: "#f07a7a",
  netRx: "#5fd6a2",
  netTx: "#6fb7ff",
  gpu: "#ff9166",
};

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    title: "Монитор ресурсов",
    processesTab: "Процессы",
    performanceTab: "Производительность",
    servicesTab: "Службы",
    startupTab: "Автозапуск",
    startupEmpty: "Нет программ автозапуска",
    startupEnable: "Включить",
    startupDisable: "Отключить",
    startupFailed: "Не удалось изменить автозапуск",
    disk: "Диск",
    network: "Сеть",
    read: "Чтение",
    write: "Запись",
    download: "Приём",
    upload: "Отдача",
    io: "Дисковый ввод-вывод",
    serviceStart: "Запустить",
    serviceStop: "Остановить",
    serviceRestart: "Перезапустить",
    serviceFailed: "Не удалось изменить службу",
    noServices: "Службы не найдены",
    servicesCount: "Служб: {count}",
    tree: "Дерево процессов",
    search: "Поиск процесса…",
    searchService: "Поиск службы…",
    refresh: "Обновить",
    end: "Завершить",
    kill: "Снять принудительно",
    suspend: "Приостановить",
    resume: "Продолжить",
    openLocation: "Открыть расположение",
    pid: "PID",
    name: "Имя",
    user: "Пользователь",
    cpu: "CPU",
    mem: "Память",
    rss: "RSS",
    processes: "Процессов: {count}",
    cpuSummary: "CPU: {value}%",
    ramSummary: "RAM: {used} / {total}",
    swapSummary: "Подкачка: {used} / {total}",
    swap: "Подкачка",
    uptime: "Время работы",
    load: "Средняя нагрузка",
    top: "Наибольшая нагрузка",
    topProcesses: "Активные процессы",
    details: "Подробности",
    noProcesses: "Процессы не найдены",
    cancel: "Отмена",
    endConfirm: "Завершить «{name}» (PID {pid})?",
    endMessage: "Несохранённые данные процесса могут быть потеряны.",
    endDone: "Сигнал завершения отправлен",
    killDone: "Процесс снят принудительно",
    suspendDone: "Процесс приостановлен",
    resumeDone: "Процесс продолжен",
    priorityUp: "Повысить приоритет",
    priorityDown: "Понизить приоритет",
    affinity: "Привязка к CPU",
    apply: "Применить",
    priorityFailed: "Не удалось изменить приоритет",
    affinityFailed: "Не удалось изменить привязку",
    failed: "Не удалось завершить процесс",
    protected: "Этот процесс защищён",
    args: "Командная строка",
    state: "Состояние",
    parent: "Родитель",
    memory: "Память",
    loading: "Загрузка…",
    threads: "Потоки",
    priority: "Приоритет",
    nice: "Nice",
    started: "Запущен",
    virtual: "Виртуальная память",
    executable: "Исполняемый файл",
    totalProcesses: "Всего процессов",
    cpuCores: "Ядра CPU",
    history: "Последние 3 минуты",
    core: "Ядро {index}",
    noData: "Нет данных",
    detailsUnavailable: "Дополнительные сведения недоступны.",
    sourceRust: "Rust-демон",
    sourceFallback: "Резерв: /proc",
    ageNow: "только что",
    ageSeconds: "{n} с назад",
    ageMinutes: "{n} мин назад",
    liveHint: "Обновление каждые 2 с",
    gpu: "GPU",
    gpuUnavailable: "Нет данных о GPU",
    gpuUnavailableHint: "Драйвер не публикует загрузку в sysfs, nvidia-smi недоступен.",
    sensors: "Датчики",
    noSensors: "Датчики не найдены",
    fans: "Вентиляторы",
    interfaces: "Интерфейсы",
    noInterfaces: "Нет активных интерфейсов",
    perCore: "Нагрузка по ядрам",
    allProcesses: "Всего: {count}",
    filtered: "Показано: {count} из {total}",
    memoryUsed: "Использовано",
    temperature: "Температура",
    vram: "Видеопамять",
    ofTotal: "из {total}",
    statusLoad: "Нагрузка {load}",
    processesShort: "Процессов: {count}",
    shortcuts: "+/− масштаб · 0 сброс",
  },
  en: {
    title: "Resource monitor",
    processesTab: "Processes",
    performanceTab: "Performance",
    servicesTab: "Services",
    startupTab: "Startup",
    startupEmpty: "No startup programs",
    startupEnable: "Enable",
    startupDisable: "Disable",
    startupFailed: "Could not change the startup entry",
    disk: "Disk",
    network: "Network",
    read: "Read",
    write: "Write",
    download: "Download",
    upload: "Upload",
    io: "Disk I/O",
    serviceStart: "Start",
    serviceStop: "Stop",
    serviceRestart: "Restart",
    serviceFailed: "Could not change the service",
    noServices: "No services found",
    servicesCount: "Services: {count}",
    tree: "Process tree",
    search: "Search processes…",
    searchService: "Search services…",
    refresh: "Refresh",
    end: "End task",
    kill: "Force kill",
    suspend: "Suspend",
    resume: "Resume",
    openLocation: "Open file location",
    pid: "PID",
    name: "Name",
    user: "User",
    cpu: "CPU",
    mem: "Memory",
    rss: "RSS",
    processes: "Processes: {count}",
    cpuSummary: "CPU: {value}%",
    ramSummary: "RAM: {used} / {total}",
    swapSummary: "Swap: {used} / {total}",
    swap: "Swap",
    uptime: "Uptime",
    load: "Load average",
    top: "Highest load",
    topProcesses: "Top processes",
    details: "Details",
    noProcesses: "No processes found",
    cancel: "Cancel",
    endConfirm: "End “{name}” (PID {pid})?",
    endMessage: "Unsaved data in the process may be lost.",
    endDone: "Termination signal sent",
    killDone: "Process force-killed",
    suspendDone: "Process suspended",
    resumeDone: "Process resumed",
    priorityUp: "Raise priority",
    priorityDown: "Lower priority",
    affinity: "CPU affinity",
    apply: "Apply",
    priorityFailed: "Could not change the priority",
    affinityFailed: "Could not change the affinity",
    failed: "Could not end the process",
    protected: "This process is protected",
    args: "Command line",
    state: "State",
    parent: "Parent",
    memory: "Memory",
    loading: "Loading…",
    threads: "Threads",
    priority: "Priority",
    nice: "Nice",
    started: "Started",
    virtual: "Virtual memory",
    executable: "Executable",
    totalProcesses: "Total processes",
    cpuCores: "CPU cores",
    history: "Last 3 minutes",
    core: "Core {index}",
    noData: "No data",
    detailsUnavailable: "Additional details are unavailable.",
    sourceRust: "Rust daemon",
    sourceFallback: "Fallback: /proc",
    ageNow: "just now",
    ageSeconds: "{n} s ago",
    ageMinutes: "{n} min ago",
    liveHint: "Refreshes every 2 s",
    gpu: "GPU",
    gpuUnavailable: "No GPU telemetry",
    gpuUnavailableHint: "The driver exposes no sysfs load and nvidia-smi is unavailable.",
    sensors: "Sensors",
    noSensors: "No sensors found",
    fans: "Fans",
    interfaces: "Interfaces",
    noInterfaces: "No active interfaces",
    perCore: "Per-core load",
    allProcesses: "Total: {count}",
    filtered: "Showing {count} of {total}",
    memoryUsed: "Used",
    temperature: "Temperature",
    vram: "VRAM",
    ofTotal: "of {total}",
    statusLoad: "Load {load}",
    processesShort: "Processes: {count}",
    shortcuts: "+/− zoom · 0 reset",
  },
};

const formatMb = (kilobytes: number): string =>
  kilobytes >= 1024 * 1024
    ? `${(kilobytes / 1024 / 1024).toFixed(1)} GB`
    : `${Math.round(kilobytes / 1024)} MB`;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const parseCpu = (text: string): CpuSample => {
  const cores: { total: number; idle: number }[] = [];
  let total = 0;
  let idle = 0;
  for (const line of text.split("\n")) {
    const match = /^cpu(\d*)\s+(.+)$/.exec(line.trim());
    if (match === null) continue;
    const values = (match[2] ?? "")
      .trim()
      .split(/\s+/)
      .map((value) => Number(value) || 0);
    const sum = values.reduce((accumulator, value) => accumulator + value, 0);
    const idleValue = (values[3] ?? 0) + (values[4] ?? 0);
    if (match[1] === "") {
      total = sum;
      idle = idleValue;
    } else {
      cores.push({ total: sum, idle: idleValue });
    }
  }
  return { total, idle, cores };
};

const formatUptime = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const days = Math.floor(whole / 86_400);
  const hours = Math.floor((whole % 86_400) / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

const formatRate = (bytesPerSecond: number): string => {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "0 B/s";
  if (bytesPerSecond < 1024) return `${Math.round(bytesPerSecond)} B/s`;
  if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
  if (bytesPerSecond < 1024 * 1024 * 1024) {
    return `${(bytesPerSecond / 1024 / 1024).toFixed(2)} MB/s`;
  }
  return `${(bytesPerSecond / 1024 / 1024 / 1024).toFixed(2)} GB/s`;
};

const formatGpuMemory = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 / 1024)} MB`;
};

const niceCeil = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return 1024;
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  const normalized = value / base;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * base;
};

const parseDiskBytes = (text: string): { read: number; write: number } => {
  let read = 0;
  let write = 0;
  for (const line of text.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 10) continue;
    const name = parts[2] ?? "";
    if (/^(loop|ram|zram)/.test(name)) continue;
    read += (Number(parts[5]) || 0) * 512;
    write += (Number(parts[9]) || 0) * 512;
  }
  return { read, write };
};

const parseNetDev = (text: string): { total: { rx: number; tx: number }; ifaces: NetIface[] } => {
  const ifaces: NetIface[] = [];
  for (const line of text.split("\n")) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim();
    if (name === "" || name === "lo") continue;
    const fields = line
      .slice(separator + 1)
      .trim()
      .split(/\s+/)
      .map((value) => Number(value) || 0);
    if (fields.length < 9) continue;
    ifaces.push({ name, rx: fields[0] ?? 0, tx: fields[8] ?? 0 });
  }
  const total = ifaces.reduce(
    (accumulator, iface) => ({
      rx: accumulator.rx + iface.rx,
      tx: accumulator.tx + iface.tx,
    }),
    { rx: 0, tx: 0 },
  );
  return { total, ifaces };
};

const parseMeminfo = (
  text: string,
): { total: number; used: number; available: number; swapTotal: number; swapUsed: number } => {
  let total = 0;
  let available = 0;
  let free = 0;
  let swapTotal = 0;
  let swapFree = 0;
  for (const line of text.split("\n")) {
    const parts = line.trim().split(/\s+/);
    const key = (parts[0] ?? "").replace(/:$/, "");
    const value = Number(parts[1]) || 0;
    if (key === "MemTotal") total = value;
    else if (key === "MemAvailable") available = value;
    else if (key === "MemFree") free = value;
    else if (key === "SwapTotal") swapTotal = value;
    else if (key === "SwapFree") swapFree = value;
  }
  const used = total > 0 ? Math.max(0, total - (available > 0 ? available : free)) : 0;
  return {
    total,
    used,
    available: available > 0 ? available : free,
    swapTotal,
    swapUsed: Math.max(0, swapTotal - swapFree),
  };
};

const parseDaemon = (text: string): DaemonPayload | null => {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed as DaemonPayload;
  } catch {
    return null;
  }
};

const daemonAgeSeconds = (payload: DaemonPayload | null): number | null => {
  if (payload === null || payload.ok !== true) return null;
  const raw = payload.timestamp;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return null;
  const timestamp = raw > 1_000_000_000_000 ? raw / 1000 : raw;
  const age = Date.now() / 1000 - timestamp;
  if (age < -2 || age >= DAEMON_MAX_AGE_SECONDS) return null;
  return age;
};

const parseSensors = (text: string): SensorReading[] => {
  const result: SensorReading[] = [];
  for (const line of text.split("\n")) {
    const parts = line.split("\t");
    if (parts.length < 4) continue;
    const value = Number(parts[3]);
    if (!Number.isFinite(value)) continue;
    const kind = parts[0] === "F" ? "fan" : "temp";
    const reading = kind === "fan" ? value : value / 1000;
    if (kind === "temp" && (reading <= 0 || reading > 150)) continue;
    if (kind === "fan" && reading <= 0) continue;
    result.push({
      kind,
      chip: (parts[1] ?? "").trim() || "hwmon",
      label: (parts[2] ?? "").trim() || (kind === "fan" ? "fan" : "temp"),
      value: reading,
    });
  }
  return result;
};

const parseGpu = (text: string): GpuSample | null => {
  const candidates: GpuSample[] = [];
  for (const line of text.split("\n")) {
    const parts = line.split("\t");
    if (parts.length < 6) continue;
    const source = parts[0] ?? "";
    const name = (parts[1] ?? "").trim() || "GPU";
    const load = Number(parts[2]);
    if (!Number.isFinite(load)) continue;
    const used = Number(parts[3]) || 0;
    const total = Number(parts[4]) || 0;
    const tempRaw = Number(parts[5]) || 0;
    const multiplier = source === "NVSMI" ? 1024 * 1024 : 1;
    candidates.push({
      name,
      load: clamp(load, 0, 100),
      memUsed: used * multiplier,
      memTotal: total * multiplier,
      temp: source === "NVSMI" ? tempRaw : tempRaw / 1000,
    });
  }
  return candidates.find((candidate) => candidate.memTotal > 0) ?? candidates[0] ?? null;
};

const smoothPath = (points: readonly (readonly [number, number])[]): string => {
  const first = points[0];
  if (first === undefined) return "";
  let path = `M ${first[0].toFixed(2)} ${first[1].toFixed(2)}`;
  if (points.length === 1) return path;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(0, index - 1)] ?? first;
    const current = points[index] ?? first;
    const next = points[index + 1] ?? current;
    const after = points[Math.min(points.length - 1, index + 2)] ?? next;
    const cp1x = current[0] + (next[0] - previous[0]) / 6;
    const cp1y = clamp(current[1] + (next[1] - previous[1]) / 6, 0, 100);
    const cp2x = next[0] - (after[0] - current[0]) / 6;
    const cp2y = clamp(next[1] - (after[1] - current[1]) / 6, 0, 100);
    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${next[0].toFixed(2)} ${next[1].toFixed(2)}`;
  }
  return path;
};

/**
 * A responsive SVG history chart with no external dependencies. The plot is a
 * 100×100 viewBox stretched with `preserveAspectRatio="none"`; grid and lines
 * use `vector-effect: non-scaling-stroke` so text and strokes stay crisp while
 * the HTML axis labels provide readable units.
 */
class HistoryChart {
  private static nextId = 0;
  private readonly id: string;
  private readonly unit: "percent" | "rate";
  private readonly plot: HTMLElement;
  private readonly svg: HTMLElement;
  private readonly tooltip: HTMLElement;
  private readonly yLabels: HTMLElement;
  private readonly empty: HTMLElement;
  readonly element: HTMLElement;
  private series: ChartSeries[] = [];
  private points: { x: number; y: number }[][] = [];
  private max = 100;

  constructor(unit: "percent" | "rate", label: string) {
    this.unit = unit;
    this.id = `rm-chart-${HistoryChart.nextId}`;
    HistoryChart.nextId += 1;
    this.element = h("div", {
      class: "rm-chart",
      attrs: { role: "img", "aria-label": label },
    });
    this.yLabels = h("div", { class: "rm-chart-y" });
    this.plot = h("div", { class: "rm-chart-plot" });
    this.svg = h("div", { class: "rm-chart-svg" });
    this.tooltip = h("div", { class: "rm-chart-tooltip" });
    this.empty = h("div", { class: "rm-chart-empty", text: "" });
    this.plot.append(this.svg, this.empty, this.tooltip);
    const wrap = h("div", { class: "rm-chart-wrap" }, this.yLabels, this.plot);
    const xLabels = h(
      "div",
      { class: "rm-chart-x" },
      h("span", { text: "-3m" }),
      h("span", { text: "-2m" }),
      h("span", { text: "-1m" }),
      h("span", { text: "now" }),
    );
    this.element.append(wrap, xLabels);
    this.updateYLabels();
    this.plot.addEventListener("pointermove", (event) => this.onPointerMove(event));
    this.plot.addEventListener("pointerleave", () => {
      this.tooltip.classList.remove("visible");
    });
  }

  update(series: ChartSeries[], emptyText: string): void {
    this.tooltip.classList.remove("visible");
    this.series = series.filter((item) => item.values.length > 0);
    this.max =
      this.unit === "percent"
        ? 100
        : Math.max(1024, niceCeil(Math.max(0, ...this.series.flatMap((item) => item.values))));
    this.render();
    this.updateYLabels();
    const hasData = this.series.some((item) => item.values.length > 1);
    this.empty.textContent = emptyText;
    this.empty.classList.toggle("visible", !hasData);
  }

  private render(): void {
    const grid = [0, 25, 50, 75, 100];
    const parts: string[] = [];
    for (const y of grid) {
      parts.push(
        `<line class="rm-grid-line" x1="0" y1="${y}" x2="100" y2="${y}" vector-effect="non-scaling-stroke"/>`,
      );
      parts.push(
        `<line class="rm-grid-line rm-grid-v" x1="${y}" y1="0" x2="${y}" y2="100" vector-effect="non-scaling-stroke"/>`,
      );
    }
    let definitions = "";
    this.points = [];
    this.series.forEach((series, index) => {
      const values = series.values;
      const points: [number, number][] = values.map((value, valueIndex) => {
        const slot = MAX_SAMPLES - 1 - (values.length - 1 - valueIndex);
        const x = (slot / (MAX_SAMPLES - 1)) * 100;
        const y = 100 - (clamp(value, 0, this.max) / this.max) * 100;
        return [x, y];
      });
      this.points.push(points.map(([x, y]) => ({ x, y })));
      const first = points[0];
      const last = points[points.length - 1];
      if (first === undefined || last === undefined) return;
      const line = smoothPath(points);
      const area = `${line} L ${last[0].toFixed(2)} 100 L ${first[0].toFixed(2)} 100 Z`;
      const gradient = `${this.id}-${index}`;
      definitions += `<linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${series.color}" stop-opacity="0.34"/><stop offset="1" stop-color="${series.color}" stop-opacity="0.015"/></linearGradient>`;
      parts.push(`<path d="${area}" fill="url(#${gradient})"/>`);
      parts.push(
        `<path d="${line}" fill="none" stroke="${series.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`,
      );
    });
    this.svg.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>${definitions}</defs>${parts.join("")}</svg>`;
  }

  private updateYLabels(): void {
    const fractions = [1, 0.75, 0.5, 0.25, 0];
    replace(
      this.yLabels,
      ...fractions.map((fraction) =>
        h("span", {
          text:
            this.unit === "percent"
              ? `${Math.round(this.max * fraction)}%`
              : formatRate(this.max * fraction),
        }),
      ),
    );
  }

  private onPointerMove(event: PointerEvent): void {
    const firstSeries = this.series[0];
    if (firstSeries === undefined) return;
    const rect = this.plot.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fraction = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const slot = Math.round((1 - fraction) * (MAX_SAMPLES - 1));
    const index = firstSeries.values.length - 1 - slot;
    if (index < 0) {
      this.tooltip.classList.remove("visible");
      return;
    }
    const lines = [slot === 0 ? "now" : `-${slot * SAMPLE_MS / 1000}s`];
    for (const series of this.series) {
      const value = series.values[index] ?? 0;
      lines.push(
        `${series.label}  ${this.unit === "percent" ? `${value.toFixed(1)}%` : formatRate(value)}`,
      );
    }
    this.tooltip.textContent = lines.join("\n");
    const primary = this.points[0]?.[index];
    const top = primary === undefined ? rect.height / 2 : (primary.y / 100) * rect.height;
    this.tooltip.style.left = `${clamp(event.clientX - rect.left, 72, Math.max(72, rect.width - 72))}px`;
    this.tooltip.style.top = `${clamp(top, 12, Math.max(12, rect.height - 48))}px`;
    this.tooltip.classList.add("visible");
  }
}

export class TaskManagerApp {
  private readonly options: Options;
  private readonly text: any;
  private readonly root: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly refreshButton: HTMLElement;
  private readonly treeButton: HTMLElement;
  private processView!: HTMLElement;
  private performanceView!: HTMLElement;
  private servicesView!: HTMLElement;
  private startupView!: HTMLElement;
  private list!: HTMLElement;
  private summary!: HTMLElement;
  private status!: HTMLElement;
  private statusSource!: HTMLElement;
  private statusAge!: HTMLElement;
  private statusText!: HTMLElement;
  private statusRight!: HTMLElement;
  private details!: HTMLElement;
  private detailsEmpty!: HTMLElement;
  private detailsContent!: HTMLElement;
  private detailsName!: HTMLElement;
  private detailsState!: HTMLElement;
  private detailsMeta!: HTMLElement;
  private detailsCommand!: HTMLElement;
  private affinityInput!: HTMLInputElement;
  private topList!: HTMLElement;
  private coreGrid!: HTMLElement;
  private sensorList!: HTMLElement;
  private topProcessList!: HTMLElement;
  private servicesList!: HTMLElement;
  private startupList!: HTMLElement;
  private netIfacesBox!: HTMLElement;
  private summaryCpu!: MetricCard;
  private summaryMemory!: MetricCard;
  private summaryProcesses!: MetricCard;
  private summarySystem!: MetricCard;
  private perfCpu!: MetricCard;
  private perfRam!: MetricCard;
  private perfSwap!: MetricCard;
  private perfDisk!: MetricCard;
  private perfNet!: MetricCard;
  private perfGpu!: MetricCard;
  private perfLoad!: MetricCard;
  private perfUptime!: MetricCard;
  private cpuCard!: ChartCard;
  private ramCard!: ChartCard;
  private diskCard!: ChartCard;
  private netCard!: ChartCard;
  private gpuCard!: ChartCard;
  private readonly actionButtons: HTMLButtonElement[] = [];
  private readonly headButtons = new Map<SortKey, HTMLElement>();
  private rows: ProcessRow[] = [];
  private selected: ProcessRow | null = null;
  private sort: SortKey = "cpu";
  private sortAsc = false;
  private query = "";
  private cpuCount = 1;
  private totalMemory = 0;
  private usedMemory = 0;
  private swapTotal = 0;
  private swapUsed = 0;
  private memoryPercent = 0;
  private cpuUsage = 0;
  private coreUsage: number[] = [];
  private cpuHistory: number[] = [];
  private ramHistory: number[] = [];
  private gpuHistory: number[] = [];
  private diskRead = 0;
  private diskWrite = 0;
  private netRx = 0;
  private netTx = 0;
  private diskReadHistory: number[] = [];
  private diskWriteHistory: number[] = [];
  private netRxHistory: number[] = [];
  private netTxHistory: number[] = [];
  private netIfaces: NetIfaceRate[] = [];
  private sensors: SensorReading[] = [];
  private gpu: GpuSample | null = null;
  private gpuRaw = "";
  private gpuAt = 0;
  private sensorsRaw = "";
  private sensorsAt = 0;
  private previousIo: IoSample | null = null;
  private previousNet: { time: number; ifaces: Map<string, { rx: number; tx: number }> } | null =
    null;
  private uptime = "";
  private load = "";
  private timer: number | null = null;
  private ageTimer: number | null = null;
  private loading = false;
  private monitorPaths: string[] | null = null;
  private monitorPathsPromise: Promise<string[]> | null = null;
  private refreshing = false;
  private opened = false;
  private tab: "processes" | "performance" | "services" | "startup" = "processes";
  private tree = false;
  private previousCpu: CpuSample | null = null;
  private infoPid: number | null = null;
  private info: [string, string][] = [];
  private affinityValue = "";
  private services: ServiceEntry[] = [];
  private servicesAt = 0;
  private servicesLoading = false;
  private startup: StartupEntry[] = [];
  private startupAt = 0;
  private startupLoading = false;
  private startupQueued = false;
  private readonly startupBusy = new Set<string>();
  private sourceRust = false;
  private lastSampleAt = 0;
  private readonly onVisibility = (): void => {
    if (!document.hidden && this.root.isConnected) void this.refresh();
  };

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    this.root = h("div", { class: "tasks-app rm-app" });
    this.tabsEl = h("div", { class: "tasks-tabs rm-tabs" });
    this.search = h("input", {
      class: "files-search tasks-search rm-search",
      attrs: {
        type: "search",
        placeholder: this.text.search,
        spellcheck: "false",
        "aria-label": this.text.search,
      },
    }) as HTMLInputElement;
    this.search.addEventListener("input", () => {
      this.query = this.search.value.trim().toLowerCase();
      this.render();
    });
    this.search.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      this.clearSearch();
    });
    this.root.addEventListener("keydown", (event) => this.onKeyDown(event));
    this.refreshButton = h(
      "button",
      {
        class: "files-tool rm-icon-button",
        attrs: { title: this.text.refresh, "aria-label": this.text.refresh },
        on: { click: () => void this.manualRefresh() },
      },
      icon("refresh", 16),
    );
    this.treeButton = h(
      "button",
      {
        class: "files-tool rm-icon-button",
        attrs: {
          title: this.text.tree,
          "aria-label": this.text.tree,
          "aria-pressed": "false",
        },
        on: {
          click: () => {
            this.tree = !this.tree;
            this.treeButton.classList.toggle("active", this.tree);
            this.treeButton.setAttribute("aria-pressed", String(this.tree));
            if (this.tab === "processes") this.render();
          },
        },
      },
      icon("layers", 16),
    );
    for (const tab of ["processes", "performance", "services", "startup"] as const) {
      const labels = {
        processes: this.text.processesTab,
        performance: this.text.performanceTab,
        services: this.text.servicesTab,
        startup: this.text.startupTab,
      };
      const button = h("button", {
        class: "tasks-tab",
        text: labels[tab],
        attrs: { type: "button" },
        on: {
          click: () => {
            this.tab = tab;
            this.updateTab();
            if (tab === "services" || tab === "startup") void this.refresh();
            else this.render();
          },
        },
      });
      button.dataset.tab = tab;
      this.tabsEl.append(button);
    }
    this.build();
  }

  element(): HTMLElement {
    return this.root;
  }

  async open(): Promise<void> {
    if (this.opened) return;
    this.opened = true;
    document.addEventListener("visibilitychange", this.onVisibility);
    await this.refresh();
    this.timer = window.setInterval(() => {
      if (!this.root.isConnected) {
        this.stop();
        return;
      }
      if (document.hidden) return;
      void this.refresh();
    }, SAMPLE_MS);
    this.ageTimer = window.setInterval(() => this.updateAge(), 1000);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ageTimer !== null) {
      window.clearInterval(this.ageTimer);
      this.ageTimer = null;
    }
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.opened = false;
  }

  private build(): void {
    this.summaryCpu = this.createMetric("CPU", "cpu", true);
    this.summaryMemory = this.createMetric(this.text.memory, "ram", true);
    this.summaryProcesses = this.createMetric(this.text.processesTab);
    this.summarySystem = this.createMetric(this.text.uptime);

    const header = h(
      "header",
      { class: "files-toolbar tasks-toolbar rm-toolbar" },
      h("span", { class: "tasks-title rm-title", text: this.text.title }),
      this.tabsEl,
      this.search,
      h("span", { class: "files-toolbar-spacer" }),
      this.treeButton,
      this.refreshButton,
    );

    this.buildProcessView();
    this.buildPerformance();
    this.buildServices();
    this.buildStartup();
    this.buildStatus();

    this.root.append(
      header,
      this.processView,
      this.performanceView,
      this.servicesView,
      this.startupView,
      this.status,
    );
    this.updateTab();
    this.updateSource();
  }

  private buildProcessView(): void {
    this.summary = h(
      "div",
      { class: "tasks-summary rm-summary" },
      this.summaryCpu.el,
      this.summaryMemory.el,
      this.summaryProcesses.el,
      this.summarySystem.el,
    );
    this.list = h("div", {
      class: "tasks-list rm-list",
      attrs: { role: "listbox", "aria-label": this.text.processesTab },
    });
    this.buildDetails();
    const head = h(
      "div",
      { class: "tasks-head rm-head" },
      this.headButton(this.text.pid, "pid", "rm-col-pid"),
      this.headButton(this.text.name, "name", "rm-col-name"),
      this.headButton(this.text.user, "user", "rm-col-user"),
      this.headButton(this.text.cpu, "cpu", "rm-col-cpu"),
      this.headButton(this.text.mem, "mem", "rm-col-mem"),
      this.headButton(this.text.rss, "rss", "rm-col-rss"),
    );
    this.processView = h(
      "div",
      { class: "tasks-body rm-processes" },
      h(
        "div",
        { class: "tasks-main rm-main" },
        this.summary,
        h("section", { class: "tasks-table rm-table" }, head, this.list),
      ),
      this.details,
    );
  }

  private buildDetails(): void {
    this.details = h("aside", { class: "tasks-details rm-details" });
    this.detailsEmpty = h("div", { class: "rm-details-empty" });
    this.detailsContent = h("div", { class: "rm-details-content" });
    this.detailsContent.style.display = "none";
    this.detailsName = h("strong", { class: "tasks-detail-name rm-details-name" });
    this.detailsState = h("span", { class: "rm-state", text: "—" });
    this.detailsMeta = h("div", { class: "rm-meta" });
    this.detailsCommand = h("div", { class: "tasks-cmd rm-command" });
    this.affinityInput = h("input", {
      class: "shortcut-input rm-affinity-input",
      attrs: { type: "text", spellcheck: "false", placeholder: "0-3" },
    }) as HTMLInputElement;
    this.affinityInput.addEventListener("input", () => {
      this.affinityValue = this.affinityInput.value;
    });
    this.topList = h("div", { class: "rm-top-list" });
    this.detailsEmpty.append(
      h("div", { class: "rm-panel-title", text: this.text.top }),
      this.topList,
    );

    const end = this.actionButton(this.text.end, false, () => void this.endSelected(false), "stop");
    const kill = this.actionButton(this.text.kill, true, () => void this.endSelected(true), "close");
    const suspend = this.actionButton(this.text.suspend, false, () =>
      this.signalSelected("STOP", this.text.suspendDone),
    "pause");
    const resume = this.actionButton(this.text.resume, false, () =>
      this.signalSelected("CONT", this.text.resumeDone),
    "play");
    const priorityDown = this.actionButton(this.text.priorityDown, false, () =>
      this.prioritySelected(5),
    "chevronDown");
    const priorityUp = this.actionButton(this.text.priorityUp, false, () =>
      this.prioritySelected(-5),
    "chevronUp");
    const openLocation = this.actionButton(this.text.openLocation, false, () => {
      const process = this.selected;
      if (process !== null) void this.openLocation(process.pid);
    }, "folder");
    const affinityApply = this.actionButton(this.text.apply, false, () => {
      const process = this.selected;
      if (process !== null) void this.setAffinity(process, this.affinityInput.value);
    }, "check");
    const affinityLabel = h("span", { class: "rm-meta-label", text: `${this.text.affinity}:` });
    this.detailsContent.append(
      h("div", { class: "rm-details-head" }, this.detailsName, this.detailsState),
      h(
        "div",
        { class: "rm-actions" },
        h("div", { class: "rm-action-group" }, end, kill),
        h("div", { class: "rm-action-group" }, suspend, resume),
        h("div", { class: "rm-action-group" }, priorityDown, priorityUp, openLocation),
      ),
      this.detailsMeta,
      this.detailsCommand,
      h("div", { class: "rm-affinity" }, affinityLabel, this.affinityInput, affinityApply),
    );
    this.details.append(
      h("div", { class: "tasks-details-title rm-details-title", text: this.text.details }),
      this.detailsEmpty,
      this.detailsContent,
    );
  }

  private buildPerformance(): void {
    this.perfCpu = this.createMetric("CPU", "cpu", true);
    this.perfRam = this.createMetric("RAM", "ram", true);
    this.perfSwap = this.createMetric(this.text.swap);
    this.perfDisk = this.createMetric(this.text.disk);
    this.perfNet = this.createMetric(this.text.network);
    this.perfGpu = this.createMetric(this.text.gpu);
    this.perfLoad = this.createMetric(this.text.load);
    this.perfUptime = this.createMetric(this.text.uptime);

    this.cpuCard = this.buildChartCard("CPU", new HistoryChart("percent", "CPU history"));
    this.ramCard = this.buildChartCard("RAM", new HistoryChart("percent", "Memory history"));
    this.diskCard = this.buildChartCard(
      this.text.disk,
      new HistoryChart("rate", "Disk throughput history"),
    );
    this.netCard = this.buildChartCard(
      this.text.network,
      new HistoryChart("rate", "Network throughput history"),
    );
    this.gpuCard = this.buildChartCard("GPU", new HistoryChart("percent", "GPU history"));
    this.cpuCard.card.classList.add("rm-chart-wide");
    this.netIfacesBox = h("div", { class: "rm-ifaces" });
    this.netCard.card.append(this.netIfacesBox);

    this.coreGrid = h("div", { class: "rm-core-grid" });
    this.sensorList = h("div", { class: "rm-sensor-list" });
    this.topProcessList = h("div", { class: "rm-top-list" });

    const bottom = h(
      "div",
      { class: "rm-perf-bottom" },
      h(
        "section",
        { class: "rm-panel" },
        h("div", { class: "rm-panel-head" }, h("span", { class: "rm-panel-title", text: this.text.perCore })),
        this.coreGrid,
      ),
      h(
        "section",
        { class: "rm-panel" },
        h("div", { class: "rm-panel-head" }, h("span", { class: "rm-panel-title", text: this.text.sensors })),
        this.sensorList,
      ),
      h(
        "section",
        { class: "rm-panel" },
        h("div", { class: "rm-panel-head" }, h("span", { class: "rm-panel-title", text: this.text.topProcesses })),
        this.topProcessList,
      ),
    );

    this.performanceView = h(
      "div",
      { class: "tasks-performance rm-performance" },
      h(
        "div",
        { class: "rm-perf-head" },
        h("span", { class: "rm-section-title", text: this.text.performanceTab }),
        h("span", { class: "rm-section-sub", text: this.text.liveHint }),
      ),
      h(
        "div",
        { class: "rm-metrics" },
        this.perfCpu.el,
        this.perfRam.el,
        this.perfSwap.el,
        this.perfDisk.el,
        this.perfNet.el,
        this.perfGpu.el,
        this.perfLoad.el,
        this.perfUptime.el,
      ),
      h(
        "div",
        { class: "rm-chart-grid" },
        this.cpuCard.card,
        this.ramCard.card,
        this.diskCard.card,
        this.netCard.card,
        this.gpuCard.card,
      ),
      bottom,
    );
  }

  private buildServices(): void {
    this.servicesList = h("div", { class: "rm-services-list" });
    this.servicesView = h(
      "div",
      { class: "tasks-services rm-services" },
      h(
        "div",
        { class: "rm-services-head" },
        h("span", { text: this.text.name }),
        h("span", { text: this.text.state }),
        h("span", { text: this.text.details }),
        h("span", { text: "" }),
      ),
      this.servicesList,
    );
  }

  private buildStartup(): void {
    this.startupList = h("div", { class: "rm-startup-list" });
    this.startupView = h(
      "div",
      { class: "tasks-startup rm-startup" },
      h(
        "div",
        { class: "rm-startup-head" },
        h("span", { text: this.text.name }),
        h("span", { text: this.text.args }),
        h("span", { text: "" }),
      ),
      this.startupList,
    );
  }

  private buildStatus(): void {
    this.statusSource = h("span", {
      class: "rm-source-badge fallback",
      text: this.text.sourceFallback,
    });
    this.statusAge = h("span", { class: "rm-age", text: "—" });
    this.statusText = h("span", { class: "rm-status-text", text: "" });
    this.statusRight = h("span", { class: "rm-status-right", text: "" });
    this.status = h(
      "footer",
      { class: "tasks-status rm-status" },
      this.statusSource,
      this.statusAge,
      this.statusText,
      h("span", { class: "rm-status-spacer" }),
      this.statusRight,
    );
  }

  private createMetric(label: string, tone = "", bar = false): MetricCard {
    const value = h("b", { class: "rm-metric-value", text: "—" });
    const sub = h("span", { class: "rm-metric-sub", text: "" });
    const fill = bar ? h("span", { class: "rm-metric-fill" }) : null;
    const barEl = bar ? h("span", { class: "rm-metric-bar" }, fill) : null;
    const el = h(
      "div",
      { class: `rm-metric ${tone}`.trim() },
      h("span", { class: "rm-metric-label", text: label }),
      value,
      sub,
      barEl,
    );
    return { el, value, sub, bar: barEl, fill };
  }

  private buildChartCard(title: string, chart: HistoryChart): ChartCard {
    const value = h("b", { class: "rm-chart-value", text: "—" });
    const sub = h("span", { class: "rm-chart-sub", text: "" });
    const legend = h("div", { class: "rm-legend" });
    const placeholder = h("div", { class: "rm-chart-placeholder" });
    placeholder.style.display = "none";
    const card = h(
      "section",
      { class: "tasks-chart-card rm-chart-card" },
      h(
        "div",
        { class: "rm-card-head" },
        h(
          "div",
          { class: "rm-card-titles" },
          h("span", { class: "rm-card-title", text: title }),
          sub,
        ),
        value,
      ),
      chart.element,
      legend,
      placeholder,
    );
    return { card, value, sub, legend, chart, placeholder };
  }

  private headButton(label: string, sort: SortKey, extra: string): HTMLElement {
    const button = h(
      "button",
      {
        class: `tasks-head-cell rm-head-cell ${extra}`,
        attrs: { type: "button", "data-sort": sort },
        on: { click: () => this.toggleSort(sort) },
      },
      h("span", { text: label }),
      h("span", { class: "rm-sort-arrow", text: "" }),
    );
    this.headButtons.set(sort, button);
    return button;
  }

  private toggleSort(sort: SortKey): void {
    if (this.sort === sort) this.sortAsc = !this.sortAsc;
    else {
      this.sort = sort;
      this.sortAsc = false;
    }
    this.render();
  }

  private updateTab(): void {
    for (const button of this.tabsEl.querySelectorAll<HTMLElement>(".tasks-tab")) {
      button.classList.toggle("active", button.dataset.tab === this.tab);
    }
    this.processView.style.display = this.tab === "processes" ? "" : "none";
    this.performanceView.style.display = this.tab === "performance" ? "" : "none";
    this.servicesView.style.display = this.tab === "services" ? "" : "none";
    this.startupView.style.display = this.tab === "startup" ? "" : "none";
    this.search.style.display =
      this.tab === "processes" || this.tab === "services" ? "" : "none";
    this.search.placeholder =
      this.tab === "services" ? this.text.searchService : this.text.search;
    this.treeButton.style.display = this.tab === "processes" ? "" : "none";
    this.statusText.textContent = this.tabLabel();
    this.updateStatusRight();
  }

  private tabLabel(): string {
    if (this.tab === "processes") {
      return this.text.processesShort.replace("{count}", String(this.rows.length));
    }
    if (this.tab === "performance") return this.text.liveHint;
    if (this.tab === "services") {
      return this.text.servicesCount.replace("{count}", String(this.services.length));
    }
    return this.text.startupTab;
  }

  private async manualRefresh(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    this.refreshButton.classList.add("refreshing");
    try {
      if (this.tab === "services") this.servicesAt = 0;
      if (this.tab === "startup") this.startupAt = 0;
      await this.refresh();
    } finally {
      this.refreshing = false;
      this.refreshButton.classList.remove("refreshing");
      this.updateAge();
    }
  }

  private monitorPathList(): Promise<string[]> {
    if (this.monitorPaths !== null) return Promise.resolve(this.monitorPaths);
    this.monitorPathsPromise ??= resolveMonitorUid(this.options.run).then(
      (uid) => monitorPathsForUid(uid).full,
    );
    return this.monitorPathsPromise.then((paths) => {
      this.monitorPaths = paths;
      return paths;
    });
  }

  private async readDaemon(): Promise<string> {
    for (const path of await this.monitorPathList()) {
      const text = await this.options.read(path);
      if (text.trim() !== "") return text;
    }
    return "";
  }

  private async refresh(): Promise<void> {
    if (this.tab === "services") {
      if (Date.now() - this.servicesAt > 3000) await this.loadServices();
      else this.renderServices();
      return;
    }
    if (this.tab === "startup") {
      if (Date.now() - this.startupAt > 3000) await this.loadStartup();
      else this.renderStartup();
      return;
    }
    if (this.loading) return;
    this.loading = true;
    try {
      const daemonText = await this.readDaemon();
      const daemon = parseDaemon(daemonText);
      const daemonFresh = daemonAgeSeconds(daemon) !== null;
      this.sourceRust = daemonFresh;
      let ps = "";
      let statText = "";
      let memoryText = "";
      let uptimeText = "";
      let loadText = "";
      let diskText = "";
      let netText = "";
      let sensorsText = this.sensorsRaw;
      let gpuText = this.gpuRaw;
      if (daemonFresh) {
        const [disk, net] = await Promise.all([
          this.options.read("/proc/diskstats"),
          this.options.read("/proc/net/dev"),
        ]);
        diskText = disk;
        netText = net;
      } else {
        const [stat, memory, uptime, load, disk, net] = await Promise.all([
          this.options.read("/proc/stat"),
          this.options.read("/proc/meminfo"),
          this.options.read("/proc/uptime"),
          this.options.read("/proc/loadavg"),
          this.options.read("/proc/diskstats"),
          this.options.read("/proc/net/dev"),
        ]);
        statText = stat;
        memoryText = memory;
        uptimeText = uptime;
        loadText = load;
        diskText = disk;
        netText = net;
        ps = await this.options.run([
          "ps",
          "-eo",
          "pid=,ppid=,user=,pcpu=,pmem=,rss=,stat=,comm=,args=",
          "--sort=-pcpu",
        ]);
      }
      if (this.tab === "performance") {
        if (Date.now() - this.sensorsAt > 10000) {
          sensorsText = await this.options.run(["sh", "-c", SENSORS_SCRIPT]);
          this.sensorsRaw = sensorsText;
          this.sensorsAt = Date.now();
        }
        if (Date.now() - this.gpuAt > 5000) {
          gpuText = await this.options.run(["sh", "-c", GPU_SCRIPT]);
          this.gpuRaw = gpuText;
          this.gpuAt = Date.now();
        }
      }

      const statSample = parseCpu(statText);
      let computedCpu = 0;
      let computedCores: number[] = statSample.cores.map(() => 0);
      if (this.previousCpu !== null && statSample.total > this.previousCpu.total) {
        const totalDelta = statSample.total - this.previousCpu.total;
        const idleDelta = statSample.idle - this.previousCpu.idle;
        computedCpu = clamp(100 - (idleDelta / totalDelta) * 100, 0, 100);
        computedCores = statSample.cores.map((core, index) => {
          const previous = this.previousCpu?.cores[index];
          if (previous === undefined) return 0;
          const delta = core.total - previous.total;
          if (delta <= 0) return 0;
          return clamp(100 - ((core.idle - previous.idle) / delta) * 100, 0, 100);
        });
      }
      this.previousCpu = statSample;

      const memInfo = parseMeminfo(memoryText);
      if (daemonFresh && daemon !== null) {
        const percentage = daemon.cpu?.percent;
        this.cpuUsage = clamp(
          typeof percentage === "number" && Number.isFinite(percentage)
            ? percentage
            : computedCpu,
          0,
          100,
        );
        const perCore = daemon.cpu?.per_core ?? [];
        this.coreUsage =
          perCore.length > 0
            ? perCore.map((core) => clamp(core.percent ?? 0, 0, 100))
            : computedCores;
        this.cpuCount = Math.max(
          1,
          daemon.cpu?.cores || perCore.length || statSample.cores.length || 1,
        );
      } else {
        this.cpuUsage = computedCpu;
        this.coreUsage = computedCores;
        this.cpuCount = Math.max(1, statSample.cores.length || 1);
      }

      const daemonMemory = daemonFresh && daemon !== null ? daemon.memory : undefined;
      const daemonSwap = daemonFresh && daemon !== null ? daemon.swap : undefined;
      this.totalMemory =
        typeof daemonMemory?.total === "number" && daemonMemory.total > 0
          ? daemonMemory.total / 1024
          : memInfo.total;
      this.usedMemory =
        typeof daemonMemory?.used === "number"
          ? daemonMemory.used / 1024
          : memInfo.used;
      this.swapTotal =
        typeof daemonSwap?.total === "number" ? daemonSwap.total / 1024 : memInfo.swapTotal;
      this.swapUsed =
        typeof daemonSwap?.used === "number" ? daemonSwap.used / 1024 : memInfo.swapUsed;
      const daemonMemoryPercent = daemonMemory?.percent;
      this.memoryPercent =
        typeof daemonMemoryPercent === "number" && Number.isFinite(daemonMemoryPercent)
          ? clamp(daemonMemoryPercent, 0, 100)
          : this.totalMemory > 0
            ? clamp((this.usedMemory / this.totalMemory) * 100, 0, 100)
            : 0;

      const uptimeSeconds =
        daemonFresh && daemon !== null && typeof daemon.uptime === "number"
          ? daemon.uptime
          : Number((uptimeText.trim().split(/\s+/)[0] ?? "0")) || 0;
      this.uptime = formatUptime(uptimeSeconds);
      const daemonLoad = daemonFresh && daemon !== null ? daemon.cpu?.load : undefined;
      const loadValues =
        Array.isArray(daemonLoad) && daemonLoad.length >= 3
          ? daemonLoad.slice(0, 3)
          : loadText
              .trim()
              .split(/\s+/)
              .slice(0, 3)
              .map((value) => Number(value) || 0);
      this.load = loadValues.map((value) => value.toFixed(2)).join(" ");

      const now = Date.now();
      const disk = parseDiskBytes(diskText);
      const net = parseNetDev(netText);
      let computedRx = 0;
      let computedTx = 0;
      if (this.previousIo !== null) {
        const seconds = Math.max(0.5, (now - this.previousIo.time) / 1000);
        this.diskRead = Math.max(0, (disk.read - this.previousIo.read) / seconds);
        this.diskWrite = Math.max(0, (disk.write - this.previousIo.write) / seconds);
        computedRx = Math.max(0, (net.total.rx - this.previousIo.rx) / seconds);
        computedTx = Math.max(0, (net.total.tx - this.previousIo.tx) / seconds);
      }
      this.previousIo = {
        read: disk.read,
        write: disk.write,
        rx: net.total.rx,
        tx: net.total.tx,
        time: now,
      };
      const daemonRx = daemonFresh && daemon !== null ? daemon.network?.rx_rate : undefined;
      const daemonTx = daemonFresh && daemon !== null ? daemon.network?.tx_rate : undefined;
      this.netRx =
        typeof daemonRx === "number" && Number.isFinite(daemonRx)
          ? Math.max(0, daemonRx)
          : computedRx;
      this.netTx =
        typeof daemonTx === "number" && Number.isFinite(daemonTx)
          ? Math.max(0, daemonTx)
          : computedTx;

      const previousTime = this.previousNet?.time ?? now;
      const previousIfaces = this.previousNet?.ifaces ?? new Map<string, { rx: number; tx: number }>();
      const seconds = Math.max(0.5, (now - previousTime) / 1000);
      this.netIfaces = net.ifaces
        .map((iface) => {
          const previous = previousIfaces.get(iface.name);
          return {
            name: iface.name,
            rx: previous === undefined ? 0 : Math.max(0, (iface.rx - previous.rx) / seconds),
            tx: previous === undefined ? 0 : Math.max(0, (iface.tx - previous.tx) / seconds),
          };
        })
        .filter((iface) => iface.rx > 0 || iface.tx > 0 || previousIfaces.has(iface.name))
        .sort((first, second) => second.rx + second.tx - (first.rx + first.tx))
        .slice(0, 5);
      this.previousNet = {
        time: now,
        ifaces: new Map(net.ifaces.map((iface) => [iface.name, { rx: iface.rx, tx: iface.tx }])),
      };

      this.sensors = parseSensors(sensorsText);
      this.gpu = parseGpu(gpuText);

      this.cpuHistory.push(this.cpuUsage);
      this.ramHistory.push(this.memoryPercent);
      this.diskReadHistory.push(this.diskRead);
      this.diskWriteHistory.push(this.diskWrite);
      this.netRxHistory.push(this.netRx);
      this.netTxHistory.push(this.netTx);
      this.gpuHistory.push(this.gpu?.load ?? 0);
      for (const history of [
        this.cpuHistory,
        this.ramHistory,
        this.diskReadHistory,
        this.diskWriteHistory,
        this.netRxHistory,
        this.netTxHistory,
        this.gpuHistory,
      ]) {
        if (history.length > MAX_SAMPLES) history.shift();
      }

      let daemonProcesses = daemonFresh && daemon !== null ? daemon.processes ?? [] : [];
      const daemonTable =
        daemonProcesses.length > 0 &&
        daemonProcesses.every(
          (process) =>
            process.ppid !== undefined &&
            process.user !== undefined &&
            process.state !== undefined,
        );
      if (!daemonTable) {
        daemonProcesses = [];
        if (ps === "") {
          ps = await this.options.run([
            "ps",
            "-eo",
            "pid=,ppid=,user=,pcpu=,pmem=,rss=,stat=,comm=,args=",
            "--sort=-pcpu",
          ]);
        }
      }
      this.rows =
        daemonProcesses.length > 0
          ? daemonProcesses.flatMap((process) => {
              const pid = Number(process.pid);
              if (!Number.isFinite(pid) || pid <= 0) return [];
              const rss = (Number(process.rss) || 0) / 1024;
              return [
                {
                  pid,
                  ppid: Number(process.ppid) || 0,
                  user: process.user ?? "—",
                  cpu: clamp(Number(process.cpu) || 0, 0, 99_999),
                  mem:
                    this.totalMemory > 0 ? clamp((rss / this.totalMemory) * 100, 0, 100) : 0,
                  rss,
                  state: process.state ?? "S",
                  name: process.name ?? `pid ${pid}`,
                  args: process.name ?? "",
                },
              ];
            })
          : this.parseProcesses(ps);

      const selectedPid = this.selected?.pid;
      if (selectedPid !== undefined) {
        const updated = this.rows.find((row) => row.pid === selectedPid);
        if (updated === undefined) {
          this.selected = null;
          this.infoPid = null;
          this.info = [];
          this.affinityValue = "";
        } else {
          this.selected = updated;
        }
      }

      this.lastSampleAt = Date.now();
      this.updateSource();
      this.updateAge();
      this.render();
    } catch {
      this.statusText.textContent = this.text.loading;
    } finally {
      this.loading = false;
    }
  }

  private parseProcesses(text: string): ProcessRow[] {
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .flatMap((line) => {
        const parts = line.split(/\s+/);
        if (parts.length < 8) return [];
        const pid = Number(parts[0]);
        if (!Number.isFinite(pid)) return [];
        return [
          {
            pid,
            ppid: Number(parts[1]) || 0,
            user: parts[2] ?? "",
            cpu: Number(parts[3]) || 0,
            mem: Number(parts[4]) || 0,
            rss: Number(parts[5]) || 0,
            state: parts[6] ?? "",
            name: parts[7] ?? "",
            args: parts.slice(8).join(" "),
          },
        ];
      });
  }

  private updateSource(): void {
    this.statusSource.textContent = this.sourceRust
      ? this.text.sourceRust
      : this.text.sourceFallback;
    this.statusSource.classList.toggle("rust", this.sourceRust);
    this.statusSource.classList.toggle("fallback", !this.sourceRust);
  }

  private updateAge(): void {
    if (this.lastSampleAt === 0) {
      this.statusAge.textContent = "—";
      return;
    }
    const age = Math.max(0, Date.now() - this.lastSampleAt);
    if (age < 1500) this.statusAge.textContent = this.text.ageNow;
    else if (age < 60_000) {
      this.statusAge.textContent = this.text.ageSeconds.replace(
        "{n}",
        String(Math.round(age / 1000)),
      );
    } else {
      this.statusAge.textContent = this.text.ageMinutes.replace(
        "{n}",
        String(Math.floor(age / 60_000)),
      );
    }
  }

  private updateStatusRight(): void {
    if (this.tab === "processes") {
      this.statusRight.textContent = `CPU ${this.cpuUsage.toFixed(1)}% · RAM ${formatMb(
        this.usedMemory,
      )} · ${this.text.statusLoad.replace("{load}", this.load || "—")}`;
    } else if (this.tab === "performance") {
      this.statusRight.textContent = `${this.text.cpuCores}: ${this.cpuCount} · ${this.text.uptime}: ${this.uptime || "—"}`;
    } else if (this.tab === "services") {
      this.statusRight.textContent = this.text.servicesCount.replace(
        "{count}",
        String(this.services.length),
      );
    } else {
      this.statusRight.textContent = this.text.startupTab;
    }
  }

  private compare(first: ProcessRow, second: ProcessRow): number {
    let value = 0;
    if (this.sort === "cpu") value = first.cpu - second.cpu;
    else if (this.sort === "mem") value = first.mem - second.mem;
    else if (this.sort === "pid") value = first.pid - second.pid;
    else if (this.sort === "rss") value = first.rss - second.rss;
    else if (this.sort === "user") value = first.user.localeCompare(second.user);
    else value = first.name.localeCompare(second.name);
    return this.sortAsc ? value : -value;
  }

  private visible(): ProcessRow[] {
    const query = this.query;
    return this.rows
      .filter(
        (row) =>
          query === "" ||
          row.name.toLowerCase().includes(query) ||
          String(row.pid).includes(query) ||
          row.user.toLowerCase().includes(query) ||
          row.args.toLowerCase().includes(query),
      )
      .sort((first, second) => this.compare(first, second));
  }

  private visibleTree(): VisibleRow[] {
    const rows = this.visible();
    const byPid = new Map(rows.map((row) => [row.pid, row]));
    const children = new Map<number, ProcessRow[]>();
    const roots: ProcessRow[] = [];
    for (const row of rows) {
      if (row.ppid !== row.pid && byPid.has(row.ppid)) {
        const list = children.get(row.ppid) ?? [];
        list.push(row);
        children.set(row.ppid, list);
      } else {
        roots.push(row);
      }
    }
    const result: VisibleRow[] = [];
    const seen = new Set<number>();
    const visit = (row: ProcessRow, depth: number): void => {
      if (seen.has(row.pid) || depth > 32) return;
      seen.add(row.pid);
      result.push({ row, depth });
      for (const child of children.get(row.pid) ?? []) visit(child, depth + 1);
    };
    for (const root of roots.sort((first, second) => this.compare(first, second))) {
      visit(root, 0);
    }
    return result;
  }

  private render(): void {
    if (this.tab === "services") {
      this.renderServices();
      return;
    }
    if (this.tab === "startup") {
      this.renderStartup();
      return;
    }
    if (this.tab === "performance") {
      this.renderPerformance();
      return;
    }
    const visibleRows = this.tree
      ? this.visibleTree()
      : this.visible().map((row) => ({ row, depth: 0 }));
    const rows = visibleRows.map((item) => item.row);
    this.setMetric(
      this.summaryCpu,
      `${this.cpuUsage.toFixed(1)}%`,
      `${this.text.cpuCores}: ${this.cpuCount} · ${this.text.statusLoad.replace("{load}", this.load || "—")}`,
      this.cpuUsage,
    );
    this.setMetric(
      this.summaryMemory,
      `${formatMb(this.usedMemory)} / ${formatMb(this.totalMemory)}`,
      `${this.memoryPercent.toFixed(0)}% · ${this.text.swap} ${formatMb(this.swapUsed)}`,
      this.memoryPercent,
    );
    this.setMetric(
      this.summaryProcesses,
      String(this.rows.length),
      this.text.filtered
        .replace("{count}", String(rows.length))
        .replace("{total}", String(this.rows.length)),
    );
    this.setMetric(
      this.summarySystem,
      this.uptime || "—",
      `${this.text.load}: ${this.load || "—"}`,
    );
    this.renderHeadMarks();
    this.renderTopBars();

    if (rows.length === 0) {
      replace(this.list, h("div", { class: "files-empty rm-empty", text: this.text.noProcesses }));
      this.renderDetails();
      this.statusText.textContent = this.text.processesShort.replace("{count}", "0");
      this.updateStatusRight();
      return;
    }
    const scrollTop = this.list.scrollTop;
    const focusedPid =
      document.activeElement instanceof HTMLElement && this.list.contains(document.activeElement)
        ? Number(document.activeElement.closest<HTMLElement>(".tasks-row")?.dataset.pid)
        : Number.NaN;
    replace(
      this.list,
      ...visibleRows.map(({ row, depth }) =>
        h(
          "div",
          {
            class: `tasks-row rm-row ${this.selected?.pid === row.pid ? "selected" : ""}`.trim(),
            dataset: { pid: String(row.pid) },
            attrs: {
              role: "option",
              tabindex: this.selected?.pid === row.pid ? "0" : "-1",
              "aria-selected": this.selected?.pid === row.pid ? "true" : "false",
            },
            on: {
              click: () => this.activateProcess(row.pid),
              dblclick: () => void this.end(row, false),
            },
          },
          h("span", {
            class: "tasks-cell rm-cell pid",
            text: String(row.pid),
            style: { paddingLeft: `${depth * 14}px` },
          }),
          h("span", { class: "tasks-cell rm-cell name", text: row.name, attrs: { title: row.args || row.name } }),
          h("span", { class: "tasks-cell rm-cell user", text: row.user }),
          h("span", {
            class: `tasks-cell rm-cell cpu ${row.cpu > 20 ? "hot" : ""}`,
            text: `${row.cpu.toFixed(1)}%`,
          }),
          h("span", { class: "tasks-cell rm-cell mem", text: `${row.mem.toFixed(1)}%` }),
          h("span", { class: "tasks-cell rm-cell rss", text: formatMb(row.rss) }),
        ),
      ),
    );
    this.list.scrollTop = scrollTop;
    if (Number.isFinite(focusedPid)) this.focusRow(focusedPid, false);
    this.renderDetails();
    this.statusText.textContent = this.text.processesShort.replace(
      "{count}",
      String(this.rows.length),
    );
    this.updateStatusRight();
  }

  private renderHeadMarks(): void {
    for (const [sort, button] of this.headButtons) {
      const arrow = button.querySelector<HTMLElement>(".rm-sort-arrow");
      if (arrow === null) continue;
      arrow.textContent = sort === this.sort ? (this.sortAsc ? "↑" : "↓") : "";
      button.classList.toggle("active", sort === this.sort);
    }
  }

  private renderTopBars(): void {
    const top = this.rows
      .slice()
      .sort((first, second) => second.cpu - first.cpu)
      .slice(0, 8);
    const maximum = Math.max(100, ...top.map((row) => row.cpu));
    replace(
      this.topList,
      ...top.map((row) =>
        h(
          "div",
          { class: "rm-top-row" },
          h("span", { class: "rm-top-name", text: row.name, attrs: { title: row.args || row.name } }),
          h(
            "span",
            { class: "rm-bar-track" },
            h("span", {
              class: "rm-bar-fill",
              style: { width: `${clamp((row.cpu / maximum) * 100, 2, 100)}%` },
            }),
          ),
          h("span", { class: "rm-top-value", text: `${row.cpu.toFixed(1)}%` }),
        ),
      ),
    );
    if (top.length === 0) {
      this.topList.append(h("div", { class: "rm-empty", text: this.text.noData }));
    }
  }

  private renderPerformance(): void {
    this.setMetric(
      this.perfCpu,
      `${this.cpuUsage.toFixed(1)}%`,
      `${this.text.cpuCores}: ${this.cpuCount} · ${this.text.statusLoad.replace("{load}", this.load || "—")}`,
      this.cpuUsage,
    );
    this.setMetric(
      this.perfRam,
      `${formatMb(this.usedMemory)} / ${formatMb(this.totalMemory)}`,
      `${this.memoryPercent.toFixed(0)}% · ${this.text.memoryUsed}`,
      this.memoryPercent,
    );
    const swapPercent = this.swapTotal > 0 ? (this.swapUsed / this.swapTotal) * 100 : 0;
    this.setMetric(
      this.perfSwap,
      `${formatMb(this.swapUsed)} / ${formatMb(this.swapTotal)}`,
      `${swapPercent.toFixed(0)}%`,
      swapPercent,
    );
    this.setMetric(
      this.perfDisk,
      `${formatRate(this.diskRead)} / ${formatRate(this.diskWrite)}`,
      `${this.text.read} · ${this.text.write}`,
    );
    this.setMetric(
      this.perfNet,
      `${formatRate(this.netRx)} / ${formatRate(this.netTx)}`,
      `${this.text.download} · ${this.text.upload}`,
    );
    this.setMetric(
      this.perfGpu,
      this.gpu === null ? "—" : `${this.gpu.load.toFixed(0)}%`,
      this.gpu === null
        ? this.text.gpuUnavailable
        : `${formatGpuMemory(this.gpu.memUsed)} / ${formatGpuMemory(this.gpu.memTotal)} · ${this.gpu.temp.toFixed(0)}°C`,
    );
    this.setMetric(this.perfLoad, this.load || "—", "1m · 5m · 15m");
    this.setMetric(this.perfUptime, this.uptime || "—", this.text.uptime);

    this.cpuCard.value.textContent = `${this.cpuUsage.toFixed(1)}%`;
    this.cpuCard.sub.textContent = `${this.text.cpuCores}: ${this.cpuCount}`;
    this.cpuCard.chart.update(
      [{ label: "CPU", color: COLORS.cpu, values: this.cpuHistory }],
      this.text.noData,
    );
    this.setLegend(this.cpuCard.legend, [
      { label: "CPU", color: COLORS.cpu, value: `${this.cpuUsage.toFixed(1)}%` },
      { label: this.text.load, color: "var(--rm-muted)", value: this.load || "—" },
    ]);

    this.ramCard.value.textContent = `${this.memoryPercent.toFixed(0)}%`;
    this.ramCard.sub.textContent = `${formatMb(this.usedMemory)} ${this.text.ofTotal.replace(
      "{total}",
      formatMb(this.totalMemory),
    )}`;
    this.ramCard.chart.update(
      [{ label: this.text.memoryUsed, color: COLORS.ram, values: this.ramHistory }],
      this.text.noData,
    );
    this.setLegend(this.ramCard.legend, [
      {
        label: this.text.memoryUsed,
        color: COLORS.ram,
        value: `${formatMb(this.usedMemory)} / ${formatMb(this.totalMemory)}`,
      },
      { label: this.text.swap, color: "var(--rm-muted)", value: formatMb(this.swapUsed) },
    ]);

    this.diskCard.value.textContent = `${formatRate(this.diskRead)} / ${formatRate(this.diskWrite)}`;
    this.diskCard.sub.textContent = `${this.text.read} · ${this.text.write}`;
    this.diskCard.chart.update(
      [
        { label: this.text.read, color: COLORS.diskRead, values: this.diskReadHistory },
        { label: this.text.write, color: COLORS.diskWrite, values: this.diskWriteHistory },
      ],
      this.text.noData,
    );
    this.setLegend(this.diskCard.legend, [
      { label: this.text.read, color: COLORS.diskRead, value: formatRate(this.diskRead) },
      { label: this.text.write, color: COLORS.diskWrite, value: formatRate(this.diskWrite) },
    ]);

    this.netCard.value.textContent = `${formatRate(this.netRx)} / ${formatRate(this.netTx)}`;
    this.netCard.sub.textContent = `${this.text.download} · ${this.text.upload}`;
    this.netCard.chart.update(
      [
        { label: this.text.download, color: COLORS.netRx, values: this.netRxHistory },
        { label: this.text.upload, color: COLORS.netTx, values: this.netTxHistory },
      ],
      this.text.noData,
    );
    this.setLegend(this.netCard.legend, [
      { label: this.text.download, color: COLORS.netRx, value: formatRate(this.netRx) },
      { label: this.text.upload, color: COLORS.netTx, value: formatRate(this.netTx) },
    ]);
    const ifaceRows = this.netIfaces.map((iface) =>
      h(
        "div",
        { class: "rm-iface" },
        h("span", { class: "rm-iface-name", text: iface.name }),
        h("span", { class: "rm-iface-value down", text: `↓ ${formatRate(iface.rx)}` }),
        h("span", { class: "rm-iface-value up", text: `↑ ${formatRate(iface.tx)}` }),
      ),
    );
    if (ifaceRows.length > 0) {
      replace(
        this.netIfacesBox,
        h("span", { class: "rm-ifaces-title", text: this.text.interfaces }),
        ...ifaceRows,
      );
    } else {
      replace(this.netIfacesBox);
    }

    const gpuAvailable = this.gpu !== null;
    this.gpuCard.card.classList.toggle("unavailable", !gpuAvailable);
    this.gpuCard.chart.element.style.display = gpuAvailable ? "" : "none";
    this.gpuCard.legend.style.display = gpuAvailable ? "" : "none";
    this.gpuCard.placeholder.style.display = gpuAvailable ? "none" : "";
    if (gpuAvailable && this.gpu !== null) {
      this.gpuCard.value.textContent = `${this.gpu.load.toFixed(0)}%`;
      this.gpuCard.sub.textContent = `${this.gpu.name} · ${this.gpu.temp.toFixed(0)}°C`;
      this.gpuCard.chart.update(
        [{ label: "GPU", color: COLORS.gpu, values: this.gpuHistory }],
        this.text.noData,
      );
      this.setLegend(this.gpuCard.legend, [
        { label: this.text.gpu, color: COLORS.gpu, value: `${this.gpu.load.toFixed(0)}%` },
        {
          label: this.text.vram,
          color: "var(--rm-muted)",
          value: `${formatGpuMemory(this.gpu.memUsed)} / ${formatGpuMemory(this.gpu.memTotal)}`,
        },
      ]);
    } else {
      this.gpuCard.value.textContent = "—";
      this.gpuCard.sub.textContent = this.text.gpuUnavailable;
      replace(
        this.gpuCard.placeholder,
        icon("monitor", 26),
        h("b", { text: this.text.gpuUnavailable }),
        h("span", { text: this.text.gpuUnavailableHint }),
      );
    }

    replace(
      this.coreGrid,
      ...this.coreUsage.map((usage, index) =>
        h(
          "div",
          { class: "rm-core" },
          h("span", { class: "rm-core-label", text: this.text.core.replace("{index}", String(index + 1)) }),
          h(
            "span",
            { class: "rm-core-track" },
            h("span", { class: "rm-core-fill", style: { width: `${usage.toFixed(1)}%` } }),
          ),
          h("span", { class: "rm-core-value", text: `${usage.toFixed(0)}%` }),
        ),
      ),
    );

    const temperatures = this.sensors.filter((sensor) => sensor.kind === "temp").slice(0, 6);
    const fans = this.sensors.filter((sensor) => sensor.kind === "fan").slice(0, 4);
    const sensorRows = [
      ...temperatures.map((sensor) =>
        h(
          "div",
          { class: "rm-sensor" },
          h("span", { class: "rm-sensor-name", text: sensor.label, attrs: { title: sensor.chip } }),
          h(
            "span",
            { class: "rm-sensor-track" },
            h("span", {
              class: `rm-sensor-fill ${sensor.value > 80 ? "hot" : sensor.value > 65 ? "warm" : ""}`.trim(),
              style: { width: `${clamp((sensor.value / 100) * 100, 2, 100)}%` },
            }),
          ),
          h("span", { class: "rm-sensor-value", text: `${sensor.value.toFixed(0)}°C` }),
        ),
      ),
      ...fans.map((sensor) =>
        h(
          "div",
          { class: "rm-sensor fan" },
          h("span", { class: "rm-sensor-name", text: sensor.label, attrs: { title: sensor.chip } }),
          h("span", { class: "rm-sensor-fan", text: this.text.fans }),
          h("span", { class: "rm-sensor-value", text: `${sensor.value.toFixed(0)} rpm` }),
        ),
      ),
    ];
    replace(
      this.sensorList,
      ...(sensorRows.length > 0 ? sensorRows : [h("div", { class: "rm-empty", text: this.text.noSensors })]),
    );

    const top = this.rows
      .slice()
      .sort((first, second) => second.cpu - first.cpu)
      .slice(0, 8);
    const maximum = Math.max(100, ...top.map((row) => row.cpu));
    replace(
      this.topProcessList,
      ...top.map((row) =>
        h(
          "div",
          { class: "rm-top-row" },
          h("span", { class: "rm-top-name", text: row.name, attrs: { title: row.args || row.name } }),
          h(
            "span",
            { class: "rm-bar-track" },
            h("span", {
              class: "rm-bar-fill",
              style: { width: `${clamp((row.cpu / maximum) * 100, 2, 100)}%` },
            }),
          ),
          h("span", { class: "rm-top-value", text: `${row.cpu.toFixed(1)}%` }),
        ),
      ),
    );

    this.statusText.textContent = this.text.liveHint;
    this.updateStatusRight();
  }

  private setMetric(card: MetricCard, value: string, sub: string, percent?: number): void {
    card.value.textContent = value;
    card.sub.textContent = sub;
    if (card.fill !== null && percent !== undefined) {
      card.fill.style.width = `${clamp(percent, 0, 100).toFixed(1)}%`;
    }
  }

  private setLegend(
    legend: HTMLElement,
    items: { label: string; color: string; value: string }[],
  ): void {
    replace(
      legend,
      ...items.map((item) =>
        h(
          "span",
          { class: "rm-legend-item" },
          h("span", { class: "rm-legend-dot", style: { background: item.color } }),
          h("span", { class: "rm-legend-label", text: item.label }),
          h("b", { class: "rm-legend-value", text: item.value }),
        ),
      ),
    );
  }

  private actionButton(
    label: string,
    danger: boolean,
    handler: () => void,
    iconName = "",
  ): HTMLButtonElement {
    const button = h(
      "button",
      {
        class: `secondary-button rm-action ${danger ? "danger" : ""}`.trim(),
        attrs: { type: "button", title: label },
        on: { click: handler },
      },
      iconName !== "" ? icon(iconName, 14) : null,
      h("span", { class: "rm-action-label", text: label }),
    ) as HTMLButtonElement;
    this.actionButtons.push(button);
    return button;
  }

  private renderDetails(): void {
    const process = this.selected;
    if (process === null) {
      this.detailsEmpty.style.display = "";
      this.detailsContent.style.display = "none";
      return;
    }
    this.detailsEmpty.style.display = "none";
    this.detailsContent.style.display = "";
    this.detailsName.textContent = process.name;
    this.detailsState.textContent = process.state || "—";
    this.detailsState.className = `rm-state ${process.state.startsWith("R") ? "running" : process.state.startsWith("S") ? "sleeping" : process.state.startsWith("Z") ? "zombie" : ""}`.trim();
    this.detailsCommand.textContent = process.args || process.name;
    const rows: [string, string][] = [
      ["PID", `${process.pid} · ${this.text.parent} ${process.ppid}`],
      [this.text.user, process.user],
      [this.text.state, process.state || "—"],
      [this.text.cpu, `${process.cpu.toFixed(1)}%`],
      [this.text.memory, `${process.mem.toFixed(1)}% · ${formatMb(process.rss)}`],
    ];
    if (this.infoPid === process.pid) rows.push(...this.info);
    replace(
      this.detailsMeta,
      ...rows.map(([label, value]) =>
        h(
          "div",
          { class: "rm-meta-row" },
          h("span", { class: "rm-meta-label", text: label }),
          h("span", { class: "rm-meta-value", text: value, attrs: { title: value } }),
        ),
      ),
    );
    if (document.activeElement !== this.affinityInput) {
      this.affinityInput.value = this.affinityValue;
    }
    for (const button of this.actionButtons) {
      button.disabled = process.pid <= 1;
    }
  }

  private async loadDetails(process: ProcessRow): Promise<void> {
    const pid = process.pid;
    const [status, cmdline, exe, stat, uptimeText, io] = await Promise.all([
      this.options.run(["sh", "-c", `cat /proc/${pid}/status 2>/dev/null`]),
      this.options.run(["sh", "-c", `tr '\\0' ' ' < /proc/${pid}/cmdline 2>/dev/null`]),
      this.options.run(["sh", "-c", `readlink /proc/${pid}/exe 2>/dev/null`]),
      this.options.run(["sh", "-c", `cat /proc/${pid}/stat 2>/dev/null`]),
      this.options.run(["sh", "-c", "cat /proc/uptime 2>/dev/null"]),
      this.options.run(["sh", "-c", `cat /proc/${pid}/io 2>/dev/null`]),
    ]);
    if (this.selected?.pid !== pid) return;
    const values = new Map<string, string>();
    for (const line of status.split("\n")) {
      const index = line.indexOf(":");
      if (index <= 0) continue;
      values.set(line.slice(0, index).trim(), line.slice(index + 1).trim());
    }
    const info: [string, string][] = [];
    this.affinityValue = values.get("Cpus_allowed_list") ?? this.affinityValue;
    const threads = values.get("Threads");
    if (threads !== undefined) info.push([this.text.threads, threads]);
    const vmSize = values.get("VmSize");
    if (vmSize !== undefined) info.push([this.text.virtual, vmSize]);
    const statText = stat.trim();
    const statMatch = /^\d+ \((.*)\) (.*)$/.exec(statText);
    if (statMatch !== null) {
      const fields = (statMatch[2] ?? "").trim().split(/\s+/);
      if (fields.length > 19) {
        const priority = fields[15];
        const nice = fields[16];
        const startTicks = Number(fields[19]) || 0;
        if (priority !== undefined) info.push([this.text.priority, priority]);
        if (nice !== undefined) info.push([this.text.nice, nice]);
        const uptimeSeconds = Number((uptimeText.trim().split(/\s+/)[0] ?? "0")) || 0;
        const seconds = uptimeSeconds - startTicks / 100;
        if (seconds > 0) {
          const started = new Date(Date.now() - seconds * 1000);
          info.push([this.text.started, started.toLocaleString()]);
        }
      }
    }
    if (exe.trim() !== "") info.push([this.text.executable, exe.trim()]);
    if (cmdline.trim() !== "") info.push([this.text.args, cmdline.trim()]);
    const ioValues = new Map<string, string>();
    for (const line of io.split("\n")) {
      const index = line.indexOf(":");
      if (index <= 0) continue;
      ioValues.set(line.slice(0, index).trim(), line.slice(index + 1).trim());
    }
    const readBytes = Number(ioValues.get("read_bytes") ?? "0") || 0;
    const writeBytes = Number(ioValues.get("write_bytes") ?? "0") || 0;
    if (readBytes > 0 || writeBytes > 0) {
      info.push([
        this.text.io,
        `${this.text.read} ${formatMb(readBytes / 1024)} · ${this.text.write} ${formatMb(writeBytes / 1024)}`,
      ]);
    }
    this.infoPid = pid;
    this.info = info;
    if (this.selected?.pid === pid) this.renderDetails();
  }

  private async loadServices(): Promise<void> {
    if (this.servicesLoading) return;
    this.servicesLoading = true;
    try {
      const output = await this.options.run([
        "systemctl",
        "list-units",
        "--type=service",
        "--all",
        "--no-pager",
        "--plain",
        "--no-legend",
      ]);
      this.services = output
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((line) => {
          const parts = line.split(/\s+/);
          return {
            name: parts[0] ?? "",
            load: parts[1] ?? "",
            active: parts[2] ?? "",
            sub: parts[3] ?? "",
            description: parts.slice(4).join(" "),
          };
        })
        .filter((service) => service.name !== "");
      this.servicesAt = Date.now();
    } catch {
      this.services = [];
    } finally {
      this.servicesLoading = false;
      this.renderServices();
    }
  }

  private renderServices(): void {
    const query = this.query;
    const rows = this.services.filter(
      (service) =>
        query === "" ||
        service.name.toLowerCase().includes(query) ||
        service.description.toLowerCase().includes(query),
    );
    const content =
      rows.length === 0
        ? h("div", { class: "files-empty rm-empty", text: this.text.noServices })
        : rows.map((service) =>
            h(
              "div",
              { class: "rm-service-row" },
              h("span", { class: "rm-service-name", text: service.name }),
              h("span", {
                class: `rm-service-state ${service.active}`,
                text: `${service.active}/${service.sub}`,
              }),
              h("span", { class: "rm-service-description", text: service.description }),
              h(
                "div",
                { class: "rm-service-actions" },
                h("button", {
                  class: "secondary-button rm-action",
                  text:
                    service.active === "active" ? this.text.serviceStop : this.text.serviceStart,
                  on: {
                    click: () =>
                      void this.serviceAction(
                        service.name,
                        service.active === "active" ? "stop" : "start",
                      ),
                  },
                }),
                h("button", {
                  class: "secondary-button rm-action",
                  text: this.text.serviceRestart,
                  on: { click: () => void this.serviceAction(service.name, "restart") },
                }),
              ),
            ),
          );
    replace(
      this.servicesList,
      ...(Array.isArray(content) ? content : [content]),
    );
    this.statusText.textContent = this.text.servicesCount.replace(
      "{count}",
      String(rows.length),
    );
    this.updateStatusRight();
  }

  private async serviceAction(name: string, action: string): Promise<void> {
    const output = await this.options.run(["pkexec", "systemctl", action, name]);
    if (output.trim() !== "") {
      this.options.notify(`${this.text.serviceFailed}: ${output.trim()}`);
    }
    await this.loadServices();
  }

  private async loadStartup(): Promise<void> {
    if (this.startupLoading) {
      this.startupQueued = true;
      return;
    }
    this.startupLoading = true;
    try {
      const output = await this.options.run([
        "sh",
        "-c",
        'for f in "$HOME"/.config/autostart/*.desktop /etc/xdg/autostart/*.desktop; do [ -f "$f" ] || continue; n=$(sed -n "s/^Name=//p" "$f" | head -1); h=$(sed -n "s/^Hidden=//p" "$f" | head -1); g=$(sed -n "s/^X-GNOME-Autostart-enabled=//p" "$f" | head -1); printf "%s\\t%s\\t%s\\t%s\\n" "$f" "${n:-$(basename "$f")}" "${h:-false}" "${g:-true}"; done',
      ]);
      this.startup = output
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((line) => {
          const [path = "", name = "", hidden = "false", gnome = "true"] = line.split("\t");
          const hiddenValue = hidden.trim().toLowerCase();
          const gnomeValue = gnome.trim().toLowerCase();
          return {
            path,
            name: name === "" ? path : name,
            enabled:
              hiddenValue !== "true" &&
              hiddenValue !== "1" &&
              gnomeValue !== "false" &&
              gnomeValue !== "0",
          };
        })
        .filter((entry) => entry.path !== "");
      this.startupAt = Date.now();
    } catch {
      this.startup = [];
    } finally {
      this.startupLoading = false;
      this.renderStartup();
      if (this.startupQueued) {
        this.startupQueued = false;
        void this.loadStartup();
      }
    }
  }

  private renderStartup(): void {
    const rows =
      this.startup.length === 0
        ? h("div", { class: "files-empty rm-empty", text: this.text.startupEmpty })
        : this.startup.map((entry) => {
            const busy = this.startupBusy.has(entry.path);
            return h(
              "div",
              { class: "rm-startup-row" },
              h("span", { class: "rm-startup-name", text: entry.name }),
              h("span", { class: "rm-startup-path", text: entry.path }),
              h("button", {
                class: "secondary-button rm-action",
                text: entry.enabled ? this.text.startupDisable : this.text.startupEnable,
                attrs: { type: "button", ...(busy ? { disabled: "disabled" } : {}) },
                on: { click: () => void this.toggleStartup(entry) },
              }),
            );
          });
    replace(this.startupList, ...(Array.isArray(rows) ? rows : [rows]));
    this.statusText.textContent = this.text.startupTab;
    this.updateStatusRight();
  }

  private async toggleStartup(entry: StartupEntry): Promise<void> {
    if (this.startupBusy.has(entry.path)) return;
    const quote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;
    const userFile = entry.path.includes("/.config/autostart/");
    const baseName = entry.path.split("/").pop() ?? "autostart.desktop";
    const enabled = !entry.enabled;
    // Keep both keys in sync: Hidden is the generic switch, while the GNOME
    // key is honoured by desktops that ignore Hidden.
    const state = enabled
      ? `printf 'Hidden=false\\nX-GNOME-Autostart-enabled=true\\n' >> "$f"`
      : `printf 'Hidden=true\\nX-GNOME-Autostart-enabled=false\\n' >> "$f"`;
    const setup = userFile
      ? `f=${quote(entry.path)}`
      : `d="$HOME/.config/autostart"; mkdir -p "$d" && f="$d"/${quote(baseName)} && { [ -f "$f" ] || cp ${quote(entry.path)} "$f"; }`;
    const marker = "__INFINITY_TASKS_AUTOSTART_FAILED__";
    const command = `${setup} && sed -i '/^Hidden=/d;/^X-GNOME-Autostart-enabled=/d' "$f" && ${state} || printf '${marker}\\n'`;
    this.startupBusy.add(entry.path);
    this.renderStartup();
    let output = "";
    try {
      output = await this.options.run(["sh", "-c", command]);
    } catch (error) {
      output = error instanceof Error ? error.message : String(error);
    }
    const failed = output.includes(marker) || output.trim() !== "";
    if (failed) {
      const detail = output.replace(marker, "").trim();
      this.options.notify(
        detail === "" ? this.text.startupFailed : `${this.text.startupFailed}: ${detail}`,
      );
    } else {
      entry.enabled = enabled;
      this.startupAt = Date.now();
    }
    this.startupBusy.delete(entry.path);
    if (failed) this.renderStartup();
    // Re-read the file either way so the row reflects the on-disk state,
    // including partially applied failures.
    await this.loadStartup();
  }

  private async openLocation(pid: number): Promise<void> {
    const exe = await this.options.run(["sh", "-c", `readlink /proc/${pid}/exe 2>/dev/null`]);
    const path = exe.trim();
    if (path === "") {
      this.options.notify(this.text.detailsUnavailable);
      return;
    }
    const parent = path.slice(0, path.lastIndexOf("/")) || "/";
    await this.options.run(["xdg-open", parent]);
  }

  private async signal(process: ProcessRow, signal: string, done: string): Promise<void> {
    const result = await this.options.run([
      "sh",
      "-c",
      `kill -${signal} ${process.pid} 2>&1 || true`,
    ]);
    this.options.notify(result.trim() === "" ? done : `${this.text.failed}: ${result.trim()}`);
    await this.refresh();
  }

  private async priority(process: ProcessRow, delta: number): Promise<void> {
    const value = delta > 0 ? `+${delta}` : String(delta);
    const result = await this.options.run([
      "pkexec",
      "renice",
      value,
      "-p",
      String(process.pid),
    ]);
    if (result.trim() !== "") {
      this.options.notify(`${this.text.priorityFailed}: ${result.trim()}`);
    }
    await this.loadDetails(process);
  }

  private async setAffinity(process: ProcessRow, value: string): Promise<void> {
    const target = value.trim();
    if (target === "") return;
    const result = await this.options.run([
      "pkexec",
      "taskset",
      "-pc",
      target,
      String(process.pid),
    ]);
    if (result.trim() !== "") {
      this.options.notify(`${this.text.affinityFailed}: ${result.trim()}`);
    }
    await this.loadDetails(process);
  }

  private async end(process: ProcessRow, force: boolean): Promise<void> {
    if (process.pid <= 1) {
      this.options.notify(this.text.protected);
      return;
    }
    const confirmed = await this.options.confirm({
      title: force ? this.text.kill : this.text.end,
      message: this.text.endConfirm.replace("{name}", process.name).replace("{pid}", String(process.pid)),
      detail: this.text.endMessage,
      confirmText: force ? this.text.kill : this.text.end,
      cancelText: this.text.cancel ?? "Cancel",
      danger: true,
    });
    if (!confirmed) return;
    const result = await this.options.run([
      "sh",
      "-c",
      `kill ${force ? "-KILL" : "-TERM"} ${process.pid} 2>&1 || true`,
    ]);
    this.options.notify(
      result.trim() === ""
        ? force
          ? this.text.killDone
          : this.text.endDone
        : `${this.text.failed}: ${result.trim()}`,
    );
    await this.refresh();
  }

  private clearSearch(): void {
    if (this.search.value === "" && this.query === "") return;
    this.search.value = "";
    this.query = "";
    this.render();
  }

  private onKeyDown(event: KeyboardEvent): void {
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return;
    }
    if (target instanceof HTMLElement && target.closest("button") !== null) return;
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      if (this.query !== "" || this.search.value !== "") {
        this.clearSearch();
        this.search.focus();
      } else if (this.selected !== null) {
        this.selected = null;
        this.infoPid = null;
        this.info = [];
        this.affinityValue = "";
        this.render();
      }
      return;
    }
    if (this.tab !== "processes") return;
    if (
      key === "ArrowDown" ||
      key === "ArrowUp" ||
      key === "Home" ||
      key === "End" ||
      key === "PageDown" ||
      key === "PageUp"
    ) {
      event.preventDefault();
      this.moveProcessSelection(key);
      return;
    }
    const rowElement =
      target instanceof HTMLElement ? target.closest<HTMLElement>(".tasks-row") : null;
    if (key === "Enter" || key === " ") {
      if (rowElement === null) return;
      event.preventDefault();
      this.activateProcess(Number(rowElement.dataset.pid));
      return;
    }
    if (key === "Delete" && this.selected !== null) {
      event.preventDefault();
      void this.endSelected(false);
    }
  }

  private moveProcessSelection(key: string): void {
    const nodes = [...this.list.querySelectorAll<HTMLElement>(".tasks-row[data-pid]")];
    if (nodes.length === 0) return;
    const current =
      this.selected === null
        ? -1
        : nodes.findIndex((node) => Number(node.dataset.pid) === this.selected?.pid);
    const page = Math.max(1, Math.floor((this.list.clientHeight || 320) / 32));
    let index = current < 0 ? 0 : current;
    if (key === "ArrowDown") index = Math.min(nodes.length - 1, (current < 0 ? -1 : current) + 1);
    else if (key === "ArrowUp") index = Math.max(0, (current < 0 ? 0 : current) - 1);
    else if (key === "Home") index = 0;
    else if (key === "End") index = nodes.length - 1;
    else if (key === "PageDown") index = Math.min(nodes.length - 1, (current < 0 ? 0 : current) + page);
    else if (key === "PageUp") index = Math.max(0, (current < 0 ? 0 : current) - page);
    this.activateProcess(Number(nodes[index]?.dataset.pid));
  }

  private activateProcess(pid: number): void {
    if (!Number.isFinite(pid)) return;
    const row = this.rows.find((item) => item.pid === pid);
    if (row === undefined) return;
    this.selected = row;
    if (this.infoPid !== row.pid) {
      this.infoPid = null;
      this.info = [];
      this.affinityValue = "";
    }
    this.render();
    this.focusRow(row.pid);
    void this.loadDetails(row);
  }

  private focusRow(pid: number, scroll = true): void {
    const node = [...this.list.querySelectorAll<HTMLElement>(".tasks-row[data-pid]")].find(
      (item) => item.dataset.pid === String(pid),
    );
    if (node === undefined) return;
    node.focus({ preventScroll: true });
    if (scroll) node.scrollIntoView({ block: "nearest" });
  }

  private endSelected(force: boolean): Promise<void> {
    const process = this.selected;
    return process === null ? Promise.resolve() : this.end(process, force);
  }

  private signalSelected(signal: string, done: string): Promise<void> {
    const process = this.selected;
    return process === null ? Promise.resolve() : this.signal(process, signal, done);
  }

  private prioritySelected(delta: number): Promise<void> {
    const process = this.selected;
    return process === null ? Promise.resolve() : this.priority(process, delta);
  }
}

const SENSORS_SCRIPT = String.raw`for h in /sys/class/hwmon/hwmon*; do
  [ -d "$h" ] || continue
  chip=$(cat "$h/name" 2>/dev/null)
  [ -n "$chip" ] || chip=hwmon
  for t in "$h"/temp*_input; do
    [ -f "$t" ] || continue
    v=$(cat "$t" 2>/dev/null) || continue
    label_file=$(printf '%s' "$t" | sed 's/_input$/_label/')
    l=$(cat "$label_file" 2>/dev/null)
    base=$(basename "$t" _input)
    [ -n "$l" ] || l="$base"
    printf 'T\t%s\t%s\t%s\n' "$chip" "$l" "$v"
  done
  for f in "$h"/fan*_input; do
    [ -f "$f" ] || continue
    v=$(cat "$f" 2>/dev/null) || continue
    label_file=$(printf '%s' "$f" | sed 's/_input$/_label/')
    l=$(cat "$label_file" 2>/dev/null)
    base=$(basename "$f" _input)
    [ -n "$l" ] || l="$base"
    printf 'F\t%s\t%s\t%s\n' "$chip" "$l" "$v"
  done
done
`;

const GPU_SCRIPT = String.raw`
for d in /sys/class/drm/card*/device; do
  [ -d "$d" ] || continue
  busy=$(cat "$d/gpu_busy_percent" 2>/dev/null) || continue
  [ -n "$busy" ] || continue
  used=$(cat "$d/mem_info_vram_used" 2>/dev/null)
  total=$(cat "$d/mem_info_vram_total" 2>/dev/null)
  temp=""
  for h in "$d"/hwmon/hwmon*/temp1_input; do
    [ -f "$h" ] || continue
    temp=$(cat "$h" 2>/dev/null)
    break
  done
  driver=$(sed -n 's/^DRIVER=//p' "$d/uevent" 2>/dev/null | head -1)
  [ -n "$driver" ] || driver=GPU
  [ -n "$used" ] || used=0
  [ -n "$total" ] || total=0
  [ -n "$temp" ] || temp=0
  printf 'SYS\t%s\t%s\t%s\t%s\t%s\n' "$driver" "$busy" "$used" "$total" "$temp"
  break
done
if command -v nvidia-smi >/dev/null 2>&1; then
  timeout 2 nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits 2>/dev/null | while IFS=, read -r name util used total temp; do
    printf 'NVSMI\t%s\t%s\t%s\t%s\t%s\n' "$name" "$util" "$used" "$total" "$temp"
    break
  done
fi
`;
