import { redirect } from "next/navigation";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";
import { VoiceDesk } from "./voice-desk";

export const dynamic = "force-dynamic";

/** The voice desk in shadow mode: calls become cases for staff to call back, and staff reviews measure accuracy. */
export default async function VoiceDeskPage() {
  const user = await getChatGPTUser();
  const strictAuth = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true";
  if (!user && strictAuth) redirect(chatGPTSignInPath("/voice-desk"));
  return <VoiceDesk />;
}
