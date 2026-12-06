"use client";

import { useState } from "react";
import { PageHeading } from "@/components/ui/primitives";
import { fieldStyle } from "@/features/institution/controls";
import { AcademicForm, AcademicProfile, CollectionView, Disclosure, Field, muted, panel, value } from "./controls";
import { EnrollmentDetails, EnrollmentSummary } from "./enrollment";

const role = "student" as const;
const lines = (form: FormData, field: string) =>
  String(form.get(field) ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);

export function StudentAcademics() {
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const onSaved = () => setRevision((current) => current + 1);
  return <>
    <PageHeading title="Academic profile" />
    <AcademicProfile revision={revision}>{(profile) => <>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Personal information</h2>
        <p>{profile.full_name}</p>
        <p className={muted}>{profile.email}</p>
        <Disclosure label="Edit display name">
          <AcademicForm role={role} action="display_name" label="Save display name" official={false} onSaved={onSaved}
            toBody={(form) => ({ fullName: form.get("fullName") })}>
            <Field name="fullName" label="Display name" initial={value(profile, "full_name")} />
          </AcademicForm>
        </Disclosure>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Self-reported information</h2>
        {profile.revision == null ? <p className={muted}>These fields are available after your academic profile is verified.</p> : <>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            {(["skills", "interests", "career_goals"] as const).map((key) => <div key={key}>
              <dt className="font-semibold capitalize">{key.replaceAll("_", " ")}</dt>
              <dd className="break-words">{Array.isArray(profile[key]) ? profile[key].join(", ") || "None entered" : profile[key] ?? "None entered"}</dd>
            </div>)}
          </dl>
          <Disclosure label="Edit self-reported information">
            <AcademicForm role={role} action="profile_edit" label="Save self-reported information" official={false} onSaved={onSaved}
              toBody={(form) => ({ skills: lines(form, "skills"), interests: lines(form, "interests"),
                careerGoals: String(form.get("careerGoals") ?? "").trim() || null, expectedRevision: profile.revision })}>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["skills", "interests"] as const).map((key) => <label key={key} className="block space-y-1 text-sm font-medium">
                  <span className="capitalize">{key} (one per line)</span>
                  <textarea className={fieldStyle} name={key} rows={3} maxLength={1620}
                    defaultValue={Array.isArray(profile[key]) ? profile[key].join("\n") : ""} />
                </label>)}
              </div>
              <Field name="careerGoals" label="Career goals" initial={value(profile, "career_goals")} required={false} maxLength={1000} />
            </AcademicForm>
          </Disclosure>
        </>}
      </section>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Official academic information</h2>
        {profile.enrollment_number ? <p className={muted}>Institutional enrollment number · {profile.enrollment_number}</p>
          : <p className={muted}>Your verified academic profile is unavailable.</p>}
        <CollectionView role={role} resource="enrollments" revision={revision} empty="No verified enrollment is available.">
          {(rows) => <ul className="space-y-3">{rows.map((row) => <li key={value(row, "id")} className="space-y-2 rounded-lg border border-line p-3">
            <EnrollmentSummary row={row} />
            <button type="button" className="text-sm font-semibold text-link underline"
              aria-expanded={selected === row.id} onClick={() => setSelected(selected === row.id ? "" : value(row, "id"))}>
              {selected === row.id ? "Hide academic records" : "View academic records"}
            </button>
            {selected === row.id && <EnrollmentDetails role={role} enrollment={row} revision={revision} onSaved={onSaved} />}
          </li>)}</ul>}
        </CollectionView>
      </section>
    </>}</AcademicProfile>
  </>;
}
