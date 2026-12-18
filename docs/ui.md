# UI foundation

Ticket 08 (RSVP-17). Mobile-first, WCAG 2.2 AA. Decision: [ADR-016](adr/016-ui-kit.md).

## Pages and layouts

Route groups share a layout and add nothing to the URL:

| Group | For | Layout |
|---|---|---|
| `app/(public)/` | Pages anyone can open: home, guest RSVP | header, "Home" |
| `app/(app)/` | Signed-in pages (`/dashboard`) | header, "Home", "Dashboard" |
| `app/(admin)/` | Admin pages (`/admin`) | header with "Admin", "Overview" |

All three use `AppShell` (`src/components/shell/`): a skip link, the header
(links in the bar from 640 px up, a "Menu" button below), `<main>`, a footer.
The sign-in guard (ticket 10), the admin guard (ticket 13) and the user menu
(`UserMenu`) are added to these layouts by those tickets. Nothing here shows
real data yet.

`app/not-found.tsx`, `app/error.tsx` and `app/global-error.tsx` are the 404
page, the page-error page and the last-resort page. The error pages show no
error details, only the `digest` that ties the page to the server log.

## Design tokens

`app/globals.css` defines colours as CSS variables (`--primary`,
`--foreground`, `--border`, `--ring`, ...) and maps them to Tailwind names
(`bg-primary`, `text-muted-foreground`). Components use these names, never
raw colours.

A per-event theme (ticket 16) overrides the variables on a wrapper element:

```tsx
<div style={{ "--primary": "#7a1f3d", "--primary-foreground": "#ffffff" }}>
```

Every pair in `globals.css` meets AA (text 4.5:1; borders and the focus ring
3:1). **A host-chosen colour must be checked the same way before it is
applied** (ticket 52).

## Components (`src/components/ui/`)

Button, TextField, TextArea, SelectField, CheckboxField, RadioGroupField,
Dialog, Toast (`useToast`), Table, Skeleton and Loading, EmptyState,
FormError. They follow shadcn/ui: our code, built on Radix where behaviour
is hard to get right (select, dialog, toast, checkbox, radio, menu).

Rules every component follows, and every new one must:

- A visible label. Placeholder text is never the label.
- Targets at least 44 px tall (the ADR minimum is 24 px).
- One focus style, from `:focus-visible` in `globals.css`.
- No information by colour alone: errors have text and (for fields)
  `aria-invalid`.
- Respect `prefers-reduced-motion`.

`/styleguide` shows them all (development only; production answers 404).
Open it while building a screen.

## Forms

The standard pattern is shown in `app/(public)/styleguide/gallery.tsx`:

1. `react-hook-form` with `zodResolver` and the shared Zod schema (ADR-012).
2. Each control is a component that takes `label`, `hint` and `error`. They
   link the hint and error to the control with `aria-describedby`, set
   `aria-invalid`, and the error is `role="alert"`, so it is announced.
3. Submit with `sendJson()` (`src/lib/forms.ts`). It returns
   `{ ok: true, data }` or `{ ok: false, error }` in the API's standard error
   envelope. A network failure becomes a friendly message, not an exception.
4. On failure call `applyServerErrors(error, setError, fieldNames)`. Messages
   for known fields land on those fields; anything else is returned as text
   for `<FormError>` at the top of the form. Move focus there with the first
   invalid field (react-hook-form does this on a client validation failure).

### CSRF

The API answers 403 to a request that changes data (POST, PUT, PATCH,
DELETE) when its `Origin` header isn't `APP_URL`
([`csrf.ts`](../src/server/http/csrf.ts), run by `withErrorHandling`).
Browsers always send `Origin` on a cross-site change. Together with
`SameSite=Lax` session cookies (ADR-011) and JSON-only bodies, which a
cross-site `<form>` can't send, no token is needed. Requests with no
`Origin` (server-to-server, tests) are allowed: a forged browser request
always has one.

## Accessibility tests

```powershell
npm run test:e2e
```

`tests/e2e/accessibility.spec.ts` runs in Chromium against `next dev`:

- axe, with the WCAG 2.2 A and AA rules (including colour contrast), on the
  home, dashboard, admin, style guide and 404 pages, at 320 px and 1280 px;
- no sideways scrolling at 320 px;
- keyboard: skip link, visible focus on every control, the mobile menu, dialog
  focus trap and return;
- form errors linked to their fields, server errors on the right field, and
  toast announcements.

First run on a machine: `npx playwright install chromium`. CI runs these in
the "Checks" job.

axe finds roughly a third of accessibility problems. Before a screen ships,
also tab through it, zoom to 200%, and try it with a screen reader.
