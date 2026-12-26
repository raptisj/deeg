import "server-only";
import { MetadataError } from "./contracts";

// Serialize the complete response read, including retries, across all callers.
export class MusicBrainzThrottle {
  private tail = Promise.resolve();
  private nextStart = 0;
  private pending = 0;
  private cooldown = 0;

  defer(header: string | null) {
    if (!header) return;
    const until = /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header);
    if (!Number.isFinite(until)) return;
    this.cooldown = Math.max(this.cooldown, until);
    this.nextStart = Math.max(this.nextStart, until);
  }

  cooldownMs() {
    return Math.max(0, this.cooldown - Date.now());
  }

  async run<T>(task: () => Promise<T>, optional = false, deadline = Infinity): Promise<T> {
    if (this.pending >= 8 || (optional && (this.pending > 0 || this.cooldown > Date.now()))) throw new MetadataError("RATE_LIMIT");
    this.pending++;
    const queued = this.tail.then(async () => {
      const delay = this.nextStart - Date.now();
      if (Math.max(Date.now(), this.nextStart) >= deadline) throw new MetadataError("TIMEOUT");
      if (delay > 5000) throw new MetadataError("UNAVAILABLE");
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      if (Date.now() >= deadline) throw new MetadataError("TIMEOUT");
      if (optional && this.pending > 1) throw new MetadataError("RATE_LIMIT");
      this.nextStart = Date.now() + 1000;
      return task();
    });
    this.tail = queued.then(() => {}, () => {});
    try {
      return await queued;
    } finally {
      this.pending--;
    }
  }
}

const instance = globalThis as typeof globalThis & { deegMusicBrainz?: MusicBrainzThrottle };
export const sharedThrottle = instance.deegMusicBrainz ??= new MusicBrainzThrottle();
