# ADR-016: Tailwind CSS and shadcn/ui (Radix)

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decided by:** product owner, 2026-12-18 (accepted when ticket 08 was built on it)
- **Affects:** 08 (RSVP-17), and every UI ticket

## Context

The app must be mobile-first and meet WCAG 2.2 AA. Dialogs, menus and form controls built from scratch rarely get keyboard and screen-reader behaviour right.

## Decision

- **Tailwind CSS** for styling.
- **shadcn/ui** components, built on **Radix UI** primitives, for accessible dialogs, menus, selects, toasts and the like. The components are copied into the repository, so we own and can adjust them.
- **react-hook-form** with the shared Zod schemas (ADR-012) for forms.
- Icons from **lucide-react**.
- Tailwind v4, loaded through `@tailwindcss/turbopack` as the installed Next.js docs describe. Colours are CSS variables (design tokens) in `app/globals.css`, so a host's event theme can override them on a wrapper element.
- Accessibility is checked in a real browser: Playwright runs axe (WCAG 2.2 A and AA, including contrast) on the shell pages at 320 px and 1280 px, plus keyboard tests (ADR-015).
- Designs start at a 360 px width. Touch targets are at least 24×24 px (WCAG 2.2, 2.5.8).

## Consequences

- No component library to upgrade wholesale; each component is our code.
- Theme colours chosen by hosts must still meet contrast rules (ticket 52).
