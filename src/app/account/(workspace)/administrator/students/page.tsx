import { requireAcademicPage } from "@/features/academics/server";
import { AdministratorAcademics } from "@/features/academics/administrator";
import { ActionLink } from "@/components/ui/primitives";

export default async function Page() {
  await requireAcademicPage("administrator");
  return <>
    <ActionLink className="self-start" href="/account/administrator/weak-area-targets">Manage weak area targets</ActionLink>
    <ActionLink className="self-start" href="/account/administrator/learning-resources">Manage learning resources</ActionLink>
    <AdministratorAcademics />
  </>;
}
