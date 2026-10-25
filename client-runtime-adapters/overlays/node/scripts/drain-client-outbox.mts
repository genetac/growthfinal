#!/usr/bin/env node
// Run from the full installed client kit on a single-client host. This drains
// only saved jobs; it does not synthesize orders or replay unknown sends.
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
if(existsSync(resolve(root,'.env.local')))process.loadEnvFile(resolve(root,'.env.local'));
if(!process.env.DATABASE_URL)throw Error('Restore this client installation\'s DATABASE_URL and original application key before draining.');
const {db}=await import('../src/lib/db');
try{
 const {drainClientOutbox}=await import('../src/lib/client-outbox');
 const {expireUnpaidInventory}=await import('../src/lib/order-transaction');
 const expired=await expireUnpaidInventory();
 console.log(JSON.stringify({effects:await drainClientOutbox(25),expired}));
}catch{console.error('Client outbox processing failed. Inspect saved delivery states before retrying.');process.exitCode=1;}
finally{await db.$disconnect();}
