"use client";

import { useState } from "react";
import { ActionLink, PageHeading, ResponsiveTable } from "@/components/ui/primitives";
import { AcademicForm, AcademicPicker, CollectionView, Disclosure, Field, formValues, muted, panel, placementLabel, value } from "./controls";
import type { AcademicRow } from "./model";
import { AcademicRecords, AttendanceFields, MarkFields, assessmentLabel, attendanceValues } from "./records";

const role = "teacher" as const;
const rosterLabel = (row: AcademicRow) => row.full_name + (row.roll_number ? " · Roll " + row.roll_number : "");

export function TeacherAcademics({ initial }: { initial?: AcademicRow }) {
  const [assignment, setAssignment] = useState<AcademicRow | undefined>(initial);
  const [revision, setRevision] = useState(0);
  const scope = value(assignment ?? {}, "id");
  const onSaved = () => setRevision((current) => current + 1);
  return <>
    <PageHeading title="Manage academic records" action={<ActionLink href="/account/teacher/allocations">My allocations</ActionLink>} />
    <section className={panel}>
      <AcademicPicker role={role} resource="allocations" revision={revision} label="Current allocation" initial={initial} onSelect={setAssignment}
        describe={(row) => row.code + " · " + placementLabel(row)} />
      {assignment && <p className={muted}>{assignment.name} · {placementLabel(assignment)}</p>}
    </section>
    {assignment && <div key={scope} className="space-y-4">
      <nav aria-label="Record management" className="flex flex-wrap gap-2">
        <a className="ui-button" href="#manage-marks">Marks management</a>
        <a className="ui-button" href="#manage-attendance">Attendance management</a>
      </nav>
      <section className={panel}>
        <h2 className="text-lg font-semibold">Registered students</h2>
        <CollectionView role={role} resource="roster" scope={scope} revision={revision} empty="No current registrations for this subject.">
          {(rows) => <ResponsiveTable caption="Registered students" headings={["Student", "Roll number"]}>
            {rows.map((row) => <tr key={value(row, "id")} role="row">
              <th role="rowheader" scope="row" className="font-medium">{row.full_name}</th>
              <td role="cell">{row.roll_number ? "Roll " + row.roll_number : "Roll number unavailable"}</td>
            </tr>)}
          </ResponsiveTable>}
        </CollectionView>
      </section>
      <div id="manage-marks" className="space-y-3">
        <Disclosure label="Record marks">
          <AcademicForm role={role} action="mark_enter" label="Save marks for review" onSaved={onSaved}
            toBody={(form) => ({ target: form.get("registrationId"), assignmentId: scope, ...formValues(form, "assessmentId", "observation", "obtainedMarks") })}>
            <AcademicPicker role={role} resource="roster" scope={scope} revision={revision} label="Registered student" name="registrationId" describe={rosterLabel} />
            <AcademicPicker role={role} resource="assessments" scope={scope} revision={revision} label="Verified assessment" name="assessmentId" describe={assessmentLabel} />
            <MarkFields />
          </AcademicForm>
        </Disclosure>
        <AcademicRecords role={role} kind="marks" scope={scope} revision={revision} onSaved={onSaved} />
      </div>
      <div id="manage-attendance" className="space-y-3">
        <Disclosure label="Record attendance">
          <AcademicForm role={role} action="attendance_enter" label="Save attendance for review" onSaved={onSaved}
            toBody={(form) => ({ target: form.get("registrationId"), assignmentId: scope, attendedOn: form.get("attendedOn"), ...attendanceValues(form) })}>
            <AcademicPicker role={role} resource="roster" scope={scope} revision={revision} label="Registered student" name="registrationId" describe={rosterLabel} />
            <Field name="attendedOn" label="Attendance date" type="date" />
            <AttendanceFields />
          </AcademicForm>
        </Disclosure>
        <AcademicRecords role={role} kind="attendance" scope={scope} revision={revision} onSaved={onSaved} />
      </div>
    </div>}
  </>;
}
