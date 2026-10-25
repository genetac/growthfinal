(function installScoutSimpleModeV1(){
  'use strict';
  const KEY='scoutPresentationModeV1';
  const $=(s)=>document.querySelector(s);
  const $$=(s)=>[...document.querySelectorAll(s)];
  const projection=globalThis.GrowthOsUiProjectionV1;
  let mode='simple';

  function label(tab,value){const node=$(`.tab-btn[data-tab="${tab}"]`); if(node) node.textContent=value;}
  function moveExactBusinessFirst(){
    const deck=$('.scan-command-deck-v86'), exact=$('#businessLookupPanelV9130');
    if(!deck||!exact||exact.dataset.simpleMoved==='1') return;
    exact.dataset.simpleMoved='1'; exact.open=true;
    const summary=exact.querySelector('summary span'); if(summary) summary.textContent='Find one business';
    const small=exact.querySelector('summary small'); if(small) small.textContent='Name + city or a public business URL';
    deck.insertBefore(exact,deck.firstElementChild);
    const maps=$('#guidedGrowthRunV9650'); if(maps){ const strong=maps.querySelector('.guided-scan-title-v9610 strong'); if(strong) strong.textContent='Other scan type · Maps market'; }
    const website=$('#websiteOnlyScanPanelV9569 summary span'); if(website) website.textContent='Other scan type · Website-only audit';
  }
  function ensureModeControl(){
    if($('#scoutModeControlV1')) return;
    const settings=$('#tab-settings .setup-hero'); if(!settings) return;
    const wrap=document.createElement('section'); wrap.id='scoutModeControlV1'; wrap.className='scout-mode-control-v1';
    wrap.innerHTML='<div><b>Interface mode</b><small>Simple hides technical controls from daily work. Expert keeps every existing diagnostic and provider surface.</small></div><button type="button" class="secondary-action" id="scoutModeToggleV1"></button>';
    settings.parentNode.insertBefore(wrap,settings);
    $('#scoutModeToggleV1')?.addEventListener('click',async()=>{mode=mode==='simple'?'expert':'simple'; await chrome.storage.local.set({[KEY]:mode}); applyMode();});
  }
  function applyMode(){
    const simple=mode!=='expert'; document.body.classList.toggle('scout-simple-mode-v1',simple); document.body.classList.toggle('scout-expert-mode-v1',!simple);
    label('scanner','Scan'); label('reviews',simple?'Results':'Business'); label('operations',simple?'Queue':'Actions'); label('settings',simple?'Settings':'More'); label('ai','AI');
    const ai=$('.tab-btn[data-tab="ai"]'); if(ai) ai.hidden=simple;
    const insights=$('.tab-btn[data-tab="insights"]'); if(insights) insights.hidden=true;
    const title=$('.topbar h1'); if(title) title.textContent='Scout';
    const workflow=$('.scout-workflow-v10f'); if(workflow) workflow.innerHTML='<span><b>Find</b> business</span><i>→</i><span><b>Confirm</b> match</span><i>→</i><span><b>Research</b> automatically</span><i>→</i><span><b>Review</b> results</span>';
    const toggle=$('#scoutModeToggleV1'); if(toggle) toggle.textContent=simple?'Switch to Expert mode':'Switch to Simple mode';
    moveExactBusinessFirst();
    if(simple && $('.tab-btn.tab-active[data-tab="ai"]')) $('.tab-btn[data-tab="reviews"]')?.click();
    renderQueue();
  }
  async function renderQueue(){
    const host=$('#tab-operations'); if(!host) return;
    let section=$('#scoutSimpleQueueV1');
    if(!section){ section=document.createElement('section'); section.id='scoutSimpleQueueV1'; section.className='scout-simple-queue-v1'; host.prepend(section); }
    if(mode==='expert') return;
    try{
      const response=await chrome.runtime.sendMessage({type:'get-state'}); const state=response?.state||{}; const job=state.businessResearchJobV3||{};
      const pending=state.pendingExactBusinessUiV3020||{};
      const lookupPhase=String(job?.dossierState?.lookupPhase||pending.phase||'');
      const lookupCandidate=job?.dossierState?.lookupCandidate||{};
      const identity=job?.target?.identity||{};
      const companyResearchStatus=String(lookupCandidate?.companyResearch?.status||job?.target?.registry?.status||pending.companyResearchStatus||'');
      const identityLocked=Boolean(identity.identityLocked||lookupCandidate.identityLocked||pending.identityLocked);
      const operatorApproved=Boolean(identity.operatorApproved||lookupCandidate.operatorApproved||pending.operatorApproved);
      const needsConfirmation=lookupPhase==='confirmation-required' || Boolean(identityLocked && !operatorApproved && ['review-ready','complete','partial'].includes(companyResearchStatus));
      const projectedStatus=lookupPhase==='identity-researching' || companyResearchStatus==='researching' ? 'researching' : state.status;
      const publicState=projection?.publicOperationalState({status:projectedStatus,phase:lookupPhase,job,needsConfirmation,blocked:Boolean(state.error&&state.status==='error')})||'Waiting';
      const stage=projection?.publicStage(job.stage||state.activeEntryStage)||'Finding business';
      const reason=publicState==='Researching'?`${stage}. Completed work is saved automatically.`:publicState==='Needs confirmation'?'Check the business identity before deeper research starts.':publicState==='Blocked'?(state.error||'Research needs your attention before it can continue.'):(publicState==='Complete'?'Research is complete. Open Results to review the dossier.':'No active research is running.');
      const action=publicState==='Complete'?['Results','reviews']:['Open Scan','scanner'];
      section.innerHTML=`<header><div><p class="settings-kicker">CURRENT QUEUE</p><h2>${publicState}</h2><p>${escapeHtml(String(reason))}</p></div><span class="scout-public-state-v1">${publicState}</span></header><div class="scout-simple-queue-stage-v1"><b>${escapeHtml(stage)}</b><small>${Number(job.completedStages?.length||0)} canonical checkpoints saved</small></div><button type="button" class="primary-action" id="scoutQueueActionV1">${action[0]}</button>`;
      $('#scoutQueueActionV1')?.addEventListener('click',()=>$('.tab-btn[data-tab="'+action[1]+'"]')?.click());
    }catch{ section.innerHTML='<header><div><p class="settings-kicker">CURRENT QUEUE</p><h2>Waiting</h2><p>Open Scan to start or resume research.</p></div></header>'; }
  }
  function escapeHtml(value){return String(value).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  document.addEventListener('click',(event)=>{const tab=event.target.closest?.('.tab-btn[data-tab="operations"]'); if(tab) setTimeout(renderQueue,0);});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local') return;
    if(changes[KEY]){mode=changes[KEY].newValue==='expert'?'expert':'simple';applyMode();return;}
    if(changes.scanState||changes.businessResearchJobsV3||changes.operatorAccountV1) renderQueue();
  });
  chrome.storage.local.get([KEY]).then((stored)=>{mode=stored?.[KEY]==='expert'?'expert':'simple';ensureModeControl();applyMode();});
})();
