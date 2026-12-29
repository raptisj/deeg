import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { editInput, generatedInsights, type Interpretation } from "../../lib/insights";
import type { AIConfig } from "../ai/config";
import type { ProviderFactory } from "../ai/contracts";
import { AIError } from "../ai/errors";
import { enrichmentVersion } from "../ai/providers";
import { confirmedAlbum } from "../repositories/metadata";
import { scoringProfiles } from "../repositories/insight-scoring";
import { insightRepository } from "../repositories/insights";
import { creditFlags } from "./credits";
import { connectionEvidence } from "../repositories/connections";
import { combine } from "../similarity/connections";
import { rank } from "../similarity/rank";
import { aiService } from "./ai";

// Compatible prompts share the v1 automatic reservation across reloads and upgrades.
// Format the namespaced digest as a custom UUID (v8) for the existing usage ledger.
function automaticRequestId(key: string) {
  const hex = createHash("sha256").update("deeg:album-insights:" + key).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), "8" + hex.slice(13, 16),
    "a" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
}

// A single Node instance coordinates concurrent tabs. No transaction spans provider I/O.
const instance = globalThis as typeof globalThis & { deegEnrichment?: Map<string, Promise<Interpretation>> };
const pending = instance.deegEnrichment ??= new Map<string, Promise<Interpretation>>();

export function albumService(db: NodePgDatabase, owner: { id: string }, config: AIConfig, factory?: ProviderFactory) {
  const cache = insightRepository(db, owner, enrichmentVersion, ["enrich_v1", "provisional_v1"]);
  const ai = aiService(db, owner, config, factory);

  async function versionForOwner() {
    const { preferredProvider, billingMode } = await ai.settings();
    if (!preferredProvider || !billingMode) return null;
    const model = config[preferredProvider].model;
    if (!model) return null;
    return {
      selection: { preferredProvider, billingMode },
      version: { provider: preferredProvider, model, promptVersion: enrichmentVersion },
    };
  }

  async function load(id: string) {
    if (!z.uuid().safeParse(id).success) return null;
    const record = await confirmedAlbum(db, owner, id);
    if (!record) return null;
    const current = await versionForOwner();
    return { ...record.album, libraryItemId: record.libraryItemId, savedAt: record.savedAt?.toISOString() ?? null,
      libraryStatus: record.libraryStatus, hasScan: !!record.scanId && !record.manualSearch,
      profile: current ? await cache.read(record.album.id, current.version) : null };
  }

  return {
    async read(id: string) {
      const current = await load(id);
      if (!current) return null;
      const { profile, ...album } = current;
      return { ...album, insights: profile?.display ?? null };
    },
    async edit(id: string, input: unknown): Promise<Interpretation> {
      const parsed = editInput.safeParse(input);
      if (!parsed.success || !z.uuid().safeParse(id).success) throw new AIError("INVALID_INPUT");
      const current = await load(id);
      if (!current?.profile) throw new AIError("NOT_FOUND");
      const saved = await cache.edit(id, current.profile.display, parsed.data);
      if (!saved) throw new AIError("INSIGHTS_CHANGED");
      return saved;
    },
    async related(id: string) {
      const current = await load(id);
      if (!current) throw new AIError("NOT_FOUND");
      const flags = creditFlags();
      const prior = current.profile ? await cache.priorAlbums(id, current.profile.display) : [];
      // Roll back only sound matching. Keep the same owner, prompt and credit policy.
      const legacy = process.env.VOCABULARY_LEGACY_SCORING === "true";
      const profiles = legacy ? prior.map(item => item.profile.raw) : prior.length ? await scoringProfiles(db, prior.map(item => item.profile)) : [];
      const sound = current.profile && profiles.length ? rank({
        albumId: current.id, artist: current.artist, firstReleaseDate: current.firstReleaseDate,
        insights: legacy ? current.profile.raw : current.profile.display.selections,
      }, prior.map((item, index) => ({ ...item, insights: profiles[index] }))) : { items: [] };
      if (!flags.display || (!flags.connections && !sound.items.length)) return sound;
      return combine(sound, id, await connectionEvidence(db, owner, id), flags.connections);
    },
    async generate(id: string, requestId: string, refreshRevision?: string) {
      if (!z.uuid().safeParse(id).success || (requestId !== "automatic" && !z.uuid().safeParse(requestId).success)) throw new AIError("INVALID_INPUT");
      const record = await confirmedAlbum(db, owner, id);
      if (!record) throw new AIError("NOT_FOUND");
      const { scanId, album } = record;
      const current = await versionForOwner();
      if (!current) throw new AIError("NOT_CONFIGURED");
      const { selection, version } = current;
      // An unsuccessful or uncertain v1 call still requires an explicit retry.
      const key = JSON.stringify([owner.id, album.id, { ...version, promptVersion: "enrich_v1" }]);
      const existing = pending.get(key);
      if (existing) return existing;

      const generateOnce = async () => {
        const saved = await cache.read(album.id, version);
        if (refreshRevision) {
          if (!album.musicbrainzId || requestId === "automatic" || saved?.display.revision !== refreshRevision ||
              saved.display.promptVersion !== "provisional_v1" || saved.display.original) throw new AIError("INSIGHTS_CHANGED");
        } else if (saved) return saved.display;
        const result = await ai.execute({
          operation: "enrich", scanId, libraryItemId: scanId ? null : record.libraryItemId,
          requestId: requestId === "automatic" ? automaticRequestId(key) : requestId,
          input: {
            musicbrainzReleaseGroupId: album.musicbrainzId, artist: album.artist,
            title: album.title, firstReleaseDate: album.firstReleaseDate,
          },
        }, undefined, selection);
        const data = generatedInsights.safeParse(result.data).data;
        if (!data || result.model !== version.model || result.provider !== version.provider ||
            result.promptVersion !== version.promptVersion) throw new AIError("INVALID_RESPONSE");
        const stored = await cache.save(album.id, album.musicbrainzId ? version :
          { ...version, promptVersion: "provisional_v1" }, data);
        if (!stored) throw new AIError("INVALID_RESPONSE");
        return stored;
      };

      const task = generateOnce().finally(() => pending.delete(key));
      pending.set(key, task);
      return task;
    },
  };
}
