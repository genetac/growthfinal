import {crc32,deflateRawSync} from 'node:zlib';

export const pageMarkup=`<!doctype html><html><head><title>Sample business</title>
<meta name="generator" content="WordPress 6"><meta name="description" content="Sample">
<link rel="alternate" hreflang="lt" href="/lt/">
<script src="https://www.googletagmanager.com/gtag/js"></script>
<script>const unrelated = '<a href="https://paypal.com/example">Fake</a>';</script>
<!-- <a href="/loyalty">Commented out</a> -->
</head><body>
<a href="/contact/">Contact</a><form action="/enquiries"></form>
<a href="https://calendly.com/example/appointment">Book</a>
<a href="/shop/">Shop</a><script src="https://js.stripe.com/v3/"></script>
<a href="https://wa.me/37000000000">WhatsApp</a>
<a href="https://stripe.com.evil.example/">An unrelated host</a>
</body></html>`;

export function makeZip(entries){
  const files=[],index=[];
  let offset=0;
  for(const {path,content='',method=0,expanded,flags=0,mode=0} of entries){
    const name=Buffer.from(path);
    const raw=Buffer.from(content);
    const data=method===8?deflateRawSync(raw):raw;
    const length=expanded??raw.length;
    const crc=crc32(raw);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(flags,6);
    local.writeUInt16LE(method,8);
    local.writeUInt32LE(crc,14);
    local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(length,22);
    local.writeUInt16LE(name.length,26);
    files.push(local,name,data);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x0314,4);
    central.writeUInt16LE(20,6);
    central.writeUInt16LE(flags,8);
    central.writeUInt16LE(method,10);
    central.writeUInt32LE(crc,16);
    central.writeUInt32LE(data.length,20);
    central.writeUInt32LE(length,24);
    central.writeUInt16LE(name.length,28);
    central.writeUInt32LE((mode<<16)>>>0,38);
    central.writeUInt32LE(offset,42);
    index.push(central,name);
    offset+=local.length+name.length+data.length;
  }
  const eocd=Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50);
  eocd.writeUInt16LE(entries.length,8);
  eocd.writeUInt16LE(entries.length,10);
  eocd.writeUInt32LE(index.reduce((total,part)=>total+part.length,0),12);
  eocd.writeUInt32LE(offset,16);
  return Uint8Array.from(Buffer.concat([...files,...index,eocd])).buffer;
}
