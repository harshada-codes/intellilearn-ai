"use client";

import Link from "next/link";
import { useState } from "react";
import { AcademicForm, AcademicPicker, CollectionView, Disclosure, Field, formValues, muted, panel, placementLabel, value } from "./controls";
import type { AcademicRow } from "./model";
import { AcademicRecords, AttendanceFields, MarkFields, assessmentLabel, attendanceValues } from "./records";

const role = "teacher" as const;
const rosterLabel = (row: AcademicRow) => row.full_name + (row.roll_number ? " · Roll " + row.roll_number : "");

export function TeacherAcademics() {
  const [assignment, setAssignment] = useState<AcademicRow>();
  const [revision, setRevision] = useState(0);
  const scope = value(assignment ?? {}, "id");
  const onSaved = () => setRevision((current) => current + 1);
  return <>
    <h1 className="text-3xl font-semibold tracking-tight">Manage academic records</h1>
    <Link href="/account/teacher/allocations" prefetch={false} className="text-sm font-semibold text-indigo-800 hover:underline">My allocations</Link>
    <section className={panel}>
      <AcademicPicker role={role} resource="allocations" revision={revision} label="Current allocation" onSelect={setAssignment}
        describe={(row) => row.code + " · " + placementLabel(row)} />
      {assignment && <p className={muted}>{assignment.name} · {placementLabel(assignment)}</p>}
    </section>
    {assignment && <div key={scope} className="space-y-4">
      <section className={panel}>
        <h2 className="text-lg font-semibold">Registered students</h2>
        <CollectionView role={role} resource="roster" scope={scope} revision={revision} empty="No current registrations for this subject.">
          {(rows) => <ul className="space-y-1 text-sm">{rows.map((row) => <li key={value(row, "id")}>{rosterLabel(row)}</li>)}</ul>}
        </CollectionView>
        <Disclosure label="Record marks">
          <AcademicForm role={role} action="mark_enter" label="Save marks for review" onSaved={onSaved}
            toBody={(form) => ({ target: form.get("registrationId"), assignmentId: scope, ...formValues(form, "assessmentId", "observation", "obtainedMarks") })}>
            <AcademicPicker role={role} resource="roster" scope={scope} revision={revision} label="Registered student" name="registrationId" describe={rosterLabel} />
            <AcademicPicker role={role} resource="assessments" scope={scope} revision={revision} label="Verified assessment" name="assessmentId" describe={assessmentLabel} />
            <MarkFields />
          </AcademicForm>
        </Disclosure>
        <Disclosure label="Record attendance">
          <AcademicForm role={role} action="attendance_enter" label="Save attendance for review" onSaved={onSaved}
            toBody={(form) => ({ target: form.get("registrationId"), assignmentId: scope, attendedOn: form.get("attendedOn"), ...attendanceValues(form) })}>
            <AcademicPicker role={role} resource="roster" scope={scope} revision={revision} label="Registered student" name="registrationId" describe={rosterLabel} />
            <Field name="attendedOn" label="Attendance date" type="date" />
            <AttendanceFields />
          </AcademicForm>
        </Disclosure>
      </section>
      <AcademicRecords role={role} kind="marks" scope={scope} revision={revision} onSaved={onSaved} />
      <AcademicRecords role={role} kind="attendance" scope={scope} revision={revision} onSaved={onSaved} />
    </div>}
  </>;
}
