import { AppShell } from "@/components/shell/app-shell";

// Pages anyone can open: the home page and, later, the guest RSVP flow.
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      nav={[
        { href: "/", label: "Home" },
        { href: "/login", label: "Sign in" },
      ]}
    >
      {children}
    </AppShell>
  );
}
