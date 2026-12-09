import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { SkillResources } from "@/features/skill-gap/resources";
import type { recommendCareerPaths } from "./model";

type CareerPath = ReturnType<typeof recommendCareerPaths>[number];

export function CareerPathRoadmap({ path }: { path: CareerPath }) {
  const { preferred, matchedInterests, verifiedMatches, reportedMatches, missing } = path;
  const stages = [
    { title: "Learn skills missing from your profile", skills: missing, showResources: true },
    { title: "Practise and document self-reported skills", skills: reportedMatches, showResources: true },
    { title: "Apply verified competencies in practice", skills: verifiedMatches, showResources: false },
  ].filter(({ skills }) => skills.length > 0);

  return <Card title={path.name}>
    <section className="space-y-2">
      <h3 className="font-semibold">Why this path is suggested</h3>
      <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
        {preferred && <li>You saved this role as a preference.</li>}
        {matchedInterests.length > 0 && <li className="break-words">Your interests match the role or its benchmark skills ({matchedInterests.join(", ")}).</li>}
        {verifiedMatches.length > 0 && <li>Verified competencies in your profile match this benchmark.</li>}
        {reportedMatches.length > 0 && <li>Self-reported skills in your profile match this benchmark.</li>}
        {verifiedMatches.length === 0 && reportedMatches.length === 0 && <li>Your profile has no recorded skill matches for this benchmark yet.</li>}
      </ul>
      <p className="text-sm text-muted">
        <a href={path.sourceUrl} className="ui-link">{path.sourceLabel}</a> · checked {path.verifiedOn}
      </p>
    </section>
    <section className="space-y-2">
      <h3 className="font-semibold">Learning roadmap</h3>
      {stages.length > 0 ? <ol className="list-decimal space-y-4 ps-5">
        {stages.map(({ title, skills, showResources }) => <li key={title} className="space-y-2">
          <h4 className="font-medium">{title}</h4>
          <ul className={showResources ? "divide-y divide-line" : "flex flex-wrap gap-2"}>
            {skills.map(({ code, name, resources }) => <li key={code} className={showResources ? "space-y-1 py-2" : undefined}>
              {showResources ? <><p className="text-sm font-medium">{name}</p><SkillResources resources={resources} /></>
                : <Badge tone="success">{name}</Badge>}
            </li>)}
          </ul>
        </li>)}
      </ol> : <EmptyState>No skills are available in this benchmark.</EmptyState>}
    </section>
  </Card>;
}
