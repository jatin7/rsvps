import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold">RSVP</h1>
      <p className="text-muted-foreground mb-6 max-w-prose text-lg">
        Invite families to your event and collect their replies.
      </p>
      <Button asChild>
        <Link href="/signup">Create an account</Link>
      </Button>
    </>
  );
}
