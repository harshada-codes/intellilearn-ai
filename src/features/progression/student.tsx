"use client";

import { useState } from "react";
import { PageHeading, buttonClass } from "@/components/ui/primitives";
import { CollectionView, panel, value } from "@/features/academics/controls";
import { EnrollmentSummary } from "@/features/academics/enrollment";
import { ProgressionPanel } from "./view";

export function StudentProgression() {
  const [selected, setSelected] = useState<string>();
  return <>
    <PageHeading title="Semester progression" />
    <section className={panel}>
      <h2 className="text-lg font-semibold">Verified enrollment history</h2>
      <CollectionView role="student" resource="enrollments" revision={0} empty="No verified enrollments are available.">
        {(rows) => {
          const open = selected ?? rows.find((row) => row.status === "current")?.id;
          return <ul className="space-y-3">{rows.map((row) => {
            const id = value(row, "id");
            return <li key={id} className="space-y-3 rounded-lg border border-line p-3">
              <EnrollmentSummary row={row} />
              <button type="button" className={buttonClass} aria-expanded={open === id}
                onClick={() => setSelected(open === id ? "" : id)}>
                {open === id ? "Hide progression details" : "View progression details"}
              </button>
              {open === id && <ProgressionPanel role="student" scope={id} revision={0} />}
            </li>;
          })}</ul>;
        }}
      </CollectionView>
    </section>
  </>;
}
