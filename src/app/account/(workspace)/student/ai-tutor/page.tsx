import { ActionLink, Notice, PageHeading, ReadError } from "@/components/ui/primitives";
import { tutorLimits } from "@/features/ai-tutor/config";
import { tutorPilotAllows } from "@/features/ai-tutor/eligibility";
import { conversations, tutorContext } from "@/features/ai-tutor/server";
import { StudentTutor } from "@/features/ai-tutor/student";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const heading = <PageHeading title="AI Tutor"
    description="Ask academic questions, revise concepts, and practise with Gemini. Generated replies can contain errors. Check important details against your course materials." />;
  const result = await readSection((async () => {
    if (!(await tutorPilotAllows(identity))) return null;
    return Promise.all([conversations(identity, null), tutorContext(identity)]);
  })());
  if (result.ok && !result.data) {
    return <>{heading}<Notice>AI Tutor is available to approved adult pilot accounts.</Notice></>;
  }
  return <>{heading}
    {result.ok && result.data ? <StudentTutor initialList={result.data[0]} context={result.data[1]} inputCharacters={tutorLimits().inputCharacters} />
      : <ReadError message="Tutor conversations could not be loaded."
        retry={<ActionLink href="/account/student/ai-tutor">Try again</ActionLink>} />}
  </>;
}
