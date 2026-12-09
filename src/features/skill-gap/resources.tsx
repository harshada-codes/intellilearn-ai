import type { CareerRoleComparison } from "./model";

export function SkillResources({ resources }: { resources: CareerRoleComparison["missing"][number]["resources"] }) {
  if (resources.length === 0) return <p className="text-sm text-muted">No verified learning resource is available for this skill.</p>;
  return <ul className="space-y-1 text-sm">
    {resources.map(({ title, url, publisher, verifiedOn }) => <li key={url}>
      <a href={url} className="ui-link">{title}</a>
      <span className="text-muted"> · {publisher} · checked {verifiedOn}</span>
    </li>)}
  </ul>;
}
