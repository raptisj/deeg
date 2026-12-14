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
