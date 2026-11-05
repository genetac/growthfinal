import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { AccessError } from './secure-runtime.mjs';
import { whole } from './validation.mjs';
export function createHttpService({ runtime, maxBodyBytes = 50000, maxConcurrent = 32, requestsPerMinute = 120, healthy = ()=>true, log = ()=>{} }) {
    if (!runtime?.w?.codec.encrypted) throw new Error('encrypted authenticated runtime required');
    whole(maxBodyBytes, 'maxBodyBytes', 1024, 100000);
    whole(maxConcurrent, 'maxConcurrent', 1, 128);
    whole(requestsPerMinute, 'requestsPerMinute', 1, 10000);
    let inFlight = 0;
    const peers = new Map();
    const server = createServer({
        maxHeaderSize: 8192,
        requireHostHeader: true
    }, async (req, res)=>{
        const requestId = randomBytes(8).toString('hex');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('X-Request-Id', requestId);
        const respond = (status, body)=>{
            if (!res.writableEnded) {
                res.statusCode = status;
                res.end(JSON.stringify(body));
            }
        };
        if (req.method === 'GET' && req.url === '/health') {
            respond(healthy() ? 200 : 503, {
                status: healthy() ? 'ok' : 'unavailable'
            });
            return;
        }
        if (req.url !== '/v1/command') {
            respond(404, {
                error: 'not_found'
            });
            return;
        }
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            respond(405, {
                error: 'method_not_allowed'
            });
            return;
        }
        if (req.headers.origin !== undefined) {
            respond(403, {
                error: 'browser_origin_not_supported'
            });
            return;
        }
        if (req.headers['content-type'] !== 'application/json' || req.headers['content-encoding'] !== undefined) {
            respond(415, {
                error: 'json_required'
            });
            return;
        }
        const duplicates = [
            'authorization',
            'content-type'
        ].some((h)=>req.rawHeaders.filter((x, i)=>i % 2 === 0 && x.toLowerCase() === h).length !== 1);
        if (duplicates) {
            respond(400, {
                error: 'invalid_headers'
            });
            return;
        }
        const now = Date.now(), peer = req.socket.remoteAddress ?? 'unknown';
        if (peers.size >= 10000) {
            for (const [k, x] of peers)if (now - x.since >= 60000) peers.delete(k);
        }
        let budget = peers.get(peer);
        if (!budget || now - budget.since >= 60000) {
            budget = {
                since: now,
                count: 0
            };
            if (peers.size < 10000) peers.set(peer, budget);
            else {
                respond(429, {
                    error: 'rate_limited'
                });
                return;
            }
        }
        budget.count++;
        if (budget.count > requestsPerMinute) {
            res.setHeader('Retry-After', '60');
            respond(429, {
                error: 'rate_limited'
            });
            return;
        }
        if (inFlight >= maxConcurrent) {
            respond(503, {
                error: 'busy'
            });
            return;
        }
        if (req.headers['content-length'] && Number(req.headers['content-length']) > maxBodyBytes) {
            respond(413, {
                error: 'request_too_large'
            });
            return;
        }
        const match = /^Bearer (gf1\.[a-f0-9]{32}\.[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '');
        if (!match) {
            respond(401, {
                error: 'invalid_credentials'
            });
            return;
        }
        if (!healthy()) {
            respond(503, {
                error: 'unavailable'
            });
            return;
        }
        inFlight++;
        try {
            const chunks = [];
            let length = 0;
            for await (const chunk of req){
                length += chunk.length;
                if (length > maxBodyBytes) {
                    respond(413, {
                        error: 'request_too_large'
                    });
                    return;
                }
                chunks.push(chunk);
            }
            let input;
            try {
                input = JSON.parse(new TextDecoder('utf-8', {
                    fatal: true
                }).decode(Buffer.concat(chunks)));
            } catch  {
                respond(400, {
                    error: 'invalid_json'
                });
                return;
            }
            const result = runtime.handle(match[1], input);
            respond(200, {
                result
            });
        } catch (e) {
            const status = e instanceof AccessError ? e.status : e.code === 'ERR_SQLITE_ERROR' ? 500 : 400, code = e instanceof AccessError ? e.code : status === 500 ? 'internal_error' : 'request_rejected';
            log({
                event: 'request.rejected',
                code,
                requestId
            });
            respond(status, {
                error: code,
                requestId
            });
        } finally{
            inFlight--;
        }
    });
    server.headersTimeout = 5000;
    server.requestTimeout = 10000;
    server.timeout = 15000;
    server.keepAliveTimeout = 2000;
    server.maxRequestsPerSocket = 100;
    server.maxConnections = 128;
    return server;
}
