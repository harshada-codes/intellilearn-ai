"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, FormField, Notice, ReadError, Skeleton, fieldClass } from "@/components/ui/primitives";
import { AcademicPicker, Field, placementLabel, value } from "@/features/academics/controls";
import type { AcademicRow } from "@/features/academics/model";
import { targetKinds, targetTime, type TargetVersion } from "./model";

const endpoint = "/api/weak-areas/targets";
type Scope = { divisionId: string; subjectId: string };
type Edit = { action: "create" } | { action: "replace" | "retire"; version: TargetVersion };

function TargetForm({ scope, edit, onSaved, onCancel }: { scope: Scope; edit: Edit; onSaved: () => void; onCancel: () => void }) {
  const [assessment, setAssessment] = useState<AcademicRow>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ id: string; payload: string }>(undefined);
  const version = edit.action === "create" ? undefined : edit.version;
  const title = { create: "Configure target", replace: "Replace target", retire: "Retire target" }[edit.action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (edit.action !== "retire" && !assessment)) return;
    const fields = new FormData(event.currentTarget);
    const body = {
      action: edit.action,
      ...(version ? { targetId: version.id, expectedRevision: version.revision, reason: fields.get("reason") } : scope),
      ...(edit.action === "retire" ? {} : {
        assessmentId: assessment?.id, assessmentRevision: Number(assessment?.revision),
        targetKind: fields.get("targetKind"), targetPercent: fields.get("targetPercent"),
        effectiveFrom: fields.get("effectiveFrom") || null,
      }),
      sourceReference: fields.get("sourceReference"),
      verified: fields.has("verified"),
    };
    const payload = JSON.stringify(body);
    if (request.current?.payload !== payload) request.current = { id: crypto.randomUUID(), payload };
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, requestId: request.current.id }) });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error?.message ?? "The target could not be saved.");
        return;
      }
      onSaved();
    } catch {
      setError("The target could not be saved. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <Card title={title}>
    {version && <p className="text-sm text-muted">Version {version.version} · {version.assessmentTitle} · {version.targetPercent}%</p>}
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {edit.action !== "retire" && <>
          <AcademicPicker role="administrator" resource="assessments" scope={scope.divisionId} revision={0}
            label="Benchmark assessment" name="benchmark" onSelect={setAssessment}
            allowed={(row) => row.subject_id === scope.subjectId && !row.voided_at}
            describe={(row) => [row.title, row.assessed_on, row.maximum_marks + " marks"].join(" · ")} />
          <FormField label="Target type">
            <select name="targetKind" className={fieldClass} required defaultValue={version?.targetKind ?? ""}>
              <option value="">Choose target type</option>
              {Object.entries(targetKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
            </select>
          </FormField>
          <FormField label="Target percentage">
            <input className={fieldClass} name="targetPercent" type="number" min="0" max="100" step="0.01"
              required defaultValue={version?.targetPercent} />
          </FormField>
          <Field name="effectiveFrom" label="Effective date and time (IST, optional)" type="datetime-local" required={false} />
          <p className="text-sm text-muted sm:col-span-2">Leave the effective time blank to start immediately. Verify that the target applies to the selected assessment and marks scale.</p>
        </>}
        <Field name="sourceReference" label="Verification source reference" />
        {edit.action !== "create" && <Field name="reason" label="Reason for change" />}
        {edit.action === "retire" && <p className="text-sm text-muted sm:col-span-2">Retirement ends this version’s use immediately. A scheduled version is cancelled.</p>}
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input className="mt-1" type="checkbox" name="verified" required />
          <span>I verified the assessment, target or change against the cited source.</span>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button variant="primary" type="submit">{pending ? "Saving…" : title}</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  </Card>;
}

function OfferingTargets({ divisionId, subjectId }: Scope) {
  const [refresh, setRefresh] = useState(0);
  const [edit, setEdit] = useState<Edit>();
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState<{ refresh: number; versions?: TargetVersion[]; error?: string }>();
  const current = loaded?.refresh === refresh ? loaded : undefined;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ divisionId, subjectId });
    async function load() {
      try {
        const response = await fetch(endpoint + "?" + params, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) setLoaded({ refresh, versions: result.data });
        else setLoaded({ refresh, error: result.error?.message ?? "Targets could not be loaded." });
      } catch {
        if (!controller.signal.aborted) setLoaded({ refresh, error: "Targets could not be loaded." });
      }
    }
    void load();
    return () => controller.abort();
  }, [divisionId, subjectId, refresh]);

  function choose(value: Edit) {
    setSaved(false);
    setEdit(value);
  }

  return <>
    {saved && <Notice tone="success">Target configuration saved.</Notice>}
    {!current && <Skeleton label="Loading target versions…" />}
    {current?.error && <ReadError message={current.error} retry={<Button onClick={() => setRefresh(refresh + 1)}>Retry</Button>} />}
    {current?.versions && <Card title="Target versions">
      {current.versions.length === 0 && <EmptyState>No target versions are configured for this offering.</EmptyState>}
      {current.versions.length > 0 && <ul className="divide-y divide-line">
        {current.versions.map((version) => <li key={version.id} className="space-y-2 py-3">
          <p className="font-medium">{version.assessmentTitle} · {version.targetPercent}% <Badge>{version.state}</Badge></p>
          <p className="break-words text-sm text-muted">{targetKinds[version.targetKind]} · Version {version.version} · {version.sourceReference}</p>
          <p className="text-sm text-muted">{targetTime(version.effectiveFrom)} to {targetTime(version.effectiveUntil)}</p>
          {!version.benchmarkAvailable && <p className="text-sm text-attention">The configured benchmark revision is unavailable.</p>}
          {(version.state === "current" || version.state === "scheduled") && !edit &&
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => choose({ action: "replace", version })}>Replace version {version.version}</Button>
              <Button onClick={() => choose({ action: "retire", version })}>Retire version {version.version}</Button>
            </div>}
        </li>)}
      </ul>}
      {!edit && !current.versions.some(({ state }) => state === "current" || state === "scheduled") &&
        <Button onClick={() => choose({ action: "create" })}>Configure target</Button>}
    </Card>}
    {edit && <TargetForm scope={{ divisionId, subjectId }} edit={edit} onCancel={() => setEdit(undefined)}
      onSaved={() => { setEdit(undefined); setSaved(true); setRefresh(refresh + 1); }} />}
  </>;
}

export function TargetAdministration() {
  const [divisionId, setDivisionId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  return <>
    <Card title="Academic offering">
      <div className="grid gap-3 sm:grid-cols-2">
        <AcademicPicker role="administrator" resource="divisions" revision={0} label="Division" search
          describe={placementLabel} onSelect={(row) => { setDivisionId(value(row ?? {}, "id")); setSubjectId(""); }} />
        {divisionId && <AcademicPicker key={divisionId} role="administrator" resource="subjects" scope={divisionId}
          revision={0} label="Subject" describe={(row) => value(row, "code") + " · " + value(row, "name")}
          onSelect={(row) => setSubjectId(value(row ?? {}, "id"))} />}
      </div>
    </Card>
    {divisionId && subjectId && <OfferingTargets key={divisionId + ":" + subjectId} divisionId={divisionId} subjectId={subjectId} />}
  </>;
}
