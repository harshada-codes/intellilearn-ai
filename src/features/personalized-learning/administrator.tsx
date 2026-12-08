"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, FormField, Notice, ReadError, Skeleton, fieldClass } from "@/components/ui/primitives";
import { Field } from "@/features/academics/controls";
import { RecordPicker } from "@/features/institution/controls";
import { targetTime } from "@/features/weak-areas/model";
import { useLearningMutation, useLearningRead } from "./client";
import { learningApi, resourceTypes, type AdminResource, type PageList } from "./model";

const endpoint = learningApi + "/admin/resources";
type Edit = { action: "create" } | { action: "replace" | "retire"; resource: AdminResource };

function ResourceForm({ subject, edit, cancel, saved }: { subject: string; edit: Edit; cancel: () => void; saved: () => void }) {
  const { pending, error, save } = useLearningMutation();
  const resource = edit.action === "create" ? undefined : edit.resource;
  const title = { create: "Add verified resource", replace: "Replace resource", retire: "Retire resource" }[edit.action];
  const [location, setLocation] = useState(resource?.reference ? "reference" : "url");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const target = resource
      ? { resourceId: resource.id, expectedRevision: resource.revision, reason: form.get("reason") }
      : { subjectId: subject };
    const details = edit.action === "retire" ? {} : {
      title: form.get("title"), type: form.get("type"), [location]: form.get(location),
      applicabilityReference: form.get("applicabilityReference"),
    };
    if (await save(endpoint, "POST", {
      action: edit.action, verified: form.has("verified"), sourceReference: form.get("sourceReference"), ...target, ...details,
    })) saved();
  }

  return <Card title={title}>
    {resource && <p className="break-words text-sm text-muted">{resource.title}</p>}
    <p className="text-sm text-muted">Use references suitable for the catalog. Leave out personal details and private access links.</p>
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="sr-only">Resource verification</legend>
        {edit.action !== "retire" && <>
          <Field name="title" label="Resource title" initial={resource?.title} />
          <FormField label="Resource type">
            <select name="type" className={fieldClass} defaultValue={resource?.type ?? ""} required>
              <option value="">Choose type</option>
              {Object.entries(resourceTypes).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </FormField>
          <FormField label="Location type">
            <select className={fieldClass} value={location} onChange={(event) => setLocation(event.target.value)}>
              <option value="url">Public HTTPS link</option><option value="reference">Offline reference</option>
            </select>
          </FormField>
          {location === "url" ? <Field key="url" name="url" label="Verified HTTPS URL" type="url" initial={resource?.url ?? undefined} maxLength={1000} /> :
            <Field key="reference" name="reference" label="Verified resource reference" initial={resource?.reference ?? undefined} />}
          <Field name="applicabilityReference" label="Syllabus or subject applicability reference" initial={resource?.applicabilityReference} />
        </>}
        <Field name="sourceReference" label="Verification source or publisher" initial={resource?.sourceReference} />
        {resource && <Field name="reason" label="Reason for change" />}
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="verified" className="mt-1" required />
          <span>{edit.action === "retire" ? "I verified the reason for retirement." :
            "I verified the source, Student access and applicability to this subject."}</span>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" variant="primary">{pending ? "Saving…" : title}</Button>
          <Button onClick={cancel}>Cancel</Button>
        </div>
      </fieldset>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  </Card>;
}

function SubjectCatalog({ subject }: { subject: string }) {
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState<string>();
  const [edit, setEdit] = useState<Edit>();
  const [notice, setNotice] = useState("");
  const catalog = useLearningRead<PageList<AdminResource>>(
    endpoint + "?subjectId=" + subject + (cursor ? "&cursor=" + cursor : ""), revision,
  );
  return <>
    {notice && <Notice tone="success">{notice}</Notice>}
    {catalog.loading && <Skeleton label="Loading learning resources…" />}
    {catalog.error && <ReadError message={catalog.error} retry={<Button onClick={catalog.retry}>Retry</Button>} />}
    {catalog.data && <Card title="Subject catalog">
      {!edit && <Button variant="primary" onClick={() => setEdit({ action: "create" })}>Add verified resource</Button>}
      {catalog.data.items.length === 0 && <EmptyState>No verified resources are recorded for this subject.</EmptyState>}
      <ul className="divide-y divide-line">
        {catalog.data.items.map((resource) => <li key={resource.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words font-semibold">{resource.title}</h3>
            <Badge tone={resource.retiredAt ? "neutral" : "success"}>{resource.retiredAt ? "Retired" : "Verified and available"}</Badge>
          </div>
          <p className="break-all text-sm">{resource.url ?? resource.reference}</p>
          <p className="break-words text-sm text-muted">{resourceTypes[resource.type]} · {resource.sourceReference} · Verified {targetTime(resource.verifiedAt)}</p>
          <p className="break-words text-sm text-muted">Applicability: {resource.applicabilityReference}</p>
          {!resource.retiredAt && !edit && <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEdit({ action: "replace", resource })}>Replace</Button>
            <Button onClick={() => setEdit({ action: "retire", resource })}>Retire</Button>
          </div>}
        </li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        {cursor && <Button onClick={() => setCursor(undefined)}>Newest resources</Button>}
        {catalog.data.nextCursor && <Button onClick={() => setCursor(catalog.data?.nextCursor ?? undefined)}>Older resources</Button>}
      </div>
    </Card>}
    {edit && <ResourceForm subject={subject} edit={edit} cancel={() => setEdit(undefined)} saved={() => {
      setEdit(undefined);
      setCursor(undefined);
      setNotice("Resource catalog updated.");
      setRevision((value) => value + 1);
    }} />}
  </>;
}

export function AdministratorLearning() {
  const [subject, setSubject] = useState("");
  return <>
    <Card title="Choose a subject">
      <RecordPicker resource="subjects" label="Subject" searchLabel="Search subject code" onSelect={setSubject} required />
    </Card>
    {subject && <SubjectCatalog key={subject} subject={subject} />}
  </>;
}
