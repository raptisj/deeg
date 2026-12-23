import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { track, analyticsEnabled } from "../src/server/analytics";
import { createLibraryItem, changeLibraryStatus, removeDiscovery } from "../src/server/services/discovery";
import { POST } from "../src/app/api/analytics/route";

const { send, session } = vi.hoisted(() => ({ send: vi.fn(), session: vi.fn() }));
const library = vi.hoisted(() => ({ save: vi.fn(), updateStatus: vi.fn(), removeLibraryItem: vi.fn() }));
vi.mock("../src/db", () => ({ getDb: () => ({}) }));
vi.mock("../src/server/repositories/discovery", () => ({ discoveryRepository: () => library }));
vi.mock("../src/lib/auth", () => ({ getAppSession: session }));
vi.mock("@logsnag/node", () => ({ LogSnag: class { track = send; } }));

const origin = "https://example.test";
beforeEach(() => {
  vi.stubEnv("ANALYTICS_EXCLUDED_EMAILS", undefined);
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("LOGSNAG_PROJECT", "deeg");
  vi.stubEnv("LOGSNAG_TOKEN", "test-token");
  vi.stubEnv("BETTER_AUTH_URL", origin);
  session.mockResolvedValue({ user: { id: "owner", email: "private@example.test" } });
  send.mockResolvedValue(true);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("development, tests and incomplete credentials disable analytics", () => {
  for (const mode of ["test", "development", "production"] as const) {
    vi.stubEnv("NODE_ENV", mode);
    if (mode === "production") vi.stubEnv("LOGSNAG_TOKEN", " ");
    expect(analyticsEnabled()).toBe(false);
    track({ id: "owner" }, "Album removed");
  }
  expect(send).not.toHaveBeenCalled();
});

test("delivery failures do not interrupt actions", async () => {
  send.mockRejectedValueOnce(new Error("offline"));
  track({ id: "owner" }, "Scan started", { provider: "gemini", billing: "hosted", shop: true });
  track({ id: "owner" }, "User registered", { method: "google" });
  expect(send.mock.calls.map(([event]) => event.channel)).toEqual(["scans", "users"]);
});

const click = { event: "Related album opened" };
function post(data: object, from = origin) {
  return POST(new Request(origin + "/api/analytics", {
    method: "POST", headers: { origin: from, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }));
}

test("only authenticated, same-origin related clicks can be submitted", async () => {
  session.mockResolvedValueOnce(null);
  expect((await post(click)).status).toBe(401);
  expect((await post(click, "https://other.test")).status).toBe(403);
  expect((await post({ ...click, user_id: "other" })).status).toBe(400);
  expect((await post({ event: "Album saved" })).status).toBe(400);
  expect((await post({ ...click, title: "private" })).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
  expect((await post(click)).status).toBe(204);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    channel: "actions", event: click.event, user_id: "owner", notify: false, tags: undefined,
  });
});

test("Library events only describe real changes and omit album identifiers", async () => {
  const id = crypto.randomUUID();
  const albumId = crypto.randomUUID();
  const row = { id, albumId, status: "want", savedAt: new Date(), updatedAt: new Date() };
  const request = (method: string, data?: object) => new Request(origin + "/api/library", {
    method, headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  for (const created of [true, false]) {
    library.save.mockResolvedValueOnce({ row, created });
    await createLibraryItem(request("POST", { albumId, status: "want" }));
  }
  for (const previous of ["want", "have"]) {
    library.updateStatus.mockResolvedValueOnce({ ...row, previous, status: "have" });
    await changeLibraryStatus(request("PATCH", { status: "have" }), id);
  }
  await removeDiscovery(request("DELETE"), "library", id);
  const common = { channel: "actions", user_id: "owner", notify: false };
  expect(send.mock.calls).toEqual([
    [{ ...common, event: "Album saved", tags: { status: "want" } }],
    [{ ...common, event: "Library status changed", tags: { status: "have" } }],
    [{ ...common, event: "Album removed", tags: undefined }],
  ]);
});

test.each([undefined, "", " ,  , "])("no exclusions for %j", (list) => {
  vi.stubEnv("ANALYTICS_EXCLUDED_EMAILS", list);
  track({ id: "owner" }, "Album removed");
  expect(send).toHaveBeenCalledOnce();
});

test("all event types use exact normalized account matches and keep emails private", () => {
  vi.stubEnv("ANALYTICS_EXCLUDED_EMAILS", " ,other@example.test, PRIVATE@example.test ,private@example.test,");
  function emit(email?: string) {
    const owner = { id: "owner", email };
    track(owner, "User registered", { method: "email" });
    track(owner, "AI provider changed", { provider: "openai" });
    track(owner, "Personal API key updated", { provider: "gemini", action: "added" });
    track(owner, "Scan started", { provider: "unknown", billing: "unknown", shop: false });
    track(owner, "Scan completed", { provider: "unknown", method: "manual", shop: false });
    track(owner, "Scan needs confirmation", { reason: "ambiguous" });
    track(owner, "Scan failed", { stage: "recognition", provider: "unknown", error: "TIMEOUT" });
    track(owner, "Scan retried", { type: "image" });
    track(owner, "Album saved", { status: "want" });
    track(owner, "Library status changed", { status: "have" });
    track(owner, "Album removed");
    track(owner, "Related album opened");
  }
  emit(" Private@Example.Test ");
  emit("other@example.test");
  emit();
  emit("  ");
  emit("invalid");
  track({ id: "", email: "allowed@example.test" }, "Album removed");
  expect(send).not.toHaveBeenCalled();
  emit("private+alias@example.test");
  emit("also-private@example.test");
  expect(send).toHaveBeenCalledTimes(24);
  expect(JSON.stringify(send.mock.calls)).not.toContain("@");
});

test("related clicks use only the session identity and keep exclusions invisible", async () => {
  vi.stubEnv("ANALYTICS_EXCLUDED_EMAILS", "private@example.test");
  expect((await post({ ...click, email: "allowed@example.test" })).status).toBe(400);
  expect((await post(click)).status).toBe(204);
  session.mockResolvedValueOnce({ user: { id: "owner" } });
  expect((await post(click)).status).toBe(204);
  expect(send).not.toHaveBeenCalled();
  session.mockResolvedValueOnce({ user: { id: "other", email: "allowed@example.test" } });
  send.mockRejectedValueOnce(new Error("offline"));
  expect((await post(click)).status).toBe(204);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    channel: "actions", event: click.event, user_id: "other", notify: false, tags: undefined,
  });
});
