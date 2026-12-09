import { PageHeading, ReadError } from "@/components/ui/primitives";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { readSection } from "@/features/dashboard/data";
import { skillGapPath } from "@/features/skill-gap/model";
import { skillGapWorkspace } from "@/features/skill-gap/server";
import { StudentSkillGap } from "@/features/skill-gap/student";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const workspace = await readSection(skillGapWorkspace(identity));
  return <>
    <PageHeading title="Skill Gap Analysis" description="Compare your technical skills with verified career-role benchmarks." />
    {workspace.ok ? <StudentSkillGap initial={workspace.data} />
      : <ReadError message="Skill Gap Analysis could not be loaded."
        retry={<a className="ui-button" href={skillGapPath}>Try again</a>} />}
  </>;
}
