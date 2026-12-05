
"use client";

import { useRef, useState, type FormEvent } from "react";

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

const inputStyle = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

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
      {fields.map((field) => (
        <label key={field.name} className={field.type === "checkbox"
          ? "flex items-start gap-2 text-sm leading-5 text-slate-800"
          : "block space-y-1.5 text-sm font-medium text-slate-800"}>
          {field.type === "checkbox" ? (
            <>
              <input className="mt-1 accent-indigo-700" name={field.name} type="checkbox" required />
              <span>{field.label}</span>
            </>
          ) : (
            <>
              <span>{field.label}</span>
              {field.options ? (
                <select className={inputStyle} name={field.name} required defaultValue="">
                  <option value="" disabled>Choose a role</option>
                  {field.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              ) : (
                <input className={inputStyle} name={field.name} type={field.type ?? "text"}
                  autoComplete={field.autoComplete} inputMode={field.inputMode}
                  minLength={field.minLength} maxLength={field.maxLength} required />
              )}
            </>
          )}
        </label>
      ))}
      <button type="submit" disabled={busy}
        className={"rounded-lg px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-55 " +
          (compact ? "bg-slate-100 text-slate-900 hover:bg-slate-200" : "w-full bg-indigo-700 text-white hover:bg-indigo-800")}>
        {busy ? "Submitting…" : submit}
      </button>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-red-700" : "text-sm text-emerald-800"}>
          {feedback.text}
        </p>
      )}
    </form>
  );
}
