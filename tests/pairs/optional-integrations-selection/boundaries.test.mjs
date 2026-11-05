// Edges of P1-9: the generated kits wire the check to the real module guard, and without any view nothing is enabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {clientModuleKernelFiles} from '../../../lib/client-module-packs.generated.ts';

test('generated kits register the client module guard; the PHP kernel falls back to the kit manifest',()=>{
 const kernel=clientModuleKernelFiles['src/lib/growth-kernel.ts'];
 assert.match(kernel,/import \{clientModuleEnabled\} from '@\/lib\/growth-modules';\nsetIntegrationCheck\(clientModuleEnabled\);/);
 const php=readFileSync(new URL('../../../client-runtime-adapters/kernel/php/Kernel.php',import.meta.url),'utf8');
 assert.ok(php.includes("class_exists('\\Alma\\GrowthModules')")&&php.includes('GrowthModules::enabled($m)'),'the PHP kernel reads the kit module manifest');
 const guard=readFileSync(new URL('../../../lib/client-engagement-guards.ts',import.meta.url),'utf8');
 assert.match(guard,/export function clientModuleEnabled/,'the Node kit module guard exports the function the kernel registers');
});

// Revision 2026-11-04: an enabled partner without its view now fails safely instead of reading as absent.
test('an enabled module whose view does not exist yet is refused as not set up, never read as absent, in both runtimes',async()=>{
 const c=await parity('check-in',[{as:'staff',body:{action:'check-in',location:'Front desk',email:'ada@example.test',member:true}}],[],{enabled:['check-in','memberships']});
 assert.equal(firstDifference(c.node,c.php),null);assert.equal(c.node[0].body.code,'unavailable');assert.match(c.node[0].body.error,/memberships module is enabled but not set up/);
 const a=await parity('accounting',[{as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}}],[],{enabled:['accounting','invoicing']});
 assert.equal(firstDifference(a.node,a.php),null);assert.equal(a.node[0].body.code,'unavailable');
});
