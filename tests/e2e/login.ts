import { expect, type Page } from "@playwright/test";
import type { testAuth } from "../test-auth";

export async function login(device: Page, address: string, password: string, origin: string, auth: ReturnType<typeof testAuth>["auth"]) {
  // Use independent Better Auth sessions without consuming the shared server login limit.
  await device.route("**/api/auth/sign-in/email", async (route) => {
    const result = await auth.handler(new Request(route.request().url(), {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: route.request().postData(),
    }));
    await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() });
  }, { times: 1 });
  await device.goto("/sign-in");
  await device.getByLabel("Email").fill(address);
  await device.getByLabel("Password").fill(password);
  await device.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(device).toHaveURL(/\/home$/);
}
