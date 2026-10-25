import { BusinessOutcomesWorkspace } from "@/app/business-outcomes";

export default async function Page({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  return <BusinessOutcomesWorkspace businessId={businessId} />;
}
