"use client";

import { useState } from "react";
import { PageHeading } from "@/components/ui/primitives";
import { buttonStyle } from "@/features/institution/controls";
import { AcademicForm, AcademicPicker, CollectionView, Disclosure, Field, formValues, muted, panel, placementLabel, value } from "./controls";
import { ManagePlacements, PlacementPicker } from "./enrollment";
import type { AcademicRow } from "./model";
import { assessmentLabel } from "./records";

const role = "administrator" as const;
const studentLabel = (row: AcademicRow) => [row.full_name, row.enrollment_number].filter(Boolean).join(" · ");

function ManageStudents({ revision, onSaved }: { revision: number; onSaved: () => void }) {
  const [student, setStudent] = useState<AcademicRow>();
  const [pickerVersion, setPickerVersion] = useState(0);
  return <>
    <section className={panel}>
      <h2 className="text-lg font-semibold">Student profiles</h2>
      <Disclosure label="Create verified student profile">
        <AcademicForm role={role} action="student_create" label="Create profile" onSaved={onSaved}
          toBody={(form) => ({ target: form.get("userId"), enrollmentNumber: form.get("enrollmentNumber") })}>
          <AcademicPicker role={role} resource="student-options" revision={revision} label="Approved Student account"
            name="userId" describe={(row) => value(row, "full_name") + " · " + value(row, "id").slice(0, 8)} search />
          <Field name="enrollmentNumber" label="Institutional enrollment number" />
        </AcademicForm>
      </Disclosure>
      <AcademicPicker key={pickerVersion} role={role} resource="students" revision={revision} label="Student profile"
        describe={studentLabel} search onSelect={setStudent} />
      {student && <Disclosure key={value(student, "id")} label="Correct official identifier">
        <AcademicForm role={role} action="student_correct" label="Save identifier correction" reason
          onSaved={() => { setStudent(undefined); setPickerVersion((current) => current + 1); onSaved(); }}
          toBody={(form) => ({ target: student.id, expectedRevision: student.revision, enrollmentNumber: form.get("enrollmentNumber") })}>
          <Field name="enrollmentNumber" label="Institutional enrollment number" initial={value(student, "enrollment_number")} />
        </AcademicForm>
      </Disclosure>}
    </section>
    {student && <ManagePlacements key={value(student, "id")} student={value(student, "id")} revision={revision} onSaved={onSaved} />}
  </>;
}

const assessmentValues = (form: FormData) => formValues(form, "assessmentKey", "assessmentType", "title", "assessedOn", "maximumMarks");
function AssessmentFields({ row = {} }: { row?: AcademicRow }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field name="assessmentKey" label="Verified assessment or sitting identifier" initial={value(row, "assessment_key")} />
    <Field name="assessmentType" label="Verified assessment type" initial={value(row, "assessment_type")} />
    <Field name="title" label="Assessment title" initial={value(row, "title")} />
    <Field name="assessedOn" label="Assessment date" type="date" initial={value(row, "assessed_on")} />
    <Field name="maximumMarks" label="Maximum marks" initial={value(row, "maximum_marks")} maxLength={100} />
  </div>;
}

function ManageAssessments({ revision, onSaved }: { revision: number; onSaved: () => void }) {
  const [division, setDivision] = useState<AcademicRow>();
  const scope = value(division ?? {}, "id");
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Assessment definitions</h2>
    <PlacementPicker revision={revision} name={null} onSelect={setDivision} includeEnded />
    {division && <div key={scope} className="space-y-3">
      <p className={muted}>{placementLabel(division)}</p>
      {division.can_place && <Disclosure label="Add verified assessment">
        <AcademicForm role={role} action="assessment_create" label="Create assessment" onSaved={onSaved}
          toBody={(form) => ({ ...assessmentValues(form), divisionId: scope, subjectId: form.get("subjectId") })}>
          <AcademicPicker role={role} resource="subjects" scope={scope} revision={revision} label="Verified subject" name="subjectId"
            describe={(row) => row.code + " · " + row.name} />
          <AssessmentFields />
        </AcademicForm>
      </Disclosure>}
      <CollectionView role={role} resource="assessments" scope={scope} revision={revision} empty="No assessments are defined for this division.">
        {(rows) => <ul className="space-y-3">{rows.map((row) => <li key={value(row, "id")} className="space-y-2 rounded-lg border border-line p-3">
          <p className="font-semibold">{row.code} · {assessmentLabel(row)}</p>
          <p className={muted}>{row.assessment_key} · {row.voided_at ? "Voided" : row.unused ? "Unused" : "Referenced by academic marks"}</p>
          {row.unused && !row.voided_at && <>
            <Disclosure label="Correct definition">
              <AcademicForm role={role} action="assessment_correct" label="Save correction" onSaved={onSaved} reason
                toBody={(form) => ({ target: row.id, expectedRevision: row.revision, ...assessmentValues(form) })}>
                <AssessmentFields row={row} />
              </AcademicForm>
            </Disclosure>
            <Disclosure label="Void definition">
              <AcademicForm role={role} action="assessment_void" label="Confirm void" onSaved={onSaved} reason
                toBody={() => ({ target: row.id, expectedRevision: row.revision })} />
            </Disclosure>
          </>}
        </li>)}</ul>}
      </CollectionView>
    </div>}
  </section>;
}

export function AdministratorAcademics() {
  const [section, setSection] = useState<"students" | "assessments">("students");
  const [revision, setRevision] = useState(0);
  const onSaved = () => setRevision((current) => current + 1);
  return <>
    <PageHeading title="Manage student academics" />
    <nav className="flex flex-wrap gap-2" aria-label="Academic administration">
      <button type="button" className={buttonStyle} aria-pressed={section === "students"} onClick={() => setSection("students")}>Students and enrollments</button>
      <button type="button" className={buttonStyle} aria-pressed={section === "assessments"} onClick={() => setSection("assessments")}>Assessments</button>
    </nav>
    {section === "students" ? <ManageStudents revision={revision} onSaved={onSaved} />
      : <ManageAssessments revision={revision} onSaved={onSaved} />}
  </>;
}
