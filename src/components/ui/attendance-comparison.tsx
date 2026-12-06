import { academicPercentage, formatAcademicPercentage } from "@/features/academics/presentation";
import { DataTable } from "./primitives";

export type ReleasedAttendance = { id: string; code: string; attended: number; expected: number };

export function AttendanceComparison({ records }: { records: readonly ReleasedAttendance[] }) {
  const rows = records.map((row) => ({ ...row, percent: academicPercentage(row.attended, row.expected) }));
  const compare = rows.filter((row) => row.percent !== null).length >= 2;
  return <DataTable caption="Released attendance by subject" headings={["Subject", "Attended / expected", "Attendance"]}>
    {rows.map((row) => <tr key={row.id}>
      <th scope="row" className="font-medium">{row.code}</th>
      <td className="tabular-nums">{row.attended} / {row.expected}</td>
      <td className="tabular-nums">
        {row.percent === null ? "No sessions expected" : formatAcademicPercentage(row.percent)}
        {compare && row.percent !== null && <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track">
          <div className="h-full bg-data" style={{ width: row.percent + "%" }} />
        </div>}
      </td>
    </tr>)}
  </DataTable>;
}
