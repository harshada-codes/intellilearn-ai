import "server-only";

import type { AcademicList, AcademicRow } from "@/features/academics/model";
import type { Identity } from "@/features/auth/server";
import { careerGuidancePath } from "@/features/career-guidance/model";
import { companyPath } from "@/features/companies/paths";
import { studentCompanies } from "@/features/companies/server";
import { academicProfile, academicRows, readSection, type Read } from "@/features/dashboard/data";
import { gradeComparison, gradeFields, gradeValue, placementLabel } from "@/features/growth/model";
import { semesterResult, studyPlan, studyPlans } from "@/features/growth/server";
import { hackathonPath } from "@/features/hackathons/model";
import { studentOpportunities } from "@/features/hackathons/server";
import { internshipPath } from "@/features/internships/model";
import { studentInternships } from "@/features/internships/server";
import { learningPage, objectives } from "@/features/personalized-learning/model";
import { placementPath } from "@/features/placements/model";
import { studentPlacements } from "@/features/placements/server";
import { projectIdeas } from "@/features/project-recommendations/catalog";
import { projectRecommendationsPath } from "@/features/project-recommendations/paths";
import { savedProjects } from "@/features/project-recommendations/server";
import { compareCareerRoles, skillGapPath } from "@/features/skill-gap/model";
import { readSkillGapRecords } from "@/features/skill-gap/server";
import { readWeakAreas } from "@/features/weak-areas/server";
import { completedActivities, earlierPractice, journeyDay, timeline, type Milestone } from "./model";

const progressionPath = "/account/student/progression";
const weakAreasPath = "/account/student/weak-areas";

async function academicMilestones(identity: Identity) {
  const items: Milestone[] = [];
  const terms: { enrollment: AcademicRow; result?: AcademicRow }[] = [];
  let unavailable = false;
  let offset: number | null = 0;
  while (offset !== null) {
    const page: Read<AcademicList> = await readSection(academicRows(identity, "student", "enrollments", undefined, offset));
    if (!page.ok) return { items, terms, unavailable: true };
    for (const enrollment of page.data.items) {
      const { id, status, starts_on, ends_before, end_reason, session } = enrollment;
      const detail = `${placementLabel(enrollment)} · ${session}`;
      if (typeof starts_on !== "string") continue;
      items.push({ key: `enrollment-${id}`, date: starts_on, kind: "academic",
        title: status === "scheduled" ? "Enrollment scheduled" : "Semester enrollment began",
        detail, href: progressionPath, action: "Semester progression" });
      if (status === "scheduled") continue;
      if (status === "ended" && typeof ends_before === "string") items.push({
        key: `enrollment-end-${id}`, date: ends_before, kind: "academic", title: "Semester enrollment ended",
        detail: end_reason ? `${detail} · ${end_reason === "completed" ? "Completed" : end_reason === "transfer" ? "Transfer" : "Withdrawal"}` : detail,
        href: progressionPath, action: "Semester progression",
      });
    }
    const eligible = page.data.items.filter(({ status }) => status !== "scheduled");
    for (let start = 0; start < eligible.length; start += 5) {
      const batch = await Promise.all(eligible.slice(start, start + 5).map(async (enrollment) => ({
        enrollment, ...await semesterResult(identity, enrollment),
      })));
      for (const { enrollment, results, result } of batch) {
        terms.push({ enrollment, result });
        if (!results.ok) unavailable = true;
        if (typeof result?.published_on !== "string") continue;
        const grades = gradeFields.flatMap((field) => {
          const grade = gradeValue(result, field);
          return grade ? [`${field.toUpperCase()} ${grade.label}`] : [];
        });
        items.push({ key: `result-${result.id}`, date: result.published_on, kind: "academic",
          title: "Official semester result issued",
          detail: [placementLabel(enrollment), enrollment.session, result.result_code, ...grades].filter(Boolean).join(" · "),
          href: "/account/student/academics", action: "Academic profile and marks" });
      }
    }
    offset = page.data.nextOffset;
  }
  return { items, terms, unavailable };
}

async function studyHistory(identity: Identity, cursor?: string) {
  const list = await studyPlans(identity, cursor);
  if (!list.ok) return { plans: [], nextCursor: null, unavailable: true };
  const { currentPlan, items, nextCursor } = list.data;
  const summaries = !cursor && currentPlan ? [currentPlan, ...items] : items;
  const plans = [];
  for (let start = 0; start < summaries.length; start += 5) {
    plans.push(...await Promise.all(summaries.slice(start, start + 5).map(({ id }) => studyPlan(identity, id))));
  }
  return {
    plans: plans.flatMap((plan) => plan.ok ? [plan.data] : []), nextCursor,
    unavailable: plans.some((plan) => !plan.ok),
  };
}

async function bookmarks(identity: Identity) {
  const sections = [
    { label: "hackathon", href: hackathonPath, records: studentOpportunities(identity)
      .then(({ opportunities }) => opportunities.map((item) => ({ ...item, title: item.name }))) },
    { label: "internship", href: internshipPath, records: studentInternships(identity).then(({ listings }) => listings) },
    { label: "placement", href: placementPath, records: studentPlacements(identity).then(({ listings }) => listings) },
    { label: "company", href: companyPath, records: studentCompanies(identity)
      .then((companies) => companies.map((item) => ({ ...item, title: item.name }))) },
  ];
  return Promise.all(sections.map(async ({ label, href, records }) => ({ label, href, source: await readSection(records) })));
}

export async function studentJourney(identity: Identity, cursor?: string) {
  const [academic, study, weakAreas, skills, profile, projects, saved] = await Promise.all([
    academicMilestones(identity), studyHistory(identity, cursor), readSection(readWeakAreas(identity)),
    readSection(readSkillGapRecords(identity)), readSection(academicProfile(identity)),
    readSection(savedProjects(identity)), bookmarks(identity),
  ]);
  const items = academic.items;
  const guidance = [];
  const unavailable = [];
  if (academic.unavailable) unavailable.push("academic records");
  if (study.unavailable) unavailable.push("study plans");

  for (const plan of study.plans) {
    items.push({ key: `plan-${plan.id}`, date: journeyDay(plan.createdAt), kind: "learning", title: "Study plan created",
      detail: `Scheduled for ${plan.startsOn} to ${plan.endsOn}.`, href: learningPage, action: "Study plans" });
  }
  const activities = completedActivities(study.plans);
  for (const task of activities) {
    items.push({ key: `task-${task.id}`, date: journeyDay(task.completedAt), kind: "completed",
      title: task.subjectName ? `Study activity completed in ${task.subjectName}` : "Study activity completed",
      detail: objectives[task.objective].title,
      href: learningPage, action: "Study plans" });
  }

  if (!weakAreas.ok) unavailable.push("weak-area findings");
  const findings = weakAreas.ok ? weakAreas.data.items.flatMap((finding) => {
    const { status, benchmark, evidence, observedPercent, targetPercent } = finding;
    return status === "weak" && benchmark && evidence && observedPercent !== null && targetPercent !== null
      ? [{ ...finding, benchmark, observedPercent, targetPercent }] : [];
  })
    .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)) : [];
  for (const finding of findings) {
    items.push({ key: `finding-${finding.registrationId}`, date: finding.benchmark.assessedOn, kind: "finding",
      title: `Revision priority in ${finding.subjectName}`,
      detail: `${finding.benchmark.title} · ${finding.observedPercent}% observed · ${finding.targetPercent}% target`,
      href: weakAreasPath, action: "Weak-area evidence" });
  }
  const priority = findings[0];
  if (priority) {
    const previous = earlierPractice(priority, activities);
    guidance.push({ title: `Revisit ${priority.subjectName}`,
      detail: previous
        ? `You marked an activity complete on ${journeyDay(previous.completedAt)} before the benchmark assessment. Review the assessment feedback and try a different exercise for this subject.`
        : `Your released benchmark mark was ${priority.observedPercent}% against a ${priority.targetPercent}% target. Use that assessment feedback to choose your next revision activity.`,
      href: learningPage, action: "Plan revision" });
  } else if (!academic.unavailable) {
    const index = academic.terms.findIndex((term) => term.result !== undefined);
    const latest = academic.terms[index];
    const earlier = academic.terms[index + 1];
    const comparison = gradeComparison(earlier, latest, "sgpa");
    if (comparison && comparison.change < 0) guidance.push({ title: "Review your recent semester results",
      detail: `Your released SGPA changed from ${comparison.first.label} in semester ${earlier.enrollment.semester} to ${comparison.second.label} in semester ${latest.enrollment.semester}. Compare the released subject records to decide what to review first.`,
      href: "/account/student/academics", action: "Review released results" });
  }

  if (!skills.ok) unavailable.push("skills and career preferences");
  const preferred = skills.ok ? compareCareerRoles(skills.data).filter(({ code }) => skills.data.roleCodes.includes(code)) : [];
  if (skills.ok) {
    if (skills.data.skills.length) items.push({ key: "reported-skills", date: null, kind: "reported",
      title: "Technical skill profile", detail: skills.data.skills.join(", "), href: skillGapPath, action: "Skill profile" });
    for (const competency of skills.data.competencies) items.push({ key: `competency-${competency.code}`,
      date: journeyDay(competency.verifiedOn), kind: "competency", title: competency.name, detail: competency.issuer,
      href: skillGapPath, action: "Verified competency" });
    if (preferred.length) items.push({ key: "preferred-roles", date: null, kind: "preference",
      title: "Preferred career roles", detail: preferred.map(({ name }) => name).join(", "),
      href: careerGuidancePath, action: "Career guidance" });
  }
  if (!profile.ok) unavailable.push("academic profile interests");
  if (profile.ok) {
    const { interests, career_goals: goal } = profile.data;
    const detail = [Array.isArray(interests) ? interests.join(", ") : "", typeof goal === "string" ? goal : ""]
      .filter(Boolean).join(" · ");
    if (detail) items.push({ key: "career-interests", date: null, kind: "preference", title: "Career interests and goals",
      detail, href: "/account/student/academics", action: "Academic profile" });
  }

  if (!projects.ok) unavailable.push("saved projects");
  for (const project of projects.ok ? projects.data : []) {
    const idea = projectIdeas.find(({ code }) => code === project.code);
    if (!idea) continue;
    const remaining = idea.milestones.filter(({ code }) => !project.completed.includes(code));
    const count = idea.milestones.length - remaining.length;
    items.push({ key: `project-${idea.code}`, date: null, kind: "project", title: idea.title,
      detail: `${count} of ${idea.milestones.length} milestones marked complete.`,
      href: projectRecommendationsPath, action: "Project checklist" });
    const role = preferred.find(({ code }) => code === idea.roleCode);
    if (!role || !count || guidance.some(({ href }) => href === projectRecommendationsPath)) continue;
    const gap = role.missing.find(({ code }) => idea.skills.some((skill) => skill.code === code));
    guidance.push({ title: `Build on ${idea.title} for ${role.name}`,
      detail: remaining.length ? `You marked ${count} milestones complete. Your next unchecked milestone is: ${remaining[0].label}`
        : gap ? `You marked every milestone complete. Use the project to document your practice with ${gap.name}, a skill in your preferred role’s benchmark.`
          : "You marked every milestone complete. Prepare a short walkthrough of the project for your portfolio.",
      href: projectRecommendationsPath, action: "Review project progress" });
  }

  for (const { label, href, source } of saved) {
    if (!source.ok) { unavailable.push(`${label} bookmarks`); continue; }
    for (const item of source.data.filter(({ bookmarked }) => bookmarked)) items.push({
      key: `bookmark-${label}-${item.id}`, date: null, kind: "bookmark", title: item.title,
      detail: `Saved ${label}${item.verified_at === null ? " · Listing unavailable" : ""}`,
      href: `${href}?bookmarked=1`, action: `View ${label} bookmarks`,
    });
  }
  return { items: timeline(items), guidance, unavailable, nextCursor: study.nextCursor };
}
