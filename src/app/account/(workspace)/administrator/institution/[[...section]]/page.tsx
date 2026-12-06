import { notFound } from "next/navigation";
import { Management } from "@/features/institution/management";
import { sections, type Branch, type Semester } from "@/features/institution/model";
import { institutionalList, institutionPage } from "@/features/institution/server";
import { parseList } from "@/features/institution/validation";

export default async function Institution({
  params, searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { client, identity } = await institutionPage("administrator");
  const { section = [] } = await params;
  const active = sections.find(({ id }) => id === (section[0] ?? "branches"));
  if (!active || section.length > 1) notFound();
  const filters = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const entry of [value ?? []].flat()) {
      if (entry.trim()) filters.append(key, entry);
    }
  }
  let query;
  try { query = parseList(active.id, filters); } catch { notFound(); }
  const [results, branches, semesters] = await Promise.all([
    institutionalList(client, identity, active.id, query),
    institutionalList(client, identity, "branches", { offset: 0 }),
    institutionalList(client, identity, "semesters", { offset: 0 }),
  ]);
  return (
    <Management key={active.id + "?" + filters} section={active.id} results={results} query={query}
      branches={branches.items as Branch[]} semesters={semesters.items as Semester[]} />
  );
}
