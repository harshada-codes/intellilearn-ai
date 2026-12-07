"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, fieldClass, FormField, Notice, ReadError } from "@/components/ui/primitives";
import { forecastTime, type ModelAdministration } from "./model";

function ManagementForm({ children, label, values }: {
  children?: ReactNode;
  label: string;
  values: (fields: FormData) => Record<string, unknown>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setFeedback(undefined);
    try {
      const body = { ...values(fields), reference: fields.get("reference"), requestId: crypto.randomUUID() };
      const result = await fetch("/api/predictions/models", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body) });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error?.message ?? "This change could not be saved.");
      setFeedback({ error: false, message: "Change saved." });
      router.refresh();
    } catch (error) {
      setFeedback({ error: true, message: error instanceof Error ? error.message : "This change could not be saved." });
    } finally {
      setBusy(false);
    }
  }

  return <form className="grid gap-3" onSubmit={submit}>
    {children}
    <FormField label="Verification reference"><input className={fieldClass} name="reference" maxLength={200} required /></FormField>
    {feedback && (feedback.error ? <ReadError message={feedback.message} /> : <Notice tone="success">{feedback.message}</Notice>)}
    <Button type="submit" className="justify-self-start" disabled={busy}>{busy ? "Saving…" : label}</Button>
  </form>;
}

function WindowEditor({ divisions, subjects }: Pick<ModelAdministration, "divisions" | "subjects">) {
  const [divisionId, setDivisionId] = useState("");
  const division = divisions.find((option) => option.id === divisionId);
  const scopedSubjects = subjects.filter((subject) => subject.branch_id === division?.branch_id && subject.semester_id === division?.semester_id);
  return <ManagementForm label="Save verified window" values={(fields) => {
    let assessmentMap: unknown;
    try {
      assessmentMap = JSON.parse(String(fields.get("assessmentMap")));
    } catch {
      throw new Error("Enter the assessment mapping as valid JSON.");
    }
    const prior = fields.get("priorSgpaScale");
    return {
      action: "window", divisionId: fields.get("divisionId"), subjectId: fields.get("subjectId"),
      cutoff: fields.get("cutoff"), closesAt: fields.get("closesAt"), regime: fields.get("regime"), assessmentMap,
      policy: { minimumScored: Number(fields.get("minimumScored")), useAttendance: fields.get("useAttendance") === "on",
        priorSgpaScale: prior ? Number(prior) : null },
    };
  }}>
    <div className="grid gap-3 md:grid-cols-2">
      <FormField label="Verified division">
        <select className={fieldClass} name="divisionId" value={divisionId} onChange={(event) => setDivisionId(event.target.value)} required>
          <option value="">Select a division</option>
          {divisions.map((option) => <option key={option.id} value={option.id}>
            {option.name} · {option.branch} · Semester {option.semester} · {option.label}
          </option>)}
        </select>
      </FormField>
      <FormField label="Subject">
        <select key={divisionId} className={fieldClass} name="subjectId" required>
          <option value="">Select a subject</option>
          {scopedSubjects.map((option) => <option key={option.id} value={option.id}>{option.code} · {option.name}</option>)}
        </select>
      </FormField>
      <FormField label="Observation cutoff (IST)"><input className={fieldClass} name="cutoff" type="datetime-local" required /></FormField>
      <FormField label="Forecast closing time (IST)"><input className={fieldClass} name="closesAt" type="datetime-local" required /></FormField>
      <FormField label="Assessment regime code"><input className={fieldClass} name="regime" maxLength={64} required /></FormField>
      <FormField label="Minimum scored assessments"><input className={fieldClass} name="minimumScored" type="number" min="1" max="64" required /></FormField>
      <FormField label="Comparable prior SGPA scale (optional)"><input className={fieldClass} name="priorSgpaScale" type="number" min="0.000001" max="10000" step="any" /></FormField>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="useAttendance" defaultChecked /> Include verified attendance</label>
    </div>
    <FormField label="Verified assessment mapping (JSON)">
      <textarea className={fieldClass} name="assessmentMap" rows={4} required />
    </FormField>
    <p className="text-sm text-muted">Map each institution-issued key to its exact FR-02 <code>sourceType</code>, a unique <code>slot</code> and a model <code>kind</code>. Use the approved grading and publication rules for this offering.</p>
  </ManagementForm>;
}

const sourceLabel = { institutional: "Institutional dataset", public_research: "Public research benchmark", software_test: "Software test fixture" };

export function ModelManagement({ data }: { data: ModelAdministration }) {
  return <>
    <Card title="Model versions">
      {!data.models.length && <EmptyState>No models have been staged. Student forecasts are unavailable.</EmptyState>}
      {data.models.map((model) => <details key={model.version} className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer font-medium">{model.version} · {model.code} · {model.regime} <Badge>{model.state}</Badge></summary>
        <div className="grid gap-3 pt-3">
          <p className="text-sm text-muted">{sourceLabel[model.dataset_kind]} · {model.source} · {model.algorithm}</p>
          {model.dataset_kind !== "software_test" && <p className="text-sm">Recorded held-out evaluation across {model.evaluation.evaluatedStudents} students. MAE {model.evaluation.mae.toFixed(2)} pp · RMSE {model.evaluation.rmse.toFixed(2)} pp · Coverage {Math.round(model.evaluation.coverage * 100)}% · {model.evaluation.abstained} abstained</p>}
          {model.state !== "active" && model.dataset_kind === "institutional" && <ManagementForm label="Activate this version"
            values={() => ({ action: "activate", modelVersion: model.version })} />}
          {model.state !== "retired" && <ManagementForm label="Retire this version"
            values={() => ({ action: "retire", modelVersion: model.version })} />}
        </div>
      </details>)}
      <details className="rounded-lg border border-line p-3">
        <summary className="mb-2 cursor-pointer font-medium">Stage a trusted artifact</summary>
        <ManagementForm label="Stage version" values={(fields) => ({ action: "stage", modelVersion: fields.get("modelVersion") })}>
          <FormField label="Artifact version"><input className={fieldClass} name="modelVersion" maxLength={64} required /></FormField>
        </ManagementForm>
      </details>
    </Card>
    <Card title="Verified prediction windows">
      {!data.windows.length && <EmptyState>No verified prediction windows are configured.</EmptyState>}
      {data.windows.map((window) => <details key={window.id} className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer font-medium">{window.code} · {window.session} · Division {window.label}</summary>
        <div className="grid gap-3 pt-3">
          <p className="text-sm text-muted">{window.regime} · Cutoff {forecastTime(window.cutoff)} · Closes {forecastTime(window.closes_at)}</p>
          <ManagementForm label="Retire this window" values={() => ({ action: "window_retire", windowId: window.id })} />
        </div>
      </details>)}
      <details className="rounded-lg border border-line p-3">
        <summary className="mb-2 cursor-pointer font-medium">Configure a verified offering</summary>
        <WindowEditor divisions={data.divisions} subjects={data.subjects} />
      </details>
    </Card>
  </>;
}
