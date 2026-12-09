"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, FormField, Notice, fieldClass } from "@/components/ui/primitives";
import { maxPreferredRoles, maxSkills, skillGapApi, skillGapPath, skillKey, type SkillGapWorkspace } from "./model";

type Analysis = SkillGapWorkspace["analyses"][number];

function Priorities({ title, items, empty }: {
  title: string; items: Analysis["missing"]; empty: string;
}) {
  return <section className="space-y-2">
    <h3 className="font-semibold">{title}</h3>
    {items.length ? <ul className="divide-y divide-line">
      {items.map(({ code, name, resources }) => <li key={code} className="space-y-1 py-2">
        <p className="font-medium">{name}</p>
        {resources.length ? <ul className="space-y-1 text-sm">
          {resources.map(({ title, url, publisher, verifiedOn }) => <li key={url}>
            <a href={url} className="ui-link">{title}</a>
            <span className="text-muted"> · {publisher} · checked {verifiedOn}</span>
          </li>)}
        </ul> : <p className="text-sm text-muted">No verified learning resource is available for this skill.</p>}
      </li>)}
    </ul> : <p className="text-sm text-muted">{empty}</p>}
  </section>;
}

export function StudentSkillGap({ initial }: { initial: SkillGapWorkspace }) {
  const [workspace, setWorkspace] = useState(initial);
  const [skills, setSkills] = useState(initial.skills.join("\n"));
  const [roleCodes, setRoleCodes] = useState(initial.roleCodes.filter((code) => initial.roles.some((role) => role.code === code)));
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean }>();
  const visibleRoles = new Set(workspace.roles.map(({ code }) => code));
  const draftSkills = skills.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  const draftKeys = new Set(draftSkills.map(skillKey));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setSaved(false);
    setError(undefined);
    try {
      const response = await fetch(skillGapApi, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: workspace.revision, skills: draftSkills, roleCodes }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError({ message: payload.error?.message ?? "The skill profile could not be saved.", conflict: response.status === 409 });
        return;
      }
      const updated: SkillGapWorkspace = payload.data;
      setWorkspace(updated);
      setSkills(updated.skills.join("\n"));
      setRoleCodes(updated.roleCodes.filter((code) => updated.roles.some((role) => role.code === code)));
      setSaved(true);
    } catch {
      setError({ message: "The skill profile could not be saved. Try again.", conflict: false });
    } finally {
      setPending(false);
    }
  }

  return <>
    <Card title="Skill profile and preferred roles">
      <form onSubmit={save} className="space-y-4">
        <fieldset disabled={pending} className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <FormField label="Self-reported technical skills">
              <textarea className={fieldClass} value={skills} rows={5} aria-describedby="skill-gap-entry-help"
                onChange={(event) => { setSkills(event.target.value); setSaved(false); }} />
            </FormField>
            <p id="skill-gap-entry-help" className="text-sm text-muted">
              Enter one skill per line, up to {maxSkills}. Use a suggested name to match the role benchmark.
            </p>
            {workspace.revision === 0 && workspace.skills.length > 0 && <p className="text-sm text-muted">
              Your academic profile provided the starting list. Edits here apply to your technical skill profile.
            </p>}
            {workspace.skillSuggestions.length > 0 && <div className="flex flex-wrap gap-2">
              {workspace.skillSuggestions.map((name) => <Button key={name} aria-label={"Add " + name} disabled={draftKeys.has(skillKey(name))}
                onClick={() => { setSkills([...draftSkills, name].join("\n")); setSaved(false); }}>{name}</Button>)}
            </div>}
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Preferred career roles</legend>
            {workspace.roles.length ? workspace.roles.map(({ code, name }) => <label key={code} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={roleCodes.includes(code)}
                onChange={(event) => {
                  setRoleCodes(event.target.checked ? [...roleCodes, code] : roleCodes.filter((value) => value !== code));
                  setSaved(false);
                }} />{name}
            </label>) : <EmptyState>No verified career-role benchmarks are available yet.</EmptyState>}
            {workspace.roles.length > maxPreferredRoles && <p className="text-sm text-muted">Choose up to {maxPreferredRoles} roles.</p>}
            {workspace.roleCodes.some((code) => !visibleRoles.has(code)) &&
              <p className="text-sm text-muted">A saved role is unavailable. Saving updates your preferences to the available selections.</p>}
          </fieldset>
        </fieldset>
        {error && <Notice tone="danger">{error.message}
          {error.conflict && <> <a className="ui-link" href={skillGapPath}>Reload profile</a></>}
        </Notice>}
        {saved && <Notice tone="success">Skill profile and preferences saved.</Notice>}
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Save skills and roles"}</Button>
      </form>
    </Card>
    <Card title="Verified competencies">
      {workspace.competencies.length ? <ul className="space-y-2">
        {workspace.competencies.map(({ code, name, issuer, reference, verifiedOn }) => <li key={code}>
          <p className="font-medium">{name} <Badge tone="success">Verified</Badge></p>
          <p className="text-sm text-muted">{issuer} · {reference} · verified {verifiedOn}</p>
        </li>)}
      </ul> : <EmptyState>No verified competencies are on record.</EmptyState>}
    </Card>
    {workspace.analyses.length > 0 && <p className="text-sm text-muted">
      Based on your saved profile. Start with skills missing from your record, then develop or document self-reported matches.
    </p>}
    {workspace.analyses.map((analysis) => <Card key={analysis.code} title={analysis.name}>
      <p className="text-sm text-muted">
        <a href={analysis.sourceUrl} className="ui-link">{analysis.sourceLabel}</a> · checked {analysis.verifiedOn}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Priorities title="Missing skills · learn first" items={analysis.missing} empty="Every skill in this benchmark has a match." />
        <Priorities title="Self-reported matches · develop or document" items={analysis.reportedMatches} empty="No self-reported matches for this role." />
      </div>
      <section className="space-y-2">
        <h3 className="font-semibold">Verified matches</h3>
        {analysis.verifiedMatches.length > 0 ? <ul className="flex flex-wrap gap-2">
          {analysis.verifiedMatches.map(({ code, name }) => <li key={code}><Badge tone="success">{name}</Badge></li>)}
        </ul> : <p className="text-sm text-muted">No verified matches for this role.</p>}
      </section>
    </Card>)}
    {workspace.roles.length > 0 && workspace.analyses.length === 0 &&
      <EmptyState>Select and save a preferred role to see its skill comparison.</EmptyState>}
  </>;
}
