import "server-only";
import { track } from "../server/analytics";
import { getPool } from "../db";
import { resendMail } from "../server/auth-mail";
import { createAuth } from "../server/create-auth";
import { readAuthEnvironment } from "../server/env";

function initialize() {
  const env = readAuthEnvironment(process.env);
  const send =
    env.RESEND_API_KEY && env.RESEND_FROM
      ? resendMail(env.RESEND_API_KEY, env.RESEND_FROM)
      : undefined;
  return createAuth(getPool(), env, send, (owner, method) =>
    track(owner, "User registered", { method }),
  );
}

let instance: ReturnType<typeof initialize> | undefined;
export function getAuth() {
  return (instance ??= initialize());
}

export async function getAppSession(headers: Headers) {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers });
  if (
    !session ||
    (!session.user.emailVerified &&
      auth.options.emailAndPassword.requireEmailVerification)
  ) {
    return null;
  }
  return session;
}
