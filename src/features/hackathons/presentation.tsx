import { Badge } from "@/components/ui/primitives";
import { statuses, registrationStatus } from "./model";

const statusTones = { open: "success", upcoming: "info", closed: "neutral", unverified: "attention" } as const;
const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export function RegistrationBadge({ status }: { status: ReturnType<typeof registrationStatus> }) {
  return <Badge tone={statusTones[status]}>{statuses[status]}</Badge>;
}

export function RegistrationTime({ value }: { value?: string | null }) {
  return value ? <time dateTime={value}>{dateTime.format(new Date(value))} IST</time> : "Unconfirmed";
}

export function VerificationDate({ value }: { value: string }) {
  return <p className="text-sm text-muted">Source checked <time dateTime={value}>{date.format(new Date(value))}</time></p>;
}
