import "server-only";
import { Pool } from "pg";
import { resendMail } from "@/server/auth-mail";
import { createAuth } from "@/server/create-auth";
import { readAuthEnvironment } from "@/server/env";

function initialize() {
  const env = readAuthEnvironment(process.env);
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  pool.on("error", () => console.error("DB_CONNECTION_FAILED"));
  const send = env.RESEND_API_KEY && env.RESEND_FROM
    ? resendMail(env.RESEND_API_KEY, env.RESEND_FROM)
    : undefined;
  return createAuth(pool, env, send);
}

let instance: ReturnType<typeof initialize> | undefined;
export function getAuth() {
  return instance ??= initialize();
}
