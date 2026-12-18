import { AppShell } from "@/components/shell/app-shell";

// Signed-in pages. The sign-in guard and the user menu arrive with sign-in
// (tickets 10 and 13); until then nothing here shows real data.
export default function SignedInLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      nav={[
        { href: "/", label: "Home" },
        { href: "/dashboard", label: "Dashboard" },
      ]}
    >
      {children}
    </AppShell>
  );
}
