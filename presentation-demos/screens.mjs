/** A preview chooses one module at mount. It exposes no suite navigation. */
export const demoScreens={site:'Svetainės pavyzdys',booking:'Rezervacija ir pasirinkti patiekalai',menu:'Meniu telefone',pickup:'Maisto užsakymas atsiėmimui',editor:'Vaizdinis redaktorius',loyalty:'Lojalumas',customers:'Klientų profiliai',crm:'Klientų sugrįžimo planas',orders:'Užsakymai',kitchen:'Užsakymų skydelis',account:'Kliento paskyra'};
export function selectedDemoScreen(hash){const screen=new URLSearchParams(String(hash).replace(/^#/, '')).get('screen');return Object.hasOwn(demoScreens,screen)?screen:'menu';}
export function demoMode(screen,requested){return screen==='pickup'?'menu-pickup':screen==='menu'?'menu-reserve':requested==='menu-reserve'?'menu-reserve':'reserve-form';}
