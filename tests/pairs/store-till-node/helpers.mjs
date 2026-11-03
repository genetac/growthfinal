export const settings={currency:'EUR',prefix:'WEB',open:true,pickup:true,delivery:true,deliveryFeeMinor:300,paymentModes:['pay-on-pickup','bank-transfer'],notice:'Used to fulfil your order.'};
export const bread={sku:'B-1',name:'Sourdough',priceMinor:450,taxBasisPoints:900,active:true,trackStock:true};
export const customer={name:'Ada',email:'Ada@Example.test',phone:'+37060000000'};
export async function setupStore(f){const owner=f.admin();await f.ok(owner,{action:'save-settings',settings,revision:0});await f.ok(owner,{action:'save-product',id:'bread',product:bread,revision:0});await f.ok(owner,{action:'set-stock',id:'bread',stock:3});return owner;}
