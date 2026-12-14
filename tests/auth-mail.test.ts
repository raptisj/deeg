import { afterEach, expect, test, vi } from "vitest";
import { resendMail } from "../src/server/auth-mail";

afterEach(() => vi.unstubAllGlobals());

test("Resend receives the intended recipient, sender and plain text link", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ id: "fixture" }));
  vi.stubGlobal("fetch", fetch);
  const send = resendMail("test-only", "from@example.com");
  await send("to@example.com", "Verify", "https://example.com/verify");
  const payload = JSON.parse(fetch.mock.calls[0][1].body);
  expect(payload).toMatchObject({
    from: "from@example.com", to: "to@example.com", subject: "Verify",
    text: expect.stringContaining("https://example.com/verify"),
  });
});

test("delivery failures discard raw provider details", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    Response.json({ message: "private details" }, { status: 403 }),
  ));
  const send = resendMail("test-only", "from@example.com");
  await expect(send("to@example.com", "Reset", "https://example.com/reset"))
    .rejects.toThrow(/^AUTH_DELIVERY_FAILED$/);
});
