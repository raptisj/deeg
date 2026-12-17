import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keychainPassword, printPublicIPv4, productionTarget } from "./production-db.mjs";

const user = "deeg_readonly";
let stage = "checking for an interactive terminal with no extra arguments";

function run() {
  if (process.argv.length !== 2 || !process.stdin.isTTY || !process.stdout.isTTY) throw new Error();
  stage = "checking the macOS production host and CA";
  const { host, port, database, caPath } = productionTarget();
  console.log(`PRODUCTION: ${host}:${port}/${database} as ${user} (read-only)`);
  printPublicIPv4("psql");
  stage = "reading the deeg_readonly password from Keychain";
  const password = keychainPassword("deeg.production.readonly", user);
  // libpq reads a private passfile so the password stays out of argv and the environment.
  stage = "creating the temporary password file";
  const directory = mkdtempSync(join(tmpdir(), "deeg-psql-"));
  try {
    const passfile = join(directory, "pgpass");
    const escaped = password.replace(/[:\\]/g, "\\$&");
    writeFileSync(passfile, `${host}:${port}:${database}:${user}:${escaped}\n`, { mode: 0o600, flag: "wx" });
    stage = "starting psql (check that psql is on PATH)";
    const result = spawnSync("psql", [
      "-X", "-w", "-h", host, "-p", String(port), "-d", database, "-U", user,
      "-v", "HISTFILE=/dev/null", "-v", "PROMPT1=PROD %n@%/%R%# ",
    ], {
      stdio: "inherit",
      env: {
        PATH: process.env.PATH, HOME: process.env.HOME, TERM: process.env.TERM, LANG: process.env.LANG,
        PGPASSFILE: passfile, PGSSLMODE: "verify-full", PGSSLROOTCERT: caPath,
        PGCONNECT_TIMEOUT: "15", PGOPTIONS: "-c default_transaction_read_only=on -c statement_timeout=30000",
      },
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    try {
      rmSync(directory, { recursive: true, force: true });
    } catch {
      stage = "removing the temporary password file in " + directory;
      throw new Error();
    }
  }
}

try {
  run();
} catch {
  console.error(`Failed while ${stage}. See docs/guides/production-queries.md.`);
  process.exitCode = 1;
}
