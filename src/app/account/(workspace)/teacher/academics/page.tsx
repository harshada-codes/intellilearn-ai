import { requireAcademicPage } from "@/features/academics/server";
import { TeacherAcademics } from "@/features/academics/teacher";
import { isUuid } from "@/features/auth/validation";
import { Notice } from "@/components/ui/primitives";
import { academicAllocation } from "@/features/teacher-analytics/server";

export default async function Page({ searchParams }: { searchParams: Promise<{ allocation?: string }> }) {
  const identity = await requireAcademicPage("teacher");
  const { allocation } = await searchParams;
  const selected = isUuid(allocation) ? await academicAllocation(identity, allocation) : undefined;
  return <>
    {allocation !== undefined && !selected && <Notice tone="attention">The requested allocation is unavailable.</Notice>}
    <TeacherAcademics key={selected ? allocation : "default"} initial={selected} />
  </>;
}
