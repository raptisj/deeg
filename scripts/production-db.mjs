import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { z } from "zod";

export const productionHost = z.string().regex(/^deeg-db-do-user-\d+-\d+\.[a-z0-9-]+\.db\.ondigitalocean\.com$/);
const user = "deeg_migrator";
const database = "deeg";

export function printPublicIPv4(operation = "migration status") {
  try {
    const output = execFileSync("/usr/bin/curl", [
      "-q", "-4", "-fsS", "--max-time", "8", "https://api.ipify.org",
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const ip = z.ipv4().parse(output.trim());
    console.log("Public IPv4 for deeg-db → Network Access:", ip);
  } catch {
    console.warn(`Public IPv4 lookup failed. Continuing with ${operation}.`);
  }
}

export function productionTarget() {
  if (process.platform !== "darwin") throw new Error("macOS required");
  const directory = join(homedir(), ".config", "deeg");
  const host = productionHost.parse(readFileSync(join(directory, "production-host"), "utf8").trim());
  const caPath = join(directory, "production-ca.crt");
  const ca = readFileSync(caPath, "utf8");
  if (!new X509Certificate(ca).ca) throw new Error("Invalid CA");
  return { host, port: 25060, database, ca, caPath };
}

export function keychainPassword(service, account) {
  const password = execFileSync("/usr/bin/security", [
    "find-generic-password", "-s", service, "-a", account, "-w",
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).replace(/\n$/, "");
  if (!password || /[\r\n\0]|^postgres(ql)?:/i.test(password)) throw new Error("Invalid password");
  return password;
}

export function productionConnection() {
  const { host, port, ca } = productionTarget();
  return {
    host, port, database, user, password: keychainPassword("deeg.production.migrations", user),
    ssl: { ca, rejectUnauthorized: true }, connectionTimeoutMillis: 15000,
  };
}

export function verifyProductionSession(row) {
  z.object({ db: z.literal(database), role: z.literal(user) }).parse(row);
}

export async function confirmProduction(phrase = "migrate deeg") {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const cancel = new AbortController();
  terminal.once("SIGINT", () => cancel.abort());
  terminal.once("close", () => cancel.abort());
  try {
    return await terminal.question(`Type "${phrase}" to apply to PRODUCTION: `, {
      signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(60000)]),
    }) === phrase;
  } finally {
    terminal.close();
  }
}
