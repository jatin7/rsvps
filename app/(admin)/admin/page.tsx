import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function AdminPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Admin</h1>
      <EmptyState
        icon={ShieldCheck}
        title="Nothing to manage yet"
        description="User and event administration will appear here."
      />
    </>
  );
}
