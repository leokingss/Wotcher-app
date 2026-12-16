# Project rules

- New AI model calls run in Lovable Cloud functions through `@lovable.dev/ai-gateway` (types in `supabase/functions/_shared/ai-gateway`), streamed and read to the end. Why: keeps the key server-side and avoids request timeouts.
- Interest matching (`match-feed-interests`) saves each verdict in `feed_interest_matches`, keyed by member, post and the interests' `updated_at`; only posts without a current verdict go to the model. Why: a feed load must not re-bill posts already scored.
- Feed ordering rules for interest matches live in `src/lib/feedInterests.ts` with tests beside it. Why: one place decides what counts as a match.
- Tables newer than the generated database types are read through an untyped client in their hook until the types are regenerated. Why: the generated types file is platform-owned.
- Profile content visibility is enforced by row policies using approved follows, not client-side hiding; raw private profiles are restricted and `profile_directory` projects their safe identity. Why: shared links and direct requests must respect privacy.
- Follow inserts use `set_follow_status` to assign pending/accepted; only the target can approve status. Follow counts and lists use scoped database functions. Why: counts remain public without leaking private relationships.
- `src/lib/profilePrivacy.ts` defines the UI visibility and follow-state rules, with tests beside it; `FollowRequestsSheet` is the owner's approval inbox. Why: private-profile behaviour stays consistent.
- Posts, tracks and videos carry a nullable `audience_circle`; restrictive row policies using `is_in_circle` enforce it, and listings follow their post. `AudiencePicker` is the one audience UI. Why: a circle-only item must stay hidden on every path, not just in the feed.
