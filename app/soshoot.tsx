/**
 * SoShoot — full game screen.
 *
 * Multiplayer wiring:
 *  - Joins a Supabase Realtime channel per room: `soshoot:{roomId}`
 *  - Uses broadcast to publish live score/kill/wave ticks (~2 s intervals)
 *  - Uses presence to track who is currently online in the room
 *  - Scoreboard overlay updates in real-time from broadcast events
 *  - On game-over, writes final stats to `soshoot_scores` table and
 *    updates `soshoot_players` row
 *
 * Solo mode (no roomId param): same game, no realtime, no DB writes for scoreboard.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  Platform,
  StyleSheet,
  ScrollView,
  Animated,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/providers/AuthProvider';
import { supabase } from '@/lib/supabase';
import {
  leaveRoom,
  updatePlayerStats,
  saveSoShootScore,
  getRoomPlayers,
  setRoomStatus,
  type SoShootPlayer,
} from '@/services/soshoot';

// ── Inlined game HTML (verbatim from scripts/soshoot.html) ──────────────────
// We inject a small <script> at the bottom to bridge postMessage ↔ React Native
const buildGameHTML = (username: string, roomId: string | null) => {
  // The injected multiplayer bridge is added right before </body>
  const mpBridge = `
<script>
// ── Multiplayer bridge injected by SoShoot React Native wrapper ────────────
window.__MP_USERNAME = ${JSON.stringify(username)};
window.__MP_ROOM_ID  = ${JSON.stringify(roomId ?? '')};
window.__MP_PLAYERS  = {};   // userId → {username, score, kills, wave}

// Called periodically by the game loop to broadcast current stats
function _mpTick(score, kills, wave) {
  if (!window.ReactNativeWebView) return;
  window.ReactNativeWebView.postMessage(JSON.stringify({
    type: 'tick', score, kills, wave
  }));
}

// Called on game-over
function _mpGameOver(score, kills, wave) {
  if (!window.ReactNativeWebView) return;
  window.ReactNativeWebView.postMessage(JSON.stringify({
    type: 'gameover', score, kills, wave
  }));
}

// Called by RN to inject other players' scores into the HUD
window._receiveScoreboard = function(players) {
  window.__MP_PLAYERS = players;
  const board = document.getElementById('mp-board');
  if (!board) return;
  const sorted = Object.values(players).sort((a,b) => b.score - a.score);
  board.innerHTML = sorted.map((pl, i) =>
    '<div class="mp-row">' +
    '<span class="mp-rank">#'+(i+1)+'</span>' +
    '<span class="mp-name">' + pl.username.slice(0,14) + '</span>' +
    '<span class="mp-score">' + pl.score.toLocaleString() + '</span>' +
    '</div>'
  ).join('');
};

// Patch game-over handler to also call our bridge
const _origTick = typeof tick !== 'undefined' ? tick : null;
// We hook into the render loop via a setInterval since tick() is defined later
let _lastTick = 0;
setInterval(function() {
  if (typeof score !== 'undefined' && typeof kills !== 'undefined' && typeof wave !== 'undefined' && typeof started !== 'undefined' && started && !over) {
    const now = Date.now();
    if (now - _lastTick > 2000) {
      _lastTick = now;
      _mpTick(score, kills, wave);
    }
  }
}, 500);

// Patch the game's $('again') and $('over') to detect game over
document.addEventListener('DOMContentLoaded', function() {});
// Since the game sets over=true and shows #over, we watch for it
const _overObserver = new MutationObserver(function() {
  const ov = document.getElementById('over');
  if (ov && ov.style.display === 'flex') {
    if (typeof score !== 'undefined') _mpGameOver(score, kills, wave);
    _overObserver.disconnect();
  }
});
setTimeout(function() {
  const ov = document.getElementById('over');
  if (ov) _overObserver.observe(ov, { attributes: true, attributeFilter: ['style'] });
}, 1000);
<\/script>
`;

  // Multiplayer scoreboard panel (injected into the HTML)
  const mpPanel = roomId ? `
<style>
#mp-panel{
  position:fixed;right:16px;top:calc(14px + env(safe-area-inset-top,0px));
  background:rgba(10,11,16,.82);border:1px solid rgba(255,200,61,.35);
  border-radius:10px;padding:8px 10px;min-width:180px;max-width:220px;z-index:30;
}
#mp-panel h4{margin:0 0 6px;font-size:11px;color:#ffc83d;letter-spacing:.5px}
.mp-row{display:flex;align-items:center;gap:6px;margin-bottom:3px;font-size:12px}
.mp-rank{color:#9ca3af;width:18px;flex-shrink:0}
.mp-name{flex:1;color:#f4f1ea;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mp-score{color:#ffc83d;font-size:11px}
</style>
<div id="mp-panel">
  <h4>&#127942; PLAYERS</h4>
  <div id="mp-board"></div>
</div>
` : '';

  // Read the full soshoot.html and inject the bridge + panel
  // The raw HTML is embedded here as a template literal
  return RAW_GAME_HTML
    .replace('</body>', mpPanel + mpBridge + '</body>');
};

// ── Raw game HTML from scripts/soshoot.html ─────────────────────────────────
const RAW_GAME_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Dusk City: Strike Force</title>
<link href="https://fonts.googleapis.com/css2?family=Bungee&display=swap" rel="stylesheet">
<style>
:root{--bg:#14161d;--ink:#f4f1ea;--gold:#ffc83d;--cy:#35e0ff;--red:#ff4d4d;color-scheme:dark}
html,body{margin:0;height:100%;background:var(--bg);overflow:hidden;font-family:Bungee,Impact,sans-serif;color:var(--ink)}
canvas#c{display:block;width:100%;height:100%;cursor:none;touch-action:none}
.h{position:fixed;pointer-events:none;text-shadow:0 2px 0 rgba(10,11,16,.9),0 0 8px rgba(10,11,16,.8)}
#score{left:16px;top:calc(12px + env(safe-area-inset-top,0px));font-size:34px;color:var(--gold)}
#combo{left:16px;top:calc(56px + env(safe-area-inset-top,0px));font-size:18px;color:var(--red)}
#bars{left:16px;top:calc(86px + env(safe-area-inset-top,0px));width:180px}
#bars i{display:block;height:10px;margin-bottom:5px;background:rgba(0,0,0,.55)}
#bars b{display:block;height:100%}
#wave{right:16px;top:calc(12px + env(safe-area-inset-top,0px));font-size:20px;text-align:right}
#cross{left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;border:2px solid rgba(255,255,255,.85);border-radius:50%;box-shadow:0 0 6px #000}
#cross:after{content:"";position:absolute;left:10px;top:10px;width:4px;height:4px;background:var(--red);border-radius:50%}
#t{left:0;right:0;top:24%;text-align:center;font-size:30px;color:var(--gold);opacity:0}
@keyframes pop{0%{opacity:1;transform:translateY(0)}70%{opacity:1}100%{opacity:0;transform:translateY(-30px)}}
#hurt{position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle,transparent 45%,rgba(220,20,20,.75))}
#mini{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));width:150px;height:150px;border-radius:12px;border:3px solid rgba(255,255,255,.5)}
.ov{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(10,11,16,.86);text-align:center;padding:24px;box-sizing:border-box;overflow:auto}
#over{display:none}
.tb{position:fixed;display:none;width:84px;height:84px;border-radius:50%;border:3px solid rgba(255,255,255,.6);color:#fff;font-size:16px;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none}
#bF{left:18px;bottom:calc(30px + env(safe-area-inset-bottom,0px));background:rgba(255,60,60,.4)}
#bJ{left:120px;bottom:calc(30px + env(safe-area-inset-bottom,0px));background:rgba(53,224,255,.35)}
.tb svg{width:46px;height:46px;pointer-events:none}
#bB{left:18px;bottom:calc(128px + env(safe-area-inset-bottom,0px));background:rgba(80,140,255,.4)}
@media (hover:none){.tb{display:flex}}
h1{font-size:clamp(36px,8vw,84px);margin:0;color:var(--gold);text-shadow:4px 4px 0 #8b1a1a}
.ov p{font-family:system-ui,sans-serif;line-height:1.7;max-width:560px;margin:18px auto 24px;font-size:16px}
.ov b{color:var(--gold)}
button{font:inherit;font-size:22px;padding:12px 30px;background:var(--gold);color:#14161d;border:0;cursor:pointer;border-radius:4px}
button:focus-visible{outline:3px solid #fff;outline-offset:3px}
</style></head><body>
<canvas id="c"></canvas>
<div class="h" id="score"></div><div class="h" id="combo"></div>
<div class="h" id="bars"><i><b id="hp" style="background:#ff4d6d"></b></i><i id="fb"><b id="fu" style="background:#35e0ff"></b></i></div>
<div class="h" id="wave"></div><div class="h" id="cross"></div><div class="h" id="t"></div><div id="hurt"></div>
<div class="tb" id="bF" aria-label="Fire"><svg viewBox="0 0 24 24"><path d="M12 2c3 2.5 4.5 5.5 4.5 8.5V16h-9v-5.5C7.5 7.5 9 4.5 12 2z" fill="#ffd166"/><rect x="7" y="17" width="10" height="4" rx="1" fill="#c9a227"/></svg></div><div class="tb" id="bJ" aria-label="Fly"><svg viewBox="0 0 24 24"><path d="M2 15c4-1 7-4 9-10 1 3 1 5 .5 7 3-1 6-3 8.5-7 .5 6-2 12-9 15l-3-1 2-1.5-3 .3 1.7-1.6-3 .3z" fill="#bff6ff"/></svg></div><div class="tb" id="bB" aria-label="Boat"><svg viewBox="0 0 24 24"><path d="M2 14h20l-3 6H5z" fill="#8fc2ff"/><path d="M11 3v9H5z" fill="#fff"/><path d="M12 5l7 7h-7z" fill="#dfe9ff"/></svg></div><canvas id="mini" width="150" height="150"></canvas>
<div class="ov" id="intro"><div><h1>Strike Force</h1>
<p>Hostile troops have taken the city. Every kill scores points, headshots score more, and chained kills multiply them.<br><br>On PC: <b>left-click</b> fires, <b>right-click</b> moves. Mobile: drag to run, tap <b>&#128299;</b> to fire, hold <b>&#129331;</b> to fly.<br>Run into buildings to wall-run. Find helicopters &amp; boats to gain the edge.<br><br>In <b>multiplayer</b>: each player runs their own match — scores sync live. The highest scorer wins the room!</p>
<button id="go">Deploy</button></div></div>
<div class="ov" id="over"><div><h1>Down</h1><p id="fin"></p><button id="again">Redeploy</button></div></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const $=id=>document.getElementById(id),cv=$('c'),K={};
let started=false,over=false,yaw=0,cyaw=0,pitch=-.2,best=0,mt=null,rm=0,fireId=null,moveId=null;const aim={nx:0,ny:0};
const lock=()=>{};
addEventListener('keydown',e=>{K[e.code]=1;if(/Space|Arrow/.test(e.code))e.preventDefault();if(e.code==='Enter'&&!started)start();if(e.code==='KeyR'&&over)reset()});
addEventListener('keyup',e=>K[e.code]=0);
const tv=new THREE.Vector3(),nd=e=>{aim.nx=e.clientX/innerWidth*2-1;aim.ny=1-e.clientY/innerHeight*2;const c=$('cross').style;c.left=e.clientX+'px';c.top=e.clientY+'px'};
function rayAt(nx,ny){return tv.set(nx,ny,.5).unproject(cam).sub(cam.position).normalize()}
function enemyAt(r,pad){const o=cam.position;let bt=castB(o.x,o.y,o.z,r.x,r.y,r.z),be=null;for(const e of en){if(e.dead)continue;const s=e.sc,t=raySph(o.x,o.y,o.z,r.x,r.y,r.z,e.x,e.y0+10*s,e.z,11*s*pad);if(t<bt){bt=t;be=e}}return be}
function setTarget(){const r=rayAt(aim.nx,aim.ny),o=cam.position,t=castB(o.x,o.y,o.z,r.x,r.y,r.z)+18;mt={x:cl(o.x+r.x*t),z:cl(o.z+r.z*t),y:Math.max(0,o.y+r.y*t)}}
cv.addEventListener('pointerdown',e=>{if(!started||over)return;try{cv.setPointerCapture(e.pointerId)}catch(_){}nd(e);if(e.pointerType==='mouse'){if(e.button===0)fireId=e.pointerId;else if(e.button===2){moveId=e.pointerId;setTarget()}return}
  if(fireId===null&&enemyAt(rayAt(aim.nx,aim.ny),e.pointerType==='touch'?2:1.4))fireId=e.pointerId;else if(moveId===null){moveId=e.pointerId;setTarget()}});
cv.addEventListener('pointermove',e=>{if(!started)return;nd(e);if(e.pointerId===moveId)setTarget()});
const pup=e=>{if(e.type==='pointercancel'){fireId=moveId=null;return}if(e.pointerType==='mouse'){if(e.button===0)fireId=null;if(e.button===2)moveId=null;return}if(e.pointerId===fireId)fireId=null;if(e.pointerId===moveId)moveId=null};
cv.addEventListener('pointerup',pup);cv.addEventListener('pointercancel',pup);cv.addEventListener('contextmenu',e=>e.preventDefault());
for(const [id,k] of [['bF','KeyF'],['bJ','Space']]){const b=$(id);b.addEventListener('pointerdown',e=>{K[k]=1;e.preventDefault()});for(const ev of['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>{K[k]=0})}

function start(){started=true;$('intro').style.display='none';lock();nextWave()}
$('go').onclick=start;$('again').onclick=reset;
function toast(s){const t=$('t');t.textContent=s;t.style.animation='none';void t.offsetWidth;t.style.animation='pop 1.4s forwards'}

const ren=new THREE.WebGLRenderer({canvas:cv,antialias:true});ren.setPixelRatio(Math.min(devicePixelRatio,2));
const scene=new THREE.Scene();scene.background=new THREE.Color(0x4a2c5e);scene.fog=new THREE.Fog(0x7a4570,200,1500);
const cam=new THREE.PerspectiveCamera(65,1,1,4000);
function rs(){ren.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',rs);rs();
scene.add(new THREE.HemisphereLight(0xffb6a0,0x2a2438,.95));
const sun=new THREE.DirectionalLight(0xffa860,.85);sun.position.set(-300,200,-200);scene.add(sun);
const LM=(c,o)=>new THREE.MeshLambertMaterial(Object.assign({color:c},o||{})),BM=c=>new THREE.MeshBasicMaterial({color:c}),gc={};
function bx(w,h,d,m,x,y,z){const k=w+','+h+','+d,o=new THREE.Mesh(gc[k]||(gc[k]=new THREE.BoxGeometry(w,h,d)),m);o.position.set(x,y,z);return o}
const R=(a,b)=>a+Math.random()*(b-a),Pk=a=>a[Math.random()*a.length|0];
const G=400,RW=60,WL=-6,cl=v=>v;
const hs=(a,b)=>{let h=Math.imul(a|0,374761393)+Math.imul(b|0,668265263);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296};
const waterCell=(i,j)=>{const a=Math.floor(i/4),b=Math.floor(j/4);return(a===1&&b===0)||(!(a===0&&b===0)&&hs(a,b*7+3)<.3)};
const isWater=(x,z)=>waterCell(Math.floor(x/G),Math.floor(z/G));
const bcol=[0xe4572e,0xf3a712,0x5a6fc0,0xa86fa8,0x669bbc,0xc9a66b,0xd65a7e,0x4f9d8a];
const wt=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,64,64);for(let i=0;i<4;i++)for(let j=0;j<4;j++){x.fillStyle=Math.random()<.35?'#ffd77a':'#2a3150';x.fillRect(i*16+3,j*16+4,10,9)}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t})();
const txs={},wmat={},rmat=LM(0x555a6b),woodM=LM(0x8a5a2b);
function bmat(ci,fl){const k=ci+'_'+fl;if(!wmat[k]){const t=txs[fl]||(txs[fl]=(()=>{const c=wt.clone();c.needsUpdate=true;c.repeat.set(130/64,fl/4);return c})());wmat[k]=LM(bcol[ci],{map:t})}return wmat[k]}
function tileTex(park){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.scale(.64,.64);x.fillStyle='#2a2e3b';x.fillRect(0,0,G,G);if(park){x.fillStyle='#3f7d4c';x.fillRect(RW,RW,G-2*RW,G-2*RW)}else{x.fillStyle='#6a6f80';x.fillRect(RW-12,RW-12,G-2*RW+24,G-2*RW+24)}x.strokeStyle='rgba(243,211,107,.7)';x.lineWidth=4;x.setLineDash([22,26]);x.beginPath();for(const e of[1,G-1]){x.moveTo(e,RW+14);x.lineTo(e,G-RW-14);x.moveTo(RW+14,e);x.lineTo(G-RW-14,e)}x.stroke();const t=new THREE.CanvasTexture(c);t.anisotropy=8;return t}
const tileM=[new THREE.MeshLambertMaterial({map:tileTex(0)}),new THREE.MeshLambertMaterial({map:tileTex(1)})];
const wtex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#2b86b5';x.fillRect(0,0,128,128);for(let i=0;i<70;i++){x.strokeStyle='rgba(255,255,255,'+R(.05,.16)+')';x.lineWidth=R(1,2.5);const a=R(0,128),b=R(0,128);x.beginPath();x.moveTo(a,b);x.lineTo(a+R(8,24),b+R(-3,3));x.stroke()}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(30,30);return t})();
const wp=new THREE.Mesh(new THREE.PlaneGeometry(6000,6000),new THREE.MeshPhongMaterial({map:wtex,shininess:90,specular:0xffb080}));wp.rotation.x=-Math.PI/2;wp.position.y=-2;scene.add(wp);
const cells=new Map(),boats=[];let act=[],cci=1e9,ccj=1e9,eReq=0;
const BN=['BOAT','GUNBOAT','JET-SKI'],BP=[{mx:5,ac:.12,tr:.035,dm:1,rate:7},{mx:7.5,ac:.16,tr:.03,dm:2.2,rate:5},{mx:9.5,ac:.22,tr:.055,dm:1,rate:7}];
function hull(t,col){const g=new THREE.Group(),hm=LM(col),dk=LM(0x2b2f36);if(t===2){g.add(bx(22,3,8,hm,0,0,0),bx(8,3,6,dk,-3,3,0),bx(1.5,1.5,9,LM(0x111111),4,5,0));const b=bx(6,3,6,hm,12,0,0);b.rotation.y=Math.PI/4;g.add(b)}else if(t===1){const b=bx(9,5,9,hm,21,0,0);b.rotation.y=Math.PI/4;g.add(bx(42,5,14,hm,0,0,0),b,bx(43,1,3,LM(0xd9534f),0,2.6,0),bx(9,5,9,dk,-10,5,0),bx(7,4,7,dk,7,5,0),bx(15,1.6,1.6,LM(0x111111),15,6.5,0))}else{const b=bx(9,5,9,hm,19,0,0);b.rotation.y=Math.PI/4;g.add(bx(36,5,15,hm,0,0,0),b,bx(10,7,10,LM(0xf4f1ea),-7,6,0),bx(2,3,10.2,LM(0x10141f),-3,7,0))}return g}
function mkBoat(x,z,a,cell,t){const col=t===1?0x4a5560:t===2?Pk([0xffd23d,0x35e0ff,0xff4da6]):Pk([0xe9ecef,0xd9534f,0xf0ad4e,0x5bc0de]),g=hull(t,col);g.position.set(x,-1.5,z);scene.add(g);const b={x,z,a,v:0,m:g,cell,t};boats.push(b);return b}
function mkCell(i,j){const c={i,j,k:i+','+j,water:waterCell(i,j),lots:[],park:false},g=new THREE.Group();g.position.set(i*G,0,j*G);c.g=g;if(c.water){const n=hs(i,j*3)<.6?2:1;for(let q=0;q<n;q++)mkBoat(i*G+R(80,320),j*G+R(80,320),R(0,6.28),c.k,Math.random()<.5?0:Math.random()<.5?1:2);return c}c.park=hs(i+99,j-7)<.1;const t=new THREE.Mesh(gc.tile||(gc.tile=new THREE.PlaneGeometry(G,G)),tileM[c.park?1:0]);t.rotation.x=-Math.PI/2;t.position.set(G/2,0,G/2);g.add(t);for(const [dx,dz] of[[1,0],[0,1],[-1,0],[0,-1]]){if(!waterCell(i+dx,j+dz)||hs(i*3+dx,j*3+dz+11)>.7)continue;const ex=G/2+dx*G/2,ez=G/2+dz*G/2,cx=ex+dx*24,cz=ez+dz*24,w=dx?60:16,d=dz?60:16;g.add(bx(w,1.5,d,woodM,cx,.75,cz));c.lots.push({x:i*G+cx-w/2,z:j*G+cz-d/2,w,d,top:1.5});mkBoat(i*G+ex+dx*78,j*G+ez+dz*78,Math.atan2(dz,dx),c.k,Math.random()<.5?1:2);break}if(c.park){for(let k=0;k<7;k++){const tr=new THREE.Group();tr.add(bx(5,16,5,LM(0x5a3b24),0,8,0));const l=new THREE.Mesh(gc.cone||(gc.cone=new THREE.ConeGeometry(15,38,7)),LM(0x2f7d46));l.position.y=32;tr.add(l);tr.scale.setScalar(R(.8,1.4));tr.position.set(RW+R(25,230),0,RW+R(25,230));g.add(tr)}}else for(let a=0;a<2;a++)for(let b=0;b<2;b++){const r=hs(i*2+a,j*2+b+500),fl=r>.9?Math.round(20+(r-.9)*150):3+Math.round(r*15),top=fl*16,lx=RW+a*150,lz=RW+b*150,s=bmat(Math.floor(hs(i+a*5,j+b*3)*8),fl);const m=new THREE.Mesh(gc.cb||(gc.cb=new THREE.BoxGeometry(130,1,130)),[s,s,rmat,rmat,s,s]);m.scale.y=top;m.position.set(lx+65,top/2,lz+65);g.add(m);c.lots.push({x:i*G+lx,z:j*G+lz,w:130,d:130,top})}return c}
function stream(){const ci=Math.floor(p.x/G),cj=Math.floor(p.z/G);if(ci===cci&&cj===ccj)return;cci=ci;ccj=cj;const RD=4;for(const [k,c] of cells)if(Math.abs(c.i-ci)>RD||Math.abs(c.j-cj)>RD){scene.remove(c.g);cells.delete(k);for(let q=boats.length-1;q>=0;q--)if(boats[q].cell===k){scene.remove(boats[q].m);boats.splice(q,1)}}for(let i=ci-RD;i<=ci+RD;i++)for(let j=cj-RD;j<=cj+RD;j++)if(!cells.has(i+','+j)){const c=mkCell(i,j);cells.set(c.k,c);scene.add(c.g)}for(let q=boats.length-1;q>=0;q--){const b=boats[q];if(!b.cell&&b!==p.boat&&Math.hypot(b.x-p.x,b.z-p.z)>1800){scene.remove(b.m);boats.splice(q,1)}}act=[];for(const c of cells.values())for(const l of c.lots)act.push(l)}
function solid(x,z,r,y){for(const b of act)if(y<b.top-3&&x>b.x-r&&x<b.x+b.w+r&&z>b.z-r&&z<b.z+b.d+r)return b;return null}
function gh(x,z,y){let h=isWater(x,z)?WL:0;for(const b of act)if(b.top<=y+3&&b.top>h&&x>b.x&&x<b.x+b.w&&z>b.z&&z<b.z+b.d)h=b.top;return h}
function rayBox(ox,oy,oz,dx,dy,dz,x0,y0,z0,x1,y1,z1){let tn=0,tf=1e9,t1,t2;const sl=(o,d,a,b)=>{if(Math.abs(d)<1e-9)return o>=a&&o<=b;t1=(a-o)/d;t2=(b-o)/d;if(t1>t2){const s=t1;t1=t2;t2=s}tn=Math.max(tn,t1);tf=Math.min(tf,t2);return tn<=tf};return sl(ox,dx,x0,x1)&&sl(oy,dy,y0,y1)&&sl(oz,dz,z0,z1)?tn:1e9}
function raySph(ox,oy,oz,dx,dy,dz,cx,cy,cz,r){const x=ox-cx,y=oy-cy,z=oz-cz,b=x*dx+y*dy+z*dz,disc=b*b-(x*x+y*y+z*z-r*r);if(disc<0)return 1e9;const s=Math.sqrt(disc),t=-b-s;return t>0?t:(s-b>0?.01:1e9)}
function castB(ox,oy,oz,dx,dy,dz){let t=1500;if(dy<-1e-6){const g=-oy/dy;if(g>0&&g<t)t=g}for(const b of act){const cx=b.x+b.w/2-ox,cz=b.z+b.d/2-oz;if(cx*cx+cz*cz>(t+100)*(t+100))continue;const r=rayBox(ox,oy,oz,dx,dy,dz,b.x,0,b.z,b.x+b.w,b.top,b.z+b.d);if(r<t)t=r}return t}
const rg=new THREE.RingGeometry(.6,1,20);let rp=[];
function ripple(x,z,s){if(rp.length>70)return;const m=new THREE.Mesh(rg,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.position.set(x,-1.6,z);m.scale.setScalar(s);scene.add(m);rp.push({m,l:50})}
function wake(b){const c=Math.cos(b.a),s=Math.sin(b.a),k=b.t===2?9:18;ripple(b.x-c*k-s*5,b.z-s*k+c*5,3+Math.abs(b.v));ripple(b.x-c*k+s*5,b.z-s*k-c*5,3+Math.abs(b.v))}
function enterBoat(){let best=null,bd=55;for(const b of boats){const d=Math.hypot(b.x-p.x,b.z-p.z);if(d<bd){bd=d;best=b}}if(best){p.boat=best;best.cell=null;mt=null;toast(BN[best.t]+'  E to leave')}}
function leaveBoat(){const b=p.boat,x=b.x-Math.sin(b.a)*22,z=b.z+Math.cos(b.a)*22;p.x=x;p.z=z;p.y=gh(x,z,40);p.vx=p.vz=p.vy=0;p.boat=null;b.v=0}
function boatStep(){const b=p.boat,P=BP[b.t];if(eReq){eReq=0;leaveBoat();return false}const trn=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0),f=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0);let thr=f,st=trn;if(!f&&!trn&&mt){const dx=mt.x-b.x,dz=mt.z-b.z,d=Math.hypot(dx,dz);if(d>24){const da=((Math.atan2(dz,dx)-b.a+Math.PI*3)%(Math.PI*2))-Math.PI;st=Math.max(-1,Math.min(1,da*2));thr=Math.abs(da)<1.4?1:.2}else mt=null}else if(f||trn)mt=null;b.v=Math.max(-1.5,Math.min(P.mx,(b.v+thr*P.ac)*.985));b.a+=st*P.tr*Math.min(1,Math.abs(b.v)/1.5)*(b.v<0?-1:1);const nx=b.x+Math.cos(b.a)*b.v,nz=b.z+Math.sin(b.a)*b.v;if(isWater(nx,nz)){b.x=nx;b.z=nz}else{if(Math.abs(b.v)>2)burst(b.x,0,b.z,8,0xdff6ff,1.5,2);b.v*=-.3}if(Math.abs(b.v)>1.2){if(T%3===0)wake(b);if(T%2===0)burst(b.x-Math.cos(b.a)*(b.t===2?10:20),-1,b.z-Math.sin(b.a)*(b.t===2?10:20),Math.abs(b.v)>4?3:1,0xffffff,.8)}p.x=b.x;p.z=b.z;p.y=1.5;p.vy=0;p.gnd=1;p.sw=0;p.moving=Math.abs(b.v)>.5;const fire=K.KeyF||fireId!==null;let ty=b.a;if(fire){const r=rayAt(aim.nx,aim.ny);ty=Math.atan2(r.z,r.x)}yaw+=(((ty-yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.16;cyaw+=(((b.a-cyaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.07;if(--p.cd<=0&&fire){p.cd=P.rate;pFire(P.dm)}p.hurt--;if(T-p.last>300&&p.hp<100)p.hp=Math.min(100,p.hp+.05);return true}
addEventListener('keydown',e=>{if(e.code==='KeyE'&&!e.repeat)eReq=1});
const helis=[];
function heliMesh(){const g=new THREE.Group(),b=LM(0x3b4a3b),d=LM(0x23282f);g.add(bx(26,11,13,b,0,8,0),bx(10,8,12,LM(0x7fd6ff),11,9.5,0),bx(28,3,3,b,-24,11,0),bx(2,10,1.5,d,-37,15,0),bx(30,1.2,1.5,d,0,1,-6.5),bx(30,1.2,1.5,d,0,1,6.5),bx(2,5,2,d,6,3.5,-6),bx(2,5,2,d,-6,3.5,6),bx(2,4,2,d,0,15.5,0));const r=new THREE.Group();r.position.y=18;r.add(bx(64,.5,3.5,d,0,0,0),bx(3.5,.5,64,d,0,0,0));g.add(r);g.userData={rot:r};return g}
function mkHeli(x,y,z){const m=heliMesh();m.position.set(x,y,z);scene.add(m);const h={x,y,z,a:R(0,6.28),v:0,vy:0,m,rot:m.userData.rot};helis.push(h);return h}
function enterHeli(){let best=null,bd=60;for(const h of helis){const d=Math.hypot(h.x-p.x,h.y-p.y,h.z-p.z);if(d<bd){bd=d;best=h}}if(best){p.heli=best;best.a=yaw;mt=null;p.m.visible=false;toast('HELICOPTER  Space up, Shift down, E exit')}}
function leaveHeli(){const h=p.heli,x=h.x-Math.sin(h.a)*26,z=h.z+Math.cos(h.a)*26;p.x=x;p.z=z;p.y=Math.max(h.y,gh(x,z,h.y));p.vx=p.vz=p.vy=0;p.gnd=0;p.heli=null;p.m.visible=true;h.v=0}
function heliStep(){const h=p.heli;if(eReq){eReq=0;leaveHeli();return false}const trn=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0),f=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0);let thr=f,st=trn;if(!f&&!trn&&mt){const dx=mt.x-h.x,dz=mt.z-h.z,d=Math.hypot(dx,dz);if(d>30){const da=((Math.atan2(dz,dx)-h.a+Math.PI*3)%(Math.PI*2))-Math.PI;st=Math.max(-1,Math.min(1,da*2));thr=Math.abs(da)<1.4?1:.2}else mt=null}else if(f||trn)mt=null;h.a+=st*.045;h.v=Math.max(-2,Math.min(6.5,(h.v+thr*.16)*.985));const up=K.Space||K.Enter,dn=K.ShiftLeft||K.ShiftRight;h.vy+=((up?4:dn?-3.5:-1.2)-h.vy)*.12;const nx=h.x+Math.cos(h.a)*h.v,nz=h.z+Math.sin(h.a)*h.v;if(!solid(nx,h.z,16,h.y))h.x=nx;else h.v*=.3;if(!solid(h.x,nz,16,h.y))h.z=nz;else h.v*=.3;const g0=Math.max(0,gh(h.x,h.z,h.y));h.y=Math.min(500,Math.max(g0,h.y+h.vy));const gr=h.y<=g0+.1;if(gr){h.vy=Math.max(0,h.vy);h.v*=.97}h.rot.rotation.y+=gr?.3:.9;p.x=h.x;p.z=h.z;p.y=h.y;p.vx=p.vz=p.vy=0;p.gnd=gr?1:0;p.sw=0;p.wr=0;p.moving=Math.abs(h.v)>.5||!gr;if(h.y<g0+35&&T%3===0){const w=isWater(h.x,h.z);burst(h.x+R(-18,18),g0+1,h.z+R(-18,18),2,w?0xdff6ff:0xcccccc,1.4);if(w&&T%6===0)ripple(h.x,h.z,6)}const fire=K.KeyF||fireId!==null;let ty=h.a;if(fire){const r=rayAt(aim.nx,aim.ny);ty=Math.atan2(r.z,r.x)}yaw+=(((ty-yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.16;cyaw+=(((h.a-cyaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.07;if(--p.cd<=0&&fire){p.cd=5;pFire(1.6)}p.hurt--;if(T-p.last>300&&p.hp<100)p.hp=Math.min(100,p.hp+.05);return true}
$('bB').addEventListener('pointerdown',e=>{eReq=1;e.preventDefault()});
function soldier(c1,c2,sc){const g=new THREE.Group(),lg=[];for(const z of[-1.8,1.8]){const pv=new THREE.Group();pv.position.set(0,7,z);pv.add(bx(3,7,3,LM(0x2b2f2b),0,-3.5,0));g.add(pv);lg.push(pv)}g.add(bx(4.4,8,8.4,LM(c1),0,11,0),bx(5,4.4,5,LM(0xf1c9a5),0,17,0),bx(5.8,2.8,5.8,LM(c2),0,19.4,0),bx(2,7,2,LM(c1),0,11,-5.2),bx(2,7,2,LM(c1),0,11,5.2));const rf=new THREE.Group();rf.position.set(3,12,3.6);rf.add(bx(13,2,2,LM(0x1c1c1c),5,0,0),bx(3,3,2,LM(0x1c1c1c),0,-1.5,0));g.add(rf);g.scale.setScalar(sc);g.userData={lg,rf};return g}
const jm=LM(0x35a8c0);
function jetMesh(){const g=new THREE.Group();for(const z of[-2.6,2.6]){const c=new THREE.Mesh(gc.jc||(gc.jc=new THREE.CylinderGeometry(1.8,1.8,10,8)),jm);c.position.set(-4.8,12,z);g.add(c)}return g}
function pkMesh(t){const g=new THREE.Group(),c=t==='jet'?0x35e0ff:0x44ff77;g.add(bx(9,13,6,BM(c),0,10,0));if(t==='jet'){const b=new THREE.Mesh(new THREE.CylinderGeometry(6,6,320,12,1,true),new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.3,side:THREE.DoubleSide,fog:false}));b.position.y=160;g.add(b)}return g}
let T=0,score=0,kills=0,combo=1,comboT=0,wave=0,toSpawn=0,waveWait=0,shake=0;
let en=[],pk=[],par=[],trc=[];
const p={x:G*3,y:0,z:G*3,vx:0,vy:0,vz:0,hp:100,hurt:0,last:0,cd:0,hasJet:false,fuel:0,gnd:1,wr:0,moving:0,sw:0,m:soldier(0x3b5a3b,0x2f5f3a,.8)};
const jp=jetMesh();jp.visible=false;p.m.add(jp);scene.add(p.m);
const A={x:0,y:0,z:0},cd=new THREE.Vector3(),mk=new THREE.Mesh(new THREE.TorusGeometry(9,1.2,6,20),BM(0x35e0ff));mk.rotation.x=Math.PI/2;mk.visible=false;scene.add(mk);
function mkPk(t,x,y,z){const m=pkMesh(t);m.position.set(x,y,z);scene.add(m);pk.push({t,x,y,z,m})}
function roofSpot(){let b,k=0;do{b=Pk(act)}while(k++<40&&Math.hypot(b.x-p.x,b.z-p.z)<300);return[b.x+b.w/2,b.top,b.z+b.d/2]}
function addJet(){const r=roofSpot();mkPk('jet',r[0],r[1],r[2])}
stream();mkHeli(p.x-40,0,p.z-40);for(let q=0;q<3;q++){const r=roofSpot();mkHeli(r[0],r[1],r[2])}mkBoat(1700,1250,3.14,null,1);mkBoat(1690,1330,3.14,null,2);mkBoat(1700,1170,3.14,null,0);mkPk('jet',p.x+90,0,p.z+10);addJet();addJet();
const pgeo=new THREE.SphereGeometry(1.5,5,4),pm={};
function burst(x,y,z,n,col,sp,up){for(let i=0;i<n&&par.length<200;i++){const m=new THREE.Mesh(pgeo,pm[col]||(pm[col]=BM(col))),a=R(0,6.28),v=R(.3,1)*sp;m.position.set(x,y,z);scene.add(m);par.push({m,vx:Math.cos(a)*v,vz:Math.sin(a)*v,vy:R(.5,2)*sp*.4*(up||1),l:R(18,40)})}}
function tracer(ax,ay,az,bx_,by,bz,k){const a=new THREE.Vector3(ax,ay,az),b=new THREE.Vector3(bx_,by,bz),m=new THREE.Mesh(gc.tr||(gc.tr=new THREE.BoxGeometry(.6,.6,1)),k?BM(0xff5544):BM(0xfff3a0));m.scale.z=a.distanceTo(b);m.position.copy(a).add(b).multiplyScalar(.5);m.lookAt(b);scene.add(m);trc.push({m,l:4})}
function hurt(n){p.hp-=n;p.hurt=18;p.last=T;shake=Math.min(10,shake+n*.5)}
function nextWave(){wave++;toSpawn=4+wave*3;toast('WAVE '+wave)}
function spawnE(){const w=wave>=2&&Math.random()<.4?(Math.random()<.5?1:2):0;for(let k=0;k<30;k++){const a=R(0,6.28),r=R(320,700),x=cl(p.x+Math.cos(a)*r),z=cl(p.z+Math.sin(a)*r);if(w?!isWater(x,z):(solid(x,z,8,0)||isWater(x,z)))continue;const hv=!w&&Math.random()<Math.min(.35,.05+wave*.04),e={x,z,a:0,hv,w,hp:w===2?170:hv?220:60,sp:w===2?1.7:w===1?.8:hv?.9:1.3,rng:w===2?230:hv?200:150,str:Math.random()<.5?1:-1,cd:R(40,100),ph:Math.random()*100|0,dead:0,sc:w===2?1.2:hv?1.15:.8,gy:w===1?-6:w===2?-1.5:0,y0:w===1?-6:w===2?1:0,pts:w===2?400:w===1?150:hv?300:100};if(w===2){const W=hull(1,0x6b2d2d),s=soldier(0x2d3a4a,0x8b1a1a,.9);s.position.set(-4,2.5,0);W.add(s);W.userData=s.userData;e.m=W}else e.m=w===1?soldier(0x3a5f6b,0x8b1a1a,.8):hv?soldier(0x4a4a52,0x8b1a1a,1.15):soldier(0x6b5a45,0x8b1a1a,.8);e.m.position.set(x,e.gy,z);scene.add(e.m);en.push(e);toSpawn--;return}}
function eFire(e){const sc=e.sc,ox=e.x,oy=e.y0+12*sc,oz=e.z;let dx=p.x-ox,dy=p.y+10-oy,dz=p.z-oz;const d=Math.hypot(dx,dy,dz);dx/=d;dy/=d;dz/=d;if(castB(ox,oy,oz,dx,dy,dz)<d-6)return false;const hit=Math.random()<Math.max(.1,.55-d/650)*(p.moving?.7:1),ex=p.x,ey=p.y+10,ez=p.z;if(hit){tracer(ox,oy,oz,ex,ey,ez,1);hurt(e.w===2?10:e.hv?12:7)}else tracer(ox,oy,oz,ex+R(-28,28),ey+R(-16,16),ez+R(-28,28),1);return true}
function eUpdate(e){if(e.dead){e.dead++;e.m.rotation.z=Math.min(1.5,e.dead*.12);e.m.position.y=e.gy+(e.w===2?-e.dead*.08:Math.min(3,e.dead*.3));return}const dx=p.x-e.x,dz=p.z-e.z,d=Math.hypot(dx,dz)||1;e.a=Math.atan2(dz,dx);const ok=(x,z)=>e.w?isWater(x,z):(!solid(x,z,6,0)&&!isWater(x,z));let mx,mz;if(d>e.rng){mx=dx/d;mz=dz/d}else if(d<(e.w===2?120:80)){mx=-dx/d;mz=-dz/d}else{mx=-dz/d*e.str;mz=dx/d*e.str}if(T%100===e.ph)e.str*=-1;const nx=e.x+mx*e.sp,nz=e.z+mz*e.sp;if(ok(nx,e.z))e.x=nx;if(ok(e.x,nz))e.z=nz;if(e.w===2&&T%5===0)ripple(e.x-Math.cos(e.a)*18,e.z-Math.sin(e.a)*18,4);if(e.w===1&&T%14===e.ph%14)ripple(e.x,e.z,2.5);if(--e.cd<=0&&d<380)e.cd=eFire(e)?(e.w===2?45:e.hv?55:R(70,120)):20}
function hitE(e,dmg,hd){e.hp-=dmg;burst(e.x,e.y0+(e.hv?14:11),e.z,4,e.w?0xdff6ff:0xb0152b,2.5);if(e.hp>0)return;e.dead=1;burst(e.x,e.y0+10,e.z,12,e.w?0xdff6ff:0xb0152b,3);if(e.w)ripple(e.x,e.z,6);combo=comboT>0?Math.min(5,combo+1):1;comboT=240;kills++;const pts=e.pts*combo+(hd?50:0);score+=pts;toast((hd?'HEADSHOT  ':e.w===2?'GUNBOAT SUNK  ':'')+'+'+pts+(combo>1?'  x'+combo:''));if(!e.w&&Math.random()<.25)mkPk('hp',e.x,0,e.z)}
function pFire(mult){mult=mult||1;const rr=rayAt(aim.nx,aim.ny),oc=cam.position;A.x=oc.x;A.y=oc.y;A.z=oc.z;cd.copy(rr);let t=castB(A.x,A.y,A.z,cd.x,cd.y,cd.z),tg=null,hd=false;for(const e of en){if(e.dead)continue;const sc=e.sc,th=raySph(A.x,A.y,A.z,cd.x,cd.y,cd.z,e.x,e.y0+17*sc,e.z,5.8*sc),tb=raySph(A.x,A.y,A.z,cd.x,cd.y,cd.z,e.x,e.y0+9*sc,e.z,8.8*sc),tt=Math.min(th,tb);if(tt<t){t=tt;tg=e;hd=th<tb}}const cy=Math.cos(yaw),sy=Math.sin(yaw),mx=p.x+cy*10-sy*5.5,mz=p.z+sy*10+cy*5.5,my=p.y+12.5;const hx=A.x+cd.x*t,hy=A.y+cd.y*t,hz=A.z+cd.z*t;tracer(mx,my,mz,hx,hy,hz,0);burst(hx,hy,hz,3,0xffd166,2);shake=Math.min(10,shake+.8);if(hy<1.5&&!tg&&isWater(hx,hz)){burst(hx,0,hz,7,0xdff6ff,1.6,3);ripple(hx,hz,2)}if(tg)hitE(tg,(hd?100:34)*mult,hd)}
function pUpdate(){if(eReq&&!p.boat&&!p.heli){eReq=0;enterBoat();if(!p.boat)enterHeli()}if(p.heli&&heliStep())return;if(p.boat&&boatStep())return;const trn=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0),fire=K.KeyF||rm||fireId!==null;if(trn){yaw+=trn*.045;mt=null}const f=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0);let ix=0,iz=0,ty=null;if(f){mt=null;ix=Math.cos(yaw)*f;iz=Math.sin(yaw)*f}else if(mt){const dx=mt.x-p.x,dz=mt.z-p.z,d=Math.hypot(dx,dz);if(d>10){ix=dx/d;iz=dz/d;ty=Math.atan2(dz,dx)}else mt=null}const m=Math.hypot(ix,iz);if(fire){const r=rayAt(aim.nx,aim.ny);ty=Math.atan2(r.z,r.x)}if(ty!==null)yaw+=(((ty-yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.16;cyaw+=(((yaw-cyaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.07;const cy=Math.cos(yaw),sy=Math.sin(yaw);const sp=((K.ShiftLeft||K.ShiftRight||mt)?3.6:2.4)*(p.sw&&p.gnd?.55:1),gr=p.gnd?.28:.1;p.vx+=(ix*sp-p.vx)*gr;p.vz+=(iz*sp-p.vz)*gr;p.moving=m>0;let wall=null;const nx=p.x+p.vx,bx1=solid(nx,p.z,6,p.y);if(!bx1)p.x=nx;else{p.vx=0;wall=bx1}const nz=p.z+p.vz,bz1=solid(p.x,nz,6,p.y);if(!bz1)p.z=nz;else{p.vz=0;wall=wall||bz1}p.x=cl(p.x);p.z=cl(p.z);const jt=K.Space||K.Enter,jet=p.hasJet&&p.fuel>0&&jt;if(wall&&m>0){p.vy=0;p.y+=2.3;if(!p.wr)toast('WALL RUN');p.wr=1;burst(p.x,p.y,p.z,1,0xcccccc,.6)}else{p.wr=0;if(jet){p.vy=Math.min(5,p.vy+.55);p.fuel-=.18;burst(p.x-cy*6,p.y+6,p.z-sy*6,2,0xff9a1f,.9,-1.6)}else if(jt&&p.gnd&&!p.sw)p.vy=5.4;p.vy-=.26}p.y=Math.min(700,p.y+p.vy);const was=p.sw,g=gh(p.x,p.z,p.y);p.sw=g<0?1:0;if(p.y<=g){p.y=g;if(p.vy<0)p.vy=0;p.gnd=1}else p.gnd=0;if(p.sw&&!was){burst(p.x,-1,p.z,14,0xdff6ff,2.2,3);ripple(p.x,p.z,4)}if(p.sw&&p.gnd&&p.moving){if(T%5===0)burst(p.x,-1.5,p.z,2,0xbfe6ff,.9);if(T%10===0)ripple(p.x,p.z,3)}if(p.gnd&&p.hasJet)p.fuel=Math.min(100,p.fuel+.35);if(--p.cd<=0&&fire){p.cd=7;pFire()}if(T-p.last>300&&p.hp<100)p.hp=Math.min(100,p.hp+.05);p.hurt--;for(let i=pk.length-1;i>=0;i--){const o=pk[i];if(Math.hypot(p.x-o.x,p.y-o.y,p.z-o.z)<22){if(o.t==='jet'){p.hasJet=true;p.fuel=100;jp.visible=true;toast('JETPACK  hold Space to fly');addJet()}else{p.hp=Math.min(100,p.hp+30);toast('+30 health')}scene.remove(o.m);pk.splice(i,1)}}}
function tick(){T++;if(started&&!over){pUpdate();stream();en.forEach(eUpdate);let alive=0;for(const e of en)if(!e.dead)alive++;if(toSpawn>0&&alive<10&&T%45===0)spawnE();if(toSpawn===0&&alive===0&&!waveWait){waveWait=120;score+=wave*250;toast('WAVE CLEARED +'+wave*250)}if(waveWait&&--waveWait===0)nextWave();if(comboT>0&&--comboT===0)combo=1;if(p.hp<=0){over=true;best=Math.max(best,score);document.exitPointerLock&&document.exitPointerLock();$('fin').innerHTML='Score <b>'+score+'</b><br>Kills <b>'+kills+'</b> &nbsp; Wave <b>'+wave+'</b> &nbsp; Best <b>'+best+'</b>';$('over').style.display='flex'}}en=en.filter(e=>{let k=e.dead<160;if(k&&!e.dead&&Math.hypot(e.x-p.x,e.z-p.z)>1300){k=false;toSpawn++}if(!k)scene.remove(e.m);return k});par=par.filter(q=>{const m=q.m;m.position.x+=q.vx;m.position.z+=q.vz;m.position.y=Math.max(.5,m.position.y+q.vy);q.vy-=.12;q.vx*=.96;q.vz*=.96;m.scale.setScalar(Math.min(1,--q.l/15)+.01);if(q.l<=0)scene.remove(m);return q.l>0});trc=trc.filter(t=>{if(--t.l<=0)scene.remove(t.m);return t.l>0});rp=rp.filter(r=>{r.l--;r.m.scale.setScalar(r.m.scale.x+.45);r.m.material.opacity=Math.max(0,r.l/50*.5);if(r.l<=0){scene.remove(r.m);r.m.material.dispose()}return r.l>0});for(let i=pk.length-1;i>=0;i--){const o=pk[i];if(Math.hypot(o.x-p.x,o.z-p.z)>1500){scene.remove(o.m);pk.splice(i,1);if(o.t==='jet')addJet()}}for(let i=helis.length-1;i>=0;i--){const h=helis[i];if(h!==p.heli&&Math.hypot(h.x-p.x,h.z-p.z)>2600){scene.remove(h.m);helis.splice(i,1);const r=roofSpot();mkHeli(r[0],r[1],r[2])}}for(const o of pk){o.m.rotation.y+=.04;o.m.position.y=o.y+Math.sin(T*.08)*1.5}shake*=.85}
function reset(){mt=null;p.boat=null;p.heli=null;p.m.visible=true;en.forEach(e=>scene.remove(e.m));en=[];Object.assign(p,{x:G*3,y:0,z:G*3,vx:0,vy:0,vz:0,hp:100,hasJet:false,fuel:0,cd:0});jp.visible=false;score=kills=wave=0;combo=1;comboT=0;toSpawn=0;waveWait=0;over=false;$('over').style.display='none';nextWave();lock()}
const mg=$('mini').getContext('2d');
function mini(){const s=150,sc=.12;mg.setTransform(1,0,0,1,0,0);mg.fillStyle='#1b1e27';mg.fillRect(0,0,s,s);mg.translate(s/2,s/2);mg.rotate(-Math.PI/2-cyaw);mg.scale(sc,sc);mg.translate(-p.x,-p.z);for(const c of cells.values()){mg.fillStyle=c.water?'#1a4f7a':c.park?'#2f6a3d':'#2a2e3b';mg.fillRect(c.i*G,c.j*G,G,G)}for(const b of act){mg.fillStyle='#4d5368';mg.fillRect(b.x,b.z,b.w,b.d)}for(const b of boats){mg.fillStyle='#ffffff';mg.fillRect(b.x-14,b.z-14,28,28)}for(const h of helis){mg.fillStyle='#ffc83d';mg.fillRect(h.x-18,h.z-18,36,36)}for(const o of pk){mg.fillStyle=o.t==='jet'?'#35e0ff':'#44ff77';mg.beginPath();mg.arc(o.x,o.z,26,0,7);mg.fill()}for(const e of en)if(!e.dead){mg.fillStyle='#ff4d4d';mg.beginPath();mg.arc(e.x,e.z,e.sc>1?34:24,0,7);mg.fill()}mg.fillStyle='#fff';mg.save();mg.translate(p.x,p.z);mg.rotate(yaw);mg.beginPath();mg.moveTo(46,0);mg.lineTo(-28,-28);mg.lineTo(-28,28);mg.fill();mg.restore()}
function render(){p.m.position.set(p.x,p.y,p.z);p.m.rotation.y=-yaw;p.m.userData.rf.rotation.z=aim.ny*.5;const sw=(p.moving&&(p.gnd||p.wr))?Math.sin(T*.35)*.7:0,pl=p.m.userData.lg;pl[0].rotation.z=sw;pl[1].rotation.z=-sw;p.m.rotation.z=over?1.5:0;for(const e of en){e.m.position.x=e.x;e.m.position.z=e.z;e.m.rotation.y=-e.a;if(!e.dead){if(e.w===2)e.m.position.y=e.gy+Math.sin(T*.05+e.ph)*.6;const w=Math.sin(T*.3+e.ph)*.6,l=e.m.userData.lg;l[0].rotation.z=e.w===2?0:w;l[1].rotation.z=e.w===2?0:-w}}const cy=Math.cos(cyaw),sy=Math.sin(cyaw),cp=Math.cos(pitch),sp=Math.sin(pitch);cd.set(cp*cy,sp,cp*sy);A.x=p.x-sy*9;A.y=p.y+17;A.z=p.z+cy*9;const bt=castB(A.x,A.y,A.z,-cd.x,-cd.y,-cd.z),dist=Math.min(46,Math.max(8,bt-4)),rj=()=>(Math.random()-.5)*shake;cam.position.set(A.x-cd.x*dist+rj(),Math.max(2,A.y-cd.y*dist+4)+rj(),A.z-cd.z*dist+rj());cam.lookAt(A.x+cd.x*80,A.y+cd.y*80+2,A.z+cd.z*80);cam.fov+=((p.wr||(p.hasJet&&!p.gnd)?74:65)-cam.fov)*.08;cam.updateProjectionMatrix();if(mt){mk.visible=true;mk.position.set(mt.x,Math.max(1,gh(mt.x,mt.z,mt.y)+1),mt.z);mk.scale.setScalar(1+Math.sin(T*.2)*.15)}else mk.visible=false;wp.position.set(Math.round(p.x/200)*200,-2,Math.round(p.z/200)*200);wtex.offset.x=T*.0006;wtex.offset.y=T*.0004;for(const b of boats){b.m.position.set(b.x,-1.5+Math.sin(T*.05+b.x)*.6,b.z);b.m.rotation.y=-b.a}for(const h of helis){h.m.position.set(h.x,h.y,h.z);h.m.rotation.y=-h.a;if(h!==p.heli)h.rot.rotation.y+=.04}ren.render(scene,cam);if(!started)return;$('score').textContent=score.toLocaleString();$('combo').textContent=combo>1?'Combo x'+combo:'';$('wave').innerHTML='Wave '+wave+'<br>Kills '+kills;$('hp').style.width=Math.max(0,p.hp)+'%';$('fb').style.display=p.hasJet?'block':'none';$('fu').style.width=p.fuel+'%';$('hurt').style.opacity=Math.max(0,p.hurt/18)+(p.hp<30?.25:0);mini()}
let last=performance.now(),acc=0;
(function loop(t){acc+=Math.min(100,t-last);last=t;while(acc>=16.667){tick();acc-=16.667}render();requestAnimationFrame(loop)})(last);
</script></body></html>`;

// ── Types ────────────────────────────────────────────────────────────────────
type PlayerEntry = {
  userId: string;
  username: string;
  score: number;
  kills: number;
  wave: number;
};

// ── Main screen ──────────────────────────────────────────────────────────────
export default function SoShootScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { roomId } = useLocalSearchParams<{ roomId?: string }>();

  const webViewRef = useRef<WebView>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const finalScoreRef = useRef<{ score: number; kills: number; wave: number } | null>(null);

  const [players, setPlayers] = useState<Record<string, PlayerEntry>>({});
  const [playerCount, setPlayerCount] = useState(0);
  const [scorePanelVisible, setScorePanelVisible] = useState(false);
  const panelAnim = useRef(new Animated.Value(0)).current;

  const username = profile?.username ?? profile?.full_name ?? user?.email?.split('@')[0] ?? 'Player';
  const isMultiplayer = !!roomId;

  // ── Realtime channel ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!isMultiplayer || !user) return;

    const channel = supabase.channel(`soshoot:${roomId}`, {
      config: { presence: { key: user.id }, broadcast: { self: false } },
    });

    // Track live player presence (online/offline)
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      setPlayerCount(Object.keys(state).length);
    });

    // Receive score broadcasts from other players
    channel.on('broadcast', { event: 'score_tick' }, ({ payload }: { payload: PlayerEntry }) => {
      setPlayers((prev) => ({ ...prev, [payload.userId]: payload }));
    });

    channel
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ userId: user.id, username });
          // Seed ourselves into the board immediately
          setPlayers((prev) => ({
            ...prev,
            [user.id]: { userId: user.id, username, score: 0, kills: 0, wave: 0 },
          }));
        }
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomId, user?.id, isMultiplayer, username]);

  // Push our score to the channel every time we get a tick from the WebView
  const broadcastTick = useCallback(
    (score: number, kills: number, wave: number) => {
      if (!channelRef.current || !user) return;
      const entry: PlayerEntry = { userId: user.id, username, score, kills, wave };
      setPlayers((prev) => ({ ...prev, [user.id]: entry }));
      channelRef.current.send({
        type: 'broadcast',
        event: 'score_tick',
        payload: entry,
      });
    },
    [user?.id, username]
  );

  // Push updated board back into the WebView
  const pushScoreboard = useCallback(
    (updated: Record<string, PlayerEntry>) => {
      if (!webViewRef.current) return;
      const js = `
        if (typeof window._receiveScoreboard === 'function') {
          window._receiveScoreboard(${JSON.stringify(updated)});
        }
        true;
      `;
      webViewRef.current.injectJavaScript(js);
    },
    []
  );

  // Keep WebView scoreboard in sync whenever players state changes
  useEffect(() => {
    if (isMultiplayer) pushScoreboard(players);
  }, [players, isMultiplayer, pushScoreboard]);

  // ── Handle messages from the game ─────────────────────────────────────────
  const handleMessage = useCallback(
    async (event: any) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data);

        if (msg.type === 'tick') {
          if (isMultiplayer) broadcastTick(msg.score, msg.kills, msg.wave);
        } else if (msg.type === 'gameover') {
          finalScoreRef.current = { score: msg.score, kills: msg.kills, wave: msg.wave };
          if (user && msg.score > 0) {
            if (isMultiplayer && roomId) {
              await updatePlayerStats(roomId, user.id, msg.score, msg.kills, 'dead');
              await saveSoShootScore(user.id, roomId, msg.score, msg.kills, msg.wave);
            }
            // Update multiplayer board one final time
            if (isMultiplayer) {
              broadcastTick(msg.score, msg.kills, msg.wave);
            }
          }
        }
      } catch (_) {}
    },
    [user?.id, roomId, isMultiplayer, broadcastTick]
  );

  // ── Handle back / leave ────────────────────────────────────────────────────
  const handleBack = useCallback(async () => {
    if (isMultiplayer && user && roomId) {
      await leaveRoom(roomId, user.id).catch(() => {});
    }
    router.back();
  }, [isMultiplayer, user?.id, roomId]);

  // ── Score panel toggle ─────────────────────────────────────────────────────
  const toggleScorePanel = useCallback(() => {
    const toValue = scorePanelVisible ? 0 : 1;
    setScorePanelVisible(!scorePanelVisible);
    Animated.spring(panelAnim, { toValue, useNativeDriver: true, tension: 70, friction: 10 }).start();
  }, [scorePanelVisible, panelAnim]);

  // ── Build HTML ─────────────────────────────────────────────────────────────
  const gameHTML = buildGameHTML(username, roomId ?? null);

  const sortedPlayers = Object.values(players).sort((a, b) => b.score - a.score);

  return (
    <View style={[styles.root, { backgroundColor: '#14161d' }]}>
      {/* Close button */}
      <View style={[styles.closeBtn, { top: insets.top + 8 }]}>
        <Pressable onPress={handleBack} hitSlop={12} style={styles.closeInner}>
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </View>

      {/* Multiplayer badge + scoreboard toggle */}
      {isMultiplayer && (
        <View style={[styles.mpBadge, { top: insets.top + 8 }]}>
          <Pressable onPress={toggleScorePanel} style={styles.mpBadgeInner}>
            <View style={styles.liveDot} />
            <Text style={styles.mpText}>
              {playerCount} online
            </Text>
            <Ionicons name="trophy-outline" size={14} color="#ffc83d" style={{ marginLeft: 4 }} />
          </Pressable>
        </View>
      )}

      {/* Game WebView */}
      {Platform.OS === 'web' ? (
        <iframe
          srcDoc={gameHTML}
          style={{ flex: 1, border: 'none', width: '100%', height: '100%' } as any}
          title="SoShoot"
        />
      ) : (
        <WebView
          ref={webViewRef}
          source={{ html: gameHTML }}
          style={styles.webview}
          javaScriptEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          originWhitelist={['*']}
          onMessage={handleMessage}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
        />
      )}

      {/* Slide-in scoreboard panel */}
      {isMultiplayer && (
        <Animated.View
          style={[
            styles.scorePanel,
            { bottom: insets.bottom + 20 },
            {
              transform: [
                {
                  translateY: panelAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [340, 0],
                  }),
                },
              ],
              opacity: panelAnim,
            },
          ]}
          pointerEvents={scorePanelVisible ? 'auto' : 'none'}
        >
          <View style={styles.scorePanelHeader}>
            <Text style={styles.scorePanelTitle}>🏆 Leaderboard</Text>
            <Pressable onPress={toggleScorePanel} hitSlop={10}>
              <Ionicons name="chevron-down" size={20} color="#9ca3af" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
            {sortedPlayers.length === 0 ? (
              <Text style={styles.noPlayers}>Waiting for players…</Text>
            ) : (
              sortedPlayers.map((pl, i) => (
                <View key={pl.userId} style={styles.scoreRow}>
                  <Text style={[styles.scoreRank, i === 0 && styles.scoreRankFirst]}>
                    {i === 0 ? '👑' : `#${i + 1}`}
                  </Text>
                  <Text style={styles.scoreName} numberOfLines={1}>
                    {pl.username}
                    {pl.userId === user?.id ? ' (you)' : ''}
                  </Text>
                  <View style={styles.scoreRight}>
                    <Text style={styles.scoreNum}>{pl.score.toLocaleString()}</Text>
                    <Text style={styles.scoreSub}>{pl.kills}K W{pl.wave}</Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  webview: { flex: 1 },
  closeBtn: { position: 'absolute', left: 12, zIndex: 100 },
  closeInner: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, padding: 8 },
  mpBadge: { position: 'absolute', right: 12, zIndex: 100 },
  mpBadgeInner: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 7,
    borderWidth: 1, borderColor: 'rgba(255,200,61,0.4)',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22c55e' },
  mpText: { color: '#ffc83d', fontSize: 12, fontWeight: '700' },
  scorePanel: {
    position: 'absolute', left: 12, right: 12,
    backgroundColor: 'rgba(14,15,22,0.96)',
    borderRadius: 18, borderWidth: 1, borderColor: '#2a2a3a',
    padding: 14, zIndex: 200,
  },
  scorePanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  scorePanelTitle: { color: '#ffc83d', fontSize: 15, fontWeight: '900' },
  scoreRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#1f2030', gap: 8 },
  scoreRank: { width: 30, color: '#6b7280', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  scoreRankFirst: { color: '#ffc83d' },
  scoreName: { flex: 1, color: '#f4f1ea', fontSize: 14 },
  scoreRight: { alignItems: 'flex-end' },
  scoreNum: { color: '#ffc83d', fontSize: 14, fontWeight: '900' },
  scoreSub: { color: '#6b7280', fontSize: 11 },
  noPlayers: { color: '#4b5563', fontSize: 13, textAlign: 'center', paddingVertical: 20 },
});
