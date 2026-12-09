"use client";

import { useRef, useState } from "react";
import { Badge, Button, Notice } from "@/components/ui/primitives";
import { projectRecommendationsApi, projectRecommendationsPath, type SavedProject } from "./paths";

export function ProjectProgress({ code, milestones, initial, available }: {
  code: string;
  milestones: { code: string; label: string }[];
  initial?: SavedProject;
  available: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<{ message: string; conflict?: boolean }>();
  const running = useRef(false);

  async function update(completed?: string[]) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(undefined);
    setMessage("");
    try {
      const body = saved ? { projectCode: code, expectedRevision: saved.revision, completed } : { projectCode: code };
      const response = await fetch(projectRecommendationsApi, {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError({ message: payload.error?.message ?? "The project could not be updated.", conflict: response.status === 409 });
        return;
      }
      setSaved(payload.data);
      setMessage(saved ? "Progress saved." : "Project saved. You can now track milestones.");
    } catch {
      setError({ message: "The project could not be updated. Try again." });
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  const done = milestones.filter((milestone) => saved?.completed.includes(milestone.code)).length;

  return <section className="space-y-2">
    <h3 className="font-semibold">Implementation milestones</h3>
    {saved && <Badge tone={done === milestones.length ? "success" : "info"}>
      {done === milestones.length ? "Complete" : done === 0 ? "Saved" : "In progress"} · {done} of {milestones.length} milestones
    </Badge>}
    <ol className="list-decimal space-y-2 ps-5 text-sm">
      {milestones.map((milestone) => {
        if (!saved) return <li key={milestone.code}>{milestone.label}</li>;
        const checked = saved.completed.includes(milestone.code);
        return <li key={milestone.code}><label className="inline-flex items-start gap-2">
          <input className="mt-1" type="checkbox" checked={checked} aria-disabled={pending || !!error?.conflict}
            onChange={(event) => {
              if (error?.conflict) return;
              void update(event.target.checked ? [...saved.completed, milestone.code]
                : saved.completed.filter((value) => value !== milestone.code));
            }} />
          {milestone.label}
        </label></li>;
      })}
    </ol>
    {!saved && available && <Button variant="primary" disabled={pending} onClick={() => void update()}>
      {pending ? "Saving…" : "Save project"}
    </Button>}
    {error && <Notice tone="danger">{error.message}
      {error.conflict && <> <a className="ui-link" href={projectRecommendationsPath}>Reload projects</a></>}
    </Notice>}
    {message && <Notice tone="success">{message}</Notice>}
  </section>;
}
