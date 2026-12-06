import { requireAcademicPage } from "@/features/academics/server";
import { TeacherAcademics } from "@/features/academics/teacher";
import { isUuid } from "@/features/auth/validation";
import { academicRows } from "@/features/dashboard/data";

export default async function Page({ searchParams }: { searchParams: Promise<{ allocation?: string }> }) {
  const identity = await requireAcademicPage("teacher");
  const { allocation } = await searchParams;
  const selected = isUuid(allocation)
    ? (await academicRows(identity, "teacher", "allocations")).items.find((row) => row.id === allocation)
    : undefined;
  return <TeacherAcademics key={selected ? allocation : "default"} initial={selected} />;
}
