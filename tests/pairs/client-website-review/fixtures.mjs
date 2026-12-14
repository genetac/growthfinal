import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {publicReviewRateSql,publicReviewRateBindings} from '../../../lib/public-website-review.ts';
export const token='c'.repeat(48);
export const html='<html lang="en"><title>Example business</title><h1>Example</h1><a href="/contact">Contact</a></html>';
export function request(body={token,url:'site.example'},headers={},method='POST'){
 return new Request('https://growth.example/api/website-assessment/public',{method,headers:{'content-type':'application/json',origin:'https://growth.example',...headers},body:JSON.stringify(body)});
}
export function budget(path=':memory:'){
 const db=new DatabaseSync(path);db.exec('CREATE TABLE IF NOT EXISTS activity_events (id TEXT PRIMARY KEY, workspace_id TEXT, business_id TEXT, actor TEXT, action TEXT, detail TEXT, created_at TEXT)');
 db.exec(readFileSync(new URL('../../../drizzle/0079_public_website_review_budget.sql',import.meta.url),'utf8'));
 return {db,reserve:(workspace,portal,now)=>Number(db.prepare(publicReviewRateSql).run(...publicReviewRateBindings(workspace,portal,now)).changes)===1};
}
