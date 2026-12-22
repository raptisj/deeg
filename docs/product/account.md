# Sign-in, profile and account access

**Purpose.** Keep each listener’s discoveries, edits and AI settings private while making them available across signed-in devices. The app directs visitors without a session to `/sign-in` when they open a dashboard page.

## Sign in or create an account

The screen offers the methods configured for this installation. If neither is configured, it explains that sign-in is unavailable. The sign-in and registration forms link to the public Terms and Privacy pages.

| Path | What happens |
| --- | --- |
| Google | Continue through Google and return to Home after successful sign-in. |
| Email registration | Choose **Create account** and enter a name, email and password of 12–128 characters. With verification enabled, follow the emailed link and sign in after confirmation. |
| Email sign-in | Enter the email and password to open Home. If sign-in fails, check the details and verification status. |
| Forgotten password | When email delivery is configured, request a reset link. The response does not reveal whether the address exists. Follow the link, set a new password of 12–128 characters and sign in again. Request a fresh link if it expired. |

Verification is required by default. Local development can skip that step. An unverified account with access to Profile can request a verification email when mail delivery is available. The link returns to Profile. Verify the signed-in address before using features that require a verified account.

## Find your way around

Use **Home** to scan, **Library** for saved albums and **Discover** for shops. These links appear along the bottom on small screens. Keyboard users can skip navigation to reach the main content.

Open **Profile** to check the account name, email and verification state. It links to [History](history.md), [Settings](ai_settings.md) and [Help & information](getting_started.md). Signing in elsewhere gives access to the same confirmed discoveries. An active shop selection and unsubmitted photos stay in the original browser.

## Sign out on a shared device

Choose **Sign out** in Profile. When warned about local covers, cancel to finish them first or continue to discard them. Successful sign-out ends the session, clears the active shop and local scanner data, notifies other supported tabs and returns to sign-in. Confirmed History and Library entries remain in the account.

If sign-out fails, retry before leaving the device. If local cover cleanup fails, the app advises clearing site data before sharing it. Profile currently has no self-service account deletion control.

See [sign-in configuration](../../README.md#sign-in-methods), [access rules](../SECURITY.md#account-access), [authentication and profile tests](../../tests/e2e/shell.spec.ts) and [cross-account browser tests](../../tests/e2e/discovery.spec.ts).
