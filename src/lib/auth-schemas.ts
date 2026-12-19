// The shapes the auth endpoints accept. Shared by the API and the forms, so a
// rule is written once (ADR-012). No server imports here: the browser loads it.
import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;
// Argon2 hashes any length, but an upper bound stops a huge body being hashed.
export const PASSWORD_MAX_LENGTH = 128;

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Enter a valid email address")
  .pipe(z.email("Enter a valid email address"));

export const passwordField = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`);

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(100, "Use at most 100 characters"),
  email: emailField,
  password: passwordField,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, "The link is missing its token").max(200),
});

export const resendVerificationSchema = z.object({ email: emailField });
export type ResendInput = z.infer<typeof resendVerificationSchema>;

// No password rules here: sign-in only checks what was typed against the hash.
export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password").max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordResetRequestSchema = z.object({ email: emailField });
export type PasswordResetRequestInput = z.infer<
  typeof passwordResetRequestSchema
>;

// The browser form asks for a new password twice; the API only takes one.
export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1).max(200),
  newPassword: passwordField,
});
export type PasswordResetConfirmInput = z.infer<
  typeof passwordResetConfirmSchema
>;

// The reset form: the new password typed twice. Only `newPassword` is sent.
export const resetPasswordFormSchema = z
  .object({
    newPassword: passwordField,
    confirmPassword: z.string().min(1, "Type the new password again"),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don't match",
  });
export type ResetPasswordFormInput = z.infer<typeof resetPasswordFormSchema>;
