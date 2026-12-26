import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { seal, unseal } from "../src/lib/encryption";
import { readAIConfig } from "../src/server/ai/config";
import { createProvider } from "../src/server/ai/providers";
import { provider } from "../src/lib/ai-settings";

const secret = randomBytes(32);
const image = { mimeType: "image/png", bytes: new Uint8Array([0, 1, 2]) } as const;
const album = { musicbrainzReleaseGroupId: randomUUID(), artist: "Example", title: "Test", firstReleaseDate: null };
const lists = { moods: ["Dreamy"], instrumentation: ["Guitar"], characteristics: ["Melodic"] };
const insights = {
  summary: "Short description.", genres: [], subgenres: [], moods: [], instrumentation: [],
  characteristics: [], context: null,
};
afterEach(() => { vi.unstubAllGlobals(); });

test("encryption authenticates nonce, ciphertext, tag, owner, provider and version", () => {
  const value = randomUUID();
  const first = seal(secret, "user", "openai", value);
  const next = seal(secret, "user", "openai", value);
  expect(first.nonce).not.toEqual(next.nonce);
  expect(JSON.stringify(first).includes(value)).toBe(false);
  expect(unseal(secret, "user", "openai", first) === value).toBe(true);
  for (const field of ["nonce", "authTag", "ciphertext"] as const) {
    expect(() => unseal(secret, "user", "openai", { ...first, [field]: next[field] })).toThrow();
  }
  expect(() => unseal(secret, "user", "openai", { ...first, keyVersion: 2 })).toThrow();
  expect(() => unseal(secret, "other", "openai", first)).toThrow();
  expect(() => unseal(secret, "user", "gemini", first)).toThrow();
  expect(() => unseal(randomBytes(32), "user", "openai", first)).toThrow();
});

test("incomplete or invalid configuration fails closed", () => {
  const config = readAIConfig({
    HOSTED_AI_ENABLED: "true", HOSTED_SCAN_LIMIT_PER_DAY: "-1",
    AI_CREDENTIALS_ENCRYPTION_KEY: "bad", AI_REQUEST_TIMEOUT_MS: "0", OPENAI_MODEL: "../outside",
  });
  expect(config.hosted).toBeUndefined();
  expect(config.key).toBeUndefined();
  expect(config.timeout).toBeUndefined();
  expect(config.openai.model).toBeUndefined();
});

for (const name of provider.options) {
  const isOpenAI = name === "openai";
  const client = () => createProvider(name, "fixture", "test-only", 2000);
  function output(text: string, refused = false) {
    if (isOpenAI) {
      return Response.json({
        status: "completed", usage: { input_tokens: 7, output_tokens: 2 },
        output: [{ type: "message", content: [{ type: refused ? "refusal" : "output_text", text }] }],
      });
    }
    return Response.json({
      candidates: [{ finishReason: refused ? "SAFETY" : "STOP", content: { parts: [{ text }] } }],
      usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2 },
    });
  }

  test(name + " SDK sends structured inputs and returns provenance and usage", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(isOpenAI ? { id: "fixture" } : { name: "models/fixture" }))
      .mockResolvedValueOnce(output('{"coverIssue":"unrecognized","candidates":[]}'))
      .mockResolvedValueOnce(output(JSON.stringify(insights)));
    vi.stubGlobal("fetch", fetch);
    const adapter = client();
    expect(await adapter.validateCredentials()).toBe(true);
    expect(await adapter.identifyAlbum(image)).toMatchObject({
      data: { coverIssue: "unrecognized", candidates: [] }, provider: name, model: "fixture", promptVersion: "identify_v5",
      usage: { inputTokens: 7, outputTokens: 2 },
    });
    expect((await adapter.enrichAlbum(album, lists)).data).toEqual(insights);
    expect(fetch).toHaveBeenCalledTimes(3);
    const enrichment = JSON.parse(fetch.mock.calls[2][1].body);
    const content = isOpenAI ? enrichment.input[0].content[0].text : enrichment.contents[0].parts[0].text;
    expect(JSON.parse(content)).toEqual({ album, vocabulary: lists });
    const schema = isOpenAI ? enrichment.text.format.schema : enrichment.generationConfig.responseJsonSchema;
    for (const field of ["genres", "subgenres", "moods", "characteristics", "instrumentation"]) {
      expect(schema.properties[field].maxItems).toBe(5);
    }
    const body = JSON.parse(fetch.mock.calls[1][1].body);
    expect(JSON.stringify(body).includes("AAEC")).toBe(true);
    expect(JSON.stringify(body)).toContain("text-only back covers");
    if (isOpenAI) expect(body).toMatchObject({ store: false, text: { format: { strict: true } } });
    else expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  test(name + " returns a structured search hint in the original recognition call", async () => {
    const searchHint = { artist: "Artist", title: "Record" };
    const match = { artist: "Artist with Guest", title: "Record", year: null, confidence: "high", searchHint };
    const fetch = vi.fn().mockResolvedValueOnce(output(JSON.stringify({ coverIssue: null, candidates: [match] })));
    vi.stubGlobal("fetch", fetch);
    expect((await client().identifyAlbum(image)).data.candidates[0].searchHint).toEqual(searchHint);
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    const schema = isOpenAI ? body.text.format.schema : body.generationConfig.responseJsonSchema;
    expect(schema.properties.candidates.items.required).toContain("searchHint");
  });

  test(name + " validates cover issues against the candidate list", async () => {
    const match = { artist: "Example", title: "Test", year: null, confidence: "low", searchHint: null };
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const coverIssue of ["not_a_cover", "unclear", "unrecognized", null]) {
      const data = { coverIssue, candidates: coverIssue ? [] : [match] };
      fetch.mockResolvedValueOnce(output(JSON.stringify(data)));
      expect((await client().identifyAlbum(image)).data).toEqual(data);
      fetch.mockResolvedValueOnce(output(JSON.stringify({ coverIssue, candidates: coverIssue ? [match] : [] })));
      await expect(client().identifyAlbum(image)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    }
  });

  test(name + " rejects malformed, oversized, invented fields and refusals", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(output("not json"))
      .mockResolvedValueOnce(output(" ".repeat(17000) + '{"coverIssue":"unrecognized","candidates":[]}'))
      .mockResolvedValueOnce(output('{"coverIssue":"unrecognized","candidates":[],"verified":true}'))
      .mockResolvedValueOnce(output("sensitive content", true)));
    const adapter = client();
    for (let i = 0; i < 3; i++) {
      await expect(adapter.identifyAlbum(image)).rejects.toMatchObject({
        code: "INVALID_RESPONSE", usage: { inputTokens: 7 },
      });
    }
    await expect(adapter.enrichAlbum(album, lists)).rejects.toMatchObject({ code: "REFUSED" });
  });

  test(name + " rejects empty interpretation and unsupported metadata", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(output(JSON.stringify({ ...insights, summary: "   " })));
    vi.stubGlobal("fetch", fetch);
    await expect(client().enrichAlbum({ ...album, firstReleaseDate: "2025-13" }, lists)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(client().enrichAlbum(album, lists)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test(name + " rejects external fields before sending and limits retries", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ error: { message: "private" } }, { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    const adapter = client();
    const untrusted = { ...album, spotify: "ignored" };
    await expect(adapter.enrichAlbum(untrusted, lists)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(fetch).not.toHaveBeenCalled();
    await expect(adapter.enrichAlbum(album, lists)).rejects.toMatchObject({ code: "RATE_LIMIT" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test(name + " times out a stalled transport without retrying", async () => {
    const fetch = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    vi.stubGlobal("fetch", fetch);
    const adapter = createProvider(name, "fixture", "test-only", 50);
    await expect(adapter.validateCredentials()).rejects.toMatchObject({ code: "TIMEOUT", status: 504 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test(name + " rejects bad credentials without echoing provider details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: { message: "private" } }, { status: 403 })));
    expect(await client().validateCredentials()).toBe(false);
  });
}

test("Gemini recognition diagnostics explain failures without retaining private data", async () => {
  const requestId = randomUUID();
  const adapter = createProvider("gemini", "fixture", "private-key", 2000);
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const response = (text: string, finishReason = "STOP") => Response.json({
    candidates: [{ finishReason, content: { parts: [{ thought: true, text: "private reasoning" }, { text }] } }],
    usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 5, thoughtsTokenCount: 9 },
  });
  const candidate = { artist: "private artist", title: "private title", confidence: "medium", year: null, searchHint: null };
  const answer = JSON.stringify({ coverIssue: null, candidates: [candidate] });
  try {
    fetch.mockResolvedValueOnce(response(answer));
    await adapter.identifyAlbum(image, requestId);
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({
      event: "ai_recognition_diagnostic", requestId, provider: "gemini", model: "fixture",
      promptVersion: "identify_v5", finishReason: "STOP", inputTokens: 7, outputTokens: 14,
      candidateTokens: 5, thoughtTokens: 9, responseChars: answer.length, confidence: "medium", candidateCount: 1,
    });
    for (const [result, expected] of [
      [response(answer, "MAX_TOKENS"), { failureReason: "incomplete", finishReason: "MAX_TOKENS" }],
      [response(answer, "private reason"), { failureReason: "incomplete", finishReason: "other" }],
      [response(""), { failureReason: "empty" }],
      [response("private"), { failureReason: "json" }],
      [response("private".repeat(3000)), { failureReason: "oversized" }],
      [response(answer.replace("medium", "private")), { failureReason: "schema", path: ["candidates", 0, "confidence"] }],
      [Response.json({ candidates: "private" }), { failureReason: "envelope", path: ["candidates"] }],
    ] as const) {
      fetch.mockResolvedValueOnce(result);
      await expect(adapter.identifyAlbum(image, requestId)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
      expect(JSON.parse(log.mock.calls.at(-1)![0])).toMatchObject({ ...expected, requestId, errorCode: "INVALID_RESPONSE" });
    }
    expect(log).toHaveBeenCalledTimes(8);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|AAEC/);
  } finally {
    log.mockRestore();
  }
});
