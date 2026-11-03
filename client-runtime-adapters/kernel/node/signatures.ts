/** Provider callback signatures, compared in constant time. */
import {createHmac,timingSafeEqual} from 'node:crypto';

const same=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
/** Twilio: base64 HMAC-SHA1 of the exact public URL followed by POST params sorted by name (name+value). */
export function verifyTwilioSignature(url:string,params:Record<string,string>,signature:string|null,authToken:string):boolean{
 if(!signature||!authToken)return false;return same(signature,createHmac('sha1',authToken).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64'));
}
/** Generic "sha256=<hex>" HMAC of a raw body, as used for signed inbound webhooks. */
export function verifyHmacSha256(raw:string,header:string|null,secret:string):boolean{
 if(!header||!secret||!header.startsWith('sha256='))return false;return same(header,'sha256='+createHmac('sha256',secret).update(raw).digest('hex'));
}
export const signHmacSha256=(raw:string,secret:string)=>'sha256='+createHmac('sha256',secret).update(raw).digest('hex');
