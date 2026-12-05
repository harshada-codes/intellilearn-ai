
"use client";

export default function AccountError({ reset }: { reset: () => void }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-semibold">Account status unavailable</h1>
      <p className="text-slate-700">We could not check your account. Please try again shortly.</p>
      <button className="font-semibold text-indigo-800 underline" onClick={reset}>Try again</button>
    </section>
  );
}
