import type { ReactNode } from "react";
import { ActionLink, DataTable, ResponsiveTable } from "@/components/ui/primitives";

export const displayPageSize = 25;

export function PageLinks({ page, total, href }: { page: number; total: number; href: (page: number) => string }) {
  const pages = Math.ceil(total / displayPageSize);
  if (pages <= 1) return null;
  return <nav aria-label="Results pages" className="flex flex-wrap items-center gap-3">
    {page > 1 && <ActionLink href={href(page - 1)}>Previous</ActionLink>}
    <span className="text-sm text-muted">Page {page} of {pages}</span>
    {page < pages && <ActionLink href={href(page + 1)}>Next</ActionLink>}
  </nav>;
}

export function pagedRows<T>(rows: T[], requestedPage: string | undefined) {
  const last = Math.max(1, Math.ceil(rows.length / displayPageSize));
  const page = requestedPage && /^\d{1,6}$/.test(requestedPage)
    ? Math.min(last, Math.max(1, Number(requestedPage))) : 1;
  return { page, rows: rows.slice((page - 1) * displayPageSize, page * displayPageSize) };
}

export function RecordTable({ caption, headings, rows }: {
  caption: string; headings: string[]; rows: { id: string; cells: ReactNode[] }[];
}) {
  return <ResponsiveTable caption={caption} headings={headings}>
    {rows.map(({ id, cells: [first, ...rest] }) => <tr key={id} role="row">
      <th role="rowheader" scope="row" className="break-words font-medium">{first}</th>
      {rest.map((cell, index) => <td key={headings[index + 1]} role="cell">
        <span className="block font-medium lg:hidden" aria-hidden="true">{headings[index + 1]}</span>{cell}
      </td>)}
    </tr>)}
  </ResponsiveTable>;
}

export function Bar({ percent }: { percent: number }) {
  return <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-track">
    <div className="h-full bg-data" style={{ width: percent + "%" }} />
  </div>;
}

export function Distribution({ bins, total }: { bins: { label: string; count: number }[]; total: number }) {
  return <DataTable caption="Marks distribution" headings={["Score range", "Scored students"]}>
    {bins.map(({ label, count }) => <tr key={label}>
      <th scope="row">{label}</th>
      <td>{count}<Bar percent={100 * count / total} /></td>
    </tr>)}
  </DataTable>;
}
