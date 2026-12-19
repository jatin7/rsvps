"use client";
import { ImagePlus } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { checkFlyerFile } from "@/lib/flyer-check";
import { cn } from "@/lib/utils";

interface FlyerFieldProps {
  /** The saved flyer, if any (already hidden by the parent when removed). */
  savedUrl: string | null;
  /** A file chosen but not saved yet, with its local preview address. */
  chosen: { file: File; url: string } | null;
  /** Server's message, e.g. after a failed upload. */
  error?: string;
  onChoose: (file: File) => void;
  onRemove: () => void;
}

const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * Drop zone and file picker for the flyer. A chosen image shows at once from
 * the visitor's own computer, before anything is uploaded; it is uploaded when
 * the event is saved. The same input serves keyboard users: it is a real file
 * input, and the zone is its label.
 */
export function FlyerField({
  savedUrl,
  chosen,
  error,
  onChoose,
  onRemove,
}: FlyerFieldProps) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string>();
  const shown = chosen?.url ?? savedUrl;
  const message = problem ?? error;

  async function take(file: File | undefined) {
    if (!file) return;
    const found = await checkFlyerFile(file);
    if (found) {
      setProblem(found);
      return;
    }
    setProblem(undefined);
    onChoose(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void take(event.dataTransfer.files[0]);
  }

  const describedBy = message ? `${inputId}-error` : `${inputId}-hint`;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Flyer (optional)</span>
      <p id={`${inputId}-hint`} className="text-muted-foreground text-sm">
        A JPG, PNG or WebP image, up to 5 MB and 4000 × 4000 pixels.
      </p>
      {shown ? (
        <div className="border-input flex flex-col gap-3 rounded-control border p-3">
          {/* A local blob or our own API: next/image can't optimize either. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={shown}
            alt="Flyer preview"
            className="max-h-72 w-full rounded-control object-contain"
          />
          {chosen ? (
            <p role="status" className="text-muted-foreground text-sm">
              {chosen.file.name} will be uploaded when you save.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => input.current?.click()}
            >
              Replace flyer
            </Button>
            <Button type="button" variant="outline" onClick={onRemove}>
              Remove flyer
            </Button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "border-input text-muted-foreground flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-control border-2 border-dashed p-4 text-center",
            "has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2",
            dragging && "border-primary bg-muted",
          )}
        >
          <ImagePlus aria-hidden className="size-8" />
          <span className="text-foreground font-medium">
            Choose an image, or drop one here
          </span>
        </label>
      )}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label={shown ? "Choose a different flyer image" : undefined}
        aria-describedby={describedBy}
        aria-invalid={message ? true : undefined}
        // The zone above is this input's label; once a flyer shows, the
        // "Replace flyer" button opens it instead.
        tabIndex={shown ? -1 : undefined}
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <FieldError id={`${inputId}-error`} message={message} />
    </div>
  );
}
