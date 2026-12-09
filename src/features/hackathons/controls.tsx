"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, fieldClass, FormField, Notice } from "@/components/ui/primitives";
import { hackathonAdminApi, hackathonApi, modes, type ManagedOpportunity } from "./model";

export async function updateOpportunity(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "The change could not be saved.");
}

export function Bookmark({ id, bookmarked, name, api = hackathonApi }: {
  id: string; bookmarked: boolean; name: string; api?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(bookmarked);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setError("");
    setPending(true);
    try {
      await updateOpportunity(api, { id, bookmarked: !saved });
      setSaved(!saved);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The bookmark could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-2">
    <Button disabled={pending} aria-label={(saved ? "Remove bookmark for " : "Bookmark ") + name}
      onClick={() => void toggle()}>{saved ? "Remove bookmark" : "Bookmark"}</Button>
    {error && <Notice tone="danger">{error}</Notice>}
  </div>;
}

function utc(value?: string | null) {
  return value ? new Date(value).toISOString().replace(/\.\d{3}Z$/, "Z") : "";
}

export function OpportunityForm({ opportunity }: { opportunity?: ManagedOpportunity }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    const verified = input.get("verified") === "on";
    const closed_early = input.get("closed_early") === "on";
    setPending(true);
    setError("");
    setSaved(false);
    try {
      await updateOpportunity(hackathonAdminApi, {
        ...Object.fromEntries(input), verified, closed_early,
        ...(opportunity ? { id: opportunity.id, revision: opportunity.revision } : {}),
      });
      if (!opportunity) form.reset();
      setSaved(true);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The opportunity could not be saved.");
    } finally {
      setPending(false);
    }
  }

  return <form className="space-y-4" onSubmit={submit}>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField label="Event name"><input className={fieldClass} name="name" defaultValue={opportunity?.name} required maxLength={200} /></FormField>
      <FormField label="Organizer"><input className={fieldClass} name="organizer" defaultValue={opportunity?.organizer} required maxLength={200} /></FormField>
      <FormField label="Domain"><input className={fieldClass} name="domain" defaultValue={opportunity?.domain} required maxLength={80} /></FormField>
      <FormField label="Mode"><select className={fieldClass} name="mode" defaultValue={opportunity?.mode ?? "online"}>
        {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></FormField>
      <FormField label="Registration opens"><input className={fieldClass} name="opens_at"
        defaultValue={utc(opportunity?.opens_at)} maxLength={25} placeholder="2027-01-15T09:00+05:30" /></FormField>
      <FormField label="Registration deadline"><input className={fieldClass} name="deadline"
        defaultValue={utc(opportunity?.deadline)} maxLength={25} placeholder="2027-01-30T23:59+05:30" /></FormField>
      <FormField label="Official registration URL"><input className={fieldClass} name="registration_url" type="url"
        defaultValue={opportunity?.registration_url} required maxLength={2048} /></FormField>
      <FormField label="Official source URL"><input className={fieldClass} name="source_url" type="url"
        defaultValue={opportunity?.source_url} required maxLength={2048} /></FormField>
      <FormField label="Matching topics (comma separated)"><input className={fieldClass} name="topics"
        defaultValue={opportunity?.topics.join(", ")} maxLength={1500} /></FormField>
      <FormField label="FR-08 benchmark codes (comma separated)"><input className={fieldClass} name="role_codes"
        defaultValue={opportunity?.role_codes.join(", ")} maxLength={1500} /></FormField>
    </div>
    <FormField label="Eligibility"><textarea className={fieldClass} name="eligibility"
      defaultValue={opportunity?.eligibility} required maxLength={1000} rows={3} /></FormField>
    <p className="text-sm text-muted">Use the published registration times with an explicit time zone. Leave the opening time blank only if registration is already open, has closed, or you are saving an unverified draft.</p>
    <label className="flex items-start gap-2 text-sm">
      <input className="mt-1" type="checkbox" name="closed_early" defaultChecked={opportunity?.closed_early} />
      The organizer has closed registration early
    </label>
    <label className="flex items-start gap-2 text-sm">
      <input className="mt-1" type="checkbox" name="verified" />
      I checked the official source, registration link, eligibility, mode and registration dates. Publish as verified.
    </label>
    <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Save opportunity"}</Button>
    {error && <Notice tone="danger">{error}</Notice>}
    {saved && <Notice tone="success">Opportunity saved.</Notice>}
  </form>;
}
