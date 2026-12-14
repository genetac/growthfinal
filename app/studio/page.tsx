import { redirect } from "next/navigation";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";
import { Studio } from "./studio";

export const dynamic = "force-dynamic";

/** The chat-first workspace: the assistant on the left, every module, solution, lead and approval on the right. */
export default async function StudioPage() {
  const user = await getChatGPTUser();
  const strictAuth = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true";
  if (!user && strictAuth) redirect(chatGPTSignInPath("/studio"));
  return <Studio />;
}
