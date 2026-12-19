"use client";
import { useRouter } from "next/navigation";
import { UserMenu } from "@/components/shell/user-menu";
import { useToast } from "@/components/ui/toast";
import { sendJson, setCsrfToken } from "@/lib/forms";

export function AccountMenu({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();

  async function signOut() {
    const result = await sendJson("/api/v1/auth/logout", {}, "POST", {
      csrf: true,
    });
    // A 401 means the session was already over: the goal is met either way.
    if (!result.ok && result.error.status !== 401) {
      toast({
        title: "Couldn't sign out",
        description: result.error.message,
        variant: "error",
      });
      return;
    }
    setCsrfToken(undefined);
    router.push("/login");
    router.refresh();
  }

  return <UserMenu user={{ name, email }} onSignOut={signOut} />;
}
