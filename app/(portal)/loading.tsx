import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";

export default function PortalLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
    </PageSkeleton>
  );
}
