import "server-only";

import { operatorClient, type Identity } from "@/features/auth/server";
import { invalid, RequestError } from "@/features/auth/validation";
import { projectIdeas } from "./catalog";
import type { SavedProject } from "./paths";

export function projectRecommendationsUnavailable() {
  return new RequestError(503, "projects_unavailable", "Project progress is temporarily unavailable. Try again.");
}

export function readProjectChange(input: Record<string, unknown>) {
  const idea = projectIdeas.find(({ code }) => code === input.projectCode);
  if (!idea || Object.keys(input).some((key) => !["projectCode", "expectedRevision", "completed"].includes(key))) {
    invalid("Choose a valid suggested project.");
  }
  if (!Object.hasOwn(input, "expectedRevision") && !Object.hasOwn(input, "completed")) {
    return { projectCode: idea.code };
  }
  const { expectedRevision, completed } = input;
  if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision)
    || expectedRevision < 1 || expectedRevision >= 2147483647
    || !Array.isArray(completed) || completed.length > idea.milestones.length
    || new Set(completed).size !== completed.length
    || completed.some((code) => !idea.milestones.some((milestone) => milestone.code === code))) {
    invalid("Check the selected project milestones and revision.");
  }
  return {
    projectCode: idea.code, expectedRevision,
    completed: idea.milestones.filter(({ code }) => completed.includes(code)).map(({ code }) => code),
  };
}

export async function savedProjects(identity: Identity, change?: ReturnType<typeof readProjectChange>) {
  const { data, error } = await operatorClient().rpc("project_recommendations_student", {
    p_actor: identity.user, p_session: identity.session, p_project: change?.projectCode,
    p_revision: change?.expectedRevision, p_completed: change?.completed,
  });
  if (error?.code === "42501") throw new RequestError(403, "forbidden", "You do not have access to these projects.");
  if (error?.message === "stale_project") {
    throw new RequestError(409, "stale_project", "This project changed. Reload the page before updating progress.");
  }
  if (error || !Array.isArray(data)) throw projectRecommendationsUnavailable();
  return data as SavedProject[];
}
