const cookieName = 'growth_os_local_session';
// Workers forbid randomness during module initialization, even if this local
// fallback is never used by a hosted request. Initialize it inside a handler.
let ephemeralSecret = '';
const bytes = (value: string) => new TextEncoder().encode(value);
const hex = (value: ArrayBuffer) => Array.from(new Uint8Array(value), x => x.toString(16).padStart(2, '0')).join('');

async function signature(value: string, secret: string) {
  if (!secret && !ephemeralSecret) ephemeralSecret = crypto.randomUUID() + crypto.randomUUID();
  const key = await crypto.subtle.importKey('raw', bytes(secret || ephemeralSecret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, bytes(value)));
}

export async function localSessionCookie(request: Request, secret: string): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + 43_200;
  const payload = `${expires}.${new URL(request.url).origin}`;
  const token = `${expires}.${await signature(payload, secret)}`;
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}

export async function hasLocalSession(request: Request, secret: string): Promise<boolean> {
  const token = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
  const match = /^(\d+)\.([a-f0-9]{64})$/.exec(token);
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000) || Number(match[1]) > Math.floor(Date.now() / 1000) + 43_200) return false;
  const expected = await signature(`${match[1]}.${new URL(request.url).origin}`, secret);
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected.charCodeAt(index) ^ match[2].charCodeAt(index);
  return difference === 0;
}
