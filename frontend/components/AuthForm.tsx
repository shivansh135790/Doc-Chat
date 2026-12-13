"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { z } from "zod";
import { ApiError, signIn, signUp } from "@/lib/api";
import { setAuthToken } from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const signupSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters."),
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  message: "Passwords do not match.",
  path: ["confirmPassword"],
});

type AuthFormProps = { mode: "login" | "signup" };
type FieldName = "email" | "password" | "confirmPassword";

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isSignup = mode === "signup";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError("");
    const formData = new FormData(event.currentTarget);
    const values = {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      confirmPassword: String(formData.get("confirmPassword") ?? ""),
    };
    const result = isSignup ? signupSchema.safeParse(values) : loginSchema.safeParse(values);
    if (!result.success) {
      const fieldErrors: Partial<Record<FieldName, string>> = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as FieldName;
        if (!fieldErrors[field]) fieldErrors[field] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const credentials = { email: result.data.email, password: result.data.password };
      const response = isSignup ? await signUp(credentials) : await signIn(credentials);
      const token = response.access_token ?? response.token;
      if (token) {
        setAuthToken(token);
        router.push("/dashboard");
        router.refresh();
      } else if (isSignup) {
        router.push("/login?created=1");
      } else {
        setFormError("The server response did not include an access token.");
      }
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="auth-title">
        <p className="section-kicker">DOCCHAT / ACCOUNT</p>
        <h1 id="auth-title">{isSignup ? "Create your account." : "Welcome back."}</h1>
        <p className="auth-description">{isSignup ? "Make your documents ready for questions." : "Sign in to continue to your documents."}</p>
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} />
            {errors.email && <p id="email-error" className="field-error">{errors.email}</p>}
          </div>
          <div className="auth-field">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} required aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} />
            {errors.password && <p id="password-error" className="field-error">{errors.password}</p>}
          </div>
          {isSignup && <div className="auth-field">
            <label htmlFor="confirmPassword">Confirm password</label>
            <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined} />
            {errors.confirmPassword && <p id="confirm-password-error" className="field-error">{errors.confirmPassword}</p>}
          </div>}
          {formError && <p className="field-error form-error" role="alert">{formError}</p>}
          <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? "Please wait…" : isSignup ? "Create account" : "Log in"}</button>
        </form>
        <p className="auth-switch">
          {isSignup ? "Already have an account? " : "New to DocChat? "}
          <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? "Log in" : "Sign up"}</Link>
        </p>
      </section>
    </main>
  );
}
