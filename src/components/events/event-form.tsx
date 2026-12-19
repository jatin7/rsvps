"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  useForm,
  useWatch,
  type FieldErrors,
  type Resolver,
} from "react-hook-form";
import { Button } from "@/components/ui/button";
import { controlClass, Field } from "@/components/ui/field";
import { FormError } from "@/components/ui/form-error";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  EVENT_FORM_FIELDS,
  toCreatePayload,
  toUpdatePayload,
  validateEventForm,
  type EventFormValues,
  type SaveMode,
} from "@/lib/event-form";
import { applyServerErrors, sendFile, sendJson } from "@/lib/forms";
import dynamic from "next/dynamic";
import { EventPreview } from "./event-preview";
import { FlyerField } from "./flyer-field";

// The zones this browser knows, read on the client only (the server's list
// could differ and break hydration), and cached so React sees one value.
let cachedZones: string[] | undefined;
const noZones: string[] = [];
const subscribeNothing = () => () => undefined;
function browserZones(): string[] {
  if (!cachedZones) {
    const list = new Set<string>(["UTC"]);
    try {
      for (const zone of Intl.supportedValuesOf("timeZone")) list.add(zone);
    } catch {
      // An older browser: the browser's own zone and UTC remain.
    }
    list.add(Intl.DateTimeFormat().resolvedOptions().timeZone);
    cachedZones = [...list].filter(Boolean).sort();
  }
  return cachedZones;
}

// The editor is browser-only: it builds its own ids with Math.random, which a
// prerendered page can't contain. Until it loads, a same-size placeholder
// keeps the layout still.
const DescriptionEditor = dynamic(
  () =>
    import("./description-editor").then((module) => module.DescriptionEditor),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-muted-foreground min-h-40 text-sm">
        Loading the description editor�
      </p>
    ),
  },
);

const LEAVE_MESSAGE = "You have unsaved changes. Leave without saving?";

const emptyValues: EventFormValues = {
  title: "",
  startsAt: "",
  endsAt: "",
  timeZone: "",
  location: "",
  rsvpDeadline: "",
  maxGuestsPerRsvp: "",
  themeColor: "",
  descriptionHtml: "",
  descriptionJson: null,
};

interface EventFormProps {
  /** Present when editing; the form then PATCHes instead of POSTing. */
  eventId?: string;
  initial?: EventFormValues;
  /** Where the saved flyer can be fetched, when there is one. */
  initialFlyerUrl?: string | null;
  /** Only a draft offers "Save draft"; later states just "Save". */
  status?: "DRAFT" | "PUBLISHED" | "CANCELLED" | "COMPLETED";
  /** Called after a new event is saved. Defaults to opening its edit page. */
  onCreated?: (id: string) => void;
}

type EventResponse = { event: { id: string } };

export function EventForm({
  eventId,
  initial = emptyValues,
  initialFlyerUrl = null,
  status = "DRAFT",
  onCreated,
}: EventFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [formError, setFormError] = useState<string>();
  const zones = useSyncExternalStore(
    subscribeNothing,
    browserZones,
    () => noZones,
  );
  const modeRef = useRef<SaveMode>("draft");
  // The flyer is chosen and previewed here, and uploaded when the event is
  // saved (a new event has no address to upload to before that).
  const [chosen, setChosen] = useState<{
    file: File;
    url: string;
    saved: boolean;
  } | null>(null);
  const [removal, setRemoval] = useState<"none" | "pending" | "done">("none");
  const [flyerError, setFlyerError] = useState<string>();
  const chosenUrl = useRef<string>(undefined);
  useEffect(
    () => () => {
      if (chosenUrl.current) URL.revokeObjectURL(chosenUrl.current);
    },
    [],
  );
  function choose(file: File | null) {
    if (chosenUrl.current) URL.revokeObjectURL(chosenUrl.current);
    chosenUrl.current = file ? URL.createObjectURL(file) : undefined;
    setChosen(file ? { file, url: chosenUrl.current!, saved: false } : null);
    setFlyerError(undefined);
    if (file) setRemoval("none");
  }
  const flyerPending =
    (chosen !== null && !chosen.saved) || removal === "pending";

  // The resolver validates for the button that was pressed: a draft needs
  // only a title, "Save" also needs a start and a time zone.
  const resolver = useMemo<Resolver<EventFormValues>>(
    () => async (values) => {
      const { errors } = validateEventForm(values, modeRef.current);
      const entries = Object.entries(errors);
      if (entries.length === 0) return { values, errors: {} };
      return {
        values: {},
        errors: Object.fromEntries(
          entries.map(([name, message]) => [
            name,
            { type: "validation", message },
          ]),
        ) as FieldErrors<EventFormValues>,
      };
    },
    [],
  );

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    reset,
    control,
    getValues,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<EventFormValues>({
    resolver,
    defaultValues: initial,
    mode: "onTouched",
  });
  const values = useWatch({ control }) as EventFormValues;

  // The browser's zone is the default for a new event. It is applied after
  // the first render so the server and browser render the same HTML.
  useEffect(() => {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (getValues("timeZone") === "" && browserZone) {
      reset({ ...getValues(), timeZone: browserZone });
    }
  }, [getValues, reset]);

  // Warn before leaving with unsaved changes: closing the tab, and following
  // any link inside the app.
  useEffect(() => {
    if (!isDirty && !flyerPending) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") {
        return;
      }
      const url = new URL(link.href);
      const here = window.location;
      if (
        url.origin !== here.origin ||
        (url.pathname === here.pathname && url.search === here.search)
      ) {
        return;
      }
      if (!window.confirm(LEAVE_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [isDirty, flyerPending]);

  async function save(formValues: EventFormValues) {
    setFormError(undefined);
    const { parsed } = validateEventForm(formValues, modeRef.current);
    const result = eventId
      ? await sendJson<EventResponse>(
          `/api/v1/events/${eventId}`,
          toUpdatePayload(formValues, parsed),
          "PATCH",
          { csrf: true },
        )
      : await sendJson<EventResponse>(
          "/api/v1/events",
          toCreatePayload(formValues, parsed),
          "POST",
          { csrf: true },
        );
    if (!result.ok) {
      setFormError(
        applyServerErrors(result.error, setError, EVENT_FORM_FIELDS),
      );
      return;
    }
    reset(formValues);
    const id = eventId ?? result.data.event.id;
    const flyerProblem = await saveFlyer(id);
    if (flyerProblem) setFlyerError(flyerProblem);
    if (eventId) {
      toast(
        flyerProblem
          ? {
              title: "Saved, but the flyer wasn't",
              description: flyerProblem,
              variant: "error",
            }
          : { title: "Saved", variant: "success" },
      );
      router.refresh();
    } else {
      toast(
        flyerProblem
          ? {
              title: "Draft saved, but the flyer wasn't",
              description: `${flyerProblem} Add it again here.`,
              variant: "error",
            }
          : { title: "Draft saved", variant: "success" },
      );
      if (onCreated) onCreated(id);
      else router.replace(`/events/${id}/edit`);
    }
  }

  /** Uploads or removes the flyer. Returns a message when it didn't work. */
  async function saveFlyer(id: string): Promise<string | undefined> {
    if (chosen && !chosen.saved) {
      const upload = await sendFile<unknown>(
        `/api/v1/events/${id}/flyer`,
        "flyer",
        chosen.file,
      );
      if (!upload.ok) {
        return upload.error.fields?.flyer?.[0] ?? upload.error.message;
      }
      setChosen({ ...chosen, saved: true });
    } else if (removal === "pending") {
      const removed = await sendJson<unknown>(
        `/api/v1/events/${id}/flyer`,
        undefined,
        "DELETE",
        { csrf: true },
      );
      if (!removed.ok) return removed.error.message;
      setRemoval("done");
    }
    return undefined;
  }

  function submit(mode: SaveMode) {
    modeRef.current = mode;
    void handleSubmit(save)();
  }

  const zoneOptions = useMemo(
    () => [...new Set([values.timeZone, ...zones].filter(Boolean))],
    [values.timeZone, zones],
  );
  const zoneLabel = values.timeZone || "the time zone you choose";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(status === "DRAFT" ? "draft" : "save");
        }}
        noValidate
        aria-label="Event details"
        className="flex flex-col gap-5"
      >
        <FormError message={formError} />
        <TextField
          label="Title"
          required
          autoComplete="off"
          error={errors.title?.message}
          {...register("title")}
        />
        <Field
          label="Time zone"
          required
          hint="Start and end times are in this zone, wherever your guests are."
          error={errors.timeZone?.message}
        >
          {(control) => (
            <select
              {...control}
              className={controlClass}
              {...register("timeZone")}
            >
              {zoneOptions.length === 0 ? (
                <option value="">Choose a time zone</option>
              ) : null}
              {zoneOptions.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField
          label="Starts"
          type="datetime-local"
          hint={`In ${zoneLabel}.`}
          error={errors.startsAt?.message}
          {...register("startsAt")}
        />
        <TextField
          label="Ends (optional)"
          type="datetime-local"
          hint={`In ${zoneLabel}.`}
          error={errors.endsAt?.message}
          {...register("endsAt")}
        />
        <TextField
          label="Location (optional)"
          autoComplete="off"
          error={errors.location?.message}
          {...register("location")}
        />
        <TextField
          label="RSVP deadline (optional)"
          type="datetime-local"
          hint={`In ${zoneLabel}. Guests can't reply after this.`}
          error={errors.rsvpDeadline?.message}
          {...register("rsvpDeadline")}
        />
        <TextField
          label="Most people per reply (optional)"
          type="number"
          inputMode="numeric"
          min={1}
          hint="Counts the person replying. Leave empty for no limit."
          error={errors.maxGuestsPerRsvp?.message}
          {...register("maxGuestsPerRsvp")}
        />
        <div className="flex items-end gap-3">
          <TextField
            fieldClassName="flex-1"
            label="Theme colour (optional)"
            autoComplete="off"
            placeholder="#1A2B3C"
            hint="Six digits, like #1A2B3C."
            error={errors.themeColor?.message}
            {...register("themeColor")}
          />
          <input
            type="color"
            aria-label="Pick a theme colour"
            className="border-input bg-background size-11 shrink-0 cursor-pointer rounded-control border p-1"
            value={
              /^#[0-9A-Fa-f]{6}$/.test(values.themeColor)
                ? values.themeColor
                : "#4f46e5"
            }
            onChange={(event) =>
              setValue("themeColor", event.target.value, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          />
        </div>
        <DescriptionEditor
          label="Description (optional)"
          hint="Tell guests what to expect. Use headings, lists and links."
          error={errors.descriptionHtml?.message}
          initialHtml={initial.descriptionHtml}
          initialJson={initial.descriptionJson}
          onChange={({ html, json }) => {
            setValue("descriptionHtml", html, {
              shouldDirty: true,
              shouldValidate: true,
            });
            setValue("descriptionJson", json, { shouldDirty: true });
          }}
        />
        <FlyerField
          savedUrl={removal === "none" ? initialFlyerUrl : null}
          chosen={chosen}
          error={flyerError}
          onChoose={choose}
          onRemove={() => {
            if (chosen && !chosen.saved) choose(null);
            else {
              choose(null);
              if (initialFlyerUrl) setRemoval("pending");
            }
          }}
        />
        <div className="flex flex-wrap gap-3">
          {status === "DRAFT" ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => submit("draft")}
              >
                Save draft
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => submit("save")}
              >
                {isSubmitting ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link href="/dashboard">Cancel</Link>
          </Button>
        </div>
      </form>
      <div className="flex min-w-0 flex-col gap-3">
        <h2 className="text-xl font-semibold">Preview</h2>
        <EventPreview
          values={values}
          flyerSrc={
            chosen?.url ?? (removal === "none" ? initialFlyerUrl : null)
          }
        />
      </div>
    </div>
  );
}
