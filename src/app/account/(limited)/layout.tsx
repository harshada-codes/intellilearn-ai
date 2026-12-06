import type { ReactNode } from "react";
import { AuthForm } from "@/features/auth/form";
import { Brand } from "@/components/ui/brand";
import { ThemeControl } from "@/components/ui/theme";

export default function LimitedAccountLayout({ children }: { children: ReactNode }) {
  return <>
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Brand />
        <div className="flex items-center gap-2"><ThemeControl compact /><AuthForm operation="logout" submit="Sign out" compact /></div>
      </div>
    </header>
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">{children}</main>
  </>;
}
