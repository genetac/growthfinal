// Shared admin entry points for pre-rendered PHP admin pages. No private data is
// rendered unless the existing same-origin permission endpoints accept.
(()=>{'use strict';if(document.getElementById('growth-delivery-link'))return;
let token='';try{token=localStorage.getItem('alma_admin_token')||'';}catch{}
function add(id,probe,href,text,bottom){let tries=0;function check(){tries++;fetch(probe,{credentials:'same-origin',cache:'no-store',headers:token?{'x-admin-token':token}:{}}).then(response=>{if(!response.ok){if([401,403].includes(response.status)&&tries<12)setTimeout(check,5000);return;}if(document.getElementById(id))return;const link=document.createElement('a');link.id=id;link.href=href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=text;link.style.cssText='position:fixed;right:18px;bottom:'+bottom+'px;z-index:9999;padding:11px 16px;border-radius:10px;background:#125946;color:white;font:600 14px system-ui;text-decoration:none;box-shadow:0 3px 16px #0002';document.body.append(link);}).catch(()=>{});}check();}
add('growth-delivery-link','/api/admin/outbox','/delivery-review.html','Delivery review ↗',18);
add('growth-engagement-link','/api/admin/engagement','/engagement-review.html','Customer value review ↗',72);
})();
