import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type { ProviderMeasurementInput } from "./providers";

const SOURCE = "https://analytics.google.com/analytics/web/";
export type GoogleAnalyticsCredential={accessToken:string;property:string};
export type GoogleAnalyticsLandingRow={landingPage:string;sessions:number;activeUsers:number;keyEvents:number};
export type GoogleAnalyticsCanonicalDataset={property:string;periodStart:string;periodEnd:string;summary:{sessions:number;activeUsers:number;keyEvents:number};landingPages:GoogleAnalyticsLandingRow[];coverage:{mode:"bounded-detail";landingPageLimit:number;landingPageCount:number}};
function dateOnly(date:Date){return date.toISOString().slice(0,10)}
function numberValue(value:unknown){const n=Number(value);return Number.isFinite(n)?n:0}
type RunReportResponse={rows?:Array<{dimensionValues?:Array<{value?:string}>;metricValues?:Array<{value?:string}>}>};
async function runReport(input:{credential:GoogleAnalyticsCredential;startDate:string;endDate:string;dimensions?:string[];metrics:string[];limit?:number}){
  const property=input.credential.property.replace(/^properties\//,"");
  const response=await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`,{method:"POST",headers:{Authorization:`Bearer ${input.credential.accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({dateRanges:[{startDate:input.startDate,endDate:input.endDate}],dimensions:(input.dimensions||[]).map(name=>({name})),metrics:input.metrics.map(name=>({name})),limit:String(input.limit||100)}),signal:AbortSignal.timeout(20_000)});
  if(!response.ok){const text=await response.text().catch(()=>"");throw new Error(`Google Analytics Data API returned HTTP ${response.status}.${text?` ${text.slice(0,220)}`:""}`)}
  return await response.json() as RunReportResponse;
}
export async function syncGoogleAnalyticsMeasurements(input:{credential:GoogleAnalyticsCredential}){
  const startedAt=Date.now(); const end=new Date(Date.now()-2*86_400_000); const start=new Date(end.getTime()-27*86_400_000); const periodStart=dateOnly(start),periodEnd=dateOnly(end);
  const metrics=["sessions","activeUsers","keyEvents"];
  const [summaryPayload,landingPayload]=await Promise.all([
    runReport({credential:input.credential,startDate:periodStart,endDate:periodEnd,metrics,limit:1}),
    runReport({credential:input.credential,startDate:periodStart,endDate:periodEnd,dimensions:["landingPagePlusQueryString"],metrics,limit:100}),
  ]);
  const summaryRow=summaryPayload.rows?.[0]; const summary={sessions:numberValue(summaryRow?.metricValues?.[0]?.value),activeUsers:numberValue(summaryRow?.metricValues?.[1]?.value),keyEvents:numberValue(summaryRow?.metricValues?.[2]?.value)};
  const landingPages=(landingPayload.rows||[]).map(row=>({landingPage:String(row.dimensionValues?.[0]?.value||"(not set)"),sessions:numberValue(row.metricValues?.[0]?.value),activeUsers:numberValue(row.metricValues?.[1]?.value),keyEvents:numberValue(row.metricValues?.[2]?.value)}));
  const canonical:GoogleAnalyticsCanonicalDataset={property:input.credential.property,periodStart,periodEnd,summary,landingPages,coverage:{mode:"bounded-detail",landingPageLimit:100,landingPageCount:landingPages.length}};
  const shared={providerId:"ga4",periodStart,periodEnd,evidenceState:"measured" as const,source:"Google Analytics Data API",metadata:{property:canonical.property,landingPages:landingPages.slice(0,20),detailCoverage:canonical.coverage}};
  const measurements:ProviderMeasurementInput[]=[{...shared,metric:"sessions",value:summary.sessions,unit:"count"},{...shared,metric:"active_users",value:summary.activeUsers,unit:"count"},{...shared,metric:"key_events",value:summary.keyEvents,unit:"count"}];
  return {check:{providerId:"ga4",status:"connected" as const,message:`Imported Google first-party GA4 evidence for ${periodStart}–${periodEnd}: aggregate sessions/users/key events plus ${landingPages.length} bounded landing-page rows.`,capabilities:["Sessions","Active users","Key events","Landing-page detail"],evidenceState:"measured" as const,latencyMs:Date.now()-startedAt},measurements,canonical};
}
export function googleAnalyticsEvidenceClaims(dataset:GoogleAnalyticsCanonicalDataset,observedAt=new Date().toISOString()):CanonicalEvidenceInput[]{
  const common={provenance:"google-first-party" as const,qualityState:"verified" as const,provider:"google-analytics-data",sourceUrl:SOURCE,observedAt,scope:{property:dataset.property,periodStart:dataset.periodStart,periodEnd:dataset.periodEnd},confidenceComponents:{sourceTrust:0.99,recency:1,entityMatch:1,agreement:1,coverage:1}};
  const claims:CanonicalEvidenceInput[]=[
    {...common,field:"analytics.ga4.property",value:dataset.property,note:"Exact operator-selected GA4 property used for this authenticated read-only measurement sync."},
    {...common,field:"analytics.ga4.detailCoverage",value:dataset.coverage,note:"Landing-page detail is intentionally bounded; absence from this stored detail set is not interpreted as zero traffic."},
    {...common,field:"analytics.performance.sessions",value:dataset.summary.sessions,note:"Measured aggregate returned by the Google Analytics Data API for the requested period."},
    {...common,field:"analytics.performance.activeUsers",value:dataset.summary.activeUsers,note:"Measured aggregate returned by the Google Analytics Data API for the requested period."},
    {...common,field:"analytics.performance.keyEvents",value:dataset.summary.keyEvents,note:"Measured aggregate returned by the Google Analytics Data API. This is an observed event count, not a causal attribution claim."},
  ];
  for(const row of dataset.landingPages){claims.push({...common,field:"analytics.landingPage.sessions",value:row.sessions,scope:{...common.scope,landingPage:row.landingPage},note:"Measured bounded landing-page row from GA4."},{...common,field:"analytics.landingPage.activeUsers",value:row.activeUsers,scope:{...common.scope,landingPage:row.landingPage},note:"Measured bounded landing-page row from GA4."},{...common,field:"analytics.landingPage.keyEvents",value:row.keyEvents,scope:{...common.scope,landingPage:row.landingPage},note:"Measured bounded landing-page row from GA4."});}
  return claims;
}
