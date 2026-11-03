import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
import {blueprintFor,checkAccount} from '../../../engagement/packages/engagement-core/src/index.ts';
import {fixture,now} from '../crm-pipeline/helpers.mjs';

test('access export and erasure follow every merged alias and preserve the ledger',async()=>{
 const {engine,contacts,pipeline,add,db}=await fixture();
 engine.addProgram('points',blueprintFor('restaurant',{mode:'team'}).programs[0],now);
 const first=add('First name','first@example.test'),middle=add('Second name','second@example.test'),root=add('Final name','final@example.test'),other=add('Unrelated','other@example.test');
 contacts.recordConsent(first,'marketing_email','granted',{version:'original-grant',source:'fixture',at:'2026-11-01T00:00:00.000Z'});
 contacts.recordConsent(first,'marketing_email','withdrawn',{version:'original-withdrawal',source:'fixture',at:now});
 const enrol=id=>contacts.enrol('points',id,{consentVersion:'terms',adultConfirmedAt:now,now});
 const a=enrol(first),b=enrol(middle);
 for(const [account,amount] of [[a,30],[b,50]])engine.run(account.id,{type:'earn',key:'earn-'+account.id,amount,sourceType:'test',sourceId:account.id},now);
 const opportunity=pipeline.create({contactId:first,title:'Private opportunity',valueMinor:100,currency:'EUR',requestKey:'privacy-key-1'},'staff',now);
 const approval=contacts.requestMergeApproval(middle,first,{by:'staff',now,reason:'same person'});
 assert.equal(engine.decideRequest(approval.id,{by:'manager',approve:true,now,role:'staff'}).ok,true);
 assert.equal(contacts.merge(middle,first,{by:'staff',now,approvalId:approval.id}).ok,true);
 assert.equal(contacts.merge(root,middle,{by:'staff',now}).ok,true);
 const out=new PrivacyStore(engine).exportContact(first,false);
 assert.equal(out.contact.id,root);assert.deepEqual(new Set(out.contact.mergedFrom),new Set([first,middle]));
 assert.ok(out.consents.some(row=>row.version==='original-grant'));assert.ok(out.consents.some(row=>row.version==='original-withdrawal'));
 assert.deepEqual(new Set(out.accounts.map(row=>row.id)),new Set([a.id,b.id]));
 assert.equal(pipeline.exportContact(root).opportunities[0].id,opportunity.id);
 const result=contacts.erase(first,{actor:'owner',now:'2026-11-03T00:00:00.000Z'});
 assert.deepEqual(result,{forfeited:80,accounts:2});
 for(const id of [first,middle,root]){const c=contacts.get(id);assert.deepEqual([c.name,c.emailNorm,c.phoneNorm,c.userId,c.pseudonymized],['',null,null,null,true]);assert.equal(contacts.canContact(id,'loyalty'),false);}
 assert.equal(contacts.get(other).name,'Unrelated');
 assert.equal(db.prepare('SELECT title FROM crm_opportunities WHERE id=?').get(opportunity.id).title,'[erased]');
 for(const account of [a,b]){const history=engine.history(account.id);assert.match(db.prepare('SELECT subject_id FROM eng_accounts WHERE id=?').get(account.id).subject_id,/^erased:/);assert.deepEqual(checkAccount({...history,shortfall:'block'}),[]);}
 assert.deepEqual(contacts.erase(root,{actor:'owner',now:'2026-11-04T00:00:00.000Z'}),{forfeited:0,accounts:0});
});
