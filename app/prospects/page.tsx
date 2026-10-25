import { redirect } from "next/navigation";
import { HostedProspectQueue } from "../hosted-prospect-queue";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function HostedProspectsPage() {
  const user = await getChatGPTUser();
  const strictAuth = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true";
  if (!user && strictAuth) redirect(chatGPTSignInPath("/prospects"));
  return <HostedProspectQueue />;
}
