import { requireAcademicPage } from "@/features/academics/server";
import { StudentProgression } from "@/features/progression/student";

export default async function Page() {
  await requireAcademicPage("student");
  return <StudentProgression />;
}
