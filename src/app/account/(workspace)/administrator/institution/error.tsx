"use client";

import { Button, ReadError } from "@/components/ui/primitives";

export default function InstitutionError({ retry, reset }: { retry?: () => void; reset?: () => void }) {
  return <section className="ui-card space-y-3">
    <h1 className="text-xl font-semibold">Institutional records unavailable</h1>
    <ReadError message="The institutional records could not be loaded." retry={<Button onClick={retry ?? reset}>Try again</Button>} />
  </section>;
}
