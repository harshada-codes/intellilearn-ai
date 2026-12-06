
"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button, FormField, Notice, fieldClass } from "@/components/ui/primitives";

type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "checkbox";
  autoComplete?: string;
  inputMode?: "numeric";
  options?: readonly { value: string; label: string }[];
  maxLength?: number;
  minLength?: number;
};

function PasswordField({ field }: { field: Field }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="space-y-1">
    <label htmlFor={id} className="text-sm font-medium">{field.label}</label>
    <div className="flex items-center gap-2">
      <input id={id} className={fieldClass} name={field.name} type={visible ? "text" : "password"}
        autoComplete={field.autoComplete} minLength={field.minLength} maxLength={field.maxLength} required />
      <Button aria-controls={id} aria-label={(visible ? "Hide " : "Show ") + field.label.toLowerCase()} className="shrink-0 px-3" onClick={() => setVisible(!visible)}>
        <Icon aria-hidden="true" size={18} strokeWidth={1.75} />
      </Button>
    </div>
  </div>;
}

export function AuthForm({
  operation, fields = [], values = {}, submit, refresh = false, compact = false,
}: {
  operation: string;
  fields?: readonly Field[];
  values?: Record<string, string>;
  submit: string;
  refresh?: boolean;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const request = useRef<string>("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    const form = event.currentTarget;
    const payload: Record<string, unknown> = { ...values, ...Object.fromEntries(new FormData(form)) };
    if (payload.verified === "on") payload.verified = true;
    if (payload.confirmed === "on") payload.confirmed = true;
    if (operation === "approve" || operation === "suspend") {
      request.current ||= crypto.randomUUID();
      payload.requestId = request.current;
    }

    try {
      const response = await fetch("/api/auth/" + operation, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "The request failed. Try again.");
      if (result.data.redirect) {
        window.location.assign(result.data.redirect);
        return;
      }
      setFeedback({ text: result.data.message ?? "Done.", error: false });
      if (refresh) {
        const page = new URL(window.location.href);
        page.searchParams.set("done", operation);
        window.location.replace(page);
      }
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "The request failed. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" action={"/api/auth/" + operation} onSubmit={handleSubmit} className={compact ? "space-y-2" : "space-y-4"} aria-busy={busy}>
      {fields.map((field) => field.type === "checkbox" ? (
        <label key={field.name} className="flex min-h-11 cursor-pointer items-start gap-2 text-sm leading-6">
          <input className="mt-1.5 size-4 shrink-0" name={field.name} type="checkbox" required />
          <span>{field.label}</span>
        </label>
      ) : field.type === "password" ? <PasswordField key={field.name} field={field} /> : (
        <FormField key={field.name} label={field.label}>
          {field.options ? <select className={fieldClass} name={field.name} required defaultValue="">
            <option value="" disabled>Choose a role</option>
            {field.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select> : <input className={fieldClass} name={field.name} type={field.type ?? "text"}
            autoComplete={field.autoComplete} inputMode={field.inputMode}
            minLength={field.minLength} maxLength={field.maxLength} required />}
        </FormField>
      ))}
      <Button type="submit" disabled={busy} variant={operation === "suspend" ? "danger" : compact ? "secondary" : "primary"}
        className={compact ? undefined : "w-full"}>{busy ? "Submitting…" : submit}</Button>
      {feedback && <Notice tone={feedback.error ? "danger" : "success"}>{feedback.text}</Notice>}
    </form>
  );
}
