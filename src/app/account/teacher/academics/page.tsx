import { requireAcademicPage } from "@/features/academics/server";
import { TeacherAcademics } from "@/features/academics/teacher";

export default async function Page() {
  await requireAcademicPage("teacher");
  return <TeacherAcademics />;
}
