import Link from "next/link";
import { CircleAlert, Inbox } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

export const fieldClass = "ui-field";
export const buttonClass = "ui-button";
export const primaryButtonClass = "ui-button ui-button--primary";
export const labelClass = "block min-w-0 space-y-1 text-sm font-medium";

type Variant = "secondary" | "primary" | "quiet" | "danger";
function buttonClasses(variant: Variant, className = "") {
  return ["ui-button", variant === "secondary" ? "" : "ui-button--" + variant, className].filter(Boolean).join(" ");
}

export function Button({ variant = "secondary", className, type = "button", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...props} type={type} className={buttonClasses(variant, className)} />;
}

export function ActionLink({ variant = "secondary", className, prefetch = false, ...props }:
  ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} prefetch={prefetch} className={buttonClasses(variant, className)} />;
}

export function FormField({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <label className={labelClass}><span>{label}</span>{children}</label>;
}

export function Dialog({ className = "", ...props }: ComponentProps<"dialog">) {
  return <dialog {...props} className={"ui-dialog " + className} />;
}

export function SectionTabs({ label, items, current }: {
  label: string; items: readonly { href: string; label: string }[]; current: string;
}) {
  return <nav aria-label={label} className="flex flex-wrap gap-2">
    {items.map((item) => <ActionLink key={item.href} href={item.href}
      aria-current={item.href === current ? "page" : undefined}
      variant={item.href === current ? "primary" : "secondary"}>{item.label}</ActionLink>)}
  </nav>;
}

export function PageHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <header className="flex flex-wrap items-start justify-between gap-4">
    <div className="min-w-0 space-y-1">
      <h1 className="text-[1.75rem] leading-[1.2] font-semibold tracking-tight sm:text-[2rem]">{title}</h1>
      {description && <p className="max-w-2xl text-muted">{description}</p>}
    </div>
    {action}
  </header>;
}

export function Card({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={"ui-card space-y-4 " + className}>
    <h2 className="text-xl leading-7 font-semibold tracking-tight">{title}</h2>
    {children}
  </section>;
}

const tones = {
  neutral: "bg-subtle text-ink",
  success: "bg-success-bg text-success",
  attention: "bg-attention-bg text-attention",
  danger: "bg-danger-bg text-danger",
  info: "bg-info-bg text-info",
};
type Tone = keyof typeof tones;

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-xs leading-4 font-semibold " + tones[tone]}>{children}</span>;
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: Tone }) {
  const role = tone === "danger" ? "alert" : tone === "success" ? "status" : undefined;
  return <div role={role} className={"rounded-lg px-3 py-2.5 text-sm " + tones[tone]}>{children}</div>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="flex items-start gap-2 rounded-lg bg-subtle p-3 text-sm text-muted">
    <Inbox aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />
    <div>{children}</div>
  </div>;
}

export function ReadError({ message, retry }: { message: string; retry?: ReactNode }) {
  return <Notice tone="danger"><div className="flex flex-wrap items-center justify-between gap-2">
    <span className="inline-flex items-start gap-2"><CircleAlert aria-hidden="true" size={18} strokeWidth={1.75} className="shrink-0" />{message}</span>
    {retry}
  </div></Notice>;
}

export function Skeleton({ label = "Loading…" }: { label?: string }) {
  return <div className="ui-card">
    <p role="status" className="text-sm text-muted">{label}</p>
    <div aria-hidden="true" className="mt-4 grid gap-3">
      <div className="h-4 w-1/3 rounded bg-subtle" />
      <div className="h-4 w-2/3 rounded bg-subtle" />
    </div>
  </div>;
}

export function DataTable({ caption, headings, children }: { caption: string; headings: readonly string[]; children: ReactNode }) {
  return <div className="overflow-hidden rounded-lg border border-line">
    <table className="ui-table table-fixed">
      <caption className="sr-only">{caption}</caption>
      <thead><tr>{headings.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function ResponsiveTable({ caption, headings, children }: { caption: string; headings: readonly string[]; children: ReactNode }) {
  return <div className="lg:overflow-hidden lg:rounded-lg lg:border lg:border-line lg:bg-surface">
    <table role="table" className="ui-responsive-table" aria-label={caption}>
      <thead role="rowgroup"><tr role="row">
        {headings.map((heading) => <th role="columnheader" key={heading} scope="col">{heading}</th>)}
      </tr></thead>
      <tbody role="rowgroup">{children}</tbody>
    </table>
  </div>;
}
