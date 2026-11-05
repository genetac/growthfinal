/** Expenses: claims with amount, vendor and receipt reference; owner approval; possible duplicates must be confirmed. No accounting provider is required. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig,type QueueItemInput} from '../../kernel/node/queue.ts';
import {bad,currency,type Row} from '../../kernel/node/kernel.ts';

export const expensesConfig:QueueConfig={kind:'expense',initial:'submitted',states:['submitted','approved','rejected','reimbursed'],
 transitions:{submitted:['approved','rejected'],rejected:['submitted'],approved:['reimbursed'],reimbursed:[]},closed:['reimbursed'],approvalRoles:{approved:'owner',rejected:'owner',reimbursed:'owner'},
 fields:[
  {key:'amountMinor',label:'Amount',kind:'money',required:true,column:true},
  {key:'currency',label:'Currency',kind:'text',required:true,max:3,hint:'EUR',column:true},
  {key:'vendor',label:'Vendor',kind:'text',required:true,max:200,column:true},
  {key:'spentOn',label:'Date spent',kind:'date',required:true,column:true},
  {key:'category',label:'Category',kind:'select',options:['supplies','travel','meals','software','equipment','marketing','services','other'],required:true,column:true},
  {key:'receiptRef',label:'Receipt number or file reference',kind:'text',max:200},
  {key:'note',label:'Purpose',kind:'textarea',max:2000},
  {key:'confirmDuplicate',label:'I confirm this is not a duplicate',kind:'checkbox'},
 ]};
export class ExpensesStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,expensesConfig);}
 /** Versioned read view for budgets (spend-control): claims with state, amount and currency. Expenses stay the authority. */
 migrate(){super.migrate();this.db.exec(`DROP VIEW IF EXISTS growth_expense_claims_v1; CREATE VIEW growth_expense_claims_v1 AS SELECT tenant_id, id claim_id, state, json_extract(data_json,'$.amountMinor') amount_minor, json_extract(data_json,'$.currency') currency, json_extract(data_json,'$.spentOn') spent_on FROM work_items WHERE kind='expense' AND erased=0;`);}
 protected beforeSave(data:Record<string,unknown>,existing:Row|null,_input:QueueItemInput){
  data.currency=currency(data.currency);
  const same=this.list({limit:500}).filter(i=>i.id!==existing?.id&&i.state!=='rejected'&&i.data.vendor===data.vendor&&i.data.amountMinor===data.amountMinor&&i.data.spentOn===data.spentOn&&i.data.currency===data.currency);
  const receipt=data.receiptRef?this.list({limit:500}).filter(i=>i.id!==existing?.id&&i.data.receiptRef===data.receiptRef):[];
  if((same.length||receipt.length)&&data.confirmDuplicate!==true)bad('conflict','A claim with the same vendor, amount and date or receipt already exists. Confirm it is not a duplicate to continue.');
 }
 /** Approval totals by state and currency, for the owner's review. */
 summary(){
  const out:Record<string,Record<string,number>>={};
  for(const i of this.list({limit:500})){const c=String(i.data.currency);(out[i.state]??={})[c]=(out[i.state][c]??0)+Number(i.data.amountMinor);}
  return out;
 }
}
