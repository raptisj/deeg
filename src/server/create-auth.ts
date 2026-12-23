import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool, PoolClient } from "pg";
import * as schema from "../db/schema/auth.ts";
import type { readAuthEnvironment } from "./env";

type Config = ReturnType<typeof readAuthEnvironment>;
export type Mail = (to: string, subject: string, url: string) => Promise<void>;

export function createAuth(
  pool: Pool | PoolClient,
  env: Config,
  send?: Mail,
  onRegister?: (owner: { id: string; email: string }, method: "email" | "google") => void,
) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        }
      : undefined;

  return betterAuth({
    appName: "deeg",
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.BETTER_AUTH_URL],
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(pool), { provider: "pg", schema }),
    databaseHooks: {
      user: {
        create: {
          after: async ({ id, email }, context) => {
            if (context?.path === "/sign-up/email")
              onRegister?.({ id, email }, "email");
            else if (context?.params?.id === "google")
              onRegister?.({ id, email }, "google");
          },
        },
      },
    },
    logger: { disabled: true },
    account: { encryptOAuthTokens: true },
    socialProviders: { google },
    emailAndPassword: {
      enabled: !!send || env.skipEmailVerification,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: !env.skipEmailVerification,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword:
        send &&
        (({ user, url }) => send(user.email, "Reset your deeg password", url)),
    },
    emailVerification: {
      sendOnSignUp: !env.skipEmailVerification,
      sendOnSignIn: !env.skipEmailVerification,
      sendVerificationEmail:
        send &&
        (({ user, url }) => send(user.email, "Verify your deeg email", url)),
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/send-verification-email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 5 },
      },
    },
    advanced: {
      disableCSRFCheck: false,
      disableOriginCheck: false,
      useSecureCookies:
        process.env.NODE_ENV === "production" ||
        env.BETTER_AUTH_URL.startsWith("https:"),
      // No forwarded header is trusted until the deployment proxy is configured.
      ipAddress: { ipAddressHeaders: [] },
      backgroundTasks: {
        handler: (task) => {
          void task.catch(() => console.error("AUTH_DELIVERY_FAILED"));
        },
      },
    },
  });
}
