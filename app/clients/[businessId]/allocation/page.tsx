import { ResourceAllocationWorkspace } from "@/app/resource-allocation";

export default async function Page({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  return <ResourceAllocationWorkspace businessId={businessId} />;
}
