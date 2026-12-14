import { redirect } from "next/navigation";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";
import { AppBar } from "../ui/app-bar";
import { LeadFinder } from "./lead-finder";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const user = await getChatGPTUser();
  const strictAuth = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true";
  if (!user && strictAuth) redirect(chatGPTSignInPath("/leads"));
  return (
    <>
      <AppBar area="leads" title="Leads" />
      <main><LeadFinder /></main>
    </>
  );
}
