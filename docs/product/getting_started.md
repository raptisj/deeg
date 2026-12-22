# Getting started, help and installation

**Purpose.** Let visitors see what a scan can tell them, read how deeg handles their data and decide whether to sign in or install the web app.

## Before signing in

The landing page at `/` pairs an example sleeve with an album preview. The examples rotate together. The preview uses demonstration content and does not submit a photo or create a discovery. Choose **Try deeg** to sign in. With an active session, **Open deeg** goes straight to Home.

The footer links to the source on GitHub and four public pages. These are also available from **Profile → Help & information**. Each information page links back to the landing page and offers **Profile** or **Sign in** according to session state.

| Page | What a visitor can find |
| --- | --- |
| About · `/about` | What deeg does and who built it |
| Contact · `/contact` | Scan troubleshooting and instructions for reporting bugs or shop corrections on GitHub |
| Privacy · `/privacy` | How photos and account data are handled and what a listener can remove |
| Terms · `/terms` | Conditions for using the service |

Privacy and Terms are labeled as drafts. Contact currently lists no private support address. Public reports should omit account details, photos, credentials and private rights requests.

## Install and reopen

Choose **Install deeg** (the download icon) on the landing page or beside Profile in the dashboard header. Installation is optional and available before account creation.

- If the browser offers its own installation prompt, follow it. Otherwise deeg shows manual steps.
- On iPhone or iPad, open deeg in Safari, choose **Share → Add to Home Screen**, enable **Open as Web App** if offered and tap **Add**. On other devices, look for **Install app** or **Add to Home Screen** in the browser menu.
- The installed app opens at `/home` in a standalone window. [Account access](account.md) still applies. The install control disappears in standalone mode.

## What works without reception?

With Home already loaded, take photos and [save covers](saved_covers.md) locally. After the service worker caches the fallback page, opening or reloading Home without a connection shows **You’re offline**. Some routes, including individual shop and dig pages, fall outside this fallback and may show the browser’s network error instead. Reconnect and choose **Try again** to open Home. Review saved covers explicitly. The offline page cannot inspect the account’s queue or submit scans.

Installation does not cache private dashboard pages, API responses or photos for offline browsing. The service worker caches only the public offline page. Browser storage for unfinished and saved covers is separate.

See the [public pages](../../src/lib/info-pages.ts), [manifest](../../src/app/manifest.ts), [service worker](../../public/sw.js), [navigation tests](../../tests/e2e/shell.spec.ts) and [installation tests](../../tests/e2e/pwa.spec.ts).
