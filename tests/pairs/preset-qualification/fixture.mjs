import '../../helpers/alias-loader.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from '../../helpers/d1-shim.mjs';
import {configureTestDb} from '../../helpers/stub-db.mjs';
import {welcomeProposalOffers} from '../../../lib/welcome-catalog.ts';
const shim=createD1Shim({enforceD1Limits:true});for(const f of readdirSync(new URL('../../../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../../../drizzle/'+f,import.meta.url),'utf8'));configureTestDb(shim);
process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_REQUIRE_AUTH='false';process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='preset-fixture@growth-os.local';process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,19).toString('base64url');
const api=await import('../../../lib/welcome-intake.ts');
const request=()=>new Request('http://localhost/api/welcome-admin');
async function publish(offers=welcomeProposalOffers){const state=await api.welcomeAdminState(request());const result=await api.publishWelcomeOffers(request(),{offers,catalogHash:state.catalogHash,confirmPricing:true});const token=new URL(result.url).searchParams.get('offer');return {state:result.state,token,catalog:await api.publicWelcomeCatalog(token)};}
const intake=(catalog,token,id)=>({token,catalogHash:catalog.catalogHash,cart:['field-service'],idempotencyKey:id,businessName:'Controlled service team',category:'service business',city:'Kaunas',country:'Lithuania',website:'https://controlled.example',contactName:'Controlled owner',contactEmail:'owner@example.test',consent:true,company:''});
export {shim,api,request,publish,intake,welcomeProposalOffers};
