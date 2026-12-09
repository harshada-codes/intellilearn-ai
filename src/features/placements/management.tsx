import { ActionLink, Badge, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { VerificationDate } from "@/features/hackathons/presentation";
import { PlacementForm, PlacementWorkflow } from "./controls";
import { placementManagePath, type PlacementManagementRole } from "./model";
import { managedPlacements } from "./server";

const labels = {
  draft: "Draft", submitted: "Submitted for review", verified: "Verified",
  published: "Published", withdrawn: "Withdrawn",
} as const;

export async function PlacementManagement({ role }: { role: PlacementManagementRole }) {
  const identity = await requireDashboardRole(role);
  const catalog = await readSection(managedPlacements(identity));
  const recruiter = role === "recruiter";
  return <>
    <PageHeading title={recruiter ? "Recruiter Placements" : "Manage Placements"} description={recruiter
      ? "Submit official graduate openings from your verified company for review."
      : "Check employer postings, publish verified roles, and withdraw vacancies when their details change."} />
    {!catalog.ok ? <ReadError message="The placement workspace could not be loaded."
      retry={<ActionLink href={placementManagePath(role)}>Try again</ActionLink>} /> : <>
      <Card title="Add a placement"><PlacementForm company={catalog.data.company} /></Card>
      {catalog.data.listings.length === 0 && <EmptyState>No placements have been added.</EmptyState>}
      {catalog.data.listings.map((listing) => <Card key={listing.id} title={listing.title}>
        <p>{listing.company}</p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Badge tone={listing.status === "published" ? "success" : "neutral"}>{labels[listing.status]}</Badge>
          <a className="ui-link" href={listing.source_url} rel="noreferrer">Official posting</a>
          {listing.application_url && <a className="ui-link" href={listing.application_url} rel="noreferrer">Official application</a>}
          {listing.compensation_source_url && <a className="ui-link" href={listing.compensation_source_url} rel="noreferrer">Compensation source</a>}
        </div>
        {listing.verified_at && <VerificationDate value={listing.verified_at} />}
        {listing.academic_eligibility && <p className="text-sm">{listing.academic_eligibility}</p>}
        {listing.compensation && <p className="text-sm">Compensation submitted for review: {listing.compensation}</p>}
        {!["verified", "published"].includes(listing.status) && <details>
          <summary className="mb-3 cursor-pointer font-semibold">Edit placement</summary>
          <PlacementForm key={listing.revision} listing={listing} company={catalog.data.company} />
        </details>}
        <PlacementWorkflow key={listing.revision} listing={listing} recruiter={recruiter} />
      </Card>)}
    </>}
  </>;
}
