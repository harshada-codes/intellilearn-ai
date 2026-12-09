import { ActionLink, Badge, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { VerificationDate } from "@/features/hackathons/presentation";
import { InternshipForm } from "@/features/internships/controls";
import { internshipAdminPath } from "@/features/internships/model";
import { managedInternships } from "@/features/internships/server";

export default async function Page() {
  const identity = await requireDashboardRole("administrator");
  const catalog = await readSection(managedInternships(identity));

  return <>
    <PageHeading title="Manage Internships"
      description="Review official postings, verify internship and stipend details, and withdraw listings when their details can no longer be confirmed." />
    {!catalog.ok ? <ReadError message="The internship catalog could not be loaded."
      retry={<ActionLink href={internshipAdminPath}>Try again</ActionLink>} /> : <>
      <Card title="Add an internship"><InternshipForm /></Card>
      {catalog.data.length === 0 && <EmptyState>No internships have been added.</EmptyState>}
      {catalog.data.map((listing) => <Card key={listing.id} title={listing.title}>
        <p>{listing.company}</p>
        <div className="flex flex-wrap gap-2">
          <Badge tone={listing.verified_at ? "success" : "attention"}>{listing.verified_at ? "Verified" : "Unverified"}</Badge>
          <a className="ui-link text-sm" href={listing.source_url} rel="noreferrer">Official source</a>
          {listing.stipend_source_url && <a className="ui-link text-sm" href={listing.stipend_source_url} rel="noreferrer">Stipend source</a>}
        </div>
        {listing.verified_at && <VerificationDate value={listing.verified_at} />}
        <details>
          <summary className="mb-3 cursor-pointer font-semibold">Edit internship</summary>
          <p className="mb-3 text-sm text-muted">Saving without source verification makes this listing private to Administrators. Students who bookmarked it retain an unavailable entry.</p>
          <InternshipForm key={listing.revision} listing={listing} />
        </details>
      </Card>)}
    </>}
  </>;
}
