"use client";

import { useEffect, useRef, useState } from "react";

async function readResponse<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "This operation could not be completed.");
  return payload.data as T;
}

export function useLearningRead<T>(path: string | null, revision: number) {
  const [attempt, setAttempt] = useState(0);
  const key = path ? path + "#" + revision + "." + attempt : null;
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!path || !key) return;
    const controller = new AbortController();
    async function load(url: string, requestKey: string) {
      try {
        const data = await readResponse<T>(await fetch(url, { cache: "no-store", signal: controller.signal }));
        if (!controller.signal.aborted) setResult({ key: requestKey, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key: requestKey, error: error instanceof Error ? error.message : "Try again." });
      }
    }
    void load(path, key);
    return () => controller.abort();
  }, [path, key]);

  return { ...current, loading: !!path && !current, retry: () => setAttempt((value) => value + 1) };
}

export function useLearningMutation() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const request = useRef<{ key: string; id: string }>(undefined);

  async function save(path: string, method: "POST" | "PATCH", payload: Record<string, unknown>) {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setError("");
    const key = path + JSON.stringify(payload);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    try {
      await readResponse(await fetch(path, { method, headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: request.current.id }) }));
      request.current = undefined;
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "The change could not be saved. Try again.");
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { pending, error, save };
}
