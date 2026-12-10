import {studio,agent,catalog,welcome,atlas,types,plan,ids,title,offer,freshEnv,tableCounts,ask} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

test('suggests modules for an owner\'s message, inferred and priced, without choosing anything',()=>{
  const result=plan('We run a restaurant in Vilnius and want online table bookings',['website']);
  assert.equal(result.planner,'growthfinal-studio-planner/1');
  assert.equal(result.source,'planner');
  assert.deepEqual(result.understood,{intent:'plan',modules:['table-reservations'],industry:'restaurant',leadType:'restaurant',area:'Vilnius',country:'LT'});
  assert.equal(result.cards.length,1);
  const [card]=result.cards;
  assert.equal(card.kind,'modules');
  assert.equal(card.inferred,true);
  assert.equal(card.title,'Suggested for restaurants & cafés');
  // What the owner asked for first, then the usual set for restaurants, minus what is already chosen.
  const starter=catalog.industryStarters.find(row=>row.id==='restaurant');
  assert.deepEqual(ids(card.modules),['table-reservations',...starter.ids.filter(id=>id!=='website'&&id!=='table-reservations')].slice(0,studio.STUDIO_SUGGESTION_MAX));
  assert.equal(card.modules[0].reason,'You mentioned “table bookings”');
  assert.ok(card.modules.slice(1).every(line=>line.reason==='Usual for restaurants & cafés'));
  for(const line of card.modules){
    assert.equal(line.price,studio.modulePrice(line.id));
    assert.equal(line.title,title(line.id));
    assert.equal(line.selected,false);
  }
  // Foundations the suggestions would add are named, not chosen.
  const before=new Set(atlas.atlasSelection(['website']).all);
  assert.deepEqual(ids(card.automatic),atlas.atlasSelection(['website',...ids(card.modules)]).auto.filter(id=>!before.has(id)&&!ids(card.modules).includes(id)));
  assert.ok(ids(card.automatic).includes('consent'));
  assert.match(result.reply,/inferred from your message and the usual set for this kind of business; nothing is added until you choose\./);
  assert.ok(result.reply.includes(`Already in your solution: ${title('website')}.`));
  assert.deepEqual(result.actions,[{type:'focus',id:'table-reservations'},{type:'panel',panel:'map'}]);
});

test('reads Lithuanian: a café owner in Kaunas who needs a website and bookings',()=>{
  const result=plan('Turiu kavinę Kaune, reikia svetainės ir rezervacijų');
  assert.deepEqual(result.understood,{intent:'plan',modules:['website','table-reservations'],industry:'restaurant',leadType:'cafe',area:'Kaunas',country:'LT'});
  assert.deepEqual(ids(result.cards[0].modules).slice(0,2),['website','table-reservations']);
  assert.equal(result.cards[0].modules[0].reason,'You mentioned “svetaines”');
  // A furniture maker writing in Lithuanian gets the workshop module.
  const workshop=plan('Gaminame virtuvės baldus ir spintas, reikia pjovimo planų ir pasiūlymų');
  assert.equal(workshop.understood.intent,'plan');
  assert.equal(workshop.understood.industry,'furniture');
  assert.deepEqual(workshop.understood.modules,['furniture-workshop','quotes']);
});

test('prepares a lead search in either language and leaves running it to the Leads panel',()=>{
  const english=plan('Find furniture workshops in Kaunas');
  assert.equal(english.understood.intent,'find-leads');
  assert.deepEqual(english.cards,[{kind:'lead-search',typeId:'carpenter',typeLabel:types.leadType('carpenter').label,area:'Kaunas',country:'LT',note:'Map data © OpenStreetMap contributors (ODbL). Website checks run separately, robots.txt first.'}]);
  assert.deepEqual(english.actions,[{type:'panel',panel:'leads'},{type:'lead-search',typeId:'carpenter',area:'Kaunas',country:'LT'}]);
  assert.match(english.reply,/runs only when you press Search in the Leads panel/);

  const lithuanian=plan('Surask baldų dirbtuves Vilniuje');
  assert.deepEqual([lithuanian.understood.intent,lithuanian.understood.leadType,lithuanian.understood.area,lithuanian.understood.country],['find-leads','carpenter','Vilnius','LT']);
  const accented=plan('We are looking for hair salons in Klaipėda');
  assert.deepEqual([accented.understood.intent,accented.understood.leadType,accented.understood.area],['find-leads','hairdresser','Klaipėda']);
  const abroad=plan('Find dentists in Riga');
  assert.deepEqual([abroad.understood.leadType,abroad.understood.area,abroad.understood.country],['dentist','Riga',null]);
  assert.deepEqual(abroad.actions[1],{type:'lead-search',typeId:'dentist',area:'Riga',country:''});
  // Without a place, it asks for one; a bare "type in town" is a search too.
  const noPlace=plan('Find hair salons');
  assert.equal(noPlace.understood.intent,'find-leads');
  assert.match(noPlace.reply,/^Which town or district should I search for/);
  assert.deepEqual(noPlace.actions[1],{type:'lead-search',typeId:'hairdresser',area:'',country:''});
  assert.equal(plan('Restaurants in Vilnius').understood.intent,'find-leads');
});

test('an owner describing their own business gets a plan, not a search for competitors',()=>{
  const result=plan('I run a restaurant and want to find more customers');
  assert.equal(result.understood.intent,'plan');
  assert.equal(result.understood.industry,'restaurant');
  assert.ok(!result.actions.some(action=>action.type==='lead-search'));
  assert.equal(result.cards[0].modules[0].id,'local-seo');
  assert.equal(result.cards[0].modules[0].reason,'You mentioned “more customers”');
});

test('explains how a module connects, straight from the catalog',()=>{
  const result=plan('What does the CRM connect to?',['crm']);
  assert.equal(result.understood.intent,'explain');
  const crm=catalog.solutions.find(row=>row.id==='crm');
  const known=(list)=>list.filter(id=>catalog.solutions.some(row=>row.id===id));
  const [card]=result.cards;
  assert.equal(card.kind,'module');
  assert.equal(card.outcome,crm.outcome);
  assert.equal(card.acceptance,crm.acceptance);
  assert.equal(card.price,studio.modulePrice('crm'));
  assert.equal(card.selected,true);
  assert.deepEqual(ids(card.requires),known(crm.requires));
  assert.deepEqual(ids(card.recommends),known(crm.recommends));
  assert.deepEqual(ids(card.neededBy),catalog.solutions.filter(row=>row.requires.includes('crm')).map(row=>row.id));
  assert.ok(result.reply.startsWith(`${crm.title}: ${crm.outcome}`));
  assert.deepEqual(result.actions,[{type:'focus',id:'crm'},{type:'panel',panel:'map'}]);
  // A module that others need says so.
  const consent=plan('What does consent do?');
  assert.deepEqual(ids(consent.cards[0].neededBy),catalog.solutions.filter(row=>row.requires.includes('consent')).map(row=>row.id));
  assert.match(consent.reply,/It is needed by /);
});

test('prices a selection separately by cadence, and as packages that cover several chosen areas',()=>{
  const selection=['website','crm','email-marketing','voice-receptionist'];
  const result=plan('How much would my selection cost?',selection);
  assert.equal(result.understood.intent,'price');
  const [card]=result.cards;
  assert.equal(card.kind,'price');
  assert.deepEqual(ids(card.lines),selection);
  const auto=atlas.atlasSelection(selection).auto;
  assert.deepEqual(ids(card.automatic),auto);
  const offers=[...selection,...auto].map(offer).filter(Boolean);
  const expected=welcome.welcomeEstimate(offers.filter(row=>row.amount!==null));
  assert.deepEqual(card.totals.map(({currency,cadence,amount})=>({currency,cadence,amount})),expected.map(({currency,cadence,amount})=>({currency,cadence,amount})));
  assert.ok(card.totals.every(total=>total.amount>0));
  assert.deepEqual(card.afterConsultation,offers.filter(row=>row.amount!==null&&row.availability==='consultation').map(row=>row.name));
  assert.ok(card.afterConsultation.length>=1);
  assert.deepEqual(card.personalQuote,offers.filter(row=>row.amount===null).map(row=>row.name));
  const chosen=new Set([...selection,...auto]);
  for(const bundle of card.bundles){
    const row=offer(bundle.key);
    assert.equal(row.bundle,true);
    assert.equal(bundle.price,welcome.welcomePrice(row));
    assert.deepEqual(bundle.covers,welcome.welcomeCoveredSolutions(row).filter(id=>chosen.has(id)));
    assert.ok(bundle.coverCount>=2);
  }
  assert.equal(card.note,'Starting prices are proposals for a professional scope review, not a binding offer. Nothing is charged here.');
  // Something asked about but not chosen is priced next to the selection.
  const asked=plan('What would invoicing cost?',['website']);
  assert.deepEqual(ids(asked.cards[0].lines),['website','invoicing']);
  assert.equal(asked.cards[0].lines[1].reason,'You asked about it');
  // Lithuanian.
  assert.equal(plan('Kiek kainuoja?',['website']).understood.intent,'price');
});

test('adds and removes only on an explicit request, and says what stays because another choice needs it',()=>{
  const add=plan('add web chat',['website']);
  assert.equal(add.understood.intent,'add');
  assert.deepEqual(add.actions,[{type:'select',ids:['web-chat']},{type:'focus',id:'web-chat'},{type:'panel',panel:'solution'}]);
  assert.equal(add.reply,`Added ${title('web-chat')} to your solution. Added automatically because they are needed: ${title('human-handoff')}.`);
  const selection=studio.applyStudioSelection(['website'],add.actions[0]);
  assert.deepEqual(selection,['website','web-chat']);
  assert.equal(add.cards[0].kind,'price');
  assert.deepEqual(ids(add.cards[0].lines),selection);

  const automatic=plan('remove human handoff',selection);
  assert.equal(automatic.understood.intent,'remove');
  assert.ok(!automatic.actions.some(action=>action.type==='deselect'));
  assert.equal(automatic.reply,`${title('human-handoff')} was added automatically and stays because ${title('web-chat')} needs it. Remove that first if you do not want it.`);

  const stays=plan('remove the website',['website','multilingual']);
  assert.deepEqual(stays.actions[0],{type:'deselect',ids:['website']});
  assert.equal(stays.reply,`${title('website')} is no longer chosen on its own, but stays in the solution because ${title('multilingual')} needs it.`);

  const gone=plan('remove web chat',selection);
  assert.deepEqual(gone.actions[0],{type:'deselect',ids:['web-chat']});
  assert.equal(gone.reply,`Removed ${title('web-chat')}.`);
  assert.deepEqual(studio.applyStudioSelection(selection,gone.actions[0]),['website']);
  assert.equal(plan('pašalink svetainę',['website']).understood.intent,'remove');
});

test('uses the AI router only for a request the planner did not understand, and keeps only catalog ids from it',async()=>{
  const calls=[];
  const runner=async(input)=>{calls.push(input);return JSON.stringify({intent:'plan',modules:['crm','made-up','website'],industry:'not-an-industry',leadType:'nope',area:'Kaunas'});};
  const understood=await agent.studioAnswer('Find dentists in Vilnius',{selection:[]},true,runner);
  assert.equal(understood.ai,'not-requested');
  assert.equal(understood.plan.understood.intent,'find-leads');
  assert.equal(calls.length,0);

  const assisted=await agent.studioAnswer('Our customers keep forgetting about us',{selection:[]},true,runner);
  assert.equal(calls.length,1);
  assert.equal(assisted.ai,'used');
  assert.equal(assisted.plan.source,'planner+ai');
  assert.deepEqual(assisted.plan.understood,{intent:'plan',modules:['crm','website'],industry:null,leadType:null,area:'Kaunas',country:null});
  assert.ok(assisted.plan.cards[0].modules.slice(0,2).every(line=>line.reason==='Your connected AI read this from the request'));
  assert.ok(!assisted.plan.actions.some(action=>action.type==='select'));
  // The prompt carries the catalog's ids and the request, nothing from the workspace.
  for(const row of catalog.solutions)assert.ok(calls[0].system.includes(`${row.id} (${row.title})`));
  assert.equal(calls[0].prompt,'Request:\nOur customers keep forgetting about us');

  const off=await agent.studioAnswer('Our customers keep forgetting about us',{selection:[]},false,runner);
  assert.equal(off.ai,'not-requested');
  assert.equal(off.plan.understood.intent,'help');
  assert.equal(calls.length,1);
});

test('the studio endpoint answers a same-origin request with the planner, and stores nothing',async()=>{
  const shim=freshEnv();
  const before=tableCounts(shim);
  const message='We are a dental clinic and miss phone calls';
  const reply=await ask({message,selection:['website','not-a-module',7],industry:null});
  assert.equal(reply.status,200);
  assert.equal(reply.cache,'no-store');
  assert.equal(reply.body.ai,'not-requested');
  assert.equal(reply.body.aiNote,'');
  assert.deepEqual(reply.body.plan,plan(message,['website']));
  assert.deepEqual(reply.body.plan.understood.modules,['voice-receptionist']);
  assert.deepEqual(tableCounts(shim),before);
});
