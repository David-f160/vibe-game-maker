import * as THREE from 'three';
window.__vibeBootError=''; // join registration is at file end; inline watchdog reports if we die before it

// ---------- renderer / scene (Quest-friendly: capped pixel ratio, few lights) ----------
let __gfxBoot={}; try{__gfxBoot=JSON.parse(localStorage.getItem('vibe-gfx-v1')||'{}');}catch{}
const renderer = new THREE.WebGLRenderer({ antialias:__gfxBoot.aa!==false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // Quest 1 fallback friendly
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e5);
scene.fog = new THREE.Fog(0x87b5e5, 40, 110);
const camera = new THREE.PerspectiveCamera(70, innerWidth/innerHeight, .1, 300);

// player rig: move rig, camera inside (works for flat + VR)
const rig = new THREE.Group(); rig.position.set(0, 0, 20); scene.add(rig);
camera.position.set(0, 1.7, 0); rig.add(camera);

scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.1));
const sun = new THREE.DirectionalLight(0xfff2dd, 1.9); sun.position.set(24, 34, 14);
sun.castShadow = true; sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-45; sun.shadow.camera.right=45; sun.shadow.camera.top=45; sun.shadow.camera.bottom=-45;
sun.shadow.camera.far=90; sun.shadow.bias=-0.0006; scene.add(sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(45, 40),
  new THREE.MeshStandardMaterial({ color:0x58b368, roughness:1 }));
ground.rotation.x = -Math.PI/2; ground.name = '__ground'; ground.receiveShadow = true; scene.add(ground);
// grid rings for depth
for (let r=10;r<=40;r+=10){
  const ring = new THREE.Mesh(new THREE.RingGeometry(r-.06,r+.06,48),
    new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.25,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2; ring.position.y=.02; scene.add(ring);
}


// ---------- ⚙️ GRAPHICS SETTINGS (persisted per device) ----------
const GFX_PRESETS={
 potato:{res:.5,shadow:'off',fov:70,fog:60,tex:'off',particles:0,glow:false},
 low:{res:.75,shadow:'512',fov:70,fog:90,tex:'low',particles:150,glow:false},
 medium:{res:1,shadow:'1024',fov:72,fog:130,tex:'high',particles:450,glow:true},
 high:{res:1.25,shadow:'2048',fov:75,fog:180,tex:'high',particles:450,glow:true},
 ultra:{res:1.6,shadow:'4096',fov:78,fog:240,tex:'high',particles:1000,glow:true}};
const isQuest=/Oculus|Quest|Meta/i.test(navigator.userAgent);
let gfx={preset:isQuest?'low':'medium',res:1,shadow:'1024',fov:72,fog:130,tex:'high',particles:450,glow:true,fps:false,aa:true};
try{ const s=JSON.parse(localStorage.getItem('vibe-gfx-v1')||'null');
  if(s) gfx={...gfx,...s}; else Object.assign(gfx,GFX_PRESETS[gfx.preset]); }catch{}
let particlePts=null;
function buildParticles(n){
  if(particlePts){ scene.remove(particlePts); particlePts.geometry.dispose(); particlePts=null; }
  if(!n) return;
  const pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){ pos[i*3]=(Math.random()-.5)*84; pos[i*3+1]=Math.random()*14+.4; pos[i*3+2]=(Math.random()-.5)*84; }
  const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  particlePts=new THREE.Points(geo,new THREE.PointsMaterial({color:0xfff2b3,size:.14,transparent:true,opacity:.75,depthWrite:false}));
  scene.add(particlePts);
}
function applyGraphics(save=true){
  renderer.setPixelRatio(Math.min(devicePixelRatio,2)*gfx.res);
  renderer.setSize(innerWidth,innerHeight);
  const sh=gfx.shadow!=='off';
  if(renderer.shadowMap.enabled!==sh){ renderer.shadowMap.enabled=sh;
    scene.traverse(o=>{ if(o.material) o.material.needsUpdate=true; }); }
  if(sh){ const sz=+gfx.shadow;
    if(sun.shadow.mapSize.x!==sz){ sun.shadow.mapSize.set(sz,sz);
      if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map=null; } } }
  sun.castShadow=sh;
  camera.fov=gfx.fov; camera.far=Math.max(160,gfx.fog+60); camera.updateProjectionMatrix();
  scene.fog.near=gfx.fog*.38; scene.fog.far=gfx.fog;
  const aniso=gfx.tex==='high'?renderer.capabilities.getMaxAnisotropy():1;
  for(const k in texCache) texCache[k].anisotropy=aniso;
  for(const k in matCache){ const m=matCache[k];
    if(gfx.tex==='off'){ if(m.map){m.userData.savedMap=m.map;m.map=null;m.needsUpdate=true;} }
    else if(!m.map&&m.userData.savedMap){ m.map=m.userData.savedMap; m.needsUpdate=true; } }
  if(!particlePts||particlePts.geometry.attributes.position.count!==+gfx.particles) buildParticles(+gfx.particles);
  renderer.toneMapping=gfx.glow?THREE.ACESFilmicToneMapping:THREE.NoToneMapping;
  renderer.toneMappingExposure=gfx.glow?1.12:1;
  const vg=document.getElementById('vignette'); if(vg) vg.style.display=gfx.glow?'block':'none';
  const fp=document.getElementById('fps'); if(fp) fp.style.display=gfx.fps?'block':'none';
  if(save) try{localStorage.setItem('vibe-gfx-v1',JSON.stringify(gfx));}catch{}
  syncGfxUI();
}
function syncGfxUI(){
  const set=(id,v)=>{const e=document.getElementById(id); if(e&&document.activeElement!==e)e.value=v;};
  set('gfxpreset',gfx.preset); set('gfxres',gfx.res); set('gfxshadow',gfx.shadow);
  set('gfxfov',gfx.fov); set('gfxfog',gfx.fog); set('gfxtex',gfx.tex); set('gfxparticles',String(gfx.particles));
  const chk=(id,v)=>{const e=document.getElementById(id); if(e)e.checked=!!v;};
  chk('gfxglow',gfx.glow); chk('gfxfps',gfx.fps); chk('gfxaa',gfx.aa);
  const t=(id,v)=>{const e=document.getElementById(id); if(e)e.textContent=v;};
  t('gfxresval',Math.round(gfx.res*100)+'%'); t('gfxfovval',gfx.fov+'°'); t('gfxfogval',gfx.fog+'m');
}
function wireGraphics(){
  const btn=document.getElementById('gfxbtn'); if(!btn) return;
  btn.onclick=()=>{ const p=document.getElementById('gfx');
    p.style.display=p.style.display==='none'?'block':'none'; syncGfxUI(); };
  const custom=()=>{ gfx.preset='custom'; };
  document.getElementById('gfxpreset').onchange=e=>{ const v=e.target.value;
    if(GFX_PRESETS[v]){ Object.assign(gfx,GFX_PRESETS[v]); gfx.preset=v; applyGraphics(); } };
  const bind=(id,fn)=>{ document.getElementById(id).oninput=e=>{ custom(); fn(e.target); applyGraphics(); }; };
  bind('gfxres',e=>gfx.res=+e.value); bind('gfxfov',e=>gfx.fov=+e.value); bind('gfxfog',e=>gfx.fog=+e.value);
  bind('gfxshadow',e=>gfx.shadow=e.value); bind('gfxtex',e=>gfx.tex=e.value);
  bind('gfxparticles',e=>gfx.particles=+e.value);
  document.getElementById('gfxglow').onchange=e=>{custom();gfx.glow=e.target.checked;applyGraphics();};
  document.getElementById('gfxfps').onchange=e=>{gfx.fps=e.target.checked;applyGraphics();};
  document.getElementById('gfxaa').onchange=e=>{gfx.aa=e.target.checked;applyGraphics();
    document.getElementById('gfxreload').style.display='inline-block';};
  document.getElementById('gfxreload').onclick=()=>location.reload();
  applyGraphics(false);
}
setTimeout(()=>{try{wireGraphics();}catch(e){console.error(e);}},0);
let fpsFrames=0,fpsAt=performance.now(),fpsNow=0;
function tickFps(){
  fpsFrames++; const now=performance.now();
  if(now-fpsAt>=500){ fpsNow=Math.round(fpsFrames*1000/(now-fpsAt)); fpsFrames=0; fpsAt=now;
    const el=document.getElementById('fps'); if(el&&gfx.fps) el.textContent=fpsNow+' FPS · '+gfx.preset; }
  if(particlePts) particlePts.rotation.y+=0.00035;
}

// ---------- shapes (not just blocks!) ----------
const SHAPES = {
  box:      { label:'🧊 Box',      geo:()=>new THREE.BoxGeometry(1,1,1) },
  sphere:   { label:'⚪ Ball',     geo:()=>new THREE.SphereGeometry(.6,20,16) },
  cone:     { label:'🔺 Cone',     geo:()=>new THREE.ConeGeometry(.6,1.4,20) },
  cylinder: { label:'🛢️ Pillar',  geo:()=>new THREE.CylinderGeometry(.45,.45,1.6,18) },
  torus:    { label:'🍩 Ring',     geo:()=>new THREE.TorusGeometry(.6,.22,12,24) },
  crystal:  { label:'💎 Crystal',  geo:()=>new THREE.OctahedronGeometry(.65) },
  tree:     { label:'🌲 Tree',     geo:()=>new THREE.ConeGeometry(.9,2.4,8) },
  ramp:     { label:'🛝 Ramp',     geo:()=>{ const g=new THREE.BoxGeometry(1.4,.18,2.2); return g; }, tilt:-.55 },
  bounce:   { label:'🌀 Bounce',   geo:()=>new THREE.CylinderGeometry(.8,.9,.3,20) },
  lava:     { label:'🌋 Lava',     geo:()=>new THREE.CylinderGeometry(.9,.9,.18,20), emissive:0xff4400 },
  gem:      { label:'✨ Gem',      geo:()=>new THREE.OctahedronGeometry(.35), emissive:0x00ccff, spin:true },
  enemy:    { label:'👾 Enemy',   geo:()=>new THREE.IcosahedronGeometry(.68,0), emissive:0xff2233 },
  wedge:    { label:'📐 Wedge',    geo:()=>{ // triangular prism: low edge at -z, high wall at +z, unit size
      const v=[-.5,0,-.5, .5,0,-.5, .5,0,.5, -.5,0,.5, -.5,1,.5, .5,1,.5];
      const idx=[0,2,1, 0,3,2, 3,4,5, 3,5,2, 0,1,5, 0,5,4, 0,4,3, 1,2,5];
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1,0,1,1,1],2));
      g.setIndex(idx); g.computeVertexNormals(); return g; } },
  portal:   { label:'🌀 Portal',   geo:()=>new THREE.TorusGeometry(1.1,.16,12,32), emissive:0xaa44ff, spin:true },
};
const geoCache = {}, matCache = {}, texCache = {};
// Procedural canvas textures: wood planks, stone brick, roof shingles, brick,
// concrete, metal, leaf, sand, plaster, glass. Grayscale-ish so color tints it.
function makeTexture(kind){
  if(texCache[kind]) return texCache[kind];
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'); g.fillStyle='#ffffff'; g.fillRect(0,0,128,128);
  const shade=(a)=>`rgba(0,0,0,${a})`, lite=(a)=>`rgba(255,255,255,${a})`;
  let seedT=kind.length*37+11; const tr=()=>{seedT=(seedT*1103515245+12345)%2147483648;return seedT/2147483648;};
  if(kind==='wood'||kind==='planks'){
    for(let y=0;y<128;y+=21){ g.fillStyle=shade(.10+tr()*.12); g.fillRect(0,y,128,21);
      g.fillStyle=shade(.45); g.fillRect(0,y,128,2);
      for(let i=0;i<7;i++){ g.strokeStyle=shade(.16); g.beginPath();
        const yy=y+3+tr()*16; g.moveTo(0,yy); g.bezierCurveTo(40,yy+tr()*3-1.5,90,yy+tr()*3-1.5,128,yy); g.stroke(); }
      g.fillStyle=shade(.5); g.fillRect(tr()*110,y,2,21); }
  } else if(kind==='stone'||kind==='brick'){
    const bh=kind==='brick'?16:26, bw=kind==='brick'?42:52;
    for(let y=0,row=0;y<128;y+=bh,row++) for(let x=-bw;x<128+bw;x+=bw){
      const ox=x+(row%2?bw/2:0);
      g.fillStyle=shade(.05+tr()*.16); g.fillRect(ox+2,y+2,bw-4,bh-4);
      g.fillStyle=lite(.16); g.fillRect(ox+2,y+2,bw-4,3); }
    g.fillStyle=shade(.4); for(let y=0;y<=128;y+=bh)g.fillRect(0,y-1,128,2);
  } else if(kind==='roof'){
    for(let y=0,row=0;y<128;y+=18,row++) for(let x=-32;x<160;x+=32){
      const ox=x+(row%2?16:0);
      g.fillStyle=shade(.08+tr()*.18); g.beginPath();
      g.moveTo(ox,y); g.lineTo(ox+30,y); g.lineTo(ox+30,y+14);
      g.quadraticCurveTo(ox+15,y+22,ox,y+14); g.closePath(); g.fill();
      g.strokeStyle=shade(.45); g.stroke(); }
  } else if(kind==='metal'){
    for(let i=0;i<260;i++){ g.fillStyle=tr()>.5?shade(.10):lite(.14);
      g.fillRect(tr()*128,tr()*128,10+tr()*30,1); }
    g.fillStyle=shade(.35); g.fillRect(0,0,128,2); g.fillRect(0,126,128,2);
  } else if(kind==='leaf'){
    for(let i=0;i<420;i++){ g.fillStyle=shade(.06+tr()*.24);
      g.beginPath(); g.ellipse(tr()*128,tr()*128,3+tr()*5,2+tr()*3,tr()*3,0,7); g.fill(); }
  } else if(kind==='glass'){
    const gr=g.createLinearGradient(0,0,128,128);
    gr.addColorStop(0,'rgba(255,255,255,.95)'); gr.addColorStop(.45,'rgba(255,255,255,.55)');
    gr.addColorStop(.55,'rgba(255,255,255,.9)'); gr.addColorStop(1,'rgba(255,255,255,.5)');
    g.fillStyle=gr; g.fillRect(0,0,128,128);
  } else { // plaster / concrete / sand / plain: fine noise
    for(let i=0;i<1600;i++){ g.fillStyle=tr()>.5?shade(.07):lite(.10);
      g.fillRect(tr()*128,tr()*128,2,2); }
    if(kind==='concrete'){ g.fillStyle=shade(.3); g.fillRect(0,63,128,2); g.fillRect(63,0,2,128); }
  }
  const tex=new THREE.CanvasTexture(c);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.colorSpace=THREE.SRGBColorSpace;
  texCache[kind]=tex; return tex;
}
const MAT_ROUGH={wood:.8,planks:.8,stone:.95,brick:.9,roof:.85,metal:.35,leaf:1,glass:.08,
  plaster:.9,concrete:.95,sand:1,plain:.6};
function materialFor(o){
  const mat=o.mat||(o.tag==='structure'?'plaster':'plain');
  const key=mat+'|'+o.color+'|'+o.shape;
  if(!matCache[key]){
    const def=SHAPES[o.shape]||{};
    const m=new THREE.MeshStandardMaterial({ color:o.color,
      roughness:MAT_ROUGH[mat]??.6, metalness:mat==='metal'?.55:0,
      emissive:def.emissive||0x000000, emissiveIntensity:def.emissive?.9:0 });
    if(mat!=='plain'){ m.map=makeTexture(mat); }
    if(mat==='glass'){ m.transparent=true; m.opacity=.45; }
    matCache[key]=m;
  }
  return matCache[key];
}
function meshFor(o){
  if(!geoCache[o.shape]) geoCache[o.shape] = (SHAPES[o.shape]||SHAPES.box).geo();
  const m = new THREE.Mesh(geoCache[o.shape], materialFor(o));
  m.position.set(o.x,o.y,o.z);
  const s=o.s||1;
  m.scale.set(s*(o.sx||1), s*(o.sy||1), s*(o.sz||1));
  m.rotation.set(o.rx||0, o.ry||0, o.rz||0);
  if((SHAPES[o.shape]||{}).tilt && o.rx==null) m.rotation.x = SHAPES[o.shape].tilt;
  m.castShadow = o.shape!=='gem' && o.mat!=='glass';
  m.receiveShadow = true;
  m.userData.id = o.id; m.userData.shape = o.shape;
  return m;
}

// ---------- world state + networking (SSE + POST, same LAN) ----------
const world = new Map(); // id -> {data, mesh}
let myId = null, myColor = '#ff9f43', gemsCollected = 0, serverJoined=false;
const $ = id => document.getElementById(id);

function addObject(o){
  if(world.has(o.id)) return;
  const mesh = meshFor(o); scene.add(mesh);
  world.set(o.id, { data:o, mesh });
}
function removeObject(id){
  const w = world.get(id); if(!w) return;
  scene.remove(w.mesh); world.delete(id);
}
function loadWorld(list){
  for(const id of [...world.keys()]) removeObject(id);
  list.forEach(addObject);
}
async function post(path, body){
  try{ const r = await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
       return await r.json(); }catch{ return null; }
}
let remoteMode=null, peer=null, hostConn=null, roomCode='', hostPeerId='', signalState='';
const guestConns=new Map(), remotePlayers=new Map(); let chatHistory=[];
const PEER_CFG={config:{iceServers:[
 {urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'},
 {urls:'turn:openrelay.metered.ca:80',username:'openrelayproject',credential:'openrelayproject'},
 {urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'}]}};
function broadcastGuests(msg, exceptId){ for(const [id,c] of guestConns) if(id!==exceptId && c.open) try{c.send(msg);}catch{} }
function sendAction(action, extra={}, exceptId){
  if(remoteMode==='guest' && hostConn && hostConn.open){ hostConn.send({t:'action',action,extra}); return Promise.resolve({ok:true}); }
  if(remoteMode==='host') broadcastGuests({t:'action',action,extra}, exceptId);
  if(serverJoined) return post('/api/action', { action, ...extra });
  return Promise.resolve({ok:true});
}
function place(shape, color, x, y, z, s=1, ry, tag, opts={}){
  const o = { id: crypto.randomUUID(), shape, color, x:+x.toFixed(2), y:+y.toFixed(2), z:+z.toFixed(2), s, ry:ry!=null?ry:Math.random()*Math.PI, ...(tag?{tag}:{}), ...opts };
  addObject(o); sendAction('add', { object:o });
  return o;
}
let lastChatKey='', lastChatAt=0;
function chatLine(name, text){ const k=(text.length>25?'':name+'|')+text, now=Date.now();
  if(k===lastChatKey && now-lastChatAt<6000) return; // server echo of own line
  lastChatKey=k; lastChatAt=now;
  chatHistory.push({name,text}); chatHistory=chatHistory.slice(-50);
  const d = document.createElement('div');
  d.textContent = `${name}: ${text}`;
  $('chatlog').appendChild(d); $('chatlog').scrollTop = 1e6;
}

// avatars for friends
const avatars = new Map();
function nameSprite(name, color){
  const c = document.createElement('canvas'); c.width=256; c.height=64;
  const g = c.getContext('2d'); g.font='bold 34px system-ui'; g.textAlign='center';
  g.fillStyle='rgba(0,0,0,.55)'; g.fillRect(28,8,200,46);
  g.fillStyle=color; g.fillText(name.slice(0,14),128,44);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(c), transparent:true }));
  sp.scale.set(1.6,.4,1); return sp;
}
function syncPlayers(list){
  const seen = new Set();
  for(const p of list){
    if(p.id === myId) continue;
    seen.add(p.id);
    let a = avatars.get(p.id);
    if(!a){
      a = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(.32,.8,4,12),
        new THREE.MeshStandardMaterial({ color:p.color, roughness:.5 }));
      body.position.y = .95; a.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(.26,16,12),
        new THREE.MeshStandardMaterial({ color:0xffd9b3 }));
      head.position.y = 1.72; a.add(head);
      const tag = nameSprite(p.name, p.color); tag.position.y = 2.25; a.add(tag);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.42,.045,10,28),
        new THREE.MeshBasicMaterial({ color:0x1dd1a1 }));
      ring.rotation.x = Math.PI/2; ring.position.y = 2.02; ring.visible = false;
      a.add(ring); a.userData.ring = ring;
      a.userData.target = new THREE.Vector3(p.x,0,p.z);
      scene.add(a); avatars.set(p.id, a);
    }
    a.userData.target.set(p.x, Math.max(0,(p.y||1.7)-1.7), p.z);
    a.userData.ry = p.ry||0;
    if(a.userData.ring) a.userData.ring.visible = !!p.speaking; // green ring = talking (visible in VR too)
  }
  for(const [id,a] of avatars) if(!seen.has(id)){ scene.remove(a); avatars.delete(id); }
  if(remoteMode) showRoom(list.length); else $('status').textContent = `🟢 ${list.length} in world`;
  latestPlayers = list;
  renderVoiceRoster();
  ensureVoicePeers();
}

async function join(name, code=''){
  myName = name; $('status').textContent='⏳ joining…';
  code=(code||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(code) return joinRemoteGuest(name, code);
  const r = await post('/api/join', { name });
  if(r && r.id){
    serverJoined=true; myId = r.id; myColor = r.color;
    loadWorld(r.objects && r.objects.length ? r.objects : template('candy'));
    if(!(r.objects||[]).length) sendAction('load', { objects:[...world.values()].map(w=>w.data) });
    (r.chat||[]).forEach(m=>chatLine(m.name,m.text));
    const es = new EventSource('/api/events?id=' + encodeURIComponent(myId));
    es.addEventListener('add', e=>{const o=JSON.parse(e.data); addObject(o); broadcastGuests({t:'action',action:'add',extra:{object:o}});});
    es.addEventListener('remove', e=>{const d=JSON.parse(e.data); removeObject(d.id); broadcastGuests({t:'action',action:'remove',extra:{id:d.id}});});
    es.addEventListener('load', e=>{const l=JSON.parse(e.data); loadWorld(l); broadcastGuests({t:'action',action:'load',extra:{objects:l}});});
    es.addEventListener('players', e=>syncPlayers(JSON.parse(e.data)));
    es.addEventListener('chat', e=>{ const m=JSON.parse(e.data); chatLine(m.name,m.text); broadcastGuests({t:'chat',name:m.name,text:m.text}); });
    es.addEventListener('voice-signal', e=>onVoiceSignal(JSON.parse(e.data)));
    es.addEventListener('update', e=>onLiveUpdate(JSON.parse(e.data)));
    es.addEventListener('env', e=>applyEnv(JSON.parse(e.data),false));
    es.onerror = ()=>{ $('status').textContent='🟡 reconnecting…'; };
    setInterval(()=>{ if(myId) post('/api/state',{ id:myId, x:rig.position.x, y:rig.position.y+1.7, z:rig.position.z, ry:yaw }); }, 150);
  } else {
    // static hosted page (Quest/APK/browser): host the room from this device
    myId='host-'+crypto.randomUUID().slice(0,8); loadWorld(template('candy'));
    $('status').textContent='🟡 Solo/local (no host server) — room signaling starting…';
  }
  startHosting();
}

// ---------- INTERNET PLAY (PeerJS/WebRTC room code, no IP / no port forwarding) ----------
// Host PC stays on; friend anywhere joins with the short code. Signaling via free
// PeerJS cloud, game+voice go peer-to-peer (STUN + free TURN fallback).
function makeCode(){ const A='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s=''; for(let i=0;i<6;i++) s+=A[Math.floor(Math.random()*A.length)]; return s; }
function showRoom(count){ const el=$('roominfo'); if(el) el.innerHTML=roomCode?` · 🌐 Room <b style="font-size:18px">${roomCode}</b> (send friend this code)`:'';
  const n=count!=null?` · ${count} in world`:'';
  $('status').textContent = remoteMode==='host' ? `🟢 Hosting room ${roomCode}${signalState?' — '+signalState:''}${n}` : remoteMode==='guest' ? `🟢 In room ${roomCode}${signalState?' — '+signalState:''}${n}` : $('status').textContent; }
function combinedPlayers(){
  const me={id:myId,name:myName,color:myColor,x:rig.position.x,y:rig.position.y+1.7,z:rig.position.z,ry:yaw,voice:voiceOn,muted:voiceMuted,speaking:iAmSpeaking};
  const lan=(latestPlayers||[]).filter(p=>p.id!==myId && !remotePlayers.has(p.id));
  return [me,...lan,...remotePlayers.values()];
}
function startHosting(tries=0){
  if(!window.Peer){ chatLine('🌐','PeerJS failed to load — internet rooms unavailable, LAN/solo still works.'); return; }
  remoteMode='host'; signalState='📡 signaling connecting… (solo/LAN already works)'; if(!roomCode) roomCode=makeCode(); hostPeerId='vibe-game-maker-'+roomCode.toLowerCase();
  showRoom(); // code visible immediately, even while signaling connects
  peer=new Peer(hostPeerId, PEER_CFG);
  peer.on('open',()=>{ signalState='📡 signaling ONLINE — friend can join with code'; showRoom(); chatLine('🌐',`Room code ${roomCode} — friend types it in the app/browser, anywhere. No IP needed!`);
    try{sessionStorage.setItem('vibe-room',roomCode);}catch{} });
  peer.on('error',e=>{ if(e.type==='unavailable-id' && tries<5){ roomCode=''; try{peer.destroy();}catch{} startHosting(tries+1); }
    else if(tries<8){ signalState='⚠️ signaling failed ('+e.type+'), retrying… solo/LAN still works'; showRoom(); chatLine('🌐','Room signaling hiccup ('+e.type+') — retrying, code stays '+roomCode+'…');
      setTimeout(()=>{ try{peer.destroy();}catch{} startHosting(tries+1); },3000); }
    else { signalState='❌ signaling offline ('+e.type+') — solo/LAN works, check internet/firewall'; showRoom(); chatLine('🌐','Room error: '+e.type+' — solo/LAN still works, restart game to retry internet room'); } });
  peer.on('connection',conn=>{
    const gid='guest-'+crypto.randomUUID().slice(0,8);
    const colors=['#54a0ff','#1dd1a1','#f368e0','#feca57','#48dbfb','#ff6b6b'];
    const gp={id:gid,name:'Friend',color:colors[guestConns.size%colors.length],x:0,y:1.7,z:8,ry:0,voice:false,muted:true,speaking:false};
    conn.on('open',()=>{ guestConns.set(gid,conn); remotePlayers.set(gid,gp);
      conn.send({t:'welcome',id:gid,color:gp.color,objects:[...world.values()].map(w=>w.data),chat:chatHistory,players:combinedPlayers(),learn:learnSummary(),hostAi:hostAiInfo()});
      chatLine('🌐',gp.name+' connecting…'); syncPlayers(combinedPlayers()); });
    conn.on('data',d=>handleGuestData(gid,gp,conn,d));
    conn.on('close',()=>{ guestConns.delete(gid); remotePlayers.delete(gid); chatLine('🌐',gp.name+' left'); syncPlayers(combinedPlayers()); });
    conn.on('error',()=>{});
  });
  peer.on('call',call=>{ answerRemoteCall(call); });
  setInterval(()=>{ if(remoteMode==='host'){ const list=combinedPlayers(); broadcastGuests({t:'players',players:list}); syncPlayers(list); } },300);
}
function handleGuestData(gid,gp,conn,d){
  if(!d||!d.t) return;
  if(d.t==='hello'){ gp.name=String(d.name||'Friend').slice(0,24); chatLine('🌐',gp.name+' joined from the internet 🎉'); broadcastGuests({t:'chat',name:'🌐',text:gp.name+' joined'},gid); }
  else if(d.t==='state'){ Object.assign(gp,{x:+d.x||0,y:+d.y||1.7,z:+d.z||0,ry:+d.ry||0}); }
  else if(d.t==='voice-state'){ gp.voice=!!d.voice; gp.muted=d.muted!==false; gp.speaking=!!d.speaking&&gp.voice&&!gp.muted; }
  else if(d.t==='ai'){ if(aiCfg.share===false){ conn.send({t:'chat',name:'🧠',text:'Host AI sharing is off — pick My API key / Ollama / Free cloud in 🧠 AI brain.'}); return; }
    aiOrigin={x:+d.x||0,z:+d.z||0,yaw:+d.yaw||0};
    chatLine('🧠',(d.name||gp.name)+' asked the AI: "'+String(d.text||'').slice(0,80)+'"');
    Promise.resolve(aiCommand(String(d.text||''),'guest',{fromHost:true}))
      .catch(()=>{}).finally(()=>{ aiOrigin=null; }); }
  else if(d.t==='action'){
    const {action,extra={}}=d;
    if(action==='add'&&extra.object) addObject(extra.object);
    else if(action==='remove') removeObject(extra.id);
    else if(action==='load'&&Array.isArray(extra.objects)) loadWorld(extra.objects.slice(0,800));
    else if(action==='clear') loadWorld([]);
    else if(action==='env') applyEnv(extra,false);
    else if(action==='chat'){ chatLine(extra.name||gp.name, String(extra.text||'').slice(0,200)); }
    // relay to LAN server + other guests (not back to sender)
    if(action==='chat') broadcastGuests({t:'chat',name:extra.name||gp.name,text:extra.text},gid);
    sendAction(action, action==='chat'?{id:myId,text:(extra.name||gp.name)+': '+extra.text}:extra, gid);
  }
}
function joinRemoteGuest(name, code){
  if(!window.Peer){ $('join').style.display='flex'; $('joinnote').textContent='PeerJS failed to load — check internet and reload.'; return; }
  remoteMode='guest'; signalState='📡 signaling connecting…'; roomCode=code; hostPeerId='vibe-game-maker-'+code.toLowerCase();
  myId='guest-pending'; showRoom(); chatLine('🌐','Joining room '+code+'… (host PC must be on)');
  peer=new Peer(undefined, PEER_CFG);
  peer.on('open',()=>{
    hostConn=peer.connect(hostPeerId,{reliable:true});
    const timeout=setTimeout(()=>{ if(myId==='guest-pending') chatLine('🌐','Still connecting… host online? Code right? NAT can block some networks — retry once.'); },12000);
    hostConn.on('open',()=>{ clearTimeout(timeout); signalState='📡 connected to host'; hostConn.send({t:'hello',name}); showRoom(); });
    hostConn.on('data',d=>{
      if(d.t==='welcome'){ myId=d.id; myColor=d.color; loadWorld(d.objects&&d.objects.length?d.objects:template('candy'));
        if(d.learn&&d.learn.prefs){ learnState.prefs={...learnState.prefs,...d.learn.prefs};
          learnState.likes=d.learn.likes||{}; learnState.notes=d.learn.notes||[];
          chatLine('🧠','Host AI taste synced: '+learnText()); renderLearnPanel(); }
        if(d.hostAi){hostAiRemote=d.hostAi; renderAiPanel();} (d.chat||[]).forEach(m=>chatLine(m.name,m.text)); syncPlayers(d.players||[]); chatLine('🌐','Connected! You are in the vibe 🎉'); }
      else if(d.t==='players') syncPlayers(d.players);
      else if(d.t==='chat') chatLine(d.name,d.text);
      else if(d.t==='action'){ const {action,extra={}}=d;
        if(action==='add'&&extra.object) addObject(extra.object);
        else if(action==='remove') removeObject(extra.id);
        else if(action==='load') loadWorld(extra.objects||[]);
        else if(action==='clear') loadWorld([]);
        else if(action==='env') applyEnv(extra,false);
        else if(action==='chat') chatLine(extra.name||'Player',extra.text||''); }
      else if(d.t==='update') onLiveUpdate(d);
      else if(d.t==='hostai'&&d.hostAi){ hostAiRemote=d.hostAi; renderAiPanel(); }
      else if(d.t==='learn'&&d.learn){ learnState.prefs={...learnState.prefs,...d.learn.prefs};
        learnState.likes=d.learn.likes||learnState.likes; renderLearnPanel(); }
    });
    hostConn.on('close',()=>chatLine('🌐','Host disconnected — room closed.'));
    hostConn.on('error',e=>chatLine('🌐','Connection error: '+e.type));
  });
  peer.on('error',e=>{ signalState='❌ join failed ('+e.type+')'+(e.type==='peer-unavailable'?' — code wrong or host not in game yet':''); showRoom(); chatLine('🌐','Join error: '+e.type+(e.type==='peer-unavailable'?' — code wrong or host not in game yet':'')); });
  peer.on('call',call=>answerRemoteCall(call));
  setInterval(()=>{ if(hostConn&&hostConn.open) hostConn.send({t:'state',x:rig.position.x,y:rig.position.y+1.7,z:rig.position.z,ry:yaw}); },150);
}
// remote voice via PeerJS calls (same mic permission flow)
const remoteCalls=new Map();
function attachRemoteAudio(id, stream){
  let a=document.getElementById('audio-'+id);
  if(!a){ a=document.createElement('audio'); a.id='audio-'+id; a.autoplay=true; a.playsInline=true; document.body.appendChild(a); }
  a.srcObject=stream; a.play().catch(()=>voiceStatus('Tap anywhere once if you cannot hear your friend.'));
}
function answerRemoteCall(call){
  if(!voiceOn||!localStream){ voiceStatus('Friend is calling — tap 🎙️ Enable mic to talk back.'); 
    // answer with silence? PeerJS needs a stream; store pending and answer once mic on
    pendingCall=call; return; }
  call.answer(localStream);
  call.on('stream',s=>attachRemoteAudio(call.peer,s));
  remoteCalls.set(call.peer,call);
}
let pendingCall=null;
function callRemotePeers(){
  if(!peer||!voiceOn||!localStream) return;
  if(pendingCall){ const c=pendingCall; pendingCall=null; answerRemoteCall(c); }
  const targets = remoteMode==='guest' ? [hostPeerId] : [...guestConns.values()].map(c=>c.peer);
  for(const id of targets){ if(!id||remoteCalls.has(id)) continue;
    const call=peer.call(id,localStream); if(!call) continue;
    remoteCalls.set(id,call); call.on('stream',s=>attachRemoteAudio(id,s));
    call.on('close',()=>remoteCalls.delete(id)); call.on('error',()=>remoteCalls.delete(id)); }
}

// ---------- voice chat (WebRTC peer-to-peer; server only relays signaling) ----------
// Mic is OFF until the player taps Enable mic and grants permission. No audio is recorded or sent to the server.
let myName = 'Player';
let latestPlayers = [];
let localStream = null, voiceOn = false, voiceMuted = true, iAmSpeaking = false;
const peers = new Map(); // peerId -> {pc, audio, pendingIce:[], analyser, data}
let audioCtx = null, localAnalyser = null, localAnalyserData = null, speakingTimer = null;

function voiceStatus(msg){ chatLine('🎙️', msg); }
function updateVoiceButton(){
  const b = $('voicebtn'); if(!b) return;
  b.classList.toggle('on', voiceOn && !voiceMuted);
  b.classList.toggle('muted', voiceOn && voiceMuted);
  b.textContent = !voiceOn ? '🎙️ Enable mic' : (voiceMuted ? '🔇 Muted — tap to unmute' : '🎙️ Mic on — tap to mute');
}
function sendVoiceState(){
  if(serverJoined&&myId) post('/api/voice-state', { id:myId, voice:voiceOn, muted:voiceMuted, speaking:iAmSpeaking });
  if(remoteMode==='guest'&&hostConn&&hostConn.open) hostConn.send({t:'voice-state',voice:voiceOn,muted:voiceMuted,speaking:iAmSpeaking});
}
function renderVoiceRoster(){
  const el = $('voiceroster'); if(!el) return;
  const rows = [];
  rows.push(`<div class="who ${iAmSpeaking?'talking':''}">${iAmSpeaking?'🟢':'⚪'} ${myName} (you) ${!voiceOn?'· mic off':voiceMuted?'· 🔇 muted':'· 🎙️'}</div>`);
  for(const p of latestPlayers){
    if(p.id===myId) continue;
    rows.push(`<div class="who ${p.speaking?'talking':''}">${p.speaking?'🟢':'⚪'} ${p.name} ${!p.voice?'· mic off':p.muted?'· 🔇 muted':'· 🎙️'}</div>`);
  }
  el.innerHTML = rows.join('');
}
function levelOf(analyser, data){
  if(!analyser) return 0;
  analyser.getByteTimeDomainData(data);
  let sum=0; for(let i=0;i<data.length;i++){ const v=(data[i]-128)/128; sum+=v*v; }
  return Math.sqrt(sum/data.length);
}
function startSpeakingWatch(){
  stopSpeakingWatch();
  speakingTimer = setInterval(()=>{
    const lvl = (!voiceMuted && localStream) ? levelOf(localAnalyser, localAnalyserData) : 0;
    const now = lvl > 0.035;
    if(now !== iAmSpeaking){ iAmSpeaking = now; sendVoiceState(); renderVoiceRoster(); }
  }, 180);
}
function stopSpeakingWatch(){ if(speakingTimer) clearInterval(speakingTimer); speakingTimer=null; }

async function enableVoice(){
  if(!myId){ voiceStatus('Join the world first, then enable your mic.'); return; }
  if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia){
    voiceStatus('Mic needs a secure page: PC app/localhost or the https:// Quest address. Plain http LAN will not allow the mic.');
    return;
  }
  try{
    localStream = await navigator.mediaDevices.getUserMedia({
      audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true }, video:false });
  }catch(err){
    voiceStatus('Mic permission denied or no mic found ('+err.name+'). You can still play and text-chat.');
    return;
  }
  voiceOn = true; voiceMuted = false;
  try{
    audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)();
    await audioCtx.resume();
    const src = audioCtx.createMediaStreamSource(localStream);
    localAnalyser = audioCtx.createAnalyser(); localAnalyser.fftSize = 512;
    localAnalyserData = new Uint8Array(localAnalyser.fftSize);
    src.connect(localAnalyser); // analyser only — never routed to speakers (no echo of yourself)
  }catch{}
  updateVoiceButton(); sendVoiceState(); renderVoiceRoster(); startSpeakingWatch();
  voiceStatus('Mic on. Friends who enable their mic can hear you. Tap the mic button to mute.');
  ensureVoicePeers(); callRemotePeers();
}
function setMuted(m){
  voiceMuted = m;
  if(localStream) localStream.getAudioTracks().forEach(t=>t.enabled=!m);
  if(m && iAmSpeaking){ iAmSpeaking=false; }
  updateVoiceButton(); sendVoiceState(); renderVoiceRoster();
}
function disableVoice(){
  for(const id of [...peers.keys()]) closePeer(id, true);
  if(localStream) localStream.getTracks().forEach(t=>t.stop());
  localStream=null; voiceOn=false; voiceMuted=true; iAmSpeaking=false;
  stopSpeakingWatch(); updateVoiceButton(); sendVoiceState(); renderVoiceRoster();
}
$('voicebtn').onclick = async ()=>{
  if(!voiceOn) return enableVoice();
  setMuted(!voiceMuted);
};
$('voicebtn').addEventListener('contextmenu', e=>{ e.preventDefault(); if(voiceOn){ disableVoice(); voiceStatus('Mic off.'); } });

function signal(to, type, payload){ return post('/api/voice-signal', { from:myId, to, type, payload }); }
function closePeer(id, tell=false){
  const p = peers.get(id); if(!p) return;
  if(tell) signal(id,'bye',{});
  try{ p.pc.close(); }catch{}
  if(p.audio){ p.audio.pause(); p.audio.srcObject=null; p.audio.remove(); }
  peers.delete(id);
}
function makePeer(id){
  // No STUN/TURN needed on the same Wi-Fi: host candidates connect directly.
  const pc = new RTCPeerConnection({ iceServers: PEER_CFG.config.iceServers });
  const entry = { pc, audio:null, pendingIce:[], analyser:null, data:null };
  peers.set(id, entry);
  if(localStream) localStream.getTracks().forEach(t=>pc.addTrack(t, localStream));
  pc.onicecandidate = e=>{ if(e.candidate) signal(id,'ice', e.candidate.toJSON()); };
  pc.ontrack = e=>{
    if(!entry.audio){
      entry.audio = document.createElement('audio');
      entry.audio.autoplay = true; entry.audio.playsInline = true;
      document.body.appendChild(entry.audio);
    }
    entry.audio.srcObject = e.streams[0];
    entry.audio.play().catch(()=>voiceStatus('Tap anywhere once if you cannot hear your friend (browser audio rule).'));
    try{
      if(audioCtx){
        const src = audioCtx.createMediaStreamSource(e.streams[0]);
        entry.analyser = audioCtx.createAnalyser(); entry.analyser.fftSize = 512;
        entry.data = new Uint8Array(entry.analyser.fftSize);
        src.connect(entry.analyser);
      }
    }catch{}
  };
  pc.onconnectionstatechange = ()=>{
    if(['failed','disconnected','closed'].includes(pc.connectionState)){
      // keep entry for a possible re-offer unless truly closed
      if(pc.connectionState==='closed') closePeer(id);
    }
  };
  return entry;
}
async function ensureVoicePeers(){
  if(!voiceOn || !myId || !serverJoined) { callRemotePeers(); return; }
  const wanted = new Set(latestPlayers.filter(p=>p.id!==myId && p.voice).map(p=>p.id));
  for(const id of [...peers.keys()]) if(!wanted.has(id)) closePeer(id);
  for(const id of wanted){
    if(peers.has(id)) continue;
    const entry = makePeer(id);
    // Deterministic initiator (smaller id offers) so both sides never offer at once.
    if(myId < id){
      try{
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        await signal(id,'offer', entry.pc.localDescription.toJSON());
      }catch(err){ voiceStatus('Voice connect failed: '+err.message); }
    }
  }
}
async function onVoiceSignal(msg){
  if(!voiceOn || !msg || msg.from===myId) return;
  const id = msg.from;
  if(msg.type==='bye'){ closePeer(id); return; }
  let entry = peers.get(id) || makePeer(id);
  try{
    if(msg.type==='offer'){
      await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
      for(const c of entry.pendingIce.splice(0)) await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(()=>{});
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      await signal(id,'answer', entry.pc.localDescription.toJSON());
    } else if(msg.type==='answer'){
      await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
      for(const c of entry.pendingIce.splice(0)) await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(()=>{});
    } else if(msg.type==='ice'){
      if(entry.pc.remoteDescription) await entry.pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(()=>{});
      else entry.pendingIce.push(msg.payload);
    }
  }catch(err){ /* stale/duplicate signal during reconnect: next players update re-ensures peers */ }
}
// distance-based volume: closer friend = louder (updated in render loop)
function updateVoiceVolumes(){
  for(const [id,entry] of peers){
    if(!entry.audio) continue;
    const a = avatars.get(id);
    if(!a){ entry.audio.volume = 1; continue; }
    const d = Math.hypot(rig.position.x-a.position.x, rig.position.z-a.position.z);
    entry.audio.volume = Math.max(.12, Math.min(1, 9/(9+d)));
  }
}
updateVoiceButton();
setTimeout(()=>{ try{wireAiPanel();}catch(e){} },0);



// ---------- LIVE UPDATES + REPORT TO MUSE ----------
let gameVersion='?';
async function refreshVersion(){
  try{ const r=await (await fetch(serverJoined?'/api/version':'./version.json')).json().then(j=>j.version&&typeof j.version==='string'?{version:j}:j);
    gameVersion=r.version.version;
    $('ver').textContent='v'+gameVersion;
    const isHost=serverJoined&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    $('updatebtn').style.display=isHost?'':'none';
    if(r.update&&r.update.available) $('updatebtn').textContent='🔄 Update to v'+r.update.available.version;
    else $('updatebtn').textContent='🔄 Check update';
    return r;
  }catch{ return null; }
}
refreshVersion(); setInterval(refreshVersion,30000);
async function checkHostedPatch(){ if(serverJoined) return;
  try{ const m=await (await fetch('https://raw.githubusercontent.com/David-f160/vibe-game-maker/main/patch/manifest.json?t='+Date.now())).json();
    const cur=await (await fetch('./version.json?t='+Date.now())).json();
    if(m.version && cur.version && m.version!==cur.version && !sessionStorage.getItem('vibe-patched-'+m.version)){
      sessionStorage.setItem('vibe-patched-'+m.version,'1');
      chatLine('🔄','Live patch v'+m.version+' — reloading with the fix!');
      setTimeout(()=>location.replace(location.pathname+'?v='+m.version+(roomCode?'&room='+roomCode:'')),1500);
    } }catch{} }
setTimeout(checkHostedPatch,4000); setInterval(checkHostedPatch,120000);
function onLiveUpdate(d){
  const t=$('updatetoast');
  t.textContent=`🔄 Live patch v${d.version} from Muse! ${d.notes||''} Reloading in 3… (world + name kept)`;
  t.style.display='block';
  try{ sessionStorage.setItem('vibe-name',myName); sessionStorage.setItem('vibe-autojoin','1'); }catch{}
  setTimeout(()=>location.reload(),3000);
}
$('updatebtn').onclick=async()=>{
  $('updatebtn').textContent='🔄 Checking…';
  const r=await post('/api/update/check',{apply:true});
  if(r&&r.status==='applied') return; // SSE update event reloads us
  await refreshVersion();
  chatLine('🔄', r?('Update check: '+r.status+(r.error?' — '+r.error:'')+(r.available?' v'+r.available.version+' available':'')):'Update check failed (host only?)');
};
// report modal
$('reportbtn').onclick=()=>{ $('report').style.display='flex'; $('reporttext').focus(); };
$('reportcancel').onclick=()=>{ $('report').style.display='none'; };
$('reportsend').onclick=async()=>{
  const text=$('reporttext').value.trim(); if(!text){ $('reportnote').textContent='Type something first 🙂'; return; }
  $('reportnote').textContent='Sending…';
  let shot=null;
  if($('reportshot').checked){ try{ renderer.render(scene,camera); shot=renderer.domElement.toDataURL('image/png'); }catch{} }
  const r=await post('/api/feedback',{ name:myName, text, screenshot:shot,
    state:{ version:gameVersion, objects:world.size, players:latestPlayers.map(p=>p.name),
      pos:{x:+rig.position.x.toFixed(1),y:+rig.position.y.toFixed(1),z:+rig.position.z.toFixed(1)},
      vr:!!renderer.xr.isPresenting, ua:navigator.userAgent.slice(0,120), at:new Date().toISOString() }});
  if(r&&r.ok){
    $('reportnote').innerHTML=`✅ Saved! Report code <b>${r.id}</b><br>Now tell Muse in chat: “report ${r.id}: ${text.replace(/</g,'&lt;')}” — Muse fixes it, publishes a patch, and this game reloads with the fix live.`;
    $('reporttext').value='';
    setTimeout(()=>{ $('report').style.display='none'; $('reportnote').textContent=''; },6000);
  } else $('reportnote').textContent='No host server here — copy this and tell Muse in chat: report: '+text;
};

// ---------- prompt -> world (local vibe builder: keywords shape the world) ----------
const THEMES = {
  candy:  { sky:0xffc7e8, ground:0xff9fd0, colors:['#ff6b9d','#ffa502','#eccc68','#7bed9f','#70a1ff','#e056fd'], shapes:['sphere','cone','crystal','torus','bounce'] },
  space:  { sky:0x0b0e2a, ground:0x3a3f6b, colors:['#a29bfe','#74b9ff','#dfe6e9','#fd79a8','#ffeaa7'], shapes:['crystal','sphere','portal','cylinder','torus'] },
  lava:   { sky:0x2a0e0e, ground:0x4a2c2c, colors:['#ff4757','#ff6348','#ffa502','#2f3542','#e84118'], shapes:['cone','lava','crystal','box','ramp'] },
  forest: { sky:0x9fd8a8, ground:0x3e8e4f, colors:['#27ae60','#2ecc71','#8b5a2b','#f1c40f','#16a085'], shapes:['tree','sphere','crystal','cylinder','cone'] },
  ocean:  { sky:0x7fd4ff, ground:0x1e90c8, colors:['#00b8d4','#48dbfb','#1dd1a1','#feca57','#ff9ff3'], shapes:['sphere','torus','crystal','cone','bounce'] },
  castle: { sky:0xc7d2fe, ground:0x8a8fa8, colors:['#95a5a6','#bdc3c7','#e74c3c','#f39c12','#8e44ad'], shapes:['box','cylinder','cone','ramp','portal'] },
};
let seed = 42;
const rnd = ()=>{ seed=(seed*1103515245+12345)%2147483648; return seed/2147483648; };

function buildWorld(promptText){
  const t = (promptText||'').toLowerCase();
  let themeName = Object.keys(THEMES).find(k=>t.includes(k)) || 'candy';
  if(/mountain|hill|climb/.test(t)) themeName = themeName==='candy'?'candy':themeName;
  const th = THEMES[themeName];
  seed = [...t].reduce((a,c)=>a+c.charCodeAt(0), 7) || 42;
  scene.background.set(th.sky); scene.fog.color.set(th.sky);
  ground.material.color.set(th.ground);
  const objs = [];
  const add=(shape,x,y,z,s=1,color)=>objs.push({id:crypto.randomUUID(),shape,tag:'world',
    color:color||th.colors[Math.floor(rnd()*th.colors.length)],x,y,z,s,ry:rnd()*Math.PI});
  const tall = /mountain|tower|climb|sky/.test(t);
  // platform spiral / mountain path
  const steps = tall?26:14;
  for(let i=0;i<steps;i++){
    const a=i*.55, r=tall?16-i*.45:8+rnd()*16, y=tall?i*.75:.4+rnd()*1.6;
    add(i%3?'box':'cylinder', Math.cos(a)*r, y, Math.sin(a)*r, 1.6+rnd()*1.4);
    if(i%4===0) add('gem', Math.cos(a)*r, y+1.1, Math.sin(a)*r, 1);
    if(/bounce|jelly|trampoline/.test(t) && i%5===2) add('bounce', Math.cos(a)*(r+3), .2, Math.sin(a)*(r+3), 1.4);
  }
  // scatter scenery
  const n = /forest|trees|jungle/.test(t)?46:30;
  for(let i=0;i<n;i++){
    const a=rnd()*Math.PI*2, r=6+rnd()*32;
    const shape = th.shapes[Math.floor(rnd()*th.shapes.length)];
    add(shape, Math.cos(a)*r, shape==='tree'?1.2:.6, Math.sin(a)*r, .8+rnd()*1.8);
  }
  if(/lava|fire|volcano/.test(t)) for(let i=0;i<10;i++){const a=rnd()*6.28,r=8+rnd()*26;add('lava',Math.cos(a)*r,.12,Math.sin(a)*r,1.6+rnd()*2,'#ff4400');}
  if(/ring|portal|goal|finish/.test(t)||true) add('portal', 0, tall?steps*.75+1.4:2.2, tall?0:-14, 1.6, '#aa44ff');
  for(let i=0;i<6;i++){const a=rnd()*6.28,r=4+rnd()*20;add('gem',Math.cos(a)*r,1,Math.sin(a)*r,1,'#00e5ff');}
  return objs;
}
function template(name){ return buildWorld(name + (name==='candy'?' mountain bounce portal':name==='space'?' portal':'')); }

// ---------- UI ----------
let selShape='crystal', selColor='#ff9f43', selScale=1;
const palette=$('palette');
for(const [key,def] of Object.entries(SHAPES)){
  const b=document.createElement('button'); b.textContent=def.label; b.dataset.shape=key;
  if(key===selShape)b.classList.add('on');
  b.onclick=()=>{ selShape=key; palette.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.shape===key)); };
  palette.appendChild(b);
}
const colorIn=document.createElement('input'); colorIn.type='color'; colorIn.value=selColor;
colorIn.oninput=()=>selColor=colorIn.value; palette.appendChild(colorIn);
const scaleIn=document.createElement('input'); scaleIn.type='range'; scaleIn.min=.4; scaleIn.max=3; scaleIn.step=.1; scaleIn.value=1;
scaleIn.title='Size'; scaleIn.oninput=()=>selScale=+scaleIn.value; palette.appendChild(scaleIn);

$('make').onclick=()=>{
  const p=$('prompt').value.trim(); if(!p)return;
  aiBuild(p, 'typed');
};
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter')$('make').click();});
$('template').onchange=e=>{ if(!e.target.value)return;
  const objs=template(e.target.value); loadWorld(objs); sendAction('load',{objects:objs}); e.target.value=''; };
$('clear').onclick=()=>{ loadWorld([]); sendAction('clear'); };
function sendChat(){ const v=$('chatin').value.trim(); if(!v)return; $('chatin').value='';
  if(!serverJoined) chatLine(myName,v); sendAction('chat',{id:myId,name:myName,text:v});
  if(isAiCommand(v)) setTimeout(()=>aiCommand(v,'chat'),60); }
$('send').onclick=sendChat;
$('chatin').addEventListener('keydown',e=>{if(e.key==='Enter')sendChat();});

// ---------- talk to AI (speech -> build/remix; AI replies shown + spoken) ----------
// Mic is used ONLY while listening, after the player taps/holds 🤖 and grants permission.
// While listening, voice-chat sending is auto-muted so your friend doesn't hear your
// commands (and the AI doesn't hear itself); your previous mute state is restored after.
let aiVoiceOn = true;
function aiStatus(msg){
  const el=$('aistatus'); if(!el) return;
  el.textContent = msg||''; el.style.display = msg?'block':'none';
}
// floating reply bubble in 3D so it's readable inside VR too
const aiBubble = (()=>{ 
  const c=document.createElement('canvas'); c.width=1024; c.height=192;
  const tex=new THREE.CanvasTexture(c);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
  sp.scale.set(4.4,.82,1); sp.visible=false; sp.renderOrder=99; scene.add(sp);
  return { sp, c, tex, until:0 };
})();
function showAiBubble(text){
  const g=aiBubble.c.getContext('2d'); g.clearRect(0,0,1024,192);
  g.fillStyle='rgba(20,10,40,.85)';
  g.beginPath(); g.roundRect(6,6,1012,180,36); g.fill();
  g.strokeStyle='#e056fd'; g.lineWidth=5; g.stroke();
  g.fillStyle='#fff'; g.font='bold 44px system-ui'; g.textAlign='center';
  // simple word wrap, max 3 lines
  const words=('🤖 '+text).split(' '); const lines=[]; let line='';
  for(const w of words){ if((line+' '+w).length>38){ lines.push(line); line=w; } else line=line?line+' '+w:w; }
  if(line) lines.push(line);
  lines.slice(0,3).forEach((l,i)=>g.fillText(l,512,70+i*52));
  aiBubble.tex.needsUpdate=true;
  const dir=new THREE.Vector3(); camera.getWorldDirection(dir);
  const pos=new THREE.Vector3(); camera.getWorldPosition(pos);
  aiBubble.sp.position.copy(pos).addScaledVector(dir,4.2); aiBubble.sp.position.y+=.6;
  aiBubble.sp.visible=true; aiBubble.until=performance.now()+6000;
}
function aiReply(text){
  chatLine('🤖 AI', text);
  sendAction('chat',{id:myId,name:'🤖 AI',text});
  aiStatus('🤖 '+text);
  showAiBubble(text);
  if(aiVoiceOn && 'speechSynthesis' in window){
    try{
      speechSynthesis.cancel();
      const u=new SpeechSynthesisUtterance(text);
      u.rate=1.05; u.pitch=1.1;
      speechSynthesis.speak(u);
    }catch{}
  }
}
$('aivoicebtn').onclick=()=>{
  aiVoiceOn=!aiVoiceOn;
  $('aivoicebtn').textContent = aiVoiceOn?'🔊 AI voice':'🔇 AI voice';
  if(!aiVoiceOn && 'speechSynthesis' in window) speechSynthesis.cancel();
};
// ---------- AI command engine (chat + prompt + voice all land here) ----------
// Understands specific commands and does them NEAR the player, then replies
// naming exactly what changed. Not a cloud LLM: a real intent parser over the
// game's shapes/structures, so "build a red house" builds a red house in
// front of you instead of scattering 14 random things.
const AI_COLORS={red:'#e84118',orange:'#ff9f43',yellow:'#feca57',gold:'#f6b93b',green:'#27ae60',
  blue:'#54a0ff',purple:'#a55eea',pink:'#fd79a8',white:'#f5f6fa',black:'#2f3542',brown:'#8b5a2b',
  cyan:'#00d2d3',teal:'#1dd1a1',gray:'#95a5a6',grey:'#95a5a6',silver:'#dfe6e9',lime:'#badc58',magenta:'#e056fd'};
const AI_SHAPES=[ // [words, shape, singular, plural]
  [/\b(enemies|enemy|monsters?|zombies?|creepers?|bad guys?)\b/,'enemy','enemy','enemies'],
  [/\b(bounce pads?|trampolines?|jelly pads?)\b/,'bounce','bounce pad','bounce pads'],
  [/\b(trees?|pines?)\b/,'tree','tree','trees'],
  [/\b(gems?|diamonds?|jewels?)\b/,'gem','gem','gems'],
  [/\b(crystals?)\b/,'crystal','crystal','crystals'],
  [/\b(portals?|gates?)\b/,'portal','portal','portals'],
  [/\b(lava|fire pits?)\b/,'lava','lava pool','lava pools'],
  [/\b(ramps?|slides?)\b/,'ramp','ramp','ramps'],
  [/\b(rings?|donuts?|hoops?)\b/,'torus','ring','rings'],
  [/\b(pillars?|columns?|cylinders?)\b/,'cylinder','pillar','pillars'],
  [/\b(cones?|spikes?)\b/,'cone','cone','cones'],
  [/\b(balls?|spheres?|orbs?)\b/,'sphere','ball','balls'],
  [/\b(boxes|box|blocks?|cubes?|platforms?)\b/,'box','box','boxes'],
];
let lastAiCommand='', lastAiBatch=[], aiUndoStack=[], playerSpeedMul=1, playerJumpVel=6.2, enemyBumpAt=0;
const aiRnd=(a,b)=>a+Math.random()*(b-a);
let aiOrigin=null; // {x,z,yaw} when building for the Quest friend
function aiFront(dist=7){ const oy=aiOrigin?aiOrigin.yaw:yaw;
  const ox=aiOrigin?aiOrigin.x:rig.position.x, oz=aiOrigin?aiOrigin.z:rig.position.z;
  const f={x:-Math.sin(oy),z:-Math.cos(oy)}, r={x:Math.cos(oy),z:-Math.sin(oy)};
  return {cx:ox+f.x*dist, cz:oz+f.z*dist, f, r, oy}; }
function aiCount(t, def=1){
  const m=t.match(/\b(\d{1,3})\b/); if(m) return Math.min(40,Math.max(1,+m[1]));
  const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,
    fifteen:15,twenty:20,couple:2,few:3,some:5,several:6,many:12,lots:14,tons:16};
  for(const [w,n] of Object.entries(words)) if(new RegExp('\\b'+w+'\\b').test(t)) return n;
  if(/\b(a|an|one)\b/.test(t)) return 1;
  return def;
}
function aiColor(t){ for(const [name,hex] of Object.entries(AI_COLORS))
  if(new RegExp('\\b'+name+'\\b').test(t)) return {name,hex}; return null; }
function aiShape(t){ for(const [re,shape,one,many] of AI_SHAPES) if(re.test(t)) return {shape,one,many}; return null; }
function aiScale(t){ if(/\b(huge|giant|massive|enormous)\b/.test(t))return 2.6;
  if(/\b(big|large)\b/.test(t))return 1.8; if(/\b(tiny|mini)\b/.test(t))return .45;
  if(/\b(small|little)\b/.test(t))return .7; return 1; }
function aiY(shape,s){ return shape==='tree'?1.2*s:shape==='portal'?1.5*s:shape==='lava'?.12:
  shape==='bounce'?.25:shape==='enemy'?.8*s:.6*s; }
function aiSnapshot(){ aiUndoStack.push({objects:[...world.values()].map(w=>({...w.data})),
    sky:'#'+scene.background.getHexString(), ground:'#'+ground.material.color.getHexString()});
  aiUndoStack=aiUndoStack.slice(-12); }
function aiSyncWorld(){ sendAction('load',{objects:[...world.values()].map(w=>w.data)}); }
function aiTargets(t){
  let list=[...world.values()].map(w=>w.data);
  const sh=aiShape(t), col=aiColor(t);
  if(sh) list=list.filter(o=>o.shape===sh.shape);
  if(/\b(red|orange|yellow|gold|green|blue|purple|pink|white|black|brown|cyan|teal|gray|grey|silver|lime|magenta)\b/.test(t)
     && col && !/\b(to|into)\s+(red|orange|yellow|gold|green|blue|purple|pink|white|black|brown|cyan|teal|gray|grey|silver|lime|magenta)\b/.test(t))
    list=list.filter(o=>o.color.toLowerCase()===col.hex);
  list.sort((a,b)=>Math.hypot(a.x-rig.position.x,a.z-rig.position.z)-Math.hypot(b.x-rig.position.x,b.z-rig.position.z));
  return {list,sh,col};
}
function aiPick(t, defN){
  const {list,sh,col}=aiTargets(t);
  if(/\b(all|every|everything)\b/.test(t)) return {picked:list,sh,col,all:true};
  if(/\b(last|that|it|nearest|closest)\b/.test(t) && !/\d/.test(t))
    return {picked:list.slice(0,1),sh,col};
  const hasCount=/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|couple|few|some|several)\b/.test(t);
  if(sh && !hasCount && t.includes(sh.many)) return {picked:list,sh,col,all:true};
  const n=aiCount(t,defN);
  return {picked:list.slice(0,n),sh,col};
}
function aiDescribe(picked,sh){
  if(sh) return picked.length===1?`the nearest ${sh.one}`:`${picked.length} ${sh.many}`;
  return picked.length===1?'the nearest thing':`${picked.length} nearest things`;
}
// place shapes in a visible arc/ring near the player (never random far scatter)
function aiAddShapes(t, sh, n, col, scale){
  const ids=[]; const around=/\b(around|surround|ring|circle)\b/.test(t)||sh.shape==='enemy';
  const everywhere=/\b(everywhere|all over|random)\b/.test(t);
  const {cx,cz,f,r}=aiFront(6.5);
  for(let i=0;i<n;i++){
    let x,z;
    if(everywhere){ const a=Math.random()*6.28,d=aiRnd(5,32);
      x=rig.position.x+Math.cos(a)*d; z=rig.position.z+Math.sin(a)*d; }
    else if(around){ const a=(i/n)*6.28+.4, d=5.5;
      x=rig.position.x+Math.cos(a)*d; z=rig.position.z+Math.sin(a)*d; }
    else { const cols=Math.ceil(Math.sqrt(n)), row=Math.floor(i/cols), c=i%cols;
      const side=(c-(cols-1)/2)*2.3, fwd=row*2.3;
      x=cx+r.x*side+f.x*fwd; z=cz+r.z*side+f.z*fwd; }
    const s=scale*aiRnd(.9,1.15);
    const color=col?col.hex:['#ff6b9d','#ffa502','#7bed9f','#70a1ff','#e056fd','#feca57'][i%6];
    ids.push(place(sh.shape,color,x,aiY(sh.shape,s),z,s,undefined,'ai').id);
  }
  lastAiBatch=ids;
  const where=everywhere?'all around the world':around?'in a ring around you':'right in front of you';
  const what=n===1?`a ${col?col.name+' ':''}${sh.one}`:`${n} ${col?col.name+' ':''}${sh.many}`;
  return `Spawned ${what} ${where}${sh.shape==='enemy'?' — they chase you, run! 👾':''}`;
}
// ---- structures: built piece by piece in front of the player ----
function aiBuilder(dist=10, clearR=8, corridor=0){
  const K=(typeof learnState!=='undefined'&&learnState.prefs.scale)||1; // learned size taste
  dist*=K; clearR*=K; corridor*=K;
  const {cx,cz,f,r,oy}=aiFront(dist); const ids=[]; let cleared=0;
  for(const w of [...world.values()]){
    const dx=w.data.x-cx, dz=w.data.z-cz;
    const side=dx*r.x+dz*r.z, fwd=dx*f.x+dz*f.z;
    const clearable=w.data.tag==='world'||!w.data.tag&&
      ['sphere','cone','crystal','torus','gem','bounce'].includes(w.data.shape);
    const hit=clearable&&(corridor ? (Math.abs(side)<corridor && fwd>-20 && fwd<20)
                       : Math.hypot(dx,dz)<clearR);
    if(hit){ removeObject(w.data.id); sendAction('remove',{id:w.data.id}); cleared++; } }
  const add=(shape,color,side,fwd,y,sc=1,ry=0,opts={})=>{
    const o2={...opts};
    for(const k of ['sx','sy','sz']) if(o2[k]!=null) o2[k]=+(o2[k]*K).toFixed(3);
    const o=place(shape,color,cx+r.x*side*K+f.x*fwd*K,y*K,cz+r.z*side*K+f.z*fwd*K,sc*K,oy+ry,'structure',o2);
    ids.push(o.id); return o; };
  return {add,ids,cleared,K,done(detail){ lastAiBatch=ids;
    return {count:ids.length,detail:detail+(cleared?`, cleared ${cleared} old things to make space`:'')}; }};
}
function aiStructure(kind,t,col){
  const main=col?col.hex:null;
  if(kind==='house'||kind==='treehouse'){
    // Real house: floor you stand on, door you walk through, stairs to a
    // loft, pitched roof. Dimensions in metres, front (-z) faces player.
    const b=aiBuilder(12,8.5), wall=main||'#f2d8a7', roofC='#b03a2e', wood='#8b5a2b';
    const detail=(typeof learnState!=='undefined'&&learnState.prefs.detail)||1;
    if(kind==='treehouse'){
      b.add('cylinder',wood,0,0,1.6,1,0,{sx:2.2,sy:2,sz:2.2,mat:'wood'});       // trunk
      b.add('sphere','#2e7d32',0,0,8.6,1,0,{sx:7,sy:3.4,sz:7,mat:'leaf',solid:false});
      for(let i=0;i<7;i++) b.add('box',wood,2.9,-3.4+i*.95,.25+i*.48,1,0,{sx:1.3,sy:.22,sz:1,mat:'planks'}); // stair steps up
    }
    const y0=kind==='treehouse'?3.3:0;                       // floor top height
    // floor slab (standable) + porch + entry steps
    b.add('box',wood,0,0,y0-.2,1,0,{sx:9.4,sy:.4,sz:7.8,mat:'planks',role:'floor'});
    if(kind==='house'){
      b.add('box',wood,0,-4.6,-.14,1,0,{sx:3.4,sy:.28,sz:1.1,mat:'planks'});    // porch top 0
      b.add('box','#a67c52',0,-5.5,-.32,1,0,{sx:2.6,sy:.24,sz:.9,mat:'planks'}); // step
      b.add('cylinder',wood,-1.5,-5,.9,1,0,{sx:.5,sy:1.6,sz:.5,mat:'wood'});
      b.add('cylinder',wood,1.5,-5,.9,1,0,{sx:.5,sy:1.6,sz:.5,mat:'wood'});
      b.add('box',roofC,0,-4.9,2.85,1,0,{sx:3.8,sy:.18,sz:2,rx:.35,mat:'roof'}); // porch roof
    }
    const wallMat=main?'plaster':'plaster', H=3.2, top=y0+H;
    // back + side walls (solid, full height)
    b.add('box',wall,0,3.75,y0+H/2,1,0,{sx:9.4,sy:H,sz:.3,mat:wallMat,role:'wall'});
    b.add('box',wall,-4.55,0,y0+H/2,1,0,{sx:.3,sy:H,sz:7.8,mat:wallMat,role:'wall'});
    b.add('box',wall,4.55,0,y0+H/2,1,0,{sx:.3,sy:H,sz:7.8,mat:wallMat,role:'wall'});
    // front wall: two segments + lintel over a real 1.3m doorway
    b.add('box',wall,-2.68,-3.75,y0+H/2,1,0,{sx:4.05,sy:H,sz:.3,mat:wallMat,role:'wall'});
    b.add('box',wall,2.68,-3.75,y0+H/2,1,0,{sx:4.05,sy:H,sz:.3,mat:wallMat,role:'wall'});
    b.add('box',wall,0,-3.75,y0+2.35+.425,1,0,{sx:1.3,sy:.85,sz:.3,mat:wallMat,role:'wall'});
    // open door panel swung inside + handle
    b.add('box','#6d4c2f',-.95,-3.15,y0+1.15,1,.7,{sx:1.15,sy:2.3,sz:.09,mat:'wood'});
    b.add('sphere','#f6b93b',-.45,-2.85,y0+1.1,.16);
    // windows: glass (see-through, non-solid) + frames + sills, front & sides
    const win=(side,fwd,ry)=>{
      b.add('box','#aee2ff',side,fwd,y0+1.9,1,ry,{sx:1.5,sy:1.3,sz:.08,mat:'glass',solid:false});
      b.add('box','#ffffff',side,fwd,y0+2.6,1,ry,{sx:1.7,sy:.14,sz:.16,mat:'wood'});
      b.add('box','#ffffff',side,fwd,y0+1.2,1,ry,{sx:1.7,sy:.14,sz:.2,mat:'wood'});
      b.add('box','#ffffff',side,fwd,y0+1.9,1,ry,{sx:.1,sy:1.3,sz:.12,mat:'wood',solid:false});
    };
    win(-2.7,-3.78,0); win(2.7,-3.78,0); win(-4.58,.6,Math.PI/2); win(4.58,.6,Math.PI/2);
    // pitched roof: two standable slabs + ridge + gable wedges + chimney
    b.add('box',roofC,0,-2.05,top+.95,1,0,{sx:10,sy:.24,sz:4.9,rx:.58,mat:'roof',role:'roof'});
    b.add('box',roofC,0,2.05,top+.95,1,0,{sx:10,sy:.24,sz:4.9,rx:-.58,mat:'roof',role:'roof'});
    b.add('box','#7b241c',0,0,top+2.05,1,0,{sx:10.1,sy:.3,sz:.5,mat:'roof',role:'roof'});
    b.add('wedge',wall,-4.55,0,top,1,0,{sx:.3,sy:2,sz:7.5,mat:wallMat,role:'wall'});
    b.add('wedge',wall,4.55,0,top,1,0,{sx:.3,sy:2,sz:7.5,mat:wallMat,role:'wall'});
    b.add('box','#95a5a6',3,1.8,top+1.7,1,0,{sx:.8,sy:2.4,sz:.8,mat:'brick'});
    b.add('box','#7f8c8d',3,1.8,top+3,1,0,{sx:1.05,sy:.22,sz:1.05,mat:'stone'});
    // interior: rug, sofa, table+chairs, kitchen counter, fireplace, lamp
    b.add('box','#c0392b',-1.6,-.6,y0+.05,1,0,{sx:3.6,sy:.1,sz:2.6,mat:'plain',solid:false});
    b.add('box','#2980b9',-3.6,-.6,y0+.45,1,0,{sx:1.1,sy:.9,sz:2.8,mat:'plain'});      // sofa seat
    b.add('box','#2471a3',-4.15,-.6,y0+.95,1,0,{sx:.35,sy:1.1,sz:2.8,mat:'plain'});    // sofa back
    b.add('box',wood,-1.4,-.6,y0+.75,1,0,{sx:1.9,sy:.14,sz:1.1,mat:'wood'});           // table top (standable)
    for(const [lx,lz] of [[-.8,-.45],[.8,-.45],[-.8,.45],[.8,.45]])
      b.add('box',wood,-1.4+lx,-.6+lz,y0+.36,1,0,{sx:.12,sy:.72,sz:.12,mat:'wood'});
    b.add('box','#e67e22',-1.4,-1.75,y0+.45,1,0,{sx:.55,sy:.9,sz:.55,mat:'wood'});      // chair
    b.add('box','#e67e22',-1.4,.55,y0+.45,1,0,{sx:.55,sy:.9,sz:.55,mat:'wood'});
    b.add('box','#ecf0f1',3.4,3.1,y0+.55,1,0,{sx:2.2,sy:1.1,sz:.9,mat:'concrete'});    // kitchen counter
    b.add('box','#2f3542',2.6,3.1,y0+1.14,1,0,{sx:.7,sy:.08,sz:.7,mat:'metal',solid:false}); // stove
    b.add('box','#7f8c8d',-4.15,2.9,y0+1,1,0,{sx:.7,sy:2,sz:1.6,mat:'stone'});         // fireplace
    b.add('lava','#ff6b35',-3.75,2.9,y0+.3,1,0,{sx:.5,sy:.5,sz:1,mat:'plain'});
    b.add('cylinder','#2f3542',.6,-2.6,y0+.85,1,0,{sx:.14,sy:1.7,sz:.14,mat:'metal'}); // lamp stand
    b.add('gem','#ffeaa7',.6,-2.6,y0+1.85,.75);
    if(detail>=1){ // bookshelf with colorful books + plant + picture
      b.add('box',wood,4.15,-2.2,y0+1.1,1,0,{sx:.45,sy:2.2,sz:1.6,mat:'wood'});
      ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c'].forEach((c,i)=>
        b.add('box',c,3.88,-2.75+i*.22,y0+1.35,1,0,{sx:.14,sy:.65,sz:.18,mat:'plain',solid:false}));
      b.add('cylinder','#b03a2e',3.9,-3.1,y0+.3,1,0,{sx:.55,sy:.6,sz:.55,mat:'brick'});
      b.add('sphere','#27ae60',3.9,-3.1,y0+1,.75,0,{mat:'leaf',solid:false});
      b.add('box','#f39c12',-2,3.55,y0+2,1,0,{sx:1.6,sy:1.1,sz:.08,mat:'plain',solid:false});
    }
    // stairs up the right wall to a loft with a bed (all standable)
    for(let i=0;i<8;i++)
      b.add('box',wood,3.75,2.9-i*.62,y0+.17+i*.3,1,0,{sx:1.3,sy:.34+i*.0,sz:.66,mat:'planks',role:'stair'});
    // fix stair heights: each step top = y0+.34*(i+1) approx via sy/pos above is fine visually;
    b.add('box',wood,0,-1.2,y0+2.62,1,0,{sx:4.9,sy:.26,sz:4.6,mat:'planks',role:'floor'}); // loft floor (stairwell stays open at x>2.45)
    b.add('box',wood,2.45,-1.2,y0+3.15,1,0,{sx:.12,sy:.8,sz:4.6,mat:'wood',solid:false});     // railing
    b.add('box','#ecf0f1',1.2,-2.6,y0+2.95,1,0,{sx:1.7,sy:.4,sz:2.6,mat:'plain'});           // bed
    b.add('box','#3498db',1.2,-2.2,y0+3.2,1,0,{sx:1.75,sy:.16,sz:1.7,mat:'plain',solid:false}); // blanket
    b.add('box','#ffffff',1.2,-3.55,y0+3.22,1,0,{sx:1.1,sy:.22,sz:.6,mat:'plain',solid:false}); // pillow
    b.add('gem','#ffeaa7',1.2,-3.2,y0+3.5,.6);
    if(kind==='house'){
      b.add('tree','#27ae60',-6.4,-2,1.6,1.9,0,{mat:'leaf'});
      b.add('tree','#229954',6.6,-.6,1.4,1.6,0,{mat:'leaf'});
      for(let i=0;i<4;i++) b.add('cylinder','#dfe6e9',0,-6.6-i*1.5,.09,1,0,{sx:1.5,sy:.18,sz:1.5,mat:'stone'});
      b.add('box',wood,-5.8,2.6,.5,1,0,{sx:1.8,sy:1,sz:.14,mat:'wood'}); // fence bits
      b.add('box',wood,5.8,2.6,.5,1,0,{sx:1.8,sy:1,sz:.14,mat:'wood'});
      if(detail>=2){ b.add('sphere','#fd79a8',-5.6,-4.4,.5,.7,0,{mat:'leaf',solid:false});
        b.add('sphere','#feca57',5.6,-4.4,.5,.7,0,{mat:'leaf',solid:false});
        b.add('box','#2f3542',-1.9,-4.05,1.5,1,0,{sx:.5,sy:.7,sz:.12,mat:'metal',solid:false}); }
    }
    return b.done('standable floor, walk-through door, glass windows, sofa/table/kitchen/fireplace, stairs to a loft bed, pitched roof you can climb'+(kind==='treehouse'?', giant tree + entry stairs':', porch, path + trees'));
  }
  if(kind==='car'){
    const b=aiBuilder(9,6.5), body=main||'#c0392b';
    b.add('box',body,0,0,.72,1,0,{sx:2.1,sy:.75,sz:4.8,mat:'metal',role:'floor'});        // body (standable)
    b.add('wedge',body,0,-2.75,.35,1,0,{sx:2,sy:.75,sz:.9,mat:'metal'});                  // hood slope
    b.add('box','#aee2ff',0,.25,1.55,1,0,{sx:1.9,sy:.95,sz:2.2,mat:'glass',solid:false}); // cabin glass
    b.add('box',body,0,.25,2.12,1,0,{sx:2,sy:.18,sz:2.4,mat:'metal',role:'roof'});        // roof (standable)
    for(const [px,pz] of [[-.92,-.75],[.92,-.75],[-.92,1.25],[.92,1.25]])
      b.add('box',body,px,pz,1.55,1,0,{sx:.16,sy:.95,sz:.16,mat:'metal'});                // pillars
    b.add('box','#2f3542',-.5,.7,1.05,1,0,{sx:.7,sy:.5,sz:.7,mat:'plain'});               // seats
    b.add('box','#2f3542',.5,.7,1.05,1,0,{sx:.7,sy:.5,sz:.7,mat:'plain'});
    b.add('torus','#2f3542',-.5,-.55,1.45,.42,0,{rz:1.2,mat:'plain',solid:false});        // steering wheel
    for(const [sx,sz] of [[-1.08,-1.65],[1.08,-1.65],[-1.08,1.65],[1.08,1.65]]){
      b.add('torus','#1e272e',sx,sz,.55,.95,Math.PI/2,{mat:'plain'});                      // wheels
      b.add('cylinder','#dfe6e9',sx,sz,.55,1,0,{sx:.55,sy:.55,sz:.55,rz:Math.PI/2,mat:'metal'}); }
    b.add('gem','#ffeaa7',-.72,-2.55,.85,.65); b.add('gem','#ffeaa7',.72,-2.55,.85,.65);  // headlights
    b.add('box','#e84118',-.72,2.45,.9,1,0,{sx:.55,sy:.22,sz:.1,mat:'plain',solid:false});
    b.add('box','#e84118',.72,2.45,.9,1,0,{sx:.55,sy:.22,sz:.1,mat:'plain',solid:false});
    b.add('box','#2f3542',0,2.62,1.5,1,0,{sx:2.1,sy:.14,sz:.55,mat:'metal'});             // spoiler
    b.add('cylinder','#95a5a6',.75,2.6,.32,1,0,{sx:.28,sy:.28,sz:.7,rx:Math.PI/2,mat:'metal'}); // exhaust
    b.add('box','#57606f',-1.35,0,.28,1,0,{sx:.55,sy:.56,sz:1.4,mat:'metal'});            // side step up to roof
    return b.done('metal body, glass cabin with seats + steering wheel, 4 wheels, lights, spoiler — hood and roof are standable');
  }
  if(kind==='parkour'){
    const b=aiBuilder(20,0,5), cols=['#ff6b9d','#ffa502','#7bed9f','#70a1ff','#e056fd'];
    b.add('box','#2f3542',0,-14,.3,1,0,{sx:3.4,sy:.6,sz:3.4,mat:'concrete',role:'floor'}); // start pad
    for(let i=0;i<12;i++){ const side=Math.sin(i*1.15)*3.4, top=.9+i*.55;
      b.add('box',cols[i%5],side,-10.5+i*2.75,top-.45,1,0,{sx:2.3,sy:.9,sz:2.3,mat:'concrete',role:'floor'});
      b.add('cylinder','#57606f',side,-10.5+i*2.75,(top-.9)/2,1,0,{sx:.7,sy:Math.max(.4,top-.9),sz:.7,mat:'metal'});
      if(i%3===1) b.add('gem','#00e5ff',side,-10.5+i*2.75,top+.8,1);
      if(i===4||i===8) b.add('bounce','#e056fd',side+2.9,-10.5+i*2.75,.3,1.6); }
    b.add('box','#f6b93b',0,23.5,7.1,1,0,{sx:4,sy:.7,sz:4,mat:'concrete',role:'floor'});   // finish pad
    b.add('portal','#aa44ff',0,23.5,8.9,1.8);
    for(let i=0;i<7;i++) b.add('lava','#ff4400',i%2?7:-7,-10+i*5.2,.12,2.6);
    return b.done('12 standable platforms climbing to a finish pad + portal, gems, 2 bounce pads, lava below');
  }
  if(kind==='castle'||kind==='tower'){
    const b=aiBuilder(14,9.5), stone=main||'#a4b0be';
    if(kind==='tower'){
      b.add('cylinder',stone,0,0,3.4,1,0,{sx:6,sy:4.25,sz:6,mat:'stone',role:'wall'});   // tower body
      b.add('cylinder','#7f8c8d',0,0,7,1,0,{sx:6.8,sy:.5,sz:6.8,mat:'stone',role:'floor'}); // top deck
      for(let i=0;i<10;i++){ const a=i/10*6.283;
        b.add('box',stone,Math.cos(a)*3.15,Math.sin(a)*3.15,7.65,1,-a,{sx:1,sy:.85,sz:.45,mat:'stone'}); }
      b.add('cone','#8e44ad',0,0,9.6,2.6,0,{mat:'roof',solid:false});
      b.add('cylinder','#2f3542',0,0,11.6,1,0,{sx:.12,sy:1.6,sz:.12,mat:'metal',solid:false});
      b.add('box','#e84118',.55,0,12.1,1,0,{sx:1.1,sy:.6,sz:.06,mat:'plain',solid:false}); // flag
      for(let i=0;i<14;i++){ const a=i*.62;                                                 // spiral stairs outside
        b.add('box','#b08968',Math.cos(a)*3.9,Math.sin(a)*3.9,.25+i*.5,1,-a,{sx:1.5,sy:.5,sz:1.1,mat:'planks',role:'stair'}); }
      b.add('box','#6d4c2f',0,-2.85,1.15,1,0,{sx:1.3,sy:2.3,sz:.25,mat:'wood'});            // door
      b.add('gem','#ffeaa7',0,-3.6,2.9,.8);
      return b.done('stone tower, spiral stairs to a battlement deck, cone roof + flag');
    }
    // castle: curtain walls with walkable tops, gate, stairs up, 4 towers, keep
    const W=6.2, wallTop=3.4;
    const wallSeg=(side,fwd,sx,sz)=>b.add('box',stone,side,fwd,wallTop/2,1,0,{sx,sy:wallTop,sz,mat:'stone',role:'wall'});
    wallSeg(-3.6,-W,5.2,1.3); wallSeg(3.6,-W,5.2,1.3);                    // front (gate gap centre)
    b.add('box',stone,0,-W,3.05,1,0,{sx:2.2,sy:.7,sz:1.3,mat:'stone',role:'wall'}); // gate lintel
    wallSeg(0,W,13.7,1.3); wallSeg(-W,0,1.3,11.1); wallSeg(W,0,1.3,11.1);
    for(let i=-5;i<=5;i++){ if(i===0)continue;
      b.add('box',stone,i*1.25,-W,wallTop+.35,1,0,{sx:.8,sy:.7,sz:.5,mat:'stone'});   // battlements
      b.add('box',stone,i*1.25,W,wallTop+.35,1,0,{sx:.8,sy:.7,sz:.5,mat:'stone'}); }
    for(const [tx,tz] of [[-W,-W],[W,-W],[-W,W],[W,W]]){
      b.add('cylinder',stone,tx,tz,2.9,1,0,{sx:4.4,sy:3.6,sz:4.4,mat:'stone',role:'wall'});
      b.add('cylinder','#7f8c8d',tx,tz,6,1,0,{sx:5,sy:.45,sz:5,mat:'stone',role:'floor'});
      b.add('cone','#8e44ad',tx,tz,7.9,2,0,{mat:'roof',solid:false});
      b.add('gem','#ffeaa7',tx,tz,9.5,.8); }
    for(let i=0;i<8;i++)  // stairs inside front-left up to wall walk
      b.add('box','#b08968',-4.9,-4.6+i*.62,.22+i*.42,1,0,{sx:1.4,sy:.44,sz:.66,mat:'planks',role:'stair'});
    // keep in the courtyard: stone hall, door, roof terrace
    b.add('box',stone,1.8,2.6,2,1,0,{sx:5.4,sy:4,sz:4.4,mat:'stone',role:'wall'});
    b.add('box','#6d4c2f',1.8,.32,1.15,1,0,{sx:1.3,sy:2.3,sz:.25,mat:'wood'});
    b.add('box','#7f8c8d',1.8,2.6,4.2,1,0,{sx:6,sy:.4,sz:5,mat:'stone',role:'floor'});
    b.add('crystal','#74b9ff',1.8,2.6,5.2,1.3);
    b.add('box','#c0392b',-2.6,1.8,.55,1,0,{sx:2.6,sy:1.1,sz:1.4,mat:'wood'});   // courtyard table
    b.add('gem','#ffeaa7',-1.4,-4.9,2.6,.7); b.add('gem','#ffeaa7',1.4,-4.9,2.6,.7); // gate torches
    b.add('portal','#aa44ff',0,-8.6,1.8,1.6);
    return b.done('stone walls you can walk on top of, gate, stairs to the battlements, 4 roofed towers, keep with roof terrace');
  }
  if(kind==='bridge'){
    const b=aiBuilder(16,0,3.6);
    for(let i=0;i<11;i++){ b.add('box','#a67c52',0,-10.5+i*2.1,1.15,1.9);
      if(i%2===0){ b.add('cylinder','#8b5a2b',-1.5,-10.5+i*2.1,1.9,.9); b.add('cylinder','#8b5a2b',1.5,-10.5+i*2.1,1.9,.9); }
      if(i%3===0) b.add('lava','#ff4400',i%2?4.5:-4.5,-10.5+i*2.1,.12,2.4); }
    b.add('portal','#aa44ff',0,13.5,2.6,1.7);
    return b.done('11 planks over lava, rail posts + portal at the far end');
  }
  if(kind==='stairs'){
    const b=aiBuilder(14,0,3.4), cols=['#ff6b9d','#ffa502','#7bed9f','#70a1ff','#e056fd','#feca57'];
    for(let i=0;i<10;i++){ b.add('box',cols[i%6],0,-7.5+i*1.7,.55+i*.62,1.9);
      if(i%3===2)b.add('gem','#00e5ff',0,-7.5+i*1.7,1.7+i*.62,.9); }
    b.add('portal','#aa44ff',0,11,7.6,1.8);
    return b.done('10 rainbow steps up to a portal');
  }
  if(kind==='pyramid'){
    const b=aiBuilder(12,9), stone=main||'#eccc68';
    for(let lvl=0;lvl<5;lvl++){ const n=5-lvl;
      for(let x=0;x<n;x++)for(let z=0;z<n;z++)
        b.add('box',stone,(x-(n-1)/2)*1.7,(z-(n-1)/2)*1.7,.7+lvl*1.25,1.65); }
    b.add('crystal','#ffeaa7',0,0,7.6,1.5); b.add('portal','#aa44ff',0,-5.6,1.7,1.6);
    return b.done('5 stone layers, golden crystal on top + portal door');
  }
  if(kind==='rocket'||kind==='ufo'){
    const b=aiBuilder(11,8);
    if(kind==='ufo'){ b.add('torus',main||'#95a5a6',0,0,3.2,4.2); b.add('sphere','#74b9ff',0,0,4,2.2);
      for(let i=0;i<8;i++){const a=i/8*6.28;b.add('gem',i%2?'#ffeaa7':'#ff6b9d',Math.cos(a)*3.4,Math.sin(a)*3.4,2.7,.9);}
      b.add('bounce','#e056fd',0,0,.3,1.8);
      return b.done('hovering ring, glass dome, 8 lights + bounce pad underneath'); }
    b.add('cylinder',main||'#dfe6e9',0,0,3.1,2.5); b.add('cone','#e84118',0,0,6.6,2.1);
    b.add('crystal','#74b9ff',0,-1.35,4.2,1);
    for(let i=0;i<3;i++){const a=i/3*6.28;b.add('cone','#e84118',Math.cos(a)*1.8,Math.sin(a)*1.8,1.3,1.4);}
    b.add('bounce','#ffa502',0,0,.3,2); b.add('gem','#ffeaa7',0,-3.4,1,1.1);
    return b.done('body, red nose + fins, window, launch bounce pad');
  }
  if(kind==='boat'){
    const b=aiBuilder(12,9), hull=main||'#8b5a2b';
    for(let i=0;i<5;i++){ const w=3-Math.abs(i-2)*.55;
      for(let x=-1;x<=1;x++) b.add('box',hull,x*w*.75,-3.4+i*1.7,.8,1.6); }
    b.add('cylinder','#6d4c2f',0,0,3.4,1); b.add('ramp','#f5f6fa',0,.9,4.1,2.6);
    b.add('cone','#e84118',0,0,6,1); b.add('gem','#ffeaa7',0,-4.6,1.7,1);
    for(let i=0;i<5;i++) b.add('sphere','#48dbfb',-5+i*2.5,4.8,.35,1.1);
    return b.done('hull, mast, sail, flag + waves around it');
  }
  if(kind==='racetrack'){
    const b=aiBuilder(14,10);
    for(let i=0;i<22;i++){ const a=i/22*6.28;
      b.add('box','#2f3542',Math.cos(a)*8,Math.sin(a)*5.5,.18,1.9,a);
      if(i%3===0)b.add('cone','#ff6348',Math.cos(a)*9.6,Math.sin(a)*6.8,.7,.9); }
    b.add('portal','#aa44ff',0,-5.5,1.8,1.6);
    for(let i=0;i<4;i++)b.add('gem','#00e5ff',-3+i*2,0,1,.9);
    return b.done('oval track, traffic cones, gems in the middle + start portal');
  }
  if(kind==='city'){
    const b=aiBuilder(15,10.5), cols=['#95a5a6','#74b9ff','#fd79a8','#feca57','#a29bfe'];
    let seedI=0;
    for(let gx=-2;gx<=2;gx++)for(let gz=-1;gz<=1;gz++){ if(gx===0&&gz===0)continue;
      const h=2+((gx*7+gz*13+20)%5), c=main||cols[seedI++%5];
      for(let lvl=0;lvl<h;lvl++) b.add('box',c,gx*3.6,gz*3.8,.9+lvl*1.6,2.2);
      b.add('gem','#ffeaa7',gx*3.6,gz*3.8,1+h*1.6,.8); }
    for(let i=0;i<6;i++)b.add('tree','#27ae60',-9+i*3.6,-6.4,1.3,1.3);
    return b.done('14 buildings with lit tops + a row of trees');
  }
  if(kind==='maze'){
    const b=aiBuilder(13,8.6), wall=main||'#27ae60';
    const rows=['#####','#...#','#.###','#...#','###.#','#...#','#####'];
    rows.forEach((row,z)=>[...row].forEach((ch,x)=>{
      if(ch==='#'&&!(z===6&&x===2)) b.add('box',wall,(x-2)*2.1,(z-3)*2.1,1.15,2); }));
    b.add('gem','#00e5ff',0,0,1.2,1.5); b.add('portal','#aa44ff',0,-8.6,1.7,1.5);
    return b.done('green walls, entrance at the front, gem in the center');
  }
  if(kind==='dragon'||kind==='robot'){
    const b=aiBuilder(11,8), body=main||(kind==='dragon'?'#27ae60':'#95a5a6');
    if(kind==='robot'){ b.add('box',body,0,0,2.6,2.4); b.add('box',body,0,0,4.9,1.7);
      b.add('gem','#00e5ff',-.45,-.95,5.1,.55); b.add('gem','#00e5ff',.45,-.95,5.1,.55);
      b.add('cylinder',body,-1.9,0,2.8,1.1); b.add('cylinder',body,1.9,0,2.8,1.1);
      b.add('cylinder',body,-.8,0,.8,1); b.add('cylinder',body,.8,0,.8,1);
      b.add('crystal','#e056fd',0,-1.35,2.7,1); b.add('cone','#e84118',0,0,6.3,.9);
      return b.done('metal body, glowing eyes, arms, legs + crystal core'); }
    for(let i=0;i<5;i++)b.add('sphere',body,0,2.8-i*1.45,1.7+Math.sin(i)*.35,1.9-i*.22);
    b.add('box',body,0,-3.6,2.6,1.6); b.add('cone','#f5f6fa',-.6,-3.2,3.7,.7);
    b.add('cone','#f5f6fa',.6,-3.2,3.7,.7); b.add('gem','#e84118',-.5,-4.45,2.8,.5);
    b.add('gem','#e84118',.5,-4.45,2.8,.5);
    b.add('ramp','#1dd1a1',-2.6,.4,3.1,2.6,.7); b.add('ramp','#1dd1a1',2.6,.4,3.1,2.6,-.7);
    b.add('lava','#ff4400',0,-5.6,.5,1.5);
    return b.done('body, horned head, red eyes, wings + fire breath pool');
  }
  if(kind==='mountain'){
    const b=aiBuilder(15,9.5), rock=main||'#95a5a6';
    b.add('cone',rock,0,0,4.6,6.5); b.add('cone','#f5f6fa',0,0,8.6,2.4);
    b.add('cone',rock,-6,2.5,3,4.2); b.add('cone',rock,6,3,3.6,4.8);
    for(let i=0;i<6;i++)b.add('box','#f39c12',Math.sin(i*1.2)*3.4,-4.6+i*1.35,.7+i*1.05,1.6);
    b.add('gem','#00e5ff',0,-1,7.4,1.1); b.add('tree','#27ae60',-4.5,-4,1.4,1.6);
    b.add('tree','#27ae60',4.8,-3.4,1.4,1.5);
    return b.done('snowy peak, 2 side peaks, climbing path + trees');
  }
  return null;
}
const AI_STRUCTURES=[[/\btree ?house\b/,'treehouse','treehouse'],[/\bhouse\b|\bcabin\b|\bhome\b/,'house','house'],
  [/\bcar\b|\btruck\b|\bvehicle\b/,'car','car'],[/\bparkour\b|\bobstacle course\b/,'parkour','parkour course'],
  [/\bcastle\b/,'castle','castle'],[/\btower\b/,'tower','tower'],[/\bbridge\b/,'bridge','bridge'],
  [/\bstairs?\b|\bstaircase\b/,'stairs','staircase'],[/\bpyramid\b/,'pyramid','pyramid'],
  [/\brocket\b|\bspaceship\b/,'rocket','rocket'],[/\bufo\b|\bflying saucer\b/,'ufo','UFO'],
  [/\bboat\b|\bship\b/,'boat','boat'],[/\brace ?track\b|\bracetrack\b/,'racetrack','race track'],
  [/\bcity\b|\btown\b/,'city','city'],[/\bmaze\b/,'maze','maze'],[/\bdragon\b/,'dragon','dragon'],
  [/\brobot\b/,'robot','robot'],[/\bmountain\b/,'mountain','mountain']];

function isAiCommand(raw){
  const t=' '+(raw||'').toLowerCase().trim()+' ';
  if(/^\s*(ai|🤖)\b/.test(t)) return true;
  if(/\b(build|make|create|spawn|add|put|place|give me|remove|delete|destroy|clear|undo|paint|change|turn|move|bring|help)\b/.test(t)
     && (aiShape(t)||AI_STRUCTURES.some(([re])=>re.test(t))||/\b(world|sky|ground|bigger|smaller|faster|slower|jump|everything|all|that|it|more|again|night|day)\b/.test(t)))
    return true;
  if(/\b(bigger|smaller|more|again)\b/.test(t)&&t.trim().split(/\s+/).length<=4) return true;
  if(/👍|👎|too small|too big|more detail|less detail|what have you learned|forget your memory/.test(t)) return true;
  return false;
}
async function aiCommand(raw, source='typed', opts={}){
  const p=(raw||'').trim(); if(!p) return '';
  // Quest friend: host PC runs the AI (Ollama + learning live there), build
  // lands in front of the FRIEND, reply broadcasts back. Style syncs too.
  if(remoteMode==='guest' && hostConn && hostConn.open && !opts.fromHost && aiCfg.mode==='host'){
    hostConn.send(guestAiPayload(p));
    aiStatus('🧠 Host AI is designing that for you (host pays/runs it, you need no key)…');
    return 'sent to host AI';
  }
  let t=p.toLowerCase().replace(/^(ai|🤖)[,:]?\s+/,'')
    .replace(/^(please|can you|could you|will you|hey)\s+/,'').trim();
  $('prompt').value=p;
  const reply=(text)=>{ aiReply(text); return text; };
  // --- learning: ratings + corrections (instant, no snapshot) ---
  if(/^(👍|\+1|good job|love it|perfect|nice one?|great)$/.test(t)) return reply(rateLastBuild(true));
  if(/^(👎|-1|bad|hate it|trash|awful|horrible)$/.test(t)) return reply(rateLastBuild(false));
  if(/what have you learned|what do you (know|remember)|your memory/.test(t)) return reply(learnText());
  if(/^(forget|reset)( (your|the))? (memory|learning|brain)/.test(t)){
    learnState={prefs:{scale:1,detail:1,color:null},likes:{},dislikes:{},notes:[],builds:0,ratings:0};
    learnSave(); return reply('🧠 Memory wiped — fresh brain.'); }
  const learnFix=async(msg)=>{
    learnSave();
    if(lastBuildText && !opts.noRebuild){
      reply(msg+' Rebuilding it your way…');
      return aiCommand(lastBuildText,source,{...opts,noRebuild:true});
    }
    return reply(msg+' I will use that on the next build.');
  };
  if(/\b(too small|bigger builds|make (it|them|builds) bigger|scale up)\b/.test(t)){
    learnState.prefs.scale=Math.min(1.8,learnState.prefs.scale*1.25);
    learnState.notes.push('builds were too small'); return learnFix(`📏 Learned: builds ${learnState.prefs.scale.toFixed(2)}× bigger.`); }
  if(/\b(too big|smaller builds|make (it|them|builds) smaller|scale down)\b/.test(t)){
    learnState.prefs.scale=Math.max(.55,learnState.prefs.scale*.8);
    learnState.notes.push('builds were too big'); return learnFix(`📏 Learned: builds ${learnState.prefs.scale.toFixed(2)}× size.`); }
  if(/\b(more detail|more detailed|too plain|too boring|add detail)\b/.test(t)){
    learnState.prefs.detail=Math.min(2,learnState.prefs.detail+1);
    learnState.notes.push('wants more detail'); return learnFix(`✨ Learned: detail level ${learnState.prefs.detail}.`); }
  if(/\b(less detail|too much detail|simpler|keep it simple)\b/.test(t)){
    learnState.prefs.detail=Math.max(0,learnState.prefs.detail-1);
    learnState.notes.push('wants simpler builds'); return learnFix(`✨ Learned: detail level ${learnState.prefs.detail}.`); }
  const likeCol=t.match(/\bi (?:like|love|prefer) (red|orange|yellow|gold|green|blue|purple|pink|white|black|brown|cyan|teal|gray|grey|silver|lime|magenta)\b/);
  if(likeCol){ learnState.prefs.color={name:likeCol[1],hex:AI_COLORS[likeCol[1]]};
    learnState.notes.push('favourite colour '+likeCol[1]); learnSave();
    return reply(`🎨 Learned: ${likeCol[1]} is your colour — future builds lean ${likeCol[1]} unless you say otherwise.`); }
  if(/^(help|what can you do|commands|options)\b/.test(t))
    return reply('Try: "build a red house", "spawn 5 enemies", "parkour course", "add 10 trees", "remove the trees", "make the boxes bigger", "paint trees blue", "make sky purple", "undo". Type it in chat or the prompt box!');
  if(/^undo\b/.test(t)){
    const prev=aiUndoStack.pop();
    if(!prev) return reply('Nothing to undo yet.');
    loadWorld(prev.objects); aiSyncWorld(); lastAiBatch=[];
    applyEnv({sky:prev.sky,ground:prev.ground},true);
    return reply(`Undid that — world back to ${prev.objects.length} things.`);
  }
  if(/^(more|again|do it again|another one)$/.test(t)){
    if(!lastAiCommand) return reply('More of what? Try "add 5 trees" first, then "more" repeats it.');
    t=lastAiCommand;
  }
  aiSnapshot();
  if(isCreativeBuild(t) && !opts.noOllama && aiCfg.mode!=='builtin'){
    try{
      const {plan,label}=await planWithProvider(p);
      const n=applyPlan(plan);
      learnState.builds++; lastBuildKind='ai-design'; lastBuildText=p; lastAiCommand=t; learnSave();
      aiStatus('');
      return reply(`🧠 ${plan.say} (${n} parts, designed by ${label} — walk in, stand on it. 👍/👎 teaches me.)`);
    }catch(err){
      aiStatus('');
      chatLine('🧠','AI provider failed ('+redactKey(err.message||err)+') — built-in architect taking over. Check 🧠 AI brain → Test AI.');
    }
  }
  // clear everything
  if(/^(clear|wipe|empty|delete everything|remove everything)\b/.test(t)){
    const n=world.size; loadWorld([]); sendAction('clear'); lastAiBatch=[];
    lastAiCommand=t; return reply(`Cleared all ${n} things. Blank canvas — build what next?`);
  }
  // player powers + sky/ground
  if(/\b(faster|speed)\b/.test(t)&&/\b(me|i|player|run)\b/.test(t)){
    playerSpeedMul=Math.min(3,playerSpeedMul*1.5);
    return reply(`You run ${playerSpeedMul.toFixed(1)}× faster now. Say "normal speed" to reset.`);
  }
  if(/\b(slower|normal speed)\b/.test(t)){ playerSpeedMul=1; return reply('Speed back to normal.'); }
  if(/\b(jump higher|higher jump|super jump|moon jump)\b/.test(t)){
    playerJumpVel=Math.min(14,playerJumpVel*1.45);
    return reply('Super jump on — hit Space and fly! Say "normal jump" to reset.');
  }
  if(/\bnormal jump\b/.test(t)){ playerJumpVel=6.2; return reply('Jump back to normal.'); }
  const envCol=aiColor(t);
  if(/\b(sky|ground|night|day|sunset)\b/.test(t)&&/\b(make|change|turn|set)\b/.test(t)){
    let sky=null,groundC=null,label='';
    if(/\bnight\b/.test(t)){sky='#0b0e2a';label='night sky 🌙';}
    else if(/\bsunset\b/.test(t)){sky='#ff9f68';label='sunset sky 🌇';}
    else if(/\bday\b/.test(t)){sky='#87b5e5';label='daytime sky ☀️';}
    else if(envCol&&/\bsky\b/.test(t)){sky=envCol.hex;label=envCol.name+' sky';}
    else if(envCol&&/\bground\b/.test(t)){groundC=envCol.hex;label=envCol.name+' ground';}
    if(sky||groundC){ applyEnv({sky,ground:groundC},true);
      return reply(`Done — ${label}.`); }
  }
  // remove / delete
  if(/\b(remove|delete|destroy|get rid of|kill|clear out)\b/.test(t)){
    const {picked,sh}=aiPick(t, /\ball\b/.test(t)?999:1);
    if(!picked.length) return reply(`No ${sh?sh.many:'things'} here to remove.`);
    picked.forEach(o=>{ removeObject(o.id); sendAction('remove',{id:o.id}); });
    lastAiCommand=t;
    return reply(`Removed ${aiDescribe(picked,sh)}. ${world.size} things left. Say "undo" to bring them back.`);
  }
  // recolor: paint/change/make X <color>
  const colorVerb=/\b(paint|recolor|colour|color|change|turn|make)\b/.test(t);
  if(colorVerb&&envCol&&!/\b(build|create|spawn|add|new)\b/.test(t)){
    const targetT=t.replace(new RegExp('\\b(to|into)?\\s*'+envCol.name+'\\b'),'');
    const {picked,sh}=aiPick(targetT, /\ball\b/.test(t)?999:6);
    if(picked.length){
      picked.forEach(o=>{ o.color=envCol.hex; const w=world.get(o.id);
        if(w){ scene.remove(w.mesh); w.mesh=meshFor(o); scene.add(w.mesh); } });
      aiSyncWorld(); lastAiCommand=t;
      return reply(`Painted ${aiDescribe(picked,sh)} ${envCol.name}.`);
    }
    if(sh) return reply(`No ${sh.many} to paint ${envCol.name} — say "add ${sh.many}" first.`);
  }
  // resize
  if(/\b(bigger|larger|huge|grow|smaller|tiny|shrink)\b/.test(t)
     &&!/\b(build|create|spawn|add|make a|make an|make me a)\b/.test(t)){
    const factor=/\b(smaller|tiny|shrink)\b/.test(t)?0.65:1.6;
    let picked,sh;
    if(/\b(it|that|this)\b/.test(t)&&lastAiBatch.length&&!aiShape(t)){
      picked=lastAiBatch.map(id=>world.get(id)?.data).filter(Boolean); sh=null;
    } else ({picked,sh}=aiPick(t, /\ball\b/.test(t)?999:4));
    if(!picked.length) return reply(`No ${sh?sh.many:'things'} here to resize.`);
    picked.forEach(o=>{ o.s=Math.min(6,Math.max(.2,(o.s||1)*factor));
      const w=world.get(o.id); if(w){ w.mesh.scale.setScalar(o.s); } });
    aiSyncWorld(); lastAiCommand=t;
    return reply(`Made ${aiDescribe(picked,sh)} ${factor>1?'bigger':'smaller'} (${factor}×).`);
  }
  // move / bring here
  if(/\b(move|bring|teleport)\b/.test(t)){
    const {picked,sh}=aiPick(t,1);
    if(!picked.length) return reply(`No ${sh?sh.many:'things'} here to move.`);
    const {cx,cz}=aiFront(5);
    picked.forEach((o,i)=>{ o.x=cx+(i%3-1)*2.2; o.z=cz+Math.floor(i/3)*2.2; o.y=aiY(o.shape,o.s||1);
      const w=world.get(o.id); if(w)w.mesh.position.set(o.x,o.y,o.z); });
    aiSyncWorld(); lastAiCommand=t;
    return reply(`Moved ${aiDescribe(picked,sh)} right in front of you.`);
  }
  // structures (house/car/parkour/…)
  const themeWord=Object.keys(THEMES).find(k=>t.includes(k));
  for(const [re,kind,label] of AI_STRUCTURES){
    if(kind==='mountain'&&themeWord) continue; // "candy mountain" = themed world below
    if(re.test(t)){
      const built=aiStructure(kind,t,envCol||learnState.prefs.color);
      if(built){ lastAiCommand=t; lastBuildKind=kind; lastBuildText=p; learnState.builds++; learnSave();
        return reply(`Built a ${envCol?envCol.name+' ':''}${label} right in front of you (${built.count} pieces: ${built.detail}). Go check it out!`); }
    }
  }
  // themed world ("candy mountain with bounce pads") beats shape-add
  const themeEarly=Object.keys(THEMES).find(k=>t.includes(k));
  if(themeEarly && !/\b(add|spawn|put|place|more|summon)\b/.test(t)){
    const objs=buildWorld(p); loadWorld(objs); sendAction('load',{objects:objs});
    lastAiBatch=objs.map(o=>o.id); lastAiCommand=t; lastBuildKind='world'; lastBuildText=p; learnState.builds++; learnSave();
    const gems=objs.filter(o=>o.shape==='gem').length,
      bounce=objs.filter(o=>o.shape==='bounce').length,
      lava=objs.filter(o=>o.shape==='lava').length;
    return reply(`Made a ${themeEarly} world: ${objs.length} things, ${gems} gems${bounce?', '+bounce+' bounce pads':''}${lava?', '+lava+' lava pools':''}, portal included. Explore!`);
  }
  // add / spawn shapes (also bare shape requests in prompt box)
  const sh=aiShape(t);
  const wantsAdd=/\b(add|spawn|put|place|give|make|create|build|more|drop|summon)\b/.test(t)||source!=='chat';
  if(sh&&wantsAdd){
    const n=aiCount(t, sh.shape==='enemy'?3:5);
    const text=aiAddShapes(t,sh,n,envCol,aiScale(t));
    lastAiCommand=t; lastBuildKind=sh.shape; lastBuildText=p; learnState.builds++; learnSave(); return reply(text);
  }
  // whole new themed world
  const theme=Object.keys(THEMES).find(k=>t.includes(k));
  if(theme||/\b(world|island|landscape|map)\b/.test(t)){
    const objs=buildWorld(p); loadWorld(objs); sendAction('load',{objects:objs});
    lastAiBatch=objs.map(o=>o.id); lastAiCommand=t; lastBuildKind='world'; lastBuildText=p; learnState.builds++; learnSave();
    const gems=objs.filter(o=>o.shape==='gem').length,
      bounce=objs.filter(o=>o.shape==='bounce').length,
      lava=objs.filter(o=>o.shape==='lava').length;
    return reply(`Made a ${theme||'new'} world: ${objs.length} things, ${gems} gems${bounce?', '+bounce+' bounce pads':''}${lava?', '+lava+' lava pools':''}, portal included. Explore!`);
  }
  // unknown: be honest, still make something visible + teach examples
  const b=aiBuilder(8,5);
  b.add('crystal','#e056fd',-1.6,0,1.4,1.6); b.add('crystal','#54a0ff',1.6,0,1.4,1.6);
  b.add('torus','#feca57',0,0,3.1,1.7); b.add('gem','#00e5ff',0,0,1.2,1.3);
  return reply(`I don't know how to make "${p.slice(0,40)}" yet, so I built a glowing crystal arch in front of you. I DO know: house, car, parkour, castle, enemies, trees, gems, portal… try "build a house"!`);
}
function aiBuild(raw, source='typed'){ return aiCommand(raw, source); }
function applyEnv(env, broadcast){
  if(env.sky){ scene.background.set(env.sky); scene.fog.color.set(env.sky); }
  if(env.ground) ground.material.color.set(env.ground);
  if(broadcast) sendAction('env',env);
}
window.__vibeAI={command:aiCommand,isCommand:isAiCommand,
  teleport:(x,y,z,yy)=>{ rig.position.set(x,y,z); if(yy!=null)yaw=yy; vy=0; },
  step:(dt,n=1)=>{ for(let i=0;i<n;i++) stepPhysics(dt,i*dt); 
    return {x:+rig.position.x.toFixed(2),y:+rig.position.y.toFixed(2),z:+rig.position.z.toFixed(2),grounded}; },
  setKeys:(k)=>{ for(const key of Object.keys(keys)) keys[key]=false; Object.assign(keys,k); },
  groundAt:(x,z,feet=99)=>supportAt(x,z,feet).h,
  objects:()=>[...world.values()].map(w=>w.data),
  learn:()=>learnSummary(), learnText, rate:rateLastBuild,
  ollama:()=>({status:ollama.status,model:ollama.model,models:ollama.models}),
  detectOllama, setOllamaMock:(fn)=>{ ollama.mock=fn; ollama.status='unknown'; },
  validatePlan, applyPlan, planWithProvider, guestAiPayload, hostAiInfo,
  aiConfig:()=>({mode:aiCfg.mode,base:aiCfg.base,model:aiCfg.model,hasKey:!!aiCfg.key,share:aiCfg.share}),
  setAiConfig:(c)=>{Object.assign(aiCfg,c);aiCfgSave();renderAiPanel();},
  setProviderMock:(fn)=>{providerMock=fn;},
  graphics:()=>({...gfx,fps:fpsNow}), setGraphics:(g)=>{Object.assign(gfx,g);applyGraphics();return {...gfx};},
  applyPreset:(p)=>{if(GFX_PRESETS[p]){Object.assign(gfx,GFX_PRESETS[p]);gfx.preset=p;applyGraphics();}return {...gfx};},
  state:()=>({objects:world.size,
    byShape:Object.fromEntries([...world.values()].reduce((m,w)=>
      m.set(w.data.shape,(m.get(w.data.shape)||0)+1),new Map())),
    pos:{x:+rig.position.x.toFixed(1),z:+rig.position.z.toFixed(1)},yaw,
    lastBatch:lastAiBatch.length})};


// ---------- LEARNING: remembers David's taste, gets better over time ----------
// Stored on the host PC (localStorage). Ratings/corrections change scale,
// detail and favourite colour for future builds; style syncs to the friend.
const LEARN_KEY='vibe-learn-v1';
let learnState={prefs:{scale:1,detail:1,color:null},likes:{},dislikes:{},notes:[],builds:0,ratings:0};
try{ const saved=JSON.parse(localStorage.getItem(LEARN_KEY)||'null');
  if(saved&&saved.prefs) learnState={...learnState,...saved,prefs:{...learnState.prefs,...saved.prefs}}; }catch{}
let lastBuildKind=null, lastBuildText='';
function learnSave(){ try{localStorage.setItem(LEARN_KEY,JSON.stringify(learnState));}catch{}
  renderLearnPanel();
  if(remoteMode==='host') broadcastGuests({t:'learn',learn:learnSummary(),hostAi:hostAiInfo()}); }
function learnSummary(){ return {prefs:learnState.prefs,likes:learnState.likes,
  notes:learnState.notes.slice(-6),builds:learnState.builds,ratings:learnState.ratings}; }
function learnText(){
  const p=learnState.prefs, liked=Object.entries(learnState.likes).sort((a,b)=>b[1]-a[1]).slice(0,3)
    .map(([k,n])=>`${k}×${n}`).join(', ');
  return `🧠 Learned so far (${learnState.builds} builds, ${learnState.ratings} ratings): `+
    `build size ${p.scale.toFixed(2)}×, detail level ${p.detail}`+
    (p.color?`, favourite colour ${p.color.name}`:'')+(liked?`, you liked: ${liked}`:'')+
    (learnState.notes.length?`. Notes: ${learnState.notes.slice(-3).join('; ')}`:'')+
    `. Correct me anytime: "too small", "more detail", 👍/👎 after a build.`;
}
function rateLastBuild(good){
  learnState.ratings++;
  const kind=lastBuildKind||'build';
  if(good){ learnState.likes[kind]=(learnState.likes[kind]||0)+1;
    learnState.notes.push(`liked the ${kind}`); }
  else { learnState.dislikes[kind]=(learnState.dislikes[kind]||0)+1;
    learnState.prefs.detail=Math.min(2,learnState.prefs.detail+1);
    learnState.notes.push(`disliked the ${kind} — add more detail next time`); }
  learnState.notes=learnState.notes.slice(-24); learnSave();
  return good?`👍 Noted — more ${kind} builds like that. ${learnText()}`
             :`👎 Noted — I'll add more detail and change it up. Tell me "too small / too big / more detail" and I'll rebuild it.`;
}

// ---------- REAL AI ARCHITECT via local Ollama on David's PC ----------
// No API keys anywhere: Ollama runs on David's own PC (localhost:11434).
// The model gets the game rules + world state + learned taste and must
// return a structured JSON build plan; we validate/clamp every part, then
// place it standable in front of the player. No Ollama -> the improved
// procedural architect above builds instead, and we say how to set it up.
const ollama={status:'unknown',models:[],model:'',checkedAt:0,mock:null,hintShown:false,
  base:(typeof localStorage!=='undefined'&&localStorage.getItem('vibe-ollama-base'))||'http://localhost:11434'};
try{ ollama.model=localStorage.getItem('vibe-ollama-model')||''; }catch{}
async function fetchTimeout(url,opts={},ms=3000){
  const ctl=new AbortController(); const id=setTimeout(()=>ctl.abort(),ms);
  try{ return await fetch(url,{...opts,signal:ctl.signal}); } finally{ clearTimeout(id); }
}
async function detectOllama(force=false){
  if(ollama.mock){ ollama.status='online'; ollama.models=['mock-model']; ollama.model=ollama.model||'mock-model';
    renderLearnPanel(); return true; }
  if(!force && Date.now()-ollama.checkedAt<60000 && ollama.status!=='unknown')
    return ollama.status==='online';
  ollama.checkedAt=Date.now();
  try{
    const r=await fetchTimeout(ollama.base+'/api/tags',{},2500);
    if(!r.ok) throw new Error('http '+r.status);
    const j=await r.json();
    ollama.models=(j.models||[]).map(m=>m.name).filter(Boolean);
    if(!ollama.models.includes(ollama.model))
      ollama.model=ollama.models.find(n=>/qwen|llama|mistral|gemma/i.test(n))||ollama.models[0]||'';
    ollama.status=ollama.models.length?'online':'no-model';
  }catch{ ollama.status='offline'; ollama.models=[]; }
  renderLearnPanel();
  return ollama.status==='online';
}
function ollamaSetupText(){
  return '🧠 Real-AI setup (one time, free, on David\'s PC): install Ollama from ollama.com, '+
    'then in a terminal run:  ollama pull qwen2.5:7b   — leave Ollama running, reopen the game, '+
    'and the 🧠 AI brain button will show it online. Until then I build with my built-in architect.';
}
function worldSummary(){
  const by={}; for(const w of world.values()) by[w.data.shape]=(by[w.data.shape]||0)+1;
  const o=aiOrigin||{x:rig.position.x,z:rig.position.z,yaw};
  return {objects:world.size,byShape:by,
    player:{x:+o.x.toFixed(1),z:+o.z.toFixed(1),facingYaw:+o.yaw.toFixed(2)},
    players:latestPlayers.map(p=>p.name),learned:learnSummary()};
}
const PLAN_SHAPES=['box','sphere','cone','cylinder','torus','crystal','tree','ramp','wedge','bounce','lava','gem','portal','enemy'];
const PLAN_MATS=['wood','planks','stone','brick','roof','metal','leaf','glass','plaster','concrete','sand','plain'];
function validatePlan(plan){
  if(!plan||!Array.isArray(plan.parts)||!plan.parts.length) return null;
  const parts=[];
  for(const q of plan.parts.slice(0,140)){
    if(!q||typeof q!=='object') continue;
    const shape=PLAN_SHAPES.includes(q.shape)?q.shape:'box';
    const num=(v,d,lo,hi)=>{ const n=+v; return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):d; };
    parts.push({shape,
      color:/^#[0-9a-f]{6}$/i.test(q.color||'')?q.color:'#f2d8a7',
      mat:PLAN_MATS.includes(q.mat)?q.mat:'plain',
      x:num(q.x,0,-22,22), y:num(q.y,.5,-2,26), z:num(q.z,0,-22,22),
      sx:num(q.sx,1,.08,16), sy:num(q.sy,1,.08,16), sz:num(q.sz,1,.08,16),
      ry:num(q.ry,0,-3.2,3.2), rx:num(q.rx,0,-1.6,1.6),
      solid:q.solid!==false && q.mat!=='glass', role:String(q.role||'part').slice(0,24)});
  }
  return parts.length?{parts,say:String(plan.say||'Built it!').slice(0,220),
    dist:Math.min(26,Math.max(6,+plan.dist||11))}:null;
}
function applyPlan(plan){
  const {cx,cz,f,r,oy}=aiFront(plan.dist), ids=[];
  for(const q of plan.parts){
    const o=place(q.shape,q.color,cx+r.x*q.x+f.x*q.z,q.y,cz+r.z*q.x+f.z*q.z,1,oy+q.ry,'structure',
      {sx:q.sx,sy:q.sy,sz:q.sz,rx:q.rx,mat:q.mat,solid:q.solid,role:q.role});
    ids.push(o.id);
  }
  lastAiBatch=ids; return ids.length;
}

// ---------- AI PROVIDERS: host-shared key / own key / Ollama / free cloud ----------
// Key lives ONLY in this device's localStorage. Guests in 'host' mode send
// just {text,x,z,yaw,name} to the host; host calls the provider locally and
// the resulting build syncs back. Raw key never enters room traffic.
const AI_CFG_KEY='vibe-ai-cfg-v1';
let aiCfg={mode:'host',base:'https://openrouter.ai/api/v1',model:'openrouter/free',key:'',share:true};
try{ const s=JSON.parse(localStorage.getItem(AI_CFG_KEY)||'null'); if(s) aiCfg={...aiCfg,...s}; }catch{}
let hostAiRemote=null, providerMock=null;
function aiCfgSave(){ try{localStorage.setItem(AI_CFG_KEY,JSON.stringify(aiCfg));}catch{}
  if(remoteMode==='host') broadcastGuests({t:'hostai',hostAi:hostAiInfo()}); renderAiPanel(); }
function redactKey(s){ s=String(s||''); if(aiCfg.key) s=s.split(aiCfg.key).join('[key hidden]');
  return s.replace(/sk-[A-Za-z0-9_-]{8,}/g,'[key hidden]').slice(0,240); }
function providerLabel(){
  if(aiCfg.mode==='own'||aiCfg.mode==='host') return aiCfg.key?('🔑 '+(aiCfg.model||'API model')):null;
  if(aiCfg.mode==='ollama') return '💻 Ollama '+(ollama.model||'');
  if(aiCfg.mode==='free') return '🆓 Pollinations free cloud';
  return '🧱 built-in architect';
}
function hostAiInfo(){ return {sharing:aiCfg.share!==false,
  label:aiCfg.key?('host key · '+(aiCfg.model||'API')):(ollama.status==='online'?'host Ollama · '+ollama.model:'host free/built-in fallback')}; }
function guestAiPayload(text){ return {t:'ai',text:String(text).slice(0,500),
  x:rig.position.x,z:rig.position.z,yaw,name:myName}; } // NOTE: no key/config, by design
function architectPrompts(text){
  const sys=`You are the AI architect inside "Vibe Game Maker", a 3D sandbox game.
You design ONE build as JSON parts. The player must be able to WALK INTO and STAND ON it.
Game rules you must obey:
- Units are metres. Player is 1.7m tall, jumps ~1.1m, steps up 0.6m. Doorways >=1.1m wide, >=2.2m tall.
- Local coords: x=right, z=away from player (front of build at negative z), y=UP, y is the CENTRE of each part.
- Every floor/roof/platform top must be reachable by stairs/ramps with steps <=0.55m rise, or be <=0.6m above ground.
- Walls: box parts, thickness 0.25-0.4. Floors: flat box slabs. Roofs: box slabs with rx tilt or wedge parts.
- sx,sy,sz are FULL sizes in metres. Shapes: ${PLAN_SHAPES.join(', ')}. Materials: ${PLAN_MATS.join(', ')}.
- glass parts are see-through windows (solid:false). Decorations solid:false. Everything else solid:true.
- 25-110 parts. Detailed and furnished beats big and empty: floors, walls, door, windows, roof, interior furniture, stairs, path, trees/lamps.
- Respect the learned taste in the user message (size scale, detail, favourite colour).
Reply ONLY with JSON: {"say":"one sentence naming what you built and its best features","dist":11,"parts":[{"shape":"box","color":"#f2d8a7","mat":"plaster","x":0,"y":1.6,"z":3.5,"sx":9,"sy":3.2,"sz":0.3,"ry":0,"rx":0,"solid":true,"role":"back wall"}]}`;
  const user=`Request: "${text}"\nWorld state: ${JSON.stringify(worldSummary())}\nDesign the build now. JSON only.`;
  return {sys,user};
}
function parsePlanContent(content){
  const m=String(content||'').match(/\{[\s\S]*\}/);
  if(!m) throw new Error('no JSON in model reply');
  const plan=validatePlan(JSON.parse(m[0]));
  if(!plan) throw new Error('empty/invalid plan');
  return plan;
}
async function chatComplete({base,model,key,sys,user,timeout=120000}){
  if(providerMock) return providerMock({base,model,hasKey:!!key,sys,user});
  const url=String(base||'').replace(/\/+$/,'')+'/chat/completions';
  const r=await fetchTimeout(url,{method:'POST',
    headers:{'content-type':'application/json',...(key?{authorization:'Bearer '+key}:{})},
    body:JSON.stringify({model,temperature:.45,max_tokens:4096,
      messages:[{role:'system',content:sys},{role:'user',content:user}]})},timeout);
  const txt=await r.text();
  if(!r.ok) throw new Error('provider http '+r.status+': '+redactKey(txt.slice(0,160)));
  let j; try{j=JSON.parse(txt);}catch{ return txt; }
  return (j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content)||j.response||txt;
}
async function planWithProvider(text){
  const {sys,user}=architectPrompts(text);
  const mode=aiCfg.mode;
  aiStatus('🧠 AI is designing "'+text.slice(0,50)+'" (knows the world + your taste)…');
  // explicit guest/host choices first
  if(mode==='own'){
    if(!aiCfg.key) throw new Error('no API key pasted yet (🧠 AI brain)');
    return {plan:parsePlanContent(await chatComplete({base:aiCfg.base,model:aiCfg.model,key:aiCfg.key,sys,user})),
      label:'🔑 '+(aiCfg.model||'your API model')};
  }
  if(mode==='free'){
    return {plan:parsePlanContent(await chatComplete({base:'https://text.pollinations.ai',model:'openai',key:'',sys,user,timeout:180000})),
      label:'🆓 Pollinations free cloud (no key)'};
  }
  if(mode==='ollama'){
    if(!(await detectOllama())) throw new Error('Ollama offline on this device');
    return {plan:await planWithOllama(text),label:'💻 Ollama '+ollama.model};
  }
  // host mode on the host device (or solo): key -> Ollama -> free -> error(builtin)
  const errors=[];
  if(aiCfg.key){ try{ return {plan:parsePlanContent(await chatComplete(
      {base:aiCfg.base,model:aiCfg.model,key:aiCfg.key,sys,user})),
      label:'👑 host AI · '+(aiCfg.model||'API model')}; }catch(e){ errors.push(redactKey(e.message)); } }
  if(await detectOllama()){ try{ return {plan:await planWithOllama(text),
      label:'👑 host Ollama · '+ollama.model}; }catch(e){ errors.push(redactKey(e.message)); } }
  try{ return {plan:parsePlanContent(await chatComplete(
      {base:'https://text.pollinations.ai',model:'openai',key:'',sys,user,timeout:180000})),
      label:'🆓 free cloud (no host key set)'}; }catch(e){ errors.push(redactKey(e.message)); }
  throw new Error(errors.join(' · ')||'no AI provider available');
}
async function testProvider(){
  const st=document.getElementById('aiproviderstatus');
  const say=m=>{ if(st)st.textContent=m; chatLine('🧠',m); };
  try{
    if(aiCfg.mode==='builtin') return say('🧱 Built-in architect selected — works offline, no test needed.');
    if(aiCfg.mode==='ollama'){ const ok=await detectOllama(true);
      return say(ok?'🟢 Ollama online: '+ollama.model:'⚪ Ollama offline — install from ollama.com, run: ollama pull qwen2.5:7b'); }
    if(aiCfg.mode==='free'){ say('⏳ Testing free cloud (can take ~45s)…');
      const c=await chatComplete({base:'https://text.pollinations.ai',model:'openai',key:'',
        sys:'Reply with exactly: OK',user:'ping',timeout:180000});
      return say('🟢 Free cloud works: '+String(c).slice(0,40)); }
    if(!aiCfg.key) return say('⚪ No API key pasted. Host: paste one key here and guests use your AI free. Or pick Free cloud / Ollama.');
    say('⏳ Testing '+(aiCfg.model||'model')+'…');
    const c=await chatComplete({base:aiCfg.base,model:aiCfg.model,key:aiCfg.key,
      sys:'Reply with exactly: OK',user:'ping',timeout:60000});
    say('🟢 AI works ('+(aiCfg.model||'model')+'): '+String(c).slice(0,40)+' — guests on Host AI now use this, key stays here.');
  }catch(e){ say('🔴 AI test failed: '+redactKey(e.message||e)); }
}
function renderAiPanel(){
  document.querySelectorAll('input[name=aimode]').forEach(r=>r.checked=r.value===aiCfg.mode);
  const set=(id,v)=>{const e=document.getElementById(id); if(e&&document.activeElement!==e)e.value=v||'';};
  set('aibase',aiCfg.base); set('aimodel',aiCfg.model); set('aikey',aiCfg.key);
  const sh=document.getElementById('sharehostai'); if(sh)sh.checked=aiCfg.share!==false;
  const info=document.getElementById('hostaiinfo');
  if(info) info.textContent=remoteMode==='guest'
    ?('👑 Host AI: '+(hostAiRemote?(hostAiRemote.sharing?hostAiRemote.label+' — you need no key':'sharing OFF by host'):'waiting for host info…'))
    :('👑 You are host/solo: '+(aiCfg.key?('guests will use your key model '+(aiCfg.model||'')):'paste a key above and guests use it free, or they ride Ollama/free/built-in'));
}
function wireProviderPanel(){
  document.querySelectorAll('input[name=aimode]').forEach(r=>r.onchange=()=>{
    aiCfg.mode=r.value; aiCfgSave();
    chatLine('🧠','AI mode: '+({host:"👑 Host's AI",own:'🔑 my API key',ollama:'💻 my Ollama',free:'🆓 free cloud',builtin:'🧱 built-in'})[aiCfg.mode]); });
  const bind=(id,k)=>{ const e=document.getElementById(id); if(e)e.onchange=()=>{aiCfg[k]=e.value.trim();aiCfgSave();}; };
  bind('aibase','base'); bind('aimodel','model'); bind('aikey','key');
  const sh=document.getElementById('sharehostai');
  if(sh)sh.onchange=()=>{aiCfg.share=sh.checked;aiCfgSave();};
  const show=document.getElementById('aikeyshow');
  if(show)show.onclick=()=>{const e=document.getElementById('aikey');
    e.type=e.type==='password'?'text':'password'; show.textContent=e.type==='password'?'👁️ Show':'🙈 Hide';};
  const clr=document.getElementById('aikeyclear');
  if(clr)clr.onclick=()=>{aiCfg.key='';aiCfgSave();renderAiPanel();chatLine('🧠','API key cleared from this device.');};
  const preset=document.getElementById('aifreepreset');
  if(preset)preset.onclick=()=>{aiCfg.base='https://openrouter.ai/api/v1';aiCfg.model='openrouter/free';
    if(aiCfg.mode==='host'||aiCfg.mode==='builtin')aiCfg.mode='own'; aiCfgSave();renderAiPanel();
    chatLine('🆓','OpenRouter free preset set. Get a free key at openrouter.ai/settings/keys, paste it above — free models ~50/day.');};
  const fetchBtn=document.getElementById('aimodelfetch');
  if(fetchBtn)fetchBtn.onclick=async()=>{ const st=document.getElementById('aiproviderstatus');
    try{ const r=await fetchTimeout(String(aiCfg.base).replace(/\/+$/,'')+'/models',
        {headers:aiCfg.key?{authorization:'Bearer '+aiCfg.key}:{}},20000);
      if(!r.ok)throw new Error('http '+r.status);
      const j=await r.json(); const ids=(j.data||j.models||[]).map(m=>m.id||m.name).filter(Boolean).slice(0,200);
      document.getElementById('aimodels').innerHTML=ids.map(id=>`<option value="${id.replace(/"/g,'')}">`).join('');
      if(st)st.textContent='📋 '+ids.length+' models loaded — pick/type one above.';
    }catch(e){ if(st)st.textContent='🔴 Model fetch failed: '+redactKey(e.message||e); } };
  const test=document.getElementById('aiproviderttest'); if(test)test.onclick=testProvider;
  renderAiPanel();
}

async function planWithOllama(text){
  const sys=`You are the AI architect inside "Vibe Game Maker", a 3D sandbox game.
You design ONE build as JSON parts. The player must be able to WALK INTO and STAND ON it.
Game rules you must obey:
- Units are metres. Player is 1.7m tall, jumps ~1.1m, steps up 0.6m. Doorways >=1.1m wide, >=2.2m tall.
- Local coords: x=right, z=away from player (front of build at negative z), y=UP, y is the CENTRE of each part.
- Every floor/roof/platform top must be reachable by stairs/ramps with steps <=0.55m rise, or be <=0.6m above ground.
- Walls: box parts, thickness 0.25-0.4. Floors: flat box slabs. Roofs: box slabs with rx tilt or wedge parts.
- sx,sy,sz are FULL sizes in metres. Shapes: ${PLAN_SHAPES.join(', ')}. Materials: ${PLAN_MATS.join(', ')}.
- glass parts are see-through windows (solid:false). Decorations solid:false. Everything else solid:true.
- 25-110 parts. Detailed and furnished beats big and empty: floors, walls, door, windows, roof, interior furniture, stairs, path, trees/lamps.
- Respect the learned taste in the user message (size scale, detail, favourite colour).
Reply ONLY with JSON: {"say":"one sentence naming what you built and its best features","dist":11,"parts":[{"shape":"box","color":"#f2d8a7","mat":"plaster","x":0,"y":1.6,"z":3.5,"sx":9,"sy":3.2,"sz":0.3,"ry":0,"rx":0,"solid":true,"role":"back wall"}]}`;
  const user=`Request: "${text}"\nWorld state: ${JSON.stringify(worldSummary())}\nDesign the build now. JSON only.`;
  let content='';
  if(ollama.mock){ content=await ollama.mock(sys,user,text); }
  else{
    const r=await fetchTimeout(ollama.base+'/api/chat',{method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({model:ollama.model,stream:false,format:'json',
        options:{temperature:.45,num_predict:4096},
        messages:[{role:'system',content:sys},{role:'user',content:user}]})},120000);
    if(!r.ok) throw new Error('ollama http '+r.status);
    const j=await r.json();
    content=(j.message&&j.message.content)||j.response||'';
  }
  const m=String(content).match(/\{[\s\S]*\}/);
  if(!m) throw new Error('no JSON in model reply');
  const plan=validatePlan(JSON.parse(m[0]));
  if(!plan) throw new Error('empty/invalid plan');
  return plan;
}
// Creative build? (structure / themed world / unknown thing) -> real AI first.
function isCreativeBuild(t){
  if(/\b(remove|delete|paint|recolor|undo|clear|move|bring|bigger|smaller|faster|slower|jump|sky|ground|night|day|help)\b/.test(t)
     && !/\b(build|create|make|design)\b/.test(t)) return false;
  return /\b(build|create|make|design|spawn|add|put|place|give me)\b/.test(t)
    || AI_STRUCTURES.some(([re])=>re.test(t))
    || Object.keys(THEMES).some(k=>t.includes(k))
    || /\b(world|island|house|castle|city|base|fort|park|zoo|farm|school|shop|store|arena|dungeon|tower|bridge)\b/.test(t);
}

// ---------- 🧠 AI brain panel ----------
function renderLearnPanel(){
  const el=$('aibraininfo'); if(!el) return;
  const st=ollama.status==='online'?`🟢 Ollama online — model <b>${ollama.model}</b> (real AI architect)`
    :ollama.status==='no-model'?'🟡 Ollama running but no model pulled yet'
    :ollama.status==='offline'?'⚪ Ollama offline — built-in architect building'
    :'⏳ checking Ollama…';
  el.innerHTML=st+'<br>'+learnText().replace(/</g,'&lt;')+
    (ollama.status!=='online'?'<br><span class="small">'+ollamaSetupText().replace(/</g,'&lt;')+'</span>':'');
  const sel=$('ollamamodel');
  if(sel){ const cur=sel.value;
    sel.innerHTML=ollama.models.map(m=>`<option ${m===ollama.model?'selected':''}>${m}</option>`).join('')
      ||'<option value="">(no models found)</option>';
    if(cur&&ollama.models.includes(cur)) sel.value=cur; }
}
function wireAiPanel(){
  if(!$('aibrainbtn')) return;
  $('aibrainbtn').onclick=()=>{ const p=$('aibrain');
    p.style.display=p.style.display==='none'?'block':'none';
    detectOllama(true); renderLearnPanel(); };
  $('ollamamodel').onchange=e=>{ ollama.model=e.target.value;
    try{localStorage.setItem('vibe-ollama-model',ollama.model);}catch{} renderLearnPanel(); };
  $('ollamatest').onclick=async()=>{ $('aibraininfo').textContent='⏳ checking Ollama on this PC…';
    await detectOllama(true);
    chatLine('🧠', ollama.status==='online'?`Ollama online, model ${ollama.model} — ask me to build anything!`
      :ollamaSetupText()); };
  $('rateup').onclick=()=>aiReply(rateLastBuild(true));
  $('ratedown').onclick=()=>aiReply(rateLastBuild(false));
  $('learnreset').onclick=()=>{ learnState={prefs:{scale:1,detail:1,color:null},likes:{},dislikes:{},notes:[],builds:0,ratings:0};
    learnSave(); aiReply('🧠 Memory wiped — fresh brain. Teach me again with 👍/👎 and corrections.'); };
  detectOllama(); renderLearnPanel(); wireProviderPanel();
}

// speech recognition (Chrome/Quest Browser where supported; typed fallback otherwise)
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recog=null, listening=false, holdStart=0, holdMode=false, wasMutedBeforeAi=null, finalHeard='';
function setListeningUI(on){
  $('aibtn').classList.toggle('listening', on);
  $('aibtn').textContent = on?'🛑 Listening… tap to stop':'🤖 Talk to AI';
}
function restoreVoiceAfterAi(){
  if(wasMutedBeforeAi!==null && voiceOn) setMuted(wasMutedBeforeAi);
  wasMutedBeforeAi=null;
}
function startListening(){
  if(listening) return;
  if(!SR){
    // typed fallback: same AI, keyboard instead of mic
    aiReply("This browser can't do speech-to-text, so type your world in the prompt box and hit ✨ Make it — I'll still build it and reply!");
    $('prompt').focus();
    return;
  }
  if(!window.isSecureContext){
    aiReply('Talking needs a secure page: PC app/localhost or the https Quest address. Typing works anywhere though!');
    $('prompt').focus();
    return;
  }
  if('speechSynthesis' in window) speechSynthesis.cancel(); // AI stops talking before listening
  // coordinate with voice chat: auto-mute sending while talking to AI
  if(voiceOn && !voiceMuted){ wasMutedBeforeAi=false; setMuted(true); }
  else wasMutedBeforeAi=null;
  finalHeard='';
  recog=new SR();
  recog.lang='en-US'; recog.interimResults=true; recog.continuous=false; recog.maxAlternatives=1;
  recog.onstart=()=>{ listening=true; setListeningUI(true);
    aiStatus('🎧 Listening… say a world, like "candy mountain with bounce pads" or "add more trees"'); };
  recog.onresult=e=>{
    let interim='';
    for(const r of e.results){ if(r.isFinal) finalHeard+=r[0].transcript; else interim+=r[0].transcript; }
    $('prompt').value=(finalHeard+interim).trim();
    aiStatus('🎧 Hearing: "'+(finalHeard+interim).trim()+'"');
  };
  recog.onerror=e=>{
    listening=false; setListeningUI(false); restoreVoiceAfterAi();
    const msgs={
      'not-allowed':'Mic permission denied. Allow the mic to talk to me, or type your world instead!',
      'service-not-allowed':'Speech service not allowed here. Type your world in the prompt box instead!',
      'no-speech':"I didn't hear anything. Tap 🤖 and try again, closer to the mic!",
      'audio-capture':'No mic found. Type your world in the prompt box instead!',
      'network':"Speech-to-text needs its online service and it couldn't connect (common in the PC app). Open the game in Chrome on PC, or type your world!",
      'aborted':'Okay, stopped listening.',
    };
    aiReply(msgs[e.error]||('Speech hiccup ('+e.error+'). Type your world in the prompt box instead!'));
    if(['network','service-not-allowed','audio-capture'].includes(e.error)) $('prompt').focus();
  };
  recog.onend=()=>{
    const was=listening; listening=false; setListeningUI(false); restoreVoiceAfterAi();
    const heard=finalHeard.trim(); finalHeard='';
    if(heard) aiBuild(heard,'voice');
    else if(was) aiStatus('');
  };
  try{ recog.start(); }catch(err){ aiReply('Could not start listening ('+err.name+'). Type your world instead!'); restoreVoiceAfterAi(); }
}
function stopListening(){ if(recog && listening){ try{recog.stop();}catch{} } }
// tap = toggle listening; press-and-hold = talk while held, release to build
$('aibtn').addEventListener('pointerdown',e=>{ holdStart=Date.now(); holdMode=false;
  if(!listening) startListening(); });
$('aibtn').addEventListener('pointerup',e=>{
  const held=Date.now()-holdStart;
  if(listening && held>600) stopListening(); // hold-to-talk release
  // quick tap: keep listening until tapped again / silence ends it
});
let listenStartedAt=0;
const _origStart=startListening;
startListening=function(){ listenStartedAt=Date.now(); _origStart(); };
$('aibtn').addEventListener('click',e=>{
  // a later tap while listening stops; the tap that started it doesn't
  if(listening && Date.now()-listenStartedAt>800) stopListening();
});
addEventListener('keydown',e=>{
  if(e.target.tagName==='INPUT'||e.repeat) return;
  if(e.code==='KeyT'){ listening?stopListening():startListening(); }
});


// ---------- COLLISION: stand on floors/roofs/stairs, walls block, steps step-up ----------
// Every solid object is an AABB (rotated footprints approximated by expanded
// half-extents; pitched slabs/wedges get a raised top). Player = feet point
// rig.y, radius .34, height 1.7. This is what makes AI builds walkable.
const SHAPE_HALF={box:[.5,.5,.5],sphere:[.6,.6,.6],cone:[.6,.7,.6],cylinder:[.45,.8,.45],
  torus:[.82,.82,.22],crystal:[.65,.65,.65],tree:[.34,1.2,.34],ramp:[.7,.09,1.1],
  bounce:[.9,.15,.9],lava:[.9,.09,.9],gem:[.35,.35,.35],enemy:[.68,.68,.68],
  portal:[1.26,1.26,.16],wedge:[.5,.5,.5]};
const NON_SOLID=new Set(['gem','portal','lava','enemy']);
function objBox(o){
  const s=o.s||1, base=SHAPE_HALF[o.shape]||SHAPE_HALF.box;
  let hx=base[0]*s*(o.sx||1), hy=base[1]*s*(o.sy||1), hz=base[2]*s*(o.sz||1);
  let cy=o.y;
  if(o.shape==='wedge'){ cy=o.y+hy; } // wedge geo sits 0..1 in y before scale
  const rx=o.rx||((SHAPES[o.shape]||{}).tilt||0), rz=o.rz||0;
  if(rx){ const c=Math.abs(Math.cos(rx)),sn=Math.abs(Math.sin(rx));
    const ny=hy*c+hz*sn, nz=hy*sn+hz*c; hy=ny; hz=nz; }
  if(rz){ const c=Math.abs(Math.cos(rz)),sn=Math.abs(Math.sin(rz));
    const nx=hx*c+hy*sn, ny=hx*sn+hy*c; hx=nx; hy=ny; }
  const ry=o.ry||0;
  if(ry){ const c=Math.abs(Math.cos(ry)),sn=Math.abs(Math.sin(ry));
    const nx=hx*c+hz*sn, nz=hx*sn+hz*c; hx=nx; hz=nz; }
  return {hx,hy,hz,top:cy+hy,bottom:cy-hy};
}
function isSolid(o){ return o.solid!==false && !NON_SOLID.has(o.shape) && o.mat!=='glass'; }
// Highest standable surface under (x,z) that the feet can reach (step-up .62).
function supportAt(x,z,feetY){
  let best={h:0,obj:null};
  for(const {data:o} of world.values()){
    if(!isSolid(o)) continue;
    const b=objBox(o);
    if(Math.abs(x-o.x)>b.hx+.30 || Math.abs(z-o.z)>b.hz+.30) continue;
    if(b.top>feetY+.62) continue;            // too high to step onto from here
    if(b.top>best.h) best={h:b.top,obj:o};
  }
  return best;
}
function resolveWalls(){
  const feet=rig.position.y, head=feet+1.7, R=.34;
  for(const {data:o} of world.values()){
    if(!isSolid(o)) continue;
    const b=objBox(o);
    if(b.top<=feet+.62) continue;             // steppable: supportAt handles it
    if(b.bottom>=feet+1.25) continue;         // overhead slab: duck under, never shove
    const dx=rig.position.x-o.x, dz=rig.position.z-o.z;
    const px=b.hx+R-Math.abs(dx), pz=b.hz+R-Math.abs(dz);
    if(px<=0||pz<=0) continue;
    if(px<pz) rig.position.x=o.x+Math.sign(dx||1)*(b.hx+R);
    else rig.position.z=o.z+Math.sign(dz||1)*(b.hz+R);
  }
}

// ---------- movement (PC keys/drag, touch joystick-less drag, VR thumbstick) ----------
const keys={}; let yaw=0, pitch=0, vy=0, grounded=true;
addEventListener('keydown',e=>{ if(e.target.tagName==='INPUT')return; keys[e.code]=true;
  if(e.code==='Space'&&grounded){vy=playerJumpVel;grounded=false;} });
addEventListener('keyup',e=>keys[e.code]=false);
let dragging=false,lx=0,ly=0,moved=0;
renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;lx=e.clientX;ly=e.clientY;moved=0;});
addEventListener('pointerup',e=>{
  if(dragging && moved<6 && e.target===renderer.domElement) clickPlace(e);
  dragging=false;
});
addEventListener('pointermove',e=>{
  if(!dragging)return;
  const dx=e.clientX-lx, dy=e.clientY-ly; lx=e.clientX; ly=e.clientY; moved+=Math.abs(dx)+Math.abs(dy);
  yaw-=dx*.005; pitch=Math.max(-1.2,Math.min(1.2,pitch-dy*.005));
});
renderer.domElement.addEventListener('contextmenu',e=>{e.preventDefault(); clickPlace(e,true);});

const ray=new THREE.Raycaster();
function clickPlace(e, remove=false){
  const ndc=new THREE.Vector2((e.clientX/innerWidth)*2-1, -(e.clientY/innerHeight)*2+1);
  ray.setFromCamera(ndc,camera);
  const hits=ray.intersectObjects([ground,...[...world.values()].map(w=>w.mesh)]);
  if(!hits.length)return;
  const hit=hits[0];
  if(remove){ if(hit.object.userData.id){ removeObject(hit.object.userData.id); sendAction('remove',{id:hit.object.userData.id}); } return; }
  const p=hit.point;
  place(selShape, selColor, p.x, Math.max(.5,p.y+.5*selScale), p.z, selScale);
}

// ---------- WebXR (Quest 1/2 Browser) ----------
if(navigator.xr){
  navigator.xr.isSessionSupported('immersive-vr').then(ok=>{
    if(ok){ $('vr').style.display='block'; }
  }).catch(()=>{});
}
$('vr').onclick=async()=>{
  try{
    const session=await navigator.xr.requestSession('immersive-vr',
      { optionalFeatures:['local-floor','bounded-floor'] });
    await renderer.xr.setSession(session);
    chatLine('🥽','VR on! Trigger=place, grip=cycle shape, thumbstick=move, A/X=talk to AI, B/Y=mute');
  }catch(err){ alert('VR failed: '+err.message+'\nTip: Quest needs HTTPS or localhost for WebXR. See README (adb / https tunnel options).'); }
};
const shapeKeys=Object.keys(SHAPES);
for(let i=0;i<2;i++){
  const c=renderer.xr.getController(i); rig.add(c);
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,-6)]),
    new THREE.LineBasicMaterial({color:0xff9f43}));
  c.add(line);
  c.addEventListener('selectstart',()=>{
    // place in front of controller ray hit / 3m ahead
    const origin=new THREE.Vector3(), dir=new THREE.Vector3(0,0,-1);
    c.getWorldPosition(origin); dir.applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()));
    ray.set(origin,dir);
    const hits=ray.intersectObjects([ground,...[...world.values()].map(w=>w.mesh)]);
    const p=hits.length?hits[0].point:origin.clone().add(dir.multiplyScalar(3));
    place(selShape, selColor, p.x, Math.max(.5,p.y+.5), p.z, selScale);
  });
  c.addEventListener('squeezestart',()=>{
    selShape=shapeKeys[(shapeKeys.indexOf(selShape)+1)%shapeKeys.length];
    palette.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.shape===selShape));
  });
}


// One physics tick: move, collide with walls, gravity, land/stand on tops,
// step up stairs, bounce/lava/gem/portal, enemy chase. Exposed for tests.
function stepPhysics(dt,t=0){
  const speed=(keys.ShiftLeft?11:6)*playerSpeedMul;
  const f=(keys.KeyW?1:0)-(keys.KeyS?1:0), st=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  if(renderer.xr.isPresenting){
    const session=renderer.xr.getSession();
    for(const src of session.inputSources){
      const ax=src.gamepad&&src.gamepad.axes;
      if(ax&&ax.length>=4&&(Math.abs(ax[2])>.15||Math.abs(ax[3])>.15)){
        const head=new THREE.Vector3(); camera.getWorldDirection(head); head.y=0; head.normalize();
        const right=new THREE.Vector3(-head.z,0,head.x);
        rig.position.addScaledVector(head,-ax[3]*speed*dt).addScaledVector(right,ax[2]*speed*dt);
      }
    }
  }else{
    rig.position.x+=(Math.sin(yaw)*-f+Math.cos(yaw)*st)*speed*dt;
    rig.position.z+=(Math.cos(yaw)*-f-Math.sin(yaw)*st)*speed*dt;
    camera.rotation.set(pitch,yaw,0,'YXZ');
  }
  const rr=Math.hypot(rig.position.x,rig.position.z);
  if(rr>43){ rig.position.x*=43/rr; rig.position.z*=43/rr; }
  resolveWalls();
  // gravity + standing on object tops
  const wasGrounded=grounded;
  vy-=16*dt; rig.position.y+=vy*dt;
  const sup=supportAt(rig.position.x,rig.position.z,Math.max(rig.position.y,wasGrounded?rig.position.y-vy*dt:rig.position.y));
  if(vy<=0 && rig.position.y<=sup.h+.02){
    // bounce pads launch instead of landing
    if(sup.obj&&sup.obj.shape==='bounce'&&wasGrounded===false||sup.obj&&sup.obj.shape==='bounce'&&vy<-2){
      vy=11; grounded=false; rig.position.y=sup.h+.05;
    } else { rig.position.y=sup.h; vy=0; grounded=true; }
  } else if(wasGrounded && vy<=0 && sup.h>=rig.position.y-.7){
    rig.position.y=sup.h; vy=0; grounded=true; // walked down a step / slope
  } else grounded=false;
  if(rig.position.y<0){ rig.position.y=0; vy=0; grounded=true; }
  // pickups / hazards (feet-based)
  for(const {data,mesh} of [...world.values()]){
    if((SHAPES[data.shape]||{}).spin){ mesh.rotation.y+=dt*1.8; mesh.position.y=data.y+Math.sin(t*2+data.x)*.12; }
    const d=Math.hypot(rig.position.x-data.x, rig.position.z-data.z);
    const feetNear=Math.abs(rig.position.y-data.y)<1.6;
    if(d<1.1*(data.s||1) && feetNear){
      if(data.shape==='bounce'&&vy<=0&&rig.position.y<data.y+.6){ vy=11; grounded=false; }
      if(data.shape==='lava'&&rig.position.y<.5){ rig.position.set(0,0,20); vy=0; chatLine('🌋','Lava! Back to start'); }
      if(data.shape==='gem'){ removeObject(data.id); sendAction('remove',{id:data.id});
        gemsCollected++; $('gems').textContent='💎 '+gemsCollected; }
      if(data.shape==='portal'){ rig.position.set(0,0,20); vy=0; chatLine('🌀','Portal! You made it 🎉'); }
    }
  }
  // enemies chase the player (spawn synced; chase is local + lively)
  for(const {data,mesh} of world.values()){
    if(data.shape!=='enemy') continue;
    const dx=rig.position.x-data.x, dz=rig.position.z-data.z, d=Math.hypot(dx,dz);
    if(d>1.25){ data.x+=dx/d*2.3*dt; data.z+=dz/d*2.3*dt; }
    mesh.position.set(data.x,.8*(data.s||1)+Math.abs(Math.sin(t*6+data.x))*.22,data.z);
    mesh.rotation.y+=dt*3;
    if(d<1.25 && performance.now()-enemyBumpAt>1600){ enemyBumpAt=performance.now();
      rig.position.x+=dx/(d||1)*2.4; rig.position.z+=dz/(d||1)*2.4; vy=4.5; grounded=false;
      chatLine('👾','Enemy bumped you! Say "remove enemies" if they are too much'); }
  }
}

loadWorld(template('candy')); // pretty backdrop before joining
// ---------- join ----------
function realJoin(name, code){
  $('join').style.display='none';
  const b=$('bootstatus'); if(b) b.style.display='none';
  Promise.resolve(join(name||'Player', code||'')).catch(e=>{
    $('status').textContent='⚠️ Join hiccup: '+(e&&e.message||e)+' — solo world loaded';
    try{ if(!myId){ myId='solo-'+crypto.randomUUID().slice(0,8); loadWorld(template('candy')); } }catch{}
  });
}
window.__vibeRealJoin=realJoin; window.__vibeGameReady=true;
if(window.__vibeJoinQueue){ const q=window.__vibeJoinQueue; window.__vibeJoinQueue=null; realJoin(q.name,q.code); }
try{ const q=new URLSearchParams(location.search); const rc=q.get('room');
  if(rc && $('roomcode')) $('roomcode').value=rc.toUpperCase(); }catch{}
$('name').addEventListener('keydown',e=>{if(e.key==='Enter')$('joinbtn').click();});
try{ const saved=sessionStorage.getItem('vibe-name');
  if(saved){ $('name').value=saved;
    if(sessionStorage.getItem('vibe-autojoin')){ sessionStorage.removeItem('vibe-autojoin');
      setTimeout(()=>$('joinbtn').click(),400); } } }catch{}
if(location.protocol==='file:') $('joinnote').textContent='⚠️ Opened as a file: solo/host only.';

// ---------- loop ----------
const clock=new THREE.Clock();
renderer.setAnimationLoop(()=>{
  const dt=Math.min(clock.getDelta(),.05), t=clock.elapsedTime;
  stepPhysics(dt,t);
  updateVoiceVolumes();
  if(aiBubble.sp.visible && performance.now()>aiBubble.until) aiBubble.sp.visible=false;
  if(renderer.xr.isPresenting){
    const session=renderer.xr.getSession();
    for(const src of session.inputSources){
      const btns = src.gamepad && src.gamepad.buttons;
      if(!btns) continue;
      const muteBtn = btns[5]; // B / Y
      if(voiceOn && muteBtn && muteBtn.pressed && !src._muteHeld){ src._muteHeld=true; setMuted(!voiceMuted); }
      if(muteBtn && !muteBtn.pressed) src._muteHeld=false;
      const aiBtn = btns[4]; // A / X = talk to AI
      if(aiBtn && aiBtn.pressed && !src._aiHeld){ src._aiHeld=true;
        listening?stopListening():startListening(); }
      if(aiBtn && !aiBtn.pressed) src._aiHeld=false;
    }
  }
  // smooth avatars
  for(const a of avatars.values()){
    a.position.lerp(a.userData.target,.25);
    a.rotation.y=a.userData.ry||0;
  }
  tickFps();
  renderer.render(scene,camera);
});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
