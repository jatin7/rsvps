# ADR-007: A general event link and private household links

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 19 (RSVP-28), 24 (RSVP-33), 27 (RSVP-38), 28 (RSVP-36), 29 (RSVP-37)

## Context

Hosts want to post one link in a group chat, and also to send each family a personal link. The two must not let one household overwrite another's answer.

## Decision

There are three kinds of link:

| Link | Path | Who has it | What it does |
|---|---|---|---|
| General event link | `/i/{event token}` | anyone the host shares it with | Each submission creates a new ad-hoc household, so a general-link guest can never overwrite another household's answer. |
| Private household link | `/i/{invitation token}` | one invited family | Submissions update that household's single RSVP (upsert). |
| Personal edit link | `/r/{edit token}` | sent to whoever submitted | Views and changes that one RSVP. This is the only way to change an answer given through the general link. |

All tokens:

- are at least 128 bits from a cryptographically secure random generator, encoded as base64url
- contain no internal IDs or personal data
- can be revoked: invitations (ticket 26) and edit tokens (ticket 29)

Edit tokens are stored hashed. Invitation tokens are stored so that "re-send invitation" can email the same link again.

Public pages send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, so tokens don't leak to other sites or search engines.

## Consequences

- A guest who submits twice through the general link creates two entries. The confirmation page and email point them to their edit link to prevent this. We accept the remaining risk.
- Families invited with a private link always have exactly one RSVP.
