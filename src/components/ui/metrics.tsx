import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function Metrics({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]">{children}</dl>
  </section>;
}

export function Metric({ icon: Icon, label, value, detail }: {
  icon: LucideIcon; label: string; value: ReactNode; detail?: ReactNode;
}) {
  return <div className="ui-card ui-elevated space-y-2 sm:!p-4">
    <dt className="flex items-start gap-2 text-sm font-medium leading-5 text-muted">
      <Icon aria-hidden="true" size={17} strokeWidth={1.75} className="mt-0.5 shrink-0 text-link" />
      <span>{label}</span>
    </dt>
    <dd className="text-xl leading-tight font-semibold tracking-tight tabular-nums sm:text-2xl">{value}</dd>
    {detail && <dd className="text-xs leading-4 text-muted">{detail}</dd>}
  </div>;
}
