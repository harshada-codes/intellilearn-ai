import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "@/app/globals.css";

const geist = localFont({ src: "./fonts/Geist-Variable.woff2", display: "swap", weight: "100 900", variable: "--font-geist" });
const themeScript = 'try{var t=localStorage.getItem("intellilearn-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t}}catch{}';

export const metadata: Metadata = {
  title: "IntelliLearn AI",
  description: "Academic records and institutional workflows for students, educators and administrators.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={geist.variable} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</body>
  </html>;
}
