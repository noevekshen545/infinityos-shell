import { h } from "./dom";
import "./battery-panel.css";

export type BatteryDetails = {
  present: boolean;
  percent: number;
  status: string;
  charging: boolean;
  acOnline?: boolean;
  powerW?: number;
  energyWh?: number;
  energyFullWh?: number;
  energyDesignWh?: number;
  voltageV?: number;
  temperatureC?: number;
  cycles?: number;
  healthPercent?: number;
  /** Seconds until empty (discharging) or full (charging). */
  timeToEmpty?: number;
  timeToFull?: number;
  model?: string;
  vendor?: string;
  serial?: string;
};

export type BatterySample = {
  t: number;
  p: number;
  w?: number;
  c?: boolean;
};

export type BatteryRange = "24h" | "7d" | "30d";

const HISTORY_KEY = "infinityos.battery.history.v2";
const HISTORY_MAX_AGE = 31 * 24 * 60 * 60 * 1000;
const HISTORY_MAX_POINTS = 9000;
const SAMPLE_INTERVAL = 45_000;

function number(map: Map<string, string>, key: string): number | undefined {
  const raw = map.get(key);
  if (raw === undefined || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Parse Linux `POWER_SUPPLY_*` uevent data.  Energy is normalised to Wh even
 * when the firmware reports charge in Ah instead.
 */
export function parseBatteryUevent(
  text: string,
  acOnline?: boolean,
): BatteryDetails | undefined {
  const map = new Map<string, string>();
  for (const line of text.split("\n")) {
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    map.set(line.slice(0, equals).trim(), line.slice(equals + 1).trim());
  }
  if (map.get("POWER_SUPPLY_PRESENT") === "0") return undefined;
  const percent = number(map, "POWER_SUPPLY_CAPACITY");
  if (percent === undefined) return undefined;
  const status = map.get("POWER_SUPPLY_STATUS") ?? "";
  const charging = /charging|full/i.test(status);
  const model = map.get("POWER_SUPPLY_MODEL_NAME")?.trim() || undefined;
  const vendor = map.get("POWER_SUPPLY_MANUFACTURER")?.trim() || undefined;
  const serial = map.get("POWER_SUPPLY_SERIAL_NUMBER")?.trim() || undefined;
  const voltageUv = number(map, "POWER_SUPPLY_VOLTAGE_NOW");
  const voltageV = voltageUv === undefined ? undefined : voltageUv / 1e6;
  const energyNowUwh =
    number(map, "POWER_SUPPLY_ENERGY_NOW") ??
    (() => {
      const chargeUah = number(map, "POWER_SUPPLY_CHARGE_NOW");
      return chargeUah !== undefined && voltageUv !== undefined
        ? (chargeUah * voltageUv) / 1e6
        : undefined;
    })();
  const energyFullUwh =
    number(map, "POWER_SUPPLY_ENERGY_FULL") ??
    (() => {
      const chargeUah = number(map, "POWER_SUPPLY_CHARGE_FULL");
      return chargeUah !== undefined && voltageUv !== undefined
        ? (chargeUah * voltageUv) / 1e6
        : undefined;
    })();
  const energyDesignUwh =
    number(map, "POWER_SUPPLY_ENERGY_FULL_DESIGN") ??
    (() => {
      const chargeUah = number(map, "POWER_SUPPLY_CHARGE_FULL_DESIGN");
      return chargeUah !== undefined && voltageUv !== undefined
        ? (chargeUah * voltageUv) / 1e6
        : undefined;
    })();
  const powerUw =
    number(map, "POWER_SUPPLY_POWER_NOW") ??
    (() => {
      const currentUa = number(map, "POWER_SUPPLY_CURRENT_NOW");
      return currentUa !== undefined && voltageUv !== undefined
        ? (currentUa * voltageUv) / 1e6
        : undefined;
    })();
  const powerW = powerUw === undefined ? undefined : powerUw / 1e6;
  const temperatureC =
    number(map, "POWER_SUPPLY_TEMP") === undefined
      ? undefined
      : (number(map, "POWER_SUPPLY_TEMP") as number) / 10;
  const energyWh = energyNowUwh === undefined ? undefined : energyNowUwh / 1e6;
  const energyFullWh = energyFullUwh === undefined ? undefined : energyFullUwh / 1e6;
  const energyDesignWh = energyDesignUwh === undefined ? undefined : energyDesignUwh / 1e6;
  let timeToEmpty = number(map, "POWER_SUPPLY_TIME_TO_EMPTY_NOW");
  let timeToFull = number(map, "POWER_SUPPLY_TIME_TO_FULL_NOW");
  if (timeToEmpty === undefined && energyWh !== undefined && powerW !== undefined && powerW > 0.05 && !charging) {
    timeToEmpty = (energyWh / powerW) * 3600;
  }
  if (
    timeToFull === undefined &&
    energyWh !== undefined &&
    energyFullWh !== undefined &&
    powerW !== undefined &&
    powerW > 0.05 &&
    charging
  ) {
    timeToFull = (Math.max(0, energyFullWh - energyWh) / powerW) * 3600;
  }
  return {
    present: true,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    status,
    charging,
    acOnline,
    powerW,
    energyWh,
    energyFullWh,
    energyDesignWh,
    voltageV,
    temperatureC,
    cycles: number(map, "POWER_SUPPLY_CYCLE_COUNT"),
    healthPercent:
      energyFullWh !== undefined && energyDesignWh !== undefined && energyDesignWh > 0
        ? (energyFullWh / energyDesignWh) * 100
        : undefined,
    timeToEmpty,
    timeToFull,
    model,
    vendor,
    serial,
  };
}

async function readAcOnline(readText: (path: string) => Promise<string>): Promise<boolean | undefined> {
  for (const name of ["AC", "ACAD", "ADP1"]) {
    const raw = (await readText(`/sys/class/power_supply/${name}/online`)).trim();
    if (raw !== "") return raw === "1";
  }
  return undefined;
}

export async function readBatteryDetails(
  readText: (path: string) => Promise<string>,
): Promise<BatteryDetails | undefined> {
  const acOnline = await readAcOnline(readText);
  for (const name of ["BAT0", "BAT1", "BAT2", "BAT3"]) {
    const uevent = await readText(`/sys/class/power_supply/${name}/uevent`);
    if (uevent.trim() === "") continue;
    const details = parseBatteryUevent(uevent, acOnline);
    if (details !== undefined) return details;
  }
  return undefined;
}

function downsample(samples: BatterySample[], maxPoints: number): BatterySample[] {
  if (samples.length <= maxPoints) return samples;
  const bucket = samples.length / maxPoints;
  const result: BatterySample[] = [];
  for (let index = 0; index < maxPoints; index += 1) {
    const from = Math.floor(index * bucket);
    const to = Math.max(from + 1, Math.floor((index + 1) * bucket));
    const slice = samples.slice(from, to);
    if (slice.length === 0) continue;
    const sumP = slice.reduce((sum, item) => sum + item.p, 0);
    const watts = slice.map((item) => item.w).filter((value): value is number => value !== undefined);
    const last = slice[slice.length - 1];
    if (last === undefined) continue;
    result.push({
      t: last.t,
      p: Math.round(sumP / slice.length),
      w: watts.length === 0 ? undefined : watts.reduce((sum, value) => sum + value, 0) / watts.length,
      c: last.c,
    });
  }
  return result;
}

export class BatteryHistory {
  private samples: BatterySample[] = [];
  private lastSave = 0;

  constructor() {
    this.load();
  }

  private storage(): Storage | undefined {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }

  private load(): void {
    const storage = this.storage();
    if (storage === undefined) return;
    try {
      const raw = storage.getItem(HISTORY_KEY);
      if (raw === null) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      const samples: BatterySample[] = [];
      for (const item of parsed) {
        if (item === null || typeof item !== "object") continue;
        const record = item as Record<string, unknown>;
        const t = Number(record.t);
        const p = Number(record.p);
        if (!Number.isFinite(t) || !Number.isFinite(p)) continue;
        const sample: BatterySample = {
          t,
          p: Math.max(0, Math.min(100, Math.round(p))),
          c: record.c === true,
        };
        const w = record.w === undefined ? undefined : Number(record.w);
        if (w !== undefined && Number.isFinite(w)) sample.w = w;
        samples.push(sample);
      }
      this.samples = samples.slice(-HISTORY_MAX_POINTS);
    } catch {
      this.samples = [];
    }
  }

  record(sample: BatterySample): void {
    const last = this.samples[this.samples.length - 1];
    if (
      last !== undefined &&
      sample.t - last.t < SAMPLE_INTERVAL &&
      last.p === sample.p &&
      Math.abs((last.w ?? 0) - (sample.w ?? 0)) < 0.15
    ) {
      return;
    }
    this.samples.push(sample);
    const cutoff = sample.t - HISTORY_MAX_AGE;
    this.samples = this.samples.filter((item) => item.t >= cutoff).slice(-HISTORY_MAX_POINTS);
    if (sample.t - this.lastSave > 30_000) this.save();
  }

  save(): void {
    const storage = this.storage();
    if (storage === undefined) return;
    try {
      storage.setItem(HISTORY_KEY, JSON.stringify(this.samples));
      this.lastSave = Date.now();
    } catch {
      // Storage can be full or disabled; the live history still works.
    }
  }

  series(range: BatteryRange): BatterySample[] {
    const span =
      range === "24h"
        ? 24 * 60 * 60 * 1000
        : range === "7d"
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - span;
    return downsample(
      this.samples.filter((item) => item.t >= cutoff),
      160,
    );
  }
}

export function batteryGauge(percent: number, charging: boolean, compact = false): HTMLElement {
  const level = Math.max(0, Math.min(100, percent));
  const gauge = h("span", {
    class: `battery-gauge ${compact ? "compact" : "tall"} ${charging ? "charging" : ""} ${level <= 15 ? "low" : ""}`,
    attrs: { "aria-hidden": "true" },
    dataset: { level: String(Math.round(level)) },
  });
  const body = h("span", { class: "battery-gauge-body" });
  body.append(
    h("span", {
      class: "battery-gauge-fill",
      style: compact ? { width: `${level}%` } : { height: `${level}%` },
    }),
  );
  gauge.append(body, h("span", { class: "battery-gauge-cap" }));
  if (charging) {
    gauge.append(
      h("span", {
        class: "battery-gauge-bolt",
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2 4.6 14h5.7l-1.1 8 8.6-12h-5.7l1.1-8Z"/></svg>',
      }),
    );
  }
  return gauge;
}

export function batteryChartSvg(
  samples: BatterySample[],
  key: "p" | "w",
  width: number,
  height: number,
  color: string,
): string {
  if (samples.length < 2) {
    return `<svg viewBox="0 0 ${width} ${height}" class="battery-chart-svg" preserveAspectRatio="none" role="img"><line x1="0" y1="${height - 1}" x2="${width}" y2="${height - 1}" stroke="currentColor" stroke-opacity=".18"/></svg>`;
  }
  const values = samples.map((item) => (key === "p" ? item.p : (item.w ?? 0)));
  const min = key === "p" ? 0 : Math.max(0, Math.min(...values) * 0.8);
  const max = key === "p" ? 100 : Math.max(1, Math.max(...values) * 1.1);
  const span = Math.max(0.001, max - min);
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const area = `M0,${height} L${points} L${width},${height} Z`;
  return `<svg viewBox="0 0 ${width} ${height}" class="battery-chart-svg" preserveAspectRatio="none" role="img"><path d="${area}" fill="${color}" opacity=".16"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function formatDuration(
  seconds: number | undefined,
  hours: string,
  minutes: string,
  days: string,
): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const totalMinutes = Math.round(seconds / 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const restMinutes = totalMinutes % 60;
  if (wholeHours >= 24) {
    const wholeDays = Math.floor(wholeHours / 24);
    return `${wholeDays} ${days} ${wholeHours % 24} ${hours}`;
  }
  if (wholeHours > 0) return `${wholeHours} ${hours} ${restMinutes} ${minutes}`;
  return `${restMinutes} ${minutes}`;
}
