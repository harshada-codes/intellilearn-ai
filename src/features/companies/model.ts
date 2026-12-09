export type CompanyProfile = {
  id: string;
  name: string;
  domains: string[];
  summary: string;
  website_url: string;
  careers_url: string;
  profile_source_url: string;
  hiring_scope: string | null;
  hiring_process: string | null;
  hiring_source_url: string | null;
  preparation: string;
};

export type StudentCompany = (
  (CompanyProfile & { verified_at: string }) | { id: string; name: string; verified_at: null }
) & { bookmarked: boolean };

export type ManagedCompany = CompanyProfile & {
  status: "draft" | "verified" | "published" | "withdrawn";
  verified_at: string | null;
  revision: number;
};

export function companyNameKey(name: string) {
  return name.trim().toLowerCase();
}
