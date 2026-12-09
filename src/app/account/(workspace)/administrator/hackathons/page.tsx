import { ActionLink, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { OpportunityForm } from "@/features/hackathons/controls";
import { hackathonAdminPath, registrationStatus } from "@/features/hackathons/model";
import { RegistrationBadge, VerificationDate } from "@/features/hackathons/presentation";
import { managedOpportunities } from "@/features/hackathons/server";

export default async function Page() {
  const identity = await requireDashboardRole("administrator");
  const catalog = await readSection(managedOpportunities(identity));

  return <>
    <PageHeading title="Manage Hackathon Opportunities"
      description="Review organizer sources, maintain verified listings, and withdraw verification when details cannot be confirmed." />
    {!catalog.ok ? <ReadError message="Hackathon opportunities could not be loaded."
      retry={<ActionLink href={hackathonAdminPath}>Try again</ActionLink>} /> : <>
      <Card title="Add an opportunity"><OpportunityForm /></Card>
      {catalog.data.opportunities.length === 0 && <EmptyState>No opportunities have been added.</EmptyState>}
      {catalog.data.opportunities.map((opportunity) => <Card key={opportunity.id} title={opportunity.name}>
        <RegistrationBadge status={registrationStatus(opportunity, catalog.data.checkedAt)} />
        {opportunity.verified_at && <VerificationDate value={opportunity.verified_at} />}
        <details>
          <summary className="mb-3 cursor-pointer font-semibold">Edit opportunity</summary>
          <p className="mb-3 text-sm text-muted">Saving with the verification box unchecked withdraws the listing from discovery.</p>
          <OpportunityForm key={opportunity.revision} opportunity={opportunity} />
        </details>
      </Card>)}
    </>}
  </>;
}
