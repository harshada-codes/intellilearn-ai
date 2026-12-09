import { ActionLink, Badge, Button, Card, EmptyState, fieldClass, FormField, PageHeading, ReadError } from "@/components/ui/primitives";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { academicProfile, readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { Bookmark } from "@/features/hackathons/controls";
import { RegistrationTime, VerificationDate } from "@/features/hackathons/presentation";
import { internshipApi, internshipPath, rankInternships, statuses, workModes } from "@/features/internships/model";
import { studentInternships } from "@/features/internships/server";
import { skillGapPath } from "@/features/skill-gap/model";
import { readSkillGapRecords } from "@/features/skill-gap/server";
import type { ReactNode } from "react";

type Filters = Record<string, string | string[] | undefined>;
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="font-semibold">{label}</dt><dd>{children}</dd></div>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  const identity = await requireDashboardRole("student");
  const [filters, catalog, profile] = await Promise.all([
    searchParams,
    readSection(studentInternships(identity)),
    readSection(Promise.all([readSkillGapRecords(identity), academicProfile(identity)])),
  ]);
  const matches = catalog.ok ? rankInternships(catalog.data.listings, profile.ok ? {
    records: profile.data[0],
    interests: Array.isArray(profile.data[1].interests) ? profile.data[1].interests : [],
  } : undefined, catalog.data.checkedAt) : [];
  const domains = [...new Set(matches.flatMap(({ listing }) => "domain" in listing ? [listing.domain] : []))].sort();
  const domain = typeof filters.domain === "string" && domains.includes(filters.domain) ? filters.domain : "";
  const mode = typeof filters.mode === "string" && Object.hasOwn(workModes, filters.mode) ? filters.mode : "";
  const status = typeof filters.status === "string" && Object.hasOwn(statuses, filters.status) ? filters.status : "";
  const bookmarked = filters.bookmarked === "1";
  const visible = matches.filter((match) =>
    (!domain || ("domain" in match.listing && match.listing.domain === domain)) &&
    (!mode || ("mode" in match.listing && match.listing.mode === mode)) &&
    (!status || match.status === status) && (!bookmarked || match.listing.bookmarked));
  const retry = <ActionLink href={internshipPath}>Try again</ActionLink>;

  return <>
    <PageHeading title="Internship Guidance"
      description="Browse verified internships, see how your skills and career paths relate, and plan what to prepare." />
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Edit skills and preferred roles</ActionLink>
      <ActionLink href={careerGuidancePath}>View career guidance</ActionLink>
    </div>
    {!catalog.ok && <ReadError message="The internship catalog could not be loaded." retry={retry} />}
    {!profile.ok && <ReadError message="Profile matches could not be loaded. You can still browse internships." retry={retry} />}
    {catalog.ok && <>
      <form action={internshipPath} method="get" aria-label="Filter internships" className="ui-card space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Domain"><select name="domain" className={fieldClass} defaultValue={domain}>
            <option value="">All domains</option>
            {domains.map((value) => <option key={value}>{value}</option>)}
          </select></FormField>
          <FormField label="Work mode"><select name="mode" className={fieldClass} defaultValue={mode}>
            <option value="">All modes</option>
            {Object.entries(workModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
          <FormField label="Application status"><select name="status" className={fieldClass} defaultValue={status}>
            <option value="">All statuses</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="bookmarked" value="1" defaultChecked={bookmarked} /> Bookmarks only
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">Apply filters</Button>
          <ActionLink href={internshipPath}>Clear filters</ActionLink>
        </div>
      </form>
      {visible.length === 0 && <EmptyState>
        {domain || mode || status || bookmarked ? "No internships match these filters." : "There are no verified internships to show yet."}
      </EmptyState>}
      {visible.map(({ listing, status, reasons, matching, missing, practice, pathPriorities }) =>
        <Card key={listing.id} title={listing.title}>
          <div className="flex flex-wrap gap-2">
            <Badge tone={status === "accepting" ? "success" : "neutral"}>{statuses[status]}</Badge>
            {reasons.length > 0 && (status === "accepting" || status === "unknown") && <Badge tone="info">Profile match</Badge>}
          </div>
          {"source_url" in listing ? <>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Detail label="Employer">{listing.company}</Detail>
              <Detail label="Domain">{listing.domain}</Detail>
              {listing.location && <Detail label="Location">{listing.location}</Detail>}
              {listing.mode && <Detail label="Work mode">{workModes[listing.mode]}</Detail>}
              {listing.duration && <Detail label="Duration">{listing.duration}</Detail>}
              <Detail label="Application deadline">{listing.deadline_on
                ? <time dateTime={listing.deadline_on}>{date.format(new Date(listing.deadline_on))}</time>
                : <RegistrationTime value={listing.deadline_at} />}</Detail>
              {listing.eligibility && <Detail label="Eligibility">{listing.eligibility}</Detail>}
              <Detail label="Required skills">{listing.required_skills.join(", ") || "The source gives no fixed required-skills list."}</Detail>
              {listing.topics.length > 0 && <Detail label="Focus areas">{listing.topics.join(", ")}</Detail>}
              {listing.stipend && listing.stipend_source_url && <Detail label="Stipend">
                {listing.stipend} · <a className="ui-link" href={listing.stipend_source_url} rel="noreferrer">Official stipend source</a>
              </Detail>}
            </dl>
            {profile.ok && <section className="space-y-2 text-sm">
              <h3 className="font-semibold">How it matches your profile</h3>
              {reasons.length ? <ul className="list-disc space-y-1 ps-5">
                {reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul> : <p className="text-muted">Your profile has no recorded match for this internship yet.</p>}
              {listing.required_skills.length > 0 && <dl className="grid gap-2 sm:grid-cols-2">
                <Detail label="Matching required skills">{matching.join(", ") || "None recorded"}</Detail>
                <Detail label="Missing from your profile">{missing.join(", ") || "None identified"}</Detail>
              </dl>}
              <h3 className="font-semibold">Preparation priorities</h3>
              <ol className="list-decimal space-y-1 ps-5">
                {missing.length > 0 && <li>Build the skills missing from your profile: {missing.join(", ")}.</li>}
                {practice.length > 0 && <li>Practise and prepare examples for your self-reported skills: {practice.join(", ")}.</li>}
                {pathPriorities.length > 0 && <li>Work on these career-path skill gaps: {pathPriorities.join(", ")}.</li>}
                <li>Check the published eligibility and prepare any required documents.</li>
              </ol>
            </section>}
            <div className="flex flex-wrap gap-4 text-sm">
              {listing.application_url && status !== "closed" && <a className="ui-link" href={listing.application_url} rel="noreferrer">Official application</a>}
              <a className="ui-link" href={listing.source_url} rel="noreferrer">Official internship source</a>
            </div>
            {listing.verified_at && <VerificationDate value={listing.verified_at} />}
          </> : <p className="text-sm text-muted">Verification was withdrawn. You can remove this bookmark.</p>}
          <Bookmark key={String(listing.bookmarked)} api={internshipApi} id={listing.id}
            name={listing.title} bookmarked={listing.bookmarked} />
        </Card>)}
    </>}
  </>;
}
