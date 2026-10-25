import { WordPressExecution } from "@/app/wordpress-execution";

export default async function Page({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  return <WordPressExecution businessId={businessId} />;
}
