# AI providers, personal keys and daily scans

**Purpose.** Let listeners choose which provider receives a cover and how that use is paid for. Opening a scanned album can also request a separate interpretation.

## Set a default

Open **Profile → Settings → AI providers**. Review **Current default**, choose a provider and billing mode under **Default provider**, then choose **Save default**. Available choices depend on server configuration and saved credentials.

| Choice | What it means |
| --- | --- |
| OpenAI or Google Gemini · Hosted | Uses the app’s configured provider account. Personal daily allowance and the shared spending cap both apply. |
| OpenAI or Google Gemini · Your key | Uses the listener’s saved key for that provider. The provider bills that account directly. Hosted scan slots are unaffected. |

The default applies to new scans and album insights. Existing scan retries retain the original provider. A changed billing choice can block an interrupted attempt until the original settings are restored. [Saved covers](saved_covers.md) recheck the account and billing choice before upload.

**Current interface limitation.** Settings mentions switching provider for one cover. The [scan API](../API.md#scanning) accepts a same-billing-mode override, but the [Home preview](../../src/features/scanner/scan-options.tsx) submits the saved default. Use Settings to change it and change it back for subsequent scans if needed.

## Manage a personal key

When **Personal API keys** is visible, enter the key for the intended provider and choose **Validate and save**. Validation requests model details without generating content. The server encrypts the saved credential. Choose **Your key** and save the default separately.

**Replace key** checks the new key before overwriting the old one. **Delete key** removes the credential. If the selected key is missing, invalid or lacks model access, correct it or explicitly select another available option. The app never switches to hosted billing on its own. Compatible saved insights stay readable even without a working key.

## Understand the allowance

When a hosted limit is configured, Settings shows usage against that limit and highlights the last two slots after the first scan. With Hosted selected, Home shows remaining scans and a countdown when exhausted. The allowance resets at midnight UTC. A disabled hosted configuration or an exhausted shared budget can prevent scanning even when the personal count is below its limit.

- A hosted scan counts when reserved, even if recognition fails or the cover is unclear. A new photo submitted as a new scan can use another slot. Deleting a History entry does not restore one.
- The same scan counts once per UTC day, including associated hosted insights. Each provider call can still incur cost. Replaying a request or reading a cached interpretation avoids a duplicate charge.
- Saving a photo locally, searching MusicBrainz and retrying metadata use no recognition call. At the limit, save covers for later and check their individual 24-hour deadlines.

See [billing](../AI.md#billing), [provider API](../API.md#provider-settings), [credential handling](../SECURITY.md#credentials-and-spending), [settings tests](../../tests/e2e/shell.spec.ts) and the [proposed retake policy](../plans/hosted_scan_allowance.md).
