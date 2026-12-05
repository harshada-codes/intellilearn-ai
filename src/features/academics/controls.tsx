"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { buttonStyle, fieldStyle, primaryStyle } from "@/features/institution/controls";
import { academicPath, type AcademicAction, type AcademicList, type AcademicResource, type AcademicRole, type AcademicRow } from "./model";

export const panel = "space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
export const muted = "text-sm text-slate-700";

export function value(row: AcademicRow, key: string) {
  return String(row[key] ?? "");
}

export function placementLabel(row: AcademicRow) {
  return [row.session, row.branch, "Semester " + row.semester, "Division " + row.label].join(" · ");
}

function useAcademicData<T>(role: AcademicRole, resource: AcademicResource, scope: string | undefined, revision: number, offset = 0, q = "") {
  const params = new URLSearchParams();
  if (scope) params.set("scope", scope);
  if (offset) params.set("offset", String(offset));
  if (q) params.set("q", q);
  const path = academicPath(role, resource) + "?" + params;
  const [retry, setRetry] = useState(0);
  const key = path + "#" + revision + "." + retry;
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error?.message ?? "Academic records could not be loaded.");
        if (!controller.signal.aborted) setResult({ key, data: payload.data as T });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, error: error instanceof Error ? error.message : "Academic records could not be loaded." });
        }
      }
    }, q ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, path, q]);
  return { result: result?.key === key ? result : undefined, retry: () => setRetry(retry + 1) };
}

function Feedback({ waiting, error, retry }: { waiting: boolean; error?: string; retry: () => void }) {
  if (waiting) return <p role="status" className={muted}>Loading academic information…</p>;
  if (error) return <p role="alert" className="text-sm text-red-800">{error} <button type="button" className="font-semibold underline" onClick={retry}>Retry</button></p>;
  return null;
}

export function AcademicProfile({ revision, children }: { revision: number; children: (row: AcademicRow) => ReactNode }) {
  const { result, retry } = useAcademicData<AcademicRow>("student", "profile", undefined, revision);
  return result?.data ? children(result.data) : <Feedback waiting={!result} error={result?.error} retry={retry} />;
}

type Collection = { role: AcademicRole; resource: AcademicResource; scope?: string; revision: number };
function PageButtons({ offset, next, onChange }: { offset: number; next: number | null | undefined; onChange: (offset: number) => void }) {
  if (!offset && next == null) return null;
  return <div className="flex flex-wrap gap-2">
    {offset > 0 && <button type="button" className={buttonStyle} onClick={() => onChange(Math.max(0, offset - 25))}>Previous</button>}
    {next != null && <button type="button" className={buttonStyle} onClick={() => onChange(next)}>More</button>}
  </div>;
}

export function CollectionView({ role, resource, scope, revision, empty, children }: Collection & {
  empty: string; children: (rows: AcademicRow[]) => ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const { result, retry } = useAcademicData<AcademicList>(role, resource, scope, revision, offset);
  return <div className="space-y-3">
    <Feedback waiting={!result} error={result?.error} retry={retry} />
    {result?.data?.items.length ? children(result.data.items) : result?.data && <p className={muted}>{empty}</p>}
    <PageButtons offset={offset} next={result?.data?.nextOffset} onChange={setOffset} />
  </div>;
}

export function AcademicPicker({ role, resource, scope, revision, label, name, describe, search = false, allowed, onSelect }: Collection & {
  label: string; name?: string; describe: (row: AcademicRow) => string; search?: boolean;
  allowed?: (row: AcademicRow) => boolean; onSelect?: (row?: AcademicRow) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [q, setQuery] = useState("");
  const [selection, setSelection] = useState<AcademicRow>();
  const { result, retry } = useAcademicData<AcademicList>(role, resource, scope, revision, offset, q.trim());
  const options = result?.data?.items.filter((row) => allowed?.(row) ?? true) ?? [];
  if (selection && !options.some((row) => row.id === selection.id)) options.unshift(selection);
  return <div className="min-w-0 space-y-2">
    {search && <label className="block space-y-1 text-sm font-medium">
      <span>Search {label.toLowerCase()}</span>
      <input className={fieldStyle} type="search" maxLength={100} value={q}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
        onChange={(event) => { setQuery(event.target.value); setOffset(0); }} />
    </label>}
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <select className={fieldStyle} name={name} required={Boolean(name)} value={value(selection ?? {}, "id")}
        onChange={(event) => {
          const selected = options.find((row) => row.id === event.target.value);
          setSelection(selected);
          onSelect?.(selected);
        }}>
        <option value="">Choose {label.toLowerCase()}</option>
        {options.map((row) => <option key={value(row, "id")} value={value(row, "id")}>{describe(row)}</option>)}
      </select>
    </label>
    <Feedback waiting={!result} error={result?.error} retry={retry} />
    {result?.data && options.length === 0 && <p className={muted}>No matching options.</p>}
    <PageButtons offset={offset} next={result?.data?.nextOffset} onChange={setOffset} />
  </div>;
}

export function Field({ name, label, initial, type = "text", required = true, maxLength = 200 }: {
  name: string; label: string; initial?: string; type?: string; required?: boolean; maxLength?: number;
}) {
  return <label className="block space-y-1 text-sm font-medium">
    <span>{label}</span>
    <input className={fieldStyle} name={name} type={type} required={required} defaultValue={initial}
      min={type === "number" ? 0 : undefined} max={type === "number" ? 2147483647 : undefined}
      maxLength={maxLength} autoComplete="off" />
  </label>;
}

export function Select({ name, label, initial, options }: {
  name: string; label: string; initial?: string; options: readonly (readonly [string, string])[];
}) {
  return <label className="block space-y-1 text-sm font-medium">
    <span>{label}</span>
    <select className={fieldStyle} name={name} required defaultValue={initial ?? ""}>
      <option value="">Choose {label.toLowerCase()}</option>
      {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}

export function AcademicForm({ role, action, label, toBody, onSaved, children, official = true, reason = false }: {
  role: AcademicRole; action: AcademicAction; label: string; toBody: (fields: FormData) => Record<string, unknown>;
  onSaved: () => void; children?: ReactNode; official?: boolean; reason?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();
  const request = useRef<{ payload: string; id: string } | undefined>(undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setNotice(undefined);
    try {
      const body = toBody(form);
      if (official) {
        body.sourceReference = form.get("sourceReference");
        body.verified = form.get("verified") === "on";
        if (reason) body.reason = form.get("reason");
        const payload = JSON.stringify(body);
        if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
        body.requestId = request.current.id;
      }
      const response = await fetch(academicPath(role, action), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "The change could not be saved.");
      request.current = undefined;
      setNotice({ error: false, message: "Saved." });
      onSaved();
    } catch (error) {
      setNotice({ error: true, message: error instanceof Error ? error.message : "The change could not be saved." });
    } finally {
      setPending(false);
    }
  }

  return <form className="space-y-3" onSubmit={submit}>
    <fieldset disabled={pending} className="space-y-3">
      {children}
      {official && <>
        <Field name="sourceReference" label="Institutional source reference" />
        {reason && <Field name="reason" label="Reason for change" />}
        <label className="flex items-start gap-2 text-sm">
          <input className="mt-1" type="checkbox" name="verified" required />
          <span>I verified this change against the institutional source.</span>
        </label>
      </>}
      <button className={primaryStyle} type="submit">{pending ? "Saving…" : label}</button>
    </fieldset>
    {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-red-800" : "text-sm text-emerald-800"}>{notice.message}</p>}
  </form>;
}

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return <details className="rounded-lg border border-slate-200 px-3 py-2">
    <summary className="cursor-pointer text-sm font-semibold text-indigo-950">{label}</summary>
    <div className="pt-3">{children}</div>
  </details>;
}

export function formValues(form: FormData, ...names: string[]) {
  return Object.fromEntries(names.map((name) => [name, form.get(name)]));
}
