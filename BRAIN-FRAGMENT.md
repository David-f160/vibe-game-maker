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
