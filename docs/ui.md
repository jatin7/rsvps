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

## Event form

Ticket 16 (RSVP-25). `/events/new` and `/events/:id/edit` (signed in). The
component is `src/components/events/event-form.tsx`; its rules are in
`src/lib/event-form.ts`, built on the shared API schema
(`src/lib/event-schemas.ts`), so the form and the server agree.

- **Two buttons.** "Save draft" needs only a title. "Save" also needs a start
  and a time zone (what publishing will need, ticket 19). Both save; neither
  publishes. An event that isn't a draft shows just "Save".
- **Times are in the event's zone.** The zone defaults to the browser's and is
  required. The date fields are wall-clock times in that zone; the form turns
  them into UTC instants (`src/lib/zoned-time.ts`, daylight saving included)
  before sending. Every time shown carries the zone's label.
- **Feedback.** Fields validate when you leave them, then on every change.
  The server's 422 field messages land on the same fields
  (`applyServerErrors`); anything else shows at the top.
- **Unsaved changes.** Closing the tab, or following any link in the app,
  asks first when the form has edits. Cancel included.
- **Preview.** The panel shows the invite look with the theme colour as the
  accent (through the design-token variables) and black or white text,
  whichever reads better. Checking the host's colour against the page's
  other colours is ticket 52.
- **Placeholders** stand in for the description editor (ticket 17) and flyer
  (ticket 18).
- **Testing without a database.** `/styleguide/event-form` (development only)
  renders the form with no sign-in; `tests/e2e/event-form.spec.ts` answers the
  API calls itself and checks validation, zones, the colour preview, server
  errors, the unsaved-changes prompt and 360 px width.
- **A gotcha.** With Cache Components, Next.js keeps the previous page in the
  DOM, hidden, after a client navigation. In browser tests, prefer
  `getByRole`/`getByLabel` on the visible page (`.locator("visible=true")`)
  when a form exists on two pages in one session.

