"use client";

import { Button, ReadError } from "@/components/ui/primitives";

export default function AccountError({ retry, reset }: { retry?: () => void; reset?: () => void }) {
  return <section className="ui-card mx-auto my-6 max-w-lg space-y-3">
    <h1 className="text-2xl font-semibold">Account status unavailable</h1>
    <ReadError message="We could not check your account. Please try again shortly."
      retry={<Button onClick={retry ?? reset}>Try again</Button>} />
  </section>;
}
