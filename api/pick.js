'use strict';

/**
 * ფაილის არჩევის ცდა (Vercel Function): /api/pick
 *   POST { code, redirect_uri } → { access_token, expires_in }
 *
 * Google-ის სრულ გვერდზე არჩევის მერე ბრაუზერს კოდი უბრუნდება; აქ ის ტოკენზე იცვლება. საიდუმლო გასაღები
 * მხოლოდ გარემოს ცვლადშია (GOOGLE_CLIENT_SECRET), კოდში და საცავში არა. არაფერი ინახება და არაფერი იწერება
 * ჟურნალში; ხანგრძლივი გასაღები (refresh token), თუ Google-მა მოგვცა, არც ინახება და არც ბრუნდება.
 */
const { readBody, send } = require('./share.js');

const REDIRECTS = ['https://jwmanager.vercel.app/pick-test.html', 'http://localhost:3010/pick-test.html'];
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function createHandler(env, fetchFn) {
  return async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    const clientId = env.GOOGLE_CLIENT_ID;
    const secret = env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !secret) return send(res, 501, { error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET არ არის დაყენებული' });
    let body;
    try {
      body = await readBody(req);
    } catch (e) {
      return send(res, 400, { error: 'bad body' });
    }
    const { code, redirect_uri: redirect } = body || {};
    if (typeof code !== 'string' || code.length < 10 || code.length > 2048) return send(res, 400, { error: 'bad code' });
    if (!REDIRECTS.includes(redirect)) return send(res, 400, { error: 'bad redirect_uri' });
    const r = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
    });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.access_token) return send(res, 502, { error: String(t.error || 'exchange failed').slice(0, 80) });
    // ხანგრძლივ გასაღებს (refresh token) არ ვინახავთ და არ ვაბრუნებთ: მისი გაუქმება მოკლე ტოკენსაც გააუქმებდა, ამიტომ უბრალოდ ვაგდებთ
    return send(res, 200, { access_token: t.access_token, expires_in: t.expires_in || 0, had_refresh: !!t.refresh_token });
  };
}

module.exports = (req, res) => createHandler(process.env, fetch)(req, res);
module.exports.createHandler = createHandler;
