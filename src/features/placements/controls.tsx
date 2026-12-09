"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, fieldClass, FormField, Notice } from "@/components/ui/primitives";
import { updateOpportunity } from "@/features/hackathons/controls";
import { applicationStates } from "@/features/internships/model";
import { placementManageApi, type ManagedPlacement } from "./model";

const fields = [
  { name: "title", label: "Job role", maxLength: 200, required: true },
  { name: "location", label: "Location", maxLength: 200 },
  { name: "branch_names", label: "Published branches or fields of study", maxLength: 200 },
  { name: "source_url", label: "Official posting URL", type: "url", maxLength: 2048, required: true },
  { name: "application_url", label: "Official application URL", type: "url", maxLength: 2048 },
  { name: "compensation", label: "Published salary or CTC", maxLength: 200 },
  { name: "compensation_source_url", label: "Official compensation source URL", type: "url", maxLength: 2048 },
] as const;

const listFields = [
  ["required_skills", "Published skill areas (comma separated, use | for alternatives)"],
  ["branch_codes", "Exact local branch codes (comma separated)"],
  ["graduation_batches", "Published batch years (comma separated)"],
  ["role_codes", "Related FR-08 benchmark codes (comma separated)"],
] as const;

function usePlacementChange(listing?: ManagedPlacement) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  async function change(data: Record<string, unknown>, message: string, form?: HTMLFormElement) {
    setPending(true);
    setError("");
    setFeedback("");
    try {
      await updateOpportunity(placementManageApi, {
        ...data, ...(listing ? { id: listing.id, revision: listing.revision } : {}),
      });
      form?.reset();
      setFeedback(message);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The placement change could not be saved.");
    } finally {
      setPending(false);
    }
  }
  return { change, pending, error, feedback };
}

export function PlacementForm({ listing, company }: { listing?: ManagedPlacement; company: string | null }) {
  const { change, pending, error, feedback } = usePlacementChange(listing);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void change({ ...Object.fromEntries(data), action: "save", criteria_complete: data.has("criteria_complete") },
      "Placement saved.", listing ? undefined : form);
  }

  return <form className="space-y-4" onSubmit={save}>
    <div className="grid gap-3 sm:grid-cols-2">
      {company ? <p className="text-sm">Company <strong>{company}</strong></p> : <FormField label="Company">
        <input className={fieldClass} name="company" defaultValue={listing?.company} maxLength={200} required />
      </FormField>}
      {fields.map(({ name, label, ...props }) => <FormField label={label} key={name}>
        <input className={fieldClass} name={name} defaultValue={listing?.[name] ?? ""} {...props} />
      </FormField>)}
      <FormField label="Application status">
        <select className={fieldClass} name="application_state" defaultValue={listing?.application_state ?? "unknown"}>
          {Object.entries(applicationStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </FormField>
      <FormField label="Application deadline">
        <input className={fieldClass} name="deadline"
          defaultValue={listing?.deadline_on ?? listing?.deadline_at?.replace(/\+00:00$/, "Z")}
          maxLength={25} placeholder="YYYY-MM-DD or ISO timestamp" />
      </FormField>
      {listFields.map(([name, label]) => <FormField label={label} key={name}>
        <input className={fieldClass} name={name} defaultValue={listing?.[name].join(", ")} maxLength={1500} />
      </FormField>)}
      <FormField label="Minimum CGPA"><input className={fieldClass} name="min_cgpa"
        inputMode="decimal" maxLength={8} defaultValue={listing?.min_cgpa ?? ""} /></FormField>
      <FormField label="Published CGPA scale"><input className={fieldClass} name="cgpa_scale"
        inputMode="decimal" maxLength={8} defaultValue={listing?.cgpa_scale ?? ""} /></FormField>
    </div>
    <FormField label="Published academic eligibility">
      <textarea className={fieldClass} name="academic_eligibility" defaultValue={listing?.academic_eligibility ?? ""}
        maxLength={1000} rows={3} />
    </FormField>
    <p className="text-sm text-muted">
      Leave unpublished details blank. Enter exact branch codes only when the posting explicitly supports a complete mapping
      to COMP, IT, AIDS, MECH, CIVIL or ENTC. For conditions such as related degrees, work experience, or backlogs, use the
      published text and leave the full coverage box unchecked.
    </p>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="criteria_complete" defaultChecked={listing?.criteria_complete} />
      The structured fields capture every published academic requirement, or the source explicitly has none.
    </label>
    <Button type="submit" variant="primary" disabled={pending}>Save placement</Button>
    {error && <Notice tone="danger">{error}</Notice>}
    {feedback && <Notice tone="success">{feedback}</Notice>}
  </form>;
}

export function PlacementWorkflow({ listing, recruiter }: { listing: ManagedPlacement; recruiter: boolean }) {
  const { change, pending, error, feedback } = usePlacementChange(listing);
  const { status } = listing;

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void change({
      action: "verify", source_confirmed: data.has("source_confirmed"),
      compensation_confirmed: data.has("compensation_confirmed"),
    }, "Official source verified.");
  }

  return <div className="space-y-3">
    {recruiter ? status === "draft" && <Button disabled={pending}
      onClick={() => void change({ action: "submit" }, "Submitted for placement review.")}>Submit for review</Button>
      : <>
        {(status === "submitted" || status === "draft") &&
          <form className="space-y-2" onSubmit={verify}>
            <label className="flex items-center gap-2 text-sm">
              <input required type="checkbox" name="source_confirmed" />
              I checked this opening, application link, and eligibility details against the official posting.
            </label>
            {listing.compensation && <label className="flex items-center gap-2 text-sm">
              <input required type="checkbox" name="compensation_confirmed" />
              I checked the salary or CTC against its official source.
            </label>}
            <Button type="submit" disabled={pending}>Verify source</Button>
          </form>}
        {status === "verified" && <Button variant="primary" disabled={pending}
          onClick={() => void change({ action: "publish" }, "Placement published.")}>Publish placement</Button>}
        {["submitted", "verified", "published"].includes(status) && <Button disabled={pending}
          onClick={() => void change({ action: "withdraw" }, "Placement withdrawn.")}>Withdraw placement</Button>}
      </>}
    {error && <Notice tone="danger">{error}</Notice>}
    {feedback && <Notice tone="success">{feedback}</Notice>}
  </div>;
}
