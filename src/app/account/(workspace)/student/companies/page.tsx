import { ActionLink, Badge, Button, Card, EmptyState, fieldClass, FormField, PageHeading, ReadError } from "@/components/ui/primitives";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { companyNameKey } from "@/features/companies/model";
import { companyApi, companyPath } from "@/features/companies/paths";
import { CompanyFacts } from "@/features/companies/profile";
import { studentCompanies } from "@/features/companies/server";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { Bookmark } from "@/features/hackathons/controls";
import { VerificationDate } from "@/features/hackathons/presentation";
import { statuses } from "@/features/internships/model";
import { placementPath, rankPlacements, skillAlternatives } from "@/features/placements/model";
import { placementSkills, studentPlacements } from "@/features/placements/server";
import { skillGapPath } from "@/features/skill-gap/model";

type Filters = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<Filters> }) {
  const identity = await requireDashboardRole("student");
  const [filters, catalog, placements, profile] = await Promise.all([
    searchParams, readSection(studentCompanies(identity)), readSection(studentPlacements(identity)),
    readSection(placementSkills(identity)),
  ]);
  const companies = catalog.ok ? catalog.data : [];
  const domains = [...new Set(companies.flatMap((company) => "domains" in company ? company.domains : []))]
    .sort((left, right) => left.localeCompare(right));
  const domain = typeof filters.domain === "string" && domains.includes(filters.domain) ? filters.domain : "";
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 150) : "";
  const bookmarked = filters.bookmarked === "1";
  const visible = companies.filter((company) => {
    if (bookmarked && !company.bookmarked) return false;
    if (!("domains" in company)) return bookmarked && !query && !domain;
    return (!domain || company.domains.includes(domain)) && (!query ||
      [company.name, ...company.domains].some((value) => value.toLowerCase().includes(query.toLowerCase())));
  });
  const matches = placements.ok ? rankPlacements(placements.data.listings, placements.data.checkedAt,
    undefined, profile.ok ? profile.data : undefined) : [];
  const retry = <ActionLink href={companyPath}>Try again</ActionLink>;

  return <>
    <PageHeading title="Company Knowledge Base" description="Explore verified employers, published role requirements and interview preparation." />
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Skill Gap Analysis</ActionLink>
      <ActionLink href={careerGuidancePath}>Career Guidance</ActionLink>
      <ActionLink href={placementPath}>Placement Recommendations</ActionLink>
    </div>
    {!catalog.ok && <ReadError message="The company catalog could not be loaded." retry={retry} />}
    {catalog.ok && <>
      {!placements.ok && <ReadError message="Verified placement roles could not be loaded." retry={retry} />}
      {!profile.ok && <ReadError message="Your personalized preparation priorities could not be loaded." retry={retry} />}
      <form method="get" action={companyPath} aria-label="Find companies" className="ui-card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Company or domain"><input className={fieldClass} name="q" maxLength={150} defaultValue={query} /></FormField>
          <FormField label="Industry domain"><select className={fieldClass} name="domain" defaultValue={domain}>
            <option value="">All domains</option>
            {domains.map((value) => <option key={value}>{value}</option>)}
          </select></FormField>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="bookmarked" value="1" defaultChecked={bookmarked} /> Bookmarks only
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">Apply filters</Button>
          <ActionLink href={companyPath}>Clear filters</ActionLink>
        </div>
      </form>
      {visible.length === 0 && <EmptyState>
        {query || domain || bookmarked ? "No companies match these filters." : "No verified companies are available yet."}
      </EmptyState>}
      {visible.map((company) => {
        const roles = matches.flatMap((match) => "company" in match.listing &&
          companyNameKey(match.listing.company) === companyNameKey(company.name) ?
          [{ ...match, listing: match.listing }] : []);
        return <Card key={company.id} title={company.name}>
          {"domains" in company ? <>
            <div><Badge tone="success">Verified company information</Badge></div>
            <CompanyFacts company={company} />
            <VerificationDate value={company.verified_at} />
            <section className="space-y-3 text-sm">
              <h3 className="font-semibold">Official role requirements</h3>
              {roles.length === 0 && placements.ok && <p className="text-muted">No verified placement postings are available in the catalog for this company. Check the official careers page.</p>}
              {roles.map(({ listing, application }) => <div key={listing.id} className="space-y-2">
                <h4 className="font-medium">{listing.title}</h4>
                {application !== "withdrawn" && <Badge>{statuses[application]}</Badge>}
                <dl className="space-y-2">
                  <div>
                    <dt className="font-medium">Published required skills</dt>
                    <dd>{listing.required_skills.map((skill) => skillAlternatives(skill).join(" or ")).join(", ") || "Unspecified in the source"}</dd>
                  </div>
                  <div>
                    <dt className="font-medium">Published academic eligibility</dt>
                    <dd className="space-y-1">
                      {listing.academic_eligibility && <p>{listing.academic_eligibility}</p>}
                      {!listing.academic_eligibility && listing.branch_names && <p>Fields of study: {listing.branch_names}</p>}
                      {listing.min_cgpa !== null && <p>Minimum CGPA: {listing.min_cgpa} out of {listing.cgpa_scale}</p>}
                      <p>Check the official posting for the full eligibility criteria.</p>
                    </dd>
                  </div>
                </dl>
                <a className="ui-link" href={listing.source_url} rel="noreferrer">Official posting for {listing.title}</a>
                <VerificationDate value={listing.verified_at} />
              </div>)}
              {roles.length > 0 && <ActionLink href={placementPath + "?q=" + encodeURIComponent(company.name)}>
                View placement recommendations for {company.name}
              </ActionLink>}
            </section>
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">Interview practice suggestions</h3>
              <p>{company.preparation}</p>
              {roles.filter(({ reasons, missing, practice, priorities }) => reasons.length || missing.length || practice.length || priorities.length)
                .map(({ listing, reasons, missing, practice, priorities }) => <div key={listing.id} className="space-y-1">
                  <h4 className="font-medium">From your profile for {listing.title}</h4>
                  <ul className="list-disc space-y-1 ps-5">
                    {reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    {missing.length > 0 && <li>Build skill areas missing from your profile. {missing.join(", ")}.</li>}
                    {practice.length > 0 && <li>Prepare examples of your self-reported skills. {practice.join(", ")}.</li>}
                    {priorities.length > 0 && <li>Work on related career-path skills. {priorities.join(", ")}.</li>}
                  </ul>
                </div>)}
            </section>
          </> : <p className="text-sm text-muted">This company profile has been withdrawn. You can remove your bookmark.</p>}
          <Bookmark key={String(company.bookmarked)} api={companyApi} id={company.id} name={company.name} bookmarked={company.bookmarked} />
        </Card>;
      })}
    </>}
  </>;
}
