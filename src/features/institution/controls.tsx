"use client";

import { useEffect, useState } from "react";
import type { AdminItem, AdminList, List } from "./model";

export const fieldStyle = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700";
export const buttonStyle = "rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-55";
export const primaryStyle = buttonStyle + " bg-indigo-700 text-white hover:bg-indigo-800";

export type Option = { id: string; label: string; disabled?: boolean };

function option(row: AdminItem, allowEnded: boolean): Option {
  if ("fullName" in row) return { id: row.id, label: row.fullName + " · " + row.id.slice(0, 8) };
  if ("startsOn" in row) return { id: row.id, label: row.name, disabled: !allowEnded && row.status === "ended" };
  if ("label" in row) return { id: row.id, label: row.label + " · " + row.branch.code + " · Semester " + row.semester.number };
  if ("code" in row) return { id: row.id, label: row.code + " · " + row.name };
  return { id: row.id, label: row.id };
}

export function SelectField({
  label, name, choices, initial, required = false, onSelect,
}: {
  label: string;
  name?: string;
  choices: Option[];
  initial?: string;
  required?: boolean;
  onSelect?: (value: string) => void;
}) {
  return (
    <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>{label}</span>
      <select className={fieldStyle} name={name} defaultValue={initial ?? ""} required={required}
        onChange={(event) => onSelect?.(event.currentTarget.value)}>
        <option value="">{required ? "Choose " + label.toLowerCase() : "All"}</option>
        {choices.map((choice) => <option value={choice.id} key={choice.id} disabled={choice.disabled}>{choice.label}</option>)}
      </select>
    </label>
  );
}

export function RecordPicker({
  resource, label, searchLabel, name, scope = "", required = false, allowEnded = false, initial, onSelect,
}: {
  resource: AdminList;
  label: string;
  searchLabel: string;
  name?: string;
  scope?: string;
  required?: boolean;
  allowEnded?: boolean;
  initial?: Option;
  onSelect?: (value: string) => void;
}) {
  const [q, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [selection, setSelection] = useState<Option | undefined>(initial);
  const [result, setResult] = useState<{ key: string; data?: List<AdminItem>; error?: string }>();
  const params = new URLSearchParams(scope);
  if (q.trim()) params.set("q", q.trim());
  if (offset) params.set("offset", String(offset));
  const path = "/api/institution/admin/" + resource + "?" + params;
  const key = path + "#" + retry;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error?.message ?? "The choices could not be loaded.");
        setResult({ key, data: payload.data as List<AdminItem> });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, error: error instanceof Error ? error.message : "The choices could not be loaded." });
        }
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, path]);

  const current = result?.key === key ? result : undefined;
  const choices = current?.data?.items.map((row) => option(row, allowEnded)) ?? [];
  if (selection && !choices.some(({ id }) => id === selection.id)) choices.unshift(selection);
  return (
    <div className="min-w-0 space-y-2">
      <label className="block space-y-1 text-sm font-medium">
        <span>{searchLabel}</span>
        <input type="search" className={fieldStyle} maxLength={100} value={q}
          onChange={(event) => { setQuery(event.currentTarget.value); setOffset(0); }}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        <span>{label}</span>
        <select className={fieldStyle} name={name} value={selection?.id ?? ""} required={required}
          onChange={(event) => {
            const id = event.currentTarget.value;
            setSelection(choices.find((choice) => choice.id === id));
            onSelect?.(id);
          }}>
          <option value="">{required ? "Choose " + label.toLowerCase() : "All"}</option>
          {choices.map((choice) => <option key={choice.id} value={choice.id} disabled={choice.disabled}>{choice.label}</option>)}
        </select>
      </label>
      {!current && <p role="status" className="text-xs text-slate-600">Loading choices…</p>}
      {current?.error && <p role="alert" className="text-sm text-red-800">{current.error} <button type="button" className="font-semibold underline" onClick={() => setRetry(retry + 1)}>Retry</button></p>}
      {current?.data?.items.length === 0 && <p role="status" className="text-xs text-slate-600">No matching records.</p>}
      {(offset > 0 || current?.data?.nextOffset != null) && (
        <div className="flex gap-2">
          {offset > 0 && <button type="button" className={buttonStyle} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous {label.toLowerCase()} choices</button>}
          {current?.data?.nextOffset != null &&
            <button type="button" className={buttonStyle} onClick={() => setOffset(current.data!.nextOffset!)}>More {label.toLowerCase()} choices</button>}
        </div>
      )}
    </div>
  );
}
