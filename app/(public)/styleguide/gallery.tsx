"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Inbox } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { UserMenu } from "@/components/shell/user-menu";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormError } from "@/components/ui/form-error";
import { RadioGroupField } from "@/components/ui/radio-group";
import { SelectField } from "@/components/ui/select";
import { Loading, Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TextArea, TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { applyServerErrors, type ApiResult } from "@/lib/forms";

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name"),
  email: z.email("Enter a valid email address"),
  attending: z.enum(["YES", "NO", "MAYBE"], { error: "Choose an answer" }),
  guests: z.string().min(1, "Choose how many people"),
  message: z.string().max(200, "Keep it under 200 characters").optional(),
  consent: z.literal(true, { error: "Tick the box to continue" }),
});
type Values = z.infer<typeof schema>;
const FIELD_NAMES = Object.keys(schema.shape);

/**
 * Stands in for the API: an email ending in @taken.test gets the same 422
 * answer the real API sends (the error envelope with per-field messages).
 */
async function fakeServer(values: Values): Promise<ApiResult<{ id: string }>> {
  if (values.email.endsWith("@taken.test")) {
    return {
      ok: false,
      error: {
        status: 422,
        code: "validation",
        message: "Some fields are invalid.",
        fields: { email: ["That email is already registered."] },
      },
    };
  }
  return { ok: true, data: { id: "demo" } };
}

export function Gallery() {
  const toast = useToast();
  const [formError, setFormError] = useState<string>();
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", message: "" },
  });

  async function onSubmit(values: Values) {
    setFormError(undefined);
    const result = await fakeServer(values);
    if (!result.ok) {
      setFormError(applyServerErrors(result.error, setError, FIELD_NAMES));
      return;
    }
    toast({
      title: "Reply sent",
      description: "Thank you!",
      variant: "success",
    });
    reset();
  }

  return (
    <div className="flex flex-col gap-12">
      <h1 className="text-3xl font-bold">Style guide</h1>

      <section aria-labelledby="sg-form" className="flex flex-col gap-4">
        <h2 id="sg-form" className="text-2xl font-semibold">
          Form
        </h2>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-label="Reply form"
          className="flex max-w-md flex-col gap-5"
        >
          <FormError message={formError} />
          <TextField
            label="Your name"
            required
            autoComplete="name"
            error={errors.name?.message}
            {...register("name")}
          />
          <TextField
            label="Email"
            type="email"
            required
            autoComplete="email"
            hint="Use an address ending in @taken.test to see a server error."
            error={errors.email?.message}
            {...register("email")}
          />
          <Controller
            control={control}
            name="attending"
            render={({ field }) => (
              <RadioGroupField
                legend="Will you come?"
                required
                value={field.value ?? ""}
                onValueChange={field.onChange}
                error={errors.attending?.message}
                options={[
                  { value: "YES", label: "Yes" },
                  { value: "NO", label: "No" },
                  {
                    value: "MAYBE",
                    label: "Maybe",
                    description: "Tell us later",
                  },
                ]}
              />
            )}
          />
          <Controller
            control={control}
            name="guests"
            render={({ field }) => (
              <SelectField
                label="People in your party"
                required
                value={field.value ?? ""}
                onValueChange={field.onChange}
                error={errors.guests?.message}
                options={[1, 2, 3, 4, 5].map((n) => ({
                  value: String(n),
                  label: String(n),
                }))}
              />
            )}
          />
          <TextArea
            label="Message"
            error={errors.message?.message}
            {...register("message")}
          />
          <Controller
            control={control}
            name="consent"
            render={({ field }) => (
              <CheckboxField
                label="Send me a reminder"
                required
                checked={field.value === true}
                onCheckedChange={(checked) => field.onChange(checked === true)}
                error={errors.consent?.message}
              />
            )}
          />
          <Button type="submit" disabled={isSubmitting}>
            Send reply
          </Button>
        </form>
      </section>

      <section aria-labelledby="sg-overlays" className="flex flex-col gap-4">
        <h2 id="sg-overlays" className="text-2xl font-semibold">
          Dialog, toast and menu
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent
              title="Delete this draft?"
              description="This can't be undone."
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="outline">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="destructive">Delete</Button>
                  </DialogClose>
                </>
              }
            >
              <TextField label="Type DELETE to confirm" />
            </DialogContent>
          </Dialog>
          <Button
            variant="secondary"
            onClick={() =>
              toast({ title: "Saved", description: "Your changes are saved." })
            }
          >
            Show toast
          </Button>
          <Button
            variant="destructive"
            onClick={() =>
              toast({
                title: "Couldn't save",
                description: "Try again in a moment.",
                variant: "error",
              })
            }
          >
            Show error toast
          </Button>
          <UserMenu
            user={{ name: "Ana Lima", email: "ana@example.test" }}
            links={[{ href: "/dashboard", label: "Dashboard" }]}
          />
        </div>
      </section>

      <section aria-labelledby="sg-table" className="flex flex-col gap-4">
        <h2 id="sg-table" className="text-2xl font-semibold">
          Table
        </h2>
        <Table label="Households and replies">
          <TableHeader>
            <TableRow>
              <TableHead>Household</TableHead>
              <TableHead>Reply</TableHead>
              <TableHead>People</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Lima family</TableCell>
              <TableCell>Yes</TableCell>
              <TableCell>4</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Okafor family</TableCell>
              <TableCell>Maybe</TableCell>
              <TableCell>2</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby="sg-states" className="flex flex-col gap-4">
        <h2 id="sg-states" className="text-2xl font-semibold">
          Loading and empty
        </h2>
        <Loading label="Loading events" className="flex flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-full" />
        </Loading>
        <EmptyState
          icon={Inbox}
          headingLevel="h3"
          title="No replies yet"
          description="Replies show up here as families answer."
          action={<Button variant="outline">Copy invite link</Button>}
        />
      </section>
    </div>
  );
}
