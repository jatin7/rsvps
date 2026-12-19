import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold">RSVP</h1>
      <p className="text-muted-foreground mb-6 max-w-prose text-lg">
        Invite families to your event and collect their replies.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/signup">Create an account</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    </>
  );
}
