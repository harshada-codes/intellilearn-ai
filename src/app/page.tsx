
import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl items-center px-6 py-16 sm:px-12">
      <div className="border-l-4 border-indigo-600 py-2 pl-6 sm:pl-10">
        <h1 className="text-5xl font-semibold tracking-tight sm:text-7xl">
          IntelliLearn AI
        </h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-slate-700 sm:text-xl">
          Personalized Learning and Performance Prediction Platform
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Link href="/auth/login" className="rounded-lg bg-indigo-700 px-5 py-2.5 font-semibold text-white hover:bg-indigo-800">Sign in</Link>
          <Link href="/auth/register" className="font-semibold text-indigo-800 underline underline-offset-4">Create an account</Link>
        </div>
      </div>
    </main>
  );
}
