import extensionManifest from "@/manifest.json";
import { runtimeValue } from "./runtime";
import type { ReleaseReadinessCheck, ReleaseReadinessSummary } from "./types";

const httpsValue = (name: string) => {
  try {
    return new URL(runtimeValue(name)).protocol === "https:";
  } catch {
    return false;
  }
};

export function extensionReleaseReadiness(): ReleaseReadinessSummary {
  const checks: ReleaseReadinessCheck[] = [
    {
      id: "manifest-v3",
      label: "Manifest V3 package",
      state: extensionManifest.manifest_version === 3 ? "ready" : "blocked",
      detail:
        extensionManifest.manifest_version === 3
          ? "The packaged Scout root uses Manifest V3."
          : "The extension must use Manifest V3 before submission.",
    },
    {
      id: "identity",
      label: "Listing identity",
      state:
        extensionManifest.name.length <= 75 &&
        extensionManifest.description.length <= 132 &&
        /^\d+(\.\d+){0,3}$/.test(extensionManifest.version)
          ? "ready"
          : "blocked",
      detail:
        "Name, description and four-part extension version satisfy the packaged identity checks.",
    },
    {
      id: "privacy",
      label: "Public privacy policy",
      state: httpsValue("STORE_PRIVACY_URL") ? "ready" : "blocked",
      detail: httpsValue("STORE_PRIVACY_URL")
        ? "A public HTTPS privacy-policy URL is configured."
        : "Publish the final controller-approved privacy policy and configure its HTTPS URL.",
      environment: "STORE_PRIVACY_URL",
    },
    {
      id: "support",
      label: "Public support page",
      state: httpsValue("STORE_SUPPORT_URL") ? "ready" : "blocked",
      detail: httpsValue("STORE_SUPPORT_URL")
        ? "A public HTTPS support URL is configured."
        : "Publish support and contact information, then configure its HTTPS URL.",
      environment: "STORE_SUPPORT_URL",
    },
    {
      id: "publisher",
      label: "Publisher contact",
      state: /.+@.+\..+/.test(runtimeValue("STORE_PUBLISHER_EMAIL"))
        ? "ready"
        : "blocked",
      detail: /.+@.+\..+/.test(runtimeValue("STORE_PUBLISHER_EMAIL"))
        ? "A publisher support email is configured."
        : "Configure the verified publisher support email used in the listing.",
      environment: "STORE_PUBLISHER_EMAIL",
    },
    {
      id: "assets",
      label: "Store screenshots and artwork",
      state:
        runtimeValue("STORE_LISTING_ASSETS_READY").toLowerCase() === "true"
          ? "ready"
          : "blocked",
      detail:
        runtimeValue("STORE_LISTING_ASSETS_READY").toLowerCase() === "true"
          ? "The operator confirmed the final store artwork set."
          : "Prepare final screenshots, promotional artwork and icon assets, then confirm the set.",
      environment: "STORE_LISTING_ASSETS_READY",
    },
    {
      id: "permissions",
      label: "Permission and data-use disclosures",
      state: "manual",
      detail: `Explain ${extensionManifest.permissions.length} declared permissions and ${extensionManifest.host_permissions.length} host scopes in the developer dashboard, including native messaging and optional site access.`,
    },
    {
      id: "submission",
      label: "Developer-account submission",
      state: "manual",
      detail:
        "Upload the validated Scout ZIP, complete current Chrome Web Store disclosures and submit from the verified publisher account.",
    },
  ];
  return {
    extensionName: extensionManifest.name,
    extensionVersion: extensionManifest.version,
    manifestVersion: extensionManifest.manifest_version,
    readyChecks: checks.filter((check) => check.state === "ready").length,
    blockedChecks: checks.filter((check) => check.state === "blocked").length,
    manualChecks: checks.filter((check) => check.state === "manual").length,
    checks,
  };
}
