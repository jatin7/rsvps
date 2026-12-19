// Pages checked for accessibility, and warmed up before the run.
export const PAGES = [
  { name: "home", path: "/" },
  { name: "sign in", path: "/login" },
  { name: "forgot password", path: "/forgot-password" },
  { name: "reset password (no token)", path: "/reset-password" },
  { name: "password changed", path: "/reset-password/success" },
  { name: "style guide", path: "/styleguide" },
  { name: "event form", path: "/styleguide/event-form" },
  { name: "events screens (published)", path: "/styleguide/events" },
  { name: "events screens (draft)", path: "/styleguide/events?status=DRAFT" },
  { name: "events screens (no events)", path: "/styleguide/events?list=empty" },
  { name: "sign up", path: "/signup" },
  { name: "check your email", path: "/signup/check-email" },
  { name: "verify email (no token)", path: "/verify-email" },
  { name: "404", path: "/this-page-does-not-exist" },
];
