"use client";

import { Button, PageHeading, ReadError } from "@/components/ui/primitives";

export default function Error({ reset }: { reset: () => void }) {
  return <>
    <PageHeading title="Teaching information unavailable" />
    <ReadError message="The complete view could not be loaded. Retry or choose an allocation from My allocations."
      retry={<Button onClick={reset}>Retry</Button>} />
  </>;
}
