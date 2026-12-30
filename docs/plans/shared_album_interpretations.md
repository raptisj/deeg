# Shared album interpretations

**Proposal.** Show one labelled AI interpretation per verified MusicBrainz release group on [public albums](../product/album_details.md#public-albums). Keep the factual overview, credits and community genres separate. Private descriptions, edits, provider preferences and Related discoveries stay unchanged.

## Implementation phases

1. **Store revisions.** Add a Drizzle migration for shared revisions keyed to the catalogue album, with one published revision at most. Store the summary, optional context, validated tags, provider, model, prompt and vocabulary versions, input fingerprint and timestamps. Keep drafts and past revisions for review and rollback. Never copy account-owned or legacy ownerless rows from `album_insights`.
2. **Generate drafts offline.** Add an operator CLI that accepts a public album URL or selects a bounded batch of eligible albums missing a draft or publication. Preview the count and maximum cost before running. Use a project-funded key and a dedicated spending cap within the hosted budget. Reuse [existing validation and vocabulary matching](../AI.md#insights). Send only verified title, artist, first release date, release-group ID and approved vocabulary. Keep personal data and community genre assignments local. Claim each input fingerprint once to prevent duplicate charges.
3. **Review and publish.** Pilot ten albums. Review each draft for unsupported claims, inaccurate tags and language implying audio analysis. Publish approved revisions atomically after rechecking eligibility and the input fingerprint. Show **About the sound · AI interpretation** with saved tags. Prefer community genres and distinguish inferred instruments from credited ones. Without a publication, retain the current factual view. Public requests only read saved data and never schedule work.

## Updating an interpretation

| Trigger | Operator action |
| --- | --- |
| Incorrect description or tags | Open the album by public URL. Create a corrected draft or explicitly regenerate it, compare with the live version and publish after review. |
| Metadata, prompt, model or vocabulary changes | Run a dry run to find changed fingerprints. Regenerate in capped batches. Keep the current publication during review or failed attempts. |
| Bad publication or lost eligibility | Roll back to a reviewed revision or unpublish. Always hide ineligible albums. Invalidate the public album cache after changes. |

**Release check.** Verify that guests and members see the same published revision, personal edits never appear, repeated visits incur zero provider calls, and a failed refresh or rollback preserves the expected public view.
