import {solutions} from './solution-catalog.ts';
import {backboneModules,type BackboneModuleId} from './client-backbone.ts';

export type AlmaPresence='in-kit'|'partial'|'not-in-kit'|'service'|'outside-scope';
export const almaPresenceLabels:Record<AlmaPresence,string>={
 'in-kit':'In Broader kit',partial:'Partly in Broader kit','not-in-kit':'Not in Broader kit',service:'Delivery service','outside-scope':'Outside kit scope',
};
type Spec=[AlmaPresence,BackboneModuleId[],string,string[]?];
const specs:Record<string,Spec>={
 'public-research':['service',[],'Business OS supports confirmation-led discovery and source-linked dossiers. Research is a delivered service in the agreed Core scope; it is separate from reusable client website code.',['Confirm the business, permitted sources, area and competitor evidence.','Collect current observations, preserve unknown metrics and prepare the reviewed action brief.']],
 'keyword-research':['service',[],'Keyword and intent research is a delivered Core service. Reusable tools do not contain current market demand measurements.',['Confirm seeds, language, geography and page intent.','Label keyword ideas separately from any licensed dated volume or CPC measurements.']],
 'local-seo':['partial',['seo','business'],'Website metadata and business facts are included.',['Business-profile updates, citation delivery and search outcomes need separate work.']],
 'content-program':['service',['content','seo'],'The kit supplies article and page tools; writing and editorial delivery are a scoped service.'],
 reputation:['partial',['ratings'],'Rating display is included; a complete reputation workflow is not.',['Review-request eligibility, delivery and a staff response process.']],
 advertising:['outside-scope',[],'Advertising operations are outside this kit review.'],
 citations:['service',[],'Directory and partnership work is a delivery service, not an installed kit module.'],
 website:['in-kit',['content','media','seo','admin'],'The existing restaurant website, sections and owner tools are source foundations.'],
 'visual-editor':['in-kit',['visual-editor'],'The Puck builder, document editor, device previews and draft controls exist.'],
 multilingual:['not-in-kit',[],'The supplied restaurant is not a complete multilingual implementation.',['Reviewed translations, language routing, localized metadata and hreflang.']],
 accessibility:['service',[],'The mobile booking and menu journey can be demonstrated; accessibility review remains a scoped service.'],
 'online-intake':['partial',['reservations','pickup'],'Restaurant request forms exist.',['Generic joining/intake fields, validation and the receiving staff workflow.']],
 'customer-portal':['in-kit',['accounts'],'Customer accounts and own-order history exist; configuration and acceptance remain required.'],
 crm:['partial',['crm'],'Generated Node source includes standalone contacts and a basic pipeline; PHP source has standalone contacts.',['Pipeline assignment, reminders, PHP parity and external CRM synchronization.','Marketing email from CRM stays blocked until consent is recorded and the owner enables sending after a real provider test.','Real-host and client acceptance.']],
 quotes:['outside-scope',[],'Agency proposal tools are separate from the Broader kit restaurant foundation.'],
 esign:['not-in-kit',[],'No signature-provider workflow is part of the restaurant kit.',['Signer access, document versioning and a reviewed signature adapter.']],
 payments:['partial',['payments'],'Node has Stripe/PayPal checkout source; the PHP kit disables online gateways.',['PHP checkout/webhook adapters.','Merchant setup, failed/duplicate payment checks and settlement reconciliation.']],
 invoicing:['not-in-kit',[],'Order receipts are not a complete invoice and reminder integration.',['Approved invoice numbering, tax mapping, accounting and reminder suppression.']],
 'transactional-email':['in-kit',['email'],'SMTP templates and transactional notification source exist; delivery must be verified.'],
 'email-marketing':['partial',['crm'],'Newsletter source includes consent checks, unsubscribe, suppression, review and an owner-controlled send switch.',['A successful test using the client’s real mail provider before enabling delivery.','Provider-specific bounce and complaint automation.']],
 'sms-marketing':['not-in-kit',[],'The kit has no working SMS campaign adapter.',['Provider onboarding, opt-out, destination support and spend limits.']],
 whatsapp:['not-in-kit',[],'WhatsApp Business messaging is not installed in the kit.',['Business onboarding, approved templates and staff handoff.']],
 'web-chat':['not-in-kit',[],'The restaurant editing assistant is not a customer chat agent.',['A grounded customer assistant, permitted tools and a support handoff.']],
 'voice-receptionist':['outside-scope',[],'Voice and the AI OS automation layer are excluded from this review.'],
 'back-office-ai':['outside-scope',[],'General AI operations are excluded; the optional restaurant document editor is inventoried separately.'],
 'campaign-ai':['outside-scope',[],'AI campaign orchestration is outside this kit review.'],
 'human-handoff':['partial',['admin'],'Internal staff help tickets exist.',['A customer support inbox, channel assignment and external escalation.']],
 'ai-budgets':['outside-scope',[],'OS-wide AI usage routing and budgets are outside this review.'],
 'product-catalog':['partial',['menu'],'Restaurant menu items and availability exist.',['Generic variants, stock authority and cross-system product sync.']],
 ecommerce:['partial',['menu','pickup','payments'],'Restaurant checkout is an existing foundation.',['Generic store variants, fulfilment, returns and stock reconciliation.']],
 'point-of-sale':['not-in-kit',[],'Kitchen orders are not a fiscal point-of-sale integration.',['Selected POS adapter, real terminals/devices, fiscal rules and reconciliation.']],
 inventory:['not-in-kit',[],'A sold-out flag is not an inventory ledger.',['Stock movements, recipes/ingredients if required, purchasing, counts and returns.']],
 'restaurant-menu':['in-kit',['menu'],'Menu categories, dishes, prices, stock flags and owner-reviewed dietary fields exist.'],
 'pickup-delivery':['partial',['pickup','email'],'Pickup ordering, kitchen views and customer tracking exist.',['A courier/dispatch adapter if actual delivery is required.']],
 'table-reservations':['in-kit',['reservations'],'Table requests with menu selections share the order lifecycle.',['Capacity and table allocation remain staff-reviewed; no automatic table-capacity engine is claimed.']],
 appointments:['not-in-kit',[],'Restaurant requests do not implement a general appointment calendar.',['Resource availability, time zones, cancellations and double-booking protection.']],
 classes:['not-in-kit',[],'Classes and personal training are not restaurant kit features.',['A separate scheduling and participant-capacity implementation.']],
 'furniture-workshop':['not-in-kit',[],'Cabinet cut lists and sheet plans are not in the restaurant kit.',['Configurator import, revisions, cut list, sheet plans and estimate.']],
 'field-service':['not-in-kit',[],'Field dispatch is not in the restaurant kit.',['Job estimates, technician assignment and field completion workflow.']],
 memberships:['not-in-kit',[],'Loyalty points are not recurring membership billing.',['Plans, renewals, failed billing, cancellation and entitlements.']],
 'check-in':['not-in-kit',[],'Front-desk membership check-in is not in the kit.',['Eligibility checks, scanning and manual fallback.']],
 'door-access':['not-in-kit',[],'Physical access-control hardware is not integrated.',['Controller survey, vendor adapter and supervised emergency/offline testing.']],
 'member-mobile':['not-in-kit',[],'A responsive website and browser push are not native iOS/Android apps.',['Native app scope, store accounts, release and device acceptance.']],
 loyalty:['in-kit',['loyalty'],'Points, stamps and rewards exist as a gated pilot, disabled by default.',['Owner-approved pilot rules and award/reversal acceptance before activation.']],
 'staff-planning':['not-in-kit',[],'Staff roles do not implement shift scheduling or time tracking.',['Shift calendars, attendance approvals and payroll export.']],
 'staff-onboarding':['partial',['admin'],'Staff accounts, roles and internal help tools exist.',['HR records, onboarding tasks, retention and offboarding procedures.']],
 payroll:['not-in-kit',[],'There is no payroll integration in the restaurant kit.',['A country-supported provider, qualified review and pay/time reconciliation.']],
 accounting:['not-in-kit',[],'There is no accounting-system sync in the restaurant kit.',['Accountant-approved mappings, corrections and reconciliation.']],
 expenses:['not-in-kit',[],'Expense and purchase approvals are not in the kit.',['Approval thresholds, receipts and accounting handoff.']],
 migration:['service',[],'Data mapping, migration and handover need a scoped delivery process.'],
 'workflow-automation':['outside-scope',[],'General cross-system automation is outside this kit review.'],
 analytics:['partial',['business'],'Website measurement configuration is a foundation.',['A verified attribution/event dashboard; Growth OS owner-data connectors are separate.']],
 'customer-retention':['partial',['crm','loyalty','push'],'Gated loyalty, opt-in push and newsletter controls exist.',['Generic retention automation, provider delivery and retry handling remain to be verified.']],
 'data-sync':['outside-scope',[],'General system synchronization is outside this restaurant kit review.'],
 hosting:['service',[],'Hosting and deployment are services with runtime-specific requirements.'],
 backups:['service',[],'Backup and restore-check source has passed fixture drills.',['Agree a client backup configuration and verify an offsite restore on the intended host.']],
 'access-security':['partial',['admin','accounts'],'Roles, sessions and encrypted settings are source foundations.',['Client-specific hardening, access review and security acceptance.']],
 'payment-security':['partial',['payments'],'Node gateway checks exist; PHP parity and operational reconciliation remain open.',['Provider responsibilities, refunds/disputes and real settlement acceptance.']],
 consent:['partial',['crm'],'Contact consent, newsletter unsubscribe/suppression and privacy/retention source exist.',['Client-specific policies, channel coverage and real-host acceptance.']],
 monitoring:['service',[],'Monitoring, update checks and incident response are scoped operational services.'],
 training:['service',[],'Role-based training and handover are delivered services.'],
 'engineering-support':['service',[],'Support hours, maintenance scope and escalation are agreed services.'],
};
export function almaCapability(id:string){
 const solution=solutions.find(s=>s.id===id),spec=specs[id];
 if(!solution||!spec)throw Error('Unknown kit capability.');
 const [presence,moduleIds,note,remaining=[]]=spec,modules=moduleIds.map(id=>backboneModules.find(m=>m.id===id)!);
 const runtime=(key:'node'|'php')=>modules.length?(modules.some(m=>m[key].status==='adapter-required')?'adapter-required':modules.some(m=>m[key].status==='limited')?'limited':'source-present'):'not-applicable';
 return {id,title:solution.title,group:solution.group,presence,label:almaPresenceLabels[presence],moduleIds,note,remaining,node:runtime('node'),php:runtime('php'),liveVerified:false as const};
}
export const almaCatalogCoverage=solutions.map(s=>almaCapability(s.id));
export const almaScopeBoundary='Broader kit reference. Source presence is separate from setup and live acceptance. Delivered research and editorial services are distinct from reusable client code; general AI OS deployment and orchestration remain excluded.';
export const almaReferenceModules=[
 {id:'public-site',title:'Public marketing site',group:'website',moduleIds:['business','content','media','seo'],solutionIds:['website','local-seo'],catalog:'explicit'},
 {id:'content-cms',title:'Content CMS',group:'website',moduleIds:['content'],solutionIds:['website','visual-editor'],catalog:'bundled'},
 {id:'visual-editor',title:'Visual editor & builder',group:'website',moduleIds:['visual-editor'],solutionIds:['visual-editor'],catalog:'explicit'},
 {id:'ordering',title:'Ordering & restaurant requests',group:'commerce',moduleIds:['pickup','reservations','payments'],solutionIds:['pickup-delivery','table-reservations','payments'],catalog:'explicit'},
 {id:'tracking',title:'Customer order tracking',group:'commerce',moduleIds:['pickup','live-updates'],solutionIds:['pickup-delivery'],catalog:'bundled'},
 {id:'kitchen',title:'Kitchen display & order board',group:'commerce',moduleIds:['pickup'],solutionIds:['pickup-delivery'],catalog:'bundled'},
 {id:'accounts',title:'Customer accounts & sign-in',group:'website',moduleIds:['accounts','social-login'],solutionIds:['customer-portal'],catalog:'explicit'},
 {id:'loyalty',title:'Loyalty pilot',group:'members',moduleIds:['loyalty'],solutionIds:['loyalty'],catalog:'explicit'},
 {id:'crm',title:'Customer profiles & bounded follow-up',group:'sales',moduleIds:['crm'],solutionIds:['crm','customer-retention'],catalog:'explicit'},
 {id:'messaging',title:'Web push & transactional email',group:'messaging',moduleIds:['push','email'],solutionIds:['transactional-email'],catalog:'bundled'},
 {id:'ai-assist',title:'Optional restaurant editing assistant',group:'messaging',moduleIds:['site-ai'],solutionIds:[],catalog:'not-listed'},
 {id:'admin-suite',title:'Admin, staff roles & internal help',group:'care',moduleIds:['admin'],solutionIds:['access-security','human-handoff'],catalog:'bundled'},
 {id:'delivery',title:'Node / PHP delivery & release checks',group:'care',moduleIds:[],solutionIds:['hosting'],catalog:'bundled'},
] as const;

/** Presentation copy is neutral; original archive and review provenance remain intact. */
export function broaderKitCopy(value:string){return value.replace(/alma[\s-]*chaab/gi,'Broader kit').replace(/almachaab\d*/gi,'broader-kit').replace(/\bAlma\b/gi,'Broader kit');}
