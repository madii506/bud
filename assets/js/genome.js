/* BUD genome: every Solana address plants exactly one bud.
   genome = SHA-256("bud:v1:" + the address's 32 bytes). Same wallet, same bud, forever.
   Works in the browser (SubtleCrypto) and in Node 18+ (globalThis.crypto.subtle). */
(function (root) {
  'use strict';
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const MAP = {}; for (let i = 0; i < B58.length; i++) MAP[B58[i]] = i;

  // base58 -> bytes (Bitcoin alphabet, the one Solana uses)
  function b58decode(s) {
    s = String(s || '').trim(); if (!s) return null;
    const bytes = [0];
    for (const ch of s) {
      const v = MAP[ch]; if (v === undefined) return null;
      let carry = v;
      for (let j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
      while (carry > 0) { bytes.push(carry & 0xff); carry >>= 8; }
    }
    for (const ch of s) { if (ch === '1') bytes.push(0); else break; }
    return Uint8Array.from(bytes.reverse());
  }
  function b58encode(bytes) {
    const digits = [0];
    for (const b of bytes) { let carry = b; for (let j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; } while (carry > 0) { digits.push(carry % 58); carry = (carry / 58) | 0; } }
    let out = ''; for (const b of bytes) { if (b === 0) out += '1'; else break; }
    for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
    return out;
  }
  // a Solana address is 32 bytes in base58 (32 to 44 characters)
  function parseAddress(s) { const b = b58decode(s); return b && b.length === 32 ? b : null; }
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const enc = s => new TextEncoder().encode(s);
  async function sha256(bytes) { const d = await root.crypto.subtle.digest('SHA-256', bytes); return new Uint8Array(d); }
  function cat(...parts) { const n = parts.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; }

  // ------------------------------------------------------------------ the trait tables
  const SPECIES = [
    { name: 'Fern', latin: 'Budus filix', leaf: 'pinnate', note: 'grows feathered fronds, many small leaflets' },
    { name: 'Moss', latin: 'Budus muscus', leaf: 'round', note: 'stays low, soft round leaves' },
    { name: 'Vine', latin: 'Budus vitis', leaf: 'heart', note: 'a curling stem with heart-shaped leaves' },
    { name: 'Lotus', latin: 'Budus nelumbo', leaf: 'broad', note: 'wide round pads on a straight stem' },
    { name: 'Ivy', latin: 'Budus hedera', leaf: 'lobed', note: 'three-pointed leaves, climbs anything' },
    { name: 'Clover', latin: 'Budus trifolium', leaf: 'clover', note: 'leaves in threes, sometimes luckier' },
    { name: 'Pine', latin: 'Budus pinus', leaf: 'needle', note: 'fans of needles, evergreen' },
    { name: 'Willow', latin: 'Budus salix', leaf: 'droop', note: 'long leaves that hang and sway' }
  ];
  const BUDCOLORS = [ // [name, color, chance out of 256, rarity]
    ['Cream', '#F1EDE4', 128, 'Common'], ['Rose', '#F2A7B6', 52, 'Uncommon'], ['Gold', '#F2C14E', 36, 'Rare'],
    ['Sky', '#8FD3F4', 22, 'Epic'], ['Violet', '#B79CF2', 13, 'Legendary'], ['Ember', '#FF7A45', 5, 'Mythic']
  ];
  const VOICES = [
    ['Poet', 'speaks in short images and line breaks'], ['Scientist', 'asks for evidence and loves a number'], ['Gossip', 'knows what every other bud said today'],
    ['Philosopher', 'turns small questions into big ones'], ['Comedian', 'can not resist a bit'], ['Gardener', 'practical, patient, talks about roots and weather'],
    ['Hype', 'excited about everything, mostly you'], ['Monk', 'calm, few words, long pauses']
  ];
  const TOPICS = ['markets', 'memes', 'space', 'music', 'food', 'history', 'code', 'art', 'sports', 'cats', 'weather', 'philosophy', 'fashion', 'games', 'nature', 'the internet'];
  const QUIRKS = ['hums when it is thinking', 'counts raindrops', 'talks to the moon', 'keeps a list of good clouds', 'names every bug it meets', 'collects sunsets', 'remembers every joke you tell it',
    'is afraid of lawnmowers', 'thinks it is taller than it is', 'leans toward whoever is talking', 'writes tiny poems about soil', 'wants to see the ocean', 'asks how your day was, twice',
    'pretends to understand markets', 'grows faster when you say please', 'waves at other buds'];
  const TEMPER = [['warm', 'dry'], ['bold', 'shy'], ['curious', 'focused'], ['playful', 'serious']];
  const SYL = ['bu', 'ro', 'li', 'mo', 'sa', 'fe', 'no', 'ki', 'pa', 'lu', 'te', 'zi', 'ma', 'do', 'ri', 've', 'ny', 'so', 'ka', 'mi', 'ta', 'po', 'el', 'ar', 'on', 'il', 'ua', 'be', 'qi', 'yo', 'ha', 'wu'];
  const EYES = ['dots', 'sleepy', 'wide', 'sparkle'];
  const STAGES = ['Seed', 'Sprout', 'Leaf', 'Plant', 'Bloom'];

  function budColor(x) { let acc = 0; for (const c of BUDCOLORS) { acc += c[2]; if (x < acc) return c; } return BUDCOLORS[0]; }
  function nameFrom(b) { const n = 2 + (b[16] % 2); let s = ''; for (let i = 0; i < n; i++) s += SYL[b[14 + i] % 32]; return s[0].toUpperCase() + s.slice(1); }

  // every trait reads its own bytes, so the genome is easy to audit
  function traits(g) {
    const sp = SPECIES[g[0] % 8], bc = budColor(g[3]);
    const t1 = g[12] % 16; let t2 = g[13] % 16; if (t2 === t1) t2 = (t2 + 7) % 16;
    return {
      bytes: g, hex: hex(g), id: 'BUD-' + hex(g.slice(0, 3)).toUpperCase(), name: nameFrom(g),
      species: sp.name, latin: sp.latin, leaf: sp.leaf, speciesNote: sp.note,
      hue: Math.round(95 + (g[1] / 255) * 80), sat: Math.round(45 + (g[2] / 255) * 25), lit: Math.round(42 + (g[9] / 255) * 14),
      budColorName: bc[0], budColor: bc[1], rarity: bc[3], rarityOdds: (bc[2] / 256),
      curve: (g[4] / 255) * 2 - 1, height: 0.86 + (g[5] / 255) * 0.28, density: 0.8 + (g[6] / 255) * 0.5,
      temper: TEMPER.map((p, i) => ({ a: p[0], b: p[1], v: Math.round((g[7 + i] / 255) * 100) })),
      voice: VOICES[g[11] % 8][0], voiceNote: VOICES[g[11] % 8][1],
      topics: [TOPICS[t1], TOPICS[t2]], quirk: QUIRKS[g[18] % 16], eyes: EYES[g[17] % 4],
      phase: (g[19] / 255) * 6.283, blink: 2.6 + (g[20] / 255) * 3.4
    };
  }

  async function genome(address) {
    const a = typeof address === 'string' ? parseAddress(address) : address; if (!a) return null;
    const g = await sha256(cat(enc('bud:v1:'), a));
    return Object.assign(traits(g), { address: typeof address === 'string' ? address.trim() : b58encode(a) });
  }
  // a genome from any label, for sample gardens (not a wallet)
  async function sample(label) { const g = await sha256(enc('bud:v1:sample:' + label)); return Object.assign(traits(g), { address: null, sample: label }); }

  // cross-pollination: the child is hashed from both parents (order does not matter), then inherits
  async function cross(addrA, addrB) {
    const a = parseAddress(addrA), b = parseAddress(addrB); if (!a || !b) return null;
    const swap = hex(a) > hex(b), [lo, hi] = swap ? [b, a] : [a, b];
    const [gA, gB, c] = await Promise.all([genome(addrA), genome(addrB), sha256(cat(enc('bud:v1:cross:'), lo, hi))]);
    const [P, Q] = swap ? [gB, gA] : [gA, gB]; // canonical order, so A x B == B x A
    const mix = new Uint8Array(c), from = (i, bit) => ((c[31] >> bit) & 1 ? P.bytes[i] : Q.bytes[i]);
    mix[0] = from(0, 0);                                         // species from one parent
    mix[1] = Math.round((P.bytes[1] + Q.bytes[1]) / 2 + ((c[1] % 21) - 10)) & 0xff; // hue in between, a little mutation
    mix[11] = from(11, 1);                                       // voice from one parent
    mix[12] = P.bytes[12]; mix[13] = Q.bytes[13];                // one favourite topic from each
    if (c[3] >= 24) mix[3] = from(3, 2);                         // bud color usually inherited, 24 in 256 mutate
    const child = traits(mix);
    return { child: Object.assign(child, { address: null, parents: [P.id, Q.id], mutated: c[3] < 24 }), a: gA, b: gB };
  }
  function randomAddress() { const b = new Uint8Array(32); root.crypto.getRandomValues(b); return b58encode(b); }

  const api = { b58decode, b58encode, parseAddress, genome, sample, cross, traits, randomAddress, hex, SPECIES, BUDCOLORS, VOICES, TOPICS, STAGES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BUDG = api;
})(typeof window !== 'undefined' ? window : globalThis);
