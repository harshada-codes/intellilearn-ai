import { rolePaths } from "@/features/auth/paths";

export const companyPath = rolePaths.student + "/companies";
export const companyApi = "/api/companies";
export const companyManageApi = companyApi + "/manage";
export type CompanyManager = "administrator" | "placement_officer";
export const companyManagePath = (role: CompanyManager) => rolePaths[role] + "/companies";
