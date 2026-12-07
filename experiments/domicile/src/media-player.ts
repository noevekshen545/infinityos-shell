/**
 * Thin wrapper around playerctl for the dock equalizer and mini player.
 *
 * Playback belongs to the running MPRIS client; the shell only reads state and
 * forwards transport commands. Every command is quoted and best-effort.
 */

export type MediaState = {
  active: boolean;
  playing: boolean;
  title: string;
  artist: string;
  album: string;
  player?: string;
  artUrl?: string;
  position: number;
  duration: number;
  volume?: number;
};

type Run = (argv: string[]) => Promise<string>;

const FIELD = "\t";
const METADATA_FORMAT =
  "{{status}}\t{{title}}\t{{artist}}\t{{album}}\t{{mpris:length}}\t{{mpris:artUrl}}\t{{playerName}}";

export class MediaPlayerService {
  private readonly run: Run;

  constructor(run: Run) {
    this.run = run;
  }

  async poll(): Promise<MediaState | undefined> {
    let metadata = "";
    try {
      metadata = await this.run(["playerctl", "metadata", "--format", METADATA_FORMAT]);
    } catch {
      return undefined;
    }
    const parts = metadata.replace(/\r/g, "").split(FIELD);
    if (parts.length < 2) return undefined;
    const status = (parts[0] ?? "").trim();
    const title = (parts[1] ?? "").trim();
    if (title === "" || /^(stopped|no players found)$/i.test(status)) return undefined;
    const artist = (parts[2] ?? "").trim();
    const album = (parts[3] ?? "").trim();
    const art = (parts[5] ?? "").trim();
    const player = (parts[6] ?? "").trim();
    const rawLength = Number((parts[4] ?? "").trim());
    const duration =
      Number.isFinite(rawLength) && rawLength > 0
        ? rawLength > 100_000
          ? rawLength / 1_000_000
          : rawLength
        : 0;
    let position = 0;
    try {
      const rawPosition = Number((await this.run(["playerctl", "position"])).trim());
      if (Number.isFinite(rawPosition) && rawPosition >= 0) position = rawPosition;
    } catch {
      // Some MPRIS players do not expose position.
    }
    return {
      active: true,
      playing: /playing/i.test(status),
      title,
      artist,
      album,
      ...(player === "" ? {} : { player }),
      position: Math.min(position, duration > 0 ? duration : position),
      duration,
      ...(art !== "" && /^(https?:|data:)/i.test(art) ? { artUrl: art } : {}),
    };
  }

  async playPause(): Promise<void> {
    await this.safe(["playerctl", "play-pause"]);
  }

  async previous(): Promise<void> {
    await this.safe(["playerctl", "previous"]);
  }

  async next(): Promise<void> {
    await this.safe(["playerctl", "next"]);
  }

  async seek(seconds: number): Promise<void> {
    const value = Math.max(0, Math.round(seconds * 10) / 10);
    await this.safe(["playerctl", "position", String(value)]);
  }

  async volume(value: number): Promise<void> {
    const clamped = Math.min(1, Math.max(0, value));
    await this.safe(["playerctl", "volume", clamped.toFixed(2)]);
  }

  private async safe(argv: string[]): Promise<void> {
    try {
      await this.run(argv);
    } catch {
      // A missing or stopped player is not an error worth interrupting the UI.
    }
  }
}
