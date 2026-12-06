import type { ReactNode } from "react";
import { Workspace } from "@/components/workspace/navigation";
import { activeWorkspace, ownDisplayName } from "@/features/dashboard/identity";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { identity, role } = await activeWorkspace();
  const name = await ownDisplayName(identity.user);
  return <Workspace role={role} name={name}>{children}</Workspace>;
}
