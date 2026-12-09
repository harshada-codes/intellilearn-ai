"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { BookOpen, Building2, ChartLine, ChevronDown, ChevronRight, ClipboardList, Compass, FolderKanban, House, ListChecks, Menu, MessageCircle, Target, Users, X, type LucideIcon } from "lucide-react";
import { AuthForm } from "@/features/auth/form";
import { roleLabels, rolePaths, type Role } from "@/features/auth/paths";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { sections } from "@/features/institution/model";
import { Brand } from "@/components/ui/brand";
import { Button, Dialog } from "@/components/ui/primitives";
import { ThemeControl } from "@/components/ui/theme";
import { skillGapPath } from "@/features/skill-gap/model";
import { projectRecommendationsPath } from "@/features/project-recommendations/paths";
import { hackathonAdminPath, hackathonPath } from "@/features/hackathons/model";
import { internshipAdminPath, internshipPath } from "@/features/internships/model";
import { placementManagePath, placementPath } from "@/features/placements/model";
import { companyManagePath, companyPath } from "@/features/companies/paths";

type NavItem = { href: string; label: string; icon: LucideIcon };

const roleNavigation: Record<Role, readonly NavItem[]> = {
  student: [
    { href: "/account/student/academics", label: "Academic profile", icon: BookOpen },
    { href: "/account/student/progression", label: "Semester progression", icon: ClipboardList },
    { href: "/account/student/weak-areas", label: "Weak areas", icon: Target },
    { href: "/account/student/personalized-learning", label: "Personalized Learning", icon: ListChecks },
    { href: skillGapPath, label: "Skill Gap Analysis", icon: Target },
    { href: careerGuidancePath, label: "Career Guidance", icon: Compass },
    { href: projectRecommendationsPath, label: "Project Recommendations", icon: FolderKanban },
    { href: hackathonPath, label: "Hackathon Recommendations", icon: Compass },
    { href: internshipPath, label: "Internship Guidance", icon: Compass },
    { href: placementPath, label: "Placement Recommendations", icon: Compass },
    { href: companyPath, label: "Company Knowledge Base", icon: Building2 },
    { href: "/account/student/ai-tutor", label: "AI Tutor", icon: MessageCircle },
    { href: "/account/student/predictions", label: "Performance prediction", icon: ChartLine },
  ],
  teacher: [
    { href: "/account/teacher/allocations", label: "My allocations", icon: Users },
    { href: "/account/teacher/roster", label: "Student roster", icon: Users },
    { href: "/account/teacher/academics", label: "Academic records", icon: ClipboardList },
    { href: "/account/teacher/analytics", label: "Academic analytics", icon: ChartLine },
    { href: "/account/teacher/weak-areas", label: "Weak area insights", icon: Target },
  ],
  administrator: [
    { href: "/account/administrator/accounts", label: "Manage accounts", icon: Users },
    { href: "/account/administrator/institution", label: "Institutional management", icon: Building2 },
    { href: "/account/administrator/students", label: "Student academic management", icon: BookOpen },
    { href: "/account/administrator/prediction-models", label: "Prediction models", icon: ChartLine },
    { href: hackathonAdminPath, label: "Manage Hackathons", icon: Compass },
    { href: internshipAdminPath, label: "Manage Internships", icon: Compass },
    { href: placementManagePath("administrator"), label: "Manage Placements", icon: Compass },
    { href: companyManagePath("administrator"), label: "Manage Companies", icon: Building2 },
  ],
  placement_officer: [
    { href: placementManagePath("placement_officer"), label: "Manage Placements", icon: Compass },
    { href: companyManagePath("placement_officer"), label: "Manage Companies", icon: Building2 },
  ],
  recruiter: [{ href: placementManagePath("recruiter"), label: "Recruiter Placements", icon: Compass }],
};

function isWithin(path: string, href: string) {
  return path === href || path.startsWith(href + "/");
}

function WorkspaceLinks({ role, path, onSelect }: { role: Role; path: string; onSelect?: () => void }) {
  const overview = rolePaths[role];
  const items = [{ href: overview, label: "Overview", icon: House }, ...roleNavigation[role]];
  return <nav aria-label="Workspace" className="grid gap-1">
    {items.map(({ href, label, icon: Icon }) => {
      const active = href === overview ? path === overview : isWithin(path, href);
      return <Link key={href} href={href} prefetch={false} onClick={onSelect}
        aria-current={path === href ? "page" : active ? "location" : undefined}
        className={"flex min-h-11 items-center gap-2.5 rounded-lg border-s-2 px-3 py-2 text-sm font-medium " +
          (active ? "border-primary bg-selected font-semibold text-link" : "border-transparent text-muted hover:bg-subtle hover:text-ink")}>
        <Icon aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />
        <span>{label}</span>
      </Link>;
    })}
  </nav>;
}

function Breadcrumbs({ role, path }: { role: Role; path: string }) {
  const parent = roleNavigation[role].find(({ href }) => isWithin(path, href));
  if (!parent) return null;
  const section = path.startsWith("/account/administrator/institution/")
    ? sections.find(({ id }) => path.endsWith("/" + id)) : undefined;
  return <nav aria-label="Breadcrumb" className="min-w-0">
    <ol className="flex flex-wrap items-center gap-1.5 text-sm">
      <li><Link href={rolePaths[role]} prefetch={false} className="ui-link">Overview</Link></li>
      <li aria-hidden="true"><ChevronRight size={14} /></li>
      <li aria-current={section ? undefined : "page"}>
        {section ? <Link href={parent.href} prefetch={false} className="ui-link">{parent.label}</Link> : parent.label}
      </li>
      {section && <><li aria-hidden="true"><ChevronRight size={14} /></li><li aria-current="page">{section.title}</li></>}
    </ol>
  </nav>;
}

function AccountControls({ name, role }: { name: string; role: Role }) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const initials = name.trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  return <details ref={details} className="relative shrink-0"
    onKeyDown={(event) => {
      if (event.key === "Escape" && details.current?.open) {
        details.current.open = false;
        summary.current?.focus();
      }
    }}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
    <summary id="workspace-account-controls" ref={summary} className="ui-button ui-button--quiet list-none px-1.5 [&::-webkit-details-marker]:hidden">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-selected text-xs text-link">{initials || "A"}</span>
      <span className="sr-only">Account for </span>
      <span className="sr-only lg:not-sr-only lg:inline lg:max-w-32 lg:truncate">{name}</span>
      <ChevronDown aria-hidden="true" size={16} strokeWidth={1.75} />
    </summary>
    <div className="absolute end-0 top-full z-30 mt-2 w-[min(17rem,calc(100vw-2rem))] space-y-4 rounded-xl border border-line bg-surface p-4 shadow-lg">
      <div className="space-y-1 border-b border-line pb-3">
        <p className="break-words text-sm font-semibold">{name}</p>
        <p className="text-xs text-muted">{roleLabels[role]}</p>
      </div>
      <ThemeControl />
      <AuthForm operation="logout" submit="Sign out" compact />
    </div>
  </details>;
}

export function Workspace({ role, name, children }: { role: Role; name: string; children: ReactNode }) {
  const path = usePathname();
  const previousPath = useRef(path);
  const dialog = useRef<HTMLDialogElement>(null);
  const drawerButton = useRef<HTMLButtonElement>(null);
  const drawerNavigation = useRef(false);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    function recheckRestoredPage(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", recheckRestoredPage);
    return () => window.removeEventListener("pageshow", recheckRestoredPage);
  }, []);

  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    if (dialog.current?.open) {
      drawerNavigation.current = true;
      dialog.current.close();
    }
    const heading = main.current?.querySelector("h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    } else {
      main.current?.focus();
    }
  }, [path]);

  return <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3">Skip to content</a>
    <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-e border-line bg-surface lg:flex lg:flex-col">
      <div className="flex min-h-16 items-center border-b border-line px-5"><Brand href={rolePaths[role]} /></div>
      <div className="space-y-3 px-3 py-5">
        <p className="ps-3 text-xs font-semibold text-muted">{roleLabels[role]}</p>
        <WorkspaceLinks role={role} path={path} />
      </div>
    </aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-2 border-b border-line bg-surface px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" ref={drawerButton} aria-label="Open navigation" aria-haspopup="dialog"
            className="ui-button ui-button--quiet lg:hidden" onClick={() => {
              drawerNavigation.current = false;
              dialog.current?.showModal();
            }}><Menu aria-hidden="true" size={20} strokeWidth={1.75} /></button>
          <div className="lg:hidden"><Brand href={rolePaths[role]} /></div>
        </div>
        <div className="hidden min-w-0 flex-1 lg:block"><Breadcrumbs role={role} path={path} /></div>
        <AccountControls name={name} role={role} />
      </header>
      <Dialog ref={dialog} aria-labelledby="workspace-menu-title"
        className="fixed inset-y-0 start-0 end-auto m-0 h-dvh max-h-none w-[min(19rem,calc(100vw-2rem))] max-w-none rounded-none p-4"
        onClose={() => { if (!drawerNavigation.current) drawerButton.current?.focus(); }}
        onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}>
        <div className="mb-5 flex items-center justify-between gap-2 border-b border-line pb-3">
          <h2 id="workspace-menu-title" className="text-base font-semibold">Navigation</h2>
          <Button variant="quiet" aria-label="Close navigation" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" size={20} strokeWidth={1.75} />
          </Button>
        </div>
        <p className="mb-3 px-3 text-xs font-semibold text-muted">{roleLabels[role]}</p>
        <WorkspaceLinks role={role} path={path} onSelect={() => dialog.current?.close()} />
      </Dialog>
      <main ref={main} id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[90rem] space-y-6 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <div className="empty:hidden lg:hidden"><Breadcrumbs role={role} path={path} /></div>
        {children}
      </main>
    </div>
  </div>;
}
