import { ArrowRight, BookOpen, Building2, ClipboardCheck, ShieldCheck } from "lucide-react";
import { Brand, BrandMark } from "@/components/ui/brand";
import { ActionLink } from "@/components/ui/primitives";
import { ThemeControl } from "@/components/ui/theme";

const workflows = [
  { title: "Student academic records", detail: "Review enrollment, registered subjects, released marks, attendance and issued grades.", icon: BookOpen },
  { title: "Teaching allocations", detail: "Work with your assigned rosters and submit marks and attendance for review.", icon: ClipboardCheck },
  { title: "Institutional management", detail: "Manage accounts and academic structures, then verify and publish records.", icon: Building2 },
];

export default function Home() {
  return <>
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
        <Brand />
        <ThemeControl compact />
      </div>
    </header>
    <main className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-8 sm:py-12">
      <section className="grid items-center gap-7 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
        <div className="space-y-5 lg:py-8">
          <p className="inline-flex rounded-full border border-line bg-surface px-3 py-1 text-sm font-medium text-link">IntelliLearn AI · Academic workspace</p>
          <h1 className="max-w-xl text-[clamp(2.35rem,5vw,4rem)] leading-[1.06] font-semibold tracking-[-0.055em]">A clearer view of your academic progress</h1>
          <p className="max-w-xl text-base leading-7 text-muted sm:text-lg">Bring verified academic records, teaching workflows and institutional oversight into one secure workspace.</p>
          <div className="flex flex-wrap gap-3">
            <ActionLink href="/auth/login" variant="primary">Sign in <ArrowRight aria-hidden="true" size={17} strokeWidth={1.75} /></ActionLink>
            <ActionLink href="/auth/register">Create an account</ActionLink>
          </div>
        </div>
        <figure className="ui-elevated relative overflow-hidden rounded-2xl border border-line bg-selected p-5 sm:p-8">
          <figcaption className="relative z-10 mb-5 flex items-center gap-3 text-sm font-semibold text-link">
            <BrandMark className="size-11" /> From classroom to academic record
          </figcaption>
          <span aria-hidden="true" className="absolute -end-16 -top-14 size-56 rounded-full border border-link/15" />
          <span aria-hidden="true" className="absolute -end-12 -top-12 size-44 rounded-full border border-link/15" />
          <ol className="relative grid gap-2">
            {[
              { icon: ClipboardCheck, label: "Record", text: "Teachers submit marks and attendance." },
              { icon: ShieldCheck, label: "Verify", text: "Administrators review records for release." },
              { icon: BookOpen, label: "Review", text: "Students see their released information." },
            ].map(({ icon: Icon, label, text }) => <li key={label} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5">
              <Icon aria-hidden="true" size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-data" />
              <div><p className="text-sm font-semibold">{label}</p><p className="text-sm leading-5 text-muted">{text}</p></div>
            </li>)}
          </ol>
        </figure>
      </section>
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Available today</h2>
        <ul className="grid items-stretch gap-3 md:grid-cols-3">
          {workflows.map(({ title, detail, icon: Icon }) => <li key={title} className="ui-card space-y-2">
            <Icon aria-hidden="true" size={22} strokeWidth={1.75} className="text-link" />
            <h3 className="font-semibold">{title}</h3><p className="text-sm leading-6 text-muted">{detail}</p>
          </li>)}
        </ul>
      </section>
      <section className="grid gap-2 rounded-xl border border-line bg-subtle p-5 sm:grid-cols-[1fr_2fr]">
        <h2 className="text-lg font-semibold tracking-tight">Planned for IntelliLearn AI</h2>
        <p className="text-sm leading-6 text-muted">The platform’s long-term vision includes AI-powered personalized learning and evaluated performance prediction. Both capabilities are planned for future releases.</p>
      </section>
    </main>
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-8">
        <Brand />
        <p className="text-sm text-muted">Verified records for academic work.</p>
      </div>
    </footer>
  </>;
}
