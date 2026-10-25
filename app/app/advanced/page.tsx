import { redirect } from "next/navigation";
import { GrowthOSApp } from "../../growth-os-app";
import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function GrowthOSAdvancedWorkspace() {
  const user = await getChatGPTUser();
  const strictAuth = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true";
  if (!user && strictAuth) redirect(chatGPTSignInPath("/app/advanced"));
  return <GrowthOSApp />;
}
