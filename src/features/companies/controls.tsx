"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, fieldClass, FormField, Notice } from "@/components/ui/primitives";
import { updateOpportunity } from "@/features/hackathons/controls";
import type { ManagedCompany } from "./model";
import { companyManageApi } from "./paths";

export function CompanyEditor({ company }: { company?: ManagedCompany }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  const editable = !company || company.status === "draft" || company.status === "withdrawn";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const input = new FormData(form, submitter);
    const action = input.get("action") ?? "save";
    const fields = action === "save" ? Object.fromEntries(input)
      : action === "verify" ? { source_confirmed: input.get("source_confirmed") === "on" } : {};
    setPending(true);
    setFeedback(undefined);
    try {
      await updateOpportunity(companyManageApi, {
        ...fields, action, ...(company ? { id: company.id, revision: company.revision } : {}),
      });
      if (!company) {
        form.reset();
        setFeedback({ error: false, message: "Company draft created." });
      }
      router.refresh();
    } catch (error) {
      setFeedback({ error: true, message: error instanceof Error ? error.message : "The change could not be saved." });
    } finally {
      setPending(false);
    }
  }

  const feedbackNotice = feedback && <Notice tone={feedback.error ? "danger" : "success"}>{feedback.message}</Notice>;
  return <div className="space-y-3">
    {editable && <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Company name"><input className={fieldClass} name="name" required maxLength={200} defaultValue={company?.name} /></FormField>
        <FormField label="Industry domains, separated by commas"><input className={fieldClass} name="domains" required maxLength={1500} defaultValue={company?.domains.join(", ")} /></FormField>
      </div>
      <FormField label="Company overview"><textarea className={fieldClass} name="summary" required maxLength={1500} rows={2} defaultValue={company?.summary} /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Official website"><input className={fieldClass} type="url" name="website_url" required maxLength={2048} defaultValue={company?.website_url} /></FormField>
        <FormField label="Official careers page"><input className={fieldClass} type="url" name="careers_url" required maxLength={2048} defaultValue={company?.careers_url} /></FormField>
        <FormField label="Official company profile source"><input className={fieldClass} type="url" name="profile_source_url" required maxLength={2048} defaultValue={company?.profile_source_url} /></FormField>
      </div>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Documented hiring process (optional)</legend>
        <p className="text-sm text-muted">Complete all three fields if the employer publishes a process for the role or program.</p>
        <FormField label="Role or program scope"><input className={fieldClass} name="hiring_scope" maxLength={200} defaultValue={company?.hiring_scope ?? ""} /></FormField>
        <FormField label="Documented recruitment process"><textarea className={fieldClass} name="hiring_process" rows={2} maxLength={1500} defaultValue={company?.hiring_process ?? ""} /></FormField>
        <FormField label="Official hiring source"><input className={fieldClass} type="url" name="hiring_source_url" maxLength={2048} defaultValue={company?.hiring_source_url ?? ""} /></FormField>
      </fieldset>
      <FormField label="Interview practice suggestions"><textarea className={fieldClass} name="preparation" required maxLength={1500} rows={2} defaultValue={company?.preparation} /></FormField>
      <Button disabled={pending} type="submit" variant="primary">Save draft</Button>
    </form>}
    {company && company.status !== "withdrawn" && <form onSubmit={(event) => void submit(event)} className="space-y-2">
      {company.status === "draft" && <>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="source_confirmed" required />
          I checked the company facts, careers link and any recruitment claims against official sources.
        </label>
        <Button disabled={pending} type="submit" name="action" value="verify">Verify sources</Button>
      </>}
      {company.status === "verified" && <div className="flex flex-wrap gap-2">
        <Button disabled={pending} type="submit" name="action" value="publish" variant="primary">Publish profile</Button>
        <Button disabled={pending} type="submit" name="action" value="withdraw">Withdraw verification</Button>
      </div>}
      {company.status === "published" &&
        <Button disabled={pending} type="submit" name="action" value="withdraw">Withdraw profile</Button>}
    </form>}
    {feedbackNotice}
  </div>;
}
