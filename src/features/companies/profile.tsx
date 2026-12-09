import { Badge } from "@/components/ui/primitives";
import type { CompanyProfile } from "./model";

export function CompanyFacts({ company }: { company: CompanyProfile }) {
  return <section className="space-y-2 text-sm">
    <div className="flex flex-wrap gap-2">
      {company.domains.map((domain) => <Badge key={domain}>{domain}</Badge>)}
    </div>
    <p>{company.summary}</p>
    <div className="flex flex-wrap gap-4">
      <a className="ui-link" href={company.website_url} rel="noreferrer">Official website</a>
      <a className="ui-link" href={company.careers_url} rel="noreferrer">Official careers page</a>
      <a className="ui-link" href={company.profile_source_url} rel="noreferrer">Company profile source</a>
    </div>
    <h3 className="font-semibold">Documented recruitment process</h3>
    {company.hiring_scope && company.hiring_process && company.hiring_source_url ? <>
      <p className="font-medium">{company.hiring_scope}</p>
      <p>{company.hiring_process}</p>
      <a className="ui-link" href={company.hiring_source_url} rel="noreferrer">Official hiring guide</a>
    </> : <p className="text-muted">No official recruitment process has been verified for this profile. Check the careers page for role-specific details.</p>}
  </section>;
}
