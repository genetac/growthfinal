const illustration=(label,color)=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><rect width="600" height="400" fill="${color}"/><circle cx="300" cy="175" r="102" fill="#fff7e5"/><circle cx="300" cy="175" r="72" fill="#c0a36c"/><text x="300" y="330" text-anchor="middle" font-size="25" fill="#392b21" font-family="Georgia">${label}</text></svg>`);
export const sampleSiteData={
 settings:{
  site:{name:'Broader kit · demonstracija',tagline:'Pavyzdinis restoranas',phone:'',phoneDisplay:'Demonstracija',email:'demo@example.invalid',address:'Pavyzdinė vieta',woltUrl:'',mapsUrl:'',facebookUrl:'',legalName:'Demonstracija',companyCode:''},
  hours:Object.fromEntries(['mon','tue','wed','thu','fri','sat','sun'].map(d=>[d,[10,23]])),
  theme:{gold:'#b47b2d',gold2:'#d0a15f',cream:'#f8f2e9',cream2:'#fffaf2',paper:'#fffdf8',ink:'#241a13',muted:'#74665b',line:'#ded0bd',dark:'#35241a',radius:24,fontHead:'Georgia,serif',fontBody:'Arial,sans-serif'},
  rating:{mode:'hidden',score:0,count:0,note:''},pickup:{enabled:true,leadMinutes:30,slotMinutes:30,maxDaysAhead:7},
  store:{isOpen:true,taxRate:0,deliveryFee:0,currency:'EUR',stripeEnabled:false,paypalEnabled:false},
  dietaryDisplay:{labels:true,notes:true,filters:true},analytics:{enabled:false},
  content:{people:[{id:'demo-team',name:'Pavyzdinė komanda',role:'Jūsų verslo komanda',bio:'Pavyzdinis pristatymas.',image:''}],hero:{title:'Atraskite Libano skonius',sub:'Pavyzdinis turinys redaktoriui. Visi pakeitimai lieka demonstracijoje.',image:illustration('BROADER KIT','#e4d0aa')},about:{title:'Skonis, kuriuo dalijamės',text:'Pavyzdinis aprašymas.'},menuIntro:{title:'Staliukas ir patiekalai vienoje vietoje'},gallery:[],liveEvents:[],customPages:[],navigation:[{id:'menu',label:'Meniu ir rezervacija',href:'#meniu',parentId:'',visible:true}],builder:{content:[],root:{props:{}}}},
 },
 categories:[['uzkandziai','Užkandžiai',['Humusas','Falafeliai']],['karstieji','Karštieji',['Vištienos lėkštė','Daržovių troškinys']],['salotos','Salotos',['Tabulė','Fatūš']],['desertai','Desertai',['Baklava','Datulių desertas']],['gerimai','Gėrimai',['Mėtų arbata','Limonadas']]].map(([id,name,items],i)=>({id,name,items:items.map((name,j)=>({id:`demo-dish-${i}-${j}`,name,price:Math.round((4+i*1.5+j)*100)/100,image:illustration(name,['#d9c49c','#dbc1a2','#c6d0a6','#e4cba9','#c8d8cd'][i]),description:'Demonstracinis patiekalas. Tikros kainos ir sudėtis tvirtinamos atskirai.',inStock:true,vegetarian:i!==1||j===1,vegan:i===2,halal:false}))})),
};
