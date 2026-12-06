import type { ReactNode } from "react";
import { institutionPage } from "@/features/institution/server";

export default async function AllocationsLayout({ children }: { children: ReactNode }) {
  await institutionPage("teacher");
  return children;
}
