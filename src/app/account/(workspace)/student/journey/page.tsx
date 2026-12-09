import { ActionLink, Badge, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { rolePaths } from "@/features/auth/paths";
import { isUuid } from "@/features/auth/validation";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { journeyPath, type Milestone } from "@/features/journey/model";
import { studentJourney } from "@/features/journey/server";

const labels = {
  academic: "Verified academic record",
  learning: "Study plan",
  completed: "Completed activity · self-reported",
  finding: "Current finding · released evidence",
  competency: "Verified competency",
  reported: "Self-reported skills",
  preference: "Career preference",
  project: "Project progress · self-reported",
  bookmark: "Professional development bookmark",
};

function Milestones({ items }: { items: Milestone[] }) {
  return <ol className="divide-y divide-line border-s border-line ps-4 sm:ps-6">
    {items.map((item) => <li key={item.key} className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {item.date && <time dateTime={item.date} className="text-sm tabular-nums text-muted">{item.date}</time>}
        <Badge tone={item.kind === "academic" || item.kind === "competency" ? "success" : "neutral"}>{labels[item.kind]}</Badge>
      </div>
      <h3 className="break-words font-semibold">{item.title}</h3>
      <p className="break-words text-sm text-muted">{item.detail}</p>
      <ActionLink href={item.href} variant="quiet">{item.action}</ActionLink>
    </li>)}
  </ol>;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ study?: string | string[] }> }) {
  const identity = await requireDashboardRole("student");
  const { study } = await searchParams;
  const cursor = typeof study === "string" && isUuid(study) ? study : undefined;
  const { items, guidance, unavailable, nextCursor } = await studentJourney(identity, cursor);
  const dated = items.filter(({ date }) => date !== null);
  const undated = items.filter(({ date }) => date === null);

  return <>
    <PageHeading title="Student Journey Memory" description="Your academic and professional development across semesters."
      action={<ActionLink href={rolePaths.student + "#growth-tracker"}>Student Growth Tracker</ActionLink>} />
    {unavailable.length > 0 && <ReadError message={`Some records could not be loaded (${unavailable.join(", ")}).`}
      retry={<ActionLink href={journeyPath}>Reload journey</ActionLink>} />}
    {guidance.length > 0 && <Card title="Suggested next steps">
      <ul className="grid gap-4 md:grid-cols-2">
        {guidance.map((step) => <li key={step.href} className="space-y-2 rounded-lg border border-line p-3">
          <h3 className="break-words font-semibold">{step.title}</h3>
          <p className="text-sm text-muted">{step.detail}</p>
          <ActionLink href={step.href}>{step.action}</ActionLink>
        </li>)}
      </ul>
    </Card>}
    <Card title="Journey timeline">
      {dated.length ? <Milestones items={dated} /> : <EmptyState>{unavailable.length
        ? "No dated milestones are available in the records that loaded." : "No dated milestones have been recorded yet."}</EmptyState>}
      {(nextCursor || cursor) && <div className="flex flex-wrap gap-2">
        {cursor && <ActionLink href={journeyPath}>Latest study history</ActionLink>}
        {nextCursor && <ActionLink href={`${journeyPath}?study=${nextCursor}`}>Older study history</ActionLink>}
      </div>}
    </Card>
    {undated.length > 0 && <Card title="Undated development records"><Milestones items={undated} /></Card>}
  </>;
}
