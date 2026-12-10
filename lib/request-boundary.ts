/** Shared, dependency-free admission rules. Signed/capability endpoints retain
 * their own protocol; this boundary protects interactive workspace requests. */
export class RequestBoundaryError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RequestBoundaryError';
    this.status = status;
    this.code = code;
  }
}

export function isLoopbackHost(host: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host.toLowerCase());
}

export function localRequestAllowed(request: Request, read: (key: string) => string): boolean {
  if (read('GROWTH_OS_LOCAL') !== 'true') return false;
  const url = new URL(request.url);
  return isLoopbackHost(url.hostname) || (
    read('GROWTH_OS_PREVIEW_PROXY') === '1' && url.hostname === 'terminal.local'
  );
}

export function assertWorkspaceMutation(request: Request): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return;
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  // Server-to-server workspace operations must use a signed API credential.
  // An absent Origin is allowed here only for same-origin fetch metadata or
  // non-browser clients; the local worker also requires its HttpOnly capability.
  if (origin === 'null' || (origin && origin !== url.origin) || (site && !['same-origin', 'none'].includes(site))) {
    throw new RequestBoundaryError(403, 'origin_denied', 'Open Growth OS and retry this action from its own window.');
  }
  const host = request.headers.get('host');
  if (host && host.toLowerCase() !== url.host.toLowerCase()) {
    throw new RequestBoundaryError(403, 'host_denied', 'The request host does not match this Growth OS window.');
  }
  const multipart = ['/api/site-studio/assets', '/api/mobile-operator/research-evidence', '/api/voice-desk/audio'].includes(url.pathname);
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (request.method === 'DELETE' && !request.body) return;
  const archive = request.method === 'POST' && ['/api/welcome-upload','/api/project-archive'].includes(url.pathname) && type === 'application/octet-stream';
  if (type !== 'application/json' && !(multipart && type === 'multipart/form-data') && !archive) {
    throw new RequestBoundaryError(415, 'unsupported_media_type', 'Send this action as application/json.');
  }
}

/** Count bytes while reading, not after buffering. One deadline spans the whole
 * stream; cancel is deliberately not awaited because a broken sender may stall. */
export async function readBoundedBytes(request: Request | Response, maxBytes = 262_144, deadlineMs = 10_000): Promise<Uint8Array> {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    throw new RequestBoundaryError(413, 'body_too_large', 'The request body exceeds the allowed size.');
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RequestBoundaryError(408, 'body_timeout', 'The request body took too long to arrive.')), deadlineMs);
  });
  try {
    while (true) {
      const {value, done} = await Promise.race([reader.read(), timeout]);
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new RequestBoundaryError(413, 'body_too_large', 'The request body exceeds the allowed size.');
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return bytes;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    if (error instanceof RequestBoundaryError) throw error;
    throw new RequestBoundaryError(400, 'body_unreadable', 'The request body was interrupted. Retry with the same operation key.');
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function readBoundedText(request: Request | Response, maxBytes = 262_144, deadlineMs = 10_000): Promise<string> {
  const bytes = await readBoundedBytes(request, maxBytes, deadlineMs);
  try { return new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
  catch { throw new RequestBoundaryError(400, 'invalid_encoding', 'The request body must use valid UTF-8.'); }
}
