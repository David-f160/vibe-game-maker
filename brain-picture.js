/* ============================================================================
   🖼️🧠 BRAIN PICTURE — a Brain Fragment you can carry as a picture / QR code.
   David's idea: put your own brain fragment into a picture, drop that picture
   into a project or game, and it places its brain fragments into the files
   and works as the project's brain engine. No API key, no local model.

   Two carriers, honestly sized:
   1) PNG PICTURE (full brain): a shareable card (Feer + amber brain + QR)
      with the FULL payload hidden in PNG metadata (tEXt chunk):
      brain-fragment.js engine source + grown brain state + seed memories +
      config + hashes. ~35 KB inside the picture. Survives file copies;
      does NOT survive screenshots / social-media recompression (metadata
      gets stripped) — that's what the QR on the card is for.
   2) QR CODE (compact core): a QR maxes out at ~2,953 bytes, so the full
      22 KB engine can NEVER fit in one QR. The QR carries the compact
      grown CORE instead: name, prefs, taste affinities, skills, top
      memories — deflate-compressed + base45, typically 300–700 chars,
      one QR (multi-QR sequence BF1:id:i/n:… if a huge brain overflows).
      The core wakes up inside any project that already has the engine
      (Vibe Game Maker does). Screenshot-proof, printable as a sticker.

   SAFETY: a picture is DATA, never code that auto-runs. Importers validate
   + clamp everything, check hashes, and activate memories/taste inside the
   already-trusted built-in engine. The engine source inside a picture is
   only written to disk by the CLI `install` command (that's your consent),
   and only after its hash is shown; unknown/modified code needs --yes.
   Only import brain pictures from people you trust.

   Browser:  <script src="qrcode-vendor.js"></script> (QR drawing, optional)
             <script src="brain-picture.js"></script>
             const card = await BrainPicture.makeCardPNG(brain, {engineSource});
             await BrainPicture.importPictureFile(file, brain); // validates+asks via opts.confirm
   Node CLI: node brain-picture.js make brain.json card.png
             node brain-picture.js inspect card.png
             node brain-picture.js install card.png ./my-project [--yes] [--force]
             node brain-picture.js core brain.json   (QR text + honest sizes)
   ========================================================================== */
(function (root, factory) {
  const api = factory(root);
  root.BrainPicture = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const VERSION = '1.0.0';
  const PNG_KEYWORD = 'BrainFragment';
  const QR_PREFIX = 'BF1';
  const MAX_SOURCE = 262144, MAX_PAYLOAD = 1048576;

  /* ---------------- small utilities ---------------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, d, lo, hi) => { const n = +v; return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
  const str = (v, max) => String(v == null ? '' : v).slice(0, max || 120);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const utf8 = s => enc.encode(s), unutf8 = b => dec.decode(b);

  const CRC_TABLE = (() => { const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
    return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0; }
  const crcHex = bytes => crc32(bytes).toString(16).padStart(8, '0');

  function b64encode(bytes) { let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(bytes).toString('base64'); }
  function b64decode(text) {
    if (typeof atob !== 'undefined') { const s = atob(text.replace(/\s+/g, ''));
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
    return new Uint8Array(Buffer.from(text, 'base64')); }

  /* base45 (RFC 9285) — made for QR alphanumeric mode: 2 bytes -> 3 chars */
  const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  function b45encode(bytes) { let out = '';
    for (let i = 0; i < bytes.length; i += 2) {
      if (i + 1 < bytes.length) { let v = bytes[i] * 256 + bytes[i + 1];
        out += B45[v % 45] + B45[Math.floor(v / 45) % 45] + B45[Math.floor(v / 2025)];
      } else { const v = bytes[i]; out += B45[v % 45] + B45[Math.floor(v / 45)]; } }
    return out; }
  function b45decode(text) { const bytes = [];
    for (let i = 0; i < text.length; i += 3) {
      const chunk = text.slice(i, i + 3);
      const vals = [...chunk].map(c => { const v = B45.indexOf(c);
        if (v < 0) throw new Error('bad base45 character: ' + JSON.stringify(c)); return v; });
      if (chunk.length === 3) { const v = vals[0] + vals[1] * 45 + vals[2] * 2025;
        if (v > 65535) throw new Error('bad base45 value');
        bytes.push(Math.floor(v / 256), v % 256);
      } else if (chunk.length === 2) { const v = vals[0] + vals[1] * 45;
        if (v > 255) throw new Error('bad base45 value'); bytes.push(v);
      } else throw new Error('bad base45 length'); }
    return new Uint8Array(bytes); }

  /* deflate-raw: Node zlib (sync) or browser CompressionStream (async) */
  function nodeZlib() { try { return typeof require !== 'undefined' ? require('zlib') : null; }
    catch (e) { return null; } }
  async function deflate(bytes) { const z = nodeZlib();
    if (z) return new Uint8Array(z.deflateRawSync(bytes, { level: 9 }));
    if (typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate-raw');
      const buf = await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer();
      return new Uint8Array(buf); }
    return null; }
  async function inflate(bytes) { const z = nodeZlib();
    if (z) return new Uint8Array(z.inflateRawSync(bytes));
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(buf); }
    throw new Error('no inflate available on this device'); }
  function sha256HexSync(text) { try { return typeof require !== 'undefined'
      ? require('crypto').createHash('sha256').update(text).digest('hex') : null; }
    catch (e) { return null; } }
  async function sha256Hex(text) { const s = sha256HexSync(text); if (s) return s;
    if (root.crypto && root.crypto.subtle) {
      const h = await root.crypto.subtle.digest('SHA-256', utf8(text));
      return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
    return null; }

  /* ---------------- compact QR core ---------------- */
  function stateOf(brainOrState) {
    if (!brainOrState) throw new Error('no brain given');
    if (brainOrState.state) return brainOrState.state;               // live brain api
    if (brainOrState.kind === 'brain-fragment' && brainOrState.state) return brainOrState.state;
    if (brainOrState.v === 1 && brainOrState.aff) return brainOrState; // raw state
    throw new Error('not a brain / brain state'); }
  function topAff(group, n) { return Object.entries(group || {})
    .map(([k, a]) => [str(k, 24), +num(a && a.s, 0, -1, 1).toFixed(2), Math.round(num(a && a.n, 0, 0, 9999))])
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, n); }
  function coreFromBrain(brainOrState) {
    const S = stateOf(brainOrState);
    return { v: 1, n: str(S.name || 'fragment', 32),
      p: [+num(S.prefs && S.prefs.scale, 1, .4, 2.5).toFixed(2),
          Math.round(num(S.prefs && S.prefs.detail, 1, 0, 3)),
          (S.prefs && S.prefs.color && /^#[0-9a-f]{6}$/i.test(S.prefs.color.hex || ''))
            ? S.prefs.color.hex : null,
          S.prefs && S.prefs.color ? str(S.prefs.color.name, 16) : null],
      k: topAff(S.aff && S.aff.kinds, 14), c: topAff(S.aff && S.aff.colors, 6),
      s: topAff(S.aff && S.aff.shapes, 6), t: topAff(S.aff && S.aff.themes, 6),
      sk: ['building', 'exploring', 'combat', 'curiosity', 'social']
        .map(k => Math.round(num(S.skills && S.skills[k] && S.skills[k].xp, 0, 0, 99999))),
      m: (S.memories || []).slice().sort((a, b) => (b.w || 0) - (a.w || 0)).slice(0, 8)
        .map(m => [str(m.text, 72), +num(m.w, .5, 0, 1).toFixed(2)]),
      b: Math.round(num(S.builds, 0, 0, 999999)), r: Math.round(num(S.ratings, 0, 0, 999999)),
      sl: Math.round(num(S.sleeps, 0, 0, 99999)), e: Math.round(num(S.explored, 0, 0, 99999)),
      en: [Math.round(num(S.enemy && S.enemy.bumps, 0, 0, 99999)),
           Math.round(num(S.enemy && S.enemy.escapes, 0, 0, 99999)),
           Math.round(num(S.enemy && S.enemy.jumpDodges, 0, 0, 99999))],
      pl: [Math.round(num(S.player && S.player.places, 0, 0, 999999)),
           Math.round(num(S.player && S.player.deletes, 0, 0, 999999)),
           Math.round(num(S.player && S.player.jumps, 0, 0, 999999)),
           Math.round(num(S.player && S.player.gems, 0, 0, 999999))] }; }
  function validateCore(core) {
    if (!core || core.v !== 1 || typeof core.n !== 'string') throw new Error('not a brain core');
    const cleanAff = list => (Array.isArray(list) ? list : []).slice(0, 20)
      .filter(x => Array.isArray(x) && /^[a-z0-9][a-z0-9 _-]{0,23}$/i.test(String(x[0])))
      .map(x => [str(x[0], 24).toLowerCase(), +num(x[1], 0, -1, 1).toFixed(2),
                 Math.round(num(x[2], 0, 0, 9999))]);
    return { v: 1, n: str(core.n, 32).replace(/[^\w .'-]/g, '') || 'fragment',
      p: Array.isArray(core.p) ? core.p : [1, 1, null, null],
      k: cleanAff(core.k), c: cleanAff(core.c), s: cleanAff(core.s), t: cleanAff(core.t),
      sk: (Array.isArray(core.sk) ? core.sk : []).slice(0, 5)
        .map(x => Math.round(num(x, 0, 0, 99999))),
      m: (Array.isArray(core.m) ? core.m : []).slice(0, 12)
        .map(x => [str(Array.isArray(x) ? x[0] : x, 120), +num(Array.isArray(x) ? x[1] : .5, .5, 0, 1).toFixed(2)]),
      b: Math.round(num(core.b, 0, 0, 999999)), r: Math.round(num(core.r, 0, 0, 999999)),
      sl: Math.round(num(core.sl, 0, 0, 99999)), e: Math.round(num(core.e, 0, 0, 99999)),
      en: (Array.isArray(core.en) ? core.en : [0, 0, 0]).slice(0, 3)
        .map(x => Math.round(num(x, 0, 0, 99999))),
      pl: (Array.isArray(core.pl) ? core.pl : [0, 0, 0, 0]).slice(0, 4)
        .map(x => Math.round(num(x, 0, 0, 999999))) }; }
  /* wake a core up inside a live brain (built-in engine only — data, not code) */
  function applyCore(brain, rawCore) {
    const core = validateCore(rawCore);
    const aff = list => Object.fromEntries(list.map(([k, s, n]) =>
      [k, { s, n, last: Date.now() }]));
    const skills = {}; ['building', 'exploring', 'combat', 'curiosity', 'social']
      .forEach((k, i) => { const xp = core.sk[i] || 0;
        skills[k] = { xp, level: Math.floor(Math.sqrt(xp / 10)) + 1 }; });
    const state = { v: 1, name: brain.state.name, born: brain.state.born,
      sessions: brain.state.sessions, lastSeen: Date.now(),
      prefs: { scale: num(core.p[0], 1, .4, 2.5), detail: Math.round(num(core.p[1], 1, 0, 3)),
        color: core.p[2] && /^#[0-9a-f]{6}$/i.test(core.p[2])
          ? { hex: core.p[2], name: str(core.p[3] || '', 16) } : null },
      aff: { kinds: aff(core.k), colors: aff(core.c), shapes: aff(core.s), themes: aff(core.t) },
      skills, memories: core.m.map(([text, w]) => ({ text, kind: 'picture', w, at: Date.now() })),
      episodes: [], notes: [], builds: core.b, ratings: core.r, explored: core.e,
      transitions: {}, lastKind: null, pred: { made: 0, hit: 0 },
      player: { places: core.pl[0] || 0, deletes: core.pl[1] || 0, jumps: core.pl[2] || 0,
        gems: core.pl[3] || 0, bumps: 0, escapes: 0, commands: 0 },
      enemy: { bumps: core.en[0] || 0, escapes: core.en[1] || 0, jumpDodges: core.en[2] || 0 },
      sleeps: core.sl, seeded: true };
    brain.importBrain({ kind: 'brain-fragment', version: 1, state });
    return core; }

  /* QR text: BF1:<id>:<i>/<n>:<base45 chunk>  (flag char D=deflated, R=raw) */
  async function coreToQrTexts(brainOrState, opts) {
    opts = opts || {};
    const core = coreFromBrain(brainOrState);
    const json = utf8(JSON.stringify(core));
    const squeezed = await deflate(json);
    const useZip = squeezed && squeezed.length < json.length;
    const body = (useZip ? 'D' : 'R') + b45encode(useZip ? squeezed : json);
    const id = crcHex(json).slice(0, 6).toUpperCase();
    const maxChunk = opts.maxChunk || 900;   // ~dense-but-scannable QR per part
    const n = Math.max(1, Math.ceil(body.length / maxChunk));
    const texts = [];
    for (let i = 0; i < n; i++)
      texts.push(QR_PREFIX + ':' + id + ':' + (i + 1) + '/' + n + ':' +
        body.slice(i * maxChunk, (i + 1) * maxChunk));
    return { texts, core, id, jsonBytes: json.length,
      packedBytes: (useZip ? squeezed : json).length, deflated: !!useZip }; }
  function parseQrText(text) {
    const m = String(text || '').trim().match(/^BF1:([0-9A-F]{6}):(\d+)\/(\d+):([0-9A-Z $%*+\-./:]+)$/);
    if (!m) return null;
    return { id: m[1], index: +m[2], total: +m[3], chunk: m[4] }; }
  async function qrTextsToCore(texts) {
    const parts = texts.map(parseQrText).filter(Boolean);
    if (!parts.length) throw new Error('no BF1 brain QR found');
    const id = parts[0].id, total = parts[0].total;
    const byIndex = new Map();
    for (const p of parts) if (p.id === id && p.total === total) byIndex.set(p.index, p.chunk);
    if (byIndex.size < total)
      throw new Error('brain QR sequence incomplete: have ' + byIndex.size + '/' + total +
        ' parts (scan the rest)');
    let body = ''; for (let i = 1; i <= total; i++) body += byIndex.get(i);
    const flag = body[0], bytes = b45decode(body.slice(1));
    const json = flag === 'D' ? unutf8(await inflate(bytes)) : unutf8(bytes);
    if (crcHex(utf8(json)).slice(0, 6).toUpperCase() !== id)
      throw new Error('brain QR checksum mismatch — rescan it');
    return validateCore(JSON.parse(json)); }

  /* ---------------- full picture payload ---------------- */
  async function buildPayload(brainOrState, opts) {
    opts = opts || {};
    const S = stateOf(brainOrState);
    const source = opts.engineSource ? String(opts.engineSource) : '';
    if (source.length > MAX_SOURCE) throw new Error('engine source too large for a picture');
    return { kind: 'brain-picture', v: 1, name: str(opts.name || S.name || 'fragment', 48),
      created: new Date().toISOString(),
      engine: { file: 'brain-fragment.js', version: opts.engineVersion || null,
        bytes: utf8(source).length, crc: source ? crcHex(utf8(source)) : null,
        sha256: source ? await sha256Hex(source) : null, source },
      brain: { kind: 'brain-fragment', version: 1, savedAt: new Date().toISOString(), state: S },
      config: opts.config || {}, core: coreFromBrain(S) }; }
  function scanSource(source) {  // honest red-flag scan for CLI install consent
    const flags = [];
    const checks = [[/\beval\s*\(/, 'eval()'], [/new\s+Function/, 'new Function'],
      [/\bfetch\s*\(|XMLHttpRequest|WebSocket/, 'network access'],
      [/document\.cookie/, 'cookie access'], [/localStorage/, 'localStorage (brain persistence — expected)'],
      [/importScripts|require\s*\(/, 'loads other code'],
      [/atob\s*\(/, 'base64 decoding (could hide code)']];
    for (const [re, label] of checks) if (re.test(source || '')) flags.push(label);
    return flags; }
  async function validatePayload(p) {
    if (!p || p.kind !== 'brain-picture' || p.v !== 1) throw new Error('not a brain picture');
    if (!p.brain || p.brain.kind !== 'brain-fragment' || !p.brain.state || p.brain.state.v !== 1)
      throw new Error('brain picture has no valid brain state');
    const source = p.engine && p.engine.source ? String(p.engine.source) : '';
    if (source.length > MAX_SOURCE) throw new Error('engine source in picture is too large');
    let engineOk = null;
    if (source) { engineOk = crcHex(utf8(source)) === (p.engine && p.engine.crc);
      if (!engineOk) throw new Error('engine checksum mismatch — picture is corrupted or tampered'); }
    const S = p.brain.state;
    if ((S.memories || []).length > 400 || (S.episodes || []).length > 600)
      throw new Error('brain state in picture is implausibly large');
    return { name: str(p.name, 48), created: str(p.created, 40),
      engineBytes: utf8(source).length, engineCrc: p.engine && p.engine.crc,
      engineSha256: p.engine && p.engine.sha256, engineVersion: p.engine && p.engine.version,
      sourceFlags: scanSource(source), core: validateCore(p.core || coreFromBrain(S)),
      builds: Math.round(num(S.builds, 0, 0, 999999)),
      memories: (S.memories || []).length }; }

  /* ---------------- PNG metadata carrier ---------------- */
  const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  function isPng(b) { return b.length > 8 && PNG_SIG.every((v, i) => b[i] === v); }
  function pngChunks(b) { const chunks = []; let off = 8;
    while (off + 12 <= b.length) {
      const len = (b[off] << 24 | b[off + 1] << 16 | b[off + 2] << 8 | b[off + 3]) >>> 0;
      const type = unutf8(b.subarray(off + 4, off + 8));
      if (off + 12 + len > b.length) break;
      chunks.push({ type, start: off, data: b.subarray(off + 8, off + 8 + len),
        end: off + 12 + len });
      off += 12 + len; if (type === 'IEND') break; }
    return chunks; }
  function makeChunk(type, data) { const out = new Uint8Array(12 + data.length);
    const len = data.length;
    out[0] = len >>> 24; out[1] = len >>> 16; out[2] = len >>> 8; out[3] = len;
    out.set(utf8(type), 4); out.set(data, 8);
    const crc = crc32(out.subarray(4, 8 + len));
    out[8 + len] = crc >>> 24; out[9 + len] = crc >>> 16;
    out[10 + len] = crc >>> 8; out[11 + len] = crc; return out; }
  function embedPayloadInPng(pngBytes, payload) {
    if (!isPng(pngBytes)) throw new Error('not a PNG');
    const text = b64encode(utf8(JSON.stringify(payload)));
    if (text.length > MAX_PAYLOAD) throw new Error('payload too large for picture metadata');
    const chunk = makeChunk('tEXt', utf8(PNG_KEYWORD + '\0' + text));
    const kept = [pngBytes.subarray(0, 8)];
    for (const c of pngChunks(pngBytes)) {
      if (c.type === 'IEND') { kept.push(chunk); }
      if (c.type === 'tEXt' && unutf8(c.data.subarray(0, PNG_KEYWORD.length)) === PNG_KEYWORD)
        continue; // replace old brain
      kept.push(pngBytes.subarray(c.start, c.end)); }
    const total = kept.reduce((a, x) => a + x.length, 0);
    const out = new Uint8Array(total); let off = 0;
    for (const part of kept) { out.set(part, off); off += part.length; }
    return out; }
  function extractPayloadFromPng(pngBytes) {
    if (!isPng(pngBytes)) return null;
    for (const c of pngChunks(pngBytes)) {
      if (c.type !== 'tEXt' && c.type !== 'iTXt') continue;
      const nul = c.data.indexOf(0); if (nul < 0) continue;
      if (unutf8(c.data.subarray(0, nul)) !== PNG_KEYWORD) continue;
      const text = unutf8(c.data.subarray(nul + 1));
      const payload = JSON.parse(unutf8(b64decode(text)));
      if (!payload || payload.kind !== 'brain-picture') return null;
      return payload; }
    return null; }

  /* minimal PNG encoder (RGBA) for the Node CLI card; browser uses canvas */
  function encodePngRGBA(width, height, rgba) {
    const z = nodeZlib(); if (!z) throw new Error('PNG encode needs Node zlib or canvas');
    const ihdr = new Uint8Array(13);
    ihdr[0] = width >>> 24; ihdr[1] = width >>> 16; ihdr[2] = width >>> 8; ihdr[3] = width;
    ihdr[4] = height >>> 24; ihdr[5] = height >>> 16; ihdr[6] = height >>> 8; ihdr[7] = height;
    ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
    const raw = new Uint8Array(height * (1 + width * 4));
    for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4),
      y * (1 + width * 4) + 1);
    const parts = [new Uint8Array(PNG_SIG), makeChunk('IHDR', ihdr),
      makeChunk('IDAT', new Uint8Array(z.deflateSync(raw, { level: 9 }))),
      makeChunk('IEND', new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; } return out; }

  /* ---------------- QR drawing (vendored qrcode-generator, MIT) ---------------- */
  function qrLib() { if (root.qrcode) return root.qrcode;
    if (typeof qrcode !== 'undefined') return qrcode; // embedded/script-tag vendor
    try { return typeof require !== 'undefined' ? require('./qrcode-vendor.js') : null; }
    catch (e) { return null; } }
  function qrMatrix(text) { const qrcode = qrLib();
    if (!qrcode) throw new Error('QR encoder not loaded (qrcode-vendor.js)');
    for (const ec of ['M', 'L']) for (let type = 1; type <= 40; type++) {
      try { const qr = qrcode(type, ec); qr.addData(text, 'Alphanumeric'); qr.make();
        const n = qr.getModuleCount(), rows = [];
        for (let y = 0; y < n; y++) { let row = '';
          for (let x = 0; x < n; x++) row += qr.isDark(y, x) ? '1' : '0'; rows.push(row); }
        return { rows, modules: n, typeNumber: type, errorCorrection: ec }; }
      catch (e) { /* too small, grow */ } }
    throw new Error('text too large for one QR code (' + text.length + ' chars)'); }

  /* ---------------- card drawing ---------------- */
  function drawCardCanvas(canvas, opts) {  // browser: pretty shareable card
    const { name, stats, qrTexts, core } = opts;
    const W = 1080, H = 1350; canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b0e1a'); grad.addColorStop(.6, '#141a38'); grad.addColorStop(1, '#1d1440');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,255,255,' + (.15 + Math.random() * .5) + ')';
      g.beginPath(); g.arc(Math.random() * W, Math.random() * H * .7, Math.random() * 2 + .6, 0, 7); g.fill(); }
    // monolith with amber brain glow
    const mx = W / 2 - 130, my = 150, mw = 260, mh = 430;
    const glow = g.createRadialGradient(W / 2, my + 150, 10, W / 2, my + 150, 300);
    glow.addColorStop(0, 'rgba(255,170,40,.55)'); glow.addColorStop(1, 'rgba(255,170,40,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, 760);
    g.fillStyle = '#232733'; g.strokeStyle = '#4a5165'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(mx, my, mw, mh, 26); g.fill(); g.stroke();
    g.fillStyle = '#ffb02e'; g.shadowColor = '#ff9f1a'; g.shadowBlur = 46;
    g.beginPath(); g.roundRect(W / 2 - 15, my + 62, 30, 190, 15); g.fill();
    g.beginPath(); g.arc(W / 2, my + 330, 42, 0, 7); g.fill(); g.shadowBlur = 0;
    // Feer the blue cube, sitting by the monolith
    g.save(); g.translate(W / 2 + 215, my + mh - 58); g.rotate(-.12);
    g.fillStyle = '#2e86de'; g.fillRect(-46, -46, 92, 92);
    g.fillStyle = '#54a8f5'; g.fillRect(-46, -46, 92, 26);
    g.fillStyle = '#0b0e1a'; g.fillRect(-26, -8, 13, 13); g.fillRect(14, -8, 13, 13);
    g.fillRect(-14, 18, 30, 7); g.restore();
    g.textAlign = 'center'; g.fillStyle = '#ffb02e';
    g.font = '900 64px system-ui,sans-serif'; g.fillText('BRAIN FRAGMENT', W / 2, 700);
    g.fillStyle = '#fff'; g.font = '700 44px system-ui,sans-serif';
    g.fillText(str(name, 30), W / 2, 762);
    g.fillStyle = 'rgba(255,255,255,.82)'; g.font = '400 31px system-ui,sans-serif';
    g.fillText(stats || '', W / 2, 812);
    // QR core(s) on a white plate
    const qrs = (qrTexts || []).slice(0, 4).map(t => { try { return qrMatrix(t); } catch (e) { return null; } })
      .filter(Boolean);
    if (qrs.length) { const plate = qrs.length > 1 ? 250 : 360;
      const totalW = qrs.length * plate + (qrs.length - 1) * 26;
      qrs.forEach((qr, qi) => { const x0 = W / 2 - totalW / 2 + qi * (plate + 26), y0 = 852;
        g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x0, y0, plate, plate, 18); g.fill();
        const quiet = 4, cell = plate / (qr.modules + quiet * 2); g.fillStyle = '#111';
        qr.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++)
          if (row[x] === '1') g.fillRect(x0 + (x + quiet) * cell, y0 + (y + quiet) * cell,
            Math.ceil(cell), Math.ceil(cell)); }); });
      g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '400 27px system-ui,sans-serif';
      g.fillText(qrs.length > 1 ? 'scan all ' + qrs.length + ' QRs = my grown core'
        : 'scan the QR = my grown core (works from a screenshot)', W / 2, 852 + plate + 46); }
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '400 26px system-ui,sans-serif';
    g.fillText('full brain + engine hidden in this picture file · no API key', W / 2, H - 42);
    return canvas; }

  async function makeCardPNG(brainOrState, opts) {  // browser -> Uint8Array PNG
    opts = opts || {};
    const payload = await buildPayload(brainOrState, opts);
    const qr = await coreToQrTexts(brainOrState, opts);
    const S = stateOf(brainOrState);
    const canvas = opts.canvas || document.createElement('canvas');
    drawCardCanvas(canvas, { name: payload.name, qrTexts: qr.texts, core: qr.core,
      stats: (S.builds || 0) + ' builds · ' + (S.memories || []).length + ' memories · ' +
        (S.ratings || 0) + ' ratings · sleeps ' + (S.sleeps || 0) });
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const png = new Uint8Array(await blob.arrayBuffer());
    return { png: embedPayloadInPng(png, payload), payload, qr }; }

  /* import: validate, ask consent (opts.confirm(info)->bool), activate data only */
  async function importPictureBytes(bytes, brain, opts) {
    opts = opts || {};
    const payload = extractPayloadFromPng(bytes);
    if (!payload) throw new Error('no brain hidden in this picture (metadata stripped? ' +
      'try scanning the QR on it instead)');
    const info = await validatePayload(payload);
    info.placement = 'memories + taste + skills -> built-in Brain Fragment engine ' +
      '(picture code is NOT run)';
    if (opts.confirm && !(await opts.confirm(info)))
      return { installed: false, info, reason: 'declined' };
    brain.importBrain(payload.brain);
    if (opts.seedText) brain.seedFromText(opts.seedText, 'project files');
    if (opts.seedWorld) brain.seedFromWorld(opts.seedWorld);
    brain.save();
    return { installed: true, info }; }
  async function importQrTexts(texts, brain, opts) {
    opts = opts || {};
    const core = await qrTextsToCore(texts);
    const info = { name: core.n, builds: core.b, memories: core.m.length,
      placement: 'QR core (taste/memories/skills) -> built-in Brain Fragment engine' };
    if (opts.confirm && !(await opts.confirm(info)))
      return { installed: false, info, reason: 'declined' };
    applyCore(brain, core);
    if (opts.seedText) brain.seedFromText(opts.seedText, 'project files');
    if (opts.seedWorld) brain.seedFromWorld(opts.seedWorld);
    brain.save();
    return { installed: true, info, core }; }

  const api = { VERSION, PNG_KEYWORD, coreFromBrain, validateCore, applyCore,
    coreToQrTexts, parseQrText, qrTextsToCore, buildPayload, validatePayload,
    scanSource, isPng, embedPayloadInPng, extractPayloadFromPng, encodePngRGBA,
    qrMatrix, drawCardCanvas, makeCardPNG, importPictureBytes, importQrTexts,
    crc32, crcHex, b45encode, b45decode, b64encode, b64decode, sha256Hex };

  /* ================= Node CLI: place fragments into any project ================= */
  if (typeof module !== 'undefined' && typeof require !== 'undefined' &&
      typeof process !== 'undefined' && require.main === module) {
    const fs = require('fs'), path = require('path');
    const die = m => { console.error('🔴 ' + m); process.exit(1); };
    const readBrainJson = f => { const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      return j.kind === 'brain-fragment' ? j : { kind: 'brain-fragment', version: 1, state: j }; };
    const enginePath = () => { for (const p of [path.join(__dirname, 'brain-fragment.js'),
        path.join(process.cwd(), 'brain-fragment.js')]) if (fs.existsSync(p)) return p; return null; };
    /* tiny 5x7 font card for CLI (browser card is the pretty one) */
    const FONT = { A:'01110 10001 10001 11111 10001 10001 10001',B:'11110 10001 10001 11110 10001 10001 11110',
      C:'01110 10001 10000 10000 10000 10001 01110',D:'11100 10010 10001 10001 10001 10010 11100',
      E:'11111 10000 10000 11110 10000 10000 11111',F:'11111 10000 10000 11110 10000 10000 10000',
      G:'01110 10001 10000 10111 10001 10001 01111',H:'10001 10001 10001 11111 10001 10001 10001',
      Q:'01110 10001 10001 10001 10101 10010 01101',J:'00111 00010 00010 00010 00010 10010 01100',X:'10001 01010 00100 00100 00100 01010 10001',Z:'11111 00001 00010 00100 01000 10000 11111',I:'01110 00100 00100 00100 00100 00100 01110',K:'10001 10010 10100 11000 10100 10010 10001',
      L:'10000 10000 10000 10000 10000 10000 11111',M:'10001 11011 10101 10101 10001 10001 10001',
      N:'10001 11001 10101 10011 10001 10001 10001',O:'01110 10001 10001 10001 10001 10001 01110',
      P:'11110 10001 10001 11110 10000 10000 10000',R:'11110 10001 10001 11110 10100 10010 10001',
      S:'01111 10000 10000 01110 00001 00001 11110',T:'11111 00100 00100 00100 00100 00100 00100',
      U:'10001 10001 10001 10001 10001 10001 01110',V:'10001 10001 10001 10001 10001 01010 00100',
      W:'10001 10001 10001 10101 10101 10101 01010',Y:'10001 10001 01010 00100 00100 00100 00100',
      '0':'01110 10001 10011 10101 11001 10001 01110','1':'00100 01100 00100 00100 00100 00100 01110',
      '2':'01110 10001 00001 00010 00100 01000 11111','3':'11111 00010 00100 00010 00001 10001 01110',
      '4':'00010 00110 01010 10010 11111 00010 00010','5':'11111 10000 11110 00001 00001 10001 01110',
      '6':'00110 01000 10000 11110 10001 10001 01110','7':'11111 00001 00010 00100 01000 01000 01000',
      '8':'01110 10001 10001 01110 10001 10001 01110','9':'01110 10001 10001 01111 00001 00010 01100',
      ' ':'00000 00000 00000 00000 00000 00000 00000','-':'00000 00000 00000 01110 00000 00000 00000',
      '.':'00000 00000 00000 00000 00000 01100 01100','/':'00001 00010 00010 00100 01000 01000 10000',
      ':':'00000 01100 01100 00000 01100 01100 00000','+':'00000 00100 00100 01110 00100 00100 00000','=':'00000 00000 01110 00000 01110 00000 00000' };
    function cliCardPng(name, stats, qrTexts) {
      const W = 900, H = 1125, rgba = new Uint8Array(W * H * 4);
      const px = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return;
        const i = (y * W + x) * 4; rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255; };
      const rect = (x, y, w, h, c) => { for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) px(i, j, c[0], c[1], c[2]); };
      for (let y = 0; y < H; y++) { const t = y / H;
        rect(0, y, W, 1, [11 + t * 18, 14 + t * 12, 26 + t * 38].map(Math.round)); }
      rect(W / 2 - 110, 110, 220, 360, [35, 39, 51]);           // monolith
      rect(W / 2 - 13, 165, 26, 160, [255, 176, 46]);            // amber slit
      for (let dy = -38; dy < 38; dy++) for (let dx = -38; dx < 38; dx++)
        if (dx * dx + dy * dy < 38 * 38) px(W / 2 + dx, 395 + dy, 255, 176, 46);
      rect(W / 2 + 150, 392, 78, 78, [46, 134, 222]);            // Feer cube
      rect(W / 2 + 168, 420, 11, 11, [11, 14, 26]); rect(W / 2 + 198, 420, 11, 11, [11, 14, 26]);
      const text = (s, cx, y, scale, c) => { s = String(s).toUpperCase();
        let x = cx - (s.length * 6 * scale) / 2;
        for (const ch of s) { const glyph = (FONT[ch] || FONT[' ']).split(' ');
          glyph.forEach((row, gy) => { for (let gx = 0; gx < 5; gx++)
            if (row[gx] === '1') rect(Math.round(x + gx * scale), y + gy * scale, scale, scale, c); });
          x += 6 * scale; } };
      text('BRAIN FRAGMENT', W / 2, 520, 7, [255, 176, 46]);
      text(name.slice(0, 24), W / 2, 600, 5, [255, 255, 255]);
      text(stats.slice(0, 44), W / 2, 655, 3, [200, 205, 225]);
      const qrs = qrTexts.slice(0, 4).map(t => qrMatrix(t));
      const plate = qrs.length > 1 ? 205 : 300;
      const totalW = qrs.length * plate + (qrs.length - 1) * 22;
      qrs.forEach((qr, qi) => { const x0 = Math.round(W / 2 - totalW / 2 + qi * (plate + 22)), y0 = 715;
        rect(x0, y0, plate, plate, [255, 255, 255]);
        const quiet = 4, cell = plate / (qr.modules + quiet * 2);
        qr.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++)
          if (row[x] === '1') rect(Math.round(x0 + (x + quiet) * cell),
            Math.round(y0 + (y + quiet) * cell), Math.ceil(cell), Math.ceil(cell), [17, 17, 17]); }); });
      text('SCAN QR = GROWN CORE', W / 2, 715 + plate + 24, 3, [190, 196, 220]);
      text('FULL BRAIN IN PICTURE FILE - NO API KEY', W / 2, H - 52, 3, [150, 156, 180]);
      return encodePngRGBA(W, H, rgba); }
    (async () => {
      const [cmd, a, b, ...rest] = process.argv.slice(2);
      const flags = new Set(rest.concat([a, b]).filter(x => x && x.startsWith('--')));
      if (cmd === 'make') {
        if (!a || !b) die('usage: node brain-picture.js make <brain.json> <card.png> [--name X]');
        const brainJson = readBrainJson(a);
        const ep = enginePath();
        const source = ep ? fs.readFileSync(ep, 'utf8') : '';
        const nameIdx = process.argv.indexOf('--name');
        const payload = await buildPayload(brainJson, { engineSource: source,
          name: nameIdx > 0 ? process.argv[nameIdx + 1] : undefined });
        const qr = await coreToQrTexts(brainJson);
        const S = brainJson.state;
        const png = cliCardPng(payload.name,
          (S.builds || 0) + ' BUILDS / ' + (S.memories || []).length + ' MEMORIES', qr.texts);
        fs.writeFileSync(b, embedPayloadInPng(png, payload));
        console.log('🖼️🧠 wrote ' + b + ' (' + fs.statSync(b).size + ' bytes)');
        console.log('   full brain+engine in PNG metadata; QR core: ' + qr.texts.length +
          ' QR(s), core JSON ' + qr.jsonBytes + 'B -> packed ' + qr.packedBytes + 'B' +
          (qr.deflated ? ' (deflated)' : '') + ', QR text ' + qr.texts.map(t => t.length).join('+') + ' chars');
      } else if (cmd === 'inspect') {
        if (!a) die('usage: node brain-picture.js inspect <card.png>');
        const payload = extractPayloadFromPng(new Uint8Array(fs.readFileSync(a)));
        if (!payload) die('no brain hidden in this picture (metadata stripped? scan its QR instead)');
        const info = await validatePayload(payload);
        console.log(JSON.stringify(info, null, 2));
        console.log('⚠️  picture code is never auto-run. install writes files only, with your consent.');
      } else if (cmd === 'core') {
        if (!a) die('usage: node brain-picture.js core <brain.json>');
        const qr = await coreToQrTexts(readBrainJson(a));
        console.log('core JSON ' + qr.jsonBytes + 'B -> packed ' + qr.packedBytes + 'B, ' +
          qr.texts.length + ' QR(s) (QR max ~2953B; full engine is ~22KB and can never fit one QR)');
        qr.texts.forEach(t => console.log(t));
      } else if (cmd === 'install') {
        if (!a || !b) die('usage: node brain-picture.js install <card.png> <projectDir> [--yes] [--force]');
        const payload = extractPayloadFromPng(new Uint8Array(fs.readFileSync(a)));
        if (!payload) die('no brain hidden in this picture (metadata stripped? scan its QR in the game)');
        const info = await validatePayload(payload);
        const source = payload.engine.source || '';
        const local = enginePath();
        const localSha = local ? await sha256Hex(fs.readFileSync(local, 'utf8')) : null;
        const known = source && localSha && info.engineSha256 === localSha;
        console.log('🧠 "' + info.name + '" — ' + info.builds + ' builds, ' + info.memories +
          ' memories, engine ' + info.engineBytes + 'B sha256 ' +
          String(info.engineSha256 || 'none').slice(0, 16) + '… ' +
          (known ? '(matches the trusted local brain-fragment.js)' : '(UNKNOWN code — not the local engine)'));
        if (info.sourceFlags.length) console.log('⚠️  engine source uses: ' + info.sourceFlags.join(', '));
        if (source && !known && !flags.has('--yes'))
          die('refusing to write unknown code without --yes. Inspect it first: ' +
            'node brain-picture.js inspect ' + a);
        fs.mkdirSync(b, { recursive: true });
        const write = (file, content) => { const p = path.join(b, file);
          if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') !== content && !flags.has('--force'))
            die(p + ' exists and differs — rerun with --force to overwrite');
          fs.writeFileSync(p, content); console.log('   placed ' + p); };
        if (source) write('brain-fragment.js', source);
        write('brain.json', JSON.stringify(payload.brain, null, 2));
        write('brain-snippet.html',
          '<!-- Brain Fragment: drop these files next to your page, seed it with\n' +
          '     your project, and it learns from play. No API key, no local model. -->\n' +
          '<script src="brain-fragment.js"></script>\n<script>\n' +
          '  const brain = BrainFragment.createBrain({ name: ' +
          JSON.stringify(info.name) + ' });\n' +
          '  fetch("brain.json").then(r => r.json()).then(j => brain.importBrain(j));\n' +
          '  // brain.seedFromText(readmeText, "README.md");  // project files = memory\n' +
          '  // brain.observe({type:"build",kind:"house"}); brain.feedback(true,{kind:"house"});\n' +
          '  // brain.styleFor("house"); brain.choose(["house","castle"]); brain.sleep();\n' +
          '</script>\n');
        write('BRAIN-README.md',
          '# 🧠 Brain Fragment — installed from a picture\n\n' +
          'Brain **' + info.name + '** (' + info.builds + ' builds, ' + info.memories +
          ' memories) was placed here from a Brain Picture. It is the project\'s ' +
          'learning brain engine: seeded from project files, growing from play, ' +
          'no API key or local model.\n\n' +
          '- `brain-fragment.js` — the engine (one file, zero deps)\n' +
          '- `brain.json` — this brain\'s grown memories/taste/skills\n' +
          '- `brain-snippet.html` — drop-in wiring example\n\n' +
          'Safety: the picture was data, not auto-run code. Only install brain ' +
          'pictures from people you trust; unknown engine code needs `--yes`.\n');
        console.log('✅ brain placed in ' + b + ' — open brain-snippet.html wiring and it wakes up remembering.');
      } else {
        console.log('🖼️🧠 Brain Picture v' + VERSION + '\n' +
          '  make    <brain.json> <card.png> [--name X]   picture + QR card\n' +
          '  inspect <card.png>                           validate, show hashes/flags\n' +
          '  install <card.png> <projectDir> [--yes] [--force]\n' +
          '                                               place brain files into a project\n' +
          '  core    <brain.json>                         QR core text + honest sizes');
      }
    })().catch(e => die(e.message || e));
  }
  return api;
});
