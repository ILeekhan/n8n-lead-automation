export class HttpError extends Error {
  constructor(status, message, code = 'ERROR', extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    Object.assign(this, extra);
  }
}

export function sendJson(res, status, body, headers = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!(key in out)) {
      try { out[key] = decodeURIComponent(val); } catch { /* ignora cookie malformado */ }
    }
  }
  return out;
}

/** Lê e valida um corpo JSON com limite de tamanho. */
export function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const empty = !req.headers['transfer-encoding'] && Number(req.headers['content-length'] ?? 0) === 0;
    if (empty && !type) {
      resolve({});
      return;
    }
    if (type !== 'application/json') {
      req.resume();
      reject(new HttpError(415, 'Envie os dados como application/json.', 'UNSUPPORTED_MEDIA_TYPE'));
      return;
    }
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > limit) {
      req.resume();
      reject(new HttpError(413, 'Requisição muito grande.', 'PAYLOAD_TOO_LARGE'));
      return;
    }
    let size = 0;
    const chunks = [];
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new HttpError(413, 'Requisição muito grande.', 'PAYLOAD_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          return reject(new HttpError(400, 'O corpo deve ser um objeto JSON.', 'BAD_REQUEST'));
        }
        // Proteção contra prototype pollution
        for (const k of ['__proto__', 'constructor', 'prototype']) {
          if (Object.prototype.hasOwnProperty.call(data, k)) {
            return reject(new HttpError(400, 'Campo não permitido.', 'BAD_REQUEST'));
          }
        }
        resolve(data);
      } catch {
        reject(new HttpError(400, 'JSON malformado.', 'BAD_REQUEST'));
      }
    });
    req.on('error', (err) => { if (!done) { done = true; reject(err); } });
  });
}

/** Roteador minimalista com parâmetros nomeados (:id). */
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler, options = {}) {
    const keys = [];
    const pattern = path.replace(/:([a-zA-Z]+)/g, (_, key) => {
      keys.push(key);
      return '([A-Za-z0-9_-]{1,64})';
    });
    this.routes.push({ method, regex: new RegExp(`^${pattern}$`), keys, handler, options });
  }

  get(p, h, o) { this.add('GET', p, h, o); }
  post(p, h, o) { this.add('POST', p, h, o); }
  put(p, h, o) { this.add('PUT', p, h, o); }
  patch(p, h, o) { this.add('PATCH', p, h, o); }
  delete(p, h, o) { this.add('DELETE', p, h, o); }

  match(method, pathname) {
    let pathMatched = false;
    for (const route of this.routes) {
      const m = route.regex.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method && !(method === 'HEAD' && route.method === 'GET')) continue;
      const params = {};
      route.keys.forEach((k, i) => { params[k] = m[i + 1]; });
      return { route, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }
}
