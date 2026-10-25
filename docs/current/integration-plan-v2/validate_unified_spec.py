import copy
import json
import hashlib
import argparse
from pathlib import Path

P = Path(__file__).resolve().parent

def validate(b, spec, baseline, ready):
    errors=[]
    def require(value, msg):
        if not value: errors.append(msg)
    require(b['schemaVersion']=='proposal-3.0','unexpected proposal version')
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
        require(old['steps'] == new.get('steps',[]),'prior workflow effect contract changed unexpectedly: '+old['id'])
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
    require(spec['scenarioCount']==len(cases)==112,'unexpected scenario count')
    for c in cases.values():
        require(c['status']=='not-run','unexecuted scenario claims result: '+c['id'])
        for phase in c['phaseRefs']: require(phase in phases,'scenario references missing phase')
        require(c['severity'] in ('major','critical'),'unsupported severity')
    require(spec['releasePolicy']['blockedOrSkippedCountsAsPassed'] is False,'blocked/skipped cannot pass')
    require(spec['loadPlan']['targetsAlreadyAchieved'] is False,'load targets are not achieved results')
    require(spec['schemaVersion']=='specification-3.0','unexpected test specification version')
    require(spec['familyCount']==len({c['family'] for c in cases.values()})==17,'failure-family mismatch')
    original_cases=spec['scenarios'][:84]
    require(hashlib.sha256(json.dumps(original_cases,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()=='f97af910335221dca7a436b7492d3b90e169b6762bb206f453a862b6d39808fc','prior84 acceptance scenarios changed or reordered')
    require({f'COL-{i:02}' for i in range(1,13)}|{f'DATA-{i:02}' for i in range(1,11)}|{f'LAUNCH-{i:02}' for i in range(1,7)} <= set(cases),'missing addendum acceptance case')
    collection=b['collectionProfile']
    require(all(collection.get(k) is False for k in ['stealthEnabled','proxyRotationEnabled','captchaSolvingEnabled','fingerprintSpoofingEnabled']),'evasion option enabled')
    require(collection['unknownSourceBehavior']=='disabled-until-reviewed-policy','unknown collector allowed')
    render=collection['renderEscalation']
    require(render['requiredStatus']==200 and render['requiresContentReason'] and render['afterAccessDenialAllowed'] is False and render['subresourcesUseSamePolicy'],'unsafe render escalation')
    robots=collection['robots']; polite=collection['politeness']
    require(robots['unreachableBehavior']=='complete-disallow','robots network error fails open')
    require(robots['normalCacheMaxSeconds']<=86400 and robots['minimumParserCapacityBytes']>=512000,'robots cache/parser contract invalid')
    require(polite['sharedOriginScheduler'] and polite['maxInFlightPerOrigin']==1 and polite['minGapMs']>=1000 and polite['retryAfterRequired'] and polite['domainOptOutCheckedBeforeDispatch'],'politeness bypass')
    require(polite['thirdPartyFormSubmissionAllowed'] is False and polite['loginAreaAllowed'] is False,'unauthorized interaction')
    require({'userAgent','robotsDecision','sourcePolicyVersion','httpStatus','finalUrl','observedAt','transport','contentHash','retentionDecision'} <= set(collection['fetchProvenanceRequired']),'incomplete fetch provenance')
    for sid in ['google-ui-review','rekvizitai-manual','social-profile-links']:
        source=sources.get(sid,{})
        require(source.get('automationAllowed') is False and source.get('defaultDeny') is True and source.get('allowedPurpose')==[],'unreviewed UI/directory/profile automation allowed: '+sid)
    corpus=b['corpusContract']
    require(corpus['implemented'] is False and corpus['privateStoreAndPublicCorpusPhysicallySeparated'] and corpus['separateStorageRolesCredentialsAndKeys'] and corpus['privateToPublicDirectWriteAllowed'] is False,'corpus separation/readiness invalid')
    require(corpus['rawPagesPubliclyRedistributed'] is False and corpus['nameOnlyMergeAllowed'] is False and corpus['observedAtIsValidFrom'] is False,'corpus rights/identity/history invalid')
    require({'validFrom','validTo','recordedFrom','recordedTo'}==set(corpus['bitemporalFields']),'incomplete temporal model')
    require('apply-tombstones-before-restored-data-is-served' in corpus['downstreamCorrectionDeletion'],'restore can resurrect removed data')
    privacy=b['privacyContract']
    require(privacy['lawfulBasisPerPurposeRequired'] and privacy['liaWhenRelyingOnLegitimateInterests'],'missing purpose/basis review')
    require(privacy['article14']['exceptionsRequireDocumentedReview'] and set(privacy['article14']['earliestTrigger'])=={'within-one-month','first-communication-if-earlier','first-disclosure-if-earlier'},'incorrect notice triggers')
    require(privacy['dpia']['screenBeforeProcessing'] and privacy['dpia']['requiredWhenLikelyHighRiskOrApplicableList'] and privacy['dpia']['largeDatabaseAloneIsAutomaticRule'] is False,'DPIA scope misrepresented')
    voice=b['voiceTransparency']
    require(voice['discloseAiAtFirstInteraction'] and voice['hardLaunchRequirement'] and voice['disclosureIsRecordingPermission'] is False,'voice transparency gate invalid')
    launch=b['commercialLaunchContract']
    require(launch['currentStage']=='planning-not-release-certified' and launch['publicLaunchEnabled'] is False and launch['externalEffectsAuthorizedByThisArtifact'] is False,'false commercial launch readiness')
    require(set(launch['laterWavesRequirePaidPilotEvidence'])=={'P5','P6','P7','P8'} and launch['earlySharedContractDesignAllowed'],'expansion gate missing or prerequisites delayed')
    require(b['apiPlan']['publishedPersonalContactsAllowedByDefault'] is False,'personal contacts public by default')
    require(ready['schemaVersion']=='readiness-3.0' and ready['sourceCommit']==b['readinessEvidence']['sourceCommit'],'readiness baseline mismatch')
    require(all(ready.get(k) is False for k in ['completeAudit','capabilityInventoryComplete','collectorInventoryComplete','productTestsExecutedThisRevision','currentReleaseCertified']),'seed inventory falsely certified')
    capability=index(ready['capabilityLedger'],'capability')
    collectors=index(ready['collectorInventory'],'collector')
    tickets=index(ready['implementationTickets'],'ticket')
    require(bool(capability) and bool(collectors) and bool(ready['networkSurfaceCandidates']),'missing current-source seed')
    for item in capability.values():
        require(item['testsExecutedThisRevision'] is False and item['liveVerified'] is False,'seed capability falsely tested/live')
        for file in item['sourceFiles']: require(len(file['sha256'])==64 and bool(file['path']),'invalid source fingerprint')
    for collector in collectors.values(): require(collector['sourcePolicyRef'] in sources or collector['sourcePolicyRef']=='per-request-source-required','unknown collector policy')
    require({'W0-01','W0-02'} <= set(tickets),'missing first execution tickets')
    require(tickets.get('W0-02',{}).get('after')==['W0-01'],'collector repairs bypass inventory')
    visiting=set(); finished=set()
    def visit_ticket(tid):
        if tid in visiting: errors.append('ticket dependency cycle: '+tid); return
        if tid in finished or tid not in tickets: return
        visiting.add(tid)
        for dep in tickets[tid]['after']:
            require(dep in tickets,'unknown ticket dependency: '+dep)
            visit_ticket(dep)
        visiting.remove(tid); finished.add(tid)
    for ticket in tickets.values():
        require(ticket['status']=='not-started' and ticket['phaseRef'] in phases and bool(ticket['acceptance']),'ticket falsely executed or lacks acceptance')
        visit_ticket(ticket['id'])
    require(all(g['state']=='not-certified' for g in ready['releaseGates']),'release gate falsely certified')
    return errors

if __name__=='__main__':
    b=json.loads((P/'Growth-OS-Integration-Blueprint.proposed.json').read_text())
    spec=json.loads((P/'Growth-OS-Stress-Test-Specification.json').read_text())
    old=json.loads((P/'baseline-Growth-OS-Integration-Blueprint.proposed.json').read_text())
    ready=json.loads((P/'execution-readiness.json').read_text())
    args=argparse.ArgumentParser()
    args.add_argument('--repo',type=Path,help='Optionally compare listed source/test pointers and fingerprints against this checkout; not a runtime test')
    opts=args.parse_args()
    if opts.repo:
        root=opts.repo.resolve()
        for item in ready['capabilityLedger']:
            for file in item['sourceFiles']:
                path=(root/file['path']).resolve()
                if not path.is_relative_to(root) or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=file['sha256']:
                    raise SystemExit('Source pointer/fingerprint mismatch: '+file['path'])
            for path in item['testPaths']:
                target=(root/path).resolve()
                if not target.is_relative_to(root) or not target.is_file(): raise SystemExit('Missing scoped test pointer: '+path)
        for item in ready['networkSurfaceCandidates']:
            path=(root/item['path']).resolve()
            if not path.is_relative_to(root) or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=item['sha256']:
                raise SystemExit('Network inventory fingerprint mismatch: '+item['path'])
    errors=validate(b,spec,old,ready)
    if errors: raise SystemExit('\n'.join(errors))
    probes=[]
    def rejected(name, mutate):
        changed=copy.deepcopy(b); changed_spec=copy.deepcopy(spec)
        mutate(changed,changed_spec)
        if not validate(changed,changed_spec,old,ready): raise AssertionError('validator failed to reject: '+name)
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
    rejected('stealth enabled',lambda x,s:x['collectionProfile'].update(stealthEnabled=True))
    rejected('browser escalation after denial',lambda x,s:x['collectionProfile']['renderEscalation'].update(afterAccessDenialAllowed=True))
    rejected('robots failure allowed',lambda x,s:x['collectionProfile']['robots'].update(unreachableBehavior='allow'))
    rejected('per-origin pacing bypass',lambda x,s:x['collectionProfile']['politeness'].update(sharedOriginScheduler=False))
    rejected('missing fetch provenance',lambda x,s:x['collectionProfile']['fetchProvenanceRequired'].remove('robotsDecision'))
    rejected('Google UI automation enabled',lambda x,s:next(p for p in x['sourcePolicies'] if p['id']=='google-ui-review').update(automationAllowed=True))
    rejected('private to corpus direct write',lambda x,s:x['corpusContract'].update(privateToPublicDirectWriteAllowed=True))
    rejected('observation date becomes effective date',lambda x,s:x['corpusContract'].update(observedAtIsValidFrom=True))
    rejected('lost first-disclosure notice trigger',lambda x,s:x['privacyContract']['article14']['earliestTrigger'].remove('first-disclosure-if-earlier'))
    rejected('voice disclosure optional',lambda x,s:x['voiceTransparency'].update(hardLaunchRequirement=False))
    rejected('unverified public launch',lambda x,s:x['commercialLaunchContract'].update(publicLaunchEnabled=True))
    rejected('old scenario silently rewritten',lambda x,s:s['scenarios'][0].update(requiredOutcome='Always pass'))
    changed_ready=copy.deepcopy(ready); changed_ready['completeAudit']=True
    if not validate(b,spec,old,changed_ready): raise AssertionError('false complete audit accepted')
    probes.append('seed inventory falsely complete')
    changed_ready=copy.deepcopy(ready); changed_ready['implementationTickets'][0]['after']=['W0-02']
    if not validate(b,spec,old,changed_ready): raise AssertionError('ticket cycle accepted')
    probes.append('implementation ticket cycle')
    result={'status':'ARTIFACT_CONSISTENCY_PASS','blueprintVersion':b['schemaVersion'],
      'disabledWorkflows':len(b['workflows']),'unboundConnections':len(b['connections']),
      'sourcePolicies':len(b['sourcePolicies']),
      'failureFamilies':spec['familyCount'],'capabilityRows':len(ready['capabilityLedger']),'collectorGroups':len(ready['collectorInventory']),'sourcePointerCheckExecuted':bool(opts.repo),'plannedNotRunScenarios':len(spec['scenarios']),
      'negativeIntegrityProbesRejected':len(probes),'probeNames':probes,
      'productStressTestsExecuted':0,'liveProviderActionsExecuted':0,
      'limits':'Artifact consistency only. Does not validate current app implementation, provider support or production readiness.'}
    (P/'artifact-validation-result.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,indent=2))
