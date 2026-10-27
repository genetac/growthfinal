/** Generate a reviewable draft from entered facts; never fetch or publish it. */
export type BusinessSchemaInput={kind:'restaurant'|'construction'|'carpentry'|'logistics'|'general';name:string;url:string;phone:string;street:string;city:string;postal:string;country:string;publicAddress:boolean;factsConfirmed:boolean};
export type BusinessSchemaResult={ok:false;errors:string[]}|{ok:true;json:string;script:string};
const schemaTypes:Record<BusinessSchemaInput['kind'],string>={restaurant:'Restaurant',construction:'GeneralContractor',carpentry:'HomeAndConstructionBusiness',logistics:'LocalBusiness',general:'LocalBusiness'};
function clean(value:unknown,max:number){return typeof value==='string'&&value.trim().length<=max?value.trim():'';}
export function buildBusinessSchema(input:BusinessSchemaInput):BusinessSchemaResult {
 const errors:string[]=[];const name=clean(input.name,200),url=clean(input.url,2048),phone=clean(input.phone,35),street=clean(input.street,200),city=clean(input.city,120),postal=clean(input.postal,30),country=clean(input.country,2).toUpperCase();
 if(!name)errors.push('name');
 try{const parsed=new URL(url);if(parsed.protocol!=='https:'||!parsed.hostname||parsed.username||parsed.password||/[\u0000-\u0020\u007f]/.test(url))throw Error();}catch{errors.push('url');}
 if(input.phone&&(/[\r\n]/.test(phone)||!/^\+[1-9]\d{7,14}$/.test(phone.replace(/[\s()-]/g,''))))errors.push('phone');
 if(input.publicAddress&&(!street||!city||!/^[A-Z]{2}$/.test(country)))errors.push('address');
 if(!Object.hasOwn(schemaTypes,input.kind))errors.push('kind');
 if(input.factsConfirmed!==true)errors.push('confirmation');
 if(errors.length)return {ok:false,errors};
 const type=input.publicAddress?schemaTypes[input.kind]:'Organization';
 const data:Record<string,unknown>={'@context':'https://schema.org','@type':type,name,url};
 if(phone)data.telephone=phone;
 if(input.publicAddress)data.address={'@type':'PostalAddress',streetAddress:street,addressLocality:city,...(postal?{postalCode:postal}:{}),addressCountry:country};
 // A script element must not be terminable by business-provided text.
 const json=JSON.stringify(data,null,2).replace(/[<>&\u2028\u2029]/g,char=>({ '<':'\\u003c','>':'\\u003e','&':'\\u0026','\u2028':'\\u2028','\u2029':'\\u2029' }[char]!));
 return {ok:true,json,script:`<script type="application/ld+json">\n${json}\n</script>`};
}
