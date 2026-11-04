import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const ev=(event,id,extra={})=>({public:true,body:{action:'track',event,path:'/menu?utm=x#top',consent:true,eventId:'evt-'+id,...extra}});
test('PHP analytics counts only consented, allow-listed events once each, and reports days without collection as unknown',async()=>{
 const steps=[
  {public:true,now:'2026-11-01T09:00:00.000Z',body:{action:'track',event:'pageview',path:'/',consent:true,eventId:'early'}},
  {as:'owner',now:'2026-11-02T08:00:00.000Z',body:{action:'configure',settings:{events:['PageView','booking.start','booking.done','pageview'],goals:{Bookings:'booking.done'},collecting:true}}},
  {...ev('pageview',1),now:'2026-11-02T09:00:00.000Z'},
  {...ev('pageview',1),now:'2026-11-02T09:01:00.000Z'},
  {...ev('pageview',2,{source:'Google',medium:'CPC',campaign:'Autumn Brunch!'}),now:'2026-11-02T09:02:00.000Z'},
  {...ev('booking.done',3),now:'2026-11-02T09:03:00.000Z'},
  {...ev('booking.done',4,{consent:false}),now:'2026-11-02T09:04:00.000Z'},
  {...ev('scroll',5),now:'2026-11-02T09:05:00.000Z'},
  {as:'owner',now:'2026-11-03T08:00:00.000Z',body:{action:'configure',settings:{events:['pageview','booking.done'],goals:{Bookings:'booking.done'},collecting:false}}},
  {...ev('pageview',6),now:'2026-11-03T09:00:00.000Z'},
  {as:'owner',now:'2026-11-04T08:00:00.000Z',body:{action:'configure',settings:{events:['pageview','booking.done'],goals:{},collecting:true}}},
  {...ev('pageview',7),now:'2026-11-04T09:00:00.000Z'},
  {as:'staff',now:'2026-11-04T10:00:00.000Z',query:{query:'report',from:'2026-11-01',to:'2026-11-04'}},
  {as:'staff',now:'2026-11-04T10:00:00.000Z',query:{query:'report'}},
  {as:'staff',now:'2026-11-04T10:00:00.000Z',query:{query:'pages',from:'2026-11-01',to:'2026-11-04'}},
  {as:'owner',query:{query:'snippet',origin:'https://alma.example'}},
 ];
 const {node,php}=await parity('site-analytics',steps,['SELECT day,event,path,source,medium,campaign,count FROM analytics_daily ORDER BY day,event,source','SELECT started_on,stopped_on FROM analytics_periods ORDER BY started_on','SELECT count(*) n FROM analytics_seen']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual([2,3,4,5,6,7,9,11].map(i=>node[i].body.reason??'recorded'),['recorded','duplicate','recorded','recorded','no-consent','not-allowed','not-collecting','recorded']);
 assert.equal(node[0].body.reason,'not-collecting');
 const report=node[12].body;assert.deepEqual(report.days.map(d=>d.covered),[false,true,false,true]);assert.equal(report.days[0].events.pageview,null,'no collection: unknown');assert.equal(report.unknownDays,2);
 assert.equal(report.days[1].events.pageview,2);assert.equal(report.days[1].events['booking.done'],1);
 assert.ok(report.sources.some(s=>s.source==='google'&&s.medium==='cpc'&&s.campaign==='autumnbrunch'));
 assert.deepEqual(node[14].body.pages,[{path:'/menu',events:4}],'query strings and fragments are dropped');
 assert.match(node[15].body.snippet,/growthAnalyticsConsent/);
});
