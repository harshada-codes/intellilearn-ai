import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { Brand, BrandMark } from "@/components/ui/brand";
import { ThemeControl } from "@/components/ui/theme";

export default function AuthenticationLayout({ children }: { children: ReactNode }) {
  return <>
    <header className="border-b border-line bg-surface">
      <nav aria-label="Main navigation" className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
        <Brand />
        <ThemeControl compact />
      </nav>
    </header>
    <main className="mx-auto grid max-w-lg items-start gap-5 px-4 py-7 sm:px-6 sm:py-12 lg:max-w-5xl lg:grid-cols-[0.95fr_1.05fr] lg:gap-8">
      <aside className="hidden min-h-80 flex-col justify-between gap-10 rounded-2xl border border-line bg-selected p-8 lg:flex">
        <BrandMark className="size-14" />
        <div className="space-y-3">
          <p className="text-3xl leading-tight font-semibold tracking-tight">Your academic workspace</p>
          <p className="max-w-xs text-sm leading-6 text-muted">Sign in with your verified IntelliLearn AI account to reach the records and tools available to your role.</p>
        </div>
        <p className="flex items-center gap-2 text-sm font-medium text-link"><ShieldCheck aria-hidden="true" size={19} /> Role-based access</p>
      </aside>
      <div className="ui-card ui-elevated space-y-5 border-t-4 border-t-primary sm:!p-7">{children}</div>
    </main>
  </>;
}
