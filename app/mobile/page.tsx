import type { Metadata } from "next";
import { CommercialWorkspace } from "../commercial-workspace";
import { redirect } from "next/navigation";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { runtimeValue } from "@/lib/runtime";
import { MobilePwaRegister } from "../mobile-pwa-register";

export const metadata: Metadata = {
  title: "Growth OS · Mobile Operator",
  description: "Standalone Growth OS research and unified dossiers on mobile.",
  manifest: "/mobile.webmanifest",
  icons: {
    icon: "/icons/growth-os-192.png",
    apple: "/icons/growth-os-192.png",
  },
};

export const dynamic = "force-dynamic";
export default async function MobileOperatorPage() {
  if (!await getChatGPTUser() && runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true") redirect(chatGPTSignInPath("/mobile"));
  return <><MobilePwaRegister /><CommercialWorkspace /></>;
}
