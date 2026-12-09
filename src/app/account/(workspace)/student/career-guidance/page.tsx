import { ActionLink, EmptyState, PageHeading, ReadError } from "@/components/ui/primitives";
import { careerGuidancePath, recommendCareerPaths } from "@/features/career-guidance/model";
import { CareerPathRoadmap } from "@/features/career-guidance/student";
import { academicProfile, readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { skillGapPath } from "@/features/skill-gap/model";
import { readSkillGapRecords } from "@/features/skill-gap/server";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const result = await readSection(Promise.all([readSkillGapRecords(identity), academicProfile(identity)]));
  const heading = <PageHeading title="Career Guidance"
    description="Explore career paths based on your saved roles, interests and recorded skills." />;

  if (!result.ok) return <>
    {heading}
    <ReadError message="Career Guidance could not be loaded."
      retry={<a href={careerGuidancePath} className="ui-button">Try again</a>} />
  </>;

  const [records, profile] = result.data;
  const paths = recommendCareerPaths(records, Array.isArray(profile.interests) ? profile.interests : []);

  return <>
    {heading}
    <div className="flex flex-wrap gap-2">
      <ActionLink href={skillGapPath}>Edit skills and preferred roles</ActionLink>
      <ActionLink href="/account/student/academics">Edit interests in Academic Profile</ActionLink>
    </div>
    {records.roles.length === 0 ? <EmptyState>No verified career-role benchmarks are available yet.</EmptyState>
      : paths.length === 0 ? <EmptyState>No paths match your profile in the current catalog. Add a role preference, skill or interest to explore matches.</EmptyState>
        : paths.map((path) => <CareerPathRoadmap key={path.code} path={path} />)}
  </>;
}
