import Link from "next/link";

export function BrandMark({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={"relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-primary text-on-primary " + className}>
    <span className="relative block size-[62%]">
      <span className="absolute inset-x-[9%] bottom-[20%] top-[15%] -skew-y-[22deg] rounded-[15%] border-2 border-current" />
      <span className="absolute bottom-[17%] start-[32%] h-[43%] w-[10%] rounded-sm bg-current" />
      <span className="absolute bottom-[23%] end-[30%] h-[54%] w-[10%] rounded-sm bg-current" />
      <span className="absolute end-[9%] top-[6%] size-[19%] rounded-full bg-primary ring-2 ring-current" />
    </span>
  </span>;
}

export function Brand({ href = "/" }: { href?: string }) {
  return <Link href={href} prefetch={false} className="inline-flex w-fit min-w-0 items-center gap-2.5 text-base font-semibold tracking-tight text-ink">
    <BrandMark className="size-9" />
    <span>IntelliLearn <span className="text-link">AI</span></span>
  </Link>;
}
