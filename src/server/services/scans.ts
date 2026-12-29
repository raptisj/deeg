import "server-only";
import { track, type AnalyticsOwner } from "../analytics";
import { randomUUID } from "node:crypto";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ImageInput } from "../ai/contracts";
import { AIError } from "../ai/errors";
import { identification } from "../ai/contracts";
import { candidate, type Candidate } from "../metadata/contracts";
import { broaderQueries, rankCoverMatches, titleMatches } from "../../lib/cover-search";
import { provisionalInput, confirmInput, type ScanChoice } from "../../lib/scans";
import { failure, ScanError } from "../scanner/errors";
import { canRetrySavedImage, scanRepository, type Attempt } from "../repositories/scans";
import type { aiService } from "./ai";
import type { getMetadata } from "./metadata";

type AI = Pick<ReturnType<typeof aiService>, "execute">;
type Metadata = ReturnType<typeof getMetadata>;
const same = (left: string, right: string) =>
  left.normalize("NFC").trim().toLowerCase() ===
  right.normalize("NFC").trim().toLowerCase();

async function bounded<T>(deadline: number, run: () => Promise<T>) {
  const ms = deadline - Date.now();
  if (ms <= 0) throw new ScanError("TIMEOUT");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ScanError("TIMEOUT")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function scanService(
  db: NodePgDatabase,
  owner: AnalyticsOwner,
  ai: AI,
  metadata: Metadata,
  onCompleted?: (group: string) => void,
  requestId: string = randomUUID(),
  requireDefault = false,
) {
  const repo = scanRepository(db, owner);
  type Stage =
    | "recognition"
    | "musicbrainz_search"
    | "verification"
    | "recovery";
  function diagnostic(row: Attempt, stage: Stage, errorCode?: string) {
    // Only log categories and counts. Scan state includes private album details.
    console.info(
      JSON.stringify({
        event: "scan_stage",
        requestId,
        stage,
        provider: row.recognitionProvider ?? row.choice?.provider ?? null,
        outcome: errorCode ? "failed" : (row.coverIssue ?? "succeeded"),
        candidateCount: row.hints.length,
        matchCount:
          stage === "musicbrainz_search" ? row.matches.length : undefined,
        errorCode,
      }),
    );
  }

  async function failed(row: Attempt, cause: unknown, stage: Stage) {
    const problem = failure(cause);
    diagnostic(row, stage, problem.error.code);
    const result = await repo.move(row, "failed", {
      hints: row.hints,
      matches: row.matches,
      selected: row.selected,
      failure: problem,
    });
    track(owner, "Scan failed", {
      stage,
      error: problem.error.code,
      provider: row.recognitionProvider ?? row.choice?.provider ?? "unknown",
    });
    return result;
  }

  async function recover(row: Attempt) {
    if (row.deadline && row.deadline <= Date.now())
      return failed(row, new ScanError("TIMEOUT"), "recovery");
    return row;
  }

  async function verify(row: Attempt, deadline: number) {
    const selected = row.selected!;
    let albumId: string;
    let facts: Candidate;
    try {
      const album = await bounded(deadline, () =>
        metadata.verify(selected, { requestId, deadline }),
      );
      albumId = album.id;
      facts = candidate.parse({
        musicbrainzId: album.musicbrainzId,
        artist: album.artist,
        title: album.title,
        firstReleaseDate: album.firstReleaseDate,
      });
    } catch (error) {
      return failed(row, error, "verification");
    }
    const completed = await repo.move(
      row,
      "completed",
      { selected: facts },
      albumId,
    );
    track(owner, "Scan completed", {
      method: row.method ?? "unknown",
      provider: row.recognitionProvider ?? row.choice?.provider ?? "unknown",
      shop: completed.hasShop,
    });
    diagnostic(row, "verification");
    onCompleted?.(facts.musicbrainzId);
    return completed;
  }

  async function search(row: Attempt, deadline: number) {
    const found = new Map<string, Candidate>();
    const hint = row.hints[0];
    let broadened = false;
    let alternatives: Candidate[] | undefined;
    try {
      for (const { artist, title } of row.hints) {
        const results = await bounded(deadline, () =>
          metadata.search(owner, { artist, title }, { requestId, deadline }),
        );
        for (const item of results) found.set(item.musicbrainzId, item);
      }
      // Keep the exact path for every hint. Limit extra traffic to the top suggestion.
      if (hint && !found.size) {
        for (const input of broaderQueries(hint)) {
          if ("artist" in input && row.hints.some(other =>
            same(other.artist, input.artist) && same(other.title, input.title))) continue;
          broadened = true;
          const candidates = await bounded(deadline, () =>
            metadata.search(owner, input, { requestId, deadline }),
          );
          const results = "q" in input ? titleMatches(input.q, candidates) : candidates;
          if (results.length < candidates.length) {
            alternatives = rankCoverMatches(hint, candidates.filter(item => !results.includes(item)));
          }
          console.info(JSON.stringify({
            event: "cover_search", requestId, mode: "q" in input ? "title" : "lead",
            matchCount: results.length, alternativeCount: alternatives?.length ?? 0,
          }));
          if (results.length) {
            for (const item of rankCoverMatches(hint, results)) found.set(item.musicbrainzId, item);
            break;
          }
        }
      }
    } catch (error) {
      return failed(
        { ...row, matches: found.size ? [...found.values()] : row.matches },
        error,
        "musicbrainz_search",
      );
    }
    const matches = [...found.values()];
    diagnostic({ ...row, matches }, "musicbrainz_search");
    const only = matches[0];
    if (
      !broadened &&
      row.hints.length === 1 &&
      matches.length === 1 &&
      hint.confidence === "high" &&
      same(hint.artist, only.artist) &&
      same(hint.title, only.title) &&
      (hint.year === null ||
        String(hint.year) === only.firstReleaseDate?.slice(0, 4))
    ) {
      const next = await repo.move(row, "verifying", {
        hints: row.hints,
        selected: only,
        method: "automatic",
        matches,
        deadline,
      });
      return verify(next, deadline);
    }
    const pending = await repo.move(row, "needs_confirmation", { matches, alternatives, hints: row.hints });
    track(owner, "Scan needs confirmation", {
      reason: matches.length ? "ambiguous" : "no_match",
    });
    return pending;
  }

  async function identify(row: Attempt, image: ImageInput, deadline: number) {
    let issue: Attempt["coverIssue"];
    let hints: Attempt["hints"];
    let recognitionProvider: Attempt["recognitionProvider"];
    try {
      const result = await bounded(deadline, () =>
        ai.execute(
          {
            operation: "identify",
            choice: row.choice,
            input: image,
            requestId: randomUUID(),
            traceId: requestId,
            scanId: row.id,
          },
          deadline,
          requireDefault && row.choice
            ? {
                preferredProvider: row.choice.provider,
                billingMode: row.choice.expectedBillingMode,
              }
            : undefined,
        ),
      );
      const output = identification.safeParse(result.data);
      if (!output.success) throw new AIError("INVALID_RESPONSE");
      issue = output.data.coverIssue ?? undefined;
      hints = output.data.candidates;
      recognitionProvider = result.provider;
    } catch (error) {
      return failed(row, error, "recognition");
    } finally {
      image.bytes.fill(0);
    }
    diagnostic(
      { ...row, hints, recognitionProvider, coverIssue: issue },
      "recognition",
    );
    if (issue) {
      const pending = await repo.move(row, "needs_confirmation", {
        recognitionProvider,
        coverIssue: issue,
      });
      const reason = {
        not_a_cover: "unrelated",
        unclear: "unclear_cover",
        unrecognized: "no_match",
      } as const;
      track(owner, "Scan needs confirmation", { reason: reason[issue] });
      return pending;
    }
    deadline = Math.min(deadline, Date.now() + 2000);
    return search(
      await repo.move(row, "verifying", {
        hints,
        deadline,
        recognitionProvider,
      }),
      deadline,
    );
  }

  return {
    async start(
      key: string,
      image: ImageInput,
      deadline: number,
      choice?: ScanChoice,
      shopId?: string,
      capturedAt?: Date,
    ) {
      const { created, row } = await repo.create(
        key,
        deadline,
        choice,
        shopId,
        capturedAt,
      );
      if (!created) return { created, row: await recover(row) };
      track(owner, "Scan started", {
        provider: choice?.provider ?? "unknown",
        billing: choice?.expectedBillingMode ?? "unknown",
        shop: row.hasShop,
      });
      const result = await identify(row, image, deadline);
      if (requireDefault) {
        // Count initial saved-cover outcomes once, excluding replays and retries.
        console.info(JSON.stringify({
          event: "saved_cover_result",
          outcome: canRetrySavedImage(result) ? "unidentified" : result.status,
        }));
      }
      return { created, row: result };
    },
    async readByKey(key: string) {
      return recover(await repo.readByKey(key));
    },
    async read(id: string) {
      return recover(await repo.read(id));
    },
    async confirm(id: string, input: unknown, deadline: number) {
      const row = await recover(await repo.read(id));
      const provisional = provisionalInput.safeParse(input).data;
      if (provisional) {
        const { details, revision } = provisional;
        if (row.status === "completed" && row.confirmedRevision === revision && row.provisional &&
            row.provisional.artist === details.artist && row.provisional.title === details.title &&
            row.provisional.year === details.year) return row;
        if (row.coverIssue === "not_a_cover") throw new ScanError("NOT_A_COVER");
        if (row.revision !== revision || (row.status !== "needs_confirmation" &&
            !(row.status === "failed" && (row.hints.length || row.selected)))) throw new ScanError("CONFLICT");
        return repo.saveProvisional(row, details);
      }
      const choice = confirmInput.safeParse(input).data;
      if (!choice) throw new ScanError("INVALID_INPUT");
      if (
        row.status === "completed" &&
        row.selected?.musicbrainzId === choice.musicbrainzId
      )
        return row;
      if (row.status !== "needs_confirmation" && row.status !== "failed")
        throw new ScanError("CONFLICT");
      if (row.coverIssue === "not_a_cover") throw new ScanError("NOT_A_COVER");
      const query = choice.query;
      const matches = query
        ? await bounded(deadline, () => metadata.search(owner, { q: query }, { requestId, deadline }))
        : [...row.matches, ...(row.alternatives ?? [])];
      const selected = matches.find(
        (item) => item.musicbrainzId === choice.musicbrainzId,
      );
      if (!selected) throw new ScanError("INVALID_CHOICE");
      deadline = Math.min(deadline, Date.now() + 2000);
      const next = await repo.move(row, "verifying", {
        selected,
        hints: row.hints,
        matches,
        deadline,
        method: query ? "manual" : "suggestion",
      });
      return verify(next, deadline);
    },
    async retry(
      id: string,
      revision: string,
      deadline: number,
      image?: ImageInput,
    ) {
      const row = await recover(await repo.read(id));
      if (row.revision !== revision) return row;
      const rescan = requireDefault && canRetrySavedImage(row);
      if (row.status !== "failed" && !rescan) throw new ScanError("CONFLICT");
      if (!rescan && (row.selected || row.hints.length)) {
        if (image) throw new ScanError("INVALID_INPUT");
        const next = await repo.move(row, "verifying", {
          selected: row.selected,
          matches: row.matches,
          hints: row.hints,
          deadline,
        });
        track(owner, "Scan retried", { type: "metadata" });
        return row.selected ? verify(next, deadline) : search(next, deadline);
      }
      if (!image) throw new ScanError("INVALID_IMAGE");
      const next = await repo.move(row, "identifying", { deadline });
      track(owner, "Scan retried", { type: "image" });
      return identify(next, image, deadline);
    },
  };
}
