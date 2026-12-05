
import Link from "next/link";
import type { ReactNode } from "react";
import { AuthForm } from "@/features/auth/form";

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link href="/" className="font-semibold tracking-tight text-indigo-950">IntelliLearn AI</Link>
          <AuthForm operation="logout" submit="Sign out" compact />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 py-9 sm:px-8">{children}</main>
    </div>
  );
}
