"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, fieldClass, FormField, Notice } from "@/components/ui/primitives";
import { updateOpportunity } from "@/features/hackathons/controls";
import { applicationStates, internshipAdminApi, workModes, type ManagedInternship } from "./model";

const fields = [
  { name: "title", label: "Internship title", maxLength: 200, required: true },
  { name: "company", label: "Employer", maxLength: 200, required: true },
  { name: "domain", label: "Domain", maxLength: 80, required: true },
  { name: "location", label: "Location", maxLength: 200 },
  { name: "duration", label: "Duration", maxLength: 100 },
  { name: "application_url", label: "Official application URL", maxLength: 2048, type: "url" },
  { name: "source_url", label: "Official listing source URL", maxLength: 2048, type: "url", required: true },
  { name: "stipend", label: "Published stipend details", maxLength: 200 },
  { name: "stipend_source_url", label: "Official stipend source URL", maxLength: 2048, type: "url" },
] as const;

const listFields = [
  ["required_skills", "Published required skills (comma separated)"],
  ["topics", "Focus areas (comma separated)"],
  ["role_codes", "FR-08 benchmark codes (comma separated)"],
] as const;

export function InternshipForm({ listing }: { listing?: ManagedInternship }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  async function save(input: Record<string, unknown>, message: string, form?: HTMLFormElement) {
    setPending(true);
    setFeedback("");
    setError("");
    try {
      await updateOpportunity(internshipAdminApi, {
        ...input, ...(listing ? { id: listing.id, revision: listing.revision } : {}),
      });
      if (!listing) form?.reset();
      setFeedback(message);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The internship could not be saved.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    await save({
      ...Object.fromEntries(fields),
      verified: fields.has("verified"),
      stipend_verified: fields.has("stipend_verified"),
    }, "Internship saved.", form);
  }

  const deadline = listing?.deadline_on ?? listing?.deadline_at?.replace(/\+00:00$/, "Z");
  return <form className="space-y-4" onSubmit={submit}>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(({ name, label, ...props }) => <FormField label={label} key={name}>
        <input className={fieldClass} name={name} defaultValue={listing?.[name] ?? ""} {...props} />
      </FormField>)}
      <FormField label="Work mode"><select className={fieldClass} name="mode" defaultValue={listing?.mode ?? ""}>
        <option value="">Unspecified</option>
        {Object.entries(workModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></FormField>
      <FormField label="Application status">
        <select className={fieldClass} name="application_state" defaultValue={listing?.application_state ?? "unknown"}>
          {Object.entries(applicationStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </FormField>
      <FormField label="Application deadline">
        <input className={fieldClass} name="deadline" defaultValue={deadline} maxLength={25} placeholder="YYYY-MM-DD" />
      </FormField>
      {listFields.map(([name, label]) => <FormField label={label} key={name}>
        <input className={fieldClass} name={name} defaultValue={listing?.[name].join(", ")} maxLength={1500} />
      </FormField>)}
    </div>
    <FormField label="Eligibility">
      <textarea className={fieldClass} name="eligibility" defaultValue={listing?.eligibility ?? ""} maxLength={1000} rows={3} />
    </FormField>
    <p className="text-sm text-muted">Enter the published deadline as a date or an ISO timestamp with its official offset. Leave unpublished details blank.</p>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="stipend_verified" /> I verified the stipend details against their official source.
    </label>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="verified" /> I checked the official listing and the details entered here. Publish as verified.
    </label>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" variant="primary" disabled={pending}>Save internship</Button>
      {listing?.verified_at && <Button type="button" disabled={pending}
        onClick={() => void save({ withdraw: true }, "Verification withdrawn.")}>Withdraw verification</Button>}
    </div>
    {error && <Notice tone="danger">{error}</Notice>}
    {feedback && <Notice tone="success">{feedback}</Notice>}
  </form>;
}
