import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP translations refuse bad locales, keys, origins, paths and orders of work as Node does',async()=>{
 const cfg=s=>({as:'owner',body:{action:'configure',settings:{defaultLocale:'lt',locales:['en'],origin:'https://alma.example',...s}}});
 const steps=[
  {as:'staff',body:{action:'set-text',key:'a',locale:'lt',text:'x'}},
  cfg({defaultLocale:'LT'}),cfg({locales:[]}),cfg({locales:['english']}),cfg({origin:'http://alma.example'}),cfg({origin:'https://alma.example/menu'}),cfg({origin:'not a url'}),cfg({extra:1}),
  {as:'staff',body:{action:'configure',settings:{defaultLocale:'lt',locales:['en'],origin:'https://alma.example'}}},
  cfg({}),
  {as:'staff',body:{action:'set-text',key:'a',locale:'en',text:'x'}},
  {as:'staff',body:{action:'set-text',key:'a',locale:'de',text:'x'}},
  {as:'staff',body:{action:'set-text',key:'Bad Key',locale:'lt',text:'x'}},
  {as:'staff',body:{action:'set-text',key:'a',locale:'lt',text:''}},
  {as:'staff',body:{action:'review',key:'a',locale:'lt'}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'/Menu',keys:[]}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'menu',keys:[]}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'/',keys:'a'}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'/',keys:['Bad Key']}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'/',keys:[]}},
  {as:'staff',body:{action:'set-page',page:'about',locale:'lt',path:'/',keys:[]}},
  {as:'owner',body:{action:'remove',key:'a',locale:'lt'}},
  {as:'staff',body:{action:'remove',key:'a',locale:'en'}},
  {public:true,query:{query:'bundle',locale:'de'}},
  {public:true,query:{query:'bundle'}},
  {public:true,query:{query:'alternates',page:'Bad Key'}},
  {public:true,body:{action:'set-text',key:'a',locale:'lt',text:'x'}},
  {as:'staff',query:{query:'texts',locale:'xx-yy'}},
 ];
 const {node,php}=await parity('translations',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[404,400,400,400,400,400,400,400,403,200,409,400,400,400,404,400,400,400,400,200,409,409,403,400,400,400,400,400]);
});
