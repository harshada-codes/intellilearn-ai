import { ActionLink, Badge, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { VerificationDate } from "@/features/hackathons/presentation";
import { placementManagePath } from "@/features/placements/model";
import { CompanyEditor } from "./controls";
import { companyManagePath, type CompanyManager } from "./paths";
import { CompanyFacts } from "./profile";
import { managedCompanies } from "./server";

export async function CompanyManagement({ role }: { role: CompanyManager }) {
  const identity = await requireDashboardRole(role);
  const catalog = await readSection(managedCompanies(identity));
  return <>
    <PageHeading title="Manage Company Knowledge Base"
      description="Review official company sources, publish profiles and withdraw outdated information." />
    <div><ActionLink href={placementManagePath(role)}>Manage role requirements in Placements</ActionLink></div>
    {!catalog.ok ? <ReadError message="The company catalog could not be loaded."
      retry={<ActionLink href={companyManagePath(role)}>Try again</ActionLink>} /> : <>
      <Card title="Add a company"><CompanyEditor /></Card>
      {catalog.data.length === 0 && <EmptyState>No companies have been added.</EmptyState>}
      {catalog.data.map((company) => <Card key={company.id} title={company.name}>
        <div><Badge tone={company.status === "published" ? "success" : "neutral"}>{company.status}</Badge></div>
        <CompanyFacts company={company} />
        <p className="text-sm"><strong>Interview practice suggestions</strong> {company.preparation}</p>
        {company.verified_at && <VerificationDate value={company.verified_at} />}
        <CompanyEditor key={company.revision} company={company} />
      </Card>)}
    </>}
  </>;
}
