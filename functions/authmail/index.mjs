import { createPublicKey, verify } from 'node:crypto';

const AUTH_BASE = 'https://ep-damp-scene-bdb59b6q.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';
// Neon Auth copied this context identifier from the source branch. The signing
// keys and allowed links still come exclusively from the active Auth URL above.
const ENDPOINT = 'ep-twilight-glitter-bdsmbndl';
const FROM = 'Sodotarp Futebol <futebol@sodotarp.com.br>';
const htmlEscape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy = {
  'sign-in': { subject: 'Seu acesso ao Sodotarp Futebol', title: 'Acesse seu grupo', description: 'Use o acesso abaixo para entrar no Sodotarp Futebol.', action: 'Entrar no aplicativo' },
  'email-verification': { subject: 'Confirme seu e-mail — Sodotarp Futebol', title: 'Confirme seu e-mail', description: 'Confirme este e-mail para concluir seu cadastro no Sodotarp Futebol.', action: 'Confirmar meu e-mail' },
  'forget-password': { subject: 'Crie ou redefina sua senha — Sodotarp Futebol', title: 'Defina sua senha', description: 'Recebemos uma solicitação para criar ou redefinir sua senha no Sodotarp Futebol.', action: 'Definir nova senha' }
};
export function buildMail(event, now = Date.now()) {
  if (event.context?.endpoint_id !== ENDPOINT || !/^[a-zA-Z0-9_-]{1,128}$/.test(event.event_id || '')) throw Error('Invalid event');
  const email = event.user?.email;
  if (typeof email !== 'string' || email.length > 320 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw Error('Invalid recipient');
  const data = event.event_data || {};
  const type = event.event_type === 'send.otp' ? data.otp_type : event.event_type === 'send.magic_link' ? data.link_type : null;
  const text = copy[type];
  if (!text || data.delivery_preference === 'sms') throw Error('Unsupported delivery');
  let content, plain;
  if (event.event_type === 'send.otp') {
    if (!/^\d{6}$/.test(data.otp_code || '')) throw Error('Invalid code');
    content = '<p>Seu código de confirmação é:</p><p style="font-size:32px;font-weight:700;letter-spacing:6px">' + data.otp_code + '</p>';
    plain = 'Seu código de confirmação é: ' + data.otp_code;
  } else {
    const link = new URL(data.link_url);
    if (!link.href.startsWith(AUTH_BASE + '/') || link.protocol !== 'https:' || link.username || link.password) throw Error('Invalid link');
    content = '<p style="margin:28px 0"><a style="display:inline-block;padding:14px 20px;background:#14283e;color:#fff;text-decoration:none;border-radius:8px" href="' + htmlEscape(link.href) + '">' + text.action + '</a></p><p>Se o botão não abrir, copie e cole este endereço no navegador:</p><p style="word-break:break-all">' + htmlEscape(link.href) + '</p>';
    plain = text.action + ': ' + link.href;
  }
  const expiry = Date.parse(data.expires_at);
  if (Number.isFinite(expiry) && expiry <= now) throw Error('Expired event');
  const lifetime = Number.isFinite(expiry) ? 'Este acesso expira em aproximadamente ' + Math.max(1, Math.ceil((expiry - now) / 60000)) + ' minutos.' : 'Use este acesso assim que possível.';
  const footer = 'Se você não solicitou esta mensagem, ignore este e-mail. Não compartilhe seu código ou link de acesso.';
  return {
    from: FROM, to: [email], subject: text.subject,
    text: 'Sodotarp Futebol\n\nOlá!\n\n' + text.description + '\n\n' + plain + '\n\n' + lifetime + '\n\n' + footer + '\n\nSuporte: suporte@sodotarp.com.br',
    html: '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font:16px Arial,sans-serif;color:#172536;background:#f1f5f9;padding:20px"><main style="max-width:560px;margin:auto;background:#fff;padding:28px;border-radius:14px"><h1 style="font-size:24px;color:#14283e">Sodotarp Futebol</h1><h2>' + text.title + '</h2><p>Olá!</p><p>' + text.description + '</p>' + content + '<p>' + lifetime + '</p><p style="color:#526173">' + footer + '</p><hr><p>Precisa de ajuda? <a href="mailto:suporte@sodotarp.com.br">suporte@sodotarp.com.br</a></p></main></body></html>'
  };
}

export function createHandler({ request = fetch, getKey = () => process.env.RESEND_API_KEY, now = Date.now, log = console.info } = {}) {
  let keys = [], fetchedAt = 0, pending;
  async function publicKey(kid) {
    if (!keys.some(key => key.kid === kid) || now() - fetchedAt > 300000) {
      if (!pending && (!fetchedAt || now() - fetchedAt > 5000)) {
        pending = (async () => {
          const response = await request(AUTH_BASE + '/.well-known/jwks.json', { signal: AbortSignal.timeout(3000), redirect: 'error' });
          if (!response.ok) throw Error('JWKS unavailable');
          const jwks = await response.json();
          keys = jwks.keys || [];
          fetchedAt = now();
        })().finally(() => { pending = null; });
      }
      if (pending) await pending;
    }
    const key = keys.find(key => key.kid === kid && key.kty === 'OKP' && key.crv === 'Ed25519');
    if (!key) throw Error('Unknown signing key');
    return createPublicKey({ key, format: 'jwk' });
  }
  return {
    async fetch(incoming) {
      const path = new URL(incoming.url).pathname;
      if (incoming.method === 'GET' && path === '/health') return Response.json({ ready: Boolean(getKey()), language: 'pt-BR' });
      if (path !== '/auth-email') return new Response('Not found', { status: 404 });
      if (incoming.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
      const h = incoming.headers;
      const signature = h.get('neon-better-auth-signature');
      const kid = h.get('neon-better-auth-signature-kid');
      const timestamp = h.get('neon-better-auth-timestamp');
      if (!signature || !kid || !timestamp || !/^\d{13}$/.test(timestamp) || Math.abs(now() - Number(timestamp)) > 300000) return new Response('Unauthorized', { status: 401 });
      if (Number(h.get('content-length') || 0) > 65536) return new Response('Too large', { status: 413 });
      const raw = await incoming.text();
      if (Buffer.byteLength(raw) > 65536) return new Response('Too large', { status: 413 });
      let event;
      try {
        const parts = signature.split('.');
        if (parts.length !== 3 || parts[1] !== '') throw Error('Invalid detached signature');
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
        if (header.alg !== 'EdDSA' || header.kid !== kid) throw Error('Invalid algorithm');
        const body64 = Buffer.from(raw).toString('base64url');
        const payload64 = Buffer.from(timestamp + '.' + body64).toString('base64url');
        if (!verify(null, Buffer.from(parts[0] + '.' + payload64), await publicKey(kid), Buffer.from(parts[2], 'base64url'))) throw Error('Invalid signature');
        event = JSON.parse(raw);
        if (h.get('neon-better-auth-event-id') !== event.event_id || h.get('neon-better-auth-event-type') !== event.event_type) throw Error('Event mismatch');
      } catch (error) {
        const known = ['Invalid detached signature', 'Invalid algorithm', 'Unknown signing key', 'Invalid signature', 'Event mismatch'];
        log(JSON.stringify({ event: 'auth_email_rejected', reason: known.includes(error.message) ? error.message : 'verification_failed' }));
        return new Response('Unauthorized', { status: 401 });
      }
      if (event.context?.endpoint_id !== ENDPOINT || !/^[a-zA-Z0-9_-]{1,128}$/.test(event.event_id || '')) {
        log(JSON.stringify({ event: 'auth_email_scope_check', context_keys: Object.keys(event.context || {}), endpoint_id: typeof event.context?.endpoint_id === 'string' ? event.context.endpoint_id.slice(0,80) : null, event_id_type: typeof event.event_id, event_id_length: typeof event.event_id === 'string' ? event.event_id.length : null }));
      }
      let email;
      try { email = buildMail(event, now()); }
      catch (error) {
        const known = ['Invalid event', 'Invalid recipient', 'Unsupported delivery', 'Invalid code', 'Invalid link', 'Expired event'];
        log(JSON.stringify({ event: 'auth_email_rejected', reason: known.includes(error.message) ? error.message : 'invalid_payload' }));
        return new Response('Invalid event', { status: 400 });
      }
      const apiKey = getKey();
      if (!apiKey) return new Response('Delivery not configured', { status: 503 });
      try {
        const response = await request('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'futebol-' + event.event_id },
          body: JSON.stringify(email), signal: AbortSignal.timeout(5000), redirect: 'error'
        });
        if (!response.ok) {
          log(JSON.stringify({ event: 'auth_email_failed', event_id: event.event_id, status: response.status }));
          return new Response('Delivery failed', { status: 503 });
        }
        log(JSON.stringify({ event: 'auth_email_sent', event_id: event.event_id, kind: event.event_type }));
        return Response.json({ delivered: true });
      } catch {
        log(JSON.stringify({ event: 'auth_email_failed', event_id: event.event_id }));
        return new Response('Delivery failed', { status: 503 });
      }
    }
  };
}
export default createHandler();
