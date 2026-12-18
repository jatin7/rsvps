import { AppShell } from "@/components/shell/app-shell";

// Admin pages. The ADMIN-only guard arrives with RBAC (ticket 13); until
// then nothing here shows real data.
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      area="Admin"
      nav={[
        { href: "/", label: "Home" },
        { href: "/admin", label: "Overview" },
      ]}
    >
      {children}
    </AppShell>
  );
}
