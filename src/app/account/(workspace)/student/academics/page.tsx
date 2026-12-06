import { requireAcademicPage } from "@/features/academics/server";
import { StudentAcademics } from "@/features/academics/student";

export default async function Page() {
  await requireAcademicPage("student");
  return <StudentAcademics />;
}
