"use client";

import { useEffect, useState } from "react";
import { Button, Card, EmptyState, fieldClass, FormField, Notice, ReadError, Skeleton } from "@/components/ui/primitives";
import { forecastTime, type HistoryEntry, type PredictionStatus, type Registration, type StudentPrediction } from "./model";

const statusText: Record<PredictionStatus, string> = {
  ready: "You can request a forecast for this subject.",
  model_unavailable: "No compatible validated model is available for this subject.",
  insufficient_data: "There are too few eligible released observations for a forecast.",
  incompatible_inputs: "The available records do not match the supported assessment regime.",
  window_not_open: "Forecasts will open at the observation cutoff.",
  window_closed: "The forecast window has closed for this subject.",
  snapshot_changed: "An academic observation used at the cutoff was corrected or withdrawn. This snapshot is no longer eligible.",
};

function ForecastHistory({ history }: { history: HistoryEntry[] }) {
  if (!history.length) return <EmptyState>No forecasts have been saved for this subject.</EmptyState>;
  return <ul className="divide-y divide-line">
    {history.map((entry) => <li key={entry.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
      <p className="font-semibold">{entry.estimate === null ? "Superseded forecast" :
        `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(entry.estimate)}% estimated final subject mark`}</p>
      <p className="text-sm text-muted">Model {entry.version} · Created {forecastTime(entry.created_at)} · Cutoff {forecastTime(entry.cutoff)}</p>
      {entry.factors && <ul className="grid gap-1 text-sm text-muted">
        <li>{entry.factors.scoredMarks} scored assessments · {entry.factors.absentMarks} absent · {entry.factors.unavailableMarks} unavailable · {entry.factors.missingMarks} without an eligible observation</li>
        {entry.factors.expectedSessions > 0 && <li>{entry.factors.attendedSessions} of {entry.factors.expectedSessions} observed sessions attended across {entry.factors.attendanceObservedDays} recorded days</li>}
        {entry.factors.expectedSessions === 0 && entry.factors.attendanceNoSessionsDays > 0 && <li>No sessions expected on the recorded attendance days</li>}
        {entry.factors.priorResultUsed && <li>Verified prior semester grade included</li>}
      </ul>}
    </li>)}
  </ul>;
}

function SubjectForecast({ registration }: { registration: Registration }) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<StudentPrediction>();
  const [message, setMessage] = useState("");
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const result = await fetch(`/api/predictions?registrationId=${registration.id}`, { signal: abort.signal, cache: "no-store" });
        const body = await result.json();
        if (!result.ok) throw new Error(body.error?.message ?? "Prediction information is unavailable.");
        setData(body.data);
      } catch (error) {
        if (!abort.signal.aborted) setMessage(error instanceof Error ? error.message : "Prediction information is unavailable.");
      }
    }
    void load();
    return () => abort.abort();
  }, [registration.id, attempt]);

  async function requestForecast() {
    setMessage("");
    setRequesting(true);
    try {
      const result = await fetch("/api/predictions", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationId: registration.id, requestId: crypto.randomUUID() }) });
      const body = await result.json();
      if (body.error?.code === "model_unavailable") {
        setData((previous) => previous && { ...previous, status: "model_unavailable", modelAvailable: false });
      } else if (result.ok) {
        setData(body.data);
      } else {
        throw new Error(body.error?.message ?? "The forecast is temporarily unavailable.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The forecast is temporarily unavailable.");
    } finally {
      setRequesting(false);
    }
  }

  function refresh() {
    setMessage("");
    setData(undefined);
    setAttempt(attempt + 1);
  }

  return <>
    <Card title={`${registration.code} · ${registration.name}`}>
      <p className="text-sm text-muted">Target is the subject’s first official final mark on a 0–100 scale. A forecast is an estimate based on eligible records at the cutoff. It can differ from the official result.</p>
      {!data && !message && <Skeleton label="Checking prediction availability…" />}
      {message && <ReadError message={message} retry={<Button onClick={refresh}>Check availability</Button>} />}
      {data && <>
        <Notice>{statusText[data.status]}</Notice>
        {!data.modelAvailable && data.status !== "model_unavailable" && <p className="text-sm text-muted">{statusText.model_unavailable}</p>}
        {data.cutoff && <p className="text-sm text-muted">Observation cutoff {forecastTime(data.cutoff)}</p>}
        {data.status === "ready" && <Button variant="primary" disabled={requesting} onClick={requestForecast}>
          {requesting ? "Requesting forecast…" : "Request forecast"}
        </Button>}
      </>}
    </Card>
    {data && <Card title="Forecast history"><ForecastHistory history={data.history} /></Card>}
  </>;
}

export function StudentForecasts({ subjects }: { subjects: Registration[] }) {
  const [selected, setSelected] = useState(subjects[0]?.id ?? "");
  const registration = subjects.find(({ id }) => selected === id);
  if (!registration) return <Card title="Prediction availability"><EmptyState>No eligible subject registrations are available.</EmptyState></Card>;
  return <>
    <FormField label="Subject">
      <select className={fieldClass} value={selected} onChange={(event) => setSelected(event.target.value)}>
        {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}
      </select>
    </FormField>
    <SubjectForecast key={registration.id} registration={registration} />
  </>;
}
