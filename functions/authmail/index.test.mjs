import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { buildMail, createHandler } from './index.mjs';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'local-test-key' };
const now = Date.now();
const base = 'https://ep-damp-scene-bdb59b6q.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';
let number = 0;
const event = (type = 'send.magic_link', kind = 'forget-password') => ({
  event_id: 'test-event-' + (++number), event_type: type,
  context: { endpoint_id: 'ep-twilight-glitter-bdsmbndl' }, user: { email: 'test@example.invalid' },
  event_data: type === 'send.otp'
    ? { otp_type: kind, otp_code: '123456', expires_at: new Date(now + 600000).toISOString() }
    : { link_type: kind, link_url: base + '/reset-password/test-token?callbackURL=https%3A%2F%2Ffutebol.sodotarp.com.br%2Fsenha.html', expires_at: new Date(now + 3600000).toISOString() }
});
function signed(payload, overrides = {}, timestamp = String(now)) {
  const raw = JSON.stringify(payload);
  const encoded = Buffer.from(JSON.stringify({ alg: 'EdDSA', kid: jwk.kid })).toString('base64url');
  const toSign = encoded + '.' + Buffer.from(timestamp + '.' + Buffer.from(raw).toString('base64url')).toString('base64url');
  const headers = { 'neon-better-auth-signature': encoded + '..' + sign(null, Buffer.from(toSign), privateKey).toString('base64url'),
    'neon-better-auth-signature-kid': jwk.kid, 'neon-better-auth-timestamp': timestamp,
    'neon-better-auth-event-id': payload.event_id, 'neon-better-auth-event-type': payload.event_type, ...overrides };
  return new Request('https://function.example/auth-email', { method: 'POST', headers, body: raw });
}
let delivered = [], logs = [], apiStatus = 200, jwksCalls = 0;
const handler = createHandler({ getKey: () => 'local-dummy-api-key', now: () => now, log: line => logs.push(line),
  request: async (url, options) => {
    if (url.endsWith('/.well-known/jwks.json')) { jwksCalls++; return Response.json({ keys: [jwk] }); }
    assert.equal(url, 'https://api.resend.com/emails');
    delivered.push({ mail: JSON.parse(options.body), headers: options.headers });
    return Response.json({ id: 'test-message' }, { status: apiStatus });
  }
});
let tests = 0;
for (const kind of ['sign-in', 'email-verification', 'forget-password']) {
  for (const type of ['send.magic_link', 'send.otp']) {
    const payload = event(type, kind);
    const response = await handler.fetch(signed(payload));
    assert.equal(response.status, 200);
    const result = delivered.at(-1);
    assert.equal(result.mail.from, 'Sodotarp Futebol <futebol@sodotarp.com.br>');
    assert(result.mail.html.includes('lang="pt-BR"'));
    assert(result.mail.text.includes('Se você não solicitou'));
    assert.equal(result.headers['Idempotency-Key'], 'futebol-' + payload.event_id);
    assert(!/Your|Hello|Sign-In|Reset Your/.test(result.mail.subject + result.mail.text));
    tests++;
  }
}
assert.equal(jwksCalls, 1); tests++;
let response = await handler.fetch(new Request('https://function.example/auth-email', { method: 'POST', body: '{}' }));
assert.equal(response.status, 401); tests++;
for (const timestamp of [String(now - 300001), String(now + 300001)]) {
  response = await handler.fetch(signed(event(), {}, timestamp)); assert.equal(response.status, 401); tests++;
}
let payload = event();
response = await handler.fetch(signed(payload, { 'neon-better-auth-event-id': 'other-event' })); assert.equal(response.status, 401); tests++;
const original = signed(event());
const tampered = new Request(original.url, { method: 'POST', headers: original.headers, body: (await original.text()).replace('test@example.invalid', 'other@example.invalid') });
response = await handler.fetch(tampered); assert.equal(response.status, 401); tests++;
payload = event(); payload.context.endpoint_id = 'unrelated-project';
response = await handler.fetch(signed(payload)); assert.equal(response.status, 400); tests++;
payload = event(); payload.event_data.link_url = 'https://evil.example/steal';
response = await handler.fetch(signed(payload)); assert.equal(response.status, 400); tests++;
payload = event(); payload.user.email = 'bad@example.invalid\r\nBcc: other@example.invalid';
assert.throws(() => buildMail(payload)); tests++;
payload = event('send.otp', 'sign-in'); payload.event_data.otp_code = '<svg>';
assert.throws(() => buildMail(payload)); tests++;
payload = event(); payload.event_data.expires_at = new Date(now - 1).toISOString();
assert.throws(() => buildMail(payload, now)); tests++;
const sentBefore = delivered.length;
response = await handler.fetch(signed(event(), { 'content-length': '65537' })); assert.equal(response.status, 413); assert.equal(delivered.length, sentBefore); tests++;
apiStatus = 429;
response = await handler.fetch(signed(event())); assert.equal(response.status, 503); tests++;
apiStatus = 200;
response = await handler.fetch(new Request('https://function.example/auth-email')); assert.equal(response.status, 405); tests++;
response = await handler.fetch(new Request('https://function.example/other')); assert.equal(response.status, 404); tests++;
response = await handler.fetch(new Request('https://function.example/health')); assert.deepEqual(await response.json(), { ready: true, language: 'pt-BR' }); tests++;
assert(!logs.join('').includes('test-token')); assert(!logs.join('').includes('test@example.invalid')); assert(!logs.join('').includes('123456')); tests++;
console.log(tests + ' email template and webhook security checks passed');
