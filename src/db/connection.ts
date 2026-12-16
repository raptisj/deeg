import type { PoolConfig } from "pg";
import { z } from "zod";

export function databaseConnection(connectionString: string, certificate?: string): PoolConfig {
  if (!certificate) return { connectionString };
  const url = new URL(connectionString);
  const ca = z.string().trim().startsWith("-----BEGIN CERTIFICATE-----")
    .endsWith("-----END CERTIFICATE-----").safeParse(certificate);
  if (!ca.success || [...url.searchParams.keys()].some(key => key !== "sslmode")) {
    throw new Error("Invalid managed database configuration");
  }
  // pg lets URL sslmode replace the explicit TLS options, including the cluster CA.
  url.search = "";
  return { connectionString: url.href, ssl: { ca: ca.data, rejectUnauthorized: true } };
}
