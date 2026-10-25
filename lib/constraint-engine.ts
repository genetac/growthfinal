import type { CanonicalEvidenceInput, ResolvedEvidenceFact } from "./canonical-evidence";

export type ConstraintStageId =
  | "demand"
  | "visibility"
  | "ctr"
  | "conversion"
  | "lead-handling"
  | "sales"
  | "capacity"
  | "retention";

export type ConstraintStage = {
  id: ConstraintStageId;
  label: string;
  status: "sufficient" | "partial" | "unknown";
  score: number | null;
  current: number | null;
  target: number | null;
  unit: string;
  formula: string;
  evidenceClaimIds: string[];
  providers: string[];
  note: string;
};

export type EconomicsScenario = {
  id: string;
  label: string;
  value: number;
  unit: "currency" | "rate" | "count";
  currency: string;
  formula: string;
  basis: string;
  evidenceClaimIds: string[];
  inputProvenance: string[];
};

export type EconomicsConstraintBundle = {
  schemaVersion: "1.0";
  generatedAt: string;
  economics: {
    currency: string;
    inputs: Record<string, {
      value: unknown;
      provenance: string;
      provider: string;
      confidence: number;
      evidenceClaimId: string;
    }>;
    scenarios: EconomicsScenario[];
    boundary: string;
  };
  constraints: {
    stages: ConstraintStage[];
    sufficientlyEvidencedStages: number;
    coveragePercent: number;
    primaryBottleneck: ConstraintStage | null;
    primaryBottleneckReason: string;
    boundary: string;
  };
};

const STAGE_ORDER: ConstraintStageId[] = [
  "demand",
  "visibility",
  "ctr",
  "conversion",
  "lead-handling",
  "sales",
  "capacity",
  "retention",
];

function allFacts(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  return Object.values(resolved)
    .filter((fact) => fact.field === field)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

function fact(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  return allFacts(resolved, field)[0] || null;
}

function numericFact(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  const found = fact(resolved, field);
  if (!found || found.value === null || found.value === undefined || found.value === "") return null;
  const value = Number(found.value);
  return Number.isFinite(value) ? { ...found, numericValue: value } : null;
}

function stringFact(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  const found = fact(resolved, field);
  if (!found || found.value === null || found.value === undefined) return null;
  return { ...found, stringValue: String(found.value) };
}

function clampScore(value: number) {
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

function percentScore(current: number, target: number) {
  if (!(target > 0)) return null;
  return clampScore((current / target) * 100);
}

function inversePositionScore(current: number, target: number) {
  if (!(current > 0) || !(target > 0)) return null;
  return current <= target ? 100 : clampScore((target / current) * 100);
}

function rateText(value: number | null) {
  return value === null ? "unknown" : `${(value * 100).toFixed(1)}%`;
}

function stage(input: Omit<ConstraintStage, "providers" | "evidenceClaimIds"> & { facts?: Array<ResolvedEvidenceFact | null> }): ConstraintStage {
  const facts = (input.facts || []).filter(Boolean) as ResolvedEvidenceFact[];
  return {
    ...input,
    evidenceClaimIds: [...new Set(facts.map((item) => item.claimId).filter(Boolean))],
    providers: [...new Set(facts.map((item) => item.provider).filter(Boolean))],
  };
}

function scenario(input: {
  id: string;
  label: string;
  value: number;
  unit?: "currency" | "rate" | "count";
  currency: string;
  formula: string;
  basis: string;
  facts: Array<ResolvedEvidenceFact | null>;
}): EconomicsScenario {
  const facts = input.facts.filter(Boolean) as ResolvedEvidenceFact[];
  return {
    id: input.id,
    label: input.label,
    value: Math.round(input.value * 100) / 100,
    unit: input.unit || "currency",
    currency: input.currency,
    formula: input.formula,
    basis: input.basis,
    evidenceClaimIds: [...new Set(facts.map((item) => item.claimId).filter(Boolean))],
    inputProvenance: [...new Set(facts.map((item) => item.provenance).filter(Boolean))],
  };
}

export function calculateEconomicsAndConstraints(input: {
  resolved: Record<string, ResolvedEvidenceFact>;
  generatedAt?: string;
}): EconomicsConstraintBundle {
  const resolved = input.resolved;
  const generatedAt = input.generatedAt || new Date().toISOString();
  const currencyFact = stringFact(resolved, "economics.currency");
  const currency = currencyFact?.stringValue || "EUR";

  const atv = numericFact(resolved, "economics.averageTransactionValue");
  const gp = numericFact(resolved, "economics.grossProfitPerSale");
  const leadToSale = numericFact(resolved, "economics.leadToSaleRate");
  const visitorToLead = numericFact(resolved, "economics.visitorToLeadRate");
  const callClose = numericFact(resolved, "economics.phoneCallCloseRate");
  const bookingClose = numericFact(resolved, "economics.bookingCloseRate");
  const repeatRate = numericFact(resolved, "economics.repeatPurchaseRate");
  const repeatValue = numericFact(resolved, "economics.repeatPurchaseValue");
  const ltv = numericFact(resolved, "economics.customerLifetimeValue");
  const currentWeeklyLeads = numericFact(resolved, "economics.currentWeeklyLeads");
  const weeklyCapacity = numericFact(resolved, "economics.weeklyLeadCapacity");

  const scenarios: EconomicsScenario[] = [];
  if (gp && leadToSale) {
    scenarios.push(scenario({
      id: "gross-profit-per-qualified-lead",
      label: "Gross-profit scenario per qualified lead",
      value: gp.numericValue * leadToSale.numericValue,
      currency,
      formula: "grossProfitPerSale × leadToSaleRate",
      basis: "Calculated from resolved commercial inputs. It is an expected-value scenario, not measured profit from a specific lead.",
      facts: [gp, leadToSale],
    }));
  }
  if (gp && leadToSale && visitorToLead) {
    scenarios.push(scenario({
      id: "gross-profit-per-website-visitor",
      label: "Gross-profit scenario per website visitor",
      value: gp.numericValue * leadToSale.numericValue * visitorToLead.numericValue,
      currency,
      formula: "grossProfitPerSale × leadToSaleRate × visitorToLeadRate",
      basis: "Calculated funnel scenario using resolved conversion inputs; it is not observed revenue per visitor.",
      facts: [gp, leadToSale, visitorToLead],
    }));
  }
  if (gp && callClose) {
    scenarios.push(scenario({
      id: "gross-profit-per-phone-call",
      label: "Gross-profit scenario per qualified phone call",
      value: gp.numericValue * callClose.numericValue,
      currency,
      formula: "grossProfitPerSale × phoneCallCloseRate",
      basis: "Calculated from the resolved close-rate input; it is not measured attribution for an individual call.",
      facts: [gp, callClose],
    }));
  }
  if (gp && bookingClose) {
    scenarios.push(scenario({
      id: "gross-profit-per-booking-enquiry",
      label: "Gross-profit scenario per booking/enquiry",
      value: gp.numericValue * bookingClose.numericValue,
      currency,
      formula: "grossProfitPerSale × bookingCloseRate",
      basis: "Calculated from the resolved booking close-rate input; it is not measured attribution for an individual enquiry.",
      facts: [gp, bookingClose],
    }));
  }
  if (gp && leadToSale && currentWeeklyLeads) {
    scenarios.push(scenario({
      id: "weekly-gross-profit-current-lead-flow",
      label: "Weekly gross-profit scenario at current lead flow",
      value: gp.numericValue * leadToSale.numericValue * currentWeeklyLeads.numericValue,
      currency,
      formula: "currentWeeklyLeads × leadToSaleRate × grossProfitPerSale",
      basis: "Calculated scenario from resolved weekly lead flow and commercial inputs. It is not an accounting revenue/profit measurement.",
      facts: [currentWeeklyLeads, leadToSale, gp],
    }));
  }
  if (weeklyCapacity && currentWeeklyLeads) {
    const unused = Math.max(0, weeklyCapacity.numericValue - currentWeeklyLeads.numericValue);
    scenarios.push(scenario({
      id: "unused-weekly-lead-capacity",
      label: "Unused weekly lead capacity",
      value: unused,
      unit: "count",
      currency,
      formula: "max(0, weeklyLeadCapacity − currentWeeklyLeads)",
      basis: "Calculated from resolved current lead flow and owner/first-party capacity inputs.",
      facts: [weeklyCapacity, currentWeeklyLeads],
    }));
    if (gp && leadToSale) {
      scenarios.push(scenario({
        id: "weekly-gross-profit-headroom",
        label: "Weekly gross-profit headroom scenario",
        value: unused * leadToSale.numericValue * gp.numericValue,
        currency,
        formula: "unusedWeeklyLeadCapacity × leadToSaleRate × grossProfitPerSale",
        basis: "Capacity headroom scenario only. It assumes additional qualified leads behave like the supplied/resolved lead-to-sale rate; Growth OS does not predict that those leads will arrive.",
        facts: [weeklyCapacity, currentWeeklyLeads, leadToSale, gp],
      }));
    }
  }
  if (atv && gp && atv.numericValue > 0) {
    const marginRate = Math.min(1, Math.max(0, gp.numericValue / atv.numericValue));
    scenarios.push(scenario({
      id: "gross-margin-rate",
      label: "Gross-margin rate implied by supplied values",
      value: marginRate,
      unit: "rate",
      currency,
      formula: "grossProfitPerSale ÷ averageTransactionValue",
      basis: "Calculated ratio from resolved owner/first-party values; not an audited accounting margin.",
      facts: [gp, atv],
    }));
    if (ltv) {
      scenarios.push(scenario({
        id: "lifetime-gross-profit",
        label: "Lifetime gross-profit scenario",
        value: ltv.numericValue * marginRate,
        currency,
        formula: "customerLifetimeValue × (grossProfitPerSale ÷ averageTransactionValue)",
        basis: "Calculated scenario assuming the supplied transaction-level gross-margin ratio applies to supplied lifetime value.",
        facts: [ltv, gp, atv],
      }));
    }
  }
  if (repeatRate && repeatValue) {
    scenarios.push(scenario({
      id: "repeat-value-per-customer",
      label: "Expected repeat-purchase value scenario",
      value: repeatRate.numericValue * repeatValue.numericValue,
      currency,
      formula: "repeatPurchaseRate × repeatPurchaseValue",
      basis: "Calculated repeat-value scenario from resolved inputs; not observed customer cohort revenue.",
      facts: [repeatRate, repeatValue],
    }));
  }

  const demandFacts = [currentWeeklyLeads, weeklyCapacity];
  const demand = currentWeeklyLeads && weeklyCapacity && weeklyCapacity.numericValue > 0
    ? stage({
        id: "demand",
        label: "Demand",
        status: "sufficient",
        score: clampScore((currentWeeklyLeads.numericValue / weeklyCapacity.numericValue) * 100),
        current: currentWeeklyLeads.numericValue,
        target: weeklyCapacity.numericValue,
        unit: "qualified leads/week",
        formula: "currentWeeklyLeads ÷ weeklyLeadCapacity × 100",
        note: "This stage measures current qualified lead flow relative to declared capacity. It is not a claim about total market search demand.",
        facts: demandFacts,
      })
    : stage({
        id: "demand",
        label: "Demand",
        status: currentWeeklyLeads || weeklyCapacity ? "partial" : "unknown",
        score: null,
        current: currentWeeklyLeads?.numericValue ?? null,
        target: weeklyCapacity?.numericValue ?? null,
        unit: "qualified leads/week",
        formula: "currentWeeklyLeads ÷ weeklyLeadCapacity × 100",
        note: "Both current weekly qualified leads and weekly lead capacity are required. Missing values remain unknown.",
        facts: demandFacts,
      });

  const currentPosition = numericFact(resolved, "search.performance.averagePosition") || numericFact(resolved, "market.serp.targetPosition");
  const targetPosition = numericFact(resolved, "economics.target.organicAveragePosition");
  const visibilityScore = currentPosition && targetPosition ? inversePositionScore(currentPosition.numericValue, targetPosition.numericValue) : null;
  const visibility = stage({
    id: "visibility",
    label: "Visibility",
    status: visibilityScore !== null ? "sufficient" : currentPosition || targetPosition ? "partial" : "unknown",
    score: visibilityScore,
    current: currentPosition?.numericValue ?? null,
    target: targetPosition?.numericValue ?? null,
    unit: "average/observed position",
    formula: "100 when current position ≤ owner target; otherwise targetPosition ÷ currentPosition × 100",
    note: currentPosition
      ? `Current position comes from ${currentPosition.provider}. A target is required; Growth OS does not invent a desired ranking position.`
      : "No measured Search Console average position or captured target SERP position is available.",
    facts: [currentPosition, targetPosition],
  });

  const currentCtr = numericFact(resolved, "search.performance.ctr");
  const targetCtr = numericFact(resolved, "economics.target.organicCtr");
  const ctrScore = currentCtr && targetCtr ? percentScore(currentCtr.numericValue, targetCtr.numericValue) : null;
  const ctr = stage({
    id: "ctr",
    label: "CTR",
    status: ctrScore !== null ? "sufficient" : currentCtr || targetCtr ? "partial" : "unknown",
    score: ctrScore,
    current: currentCtr?.numericValue ?? null,
    target: targetCtr?.numericValue ?? null,
    unit: "rate",
    formula: "Search Console CTR ÷ owner target CTR × 100",
    note: currentCtr ? `Current CTR ${rateText(currentCtr.numericValue)} is Google first-party when the Search Console summary is available.` : "No current Search Console CTR is available.",
    facts: [currentCtr, targetCtr],
  });

  const targetVisitorToLead = numericFact(resolved, "economics.target.visitorToLeadRate");
  const conversionScore = visitorToLead && targetVisitorToLead ? percentScore(visitorToLead.numericValue, targetVisitorToLead.numericValue) : null;
  const conversion = stage({
    id: "conversion",
    label: "Conversion",
    status: conversionScore !== null ? "sufficient" : visitorToLead || targetVisitorToLead ? "partial" : "unknown",
    score: conversionScore,
    current: visitorToLead?.numericValue ?? null,
    target: targetVisitorToLead?.numericValue ?? null,
    unit: "visitor-to-lead rate",
    formula: "visitorToLeadRate ÷ owner target visitorToLeadRate × 100",
    note: "No industry conversion benchmark is substituted. Current and target rates must be supplied or measured.",
    facts: [visitorToLead, targetVisitorToLead],
  });

  const targetCallClose = numericFact(resolved, "economics.target.phoneCallCloseRate");
  const targetBookingClose = numericFact(resolved, "economics.target.bookingCloseRate");
  const handlingParts: Array<{ score: number; current: number; target: number; facts: Array<ResolvedEvidenceFact | null>; label: string }> = [];
  if (callClose && targetCallClose) handlingParts.push({ score: percentScore(callClose.numericValue, targetCallClose.numericValue) ?? 0, current: callClose.numericValue, target: targetCallClose.numericValue, facts: [callClose, targetCallClose], label: "phone" });
  if (bookingClose && targetBookingClose) handlingParts.push({ score: percentScore(bookingClose.numericValue, targetBookingClose.numericValue) ?? 0, current: bookingClose.numericValue, target: targetBookingClose.numericValue, facts: [bookingClose, targetBookingClose], label: "booking" });
  const leadHandlingScore = handlingParts.length ? clampScore(handlingParts.reduce((sum, item) => sum + item.score, 0) / handlingParts.length) : null;
  const leadHandling = stage({
    id: "lead-handling",
    label: "Lead handling",
    status: leadHandlingScore !== null ? "sufficient" : callClose || bookingClose || targetCallClose || targetBookingClose ? "partial" : "unknown",
    score: leadHandlingScore,
    current: handlingParts.length ? handlingParts.reduce((sum, item) => sum + item.current, 0) / handlingParts.length : callClose?.numericValue ?? bookingClose?.numericValue ?? null,
    target: handlingParts.length ? handlingParts.reduce((sum, item) => sum + item.target, 0) / handlingParts.length : targetCallClose?.numericValue ?? targetBookingClose?.numericValue ?? null,
    unit: "channel close-rate attainment",
    formula: "mean(channel current close rate ÷ matching owner target close rate) × 100",
    note: handlingParts.length ? `Scored from ${handlingParts.map((item) => item.label).join(" + ")} close-rate pair(s).` : "At least one current + target phone/booking close-rate pair is required.",
    facts: handlingParts.flatMap((item) => item.facts).length ? handlingParts.flatMap((item) => item.facts) : [callClose, bookingClose, targetCallClose, targetBookingClose],
  });

  const targetLeadToSale = numericFact(resolved, "economics.target.leadToSaleRate");
  const salesScore = leadToSale && targetLeadToSale ? percentScore(leadToSale.numericValue, targetLeadToSale.numericValue) : null;
  const sales = stage({
    id: "sales",
    label: "Sales",
    status: salesScore !== null ? "sufficient" : leadToSale || targetLeadToSale ? "partial" : "unknown",
    score: salesScore,
    current: leadToSale?.numericValue ?? null,
    target: targetLeadToSale?.numericValue ?? null,
    unit: "lead-to-sale rate",
    formula: "leadToSaleRate ÷ owner target leadToSaleRate × 100",
    note: "Sales-stage scoring uses only a resolved current rate and explicit owner target; no industry close-rate estimate is inserted.",
    facts: [leadToSale, targetLeadToSale],
  });

  const capacityScore = weeklyCapacity && currentWeeklyLeads && weeklyCapacity.numericValue > 0
    ? clampScore((Math.max(0, weeklyCapacity.numericValue - currentWeeklyLeads.numericValue) / weeklyCapacity.numericValue) * 100)
    : null;
  const capacity = stage({
    id: "capacity",
    label: "Capacity",
    status: capacityScore !== null ? "sufficient" : weeklyCapacity || currentWeeklyLeads ? "partial" : "unknown",
    score: capacityScore,
    current: currentWeeklyLeads?.numericValue ?? null,
    target: weeklyCapacity?.numericValue ?? null,
    unit: "weekly lead headroom",
    formula: "max(0, weeklyLeadCapacity − currentWeeklyLeads) ÷ weeklyLeadCapacity × 100",
    note: "A lower score means less declared lead-handling headroom. Growth OS does not infer staffing or fulfilment capacity beyond the supplied values.",
    facts: [weeklyCapacity, currentWeeklyLeads],
  });

  const targetRepeatRate = numericFact(resolved, "economics.target.repeatPurchaseRate");
  const retentionScore = repeatRate && targetRepeatRate ? percentScore(repeatRate.numericValue, targetRepeatRate.numericValue) : null;
  const retention = stage({
    id: "retention",
    label: "Retention",
    status: retentionScore !== null ? "sufficient" : repeatRate || targetRepeatRate ? "partial" : "unknown",
    score: retentionScore,
    current: repeatRate?.numericValue ?? null,
    target: targetRepeatRate?.numericValue ?? null,
    unit: "repeat-purchase rate",
    formula: "repeatPurchaseRate ÷ owner target repeatPurchaseRate × 100",
    note: "Retention remains unknown unless a current repeat-purchase rate and explicit target are supplied or measured.",
    facts: [repeatRate, targetRepeatRate],
  });

  const stages = [demand, visibility, ctr, conversion, leadHandling, sales, capacity, retention];
  const sufficient = stages.filter((item) => item.status === "sufficient" && item.score !== null);
  const coveragePercent = Math.round((sufficient.length / STAGE_ORDER.length) * 100);
  const ordered = [...sufficient].sort((a, b) => {
    const scoreDiff = (a.score ?? 101) - (b.score ?? 101);
    if (scoreDiff) return scoreDiff;
    return STAGE_ORDER.indexOf(a.id) - STAGE_ORDER.indexOf(b.id);
  });
  const lowest = ordered[0] || null;
  const primaryBottleneck = sufficient.length >= 3 && lowest && (lowest.score ?? 100) < 100 ? lowest : null;
  const primaryBottleneckReason = sufficient.length < 3
    ? `Only ${sufficient.length} of ${STAGE_ORDER.length} stages are sufficiently evidenced. Growth OS will not name a primary bottleneck with fewer than 3 scored stages.`
    : !lowest
      ? "No sufficiently evidenced stage is available."
      : (lowest.score ?? 100) >= 100
        ? "All sufficiently evidenced stages meet or exceed their explicit target/headroom boundary; no primary bottleneck is proven."
        : `${lowest.label} is the lowest sufficiently evidenced stage at ${lowest.score}/100. This is a deterministic target-attainment/headroom comparison, not a causal diagnosis.`;

  const economicFieldNames = [
    "economics.currency",
    "economics.averageTransactionValue",
    "economics.grossProfitPerSale",
    "economics.leadToSaleRate",
    "economics.visitorToLeadRate",
    "economics.phoneCallCloseRate",
    "economics.bookingCloseRate",
    "economics.repeatPurchaseRate",
    "economics.repeatPurchaseValue",
    "economics.customerLifetimeValue",
    "economics.currentWeeklyLeads",
    "economics.weeklyLeadCapacity",
    "economics.monthlyMarketingBudget",
    "economics.geographicRadiusKm",
    "economics.highestMarginServices",
    "economics.priorityServices",
    "economics.undesirableServices",
    "economics.seasonality",
    "economics.growthObjective",
    "economics.target.organicAveragePosition",
    "economics.target.organicCtr",
    "economics.target.visitorToLeadRate",
    "economics.target.phoneCallCloseRate",
    "economics.target.bookingCloseRate",
    "economics.target.leadToSaleRate",
    "economics.target.repeatPurchaseRate",
  ];
  const inputs: EconomicsConstraintBundle["economics"]["inputs"] = {};
  for (const fieldName of economicFieldNames) {
    const item = fact(resolved, fieldName);
    if (!item) continue;
    inputs[fieldName] = {
      value: item.value,
      provenance: item.provenance,
      provider: item.provider,
      confidence: item.confidence,
      evidenceClaimId: item.claimId,
    };
  }

  return {
    schemaVersion: "1.0",
    generatedAt,
    economics: {
      currency,
      inputs,
      scenarios,
      boundary: "Economic outputs are transparent calculations over resolved evidence. They are scenarios, not forecasts, guarantees, accounting records, or AI-invented benchmarks. Missing inputs stay unknown.",
    },
    constraints: {
      stages,
      sufficientlyEvidencedStages: sufficient.length,
      coveragePercent,
      primaryBottleneck,
      primaryBottleneckReason,
      boundary: "Constraint scores are deterministic attainment/headroom calculations over explicit targets and resolved evidence. Unknown/partial stages cannot become the primary bottleneck. A primary bottleneck is named only when at least 3 of 8 stages are sufficiently evidenced.",
    },
  };
}

export function economicsConstraintClaims(bundle: EconomicsConstraintBundle): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [];
  const common = {
    provenance: "calculated" as const,
    qualityState: "supported" as const,
    provider: "growth-os-economics-constraints",
    sourceUrl: "",
    observedAt: bundle.generatedAt,
  };
  for (const item of bundle.economics.scenarios) {
    claims.push({
      field: `economics.scenario.${item.id}`,
      value: item,
      ...common,
      evidenceIds: item.evidenceClaimIds,
      scope: { scenarioId: item.id, currency: item.currency },
      confidenceComponents: { sourceTrust: 0.75, recency: 1, entityMatch: 1, agreement: 1, coverage: item.evidenceClaimIds.length ? 1 : 0 },
      note: item.basis,
    });
  }
  for (const item of bundle.constraints.stages) {
    claims.push({
      field: `constraint.stage.${item.id}`,
      value: item,
      ...common,
      evidenceIds: item.evidenceClaimIds,
      scope: { stage: item.id },
      confidenceComponents: { sourceTrust: 0.75, recency: 1, entityMatch: 1, agreement: 1, coverage: item.status === "sufficient" ? 1 : item.status === "partial" ? 0.5 : 0.1 },
      note: item.note,
    });
  }
  claims.push({
    field: "constraint.run",
    value: {
      sufficientlyEvidencedStages: bundle.constraints.sufficientlyEvidencedStages,
      coveragePercent: bundle.constraints.coveragePercent,
      primaryBottleneck: bundle.constraints.primaryBottleneck,
      primaryBottleneckReason: bundle.constraints.primaryBottleneckReason,
      boundary: bundle.constraints.boundary,
    },
    ...common,
    evidenceIds: [...new Set(bundle.constraints.stages.flatMap((item) => item.evidenceClaimIds))],
    scope: { generatedAt: bundle.generatedAt },
    confidenceComponents: {
      sourceTrust: 0.75,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: bundle.constraints.coveragePercent / 100,
    },
    note: bundle.constraints.boundary,
  });
  claims.push({
    field: "economics.scenario.run",
    value: {
      currency: bundle.economics.currency,
      scenarioCount: bundle.economics.scenarios.length,
      scenarios: bundle.economics.scenarios,
      boundary: bundle.economics.boundary,
    },
    ...common,
    evidenceIds: [...new Set(bundle.economics.scenarios.flatMap((item) => item.evidenceClaimIds))],
    scope: { generatedAt: bundle.generatedAt, currency: bundle.economics.currency },
    confidenceComponents: {
      sourceTrust: 0.75,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: bundle.economics.scenarios.length ? 1 : 0.1,
    },
    note: bundle.economics.boundary,
  });
  return claims;
}
