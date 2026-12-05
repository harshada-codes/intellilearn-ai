import type { ReactNode } from "react";
import { institutionPage } from "@/features/institution/server";

export default async function InstitutionLayout({ children }: { children: ReactNode }) {
  await institutionPage("administrator");
  return children;
}
