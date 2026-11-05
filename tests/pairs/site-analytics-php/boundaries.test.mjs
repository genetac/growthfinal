import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP analytics refuses bad settings, full URLs, missing event IDs, long ranges and staff configuration as Node does',async()=>{
 const on={action:'configure',settings:{events:['pageview'],goals:{},collecting:true}};
 const t=(extra)=>({public:true,body:{action:'track',event:'pageview',path:'/',consent:true,eventId:'e1',...extra}});
 const steps=[
  {as:'staff',body:on},
  {as:'owner',body:{action:'configure',settings:{events:[],collecting:true}}},
  {as:'owner',body:{action:'configure',settings:{events:Array.from({length:51},(_,i)=>'e'+i),collecting:true}}},
  {as:'owner',body:{action:'configure',settings:{events:['!!!'],collecting:true}}},
  {as:'owner',body:{action:'configure',settings:{events:['pageview'],collecting:'yes'}}},
  {as:'owner',body:{action:'configure',settings:{events:['pageview'],goals:{Sales:'purchase'},collecting:true}}},
  {as:'owner',body:{action:'configure',settings:{events:['pageview'],collecting:true,ip:true}}},
  {as:'owner',body:{action:'configure',settings:'on'}},
  {as:'owner',body:on},
  t({path:'https://alma.example/menu'}),
  t({path:'/'+'x'.repeat(300)}),
  t({eventId:''}),
  t({eventId:'x'.repeat(65)}),
  t({userAgent:'Mozilla'}),
  t({event:42}),
  {public:true,body:{action:'track',event:'pageview',consent:true,eventId:'e9'}},
  {public:true,body:{action:'report'}},
  {public:true,query:{query:'report'}},
  {as:'staff',query:{query:'report',from:'2026-11-05',to:'2026-11-01'}},
  {as:'staff',query:{query:'report',from:'2025-01-01',to:'2026-11-01'}},
  {as:'staff',query:{query:'report',from:'2026-11-01',to:'soon'}},
  {as:'staff',query:{query:'pages',from:'x',to:'y'}},
  {as:'staff',query:{query:'snippet',origin:'https://alma.example'}},
  {as:'owner',query:{query:'snippet'}},
  {public:true,as:'disabled',body:{action:'track',event:'pageview',consent:true,eventId:'e2'}},
 ];
 const {node,php}=await parity('site-analytics',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,400,400,400,400,200,400,400,400,400,400,400,200,400,400,400,400,400,400,403,400,404]);
});
