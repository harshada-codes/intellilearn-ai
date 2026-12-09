import { ActionLink, Badge, Card, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { academicProfile, readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { projectIdeas } from "@/features/project-recommendations/catalog";
import { recommendProjects } from "@/features/project-recommendations/model";
import { projectRecommendationsPath } from "@/features/project-recommendations/paths";
import { savedProjects } from "@/features/project-recommendations/server";
import { ProjectProgress } from "@/features/project-recommendations/student";
import { skillGapPath } from "@/features/skill-gap/model";
import { SkillResources } from "@/features/skill-gap/resources";
import { readSkillGapRecords } from "@/features/skill-gap/server";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const [profile, progress] = await Promise.all([
    readSection(Promise.all([readSkillGapRecords(identity), academicProfile(identity)])),
    readSection(savedProjects(identity)),
  ]);
  const recommendations = profile.ok ? recommendProjects(profile.data[0],
    Array.isArray(profile.data[1].interests) ? profile.data[1].interests : [],
    typeof profile.data[1].career_goals === "string" ? profile.data[1].career_goals : "") : [];
  const saved = new Map(progress.ok ? progress.data.map((project) => [project.code, project] as const) : []);
  const matches = new Map(recommendations.map((match) => [match.idea.code, match]));
  const ideas = [...new Set([
    ...projectIdeas.filter(({ code }) => saved.has(code)),
    ...recommendations.map(({ idea }) => idea),
  ])];
  const retry = <ActionLink href={projectRecommendationsPath}>Try again</ActionLink>;

  return <>
    <PageHeading title="Project Recommendations"
      description="Find project ideas you can build based on your skills, interests and career goals." />
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Edit skills and preferred roles</ActionLink>
      <ActionLink href="/account/student/academics">Edit interests and goals</ActionLink>
      <ActionLink href={careerGuidancePath}>Explore career paths</ActionLink>
    </div>
    {!profile.ok && <ReadError message="Personalized recommendations could not be loaded." retry={retry} />}
    {!progress.ok && <ReadError message="Saved projects and milestone progress could not be loaded." retry={retry} />}
    {profile.ok && recommendations.length === 0 && <EmptyState>No project ideas match your current profile. Add a skill, interest, career goal or preferred role to explore suggestions.</EmptyState>}
    {ideas.map((idea) => {
      const match = matches.get(idea.code);
      return <Card key={idea.code} title={idea.title}>
        <div className="flex flex-wrap gap-2"><Badge tone="info">Suggested project idea</Badge><Badge>{idea.difficulty}</Badge></div>
        <p>{idea.description}</p>
        {match && <section className="space-y-2">
          <h3 className="font-semibold">Why this project is recommended</h3>
          <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
            {match.path?.preferred && <li>Supports your preferred career path, {match.path.name}.</li>}
            {match.matchedInterests.length > 0 && <li className="break-words">Matches your interests in {match.matchedInterests.join(", ")}.</li>}
            {match.goalTopics.length > 0 && <li>Supports topics in your career goals ({match.goalTopics.join(", ")}).</li>}
            {match.verifiedSkills.length > 0 && <li>Applies verified skills in your profile ({match.verifiedSkills.join(", ")}).</li>}
            {match.reportedSkills.length > 0 && <li>Builds on your self-reported skills ({match.reportedSkills.join(", ")}).</li>}
            {match.missingSkills.length > 0 && <li>Helps you practise skills missing from your career benchmark profile ({match.missingSkills.join(", ")}).</li>}
          </ul>
        </section>}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold">Prerequisites</dt><dd>{idea.prerequisites}</dd></div>
          <div><dt className="font-semibold">Technology stack</dt><dd>{idea.stack.join(", ")}</dd></div>
        </dl>
        <ProjectProgress code={idea.code} milestones={idea.milestones} initial={saved.get(idea.code)} available={progress.ok} />
        <section className="space-y-2">
          <h3 className="font-semibold">Expected learning outcomes</h3>
          <ul className="list-disc space-y-1 ps-5 text-sm">{idea.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
        </section>
        <section className="space-y-2">
          <h3 className="font-semibold">Verified learning resources</h3>
          <SkillResources resources={match?.resources ?? idea.resources} />
        </section>
      </Card>;
    })}
  </>;
}
