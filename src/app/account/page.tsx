
import { redirect } from "next/navigation";
import { destination, pageIdentityContext } from "@/features/auth/server";

export default async function AccountPage() {
  redirect(destination((await pageIdentityContext()).context));
}
