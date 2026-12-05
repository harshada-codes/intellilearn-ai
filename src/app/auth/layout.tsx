
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthenticationLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-indigo-50/65">
      <header className="border-b border-indigo-100 bg-white">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" className="font-semibold tracking-tight text-indigo-950">IntelliLearn AI</Link>
          <Link href="/auth/login" className="text-sm font-medium text-indigo-800 hover:underline">Sign in</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-lg px-5 py-10 sm:px-8 sm:py-16">
        <div className="space-y-6 rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm sm:p-8">{children}</div>
      </main>
    </div>
  );
}
