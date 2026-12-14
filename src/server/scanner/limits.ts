import "server-only";
import { z } from "zod";

const positive = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive().max(2147483647));
const schema = z.object({
  bytes: positive, pixels: positive, edge: positive, timeout: positive,
});
export type ScanLimits = z.infer<typeof schema>;

export function scanLimits(env: Record<string, string | undefined>) {
  const local = env.NODE_ENV === "development";
  return schema.safeParse({
    bytes: env.SCAN_MAX_BYTES || (local ? "5242880" : undefined),
    pixels: env.SCAN_MAX_PIXELS || (local ? "16000000" : undefined),
    edge: env.SCAN_MAX_EDGE || (local ? "1600" : undefined),
    timeout: env.SCAN_TIMEOUT_MS || (local ? "30000" : undefined),
  }).data;
}
