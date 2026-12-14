export const moduleBuildWaves=[
 {id:'W1',title:'First reusable client journey and foundations',ids:['public-research','keyword-research','local-seo','content-program','website','visual-editor','online-intake','restaurant-menu','table-reservations','pickup-delivery','transactional-email','customer-portal','crm','quotes','human-handoff','analytics','hosting','backups','access-security','consent','monitoring','training','migration']},
 {id:'W2',title:'Customer, commerce and measurement extensions',ids:['reputation','citations','advertising','multilingual','accessibility','payments','invoicing','esign','email-marketing','sms-marketing','whatsapp','web-chat','product-catalog','ecommerce','inventory','appointments','classes','customer-retention','payment-security','engineering-support']},
 {id:'W3',title:'Staff, membership and specialist integrations',ids:['point-of-sale','field-service','furniture-workshop','memberships','check-in','door-access','member-mobile','loyalty','staff-planning','staff-onboarding','accounting','payroll','expenses']},
];
export function moduleBuildWave(id:string){return moduleBuildWaves.find(w=>w.ids.includes(id))||null;}
