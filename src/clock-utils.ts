/** Time formatting shared by the stopwatch and timer mini-apps. */

export const pad2 = (value: number): string =>
  String(Math.max(0, Math.floor(value))).padStart(2, "0");

export type StopwatchParts = {
  main: string;
  fraction: string;
};

export const formatStopwatch = (milliseconds: number): StopwatchParts => {
  const centiseconds = Math.max(0, Math.floor(milliseconds / 10));
  const fraction = centiseconds % 100;
  const totalSeconds = Math.floor(centiseconds / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  return {
    main: hours > 0
      ? `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
      : `${pad2(minutes)}:${pad2(seconds)}`,
    fraction: pad2(fraction),
  };
};

export const formatTimer = (milliseconds: number): string => {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
};

export const formatLap = (milliseconds: number): string => {
  const parts = formatStopwatch(milliseconds);
  return `${parts.main}.${parts.fraction}`;
};

export const ringProgress = (value: number, total: number): number => {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(1, value / total));
};
