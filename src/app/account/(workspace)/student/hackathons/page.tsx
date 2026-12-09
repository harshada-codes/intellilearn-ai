import { ActionLink, Badge, Button, Card, EmptyState, fieldClass, FormField, PageHeading, ReadError } from "@/components/ui/primitives";
import { academicProfile, readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { Bookmark } from "@/features/hackathons/controls";
import { hackathonPath, modes, rankOpportunities, statuses } from "@/features/hackathons/model";
import { RegistrationBadge, RegistrationTime, VerificationDate } from "@/features/hackathons/presentation";
import { studentOpportunities } from "@/features/hackathons/server";
import { skillGapPath } from "@/features/skill-gap/model";
import { readSkillGapRecords } from "@/features/skill-gap/server";

type Filters = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  const identity = await requireDashboardRole("student");
  const [filters, catalog, profile] = await Promise.all([
    searchParams,
    readSection(studentOpportunities(identity)),
    readSection(Promise.all([readSkillGapRecords(identity), academicProfile(identity)])),
  ]);
  const matches = catalog.ok ? rankOpportunities(catalog.data.opportunities, profile.ok ? {
    records: profile.data[0],
    interests: Array.isArray(profile.data[1].interests) ? profile.data[1].interests : [],
    goal: typeof profile.data[1].career_goals === "string" ? profile.data[1].career_goals : "",
  } : undefined, catalog.data.checkedAt) : [];
  const domains = [...new Set(matches.map(({ opportunity }) => opportunity.domain))].sort();
  const domain = typeof filters.domain === "string" && domains.includes(filters.domain) ? filters.domain : "";
  const mode = typeof filters.mode === "string" && Object.hasOwn(modes, filters.mode) ? filters.mode : "";
  const status = typeof filters.status === "string" && Object.hasOwn(statuses, filters.status) ? filters.status : "";
  const bookmarked = filters.bookmarked === "1";
  const visible = matches.filter((match) =>
    (!domain || match.opportunity.domain === domain) && (!mode || match.opportunity.mode === mode)
    && (!status || match.status === status) && (!bookmarked || match.opportunity.bookmarked));
  const retry = <ActionLink href={hackathonPath}>Try again</ActionLink>;

  return <>
    <PageHeading title="Hackathon Recommendations"
      description="Find source-verified hackathons and technical events, see how they match your profile, and bookmark opportunities." />
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Edit skills and preferred roles</ActionLink>
      <ActionLink href="/account/student/academics">Edit interests and goals</ActionLink>
    </div>
    {!catalog.ok && <ReadError message="The hackathon catalog could not be loaded." retry={retry} />}
    {!profile.ok && <ReadError message="Profile matches could not be loaded. You can still browse opportunities." retry={retry} />}
    {catalog.ok && <>
      <form action={hackathonPath} method="get" aria-label="Filter opportunities" className="ui-card space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Domain"><select name="domain" className={fieldClass} defaultValue={domain}>
            <option value="">All domains</option>
            {domains.map((value) => <option key={value}>{value}</option>)}
          </select></FormField>
          <FormField label="Mode"><select name="mode" className={fieldClass} defaultValue={mode}>
            <option value="">All modes</option>
            {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
          <FormField label="Registration status"><select name="status" className={fieldClass} defaultValue={status}>
            <option value="">All statuses</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="bookmarked" value="1" defaultChecked={bookmarked} /> Bookmarks only
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">Apply filters</Button>
          <ActionLink href={hackathonPath}>Clear filters</ActionLink>
        </div>
      </form>
      {visible.length === 0 && <EmptyState>
        {domain || mode || status || bookmarked ? "No opportunities match these filters." : "There are no verified opportunities to show yet."}
      </EmptyState>}
      {visible.map(({ opportunity, status, reasons }) => <Card key={opportunity.id} title={opportunity.name}>
        <div className="flex flex-wrap gap-2">
          <RegistrationBadge status={status} />
          {reasons.length > 0 && <Badge tone="info">Recommended</Badge>}
        </div>
        {status === "unverified" ? <p className="text-sm text-muted">
          This bookmarked listing is awaiting verification. Registration details are unavailable.
        </p> : <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="font-semibold">Organizer</dt><dd>{opportunity.organizer}</dd></div>
            <div><dt className="font-semibold">Domain</dt><dd>{opportunity.domain}</dd></div>
            <div><dt className="font-semibold">Mode</dt><dd>{modes[opportunity.mode]}</dd></div>
            <div><dt className="font-semibold">Registration deadline</dt><dd><RegistrationTime value={opportunity.deadline} /></dd></div>
            {status === "upcoming" && <div><dt className="font-semibold">Registration opens</dt>
              <dd><RegistrationTime value={opportunity.opens_at} /></dd></div>}
            <div className="sm:col-span-2"><dt className="font-semibold">Eligibility</dt><dd>{opportunity.eligibility}</dd></div>
          </dl>
          {reasons.length > 0 && <section className="space-y-2">
            <h3 className="font-semibold">Why this is recommended</h3>
            <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
              {reasons.map((reason) => <li className="break-words" key={reason}>{reason}</li>)}
            </ul>
          </section>}
          <div className="flex flex-wrap gap-4 text-sm">
            {opportunity.registration_url && <a className="ui-link" href={opportunity.registration_url} rel="noreferrer">Official registration</a>}
            {opportunity.source_url && <a className="ui-link" href={opportunity.source_url} rel="noreferrer">Official event source</a>}
          </div>
          {opportunity.verified_at && <VerificationDate value={opportunity.verified_at} />}
        </>}
        <Bookmark key={String(opportunity.bookmarked)} id={opportunity.id} name={opportunity.name} bookmarked={opportunity.bookmarked} />
      </Card>)}
    </>}
  </>;
}
