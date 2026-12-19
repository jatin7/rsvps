"use client";
import { Check, Copy, Pencil, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { useToast } from "@/components/ui/toast";
import { sendJson } from "@/lib/forms";
import type { EventStatusName } from "./status-badge";

export interface EventActionsProps {
  id: string;
  title: string;
  status: EventStatusName;
  inviteUrl: string | null;
  /** Where to go after a delete. Defaults to the list. */
  afterDelete?: () => void;
}

type Problem = { message: string; list: string[] };

/**
 * What the host can do with one event: edit, publish, cancel, delete, and copy
 * the invite link. Cancel and delete ask first, in a dialog. Every outcome is
 * said in a toast (announced to screen readers) or, when it needs fixing, in
 * an alert above the buttons.
 */
export function EventActions({
  id,
  title,
  status,
  inviteUrl,
  afterDelete,
}: EventActionsProps) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<"publish" | "cancel" | "delete">();
  const [problem, setProblem] = useState<Problem>();
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<"cancel" | "delete">();
  const linkId = useId();

  async function run(action: "publish" | "cancel" | "delete") {
    setBusy(action);
    setProblem(undefined);
    const url = `/api/v1/events/${id}${action === "delete" ? "" : `/${action}`}`;
    const result = await sendJson<unknown>(
      url,
      undefined,
      action === "delete" ? "DELETE" : "POST",
      { csrf: true },
    );
    setBusy(undefined);
    setOpen(undefined);
    if (!result.ok) {
      setProblem({
        message: result.error.message,
        list: Object.values(result.error.fields ?? {}).flat(),
      });
      return;
    }
    if (action === "delete") {
      toast({ title: "Event deleted", variant: "success" });
      if (afterDelete) afterDelete();
      else router.push("/events");
      return;
    }
    toast({
      title: action === "publish" ? "Event published" : "Event cancelled",
      description:
        action === "publish" ? "Copy the invite link to share it." : undefined,
      variant: "success",
    });
    router.refresh();
  }

  async function copy() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
      toast({ title: "Invite link copied", variant: "success" });
    } catch {
      // No clipboard (an insecure page, or permission refused): the link is
      // on screen in a field, selected so it can be copied by hand.
      document.getElementById(linkId)?.focus();
      (document.getElementById(linkId) as HTMLInputElement | null)?.select();
      toast({
        title: "Couldn't copy automatically",
        description: "The link is selected. Copy it with Ctrl+C or Cmd+C.",
        variant: "error",
      });
    }
  }

  const live = status === "PUBLISHED";

  return (
    <div className="flex flex-col gap-4">
      {problem ? (
        <div className="flex flex-col gap-2">
          <FormError message={problem.message} />
          {problem.list.length > 0 ? (
            <ul className="text-destructive list-disc pl-10 text-sm">
              {problem.list.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {live && inviteUrl ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={linkId} className="font-medium">
            Invite link
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={linkId}
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="border-input bg-background min-h-11 min-w-0 flex-1 rounded-control border px-3 text-base"
            />
            <Button onClick={copy}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy invite link"}
            </Button>
          </div>
          <p className="text-muted-foreground text-sm">
            Anyone with this link can see the event and reply.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {status === "DRAFT" ? (
          <Button onClick={() => run("publish")} disabled={busy !== undefined}>
            <Send aria-hidden />
            {busy === "publish" ? "Publishing…" : "Publish"}
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href={`/events/${id}/edit`}>
            <Pencil aria-hidden />
            Edit
          </Link>
        </Button>

        {live ? (
          <Dialog
            open={open === "cancel"}
            onOpenChange={(o) => setOpen(o ? "cancel" : undefined)}
          >
            <DialogTrigger asChild>
              <Button variant="outline">Cancel event</Button>
            </DialogTrigger>
            <DialogContent
              title="Cancel this event?"
              description={`"${title}" will show as cancelled on its invite page, and guests can no longer reply. This can't be undone.`}
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="outline">Keep event</Button>
                  </DialogClose>
                  <Button
                    variant="destructive"
                    onClick={() => run("cancel")}
                    disabled={busy !== undefined}
                  >
                    {busy === "cancel" ? "Cancelling…" : "Cancel event"}
                  </Button>
                </>
              }
            />
          </Dialog>
        ) : null}

        <Dialog
          open={open === "delete"}
          onOpenChange={(o) => setOpen(o ? "delete" : undefined)}
        >
          <DialogTrigger asChild>
            <Button variant="outline" className="text-destructive">
              Delete
            </Button>
          </DialogTrigger>
          <DialogContent
            title="Delete this event?"
            description={`"${title}" will be removed from your events and its invite link will stop working.`}
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="outline">Keep event</Button>
                </DialogClose>
                <Button
                  variant="destructive"
                  onClick={() => run("delete")}
                  disabled={busy !== undefined}
                >
                  {busy === "delete" ? "Deleting…" : "Delete event"}
                </Button>
              </>
            }
          />
        </Dialog>
      </div>
    </div>
  );
}
