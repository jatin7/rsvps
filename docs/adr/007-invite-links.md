# ADR-007: A general event link and private household links

- **Status:** Accepted
- **Date:** 2026-12-15. Revised and accepted 2026-12-16.
- **Decided by:** Product owner
- **Affects:** 19 (RSVP-28), 24 (RSVP-33), 26 (RSVP-35), 27 (RSVP-38), 28 (RSVP-36), 29 (RSVP-37), 30 (RSVP-39), 31 (RSVP-40), 32 (RSVP-41), 36 (RSVP-45), 37 (RSVP-46), 38 (RSVP-47), 39 (RSVP-48), 54 (RSVP-63)

## Context

A host may share one event URL with many guests. Two people opening it can represent different households. A double tap or a retry after a lost connection represents one submission. A returning guest needs a way to find and edit the original response without an account.

## Decision

[ADR-005](005-who-speaks-for-the-family.md) sets the accepted rule for replacing an answer. Both invitation types allow a first response. Only a valid personal edit credential can change an existing response.

| Link | Path | Recipient | Purpose |
|---|---|---|---|
| General event link | `/i/{event token}` | Anyone the host shares it with | View the event and start a new household response, or choose to recover an existing response. |
| Private household link | `/i/{invitation token}` | One invited family | View the invitation and submit the household's first answer. |
| Personal edit link | `/r/{edit token}` | The authorized respondent | View and change one RSVP within the event rules. |

### Prevent duplicate general-link responses

1. Generate a random submission key before the first send. Keep the same key for double taps, network retries and a retry after a timeout. The shared event URL cannot identify a household or an attempt.
2. Use a database uniqueness constraint on the event and submission key. In one transaction, claim the attempt, create the event-scoped household and invitation, and save the RSVP, attendees and initial history. Link the RSVP to the invitation. Keep `UNIQUE(event_id, household_id)` with a non-null household. Roll back all of these writes together on failure.
3. For the same key and payload, return the same non-sensitive receipt even if requests arrive concurrently. A reused key with a different payload must fail without changing data. The key never grants read or edit access. Deduplicate the confirmation job for the original submission.
4. Offer returning guests their personal edit link or verified recovery before they start another response. Recovery must use a contact already verified for the original RSVP. Never merge households solely because someone typed a matching email, name or phone number.

### Make the promised edit email deliverable

- **General link.** Offer an optional email field on the form and accept it in the submission API. Store the respondent contact and verification state with the event response. Never use a newly supplied address to recover or redirect another guest’s existing response. Verify control of the address before sending private response details or an edit link.
- **Private invitation.** Let the respondent verify an active invited member's address without exposing the family's contact list. Send the personal link only to that verified respondent. The shared invitation email remains separate.
- **Confirmation.** Show the saved answer and a private link to save on the first successful submission. Explain that anyone with the link can edit the answer. Without an address, explain that losing the link prevents automatic recovery. No account is required.
- **Delivery status.** Distinguish awaiting verification, queued, sent, failed, suppressed and no address. Report that the RSVP is saved even if delivery fails. Offer the on-screen link and an appropriate retry or recovery option. Never claim that an email was sent merely because it was queued.
- **Recovery and rotation.** A recovery request returns a generic acknowledgement. Verify the previously linked contact using a single-use, time-limited challenge before replacing any link. Successful recovery or explicit rotation invalidates earlier edit tokens. A host revocation blocks automatic reissue until the host restores access. A failed or unsolicited recovery request leaves current access unchanged.
- **Reminders.** Recheck [ADR-009](009-reminder-timing.md) eligibility immediately before automatic or manual dispatch. For an unlisted household, use the verified respondent address. For an invited family, use eligible active members with valid, unsuppressed addresses. Other members receive event details only. Only the verified respondent may receive a new personal link, and only while edits are allowed. A reminder must never restore revoked access or invalidate an existing valid link.

### Token handling

Use opaque, cryptographically random tokens of at least 128 bits, encoded as base64url, without internal IDs or personal data. Store only hashes of edit tokens. Issue a fresh token when an authorized message needs a link. Ordinary confirmation and reminder links remain valid until revoked, rotated or the RSVP deadline is reached. Check the event state on every write. A guest may still receive an eligible reminder after the deadline, without an edit link.

Keep invitation tokens available for resend. Revoking an invitation disables its use for viewing and submitting. Edit tokens have their own revocation control. Public pages send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`. Keep raw tokens and contact details out of logs and analytics.

## Acceptance criteria

Test through the HTTP API against real PostgreSQL. Use the email recorder to inspect recipients and messages, and exercise the guest forms without an account.

### General-link retries and returns

- [ ] One submission creates an event-scoped household, invitation and RSVP together. A failed transaction leaves no partial invitation, saved response or queued confirmation.
- [ ] A double tap, two concurrent identical requests and a retry after a lost response each return the original receipt. The dashboard shows one household and one party. History and confirmation delivery are not duplicated.
- [ ] Reusing the key with changed data cannot edit the answer. Two different guests using the same general URL with distinct keys can respond independently without seeing each other's details.
- [ ] A guest on another device can follow the personal link or verify the original contact to update the same RSVP. An unverified matching email cannot merge, disclose or replace an answer.
- [ ] The form explains the anonymous recovery limit before submission and on confirmation. A fresh attempt without the earlier key, personal link or verified contact cannot reliably be matched to a prior household.

### Edit-link delivery and reminders

- [ ] For each invitation type, submit without an account, verify the respondent address, receive the confirmation, open the edit link on another device and update the original answer. Confirm that only the intended respondent receives edit access.
- [ ] With no email, the guest can save and use the on-screen link. With invalid, suppressed or failed delivery, the guest sees accurate status and a usable fallback. Retrying delivery creates no new RSVP.
- [ ] An eligible YES or MAYBE receives the applicable automatic and manual reminders. Changing to NO or cancelling before dispatch prevents delivery. Other family members receive no personal link or private response details.
- [ ] A reminder leaves valid links usable. Successful recovery or rotation invalidates old links. A revoked credential cannot be revived through a reminder, a public submission or an unverified recovery request.

## Consequences

The guarantee covers each identified household and each submission attempt. Fully anonymous guests who lose every credential may create a second household on a later visit. The application cannot safely infer that two such visits represent the same people. The host dashboard must count each saved household once and distinguish general-link responses from households the host invited in advance.
