/* ============================================================================
   🧠 BRAIN FRAGMENT — a tiny learning brain you copy into a project.
   ----------------------------------------------------------------------------
   David's idea: drop this one file into a game/project, feed it the project's
   files/templates as seed memories, then let it GROW inside the project from
   what the player does — builds, ratings, corrections, habits. No API key,
   no local LLM, no server. It is NOT book-smart like an LLM: it can't chat
   or invent from nothing. What it CAN do is remember, prefer, predict,
   avoid what failed, get curious, level up skills, and sleep-consolidate —
   so the project slowly starts acting like it has its own little brain.

   Copy it anywhere:
     Browser:  <script src="brain-fragment.js"></script>
               const brain = BrainFragment.createBrain({name:'my-game'});
     Module:   import './brain-fragment.js';  // sets globalThis.BrainFragment
     Node:     const {createBrain} = require('./brain-fragment.js');

   Feed it, then ask it:
     brain.seedFromText(readmeText, 'README.md');     // project files = memory
     brain.seedFromWorld(worldObjects);               // templates/world = memory
     brain.observe({type:'build', kind:'house', color:'#8e44ad', scale:1.2});
     brain.feedback(true, {kind:'house'});            // 👍 / 👎
     brain.correct('scale-up');                       // "too small"
     brain.styleFor('house');   // -> {scale, detail, color, why}
     brain.choose(['house','castle','parkour']);      // curiosity + taste
     brain.predict();           // what will the player ask for next?
     brain.sleep();             // consolidate memories, dream a suggestion
     brain.exportBrain();       // JSON file — move the brain to another copy
     brain.importBrain(json);
   ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrainFragment = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const now = () => Date.now();
  const KNOWN_KINDS = ['house','treehouse','car','parkour','castle','tower','bridge','stairs',
    'pyramid','rocket','ufo','boat','racetrack','city','maze','dragon','robot','mountain',
    'enemy','world','ai-design'];
  const KNOWN_THEMES = ['candy','space','lava','forest','ocean','castle'];
  const KNOWN_SHAPES = ['box','sphere','cone','cylinder','torus','crystal','tree','ramp',
    'bounce','lava','gem','portal','enemy','pillar','ring','wedge'];
  const SKILLS = ['building','exploring','combat','curiosity','social'];

  function freshState(name) {
    return {
      v: 1, name: name || 'fragment', born: now(), sessions: 0, lastSeen: now(),
      prefs: { scale: 1, detail: 1, color: null },       // {name,hex} | null
      aff: { kinds: {}, colors: {}, shapes: {}, themes: {} }, // key -> {s:score -1..1, n:count, last}
      skills: Object.fromEntries(SKILLS.map(k => [k, { xp: 0, level: 1 }])),
      memories: [],        // {text, kind, w:weight, at}  long-term, consolidated
      episodes: [],        // recent raw events, capped, folded into memories on sleep
      notes: [], builds: 0, ratings: 0, explored: 0,
      transitions: {}, lastKind: null,                   // prediction: kind -> {nextKind: count}
      pred: { made: 0, hit: 0 },
      player: { places: 0, deletes: 0, jumps: 0, gems: 0, bumps: 0, escapes: 0, commands: 0 },
      enemy: { bumps: 0, escapes: 0, jumpDodges: 0 },
      sleeps: 0, seeded: false,
    };
  }

  function createBrain(opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    const key = opts.storageKey || ('brain-fragment-' + (opts.name || 'fragment'));
    let storage = opts.storage || null;
    if (!storage) {
      try { if (typeof localStorage !== 'undefined') storage = {
        get: () => localStorage.getItem(key), set: v => localStorage.setItem(key, v) }; } catch (e) {}
    }
    let S = freshState(opts.name);
    let loaded = false;
    if (storage) {
      try { const raw = storage.get(); if (raw) { const p = JSON.parse(raw);
        if (p && p.v === 1) { S = Object.assign(freshState(opts.name), p); loaded = true; } } } catch (e) {}
    }
    // migrate the old vibe-learn-v1 taste memory, if the host hands it over
    if (!loaded && opts.legacy) {
      const L = opts.legacy;
      if (L.prefs) S.prefs = Object.assign(S.prefs, L.prefs);
      for (const [k, n] of Object.entries(L.likes || {})) bump('kinds', k, Math.min(.8, .25 * n), n);
      for (const [k, n] of Object.entries(L.dislikes || {})) bump('kinds', k, -Math.min(.8, .25 * n), n);
      S.notes = (L.notes || []).slice(-24); S.builds = L.builds || 0; S.ratings = L.ratings || 0;
      remember('I grew from the old taste memory (' + S.builds + ' builds before me).', 'origin', .8);
    }
    S.sessions++; S.lastSeen = now();

    function save() {
      S.lastSeen = now();
      if (storage) { try { storage.set(JSON.stringify(S)); } catch (e) {} }
      if (opts.onChange) { try { opts.onChange(api); } catch (e) {} }
    }
    function bump(group, k, delta, count) {
      if (!k) return null;
      const a = S.aff[group][k] || (S.aff[group][k] = { s: 0, n: 0, last: 0 });
      // bounded learning: big steps when young/unsure, small steps when sure
      a.s = clamp(a.s + delta * (1 - Math.abs(a.s) * .65), -1, 1);
      a.n += (count || 1); a.last = now();
      return a;
    }
    function affinity(group, k) { const a = S.aff[group] && S.aff[group][k]; return a ? a.s : 0; }
    function confidence(group, k) { const a = S.aff[group] && S.aff[group][k];
      return a ? a.n / (a.n + 3) : 0; }
    function remember(text, kind, w) {
      text = String(text).slice(0, 160);
      const old = S.memories.find(m => m.text === text);
      if (old) { old.w = clamp(old.w + .15, 0, 1); old.at = now(); return old; }
      const m = { text, kind: kind || 'note', w: w == null ? .5 : w, at: now() };
      S.memories.push(m);
      if (S.memories.length > 80) { // forget the faintest first, like a real brain
        S.memories.sort((a, b) => (a.w - b.w) || (a.at - b.at));
        S.memories = S.memories.slice(S.memories.length - 80);
      }
      return m;
    }
    function note(t) { S.notes.push(String(t).slice(0, 120)); S.notes = S.notes.slice(-24); }
    function xp(skill, amount) {
      const sk = S.skills[skill]; if (!sk) return;
      sk.xp += amount;
      const lvl = Math.floor(Math.sqrt(sk.xp / 10)) + 1;
      if (lvl > sk.level) { sk.level = lvl; remember('My ' + skill + ' skill reached level ' + lvl + '.', 'skill', .7); }
    }
    function episode(ev) {
      S.episodes.push(Object.assign({ at: now() }, ev));
      if (S.episodes.length > 120) S.episodes = S.episodes.slice(-120);
    }

    const api = {
      get state() { return S; },
      get loaded() { return loaded; },

      /* ---- seeding: project files/templates become memory parts ---- */
      seed(memories) {
        for (const m of memories || []) remember(m.text || m, m.kind || 'seed', m.w == null ? .6 : m.w);
        S.seeded = true; save(); return api;
      },
      seedFromText(text, source) {
        const t = String(text || '').toLowerCase();
        const found = [];
        for (const k of KNOWN_KINDS) if (t.includes(k)) { bump('kinds', k, .04); found.push(k); }
        for (const th of KNOWN_THEMES) if (t.includes(th)) bump('themes', th, .04);
        remember('Seeded from ' + (source || 'project files') + ': I know about ' +
          (found.slice(0, 8).join(', ') || 'this project') + '.', 'seed', .65);
        S.seeded = true; save(); return found;
      },
      seedFromWorld(objects) {
        const shapes = {}, colors = {};
        for (const o of objects || []) {
          if (o.shape) shapes[o.shape] = (shapes[o.shape] || 0) + 1;
          if (o.color) colors[o.color] = (colors[o.color] || 0) + 1;
        }
        const top = Object.entries(shapes).sort((a, b) => b[1] - a[1]).slice(0, 4);
        for (const [sh, n] of top) bump('shapes', sh, Math.min(.12, .02 * n));
        if (top.length) remember('The starting world is made of ' +
          top.map(([sh, n]) => n + ' ' + sh + 's').join(', ') + '.', 'seed', .55);
        S.seeded = true; save(); return top;
      },

      /* ---- observing: everything the player/world does teaches it ---- */
      observe(ev) {
        if (!ev || !ev.type) return api;
        episode(ev);
        if (ev.type === 'build') {
          S.builds++; xp('building', 3);
          if (ev.kind) { bump('kinds', ev.kind, .05); api._transition(ev.kind); }
          if (ev.color) bump('colors', ev.color, .03);
          if (ev.theme) bump('themes', ev.theme, .05);
        } else if (ev.type === 'place') {
          S.player.places++; xp('building', 1);
          if (ev.shape) bump('shapes', ev.shape, .06);
          if (ev.color) bump('colors', ev.color, .05);
        } else if (ev.type === 'delete') {
          S.player.deletes++;
          if (ev.shape) bump('shapes', ev.shape, -.08); // deleted = probably not loved
        } else if (ev.type === 'command') {
          S.player.commands++; xp('social', 1);
          if (ev.kind) api._transition(ev.kind);
        } else if (ev.type === 'template') {
          xp('exploring', 2); if (ev.theme) bump('themes', ev.theme, .12);
        } else if (ev.type === 'gem') { S.player.gems++; xp('exploring', 1); }
        else if (ev.type === 'jump') { S.player.jumps++; }
        else if (ev.type === 'enemy') { api.observeEnemy(ev.result); }
        save(); return api;
      },
      _transition(kind) {
        if (S.lastKind && S.lastKind !== kind) {
          const row = S.transitions[S.lastKind] || (S.transitions[S.lastKind] = {});
          row[kind] = (row[kind] || 0) + 1;
        }
        // score the prediction we made before this arrived
        const p = api._pendingPred;
        if (p) { S.pred.made++; if (p.kind === kind) S.pred.hit++; api._pendingPred = null; }
        S.lastKind = kind;
      },

      /* ---- feedback + corrections: the strongest teacher ---- */
      feedback(good, ctx) {
        ctx = ctx || {}; S.ratings++;
        const kind = ctx.kind || S.lastKind || 'build';
        bump('kinds', kind, good ? .38 : -.42);
        if (ctx.color) bump('colors', ctx.color, good ? .2 : -.18);
        if (ctx.theme) bump('themes', ctx.theme, good ? .2 : -.18);
        if (good) {
          if (ctx.scale) S.prefs.scale = clamp(S.prefs.scale * .7 + ctx.scale * .3, .55, 1.8);
          if (ctx.detail != null) S.prefs.detail = clamp(Math.round(S.prefs.detail * .6 + ctx.detail * .4), 0, 2);
          remember('They loved the ' + kind + '. More like that.', 'taste', .8);
          note('liked the ' + kind); xp('building', 4);
        } else {
          S.prefs.detail = clamp(S.prefs.detail + (S.prefs.detail < 2 ? 1 : 0), 0, 2);
          remember('The ' + kind + ' flopped. Change it up / add detail / avoid repeats.', 'taste', .8);
          note('disliked the ' + kind + ' — add more detail next time');
        }
        episode({ type: 'feedback', good: !!good, kind });
        save(); return api;
      },
      correct(what, value) {
        if (what === 'scale-up') { S.prefs.scale = clamp(S.prefs.scale * 1.25, .55, 1.8); note('builds were too small'); }
        else if (what === 'scale-down') { S.prefs.scale = clamp(S.prefs.scale * .8, .55, 1.8); note('builds were too big'); }
        else if (what === 'detail-up') { S.prefs.detail = clamp(S.prefs.detail + 1, 0, 2); note('wants more detail'); }
        else if (what === 'detail-down') { S.prefs.detail = clamp(S.prefs.detail - 1, 0, 2); note('wants simpler builds'); }
        else if (what === 'color' && value) {
          S.prefs.color = value; bump('colors', value.hex || value.name, .45);
          note('favourite colour ' + (value.name || value.hex));
          remember((value.name || value.hex) + ' is their colour.', 'taste', .85);
        } else if (what === 'note' && value) { note(value); remember(value, 'note', .6); }
        episode({ type: 'correct', what });
        save(); return api;
      },

      /* ---- using what it learned ---- */
      styleFor(kind) {
        const ka = affinity('kinds', kind);
        const bestColor = Object.entries(S.aff.colors)
          .filter(([, a]) => a.s > .15).sort((a, b) => b[1].s - a[1].s)[0];
        const color = S.prefs.color || (bestColor ? { name: bestColor[0], hex: bestColor[0] } : null);
        const extras = Object.entries(S.aff.shapes)
          .filter(([, a]) => a.s > .25).sort((a, b) => b[1].s - a[1].s)
          .slice(0, 3).map(([sh]) => sh);
        return {
          scale: clamp(S.prefs.scale * (1 + .12 * ka), .5, 2),
          detail: S.prefs.detail,
          color, extras,
          confidence: Math.max(confidence('kinds', kind), S.ratings / (S.ratings + 6)),
          why: (ka > .25 ? 'you liked ' + kind + 's before' :
                ka < -.25 ? 'last ' + kind + ' flopped, so I changed it up' :
                'still learning your taste') +
               (color ? ', leaning ' + (color.name || color.hex) : '') +
               ', size ' + S.prefs.scale.toFixed(2) + '×, detail ' + S.prefs.detail,
        };
      },
      curiosity() { // young brains explore; experienced brains exploit (but never fully)
        return clamp(.38 - Math.min(.3, (S.builds + S.ratings * 2) / 220), .08, .38);
      },
      choose(candidates, opts2) {
        opts2 = opts2 || {};
        const group = opts2.group || 'kinds';
        const scored = (candidates || []).map(c => {
          const a = S.aff[group][c];
          const novelty = a ? 0 : .18;                       // untried = interesting
          const stale = a && now() - a.last > 864e5 ? .06 : 0;
          return { c, score: affinity(group, c) + novelty + stale + rng() * .04,
                   tried: !!a, aff: affinity(group, c) };
        }).sort((x, y) => y.score - x.score);
        if (!scored.length) return null;
        const explore = rng() < (opts2.explore == null ? api.curiosity() : opts2.explore);
        let pick = scored[0];
        if (explore && scored.length > 1) {
          const pool = scored.filter(s => s.aff > -.35);     // curious, not self-destructive
          pick = pool[Math.floor(rng() * pool.length)] || scored[0];
          if (pick.c !== scored[0].c) { S.explored++; xp('curiosity', 3); }
        }
        const why = explore && pick.c !== scored[0].c
          ? 'curiosity — trying ' + pick.c + ' to learn if you like it'
          : pick.aff > .25 ? 'you liked ' + pick.c + ' before'
          : !pick.tried ? 'never tried ' + pick.c + ' yet'
          : 'best guess from what I know';
        save();
        return { choice: pick.c, why, explored: explore, scores: scored };
      },
      predict() {
        const row = S.transitions[S.lastKind];
        let best = null;
        if (row) for (const [k, n] of Object.entries(row))
          if (!best || n > best.n) best = { kind: k, n };
        const total = row ? Object.values(row).reduce((a, b) => a + b, 0) : 0;
        const fav = Object.entries(S.aff.kinds).sort((a, b) => b[1].s - a[1].s)[0];
        const p = best ? { kind: best.kind, confidence: best.n / (total + 2), basis: 'after ' + S.lastKind }
          : fav ? { kind: fav[0], confidence: .3, basis: 'your favourite so far' }
          : { kind: 'house', confidence: .1, basis: 'no data yet — wild guess' };
        api._pendingPred = p;
        return p;
      },
      predictionAccuracy() { return S.pred.made ? S.pred.hit / S.pred.made : null; },

      /* ---- enemies learn too (fair-capped) ---- */
      observeEnemy(result) {
        if (result === 'bump') { S.enemy.bumps++; S.player.bumps++; xp('combat', 2); }
        else if (result === 'escape') { S.enemy.escapes++; S.player.escapes++; xp('combat', 1); }
        else if (result === 'jump-dodge') { S.enemy.jumpDodges++; xp('combat', 2); }
        save(); return api;
      },
      enemyTactics() {
        const e = S.enemy, total = e.bumps + e.escapes + e.jumpDodges;
        const lvl = clamp(Math.floor(total / 6), 0, 5);
        return {
          level: lvl,
          speedMul: 1 + lvl * .09,                                  // max 1.45×
          flank: clamp(e.escapes / (total + 4), 0, .8),             // cut you off if you run
          predictJump: e.jumpDodges >= 3,                           // aim where you'll land
          why: lvl === 0 ? 'enemies are still dumb' :
            'enemies adapted (lvl ' + lvl + '): ' + e.bumps + ' bumps, ' +
            e.escapes + ' escapes, ' + e.jumpDodges + ' jump-dodges learned from',
        };
      },

      /* ---- sleep: consolidate episodes into memory, dream ---- */
      sleep(candidates) {
        const eps = S.episodes; S.episodes = []; S.sleeps++;
        const kinds = {};
        for (const e of eps) if (e.kind) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
        let merged = 0;
        for (const [k, n] of Object.entries(kinds)) {
          remember('We did ' + n + ' ' + k + ' thing' + (n > 1 ? 's' : '') + ' lately.', 'episode', .45);
          merged++;
        }
        // gentle forgetting: stale affinities drift toward neutral, memories fade
        for (const g of Object.values(S.aff)) for (const a of Object.values(g))
          if (now() - a.last > 3 * 864e5) a.s *= .92;
        for (const m of S.memories) m.w = clamp(m.w * .97, .05, 1);
        xp('curiosity', 2);
        const dream = candidates && candidates.length ? api.choose(candidates) : null;
        if (dream) remember('I dreamed about building a ' + dream.choice + '.', 'dream', .5);
        save();
        return { merged, memories: S.memories.length, sleeps: S.sleeps, dream };
      },

      personality() {
        const a = k => affinity('kinds', k);
        const traits = [];
        if (a('parkour') > .2 || a('enemy') > .2) traits.push('bold');
        if (a('house') > .2 || a('treehouse') > .2) traits.push('cozy');
        if (Object.keys(S.aff.colors).length >= 4) traits.push('colorful');
        if (S.explored >= 3) traits.push('curious');
        if (S.builds >= 15) traits.push('builder');
        if (!traits.length) traits.push(S.builds < 3 ? 'newborn' : 'still figuring itself out');
        return traits;
      },
      topAffinities(group, n) {
        return Object.entries(S.aff[group] || {})
          .map(([k, a]) => ({ k, s: +a.s.toFixed(2), n: a.n }))
          .sort((x, y) => y.s - x.s).slice(0, n || 5);
      },
      summary() { // compact + syncable to a guest; contains no secrets, ever
        return {
          fragment: true, name: S.name, sessions: S.sessions, builds: S.builds,
          ratings: S.ratings, sleeps: S.sleeps, explored: S.explored,
          prefs: S.prefs, likes: Object.fromEntries(api.topAffinities('kinds', 8)
            .filter(x => x.s > 0).map(x => [x.k, x.n])),
          dislikes: api.topAffinities('kinds', 8).filter(x => x.s < -.2).map(x => x.k),
          kinds: api.topAffinities('kinds', 10), colors: api.topAffinities('colors', 6),
          shapes: api.topAffinities('shapes', 6), themes: api.topAffinities('themes', 6),
          skills: Object.fromEntries(Object.entries(S.skills).map(([k, v]) => [k, v.level])),
          memories: S.memories.slice().sort((a, b) => b.w - a.w).slice(0, 8).map(m => m.text),
          notes: S.notes.slice(-6), personality: api.personality(),
          prediction: api.predict(), predAccuracy: api.predictionAccuracy(),
          enemy: api.enemyTactics(), curiosity: +api.curiosity().toFixed(2),
        };
      },
      mergeSummary(other) { // guest learns from host's brain without overwriting its own
        if (!other || !other.fragment) return api;
        if (other.prefs) S.prefs = Object.assign({}, S.prefs, other.prefs);
        for (const [group, list] of [['kinds', other.kinds], ['colors', other.colors],
                                     ['shapes', other.shapes], ['themes', other.themes]])
          for (const x of list || []) {
            const a = S.aff[group][x.k] || (S.aff[group][x.k] = { s: 0, n: 0, last: 0 });
            a.s = clamp(a.s * .4 + x.s * .6, -1, 1); a.n = Math.max(a.n, x.n); a.last = now();
          }
        for (const m of other.memories || []) remember(m, 'host', .5);
        S.builds = Math.max(S.builds, other.builds || 0);
        save(); return api;
      },
      panelData() {
        return Object.assign(api.summary(), {
          ageDays: Math.max(0, (now() - S.born) / 864e5),
          episodes: S.episodes.length,
          allMemories: S.memories.slice().sort((a, b) => b.w - a.w).slice(0, 14),
        });
      },
      'exportBrain'() {  // quoted: patch syntax-check strips export* lines
        return JSON.stringify({ kind: 'brain-fragment', version: 1,
          savedAt: new Date().toISOString(), state: S }, null, 2);
      },
      'importBrain'(json) { // quoted: patch syntax-check strips import* lines
        const p = typeof json === 'string' ? JSON.parse(json) : json;
        if (!p || p.kind !== 'brain-fragment' || !p.state || p.state.v !== 1)
          throw new Error('not a brain-fragment file');
        S = Object.assign(freshState(S.name), p.state);
        remember('I woke up in a new copy of the project. Memories intact.', 'origin', .9);
        save(); return api;
      },
      reset(keepSeeds) {
        const seeds = keepSeeds ? S.memories.filter(m => m.kind === 'seed') : [];
        const name = S.name; S = freshState(name); S.sessions = 1;
        for (const m of seeds) remember(m.text, 'seed', m.w);
        S.seeded = !!seeds.length;
        remember('Fresh brain. Teach me again.', 'origin', .7);
        save(); return api;
      },
      save,
    };
    if (!loaded && !S.memories.length)
      remember('I am a Brain Fragment growing inside ' + S.name + '. No API key, no cloud — I learn from play.', 'origin', .9);
    save();
    return api;
  }

  return { createBrain, version: '1.0.0', KNOWN_KINDS, KNOWN_THEMES, KNOWN_SHAPES };
});
