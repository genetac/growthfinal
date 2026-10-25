import { mkdir, writeFile } from "node:fs/promises";
import { createDossierPdf } from "../lib/dossier-pdf.mjs";

const timestamp = "2026-07-25T12:00:00.000Z";
const dossier = {
  workspace: { name: "Growth OS Studio" },
  share: { expiresAt: "2026-08-24T12:00:00.000Z" },
  business: {
    name: "Amber Table",
    category: "Modern European restaurant",
    city: "Vilnius",
    country: "Lithuania",
    primaryGoal: "Win more high-intent local bookings",
    visibilityScore: 48,
    websiteScore: 63,
    localScore: 57,
    authorityScore: 35,
  },
  scan: {
    evidenceState: "calculated",
    source: "Growth OS readiness model",
    summary:
      "The business has a usable website base, but local relevance, authority evidence and conversion paths need one approved release plan.",
  },
  findings: [
    {
      id: "f1",
      pillar: "Local visibility",
      title: "Core location pages need clearer intent",
      detail:
        "Create dedicated service and location journeys before expanding content volume.",
      evidenceState: "calculated",
      source: "Readiness model",
    },
    {
      id: "f2",
      pillar: "Website",
      title: "Conversion and technical quality need a shared plan",
      detail:
        "Align structured data, internal links, speed work and conversion paths in one revision.",
      evidenceState: "measured",
      source: "PageSpeed and site scan",
    },
    {
      id: "f3",
      pillar: "Authority",
      title: "Local entity validation is thin",
      detail:
        "Prioritize legitimate associations, local press and quality directories.",
      evidenceState: "not-measured",
      source: "No backlink provider connected",
    },
  ],
  strategy: {
    headline: "Own the restaurant decision in Vilnius",
    positioning:
      "Win with local proof, an intent-led four-page website and a focused authority programme without unsupported performance claims.",
  },
  tasks: [
    {
      id: "t1",
      status: "open",
      priority: "P0",
      title: "Approve business facts and positioning",
      rationale:
        "Verified facts keep generated pages accurate and protect the client brand.",
    },
    {
      id: "t2",
      status: "open",
      priority: "P0",
      title: "Validate business identity fields",
      rationale:
        "Name, address, phone and service area must match before publication.",
    },
    {
      id: "t3",
      status: "done",
      priority: "P1",
      title: "Connect the first measured provider",
      rationale:
        "Live evidence replaces calculated readiness values where available.",
    },
  ],
  website: null,
  metrics: [],
  generatedAt: timestamp,
};

await mkdir("output/pdf", { recursive: true });
const bytes = await createDossierPdf(dossier);
await writeFile("output/pdf/growth-os-sample-dossier.pdf", bytes);
console.log("output/pdf/growth-os-sample-dossier.pdf");
