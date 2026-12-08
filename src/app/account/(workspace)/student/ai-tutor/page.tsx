import { ActionLink, Notice, PageHeading, ReadError } from "@/components/ui/primitives";
import { tutorLimits, tutorPilotAllows } from "@/features/ai-tutor/config";
import { conversations, tutorContext } from "@/features/ai-tutor/server";
import { StudentTutor } from "@/features/ai-tutor/student";
import { readSection } from "@/features/dashboard/data";
import { requireDashboardRole } from "@/features/dashboard/identity";

export default async function Page() {
  const identity = await requireDashboardRole("student");
  const heading = <PageHeading title="AI Tutor"
    description="Ask academic questions, revise concepts, and practise with Gemini. Generated replies can contain errors. Check important details against your course materials." />;
  if (!tutorPilotAllows(identity.user)) {
    return <>{heading}<Notice>AI Tutor is available to approved adult pilot accounts.</Notice></>;
  }
  const result = await readSection(Promise.all([conversations(identity, null), tutorContext(identity)]));
  return <>{heading}
    {result.ok ? <StudentTutor initialList={result.data[0]} context={result.data[1]} inputCharacters={tutorLimits().inputCharacters} />
      : <ReadError message="Tutor conversations could not be loaded."
        retry={<ActionLink href="/account/student/ai-tutor">Try again</ActionLink>} />}
  </>;
}
