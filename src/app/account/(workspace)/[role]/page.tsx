import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/primitives";
import { rolePaths, type Role } from "@/features/auth/paths";
import { readOffset } from "@/features/auth/validation";
import { requireDashboardRole } from "@/features/dashboard/identity";
import { AdministratorOverview, CareerRoleOverview, OverviewHeading, StudentOverview, TeacherOverview } from "@/features/dashboard/overview";

export default async function RoleLanding({ params, searchParams }: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ offset?: string; done?: string; allocation?: string }>;
}) {
  const { role: slug } = await params;
  const role = (Object.keys(rolePaths) as Role[]).find((value) => rolePaths[value] === "/account/" + slug);
  if (!role) notFound();

  const identity = await requireDashboardRole(role);
  const query = await searchParams;
  if (role === "administrator" && (query.offset !== undefined || query.done !== undefined)) {
    const legacy = new URLSearchParams();
    if (query.offset !== undefined) {
      try { legacy.set("offset", String(readOffset(query.offset))); } catch { notFound(); }
    }
    if (query.done === "approve" || query.done === "suspend") legacy.set("done", query.done);
    redirect("/account/administrator/accounts" + (legacy.size ? "?" + legacy : ""));
  }

  return <>
    <OverviewHeading role={role} />
    <Suspense fallback={<Skeleton label="Loading dashboard…" />}>
      {role === "student" && <StudentOverview identity={identity} />}
      {role === "teacher" && <TeacherOverview identity={identity} selectedId={query.allocation} />}
      {role === "administrator" && <AdministratorOverview identity={identity} />}
      {(role === "placement_officer" || role === "recruiter") && <CareerRoleOverview role={role} identity={identity} />}
    </Suspense>
  </>;
}
