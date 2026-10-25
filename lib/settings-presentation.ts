import type { IntegrationState } from './types';
export type DiscoveryReadiness = { configured:boolean; provider:string; detail:string; reachable?:boolean };
export function integrationPresentation(integration:IntegrationState, discovery:DiscoveryReadiness|null) {
  if (integration.id==='chrome-collector') return discovery?.provider==='growth-os-browser' && discovery.configured ? {label:discovery.reachable===true?'Collector reachable':discovery.reachable===false?'Collector unavailable':'Collector configured',ready:discovery.reachable===true} : {label:'Browser collector not configured',ready:false};
  if (integration.builtIn) return {label:'Included',ready:true};
  if (!integration.configured) return {label:'Not configured',ready:false};
  return integration.lastCheck?.status==='connected' ? {label:'Connection verified',ready:true} : {label:'Configured · verification needed',ready:false};
}
