import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const palette = {
  ink: rgb(0.09, 0.13, 0.12),
  muted: rgb(0.38, 0.43, 0.42),
  paper: rgb(0.97, 0.95, 0.91),
  white: rgb(1, 1, 1),
  clay: rgb(0.83, 0.45, 0.3),
  claySoft: rgb(0.97, 0.89, 0.85),
  sage: rgb(0.34, 0.48, 0.43),
  line: rgb(0.85, 0.82, 0.77),
};

const clean = (value) =>
  String(value ?? "")
    .replace(/[^\x20-\x7E]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

function wrap(text, font, size, width) {
  const words = clean(text).split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function textBlock(page, text, options) {
  const {
    x,
    y,
    width,
    font,
    size = 10,
    color = palette.ink,
    lineHeight = size * 1.45,
    maxLines = 99,
  } = options;
  const lines = wrap(text, font, size, width).slice(0, maxLines);
  lines.forEach((line, index) =>
    page.drawText(line, {
      x,
      y: y - index * lineHeight,
      size,
      font,
      color,
    }),
  );
  return y - lines.length * lineHeight;
}

function header(page, bold, label, pageNumber, brandName) {
  page.drawText(clean(brandName).toUpperCase().slice(0, 38), {
    x: 42,
    y: 807,
    size: 9,
    font: bold,
    color: palette.clay,
  });
  page.drawText(clean(label).toUpperCase(), {
    x: 390,
    y: 807,
    size: 7,
    font: bold,
    color: palette.muted,
  });
  page.drawLine({
    start: { x: 42, y: 794 },
    end: { x: 553, y: 794 },
    thickness: 0.7,
    color: palette.line,
  });
  page.drawText(String(pageNumber).padStart(2, "0"), {
    x: 529,
    y: 25,
    size: 8,
    font: bold,
    color: palette.muted,
  });
}

function scoreCard(page, bold, regular, score, label, x, y, evidence) {
  const available = clean(evidence).toLowerCase() !== "not-measured";
  page.drawRectangle({
    x,
    y,
    width: 118,
    height: 88,
    color: palette.white,
    borderColor: palette.line,
    borderWidth: 0.8,
  });
  page.drawText(available ? String(score) : "-", {
    x: x + 14,
    y: y + 40,
    size: 27,
    font: bold,
    color: available
      ? score >= 65
        ? palette.sage
        : palette.clay
      : palette.muted,
  });
  page.drawText(clean(label).toUpperCase(), {
    x: x + 14,
    y: y + 23,
    size: 7,
    font: bold,
    color: palette.ink,
  });
  page.drawText(clean(evidence).toUpperCase(), {
    x: x + 14,
    y: y + 10,
    size: 5.5,
    font: regular,
    color: palette.muted,
  });
}

export async function createDossierPdf(data) {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const serif = await document.embedFont(StandardFonts.TimesRomanBold);
  const business = data.business;
  const scan = data.scan;
  const canonical = data.canonicalProjection || null;
  const masterPlan = data.seoGeoMasterPlan || null;
  const masterReview = data.seoGeoMasterReview || null;
  const analysisSummary = data.analysisArtifacts || { current: 0, stale: 0, staleTypes: [] };
  const brandName =
    data.branding?.brandName || data.workspace.name || "Growth OS";
  const metricStates = Object.fromEntries(
    (data.metrics || []).map((item) => [item.metric, item.evidenceState]),
  );
  const canonicalScores = Object.fromEntries((canonical?.scores || []).map((item) => [item.key, item]));
  const scores = {
    visibility: canonicalScores.visibility?.value ?? business.visibilityScore,
    website: canonicalScores.website?.value ?? business.websiteScore,
    local: canonicalScores.local?.value ?? business.localScore,
    authority: canonicalScores.authority?.value ?? business.authorityScore,
  };
  const scoreStates = {
    visibility: canonicalScores.visibility?.evidenceState || metricStates.visibility || "not-measured",
    website: canonicalScores.website?.evidenceState || metricStates.website || "not-measured",
    local: canonicalScores.local?.evidenceState || metricStates.local || "not-measured",
    authority: canonicalScores.authority?.evidenceState || metricStates.authority || "not-measured",
  };
  let evidenceBundle = {};
  try {
    evidenceBundle = JSON.parse(scan?.evidenceJson || "{}");
  } catch {
    evidenceBundle = {};
  }
  const coverage = evidenceBundle?.coverage || {};
  const preflight = evidenceBundle?.preflight || {};
  const pages = Array.isArray(evidenceBundle?.pages)
    ? evidenceBundle.pages.slice(0, 5)
    : [];
  const contacts = Array.isArray(evidenceBundle?.contacts)
    ? evidenceBundle.contacts
        .filter((contact) => contact?.scope === "general-business")
        .slice(0, 6)
    : [];
  const searchEvidence =
    evidenceBundle?.searchEvidence &&
    Array.isArray(evidenceBundle.searchEvidence.queries)
      ? evidenceBundle.searchEvidence
      : null;
  const providerEvidence =
    evidenceBundle?.providerEvidence &&
    Array.isArray(evidenceBundle.providerEvidence.datasets)
      ? evidenceBundle.providerEvidence
      : null;

  const cover = document.addPage([595, 842]);
  cover.drawRectangle({
    x: 0,
    y: 0,
    width: 595,
    height: 842,
    color: palette.paper,
  });
  cover.drawRectangle({
    x: 0,
    y: 0,
    width: 18,
    height: 842,
    color: palette.clay,
  });
  cover.drawText(clean(brandName).toUpperCase().slice(0, 38), {
    x: 44,
    y: 795,
    size: 10,
    font: bold,
    color: palette.clay,
  });
  cover.drawText("LOCAL GROWTH DOSSIER", {
    x: 404,
    y: 795,
    size: 7,
    font: bold,
    color: palette.muted,
  });
  cover.drawText(
    canonical
      ? `CANONICAL - ${canonical.resolvedFactCount} RESOLVED FACTS - ${canonical.conflictedFactCount} CONFLICTS`
      : `V${clean(scan?.revision || "-")} - ${clean(coverage.percent || 0)}% COVERAGE - ${clean(coverage.confidence || "low").toUpperCase()}`,
    {
      x: 44,
      y: 760,
      size: 7,
      font: bold,
      color: palette.sage,
    },
  );
  cover.drawText(clean(business.name), {
    x: 44,
    y: 690,
    size: 42,
    font: serif,
    color: palette.ink,
    maxWidth: 500,
  });
  cover.drawText(`${clean(business.category)} - ${clean(business.city)}`, {
    x: 46,
    y: 655,
    size: 13,
    font: regular,
    color: palette.muted,
  });
  cover.drawRectangle({
    x: 44,
    y: 564,
    width: 507,
    height: 62,
    color: palette.claySoft,
  });
  textBlock(cover, canonical?.findings?.[0]?.detail || scan?.summary || "No canonical analysis has been completed yet.", {
    x: 60,
    y: 605,
    width: 474,
    font: regular,
    size: 10,
    color: palette.ink,
    maxLines: 3,
  });
  scoreCard(
    cover,
    bold,
    regular,
    scores.visibility,
    "Visibility",
    44,
    430,
    scoreStates.visibility,
  );
  scoreCard(
    cover,
    bold,
    regular,
    scores.website,
    "Website",
    174,
    430,
    scoreStates.website,
  );
  scoreCard(
    cover,
    bold,
    regular,
    scores.local,
    "Local",
    304,
    430,
    scoreStates.local,
  );
  scoreCard(
    cover,
    bold,
    regular,
    scores.authority,
    "Authority",
    434,
    430,
    scoreStates.authority,
  );
  cover.drawText("DECISION", {
    x: 44,
    y: 353,
    size: 7,
    font: bold,
    color: palette.clay,
  });
  cover.drawText(clean(business.primaryGoal), {
    x: 44,
    y: 316,
    size: 24,
    font: serif,
    color: palette.ink,
    maxWidth: 500,
  });
  textBlock(
    cover,
    "This dossier separates measured, observed, calculated and unavailable evidence. No result is presented as measured unless a live source supplied it.",
    {
      x: 44,
      y: 265,
      width: 480,
      font: regular,
      size: 10,
      color: palette.muted,
      maxLines: 4,
    },
  );
  cover.drawLine({
    start: { x: 44, y: 92 },
    end: { x: 551, y: 92 },
    thickness: 0.7,
    color: palette.line,
  });
  cover.drawText(
    `Generated ${new Date().toISOString().slice(0, 10)} - valid until ${data.share.expiresAt.slice(0, 10)}`,
    {
      x: 44,
      y: 70,
      size: 7,
      font: regular,
      color: palette.muted,
    },
  );

  const diagnosis = document.addPage([595, 842]);
  diagnosis.drawRectangle({
    x: 0,
    y: 0,
    width: 595,
    height: 842,
    color: palette.paper,
  });
  header(diagnosis, bold, "Diagnosis and strategy", 2, brandName);
  diagnosis.drawText("What the evidence says", {
    x: 42,
    y: 748,
    size: 30,
    font: serif,
    color: palette.ink,
  });
  let y = 700;
  const findings = (canonical?.findings || data.findings || []).slice(0, 6);
  if (!findings.length) {
    y = textBlock(diagnosis, "No findings have been generated.", {
      x: 42,
      y,
      width: 500,
      font: regular,
      color: palette.muted,
    });
  }
  findings.forEach((finding, index) => {
    diagnosis.drawText(String(index + 1).padStart(2, "0"), {
      x: 42,
      y,
      size: 11,
      font: bold,
      color: palette.clay,
    });
    diagnosis.drawText(clean(finding.title), {
      x: 76,
      y,
      size: 11,
      font: bold,
      color: palette.ink,
      maxWidth: 450,
    });
    y = textBlock(diagnosis, finding.detail, {
      x: 76,
      y: y - 18,
      width: 455,
      font: regular,
      size: 8.5,
      color: palette.muted,
      maxLines: 3,
    });
    diagnosis.drawText(
      `${clean(finding.evidenceState).toUpperCase()} - ${clean(finding.source)}`,
      {
        x: 76,
        y: y - 2,
        size: 5.8,
        font: bold,
        color: palette.sage,
        maxWidth: 455,
      },
    );
    y -= 33;
  });
  if (data.strategy) {
    diagnosis.drawRectangle({
      x: 42,
      y: 92,
      width: 511,
      height: 140,
      color: palette.ink,
    });
    diagnosis.drawText("APPROVED GROWTH THESIS", {
      x: 60,
      y: 204,
      size: 7,
      font: bold,
      color: palette.clay,
    });
    textBlock(diagnosis, data.strategy.headline, {
      x: 60,
      y: 176,
      width: 472,
      font: serif,
      size: 18,
      color: palette.white,
      maxLines: 2,
      lineHeight: 21,
    });
    textBlock(diagnosis, data.strategy.positioning, {
      x: 60,
      y: 125,
      width: 470,
      font: regular,
      size: 8,
      color: rgb(0.75, 0.8, 0.78),
      maxLines: 3,
    });
  }

  const evidencePage = document.addPage([595, 842]);
  evidencePage.drawRectangle({
    x: 0,
    y: 0,
    width: 595,
    height: 842,
    color: palette.paper,
  });
  header(evidencePage, bold, "Preflight and evidence", 3, brandName);
  evidencePage.drawText("Inspection before instructions", {
    x: 42,
    y: 748,
    size: 30,
    font: serif,
    color: palette.ink,
  });
  textBlock(
    evidencePage,
    `${pages.length}/5 public pages checked. Platform: ${preflight.cms || "not detected"}. HTTPS: ${preflight.https ? "observed" : "not observed"}. robots.txt: ${preflight.robotsStatus || "unavailable"}. Sitemap: ${preflight.sitemapStatus || "unavailable"}. Rendered DOM inspection: ${preflight.renderedDomRequired ? "required" : "still verify before editing"}.`,
    {
      x: 42,
      y: 704,
      width: 505,
      font: regular,
      size: 9,
      color: palette.muted,
      maxLines: 5,
    },
  );
  y = 628;
  evidencePage.drawText("PUBLIC PAGES", {
    x: 42,
    y,
    size: 7,
    font: bold,
    color: palette.clay,
  });
  y -= 24;
  if (!pages.length) {
    y = textBlock(evidencePage, "No versioned page crawl is stored in this scan.", {
      x: 42,
      y,
      width: 500,
      font: regular,
      size: 9,
      color: palette.muted,
    });
  }
  pages.forEach((page, index) => {
    evidencePage.drawText(`${index + 1}. ${clean(page.role || "page").toUpperCase()}`, {
      x: 42,
      y,
      size: 7,
      font: bold,
      color: palette.sage,
    });
    evidencePage.drawText(clean(page.title || page.h1 || page.finalUrl).slice(0, 78), {
      x: 118,
      y,
      size: 8.5,
      font: bold,
      color: palette.ink,
      maxWidth: 420,
    });
    textBlock(evidencePage, page.finalUrl || "", {
      x: 118,
      y: y - 15,
      width: 420,
      font: regular,
      size: 6.5,
      color: palette.muted,
      maxLines: 2,
    });
    y -= 43;
  });
  evidencePage.drawText("PUBLIC BUSINESS CONTACTS", {
    x: 42,
    y: Math.max(y - 15, 270),
    size: 7,
    font: bold,
    color: palette.clay,
  });
  let contactY = Math.max(y - 39, 246);
  if (!contacts.length) {
    contactY = textBlock(
      evidencePage,
      "No general business contact was observed in the checked pages; none was guessed.",
      {
        x: 42,
        y: contactY,
        width: 500,
        font: regular,
        size: 8.5,
        color: palette.muted,
      },
    );
  }
  contacts.forEach((contact) => {
    evidencePage.drawText(
      `${clean(contact.kind).toUpperCase()} - ${clean(contact.value).slice(0, 64)}`,
      {
        x: 42,
        y: contactY,
        size: 8,
        font: bold,
        color: palette.ink,
      },
    );
    contactY -= 18;
  });
  const missingEvidence = canonical
    ? (canonical.missingEvidence || []).join(", ") || "No canonical missing-evidence item is currently recorded."
    : Array.isArray(coverage.missingDimensions)
      ? coverage.missingDimensions.join(", ")
      : "unavailable dimensions were not recorded";
  evidencePage.drawRectangle({
    x: 42,
    y: 70,
    width: 511,
    height: 100,
    color: palette.claySoft,
  });
  evidencePage.drawText("STILL NOT MEASURED", {
    x: 60,
    y: 145,
    size: 7,
    font: bold,
    color: palette.clay,
  });
  textBlock(evidencePage, missingEvidence, {
    x: 60,
    y: 122,
    width: 470,
    font: regular,
    size: 8.5,
    color: palette.ink,
    maxLines: 4,
  });

  if (providerEvidence) {
    const providerPage = document.addPage([595, 842]);
    providerPage.drawRectangle({
      x: 0,
      y: 0,
      width: 595,
      height: 842,
      color: palette.paper,
    });
    header(providerPage, bold, "Provider evidence", 4, brandName);
    providerPage.drawText("Locked external measurements", {
      x: 42,
      y: 748,
      size: 28,
      font: serif,
      color: palette.ink,
    });
    const measuredCount = Array.isArray(providerEvidence.measuredDatasetIds)
      ? providerEvidence.measuredDatasetIds.length
      : providerEvidence.datasets.filter((item) => item?.status === "measured").length;
    textBlock(
      providerPage,
      `${measuredCount}/${providerEvidence.datasets.length} datasets measured - ${clean(providerEvidence.profile || "credit-saver")} profile - provider-reported API cost USD ${Number(providerEvidence.totalCostUsd || 0).toFixed(4)} - ${Number(providerEvidence.requestCount || 0)} requests.`,
      {
        x: 42,
        y: 704,
        width: 505,
        font: regular,
        size: 8.5,
        color: palette.muted,
        maxLines: 3,
      },
    );
    let providerY = 648;
    providerEvidence.datasets.slice(0, 10).forEach((dataset, index) => {
      const metricSummary = Object.entries(dataset?.metrics || {})
        .filter(([, value]) => value !== null && value !== "")
        .slice(0, 3)
        .map(([key, value]) => `${key}: ${value}`)
        .join(" - ");
      providerPage.drawText(String(index + 1).padStart(2, "0"), {
        x: 42,
        y: providerY,
        size: 7.5,
        font: bold,
        color: palette.clay,
      });
      providerPage.drawText(clean(dataset?.label || dataset?.id).slice(0, 48), {
        x: 70,
        y: providerY,
        size: 8.5,
        font: bold,
        color: palette.ink,
        maxWidth: 300,
      });
      providerPage.drawText(clean(dataset?.status || "not-measured").toUpperCase(), {
        x: 420,
        y: providerY,
        size: 6.5,
        font: bold,
        color: dataset?.status === "measured" ? palette.sage : palette.muted,
        maxWidth: 115,
      });
      textBlock(
        providerPage,
        `${clean(dataset?.providerLabel || "No provider")} - ${metricSummary || clean(dataset?.note || "No measurement returned")}`,
        {
          x: 70,
          y: providerY - 15,
          width: 462,
          font: regular,
          size: 6.5,
          color: palette.muted,
          maxLines: 2,
        },
      );
      providerY -= 48;
    });
    providerPage.drawRectangle({
      x: 42,
      y: 64,
      width: 511,
      height: 94,
      color: palette.claySoft,
    });
    providerPage.drawText("TRUTH AND ACQUISITION BOUNDARY", {
      x: 60,
      y: 134,
      size: 7,
      font: bold,
      color: palette.clay,
    });
    textBlock(
      providerPage,
      providerEvidence.acquisitionBoundary || providerEvidence.anchorBoundary || "External APIs measure evidence; they do not create rankings or acquire backlinks.",
      {
        x: 60,
        y: 111,
        width: 470,
        font: regular,
        size: 8,
        color: palette.ink,
        maxLines: 5,
      },
    );
  }

  if (searchEvidence) {
    const searchPage = document.addPage([595, 842]);
    searchPage.drawRectangle({
      x: 0,
      y: 0,
      width: 595,
      height: 842,
      color: palette.paper,
    });
    header(
      searchPage,
      bold,
      "Repeatable search proof",
      providerEvidence ? 5 : 4,
      brandName,
    );
    searchPage.drawText("Queries a client can verify", {
      x: 42,
      y: 748,
      size: 30,
      font: serif,
      color: palette.ink,
    });
    textBlock(searchPage, searchEvidence.summary || "", {
      x: 42,
      y: 704,
      width: 505,
      font: regular,
      size: 8.5,
      color: palette.muted,
      maxLines: 7,
    });
    searchPage.drawText(
      `${clean(searchEvidence.providerLabel || searchEvidence.generator).toUpperCase()} - ${clean(searchEvidence.model)} - ${Array.isArray(searchEvidence.citations) ? searchEvidence.citations.length : 0} GROUNDED SOURCES`,
      {
        x: 42,
        y: 620,
        size: 6.5,
        font: bold,
        color: palette.sage,
        maxWidth: 505,
      },
    );
    let searchY = 584;
    searchPage.drawText("EXACT GOOGLE AND MAPS CHECKS", {
      x: 42,
      y: searchY,
      size: 7,
      font: bold,
      color: palette.clay,
    });
    searchY -= 25;
    searchEvidence.queries.slice(0, 10).forEach((query, index) => {
      const observations = Array.isArray(query.observations)
        ? query.observations
        : [];
      searchPage.drawText(String(index + 1).padStart(2, "0"), {
        x: 42,
        y: searchY,
        size: 8,
        font: bold,
        color: palette.clay,
      });
      searchPage.drawText(clean(query.query).slice(0, 78), {
        x: 70,
        y: searchY,
        size: 8.5,
        font: bold,
        color: palette.ink,
        maxWidth: 462,
      });
      searchPage.drawText(
        `${clean(query.intent).toUpperCase()} - ${observations.length ? `${observations.length} OBSERVED` : "POSITION NOT MEASURED"}`,
        {
          x: 70,
          y: searchY - 14,
          size: 5.8,
          font: regular,
          color: observations.length ? palette.sage : palette.muted,
        },
      );
      searchY -= 38;
    });
    searchPage.drawRectangle({
      x: 42,
      y: 70,
      width: 511,
      height: 105,
      color: palette.claySoft,
    });
    searchPage.drawText("EVIDENCE BOUNDARY", {
      x: 60,
      y: 148,
      size: 7,
      font: bold,
      color: palette.clay,
    });
    textBlock(searchPage, searchEvidence.evidenceBoundary || "", {
      x: 60,
      y: 125,
      width: 470,
      font: regular,
      size: 8.2,
      color: palette.ink,
      maxLines: 5,
    });
  }

  if (masterPlan) {
    const masterPage = document.addPage([595, 842]);
    masterPage.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: palette.paper });
    header(masterPage, bold, "SEO / GEO master plan", 4 + (providerEvidence ? 1 : 0) + (searchEvidence ? 1 : 0), brandName);
    masterPage.drawText("Architecture and priority system", { x: 42, y: 748, size: 28, font: serif, color: palette.ink });
    textBlock(masterPage, masterPlan.objective || "Evidence-bound search and growth plan.", { x: 42, y: 707, width: 505, font: regular, size: 8.5, color: palette.muted, maxLines: 4 });
    masterPage.drawText(`EVIDENCE ${clean(masterPlan.evidenceHash).slice(0,12)} - ${analysisSummary.current || 0} CURRENT ANALYSES - ${analysisSummary.stale || 0} STALE`, { x: 42, y: 650, size: 6.5, font: bold, color: analysisSummary.stale ? palette.clay : palette.sage });
    let masterY = 615;
    if (masterReview?.executiveDiagnosis) {
      masterPage.drawText("CURRENT AI REVIEW", { x: 42, y: masterY, size: 7, font: bold, color: palette.clay });
      masterY = textBlock(masterPage, masterReview.executiveDiagnosis, { x: 42, y: masterY - 18, width: 505, font: regular, size: 7.5, color: palette.ink, maxLines: 4 }) - 14;
    }
    masterPage.drawText("NEXT PRIORITY SEQUENCE", { x: 42, y: masterY, size: 7, font: bold, color: palette.clay });
    masterY -= 22;
    (masterPlan.nextSequence || []).slice(0,7).forEach((row) => {
      masterPage.drawText(`${clean(row.order)}. ${clean(row.priority)} - ${row.authority === "canonical-growth-action" ? "CANONICAL ACTION" : "PROPOSAL"}`, { x: 42, y: masterY, size: 6.5, font: bold, color: row.authority === "canonical-growth-action" ? palette.sage : palette.clay });
      masterY = textBlock(masterPage, row.title, { x: 42, y: masterY - 13, width: 500, font: bold, size: 8.5, color: palette.ink, maxLines: 2 }) - 8;
    });
    masterY = Math.min(masterY - 8, 370);
    masterPage.drawText("WEBSITE + CONTENT", { x: 42, y: masterY, size: 7, font: bold, color: palette.clay });
    masterY -= 20;
    const architecture = (masterPlan.websiteArchitecture || []).slice(0,4);
    const articles = (masterPlan.articlePlan || []).slice(0,4);
    [...architecture.map((row) => ({ title: row.title, detail: `${row.pageRole} - ${row.targetIntent}` })), ...articles.map((row) => ({ title: row.title, detail: `Article/content - ${row.targetIntent}` }))].slice(0,8).forEach((row) => {
      masterPage.drawText(clean(row.title).slice(0,76), { x: 42, y: masterY, size: 7.5, font: bold, color: palette.ink, maxWidth: 500 });
      masterY = textBlock(masterPage, row.detail, { x: 42, y: masterY - 12, width: 500, font: regular, size: 6.5, color: palette.muted, maxLines: 1 }) - 7;
    });
    masterPage.drawRectangle({ x: 42, y: 58, width: 511, height: 82, color: palette.claySoft });
    masterPage.drawText("PLANNING BOUNDARY", { x: 60, y: 116, size: 7, font: bold, color: palette.clay });
    textBlock(masterPage, masterPlan.boundary || "Plan proposals require canonicalization before execution; rankings are never guaranteed.", { x: 60, y: 94, width: 470, font: regular, size: 7.5, color: palette.ink, maxLines: 4 });
  }

  const execution = document.addPage([595, 842]);
  execution.drawRectangle({
    x: 0,
    y: 0,
    width: 595,
    height: 842,
    color: palette.paper,
  });
  header(
    execution,
    bold,
    "Execution plan",
    4 + (providerEvidence ? 1 : 0) + (searchEvidence ? 1 : 0) + (masterPlan ? 1 : 0),
    brandName,
  );
  execution.drawText("The next best actions", {
    x: 42,
    y: 748,
    size: 30,
    font: serif,
    color: palette.ink,
  });
  y = 700;
  (canonical?.commands || data.tasks || []).slice(0, 8).forEach((task) => {
    execution.drawRectangle({
      x: 42,
      y: y - 42,
      width: 42,
      height: 42,
      color: task.status === "done" ? palette.sage : palette.claySoft,
    });
    execution.drawText(clean(task.status === "done" ? "OK" : task.priority), {
      x: 54,
      y: y - 17,
      size: 8,
      font: bold,
      color: task.status === "done" ? palette.white : palette.clay,
    });
    execution.drawText(clean(task.title), {
      x: 100,
      y: y - 5,
      size: 10,
      font: bold,
      color: palette.ink,
      maxWidth: 430,
    });
    textBlock(execution, task.rationale, {
      x: 100,
      y: y - 22,
      width: 430,
      font: regular,
      size: 8,
      color: palette.muted,
      maxLines: 2,
    });
    y -= 64;
  });
  execution.drawRectangle({
    x: 42,
    y: 82,
    width: 511,
    height: 112,
    color: palette.claySoft,
  });
  execution.drawText("METRIC TRUTH POLICY", {
    x: 60,
    y: 165,
    size: 7,
    font: bold,
    color: palette.clay,
  });
  textBlock(
    execution,
    "Measured means a live provider supplied the value. Calculated means Growth OS derived a readiness value from known facts. Not measured means the integration or evidence does not exist yet. This report never silently upgrades one state into another.",
    {
      x: 60,
      y: 143,
      width: 470,
      font: regular,
      size: 8.5,
      color: palette.ink,
      maxLines: 5,
    },
  );

  document.setTitle(`${clean(business.name)} - Growth OS dossier`);
  document.setAuthor(clean(brandName));
  document.setSubject("Local growth diagnosis and execution plan");
  document.setCreator("Growth OS");
  return document.save();
}
