import { ManagedClientOnboarding } from "@/app/managed-client-onboarding";

export default async function Page({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  return <ManagedClientOnboarding businessId={businessId} />;
}
