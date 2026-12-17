import { defineConfig } from "@playwright/test";

const localAuth = process.env.TEST_LOCAL_AUTH === "1";
const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: localAuth || process.env.TEST_PASSWORD_ONLY === "1" ? "./tests/local-auth" : "./tests/e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `pnpm ${localAuth ? "dev" : "start"} --hostname 127.0.0.1 --port 3100`,
    url: baseURL + "/sign-in",
  },
});
