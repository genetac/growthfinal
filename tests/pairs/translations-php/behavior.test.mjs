import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP translations publish only reviewed texts, fall back visibly, mark stale translations and list hreflang only for ready pages',async()=>{
 const t=(key,locale,text)=>({as:'staff',body:{action:'set-text',key,locale,text}});
 const r=(key,locale)=>({as:'staff',actor:'reviewer-1',body:{action:'review',key,locale}});
 const steps=[
  {as:'owner',body:{action:'configure',settings:{defaultLocale:'lt',locales:['en','lt','en'],origin:'https://Alma.Example/'}}},
  t('home.title','lt','Sveiki atvykę'),t('home.cta','lt','Rezervuoti staliuką'),r('home.title','lt'),r('home.cta','lt'),
  t('home.title','en','Welcome'),r('home.title','en'),
  {public:true,query:{query:'bundle',locale:'en'}},
  t('home.cta','en','Book a table'),{public:true,query:{query:'bundle',locale:'en'}},r('home.cta','en'),
  {as:'staff',body:{action:'set-page',page:'home',locale:'lt',path:'/',keys:['home.title','home.cta']}},
  {as:'staff',body:{action:'set-page',page:'home',locale:'en',path:'/en/',keys:['home.title','home.cta']}},
  {public:true,query:{query:'alternates',page:'home'}},
  t('home.title','lt','Sveiki atvykę į Almą'),r('home.title','lt'),
  {public:true,query:{query:'bundle',locale:'en'}},{public:true,query:{query:'alternates',page:'home'}},{as:'staff',query:{query:'status'}},
  t('home.title','en','Welcome to Alma'),r('home.title','en'),
  {public:true,query:{query:'sitemap'}},{as:'staff',query:{query:'texts',locale:'en'}},{as:'staff',query:{query:'texts'}},
  {as:'owner',body:{action:'remove',key:'home.cta',locale:'en'}},{public:true,query:{query:'bundle',locale:'en'}},
 ];
 const {node,php}=await parity('translations',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node[0].body,{defaultLocale:'lt',locales:['lt','en'],origin:'https://alma.example'});
 assert.deepEqual(node[7].body.fallbackKeys,['home.cta'],'a missing translation falls back and is flagged');assert.deepEqual(node[9].body.fallbackKeys,['home.cta'],'a draft is not published');
 assert.deepEqual(node[13].body.links.map(l=>l.hreflang),['en','lt','x-default']);assert.match(node[13].body.html,/hreflang="en" href="https:\/\/alma.example\/en\/"/);
 assert.deepEqual(node[16].body.fallbackKeys,['home.title'],'a changed source makes the translation stale');assert.deepEqual(node[17].body.links.map(l=>l.hreflang),['lt','x-default']);
 assert.deepEqual(node[18].body.locales.find(l=>l.locale==='en').stale,['home.title']);
 assert.match(node[21].body.xml,/<loc>https:\/\/alma.example\/en\/<\/loc>/);assert.deepEqual(node[25].body.fallbackKeys,['home.cta']);
});
