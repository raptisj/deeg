# deeg in Codex Cloud

Use a private [cloud environment](https://learn.chatgpt.com/docs/environments/cloud-environments) for tasks that should run while your Mac is off. The cloud checkout starts from GitHub. Local edits and local databases stay on your Mac.

## Prepare the environment

1. Make these files available on a reviewed GitHub branch. Select that branch for setup. **Pushes to main trigger [DigitalOcean deployment](../deployment.md).**
2. In a new Codex task choose **Work in → Cloud → Select environment → Create environment**. Select only `raptisj/deeg`, choose **Get started**, name it `deeg` and keep access set to **Only me**.
3. Give the setup chat the following instructions. Run commands from the repository root. Do not copy a personal environment file, provider keys, database URLs or deployment credentials into the cloud.

> Prepare Node from .nvmrc and pnpm from package.json on PATH for setup and future tasks. Verify the managed Docker socket and Docker Compose are available. Configure the install script and Start skill from docs/guides/codex-cloud.md. Verify dependencies and report any blocked downloads. Do not commit, push, deploy or connect to production.

**Install script**

```sh
bash scripts/codex-cloud.sh install
```

This checks the pinned tools, installs the frozen lockfile and Playwright Chromium with system dependencies, and pulls the Compose PostgreSQL image. Allow package manager downloads and the specific browser and container registry hosts needed during setup. If Docker, system packages or downloads are blocked, resolve the reported requirement in setup before publishing.

**Start skill**

> Before integration tests, browser tests or local development, run `bash scripts/codex-cloud.sh db` from the repository root. Wait for the database health check. For interactive development only, follow the README local password sign-in instructions, check the database target, then run `pnpm db:migrate` and `pnpm vocabulary:seed` on a fresh database. For sample previews run `pnpm db:seed:dev` in the task before `pnpm dev`. Verify /sign-in responds on port 3000. Never run production commands.

The db command creates ignored development settings on first use and reuses them on restart. It uses a dedicated Compose project on the managed Docker socket and requires loopback port 5433 to be free. Automated suites migrate their own disposable databases and mock providers. Do not run this helper alongside local Compose on your Mac.

## Sample accounts

Run `pnpm db:seed:dev` in a development checkout after migrations and vocabulary setup. For Cloud, seed inside each new task that needs sample data. Keep credentials and demo sessions out of the published setup snapshot.

| Email | Password field in `.env.seed-dev` | Starting state |
| --- | --- | --- |
| `digger@example.invalid` | `DIGGER_PASSWORD` | 48 scans, 23 albums, 8 Want, 5 Have and 20 sample interpretations |
| `empty@example.invalid` | `EMPTY_PASSWORD` | No scans, library entries, settings or interpretations |

Use the normal email sign-in form. The seed uses Better Auth and verifies the accounts in memory without sending mail. The app still needs email sign-in enabled. Passwords are random per checkout. Open the Git-ignored, owner-only file privately or have the browser test read the fields directly. Never print them or paste them into a chat.

Six visits include four fictional Athens shops, an unassigned visit and a repeat in the most recent dig. The latest visit is current for about two hours after creation. Shops and album metadata are shared across the development database. The sample notes and library are private. Release-group IDs link to MusicBrainz. The seed downloads no artwork and makes no live requests.

Set `GEMINI_MODEL` or `OPENAI_MODEL` before seeding and use the same setting when starting the app to see notes and related discoveries. Gemini takes precedence. Without either model the seed stores notes under `dev-sample` for OpenAI. The populated account starts in personal-key mode with no key so opening an album cannot spend hosted credits by default.

Rerunning verifies both credentials and leaves edits, deletions and timestamps intact. If either account already exists without matching credentials, the seed stops. It accepts only the project’s local Compose database and isolated test databases. There is no reset or remote mode.

### Private HTTP preview

For an owner-only HTTP preview on port 3000, have the Start skill read the current task's HTTPS preview URL. Set `CODEX_PREVIEW_HOST` to its hostname alone and `BETTER_AUTH_URL` to its exact HTTPS origin without a trailing slash in the development server process. Run `pnpm dev --hostname 0.0.0.0 --port 3000`. Recompute both values when the preview changes and restart the server. Keep them out of shared environment settings and test commands.

Next.js allows the extra development hostname only when both values match. Local password exemptions do not apply to a hosted origin. Verify the hosted sign-in page and its assets separately from the local health check.

## Publish and verify

Review the setup report and files, save and **Publish**. In a fresh cloud task confirm the selected branch contains the helper, then run the checks below. A saved filesystem does not guarantee a running database. If the lockfile or tool versions change, update setup and republish.

```sh
bash scripts/codex-cloud.sh db
pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration
pnpm build && pnpm test:e2e
```

## Delegate through Dot

In the same ChatGPT workspace, send [your Dot](https://learn.chatgpt.com/docs/dots) this first task, naming the actual branch.

> Start a new Codex Cloud task in the published deeg environment for raptisj/deeg on branch BRANCH. Use cloud only. If the environment or branch is unavailable, stop and tell me. Follow AGENTS.md and run the verification commands in docs/guides/codex-cloud.md. Report the branch, commit, test counts and blockers. Do not edit tracked files, commit, push, open a PR, merge or deploy.

Open the cloud task to review results or respond to requests. Dot cannot grant a required human approval. For later implementation tasks, specify the scope and whether a feature branch push or pull request is authorized. Review changes before merging.
