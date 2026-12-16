# ADR-014: TipTap editor and server-side sanitize-html

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 17 (RSVP-26), 27 (RSVP-38), 37 (RSVP-46)

## Context

Hosts write event descriptions with headings, lists and links. Those descriptions are shown on public pages and in emails, so stored HTML is an XSS risk.

## Decision

- **TipTap** (built on ProseMirror) is the editor in the browser.
- We store both the editor JSON and the HTML. **Only server-sanitized HTML is ever rendered.**
- The server sanitizes with **sanitize-html** and an allowlist:
  - tags: `p`, `br`, `h2`, `h3`, `strong`, `em`, `ul`, `ol`, `li`, `a`
  - `a` keeps only `href`; allowed schemes are `http`, `https` and `mailto`
  - every link gets `rel="noopener noreferrer nofollow"`
  - no `style`, `class` or `on*` attributes
- The description has a maximum size, enforced by the server.

## Consequences

- A test suite of XSS payloads guards the sanitizer (ticket 17).
- Allowing a new formatting option means changing both the editor and the allowlist.
