# Production release checklist

**Public release is on hold.** Keep hosted AI and third-party artwork disabled pending approval. Obtain explicit approval before provisioning resources, spending money, inviting participants or changing production.

Record the commit, owner, date, decision and sanitized evidence for each check. Leave failed or unverified checks open.

## Before launch

- [ ] Agree on budget, support contacts, incident response, downtime and data loss limits. Isolate staging from production. Disable automatic deployment from main before a manually approved release.
- [ ] Publish and test a private email address for support and privacy requests on /contact. Finalise /privacy and /terms with the actual providers, transfer safeguards, legal bases, retention periods and effective dates before replacing the draft notices.
- [ ] Review [metadata and artwork rights](METADATA.md), provider terms, privacy notices, billing disclosures and [source distribution obligations](../LICENSE).
- [ ] Approve retention rules and test export, account deletion and recovery after erasure. **Open issue** — usage records currently block account deletion.
- [ ] Verify [production settings](deployment.md) and [security controls](SECURITY.md), including email verification, HTTPS, account isolation and private logging. Keep one app process until rate limits and request coordination work across instances.

## Quality and cost

- [ ] Compare providers on the same consented, labeled covers with a spending cap. Record sample size, false matches, failures, latency and cost per verified scan, including retries and insights.
- [ ] Load-test concurrent uploads. Approve [image limits](SETUP.md#image-limits), models, timeouts, worst-case request cost, daily quotas and spending caps. Test the [billing](AI.md#billing) limits and shutdown procedure.
- [ ] On real iOS and Android devices, check installation, accessibility, camera and gallery access, manual search, sync, offline recovery and app updates.
- [ ] For an approved private beta, obtain consent and agree on stop criteria. Record results below. Analytics requires separate approval.

| Proposed beta target | Measured result |
| --- | --- |
| Correct identification at least 90% | Pending |
| Median scan under 5 s and p95 under 15 s, warm and cold separately | Pending |
| Related suggestions relevant in human review at least 80% | Pending |
| Scans saved to Library 25%, listening-link engagement 30%, seven-day return 30% | Pending |

## Release and recovery

- [ ] Review [CI results](TESTING.md) for the exact commit, including skips. Rehearse migrations and restore an isolated backup. Verify credential recovery, recovery time and data loss.
- [ ] Follow the [Phase 7 staging and recovery procedure](guides/vocabulary.md#phase-7-verification-and-recovery). Set both hold controls before deployment. Review ranking regressions and complete the [provider checks](guides/vocabulary.md#phase-6-rollout) before enabling the respective features.
- [ ] Confirm the backup, target, previous compatible build and on-call contact. Obtain release approval. Apply [reviewed migrations](guides/database-migrations.md) manually before deploying the tested build. Stop on failure.
- [ ] Verify health, sign-in, scanning, account isolation and caching. Monitor errors, latency and spending. For unexpected charges, disable hosted billing, restart and verify new reservations stop. For suspected exposure, restrict access and activate incident response.
- [ ] If checks fail, restore the previous compatible build and settings. Keep `/sw.js` reachable. If the schema prevents rollback, stop writes and follow the approved recovery plan. Reconcile newer records before switching databases.
