# ADR-005: Who may submit and replace a household RSVP

- **Status:** Accepted
- **Date:** 2026-12-15. Revised and accepted 2026-12-16.
- **Decided by:** Product owner
- **Affects:** 24 (RSVP-33), 26 (RSVP-35), 27 (RSVP-38), 28 (RSVP-36), 29 (RSVP-37), 30 (RSVP-39), 31 (RSVP-40), 32 (RSVP-41), 54 (RSVP-63)

## Context

Every invited member receives the same private household link under [ADR-004](004-family-fan-out.md). Two members can open it at the same time. The family needs one current answer, and a forwarded invitation must never let someone replace a saved answer.

## Decision

Any member with a valid household invitation may submit the first answer without an account. Once an RSVP exists, only a valid personal edit token for that response permits reading or changing it as a guest. A returning guest who has lost the token must verify control of the previously linked contact to obtain a replacement. [ADR-007](007-invite-links.md) describes retries, delivery and recovery.

| Guest action | Required authority | Result |
|---|---|---|
| View the event and start a response | Valid general or household invitation | Show the event and permitted form fields. Keep saved answers private. |
| Submit the first answer | Valid invitation and an eligible event | Atomically create one RSVP for the event and household. |
| Retry the same submission | Same event, invitation context, attempt key and payload | Return the original acknowledgement without issuing credentials or repeating side effects. |
| Submit a different answer for an existing household | Invitation alone | Leave the answer unchanged. Direct the guest to the personal edit link or recovery without showing the saved answer or contact. |
| Read or change an existing answer | Valid personal edit token scoped to that RSVP | Read or update that response only. Apply the same event, deadline and input checks on every change. |

Enforce this distinction on every server route. The initial submission must never update an existing row on conflict. Keep the database uniqueness constraint on `(event_id, household_id)`. Only an authorized edit can replace attendees or change the current response. Save the response, attendees and timestamped history together. Each committed change adds one history entry.

## Acceptance criteria

Exercise these cases through the HTTP API against real PostgreSQL, with email recorded at the email port.

- [ ] A guest can submit without signing in. Two simultaneous first answers for the same invited household leave one RSVP and one initial history entry. The first committed answer stands.
- [ ] Retrying the winning request returns the same acknowledgement. A second member's different answer cannot overwrite it. Neither attempt adds attendees, history, headcount or a second confirmation email.
- [ ] Neither a shared public URL nor a private invitation can read a saved answer, change it through another POST or authorize a PATCH. A token for another household cannot do so either.
- [ ] A valid edit link can change YES to NO or revise party size. The next dashboard read shows the new totals and one row for the household. A rejected edit changes nothing.
- [ ] Verified recovery restores access to the original RSVP without creating a second household. Knowing or typing an email address alone grants no access.
- [ ] Revoked and rotated-out tokens fail for both reads and writes. An invitation cannot bypass revocation. A replacement token works only for its intended response.
- [ ] A revoked invitation cannot start a response. A cancelled or deleted event or a passed deadline prevents new answers and edits, even with a valid credential.

## Consequences

The earlier proposal to let any holder of a household invitation replace the current answer is withdrawn. A different family member needs authorized edit access. The host dashboard continues to show the current answer and the time of the last change. Keep the history available to the host.

RSVP-36 and the Core duplicate-submission test must distinguish a retry from an authorized change. Test the latter through the personal edit flow in RSVP-37. Include both cases in RSVP-63.
