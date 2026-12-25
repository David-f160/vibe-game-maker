# 🎮 Vibe Game Maker — PC + Quest

Make a game together: prompt a world, place shapes (not just blocks), collect gems, chat, and talk with voice chat.
David hosts on PC (.exe). Friend joins from Quest 1/2 — **APK app or Quest Browser** — **from anywhere (Arizona!) with a short room code. No IP address, no port forwarding.**
Not AAA — a real, playable vibe-coding sandbox you two share live.

## ▶️ David (PC) — v1.9.0 (🖼️🧠 Brain Picture: your brain as a picture/QR)
**Replace the old build:** close the game, **delete the old `Vibe Game Maker-win32-x64` folder**
(in Downloads — yes, delete it, incl. its `vibe-live` folder; nothing important is in there),
then unzip the new `Vibe-Game-Maker-PC-v1.9.0.zip` fresh. Do NOT extract over the old folder.
(Or just keep playing — v1.9.0 also arrives as a live patch; close + reopen the exe after it lands.)
Join card must show a big green **v1.9.0** badge. Host button now reacts instantly;
status line shows room code + signaling state (connecting/online/failed — solo/LAN works regardless).
1. Unzip anywhere.
2. Open the folder, double-click **`Vibe Game Maker.exe`**.
   - Windows SmartScreen may warn (unsigned home build): **More info → Run anyway**.
   - Windows Firewall may ask: **Allow** (private network) — that's how Quest joins.
3. Type your name → **Host / Join vibe** (leave room code blank = you host). Game shows **🌐 Room CODE** top bar — send friend just that code.
4. Type your name → **Join the vibe** → tap **🎙️ Enable mic** → **Allow** (Windows may ask which mic).

Controls: **WASD** move · **Shift** run · **Space** jump · **drag mouse** look ·
**click ground** place selected shape · **right-click shape** delete ·
palette = 12 shapes + color + size · prompt box + ✨ Make it · Templates dropdown.

## 📱 Friend — Quest APK (sideload, Quest 1 or 2)
`Vibe-Game-Maker-Quest.apk` (17 KB, signed debug APK) installs as a real app on the headset.
**What it is, honestly:** a launcher + in-app game panel that connects to David's PC host —
shared world, building, chat and voice chat work inside the app. It is **not** a native
OpenXR build: true immersive VR is WebXR, which Quest only runs in Quest Browser, so the
app's green **🥽 Enter immersive VR** button opens the same world there. Talk-to-AI speech
recognition may not exist inside the app panel (typed prompts + spoken AI replies still
work); use the Browser route for speech-to-text where supported.

Install (one time):
1. Friend turns on **Developer Mode**: Meta Horizon phone app → headset → Developer Mode ON
   (needs a free Meta developer account/org — Meta's rule for sideloading, not ours).
2. Easiest: **SideQuest** on a PC → plug Quest in by USB → drag `Vibe-Game-Maker-Quest.apk` in.
   Or ADB: `adb install Vibe-Game-Maker-Quest.apk` (accept the USB debugging prompt in-headset).
3. In headset: **Library → Unknown Sources → Vibe Game Maker**.
4. David's exe running → type the **room code** he sent →
   **▶ Play in this app** (allow mic when asked) or **🥽 Enter immersive VR**.
   Code remembered next launch. Back button returns to menu.
   **APK live-updates:** it loads the newest hosted game every launch, so Muse's
   patches reach the Quest with no reinstall (only a brand-new APK feature needs re-sideload).

## 🥽 Friend (Quest 1 or 2, Browser route — no install)
1. Anywhere with internet. David's .exe must be running and hosting.
2. Open **Quest Browser**, go to the game link:
   `https://rawcdn.githack.com/David-f160/vibe-game-maker/main/game/index.html`
3. Type name + **room code** David sent → **Host / Join vibe**.
4. Type name → **Join the vibe** → tap **🎙️ Enable mic** → **Allow** → tap **🥽 Enter VR**.
   Enable the mic *before* entering VR — the permission popup is a flat-browser thing.
   - **Trigger** = place selected shape where you point
   - **Grip** = cycle shape · **Thumbstick** = move · look around normally
   - No Enter VR button? Reload the page once after Proceed. Still none = use flat browser mode (drag to look) — same world either way.
5. Quest 1: works, lower resolution by design. Quest 2: smooth.

## ✨ Tell the AI what to do (chat box, prompt box, or voice — same brain)
Type it in **chat** or the **prompt box** (✨ Make it), or say it with 🤖 Talk to AI.
It builds **right in front of you** and replies naming exactly what it did:
- Structures: `build a red house` · `build a car` · `parkour course` · `build a castle` ·
  `tower` · `bridge` · `pyramid` · `rocket` · `boat` · `race track` · `city` · `maze` ·
  `dragon` · `robot` · `treehouse` · `mountain` · `stairs` · `ufo`
- Spawn: `spawn 5 enemies` (they chase you! 👾) · `add 10 blue trees` · `add gems` ·
  `put bounce pads around me`
- Edit: `remove the enemies` · `remove 3 trees` · `make the trees bigger` ·
  `paint the boxes purple` · `move the portal here` · `undo` · `more` (repeats last)
- World/you: `candy mountain with bounce pads` · `space world` · `make sky purple` ·
  `night` · `make me faster` · `super jump` · `clear`
- `help` lists examples in game. Normal chat ("hello friend") stays normal chat —
  only command-looking messages trigger the AI.
Builds are **walkable**: floors, roofs, stairs and platforms are standable, walls
block you, doors are real gaps — walk into the house, climb the stairs to the loft,
stand on the car roof or the castle wall. Textured materials (wood planks, stone,
roof shingles, glass) + shadows.

## 🧠 Brain Fragment (v1.8.0) — a brain growing inside the game, no API key
David's idea, built: a small **learning brain fragment** (`brain-fragment.js`, one
portable file — see `BRAIN-FRAGMENT.md` to copy it into other projects) lives in
the game code. It was **seeded from this project's files/templates** (README,
themes, structures, standable-build rules) as memory parts, then **grows from
play**: every build, 👍/👎, correction ("too small", "I like purple"),
hand-placed shape, deletion, gem, and enemy encounter teaches it.

What it does with that:
- **Builds your way:** size/detail/colour per build kind, liked shapes appear as
  extras, flopped kinds get avoided/changed. Replies say why ("you liked houses
  before, leaning purple, size 1.25×").
- **Chooses + suggests:** say `surprise me` (brain picks, curiosity included —
  young brains explore, experienced brains exploit), `suggest`, or `predict`
  (it guesses your next ask and keeps score of its own predictions).
- **Skills + personality:** building/exploring/combat/curiosity/social levels,
  traits like cozy/bold/colorful, visible in the 🧠 panel with taste bars,
  memories, confidence and enemy-adaptation state.
- **Enemies adapt:** escapes teach them to flank, jump-dodges teach them to
  predict landings, speed rises slowly (fair-capped at 1.45×).
- **Sleep:** `brain sleep` (or 😴 button) folds recent episodes into long-term
  memories, fades stale taste, and dreams a next build.
- **Export/import:** ⬇️ Export brain saves one JSON file; ⬆️ Import wakes it up
  in another copy/project with memories intact. Reset keeps seed memories.
- **Multiplayer:** host brain syncs taste/memories to the Quest guest, and the
  guest's builds/ratings teach the host brain too. No key ever involved.
- Mode **🧠 Brain Fragment** in the 🧠 panel = creative builds run on
  brain + built-in architect only: no API key, no local model, no cloud.

Honest limit: it is **not book-smart like an LLM** — no chat, no world
knowledge. It learns *you, in this game*, and gets measurably better at that.
The optional Ollama/API architect (below) still exists for book-smart design,
and now receives the brain's memories/taste in its prompt.

## 🖼️🧠 Brain Picture / QR (v1.9.0) — put your brain in a picture
Tap **🧠 AI brain** → **🖼️ Export brain picture**: you get a shareable PNG
card (monolith + amber brain + Feer) with your **full brain + engine hidden
inside the picture file** and a **QR code** on the card carrying its compact
grown core. Send the picture to a friend: **📷 Import brain picture** wakes
your brain up in their copy (memories, taste, skills), or they **📸 Scan
brain QR** off your screen (camera where supported). No API key, no local
model — the brain travels as a picture.

Honest sizes: a QR maxes out ~2,953 bytes, so the 22 KB engine can never
fit in one QR — the QR carries the core (taste/memories/skills, usually
300–700 chars, multi-QR if huge) and the PNG file carries everything.
Screenshots strip the hidden full brain but the QR still works. Pictures
are data, never auto-run code: import validates, shows placement, asks
first. Only import from people you trust; importing replaces your current
brain (export yours first).

Any project, not just this game: `node brain-picture.js install card.png
./my-project` places `brain-fragment.js`, `brain.json`, `brain-snippet.html`
and `BRAIN-README.md` into the folder (see `BRAIN-FRAGMENT.md`).

## ⚙️ Graphics + 🔑 host-shared AI (v1.7.0)
**Graphics:** tap **⚙️ Graphics** — presets 🥔 Potato / Low / Medium / High / ✨ Ultra,
resolution scale, shadow quality/off, FOV, fog/view distance, texture quality,
particles, glow/bloom-ish post, FPS counter, antialiasing (reload to apply).
Saved per device. Quest defaults to Low; David's GTX 1660 can try High/Ultra.

**Only the host needs an API key.** Host: tap **🧠 AI brain** → mode **👑 Host's AI**
(or 🔑 My API key) → paste ONE key + base URL + model → **🔌 Test AI**.
Guests join with the room code and leave mode on **👑 Host's AI** (default) — their
build requests go to the host, the host's AI designs it, the build syncs to everyone.
The raw key is stored only on the host device and is **never sent to guests or the room**.
Host can turn off sharing with the 👑 share checkbox.

Guest choices (🧠 AI brain): 👑 Host's AI (default, free for guest) · 🔑 My API key
(any OpenAI-compatible base URL + model, stored only on that device) · 💻 My local
Ollama · 🆓 Free cloud · 🧠 Brain Fragment (no key, learns in-game) · 🧱 Built-in architect (offline).

**Free options, honestly:**
- **OpenRouter free:** tap 🆓 OpenRouter free preset, get a free key at
  openrouter.ai/settings/keys, paste it once as host — model `openrouter/free`.
  Free models are rate-limited (~50 requests/day, 20/min per account; failed calls count).
- **Pollinations free cloud:** no key/account at all, but legacy/best-effort and heavily
  rate-limited (about 1 request per 45s, ~100/day per IP) — slow, may fail; built-in
  architect takes over if it does.
- **Ollama:** free + local on David's PC (below), no key, no rate limit.

## 🧠 Real AI architect (Ollama on David's PC) + learning
The AI can be a **real local LLM** that designs builds from the game rules — no API
key, nothing leaves David's PC. One-time setup:
1. Install **Ollama** from https://ollama.com (free, Windows).
2. Open a terminal and run: `ollama pull qwen2.5:7b`  (about 4.7 GB; smaller/faster
   option: `ollama pull llama3.2:3b`. David's GTX 1660 6GB handles 7B fine.)
3. Leave Ollama running (it sits in the tray), reopen the game, tap **🧠 AI brain** —
   it should say 🟢 Ollama online and list the model. Pick a different model there anytime.
Then creative asks ("build a wizard tower with a balcony", "make a cozy cabin by a lake")
go to the model with the game rules, current world, player position, friend presence and
learned taste; it returns a structured build plan that the game validates part-by-part
(sizes/positions clamped, glass non-solid) and places standable in front of you.
Exact edits (remove/paint/resize/undo) stay instant and local. If Ollama is off or a
plan fails, the built-in architect builds instead and says so — never fake scatter.
Quest friend's build requests run on **David's PC brain** too, in front of the friend.

**Learning** is the Brain Fragment above (v1.8.0): rate builds 👍/👎, correct it
(`too small`, `more detail`, `I like purple`), ask `what have you learned`.

## 🎙️ Voice chat (real, peer-to-peer)
- Mic is **off by default**. Nothing uses your mic until you tap **🎙️ Enable mic** and allow permission.
- Both players enable their mic → you hear each other. Audio goes **directly PC ↔ Quest on your Wi-Fi**
  (WebRTC); the game server only passes the connection handshake, it never hears or records audio.
- Tap the mic button again = **mute/unmute**. Right-click it = mic fully off.
- **Speaking indicator:** green 🟢 + name in the HUD roster, and a green ring over the talking
  player's avatar (so you can see it in VR too). Closer player = louder.
- In VR: **Y / B button** toggles mute. (Quest Browser mic permission must be allowed first, flat mode.)
- Mic needs a secure page: the PC app (localhost) and the Quest **https** address both count.
  Plain `http://<IP>:8377` on another device will refuse the mic — use the https address.
- Can't hear friend? Both mics enabled + unmuted? Tap/click the page once (browser audio rule).
  Echo? Headphones help; echo cancellation is on.

## 👥 Multiplayer (internet room codes 🌐)
PC exe hosts a room and shows a 6-character code. Friend anywhere (Arizona!) types
the code in the APK or hosted game page — **no IP sharing, no port forwarding**.
How: free PeerJS cloud signaling introduces the two devices, then world sync, chat
and voice go peer-to-peer WebRTC (STUN + free TURN relay fallback for strict NATs).
Synced live: avatars + name tags, placed/deleted shapes, prompt/template rebuilds,
chat, voice, talk-to-AI builds. Same-Wi-Fi LAN joining still works as backup.
Honest limits: **David's PC + game must stay on** (he's the host; world resets when
he closes), free signaling/TURN can hiccup or fail on some strict NATs (retry,
both on home Wi-Fi helps), ~800 objects max. First real Arizona test is the proof —
two-client WebRTC couldn't be loopback-tested inside Muse's sandbox.

## 📦 Files
- `Vibe-Game-Maker-PC.zip` — Windows build (Electron; keep folder together, exe needs its DLLs)
- `Vibe-Game-Maker-Quest.apk` — Quest 1/2 sideload app (launcher + panel; immersive VR via Browser button)
- `vibe-game-source.zip` — full source incl. `quest-apk-src/`. Run without exe: install Node,
  `cd app && node server.js`, then PC `http://localhost:8377`, Quest `https://<PC-IP>:8443`.
  Rebuild APK: JDK 17 + Android SDK 34, `cd quest-apk-src && ./build-apk.sh`
- `app/` — source (server.js host, game.js Three.js + WebXR, main.js Electron)
- `brain-fragment.js` + `BRAIN-FRAGMENT.md` — portable learning brain, copy into any project
- `tools/embed-brain.js` — embeds the fragment into game.js for live-patch delivery
- `preview.png` — screenshot from headless test

## 🔧 Troubleshooting
- Quest can't load page → same Wi-Fi? exe running? Firewall allowed? IP changed? (popup shows current IP each launch)
- Enter VR missing → must be the **https** address (8443) after Proceed; http (8377) is flat-only.
- Shapes lag → Clear button; fewer objects = faster, especially Quest 1.
- Port busy → close other copy of the game.

## ✅ Verified / ⚠️ untested
v1.8.0 Brain Fragment verified headlessly (real Chromium + server): seeded memories
from project files/templates; castle 👎 -> affinity -0.36/avoided, house 👍 -> +0.45/loved;
"I like purple" + "too small" -> next house rebuilt purple-leaning at 1.25x detail 2;
suggest/predict/surprise-me (curiosity pick) / brain sleep consolidation all ran;
enemy tactics adapted (lvl 1, flank + jump prediction after escapes/dodges);
export -> reset -> import restored builds/memories; reload persistence proven
(sessions 2, builds/memories intact). No console errors.
Verified headlessly: server join ×2 players, shared object sync, HTTPS world fetch, SSE events,
page renders 3D world + UI in Chromium (preview.png), Windows PE32+ exe packaged,
voice signaling relay (offer/answer/ICE delivered only to the right player, muted players can't
show as speaking, bad/unknown signals rejected), mic button renders in the top bar,
talk-to-AI code syntax-checked + served over http/https with the 🤖 button present.
Untested: real mic-to-mic audio, real Quest 1/2 headset session (incl. Quest Browser mic
permission, Y/B mute, A/X talk-to-AI, and whether Quest Browser speech-to-text actually
runs), real speech recognition in Chrome/Electron, exe double-click on David's PC,
SmartScreen/firewall prompts.
WebRTC audio itself could not be loopback-tested in the headless sandbox — first real test is
David + friend both tapping Enable mic.
APK: built + verified in VM — aapt2 badging (package `com.david.vibegame.quest`, minSdk 26,
targetSdk 32, launchable MainActivity, INTERNET + RECORD_AUDIO), classes.dex present,
apksigner verify passes (v2+v3, 1 signer, debug cert), zipalign applied, 17 KB.
A native OpenXR/Godot APK was not built: it would be a separate rewrite of the world,
multiplayer, voice and talk-to-AI, so the APK is the honest launcher/panel + Browser-VR
route above. Untested: installing/launching on a real Quest 1/2, in-app WebView mic/WebRTC,
and whether the green button opens Quest Browser on his headset — first real test is sideload.

## 🔄 Live updates — report it, Muse fixes it, game patches itself
**David's loop:**
1. In game tap **📝 Report / opinion**, type what doesn't work / your opinion
   (screenshot + game state attached automatically) → **Send report**.
   It saves on your PC in `vibe-live/feedback/` next to the exe, and shows a report code.
2. Tell Muse in chat: `report <code>: <what you wrote>` (or just tell Muse normally —
   screenshots still help most).
3. Muse fixes the code, bumps the version, publishes a patch. Your game checks every
   2 minutes (or tap **🔄 Check update**), downloads it, verifies it, shows
   “🔄 Live patch vX from Muse! Reloading…” and **hot-reloads — no reinstall**.
   Your name auto-rejoins and the shared world stays (host keeps it).
4. Friend on Quest: **nothing to do** — Quest loads the game from your PC host,
   so when your host patches, his next load / reload is patched too. APK unchanged.

Version shows top-left (`v1.4.0`). Patch safety: only `game.js`/`index.html`/`version.json`
can patch (never server/certs), sha256 must match, syntax-checked before applying,
previous version backed up in `vibe-live/backup/` — rollback: host PC only,
`POST /api/update/rollback` (ask Muse) or copy backup files into `vibe-live/current/`.

**Local-folder fallback (works today, no GitHub):** drop a patched `game.js` or
`index.html` (or a `patch.json` manifest) into **`vibe-live/inbox/`** next to the exe —
game applies it within seconds and reloads everyone live.

**Internet patches live:** repo `David-f160/vibe-game-maker` exists, patch channel
published (v1.4.0 verified at raw.githubusercontent.com). PC exe auto-patches;
Quest APK/hosted page loads newest game each launch + checks manifest and reloads
on new patch — friend never reinstalls for game fixes.
Muse publish command: `node tools/publish-patch.js "what changed"` then push `patch/`.
