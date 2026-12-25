// Medication Guide — 加密存档后端（Cloudflare Worker + KV）
// Worker 只负责按 X-Access 存取密文，永远不接触口令或明文数据。

const ALLOWED_ORIGINS = [
  'https://mandyx17.github.io',
  'https://mandyx17.github.com',
  'http://127.0.0.1:8765',
  'http://localhost:8765'
];

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.indexOf(origin) >= 0 ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function validAccess(v) {
  return typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const access = request.headers.get('X-Access') || '';
    if (!validAccess(access)) {
      return new Response(JSON.stringify({ error: 'invalid access token' }), {
        status: 401, headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
      });
    }

    const kvKey = 'archive:' + access;

    if (request.method === 'GET') {
      const value = await env.MEDTRACK_KV.get(kvKey);
      return new Response(JSON.stringify({ data: value || null }), {
        status: 200, headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
      });
    }

    if (request.method === 'PUT') {
      const text = await request.text();
      if (!text || text.length > 400000) {
        return new Response(JSON.stringify({ error: 'invalid payload size' }), {
          status: 413, headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
        });
      }
      await env.MEDTRACK_KV.put(kvKey, text);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200, headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
      });
    }

    return new Response(JSON.stringify({ error: 'method not allowed' }), {
      status: 405, headers: Object.assign({ 'Content-Type': 'application/json' }, headers)
    });
  }
};
