import { requireAcademicPage } from "@/features/academics/server";
import { AdministratorAcademics } from "@/features/academics/administrator";

export default async function Page() {
  await requireAcademicPage("administrator");
  return <AdministratorAcademics />;
}
