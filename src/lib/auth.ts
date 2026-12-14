import "server-only";
import { getPool } from "@/db";
import { resendMail } from "@/server/auth-mail";
import { createAuth } from "@/server/create-auth";
import { readAuthEnvironment } from "@/server/env";

function initialize() {
  const env = readAuthEnvironment(process.env);
  const send = env.RESEND_API_KEY && env.RESEND_FROM
    ? resendMail(env.RESEND_API_KEY, env.RESEND_FROM)
    : undefined;
  return createAuth(getPool(), env, send);
}

let instance: ReturnType<typeof initialize> | undefined;
export function getAuth() {
  return instance ??= initialize();
}
