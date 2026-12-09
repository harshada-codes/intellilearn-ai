import type { ReactNode } from "react";
import { ActionLink, Badge, Button, Card, EmptyState, fieldClass, FormField, PageHeading, ReadError } from "@/components/ui/primitives";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { Bookmark } from "@/features/hackathons/controls";
import { RegistrationTime, VerificationDate } from "@/features/hackathons/presentation";
import { statuses } from "@/features/internships/model";
import { eligibilityLabels, placementApi, placementPath, rankPlacements, skillAlternatives } from "@/features/placements/model";
import { placementAcademicEvidence, placementSkills, studentPlacements } from "@/features/placements/server";
import { skillGapPath } from "@/features/skill-gap/model";

type Filters = Record<string, string | string[] | undefined>;
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="font-semibold">{label}</dt><dd>{children}</dd></div>;
}

function filterValue(value: Filters[string], options: Record<string, string>) {
  return typeof value === "string" && Object.hasOwn(options, value) ? value : "";
}

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  const identity = await requireDashboardRole("student");
  const [filters, catalog, academic, profile] = await Promise.all([
    searchParams, readSection(studentPlacements(identity)), readSection(placementAcademicEvidence(identity)),
    readSection(placementSkills(identity)),
  ]);
  const matches = catalog.ok ? rankPlacements(catalog.data.listings, catalog.data.checkedAt, academic.ok ? academic.data : undefined,
    profile.ok ? profile.data : undefined) : [];
  const eligibility = filterValue(filters.eligibility, eligibilityLabels);
  const status = filterValue(filters.status, statuses);
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 150) : "";
  const bookmarked = filters.bookmarked === "1";
  const visible = matches.filter((match) =>
    (!query || ("company" in match.listing &&
      [match.listing.title, match.listing.company, match.listing.location].some((value) =>
        value?.toLowerCase().includes(query.toLowerCase())))) &&
    (!eligibility || ("source_url" in match.listing && match.eligibility === eligibility)) &&
    (!status || match.application === status) && (!bookmarked || match.listing.bookmarked));
  const retry = <ActionLink href={placementPath}>Try again</ActionLink>;

  return <>
    <PageHeading title="Placement Recommendations"
      description="Explore verified graduate jobs and campus placements, check academic eligibility, and see what to prepare." />
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Edit skills and preferred roles</ActionLink>
      <ActionLink href={careerGuidancePath}>View career guidance</ActionLink>
    </div>
    {!catalog.ok && <ReadError message="The placement catalog could not be loaded." retry={retry} />}
    {!academic.ok && <ReadError message="Your academic evidence could not be loaded." retry={retry} />}
    {!profile.ok && <ReadError message="Your skill and career matches could not be loaded." retry={retry} />}
    {catalog.ok && <>
      <form action={placementPath} method="get" aria-label="Filter placements" className="ui-card space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Role, company or location"><input name="q" className={fieldClass} defaultValue={query} maxLength={150} /></FormField>
          <FormField label="Academic eligibility"><select name="eligibility" className={fieldClass} defaultValue={eligibility}>
            <option value="">All eligibility results</option>
            {Object.entries(eligibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
          <FormField label="Application status"><select name="status" className={fieldClass} defaultValue={status}>
            <option value="">All statuses</option>
            {Object.entries({ ...statuses, withdrawn: "Unavailable" }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></FormField>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="bookmarked" value="1" defaultChecked={bookmarked} /> Bookmarks only
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">Apply filters</Button>
          <ActionLink href={placementPath}>Clear filters</ActionLink>
        </div>
      </form>
      {visible.length === 0 && <EmptyState>
        {query || eligibility || status || bookmarked ? "No placements match these filters." : "There are no verified placements to show yet."}
      </EmptyState>}
      {visible.map(({ listing, application, eligibility, eligibilityReasons, reasons, matching, missing, practice, priorities }) =>
        <Card key={listing.id} title={listing.title}>
          {"source_url" in listing ? <>
            <div className="flex flex-wrap gap-2">
              <Badge tone={application === "accepting" ? "success" : "neutral"}>{statuses[application]}</Badge>
              <Badge tone={eligibility === "eligible" ? "success" : "attention"}>{eligibilityLabels[eligibility]}</Badge>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Detail label="Company">{listing.company}</Detail>
              {listing.location && <Detail label="Location">{listing.location}</Detail>}
              <Detail label="Academic eligibility">{listing.academic_eligibility ?? "Unspecified in the source"}</Detail>
              <Detail label="Eligible branches">{listing.branch_names ?? (listing.branch_codes.join(", ") || "Unspecified in the source")}</Detail>
              <Detail label="Graduation batch">{listing.graduation_batches.join(", ") || "Unspecified in the source"}</Detail>
              <Detail label="Required skill areas">{listing.required_skills.map((skill) => skillAlternatives(skill).join(" or ")).join(", ") || "Unspecified in the source"}</Detail>
              <Detail label="Application deadline">{listing.deadline_on
                ? <time dateTime={listing.deadline_on}>{date.format(new Date(listing.deadline_on))}</time>
                : listing.deadline_at ? <RegistrationTime value={listing.deadline_at} /> : "No fixed deadline published"}</Detail>
              {listing.compensation && listing.compensation_source_url && <Detail label="Published salary or CTC">
                {listing.compensation} <a className="ui-link" href={listing.compensation_source_url} rel="noreferrer">Official compensation source</a>
              </Detail>}
            </dl>
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">Why this placement appears</h3>
              {eligibilityReasons.length + reasons.length > 0 && <ul className="list-disc space-y-1 ps-5">
                {[...eligibilityReasons, ...reasons].map((reason) => <li key={reason}>{reason}</li>)}
              </ul>}
              {profile.ok && reasons.length === 0 && <p className="text-muted">Your profile has no recorded skill or career-path match for this role yet.</p>}
              {profile.ok && listing.required_skills.length > 0 && <dl className="grid gap-2 sm:grid-cols-2">
                <Detail label="Matching skill areas">{matching.join(", ") || "None recorded"}</Detail>
                <Detail label="Missing from your profile">{missing.join(", ") || "None identified"}</Detail>
              </dl>}
              <h3 className="font-semibold">Preparation priorities</h3>
              <ol className="list-decimal space-y-1 ps-5">
                {missing.length > 0 && <li>Build the skill areas missing from your profile: {missing.join(", ")}.</li>}
                {practice.length > 0 && <li>Prepare examples that demonstrate your self-reported skills: {practice.join(", ")}.</li>}
                {priorities.length > 0 && <li>Work on these related career-path gaps: {priorities.join(", ")}.</li>}
                <li>Check the full official requirements and gather the supporting documents before applying.</li>
              </ol>
            </section>
            <div className="flex flex-wrap gap-4 text-sm">
              {listing.application_url && application !== "closed" && <a className="ui-link" href={listing.application_url} rel="noreferrer">Official application</a>}
              <a className="ui-link" href={listing.source_url} rel="noreferrer">Official posting</a>
            </div>
            <VerificationDate value={listing.verified_at} />
          </> : <p className="text-sm text-muted">This listing was withdrawn from the catalog. You can remove your bookmark.</p>}
          <Bookmark key={String(listing.bookmarked)} api={placementApi} id={listing.id}
            name={listing.title} bookmarked={listing.bookmarked} />
        </Card>)}
    </>}
  </>;
}
