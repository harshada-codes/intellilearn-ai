import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/primitives";
import { requireAcademicPage } from "@/features/academics/server";
import type { Filters } from "@/features/teacher-analytics/analytics";
import { teacherViews, type TeacherView } from "@/features/teacher-analytics/model";
import { TeacherInsights } from "@/features/teacher-analytics/workspace";

export default async function Page({ params, searchParams }: {
  params: Promise<{ insight: string }>; searchParams: Promise<Filters>;
}) {
  const { insight } = await params;
  if (!Object.hasOwn(teacherViews, insight)) notFound();
  const identity = await requireAcademicPage("teacher");
  const filters = await searchParams;
  return <Suspense fallback={<Skeleton label="Loading teaching information…" />}>
    <TeacherInsights identity={identity} view={insight as TeacherView} filters={filters} />
  </Suspense>;
}
