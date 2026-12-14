import { Pool } from "pg";
import { readAuthEnvironment } from "../src/server/env";
import { createAuth } from "../src/server/create-auth";

export function testAuth() {
  const env = readAuthEnvironment(process.env);
  const url = new URL(env.DATABASE_URL);
  if (url.host !== "127.0.0.1:5433" || !/^\/deeg_test_[0-9a-f]{20}$/.test(url.pathname)) {
    throw new Error("Use the isolated database test scripts");
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const inbox = new Map<string, string>();
  const auth = createAuth(pool, env, async (to, _, link) => { inbox.set(to, link); });
  async function register(email: string, password: string) {
    await auth.api.signUpEmail({ body: { name: "Test", email, password, callbackURL: "/sign-in?verified=1" } });
    const link = inbox.get(email);
    if (!link) throw new Error("Missing test verification email");
    return async () => {
      const result = await auth.handler(new Request(link));
      if (result.status !== 302) throw new Error("Verification redirect missing");
    };
  }
  return { auth, pool, register, inbox };
}
