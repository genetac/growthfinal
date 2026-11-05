#!/usr/bin/env python3
"""Rebuild review artifacts from the bundled plan, never install modules."""
import hashlib,json,re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
raw=(ROOT/'source-plan.md').read_bytes()
plan=raw.decode('utf-8')
sha=hashlib.sha256(raw).hexdigest()
rows=re.findall(r'^\| (E\d{2}) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$',plan,re.M)
heads=list(re.finditer(r'^### (E\d{2}) — ([^\n]+)\n',plan,re.M))
if len(rows)!=38 or len(heads)!=38: raise SystemExit('plan format changed; reconcile manually')
cards={}
for head in heads:
    rest=plan[head.end():]
    stop=re.search(r'^#{2,3} ',rest,re.M)
    body=rest[:stop.start()] if stop else rest
    cards[head.group(1)]={'title':head.group(2),'body':body.strip()}
candidate_rows=[
 ('cash-flow','E04',['invoicing','accounting','spend-control']),('tax-workspace','E05',['invoicing','accounting']),
 ('fx-exposure','E06',['accounting','cash-flow']),('spend-control','E07',['expenses','accounting','supplier-management']),
 ('order-operations','E08',['ecommerce','inventory','payments','delivery-quality']),('delivery-quality','E10',['field-service','order-operations']),
 ('process-insights','E12',['workflow-automation']),('supplier-management','E14',['inventory','spend-control','logistics']),
 ('logistics','E15',['order-operations','supplier-management']),('demand-planning','E16',['inventory','supplier-management']),
 ('recruiting','E21',['staff-onboarding','appointments']),('staff-feedback','E24',['staff-planning']),('goals-feedback','E25',['staff-feedback']),
 ('security-events','E27',['monitoring','access-security']),('compliance-workspace','E31',['consent','tax-workspace','access-security']),
 ('contract-lifecycle','E32',['esign','crm']),('dispute-casework','E33',['payments']),('policy-register','E34',['staff-onboarding']),
 ('sustainability-records','E34',['spend-control']),('risk-register','E35',['compliance-workspace','continuity']),
 ('continuity','E37',['backups','risk-register']),('trade-watch','E38',['supplier-management','risk-register'])]
if len(candidate_rows)!=22 or len({x[0] for x in candidate_rows})!=22:raise SystemExit('candidate IDs invalid')
engines=[]
for eid,title,treatment,mapping in rows:
    engines.append({'id':eid,'title':title.strip(),'treatment':treatment.strip(),'mapping':mapping.strip(),
                    'referencedIds':re.findall(r'`([^`]+)`',mapping),'reviewCard':f'docs/engines/{eid}.md','status':'planned-or-existing-unverified'})
    doc=ROOT/'docs'/'engines'/f'{eid}.md';doc.parent.mkdir(parents=True,exist_ok=True)
    doc.write_text(f'# {eid} — {cards[eid]["title"]}\n\nStatus: planning contract; see package status matrix.\n\n{cards[eid]["body"]}\n',encoding='utf-8')
caps=[]
for cid,eid,optional in candidate_rows:
    cap={'id':cid,'planEngine':eid,'planCard':f'docs/engines/{eid}.md','classification':'candidate-independent-business-capability',
         'readiness':'manual-workflow-candidate','supportedProductionRuntimes':[],
         'plannedModes':['manual','import','connected'],
         'modeStatus':'bounded manual workflow and CSV create-only import candidates; connected mode unimplemented',
         'technicalFoundations':['scoped-authentication','private-storage','data-ownership','audit-and-rights','recovery'],
         'optionalBusinessPartners':optional,'externalEffectsEnabled':False,
         'requiresClientAcceptance':True,'minimumReview':['scope','input-output-contract','persistence','authorization','privacy','recovery','ui','behavior-and-failure','actual-host','provider-if-selected'],
         'prototypeSubset': 'Node manual record and evidence workflow candidate' + {'cash-flow':'; C04 scenario inputs and preview','spend-control':'; C06 preview','fx-exposure':'; C05 preview','demand-planning':'; naive one-step baseline','risk-register':'; ordinal score'}.get(cid,''),
         'fullBusinessCapabilityImplemented':False}
    folder=ROOT/'capabilities'/cid;folder.mkdir(parents=True,exist_ok=True)
    (folder/'capability.contract.json').write_text(json.dumps(cap,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    (folder/'index.mjs').write_text("import {bindManualCapability} from '../../src/capability-port.mjs';\nexport const capabilityId="+json.dumps(cid)+";\nexport const bind=(bridge)=>bindManualCapability(bridge,capabilityId);\n",encoding='utf-8')
    (folder/'index.d.mts').write_text("import type {ManualCapabilityPort} from '../../src/index.mjs';\nexport declare const capabilityId: "+json.dumps(cid)+";\nexport declare function bind(bridge:Record<string,Function>):ManualCapabilityPort;\n",encoding='utf-8')
    (folder/'README.md').write_text(f'# {cid}\n\nThis capability has an executable, bounded manual workflow and CSV import candidate. Actual host and client acceptance remain required.\n\nPlan card: [{eid}](../../docs/engines/{eid}.md).\n\nExecutable subset: {cap["prototypeSubset"]}.\n\nOptional business partners are explicitly listed in [capability.contract.json](capability.contract.json); they are not auto-selected.\n',encoding='utf-8')
    caps.append(cap)
def table(prefix):
    result=[]
    for line in plan.splitlines():
        if line.startswith('| '+prefix):
            cells=[p.strip() for p in line.strip().strip('|').split('|')]
            result.append(cells)
    return result
frameworks=[
 ('identity-access','PF-01'),('domain-data-quality','PF-02'),('events-jobs-reconciliation','PF-03'),
 ('integration-adapters','PF-04'),('workflow-rules','PF-05'),('deterministic-calculations','PF-06'),('observability-recovery','PF-07')]
providers=['stripe','adyen','paypal','paysera','montonio','sepa','xero','quickbooks','twilio','meta-whatsapp','smtp','sftp','csv','n8n','temporal','opentelemetry','postgresql','redis','rabbitmq','sqs',
 'dataforseo','semrush','ahrefs','google-search-console','google-business-profile','google-analytics','google-pagespeed-crux','google-places',
 'shopify','woocommerce','generic-carrier','tax-authority','bank-statement','peppol','exchange-rates','scrapling']
core_prototype={'identity-access':'opaque bearer credentials, operation/action grants, transactional tenant-installation-module-record checks, per-actor host seam','domain-data-quality':'strict source/workflow/evidence schemas, reviewed initial-source amendments, immutable source history and explicit references','events-jobs-reconciliation':'atomic application receipts/events, optimistic revisions, durable erasure intents and local recovery, transactional internal monitor scheduler; remote reconciliation remains unimplemented','integration-adapters':'bounded offline CSV import and ModuleApi-compatible Node BFF adapter; all remote transports remain unimplemented','workflow-rules':'22 evidence workflows, independent corrections and approvals, explicit business exception paths and bounded monitor rules','deterministic-calculations':'20 bounded integer/BigInt calculations plus domain-specific backtesting and reconciliation','observability-recovery':'durable internal findings, source-dimension/freshness checks, encrypted snapshots, durable erasure-ledger recovery and credential revocation; offsite and host acceptance remain open'}
for fid,pf in frameworks:
    path=ROOT/'frameworks'/fid;path.mkdir(parents=True,exist_ok=True)
    descriptor={'id':fid,'planId':pf,'scope':'shared-foundation','prototype':core_prototype[fid],'productionStatus':'not-verified','referencePlan':'../../source-plan.md'}
    (path/'framework.contract.json').write_text(json.dumps(descriptor,indent=2)+'\n',encoding='utf-8')
    (path/'README.md').write_text(f'# {fid}\n\nFoundation reference: {pf}.\n\nLocal review subset: {core_prototype[fid]}.\n\nProduction status: not verified. Refer to [source plan](../../source-plan.md) and [implementation status](../../docs/IMPLEMENTATION-STATUS.md).\n',encoding='utf-8')
for pid in providers:
    path=ROOT/'adapters'/pid;path.mkdir(parents=True,exist_ok=True)
    descriptor={'id':pid,'kind':'external-integration-candidate','status':'not-implemented','externalActionsEnabled':False,'providerVerified':False,
                'requirements':['review provider terms and account scope','define typed operations and data ownership','store credentials in the host secret manager','test sandbox, retries and uncertainty','record actual named-account acceptance'],
                'configurationExample':{'accountReference':'replace-with-non-secret-reference','mode':'read','enabled':False}}
    if pid=='csv':descriptor.update({'kind':'offline-import-adapter','status':'bounded-offline-import-candidate','implementation':'../../src/csv-import.mjs','requirements':['review real file mapping, encoding, units and identities','approve create-only whole-module scope','accept 30kB and 100-record limits','test actual source files; no provider certification implied']})
    (path/'adapter.contract.json').write_text(json.dumps(descriptor,indent=2)+'\n',encoding='utf-8')
    (path/'README.md').write_text(f'# {pid}\n\n'+('Bounded offline CSV import is executable in src/csv-import.mjs. It is not a remote provider connection.\n\n' if pid=='csv' else '')+f'Planning descriptor for remote access.  No provider SDK, service, connector, credentials, remote access, or installation is included.\n\nReview [adapter.contract.json](adapter.contract.json) and the per-provider acceptance requirements before implementing.\n',encoding='utf-8')
data=ROOT/'data';data.mkdir(exist_ok=True)
def save(name,obj):(data/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
save('engines.json',{'planSha256':sha,'engines':engines})
save('capabilities.json',{'planSha256':sha,'capabilities':caps})
save('frameworks.json',{'core':[{'id':a,'plan':b,'status':'prototype-or-design-see-status-matrix'} for a,b in frameworks],
     'externalOptions':[{'id':x,'status':'not-installed','activation':'disabled','providerAcceptance':'required-if-chosen'} for x in providers]})
save('work-items.json',{'care':table('CARE-'),'initialExpansion':table('EXP-'),'integrations':table('INT-'),'calculations':table('C0')+table('C1')+table('C2')})
save('provenance.json',{'planSha256':sha,'growthfinalReference':'51de89019245b27addf8a016a237dc6b162d8978',
     'referenceMeaning':'read-only main snapshot; another agent may have newer work',
     'generation':'scripts/generate-plan-data.py','externalProviderAccess':False})
print(json.dumps({'engines':len(engines),'candidateCapabilities':len(caps),'careItems':len(table('CARE-')),'initialTickets':len(table('EXP-')),'integrations':len(table('INT-')),'calculations':len(table('C0')+table('C1')+table('C2')),'planSha256':sha}))
