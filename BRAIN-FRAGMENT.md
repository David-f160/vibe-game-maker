# 🧠 Brain Fragment — copy a learning brain into any project

David's idea: instead of an API key or a local LLM, put a small **learning
brain fragment** into a project's code. Seed it with the project's own files
and templates as memory parts, then it **grows inside the project** from what
the player does — builds, ratings, corrections, habits, failures. Less
book-smart than an LLM, but it remembers, prefers, predicts, gets curious,
levels up skills, adapts enemies, and sleeps to consolidate memories.

## Copy it into another project (30 seconds)

One file, zero dependencies: **`brain-fragment.js`**

```html
<script src="brain-fragment.js"></script>
<script>
  const brain = BrainFragment.createBrain({ name: 'my-game' });
</script>
```
```js
// ES module / bundler
import './brain-fragment.js';
const brain = globalThis.BrainFragment.createBrain({ name: 'my-game' });

// Node
const { createBrain } = require('./brain-fragment.js');
```

## Feed it the project (seed memories)

```js
brain.seedFromText(readmeText, 'README.md');   // project files = memory parts
brain.seedFromWorld(templateObjects);          // templates/world = memory parts
brain.seed([{ text: 'Builds must be standable.', kind: 'seed', w: 0.9 }]);
```

## Let it learn from play

```js
brain.observe({ type: 'build', kind: 'house', color: '#8e44ad', scale: 1.2 });
brain.observe({ type: 'place', shape: 'tree', color: '#27ae60' });
brain.observe({ type: 'delete', shape: 'box' });       // deleted = not loved
brain.observe({ type: 'gem' });
brain.feedback(true,  { kind: 'house' });              // 👍
brain.feedback(false, { kind: 'castle' });             // 👎 -> avoided later
brain.correct('scale-up');                             // "too small"
brain.correct('color', { name: 'purple', hex: '#a55eea' });
```

## Ask it what it learned

```js
brain.styleFor('house');
// { scale, detail, color, extras, confidence, why: 'you liked houses before…' }

brain.choose(['house', 'castle', 'parkour', 'dragon']);
// { choice, why, explored } — taste + curiosity (young brains explore more)

brain.predict();          // what will the player ask for next? + confidence
brain.enemyTactics();     // { level, speedMul, flank, predictJump, why }
brain.sleep(candidates);  // consolidate episodes -> memories, dream a build
brain.summary();          // compact, syncable (multiplayer guest merge)
brain.mergeSummary(hostSummary);
brain.panelData();        // everything a Brain panel UI needs
```

## Move the brain between copies

```js
const file = brain.exportBrain();   // JSON — save it, share it, commit it
otherBrain.importBrain(file);       // wakes up in the new copy remembering
brain.reset(true);                  // wipe taste, keep seed memories
```

State persists automatically (localStorage in browser; pass
`{ storage: { get, set } }` anywhere else).

## Honest limits

- It is **not an LLM**: no chat, no book knowledge, no inventing from nothing.
  It learns *taste, habits and patterns* inside one project.
- Learning is bounded affinity/prediction math, not neural training — it gets
  better at *this player, this game*, and says why ("you liked houses before").
- Pair it with a procedural builder (like Vibe Game Maker does) or an optional
  LLM architect; the fragment decides *what/how*, the builder makes it real.

## In Vibe Game Maker (v1.8.0)

`brain-fragment.js` is embedded into `game.js` by `tools/embed-brain.js` so the
live-patch channel delivers it to installed exes; the standalone file ships in
the source zip and repo root. Edit the standalone file, run
`node tools/embed-brain.js`, publish the patch.

## 🖼️🧠 Brain Picture / QR (v1.9.0) — carry the brain as a picture

David's next idea: put your own brain fragment into a **picture or QR code**,
drop it into a project/game, and it places its brain fragments into the
files and works as the brain engine. Built as two honest carriers:

- **PNG picture = full brain.** A shareable card (monolith, amber brain,
  Feer, QR) with the full payload hidden in PNG metadata: engine source
  (`brain-fragment.js`) + grown brain state + seed memories + config +
  hashes. Survives file copies; screenshots/social recompression strip
  metadata — that's what the QR is for.
- **QR = compact grown core.** A QR holds at most ~2,953 bytes, so the
  22 KB engine can *never* fit in one QR. The QR carries the core instead:
  name, prefs, taste affinities, skills, top memories — deflated + base45,
  typically 300–700 chars, one QR (multi-QR `BF1:id:i/n:…` sequence if a
  huge brain overflows). It wakes up inside any project that already has
  the engine, and works from a screenshot or printed sticker.

In Vibe Game Maker (🧠 AI brain panel): **🖼️ Export brain picture**,
**📷 Import brain picture**, **📸 Scan brain QR** (camera where
`BarcodeDetector` is supported; otherwise import the PNG file).

Standalone, any project (`brain-picture.js` + `qrcode-vendor.js`):

```sh
node brain-picture.js make brain.json card.png        # picture + QR card
node brain-picture.js inspect card.png                # validate + hashes
node brain-picture.js install card.png ./my-project   # place the files:
#   brain-fragment.js  brain.json  brain-snippet.html  BRAIN-README.md
node brain-picture.js core brain.json                 # QR text + sizes
```

**Safety:** a picture is data, never auto-run code. Importers validate and
clamp everything, check checksums, show where the brain will be placed, and
ask for consent; memories/taste activate inside the already-trusted
built-in engine. The CLI only writes engine code to disk when its hash
matches the trusted local engine, or with explicit `--yes` for unknown
code (red-flag scan shown). Only import brain pictures from people you
trust. Exporting replaces nothing; importing replaces the current brain
(export yours first if you want to keep it).
