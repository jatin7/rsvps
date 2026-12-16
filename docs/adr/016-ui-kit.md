# ADR-016: Tailwind CSS and shadcn/ui (Radix)

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** awaiting product-owner sign-off
- **Affects:** 08 (RSVP-17), and every UI ticket

## Context

The app must be mobile-first and meet WCAG 2.2 AA. Dialogs, menus and form controls built from scratch rarely get keyboard and screen-reader behaviour right.

## Decision

- **Tailwind CSS** for styling.
- **shadcn/ui** components, built on **Radix UI** primitives, for accessible dialogs, menus, selects, toasts and the like. The components are copied into the repository, so we own and can adjust them.
- **react-hook-form** with the shared Zod schemas (ADR-012) for forms.
- Icons from **lucide-react**.
- Designs start at a 360 px width. Touch targets are at least 24×24 px (WCAG 2.2, 2.5.8).

## Consequences

- No component library to upgrade wholesale; each component is our code.
- Theme colours chosen by hosts must still meet contrast rules (ticket 52).
