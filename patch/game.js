import * as THREE from 'three';
window.__vibeBootError=''; // join registration is at file end; inline watchdog reports if we die before it

// ---------- renderer / scene (Quest-friendly: capped pixel ratio, few lights) ----------
const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // Quest 1 fallback friendly
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e5);
scene.fog = new THREE.Fog(0x87b5e5, 40, 110);
const camera = new THREE.PerspectiveCamera(70, innerWidth/innerHeight, .1, 300);

// player rig: move rig, camera inside (works for flat + VR)
const rig = new THREE.Group(); rig.position.set(0, 0, 20); scene.add(rig);
camera.position.set(0, 1.7, 0); rig.add(camera);

scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(20, 30, 10); scene.add(sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(45, 40),
  new THREE.MeshStandardMaterial({ color:0x58b368, roughness:1 }));
ground.rotation.x = -Math.PI/2; ground.name = '__ground'; scene.add(ground);
// grid rings for depth
for (let r=10;r<=40;r+=10){
  const ring = new THREE.Mesh(new THREE.RingGeometry(r-.06,r+.06,48),
    new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.25,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2; ring.position.y=.02; scene.add(ring);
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
  portal:   { label:'🌀 Portal',   geo:()=>new THREE.TorusGeometry(1.1,.16,12,32), emissive:0xaa44ff, spin:true },
};
const geoCache = {}, matCache = {};
function meshFor(o){
  if(!geoCache[o.shape]) geoCache[o.shape] = (SHAPES[o.shape]||SHAPES.box).geo();
  const key = o.shape+o.color;
  if(!matCache[key]){
    const def = SHAPES[o.shape]||{};
    matCache[key] = new THREE.MeshStandardMaterial({ color:o.color, roughness:.55,
      emissive:def.emissive||0x000000, emissiveIntensity:def.emissive?.9:0 });
  }
  const m = new THREE.Mesh(geoCache[o.shape], matCache[key]);
  m.position.set(o.x,o.y,o.z); m.scale.setScalar(o.s||1); m.rotation.y = o.ry||0;
  if((SHAPES[o.shape]||{}).tilt) m.rotation.x = SHAPES[o.shape].tilt;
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
function place(shape, color, x, y, z, s=1, ry, tag){
  const o = { id: crypto.randomUUID(), shape, color, x:+x.toFixed(2), y:+y.toFixed(2), z:+z.toFixed(2), s, ry:ry!=null?ry:Math.random()*Math.PI, ...(tag?{tag}:{}) };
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
      conn.send({t:'welcome',id:gid,color:gp.color,objects:[...world.values()].map(w=>w.data),chat:chatHistory,players:combinedPlayers()});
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
        (d.chat||[]).forEach(m=>chatLine(m.name,m.text)); syncPlayers(d.players||[]); chatLine('🌐','Connected! You are in the vibe 🎉'); }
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
function aiFront(dist=7){ const f={x:-Math.sin(yaw),z:-Math.cos(yaw)}, r={x:Math.cos(yaw),z:-Math.sin(yaw)};
  return {cx:rig.position.x+f.x*dist, cz:rig.position.z+f.z*dist, f, r}; }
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
  const {cx,cz,f,r}=aiFront(dist); const ids=[]; let cleared=0;
  for(const w of [...world.values()]){
    const dx=w.data.x-cx, dz=w.data.z-cz;
    const side=dx*r.x+dz*r.z, fwd=dx*f.x+dz*f.z;
    const clearable=w.data.tag==='world'||!w.data.tag&&
      ['sphere','cone','crystal','torus','gem','bounce'].includes(w.data.shape);
    const hit=clearable&&(corridor ? (Math.abs(side)<corridor && fwd>-20 && fwd<20)
                       : Math.hypot(dx,dz)<clearR);
    if(hit){ removeObject(w.data.id); sendAction('remove',{id:w.data.id}); cleared++; } }
  const add=(shape,color,side,fwd,y,s=1,ry=0)=>{
    const o=place(shape,color,cx+r.x*side+f.x*fwd,y,cz+r.z*side+f.z*fwd,s,yaw+ry,'structure');
    ids.push(o.id); return o; };
  return {add,ids,cleared,done(detail){ lastAiBatch=ids;
    return {count:ids.length,detail:detail+(cleared?`, cleared ${cleared} old things to make space`:'')}; }};
}
function aiStructure(kind,t,col){
  const main=col?col.hex:null;
  if(kind==='house'||kind==='treehouse'){
    const b=aiBuilder(13,7.2), wall=main||'#f5cd79', roof='#e84118';
    if(kind==='treehouse'){ b.add('cylinder','#8b5a2b',0,0,2.2,3); b.add('tree','#27ae60',0,0,6.4,2.6);
      for(let i=0;i<5;i++) b.add('ramp','#a67c52',2.6,-2+i*.9,.5+i*.8,1.1); }
    const y0=kind==='treehouse'?3.4:0;
    for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++) b.add('box','#b08968',x*1.35,z*1.35,y0+.25,1.35);
    for(let lvl=0;lvl<3;lvl++){ const y=y0+1.1+lvl*1.25;
      for(let x=-2;x<=2;x++){ b.add('box',wall,x*1.35,2.7,y,1.3);
        if(!(x===0&&lvl<2)) b.add('box',wall,x*1.35,-2.7,y,1.3); }
      for(let z=-1;z<=1;z++){ b.add('box',wall,-2.7,z*1.35,y,1.3); b.add('box',wall,2.7,z*1.35,y,1.3); } }
    b.add('box','#6d4c2f',0,-2.75,y0+1.15,1.25); // door
    b.add('crystal','#74b9ff',-1.35,-2.85,y0+2.35,.8); b.add('crystal','#74b9ff',1.35,-2.85,y0+2.35,.8);
    for(let i=0;i<5;i++){ b.add('ramp',roof,-2.7+i*1.35,-1.5,y0+4.6,1.7);
      b.add('ramp',roof,-2.7+i*1.35,1.5,y0+4.6,1.7,Math.PI); }
    for(let i=0;i<5;i++) b.add('box',roof,-2.7+i*1.35,0,y0+5.5,1.25);
    b.add('cylinder','#95a5a6',1.9,1.6,y0+5.9,1.1);
    b.add('gem','#ffeaa7',0,-3.6,y0+2.6,1.2);
    if(kind==='house'){ b.add('tree','#27ae60',-4.6,-1,1.5,1.6); b.add('tree','#27ae60',4.6,-.4,1.5,1.4);
      for(let i=0;i<3;i++) b.add('cylinder','#dfe6e9',0,-4.4-i*1.5,.15,1.1); }
    return b.done(`walls, ${kind==='treehouse'?'a giant tree + ladder ramps, ':''}roof, door, 2 windows, chimney${kind==='house'?', path + 2 trees':''}`);
  }
  if(kind==='car'){
    const b=aiBuilder(9,6), body=main||'#e84118';
    for(let i=0;i<4;i++) b.add('box',body,0,-2.4+i*1.55,.85,1.55);
    b.add('box',body,0,-.4,1.95,1.45); b.add('box',body,0,1.05,1.95,1.45);
    b.add('crystal','#74b9ff',0,-1.35,1.95,1); b.add('crystal','#74b9ff',0,2,1.95,1);
    for(const [sx,sz] of [[-1.15,-2.2],[1.15,-2.2],[-1.15,2.2],[1.15,2.2]]){
      b.add('torus','#2f3542',sx,sz,.62,1.05,Math.PI/2); b.add('sphere','#dfe6e9',sx,sz,.62,.5); }
    b.add('gem','#ffeaa7',-.7,-3.35,.95,.8); b.add('gem','#ffeaa7',.7,-3.35,.95,.8);
    b.add('box','#2f3542',0,3.15,1.75,1.5); b.add('cylinder','#95a5a6',.7,3.3,.5,.7);
    return b.done('body, cabin, windows, 4 wheels, headlights + spoiler');
  }
  if(kind==='parkour'){
    const b=aiBuilder(23,0,4.6), cols=['#ff6b9d','#ffa502','#7bed9f','#70a1ff','#e056fd'];
    for(let i=0;i<12;i++){ const side=Math.sin(i*1.15)*3.2, y=.7+i*.62;
      b.add(i%3===2?'cylinder':'box',cols[i%5],side,-16+i*2.9,y,1.9);
      if(i%3===1) b.add('gem','#00e5ff',side,-16+i*2.9,y+1.15,1);
      if(i===4||i===8) b.add('bounce','#e056fd',side+2.6,-16+i*2.9,.3,1.5); }
    b.add('portal','#aa44ff',0,19,8.6,1.8);
    for(let i=0;i<6;i++) b.add('lava','#ff4400',i%2?6.5:-6.5,-12+i*6,.12,2.2);
    return b.done('12 climbing platforms, gems, 2 bounce pads, lava below, portal at the top');
  }
  if(kind==='castle'||kind==='tower'){
    const b=aiBuilder(14,8.2), stone=main||'#bdc3c7';
    if(kind==='tower'){ for(let i=0;i<7;i++) b.add('cylinder',stone,0,0,.9+i*1.55,2.6-i*.16);
      for(let i=0;i<6;i++){ const a=i*1.05; b.add('box','#f39c12',Math.cos(a)*3.1,Math.sin(a)*3.1,1.2+i*1.55,1.5);
        b.add('gem','#00e5ff',Math.cos(a)*3.1,Math.sin(a)*3.1,2.2+i*1.55,.9); }
      b.add('cone','#e84118',0,0,12.4,2.2); b.add('portal','#aa44ff',0,-3.6,1.7,1.6);
      return b.done('7 stacked levels, spiral gem platforms, cone roof + portal door'); }
    for(const [sx,sz] of [[-4.5,-4.5],[4.5,-4.5],[-4.5,4.5],[4.5,4.5]]){
      b.add('cylinder',stone,sx,sz,2.4,2.5); b.add('cone','#8e44ad',sx,sz,5.9,2.1);
      b.add('gem','#ffeaa7',sx,sz,7.4,.9); }
    for(let i=-3;i<=3;i++){ if(i!==0)b.add('box',stone,i*1.35,-4.5,1.6,1.5);
      b.add('box',stone,i*1.35,4.5,1.6,1.5); b.add('box',stone,-4.5,i*1.35,1.6,1.5);
      b.add('box',stone,4.5,i*1.35,1.6,1.5); }
    b.add('portal','#aa44ff',0,-4.5,1.8,1.7); b.add('crystal','#74b9ff',0,0,3.4,1.6);
    return b.done('4 towers with purple roofs, stone walls, portal gate + crystal heart');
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
  return false;
}
function aiCommand(raw, source='typed'){
  const p=(raw||'').trim(); if(!p) return '';
  let t=p.toLowerCase().replace(/^(ai|🤖)[,:]?\s+/,'')
    .replace(/^(please|can you|could you|will you|hey)\s+/,'').trim();
  $('prompt').value=p;
  const reply=(text)=>{ aiReply(text); return text; };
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
      const built=aiStructure(kind,t,envCol);
      if(built){ lastAiCommand=t;
        return reply(`Built a ${envCol?envCol.name+' ':''}${label} right in front of you (${built.count} pieces: ${built.detail}). Go check it out!`); }
    }
  }
  // themed world ("candy mountain with bounce pads") beats shape-add
  const themeEarly=Object.keys(THEMES).find(k=>t.includes(k));
  if(themeEarly && !/\b(add|spawn|put|place|more|summon)\b/.test(t)){
    const objs=buildWorld(p); loadWorld(objs); sendAction('load',{objects:objs});
    lastAiBatch=objs.map(o=>o.id); lastAiCommand=t;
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
    lastAiCommand=t; return reply(text);
  }
  // whole new themed world
  const theme=Object.keys(THEMES).find(k=>t.includes(k));
  if(theme||/\b(world|island|landscape|map)\b/.test(t)){
    const objs=buildWorld(p); loadWorld(objs); sendAction('load',{objects:objs});
    lastAiBatch=objs.map(o=>o.id); lastAiCommand=t;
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
  state:()=>({objects:world.size,
    byShape:Object.fromEntries([...world.values()].reduce((m,w)=>
      m.set(w.data.shape,(m.get(w.data.shape)||0)+1),new Map())),
    pos:{x:+rig.position.x.toFixed(1),z:+rig.position.z.toFixed(1)},yaw,
    lastBatch:lastAiBatch.length})};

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
  // move
  const speed=(keys.ShiftLeft?11:6)*playerSpeedMul;
  const f=(keys.KeyW?1:0)-(keys.KeyS?1:0), s=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  let mx=0,mz=0;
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
    mx=(Math.sin(yaw)*-f+Math.cos(yaw)*s)*speed*dt;
    mz=(Math.cos(yaw)*-f-Math.sin(yaw)*s)*speed*dt;
    rig.position.x+=mx; rig.position.z+=mz;
    camera.rotation.set(pitch,yaw,0,'YXZ');
  }
  const rr=Math.hypot(rig.position.x,rig.position.z);
  if(rr>43){ rig.position.x*=43/rr; rig.position.z*=43/rr; }
  // gravity / bounce pads / lava / gems
  vy-=16*dt; rig.position.y+=vy*dt;
  if(rig.position.y<=0){ rig.position.y=0; vy=0; grounded=true; }
  for(const {data,mesh} of world.values()){
    if((SHAPES[data.shape]||{}).spin){ mesh.rotation.y+=dt*1.8; mesh.position.y=data.y+Math.sin(t*2+data.x)*.12; }
    const d=Math.hypot(rig.position.x-data.x, rig.position.z-data.z);
    if(d<1.1*data.s && rig.position.y<data.y+1){
      if(data.shape==='bounce'&&vy<=0){ vy=11; grounded=false; }
      if(data.shape==='lava'){ rig.position.set(0,0,20); vy=0; chatLine('🌋','Lava! Back to start'); }
      if(data.shape==='gem'){ removeObject(data.id); sendAction('remove',{id:data.id});
        gemsCollected++; $('gems').textContent='💎 '+gemsCollected; }
      if(data.shape==='portal'){ rig.position.set(0,0,20); chatLine('🌀','Portal! You made it 🎉'); }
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
  renderer.render(scene,camera);
});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
