import copy
import json
from pathlib import Path

P = Path(__file__).resolve().parent

def validate(b, spec, baseline):
    errors=[]
    def require(value, msg):
        if not value: errors.append(msg)
    require(b['schemaVersion']=='proposal-2.0','unexpected proposal version')
    require(b['executionEnabled'] is False and b['importableByCurrentGrowthOS'] is False,'proposal must not execute/import')
    require(b['standaloneResearchRequiresScout'] is False and b['standaloneResearchRequiresGoogleBilling'] is False,'mandatory dependencies contradict standalone plan')
    require(b['readinessEvidence']['productTestsExecutedThisRevision'] is False,'no product-test certification')
    require(spec['executionStatus']=='not-executed','stress scenarios must remain unexecuted')
    require(spec['liveProviderCallsPermittedByThisFile'] is False,'test spec cannot authorize provider calls')
    require(spec['fixturePassIsLiveCertification'] is False,'fixtures cannot certify live')
    def index(items, label):
        ids=[x['id'] for x in items]
        require(len(ids)==len(set(ids)),label+' duplicate IDs')
        return {x['id']:x for x in items}
    connections=index(b['connections'],'connection')
    sources=index(b['sourcePolicies'],'source')
    workflows=index(b['workflows'],'workflow')
    cases=index(spec['scenarios'],'scenario')
    phases=index(b['implementationWaves'],'phase')
    guards=set(b['guards'])
    require(len(guards)==len(b['guards']),'duplicate guards')
    require(len(b['canonicalEntities'])==len(set(b['canonicalEntities'])),'duplicate entity')
    require(set(w['id'] for w in baseline['workflows']) <= set(workflows),'prior workflow dropped')
    for old in baseline['workflows']:
        new=workflows.get(old['id'],{})
        require({s['id']:s['capability'] for s in old['steps']} == {s['id']:s['capability'] for s in new.get('steps',[])},'prior workflow effect contract changed unexpectedly: '+old['id'])
    for c in connections.values():
        require(c['businessRef']==b['scope']['businessRef'],'connection crosses business: '+c['id'])
        require(c['bindingState']=='unbound' and c['vaultReference'] is None and c['liveVerified'] is False,'connection cannot claim live binding: '+c['id'])
        require(not c['existingCapability'],'unverified proposed connection has executed capabilities')
    required_read={'business_scope','capability_supported','account_bound','purpose_allowed','fresh_permission'}
    required_write=required_read|{'mapping_approved','standing_policy_or_action_approval','approved_budget'}
    required_source={'business_scope','source_policy_valid','source_adapter_verified','collection_budget','network_scope_valid'}
    for w in workflows.values():
        label=w['id']
        require(w['enabled'] is False,'enabled draft workflow: '+label)
        require(w['businessRef']==b['scope']['businessRef'],'workflow crosses business: '+label)
        require(b['workflowPhases'].get(label) in phases,'workflow missing phase: '+label)
        for ref in w['acceptanceTestRefs']: require(ref in cases,'unknown acceptance scenario: '+ref)
        steps=index(w['steps'],label+' step')
        for s in steps.values():
            sg=set(s['guards'])
            require('business_scope' in sg,'step lacks business scope: '+label+'/'+s['id'])
            require(sg <= guards,'unknown guards: '+label+'/'+s['id'])
            require(s['implementationState']=='proposed','step claims implementation: '+label+'/'+s['id'])
            for dep in s['after']: require(dep in steps,'unknown step dependency: '+label+'/'+dep)
            c=s.get('connectionRef')
            if c:
                require(c in connections,'unknown connection: '+str(c))
                if c in connections:
                    require(s['capability'] in connections[c]['proposedCapabilities'],'unknown provider capability: '+s['capability'])
                required=required_write if s['effect'] in ('proposed-write','client-runtime-write') else required_read
                require(required <= sg,'missing external guards: '+label+'/'+s['id'])
            elif s['effect']=='source-read':
                src=s.get('sourcePolicyRef')
                require(src in sources,'unknown source: '+str(src))
                require(required_source <= sg,'missing source guards: '+label+'/'+s['id'])
                require(b['sourceCapabilities'].get(s['capability'])==src,'source capability/policy mismatch')
                if src in sources: require(bool(sources[src]['allowedPurpose']) and not sources[src].get('defaultDeny',False),'unapproved source referenced by runnable template')
                if src=='business-site': require({'identity_confirmed','official_site_verified'} <= sg,'deep audit before identity/domain confirmation')
            else:
                require(s['capability'] in b['internalCapabilities'],'unregistered internal capability')
            if s['capability']=='site.release.publish':
                require({'staging_passed','release_authorized','runtime_capability_supported'} <= sg,'publication missing acceptance/authority')
            if s['capability']=='ads.campaign.activate':
                require({'ad_account_ready','campaign_revision_approved','conversion_test_passed','provider_budget_semantics_reviewed'} <= sg,'ads missing activation checks')
            if s['capability']=='membership.entitlement.update':
                require({'payment_state_verified','entitlement_rules_approved'} <= sg,'entitlement missing authority')
        active=set(); done=set()
        def visit(k):
            if k in active:
                errors.append('workflow dependency cycle: '+label); return
            if k in done or k not in steps: return
            active.add(k)
            for dep in steps[k]['after']: visit(dep)
            active.remove(k); done.add(k)
        for k in steps: visit(k)
    require(sum(x['weight'] for x in b['metricContract']['health']['dimensions'])==100,'health weights do not sum to 100')
    require(b['metricContract']['health']['noMeasuredChecks'] is None,'unknown health must be null')
    require(b['metricContract']['health']['unknownAsPassOrFail'] is False,'missing data must not score')
    require(b['metricContract']['health']['missingApiIsNotApplicable'] is False,'API absence is not inapplicability')
    require(b['apiPlan']['enabled'] is False and b['apiPlan']['restrictedSourceContentExposed'] is False,'public API unsafe readiness claim')
    require(b['communicationPolicy']['publicContactIsMarketingPermission'] is False,'public contact implies marketing permission')
    require(b['communicationPolicy']['reimportCanClearSuppression'] is False,'reimport can reactivate opt-outs')
    require(b['collectionProfile']['bypassAccessControls'] is False,'access bypass enabled')
    require(b['budgetPolicy']['unconfiguredBudgetBehavior']=='external-dispatch-disabled','unconfigured budgets must block dispatch')
    require(spec['scenarioCount']==len(cases)==84,'unexpected scenario count')
    for c in cases.values():
        require(c['status']=='not-run','unexecuted scenario claims result: '+c['id'])
        for phase in c['phaseRefs']: require(phase in phases,'scenario references missing phase')
        require(c['severity'] in ('major','critical'),'unsupported severity')
    require(spec['releasePolicy']['blockedOrSkippedCountsAsPassed'] is False,'blocked/skipped cannot pass')
    require(spec['loadPlan']['targetsAlreadyAchieved'] is False,'load targets are not achieved results')
    return errors

if __name__=='__main__':
    b=json.loads((P/'Growth-OS-Integration-Blueprint.proposed.json').read_text())
    spec=json.loads((P/'Growth-OS-Stress-Test-Specification.json').read_text())
    old=json.loads((P/'baseline-Growth-OS-Integration-Blueprint.proposed.json').read_text())
    errors=validate(b,spec,old)
    if errors: raise SystemExit('\n'.join(errors))
    probes=[]
    def rejected(name, mutate):
        changed=copy.deepcopy(b); changed_spec=copy.deepcopy(spec)
        mutate(changed,changed_spec)
        if not validate(changed,changed_spec,old): raise AssertionError('validator failed to reject: '+name)
        probes.append(name)
    rejected('enabled workflow',lambda x,s:x['workflows'][0].update(enabled=True))
    rejected('missing external scope guard',lambda x,s:x['workflows'][0]['steps'][1]['guards'].remove('business_scope'))
    rejected('workflow cycle',lambda x,s:x['workflows'][0]['steps'][0]['after'].append(x['workflows'][0]['steps'][-1]['id']))
    rejected('foreign business binding',lambda x,s:x['connections'][0].update(businessRef='business:foreign'))
    rejected('false live verification',lambda x,s:x['connections'][0].update(liveVerified=True))
    rejected('unknown source policy',lambda x,s:x['workflows'][3]['steps'][1].update(sourcePolicyRef='missing-source'))
    rejected('broken score weights',lambda x,s:x['metricContract']['health']['dimensions'][0].update(weight=21))
    rejected('unexecuted scenario marked passed',lambda x,s:s['scenarios'][0].update(status='passed'))
    rejected('restricted public API data',lambda x,s:x['apiPlan'].update(restrictedSourceContentExposed=True))
    rejected('suppression reset',lambda x,s:x['communicationPolicy'].update(reimportCanClearSuppression=True))
    result={'status':'ARTIFACT_CONSISTENCY_PASS','blueprintVersion':b['schemaVersion'],
      'disabledWorkflows':len(b['workflows']),'unboundConnections':len(b['connections']),
      'sourcePolicies':len(b['sourcePolicies']),'plannedNotRunScenarios':len(spec['scenarios']),
      'negativeIntegrityProbesRejected':len(probes),'probeNames':probes,
      'productStressTestsExecuted':0,'liveProviderActionsExecuted':0,
      'limits':'Artifact consistency only. Does not validate current app implementation, provider support or production readiness.'}
    (P/'artifact-validation-result.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,indent=2))
