import { PageHeading, Skeleton } from "@/components/ui/primitives";

export default function Loading() {
  return <><PageHeading title="Performance prediction" /><Skeleton label="Loading your subjects…" /></>;
}
