import { expect, type Page } from "@playwright/test";
import type { testAuth } from "../test-auth";

export async function login(device: Page, address: string, password: string, origin: string, auth: ReturnType<typeof testAuth>["auth"]) {
  // The HTTP handler shares a sign-in limit across all auth instances in a worker.
  // Use Better Auth's server API for setup while still submitting the browser form.
  await device.route("**/api/auth/sign-in/email", async (route) => {
    const result = await auth.api.signInEmail({
      body: route.request().postDataJSON(),
      headers: new Headers({ origin }),
      asResponse: true,
    });
    await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() });
  }, { times: 1 });
  await device.goto("/sign-in");
  await device.getByLabel("Email").fill(address);
  await device.getByLabel("Password").fill(password);
  await device.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(device).toHaveURL(/\/home$/);
}
