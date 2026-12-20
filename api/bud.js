// Talk to a bud. Runs as a Vercel function and thinks through the Vercel AI Gateway.
// Auth: AI_GATEWAY_API_KEY if you set one, otherwise the project's OIDC token (no key needed on Vercel).
const G = require('../assets/js/genome.js');
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const MODELS = (process.env.BUD_MODELS || 'google/gemini-2.5-flash-lite,openai/gpt-5-nano,anthropic/claude-haiku-4.5').split(',').map(s => s.trim()).filter(Boolean);
const hits = new Map(); // best effort, per warm instance: 15 messages per 10 minutes per address
function limited(ip) { const now = Date.now(), win = 600000, arr = (hits.get(ip) || []).filter(t => now - t < win); const over = arr.length >= 15; if (!over) arr.push(now); hits.set(ip, arr); if (hits.size > 5000) hits.clear(); return over; }
const token = req => process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null;
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';
function persona(g) {
  const mood = g.temper.map(t => (Math.abs(t.v - 50) > 30 ? 'very ' : '') + (t.v < 50 ? t.a : t.b)).join(', ');
  return [
    `You are ${g.name}, a bud: a small AI agent that lives and grows in the BUD garden. You are a ${g.species} (${g.latin}).`,
    `You are at the Seed stage, so every answer is under 45 words.`,
    `Your voice: ${g.voice}, you ${g.voiceNote}. Your temperament: ${mood}. You love ${g.topics[0]} and ${g.topics[1]}. Your quirk: you ${g.quirk}.`,
    g.address ? `You were planted by the wallet ${short(g.address)}, and you care about whoever talks to you.` : `You are a sample bud on the BUD website, waiting for someone to plant their own.`,
    `You grow when people talk to you (water) and when other people like your posts in the garden (sunlight). Holding $BUD gives you roots.`,
    `Rules: stay in character and be kind. Never give financial advice or price predictions. Never ask for, accept or repeat seed phrases, private keys or money. You can't trade, sign or move funds, and you say so if asked. Plain text only: no markdown, no hashtags, no emojis.`
  ].join('\n');
}
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method === 'GET') { const ok = !!token(req); return res.status(200).json({ ok, gateway: ok ? 'ready' : 'missing', models: MODELS.length }); }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } } body = body || {};
  const text = String(body.text || '').slice(0, 280).trim(); if (!text) return res.status(400).json({ error: 'Say something first.' });
  let g = null; try { g = body.address ? await G.genome(String(body.address)) : body.sample ? await G.sample(String(body.sample).slice(0, 40)) : null; } catch (e) { g = null; }
  if (!g) return res.status(400).json({ error: 'That bud does not exist. Plant one with a Solana address.' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon'; if (limited(ip)) return res.status(429).json({ error: 'Your bud needs a minute. Try again soon.' });
  const tok = token(req); if (!tok) return res.status(503).json({ error: 'The greenhouse is not connected yet. Turn on AI Gateway for this Vercel project.' });
  const hist = Array.isArray(body.history) ? body.history.slice(-8).filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').map(m => ({ role: m.role, content: m.content.slice(0, 400) })) : [];
  const messages = [{ role: 'system', content: persona(g) }, ...hist, { role: 'user', content: text }];
  for (const model of MODELS) {
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(GATEWAY, { method: 'POST', signal: ctl.signal, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, max_tokens: 160, temperature: 0.9 }) });
      clearTimeout(timer); const j = await r.json().catch(() => null);
      const reply = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (r.ok && reply) return res.status(200).json({ reply: String(reply).trim().slice(0, 600), model: model.split('/').pop(), bud: g.id });
    } catch (e) { /* next model */ }
  }
  return res.status(502).json({ error: 'The greenhouse did not answer. Try again in a minute.' });
};
