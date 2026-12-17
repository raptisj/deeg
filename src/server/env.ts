import { z } from "zod";

const optional = (schema: z.ZodType) =>
  z.preprocess((value) => value === "" ? undefined : value, schema.optional());

const environment = z.object({
  NODE_ENV: optional(z.enum(["development", "production", "test"])),
  NEXT_PUBLIC_APP_URL: optional(z.string().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash
    );
  })),
  DATABASE_URL: optional(z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ })),
});

export function validateEnvironment(input: Record<string, string | undefined>) {
  const result = environment.safeParse(input);
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path[0]);
    throw new Error(`Invalid environment variables: ${names.join(", ")}`);
  }
}

const credential = z.preprocess((v) => v === "" ? undefined : v, z.string().trim().min(1).optional());
const authEnvironment = z.object({
  REQUIRE_EMAIL_VERIFICATION: z.enum(["true", "false", ""]).optional(),
  LOCAL_SKIP_EMAIL_VERIFICATION: z.enum(["true", "false", ""]).optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }).refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.origin === value && (url.protocol === "https:" ||
      ["localhost", "127.0.0.1"].includes(url.hostname));
  }),
  BETTER_AUTH_SECRET: z.string().trim().min(32),
  GOOGLE_CLIENT_ID: credential,
  GOOGLE_CLIENT_SECRET: credential,
  RESEND_API_KEY: credential,
  RESEND_FROM: z.preprocess((v) => v === "" ? undefined : v, z.email().optional()),
}).refine((env) => !!env.GOOGLE_CLIENT_ID === !!env.GOOGLE_CLIENT_SECRET, { path: ["GOOGLE_CLIENT_ID"] })
  .refine((env) => !!env.RESEND_API_KEY === !!env.RESEND_FROM, { path: ["RESEND_FROM"] });

export function readAuthEnvironment(input: Record<string, string | undefined>) {
  const result = authEnvironment.safeParse(input);
  if (!result.success) {
    throw new Error("Invalid authentication configuration: " +
      result.error.issues.map((issue) => issue.path[0]).join(", "));
  }
  const env = result.data;
  const localHosts = ["localhost", "127.0.0.1", "[::1]"];
  const database = new URL(env.DATABASE_URL);
  const localEmailTesting = input.NODE_ENV === "development" &&
    env.LOCAL_SKIP_EMAIL_VERIFICATION === "true" &&
    localHosts.includes(new URL(env.BETTER_AUTH_URL).hostname) &&
    localHosts.includes(database.hostname) && !database.searchParams.has("host");
  const skipEmailVerification = env.REQUIRE_EMAIL_VERIFICATION === "false" ||
    (!env.REQUIRE_EMAIL_VERIFICATION && localEmailTesting);
  return { ...env, skipEmailVerification };
}
