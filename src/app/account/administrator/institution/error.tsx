"use client";

export default function InstitutionError({ reset }: { reset: () => void }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h1 className="text-xl font-semibold">Institutional records unavailable</h1>
      <button type="button" className="font-semibold text-indigo-800 underline" onClick={reset}>Try again</button>
    </section>
  );
}
