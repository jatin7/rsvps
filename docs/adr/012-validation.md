# ADR-012: Zod for validation

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** every ticket that adds an endpoint or a form

## Context

Every input has to be validated on the server. The same rules should give guests instant feedback in forms.

## Decision

- **Zod** schemas define every request body, query string and environment variable.
- Schemas are shared by client forms (react-hook-form) and server handlers. **The server is the authority.**
- Validation failures return `422` with per-field errors in one consistent shape: `{ error: "validation", fields: { name: [messages] } }`.
- Environment variables are validated at start-up. The app refuses to start if a required one is missing.

## Consequences

- One source of truth for each rule.
- Rules that need the database or the clock, such as deadlines and party size limits, still run in the service layer, after Zod.
