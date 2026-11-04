// Shared fixtures of the appointments-php pair.
const all=['mon','tue','wed','thu','fri','sat','sun'];
export const settings={timeZone:'Europe/Vilnius',slotStepMin:30,minNoticeMin:0,horizonDays:200,notice:'We use your details for this booking.',published:true};
export const resource={name:'Room A',active:true,weekly:Object.fromEntries(all.map(d=>[d,[['09:00','12:00'],['13:00','15:00']]])),closedDates:[]};
export const service={title:'Consultation',durationMin:60,bufferBeforeMin:0,bufferAfterMin:30,resourceIds:['room-a'],published:true};
export const setup=[
 {route:'adminPost',as:'owner',body:{action:'save-settings',settings,revision:0}},
 {route:'adminPost',as:'owner',body:{action:'save-resource',id:'room-a',resource,revision:0}},
 {route:'adminPost',as:'owner',body:{action:'save-service',id:'consult',service,revision:0}},
];
