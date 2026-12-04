/**
 * SoShoot — Realtime PvP multiplayer shooter.
 *
 * Changes from v1:
 *  - NPCs removed entirely; game is PvP only
 *  - Each player's real world position is broadcast every ~100ms via
 *    Supabase Realtime broadcast (event: 'player_state')
 *  - Opponents appear as RED dots on the minimap + red 3-D soldier
 *    models rendered in the Three.js scene
 *  - Mobile: virtual left joystick (move) + right joystick (aim/fire)
 *  - Landscape orientation enforced (CSS + Screen Orientation API)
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
} from '@/services/soshoot';

// ─────────────────────────────────────────────────────────────────────────────
// The entire game runs inside this HTML string.
// Realtime wiring lives in React Native (below); the HTML game communicates
// via postMessage / injectJavaScript.
// ─────────────────────────────────────────────────────────────────────────────
const GAME_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Strike Force</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{--gold:#ffc83d;--red:#ff4d4d;--cy:#35e0ff;--bg:#14161d}
html,body{width:100%;height:100%;background:var(--bg);overflow:hidden;
  font-family:Bungee,Impact,sans-serif;color:#f4f1ea;touch-action:none}
canvas#c{display:block;position:fixed;inset:0;width:100%;height:100%}
/* ── HUD ── */
#ui{position:fixed;inset:0;pointer-events:none;z-index:10}
#score{position:absolute;left:16px;top:calc(10px + env(safe-area-inset-top,0px));
  font-size:30px;color:var(--gold);text-shadow:0 2px 8px #000a}
#kills{position:absolute;left:16px;top:calc(50px + env(safe-area-inset-top,0px));
  font-size:16px;color:var(--red)}
#hp-bar{position:absolute;left:16px;bottom:calc(14px + env(safe-area-inset-bottom,0px));
  width:160px}
#hp-bar i{display:block;height:8px;background:rgba(0,0,0,.5);border-radius:4px}
#hp-bar b{display:block;height:100%;background:#ff4d6d;border-radius:4px;transition:width .15s}
#cross{position:absolute;left:50%;top:50%;width:22px;height:22px;
  margin:-11px 0 0 -11px;border:2px solid rgba(255,255,255,.8);
  border-radius:50%;box-shadow:0 0 5px #000}
#cross::after{content:"";position:absolute;left:8px;top:8px;
  width:4px;height:4px;background:var(--red);border-radius:50%}
#toast{position:absolute;left:0;right:0;top:22%;text-align:center;
  font-size:26px;color:var(--gold);opacity:0;pointer-events:none}
@keyframes pop{0%{opacity:1;transform:translateY(0)}70%{opacity:1}100%{opacity:0;transform:translateY(-28px)}}
#hurt{position:fixed;inset:0;pointer-events:none;opacity:0;
  background:radial-gradient(circle,transparent 40%,rgba(220,20,20,.8))}
#mini{position:absolute;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));
  width:130px;height:130px;border-radius:10px;border:2px solid rgba(255,255,255,.4)}
/* ── Scoreboard panel ── */
#board{position:absolute;right:16px;top:calc(10px + env(safe-area-inset-top,0px));
  background:rgba(10,11,16,.82);border:1px solid rgba(255,200,61,.3);
  border-radius:10px;padding:8px 10px;min-width:150px;max-width:200px}
#board h4{margin:0 0 5px;font-size:11px;color:var(--gold);letter-spacing:.5px}
.br{display:flex;align-items:center;gap:5px;margin-bottom:2px;font-size:12px}
.br-rank{color:#9ca3af;width:16px;flex-shrink:0}
.br-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f4f1ea}
.br-score{color:var(--gold);font-size:11px}
.br-you{color:#35e0ff}
/* ── Virtual sticks — touch only ── */
#sticks{position:fixed;inset:0;pointer-events:none;z-index:20;display:none}
@media(hover:none){#sticks{display:block}}
.stick-zone{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom,0px));
  width:160px;height:160px;pointer-events:all}
#lzone{left:14px}
#rzone{right:14px}
.stick-bg{position:absolute;inset:0;border-radius:50%;
  background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.18)}
.stick-nub{position:absolute;width:52px;height:52px;border-radius:50%;
  background:rgba(255,255,255,.28);border:2px solid rgba(255,255,255,.5);
  transform:translate(-50%,-50%);transition:none}
/* ── Overlays ── */
.ov{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;
  background:rgba(10,11,16,.88);text-align:center;padding:24px;z-index:30;overflow:auto}
#intro h1,#over h1{font-size:clamp(32px,7vw,70px);color:var(--gold);
  text-shadow:3px 3px 0 #8b1a1a;margin-bottom:8px}
.ov p{font-family:system-ui,sans-serif;line-height:1.75;max-width:520px;
  margin:12px auto 20px;font-size:15px;color:#c9c3b8}
.ov b{color:var(--gold)}
.ov-btn{font-family:inherit;font-size:20px;padding:12px 32px;
  background:var(--gold);color:#14161d;border:0;cursor:pointer;border-radius:6px;margin-top:8px}
#over{display:none}
/* ── Mobile portrait: rotate prompt ── */
#rotate-hint{display:none}
@media(hover:none) and (orientation:portrait){
  #rotate-hint{
    display:flex;position:fixed;inset:0;flex-direction:column;
    align-items:center;justify-content:center;gap:14px;
    background:#000;color:#fff;font-size:24px;z-index:999;pointer-events:none}
  canvas,#ui,#sticks,.ov{visibility:hidden}
}
</style>
</head>
<body>

<!-- Mobile portrait prompt — hidden on PC and landscape mobile -->
<div id="rotate-hint">
  <span style="font-size:52px">&#8635;</span>
  <span>Rotate to landscape</span>
</div>

<canvas id="c"></canvas>

<div id="ui">
  <div id="score">0</div>
  <div id="kills">Kills: 0</div>
  <div id="hp-bar"><i><b id="hpb" style="width:100%"></b></i></div>
  <div id="cross"></div>
  <div id="toast"></div>
  <div id="hurt"></div>
  <canvas id="mini" width="130" height="130"></canvas>
  <div id="board"><h4>&#127942; PLAYERS</h4><div id="bd"></div></div>
</div>

<!-- Virtual joysticks (touch devices only) -->
<div id="sticks">
  <div class="stick-zone" id="lzone">
    <div class="stick-bg"></div>
    <div class="stick-nub" id="lnub" style="left:50%;top:50%"></div>
  </div>
  <div class="stick-zone" id="rzone">
    <div class="stick-bg"></div>
    <div class="stick-nub" id="rnub" style="left:50%;top:50%"></div>
  </div>
</div>

<div class="ov" id="intro">
  <div>
    <h1>Strike Force</h1>
    <p>PvP only — no bots.<br><br>
    <b>PC:</b> WASD move &middot; left-click aim &amp; fire &middot; right-click run to point<br>
    <b>Mobile:</b> left stick = move &middot; right stick = aim &amp; fire<br><br>
    Opponents appear as <b style="color:#ff4d4d">red</b> on the minimap &amp; in-world.<br>
    Shoot them before they shoot you!</p>
    <button class="ov-btn" id="go">Deploy</button>
  </div>
</div>

<div class="ov" id="over">
  <div>
    <h1>Down!</h1>
    <p id="fin"></p>
    <button class="ov-btn" id="again">Redeploy</button>
  </div>
</div>

<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
// ═══════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════
const $=id=>document.getElementById(id);
const R=(a,b)=>a+Math.random()*(b-a);
const Pk=a=>a[Math.random()*a.length|0];

// ═══════════════════════════════════════════════════════════════
// THREE.JS SETUP
// ═══════════════════════════════════════════════════════════════
const cv=$('c');
const ren=new THREE.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
ren.setPixelRatio(Math.min(devicePixelRatio,2));
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x4a2c5e);
scene.fog=new THREE.Fog(0x7a4570,180,1200);
const cam=new THREE.PerspectiveCamera(65,1,1,3000);
function rs(){ren.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',rs);rs();

scene.add(new THREE.HemisphereLight(0xffb6a0,0x2a2438,.9));
const sun=new THREE.DirectionalLight(0xffa860,.8);sun.position.set(-300,200,-200);scene.add(sun);

// ═══════════════════════════════════════════════════════════════
// WORLD / CITY
// ═══════════════════════════════════════════════════════════════
const LM=(c,o)=>new THREE.MeshLambertMaterial(Object.assign({color:c},o||{}));
const BM=c=>new THREE.MeshBasicMaterial({color:c});
const gc={};
function bx(w,h,d,m,x,y,z){
  const k=w+','+h+','+d;
  const o=new THREE.Mesh(gc[k]||(gc[k]=new THREE.BoxGeometry(w,h,d)),m);
  o.position.set(x,y,z);return o;
}
const G=400,RW=60,WL=-6;
const hs=(a,b)=>{let h=Math.imul(a|0,374761393)+Math.imul(b|0,668265263);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296};
const waterCell=(i,j)=>{const a=Math.floor(i/4),b=Math.floor(j/4);return(a===1&&b===0)||(!(a===0&&b===0)&&hs(a,b*7+3)<.3)};
const isWater=(x,z)=>waterCell(Math.floor(x/G),Math.floor(z/G));

const bcol=[0xe4572e,0xf3a712,0x5a6fc0,0xa86fa8,0x669bbc,0xc9a66b,0xd65a7e,0x4f9d8a];
const rmat=LM(0x555a6b),woodM=LM(0x8a5a2b);
function bmat(ci,fl){
  const k=ci+'_'+fl;
  if(!bmat._m)bmat._m={};
  if(!bmat._m[k])bmat._m[k]=LM(bcol[ci]);
  return bmat._m[k];
}
function tileTex(park){
  const c=document.createElement('canvas');c.width=c.height=256;
  const x=c.getContext('2d');x.scale(.64,.64);
  x.fillStyle='#2a2e3b';x.fillRect(0,0,G,G);
  if(park){x.fillStyle='#3f7d4c';x.fillRect(RW,RW,G-2*RW,G-2*RW)}
  else{x.fillStyle='#6a6f80';x.fillRect(RW-12,RW-12,G-2*RW+24,G-2*RW+24)}
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;
}
const tileM=[new THREE.MeshLambertMaterial({map:tileTex(0)}),new THREE.MeshLambertMaterial({map:tileTex(1)})];

const wtex=(()=>{
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d');x.fillStyle='#2b86b5';x.fillRect(0,0,128,128);
  for(let i=0;i<60;i++){x.strokeStyle='rgba(255,255,255,'+R(.05,.15)+')';x.lineWidth=R(1,2.4);
    const a=R(0,128),b=R(0,128);x.beginPath();x.moveTo(a,b);x.lineTo(a+R(8,22),b+R(-3,3));x.stroke()}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(28,28);return t;
})();
const wp=new THREE.Mesh(
  new THREE.PlaneGeometry(5000,5000),
  new THREE.MeshPhongMaterial({map:wtex,shininess:80,specular:0xffb080})
);wp.rotation.x=-Math.PI/2;wp.position.y=-2;scene.add(wp);

const cells=new Map();let act=[],cci=1e9,ccj=1e9;
function mkCell(i,j){
  const c={i,j,k:i+','+j,water:waterCell(i,j),lots:[],park:false};
  const g=new THREE.Group();g.position.set(i*G,0,j*G);c.g=g;
  if(c.water)return c;
  c.park=hs(i+99,j-7)<.1;
  const t=new THREE.Mesh(gc.tile||(gc.tile=new THREE.PlaneGeometry(G,G)),tileM[c.park?1:0]);
  t.rotation.x=-Math.PI/2;t.position.set(G/2,0,G/2);g.add(t);
  if(c.park){
    for(let k=0;k<6;k++){
      const tr=new THREE.Group();
      tr.add(bx(5,16,5,LM(0x5a3b24),0,8,0));
      const l=new THREE.Mesh(gc.cone||(gc.cone=new THREE.ConeGeometry(14,36,7)),LM(0x2f7d46));
      l.position.y=30;tr.add(l);tr.scale.setScalar(R(.8,1.3));
      tr.position.set(RW+R(25,220),0,RW+R(25,220));g.add(tr);
    }
  } else {
    for(let a=0;a<2;a++)for(let b=0;b<2;b++){
      const r=hs(i*2+a,j*2+b+500),fl=r>.9?Math.round(20+(r-.9)*140):3+Math.round(r*14);
      const top=fl*16,lx=RW+a*150,lz=RW+b*150;
      const s=bmat(Math.floor(hs(i+a*5,j+b*3)*8),fl);
      const m=new THREE.Mesh(gc.cb||(gc.cb=new THREE.BoxGeometry(130,1,130)),[s,s,rmat,rmat,s,s]);
      m.scale.y=top;m.position.set(lx+65,top/2,lz+65);g.add(m);
      c.lots.push({x:i*G+lx,z:j*G+lz,w:130,d:130,top});
    }
  }
  return c;
}
function stream(){
  const ci=Math.floor(p.x/G),cj=Math.floor(p.z/G);
  if(ci===cci&&cj===ccj)return;cci=ci;ccj=cj;const RD=3;
  for(const[k,c]of cells)if(Math.abs(c.i-ci)>RD||Math.abs(c.j-cj)>RD){scene.remove(c.g);cells.delete(k)}
  for(let i=ci-RD;i<=ci+RD;i++)for(let j=cj-RD;j<=cj+RD;j++)if(!cells.has(i+','+j)){
    const c=mkCell(i,j);cells.set(c.k,c);scene.add(c.g);
  }
  act=[];for(const c of cells.values())for(const l of c.lots)act.push(l);
}
function solid(x,z,r,y){for(const b of act)if(y<b.top-3&&x>b.x-r&&x<b.x+b.w+r&&z>b.z-r&&z<b.z+b.d+r)return b;return null}
function gh(x,z,y){let h=isWater(x,z)?WL:0;for(const b of act)if(b.top<=y+3&&b.top>h&&x>b.x&&x<b.x+b.w&&z>b.z&&z<b.z+b.d)h=b.top;return h}
function castB(ox,oy,oz,dx,dy,dz){
  let t=1200;
  if(dy<-1e-6){const g=-oy/dy;if(g>0&&g<t)t=g}
  for(const b of act){
    const cx=b.x+b.w/2-ox,cz=b.z+b.d/2-oz;
    if(cx*cx+cz*cz>(t+100)*(t+100))continue;
    let tn=0,tf=1e9;
    const sl=(o,d,a,bv)=>{if(Math.abs(d)<1e-9)return o>=a&&o<=bv;let t1=(a-o)/d,t2=(bv-o)/d;if(t1>t2){const s=t1;t1=t2;t2=s}tn=Math.max(tn,t1);tf=Math.min(tf,t2);return tn<=tf};
    if(sl(ox,dx,b.x,b.x+b.w)&&sl(oy,dy,0,b.top)&&sl(oz,dz,b.z,b.z+b.d)&&tn<t)t=tn;
  }
  return t;
}
function raySph(ox,oy,oz,dx,dy,dz,cx,cy,cz,r){
  const x=ox-cx,y=oy-cy,z=oz-cz,b=x*dx+y*dy+z*dz,disc=b*b-(x*x+y*y+z*z-r*r);
  if(disc<0)return 1e9;const s=Math.sqrt(disc),t=-b-s;return t>0?t:(s-b>0?.01:1e9);
}

// ═══════════════════════════════════════════════════════════════
// PARTICLES + TRACERS
// ═══════════════════════════════════════════════════════════════
const pgeo=new THREE.SphereGeometry(1.4,4,3),pm={};
let par=[],trc=[];
function burst(x,y,z,n,col,sp){
  for(let i=0;i<n&&par.length<150;i++){
    const m=new THREE.Mesh(pgeo,pm[col]||(pm[col]=BM(col)));
    const a=R(0,6.28),v=R(.3,1)*sp;
    m.position.set(x,y,z);scene.add(m);
    par.push({m,vx:Math.cos(a)*v,vz:Math.sin(a)*v,vy:R(.4,2)*sp*.4,l:R(15,36)});
  }
}
function tracer(ax,ay,az,bx,by,bz,enemy){
  const a=new THREE.Vector3(ax,ay,az),b=new THREE.Vector3(bx,by,bz);
  const m=new THREE.Mesh(gc.tr||(gc.tr=new THREE.BoxGeometry(.6,.6,1)),enemy?BM(0xff5544):BM(0xfff3a0));
  m.scale.z=a.distanceTo(b);m.position.copy(a).add(b).multiplyScalar(.5);m.lookAt(b);
  scene.add(m);trc.push({m,l:4});
}

// ═══════════════════════════════════════════════════════════════
// SOLDIER MODEL
// ═══════════════════════════════════════════════════════════════
function soldier(bodyCol,hatCol,sc){
  const g=new THREE.Group(),lg=[];
  for(const z of[-1.8,1.8]){const pv=new THREE.Group();pv.position.set(0,7,z);pv.add(bx(3,7,3,LM(0x2b2f2b),0,-3.5,0));g.add(pv);lg.push(pv)}
  g.add(
    bx(4.4,8,8.4,LM(bodyCol),0,11,0),
    bx(5,4.4,5,LM(0xf1c9a5),0,17,0),
    bx(5.8,2.8,5.8,LM(hatCol),0,19.4,0),
    bx(2,7,2,LM(bodyCol),0,11,-5.2),
    bx(2,7,2,LM(bodyCol),0,11,5.2)
  );
  const rf=new THREE.Group();rf.position.set(3,12,3.6);
  rf.add(bx(13,2,2,LM(0x1c1c1c),5,0,0),bx(3,3,2,LM(0x1c1c1c),0,-1.5,0));
  g.add(rf);g.scale.setScalar(sc);g.userData={lg,rf};return g;
}

// ═══════════════════════════════════════════════════════════════
// PLAYER STATE
// ═══════════════════════════════════════════════════════════════
// ── Arena: all players spawn near the same fixed centre ─────────────────
// This keeps everyone within ~600 units of each other at all times.
const ARENA_CX=G*3+200, ARENA_CZ=G*3+200; // world centre of the arena
const ARENA_R=280;  // spawn scatter radius

function arenaSpawn(){
  const a=Math.random()*Math.PI*2, r=80+Math.random()*ARENA_R;
  return {x:ARENA_CX+Math.cos(a)*r, z:ARENA_CZ+Math.sin(a)*r};
}

let T=0,score=0,kills=0,shake=0,started=false,dead=false;
let yaw=0,cyaw=0,pitch=-.18;
const SPAWN=arenaSpawn();
const p={
  x:SPAWN.x,y:0,z:SPAWN.z,
  vx:0,vy:0,vz:0,
  hp:100,hurt:0,last:0,cd:0,
  gnd:1,sw:0,wr:0,moving:false,
  m:soldier(0x3b5a3b,0x2f5f3a,.8)
};
scene.add(p.m);
const camA=new THREE.Vector3(),camD=new THREE.Vector3();

// ═══════════════════════════════════════════════════════════════
// OPPONENT GHOSTS  (keyed by userId)
// ═══════════════════════════════════════════════════════════════
// Each ghost: { x,z,y,a, hp, m (Three.Group), lastSeen }
const ghosts={};
const GHOST_TIMEOUT=5000; // remove if silent >5s

function getOrCreateGhost(uid){
  if(ghosts[uid])return ghosts[uid];
  const m=soldier(0x8b1a1a,0xff2222,.8);
  m.traverse(o=>{if(o.isMesh&&o.material&&o.material.color)o.material=o.material.clone()});
  scene.add(m);
  // Start ghost at arena centre so it's not miles away before first broadcast
  ghosts[uid]={x:ARENA_CX,y:0,z:ARENA_CZ,a:0,hp:100,m,lastSeen:Date.now(),username:''};
  return ghosts[uid];
}
function removeGhost(uid){
  if(!ghosts[uid])return;
  scene.remove(ghosts[uid].m);
  delete ghosts[uid];
}
function pruneGhosts(){
  const now=Date.now();
  for(const uid of Object.keys(ghosts)){
    if(now-ghosts[uid].lastSeen>GHOST_TIMEOUT)removeGhost(uid);
  }
}

// Called from RN: update ghost positions from broadcast
window._updateOpponents=function(list){
  // list: [{userId, x, y, z, yaw, hp, username}]
  const seen=new Set();
  for(const pl of list){
    seen.add(pl.userId);
    const g=getOrCreateGhost(pl.userId);
    g.x=pl.x;g.y=pl.y;g.z=pl.z;g.a=pl.yaw;g.hp=pl.hp;g.username=pl.username;g.lastSeen=Date.now();
  }
  // Remove ghosts not in the list
  for(const uid of Object.keys(ghosts))if(!seen.has(uid))removeGhost(uid);
};

// ═══════════════════════════════════════════════════════════════
// SCOREBOARD
// ═══════════════════════════════════════════════════════════════
let _myId='',_myName='';
window._initPlayer=function(id,name){_myId=id;_myName=name};
window._updateScoreboard=function(players){
  const bd=$('bd');if(!bd)return;
  const sorted=[...players].sort((a,b)=>b.score-a.score);
  bd.innerHTML=sorted.map((pl,i)=>{
    const isMe=pl.userId===_myId;
    return '<div class="br">'+
      '<span class="br-rank">#'+(i+1)+'</span>'+
      '<span class="br-name'+(isMe?' br-you':'')+'">'+pl.username.slice(0,12)+(isMe?' ★':'')+'</span>'+
      '<span class="br-score">'+pl.score.toLocaleString()+'</span>'+
      '</div>';
  }).join('');
};

// ═══════════════════════════════════════════════════════════════
// INPUT
// ═══════════════════════════════════════════════════════════════
const K={};
addEventListener('keydown',e=>{K[e.code]=1;if(/Space|Arrow/.test(e.code))e.preventDefault()});
addEventListener('keyup',e=>K[e.code]=0);

// Mouse aim
const aim={nx:0,ny:0};
let fireDown=false,moveTarget=null;
const tv=new THREE.Vector3();
function nd(e){aim.nx=e.clientX/innerWidth*2-1;aim.ny=1-e.clientY/innerHeight*2;$('cross').style.left=e.clientX+'px';$('cross').style.top=e.clientY+'px'}
function rayAt(nx,ny){return tv.set(nx,ny,.5).unproject(cam).sub(cam.position).normalize()}
cv.addEventListener('pointermove',e=>{if(started&&!dead)nd(e)});
cv.addEventListener('pointerdown',e=>{if(!started||dead)return;try{cv.setPointerCapture(e.pointerId)}catch(_){}nd(e);if(e.pointerType==='mouse'){if(e.button===0)fireDown=true;else if(e.button===2){const r=rayAt(aim.nx,aim.ny),o=cam.position,t=castB(o.x,o.y,o.z,r.x,r.y,r.z)+18;moveTarget={x:o.x+r.x*t,z:o.z+r.z*t,y:Math.max(0,o.y+r.y*t)}}return}});
cv.addEventListener('pointerup',e=>{if(e.pointerType==='mouse'&&e.button===0)fireDown=false});
cv.addEventListener('contextmenu',e=>e.preventDefault());

// ── Virtual joystick ──────────────────────────────────────────
const LJ={active:false,pid:-1,cx:0,cy:0,dx:0,dy:0};
const RJ={active:false,pid:-1,cx:0,cy:0,dx:0,dy:0};
const JR=72; // radius for clamping

function jStart(j,e){j.active=true;j.pid=e.pointerId;const r=e.target.getBoundingClientRect();j.cx=r.left+r.width/2;j.cy=r.top+r.height/2;j.dx=0;j.dy=0}
function jMove(j,e,nub){
  const dx=e.clientX-j.cx,dy=e.clientY-j.cy;
  const len=Math.min(Math.hypot(dx,dy),JR);
  const a=Math.atan2(dy,dx);
  j.dx=Math.cos(a)*(len/JR);j.dy=Math.sin(a)*(len/JR);
  nub.style.left=(50+j.dx*46)+'%';nub.style.top=(50+j.dy*46)+'%';
}
function jEnd(j,nub){j.active=false;j.pid=-1;j.dx=0;j.dy=0;nub.style.left='50%';nub.style.top='50%'}

$('lzone').addEventListener('pointerdown',e=>{e.preventDefault();jStart(LJ,e);$('lzone').setPointerCapture(e.pointerId)});
$('lzone').addEventListener('pointermove',e=>{if(LJ.active&&e.pointerId===LJ.pid)jMove(LJ,e,$('lnub'))});
$('lzone').addEventListener('pointerup',e=>{if(e.pointerId===LJ.pid)jEnd(LJ,$('lnub'))});
$('lzone').addEventListener('pointercancel',e=>{if(e.pointerId===LJ.pid)jEnd(LJ,$('lnub'))});

$('rzone').addEventListener('pointerdown',e=>{e.preventDefault();jStart(RJ,e);$('rzone').setPointerCapture(e.pointerId)});
$('rzone').addEventListener('pointermove',e=>{if(RJ.active&&e.pointerId===RJ.pid)jMove(RJ,e,$('rnub'))});
$('rzone').addEventListener('pointerup',e=>{if(e.pointerId===RJ.pid)jEnd(RJ,$('rnub'))});
$('rzone').addEventListener('pointercancel',e=>{if(e.pointerId===RJ.pid)jEnd(RJ,$('rnub'))});

// ═══════════════════════════════════════════════════════════════
// SHOOTING
// ═══════════════════════════════════════════════════════════════
function toast(s){const t=$('toast');t.textContent=s;t.style.animation='none';void t.offsetWidth;t.style.animation='pop 1.4s forwards'}

// Check if aim ray hits a ghost body → register hit via postMessage
function tryShootGhost(){
  const rr=rayAt(aim.nx,aim.ny),oc=cam.position;
  let best=castB(oc.x,oc.y,oc.z,rr.x,rr.y,rr.z),tg=null,hd=false;
  for(const[uid,g] of Object.entries(ghosts)){
    const th=raySph(oc.x,oc.y,oc.z,rr.x,rr.y,rr.z,g.x,g.y+17,g.z,6);   // head
    const tb=raySph(oc.x,oc.y,oc.z,rr.x,rr.y,rr.z,g.x,g.y+9,g.z,9);    // body
    const tt=Math.min(th,tb);
    if(tt<best){best=tt;tg={uid,g};hd=th<tb}
  }
  const cy=Math.cos(yaw),sy=Math.sin(yaw);
  const mx=p.x+cy*10-sy*5.5,mz=p.z+sy*10+cy*5.5,my=p.y+12.5;
  const hx=oc.x+rr.x*best,hy=oc.y+rr.y*best,hz=oc.z+rr.z*best;
  tracer(mx,my,mz,hx,hy,hz,false);
  burst(hx,hy,hz,3,0xffd166,2);
  shake=Math.min(10,shake+.8);
  if(tg){
    const dmg=hd?80:30;
    burst(tg.g.x,tg.g.y+10,tg.g.z,8,0xb0152b,3);
    toast((hd?'HEADSHOT  ':'')+'-'+dmg+' HP');
    // Tell RN we hit someone
    if(window.ReactNativeWebView){
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'hit',targetId:tg.uid,dmg,headshot:hd}));
    }
    // Apply locally to ghost hp for visual feedback (server authoritative over RN)
    tg.g.hp-=dmg;
    if(tg.g.hp<=0){
      score+=hd?300:150;kills++;toast((hd?'HEADSHOT KILL  ':'KILL  ')+'+' +(hd?300:150));
      removeGhost(tg.uid);
      if(window.ReactNativeWebView){
        window.ReactNativeWebView.postMessage(JSON.stringify({type:'kill',targetId:tg.uid,headshot:hd}));
      }
    }
  }
}

function fire(){
  if(dead||!started)return;
  if(--p.cd>0)return;
  p.cd=7;
  tryShootGhost();
}

// ═══════════════════════════════════════════════════════════════
// PLAYER UPDATE
// ═══════════════════════════════════════════════════════════════
function pUpdate(){
  // Right stick aims
  if(RJ.active&&(Math.abs(RJ.dx)>.1||Math.abs(RJ.dy)>.1)){
    const ry=RJ.dy*.04;
    yaw+=RJ.dx*.045;
    aim.nx=RJ.dx;aim.ny=-RJ.dy;
    moveTarget=null;
  }
  // Left stick moves
  let ix=0,iz=0;
  if(LJ.active){
    ix=Math.cos(yaw)*(-LJ.dy)+Math.sin(yaw)*(-LJ.dx)*-1;
    iz=Math.sin(yaw)*(-LJ.dy)+Math.cos(yaw)*(LJ.dx);
    if(Math.abs(LJ.dx)>.05||Math.abs(LJ.dy)>.05)moveTarget=null;
  }
  // Keyboard
  const kf=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0);
  const kt=(K.KeyD||K.ArrowRight?1:0)-(K.KeyA||K.ArrowLeft?1:0);
  if(kt){yaw+=kt*.045;moveTarget=null}
  if(kf){ix=Math.cos(yaw)*kf;iz=Math.sin(yaw)*kf;moveTarget=null}

  // Right-click target movement
  if(moveTarget){
    const dx=moveTarget.x-p.x,dz=moveTarget.z-p.z,d=Math.hypot(dx,dz);
    if(d>10){ix=dx/d;iz=dz/d;yaw+=(((Math.atan2(dz,dx)-yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.16}
    else moveTarget=null;
  }

  // Aim from right stick or mouse
  if(fireDown||(RJ.active&&(Math.abs(RJ.dx)>.2||Math.abs(RJ.dy)>.2))){
    if(fireDown){const r=rayAt(aim.nx,aim.ny);yaw+=(((Math.atan2(r.z,r.x)-yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.16}
    fire();
  } else if(K.KeyF){ fire(); }

  cyaw+=(((yaw-cyaw+Math.PI*3)%(Math.PI*2))-Math.PI)*.07;

  const sp=(K.ShiftLeft||K.ShiftRight||moveTarget)?3.5:2.4;
  const gr=p.gnd?.28:.1;
  p.vx+=(ix*sp-p.vx)*gr;p.vz+=(iz*sp-p.vz)*gr;p.moving=Math.hypot(ix,iz)>.05;

  let wall=null;
  const nx=p.x+p.vx;if(!solid(nx,p.z,6,p.y)){p.x=nx}else{p.vx=0;wall=true}
  const nz=p.z+p.vz;if(!solid(p.x,nz,6,p.y)){p.z=nz}else{p.vz=0;wall=wall||true}

  if(wall&&p.moving){p.vy=0;p.y+=2.2;p.wr=1}else{p.wr=0}
  if(K.Space||K.Enter){if(p.gnd&&!p.sw)p.vy=5.2;}
  p.vy-=.26;p.y=Math.min(600,p.y+p.vy);
  const g=gh(p.x,p.z,p.y);p.sw=g<0?1:0;
  if(p.y<=g){p.y=g;if(p.vy<0)p.vy=0;p.gnd=1}else p.gnd=0;

  if(p.cd>0)p.cd--;
  if(T-p.last>240&&p.hp<100)p.hp=Math.min(100,p.hp+.08);
  p.hurt--;
}

// ═══════════════════════════════════════════════════════════════
// DAMAGE FROM OPPONENT (called by RN when we receive a hit)
// ═══════════════════════════════════════════════════════════════
window._takeDamage=function(dmg,shooterId){
  if(dead)return;
  p.hp=Math.max(0,p.hp-dmg);p.hurt=18;p.last=T;shake=Math.min(10,shake+dmg*.5);
  burst(p.x,p.y+12,p.z,6,0xb0152b,2.5);
  toast('HIT -'+dmg+' HP');
  if(p.hp<=0)diePlayer();
};

function diePlayer(){
  dead=true;started=false;
  burst(p.x,p.y+8,p.z,20,0xb0152b,4);
  setTimeout(()=>{
    $('fin').innerHTML='Score <b>'+score+'</b>  Kills <b>'+kills+'</b>';
    $('over').style.display='flex';
    if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'dead',score,kills}));
  },800);
}

// ═══════════════════════════════════════════════════════════════
// MINIMAP  — zoomed in, opponents always visible
// ═══════════════════════════════════════════════════════════════
const mg=$('mini').getContext('2d');
function mini(){
  const s=130, sc=0.32; // 0.32 → 1 city block (G=400) = 128px, nice and readable
  mg.setTransform(1,0,0,1,0,0);
  mg.fillStyle='#1b1e27';mg.fillRect(0,0,s,s);
  mg.save();
  mg.translate(s/2,s/2);mg.rotate(-Math.PI/2-cyaw);mg.scale(sc,sc);mg.translate(-p.x,-p.z);
  for(const c of cells.values()){mg.fillStyle=c.water?'#1a4f7a':c.park?'#2f6a3d':'#2a2e3b';mg.fillRect(c.i*G,c.j*G,G,G)}
  for(const b of act){mg.fillStyle='#4d5368';mg.fillRect(b.x,b.z,b.w,b.d)}
  mg.restore();

  // Draw opponents — clamp to map edge if outside view
  const halfW=s/(2*sc); // half-width in world units visible on minimap
  for(const g of Object.values(ghosts)){
    const wx=g.x-p.x, wz=g.z-p.z;
    // Rotate by map yaw
    const a=-Math.PI/2-cyaw;
    const rx=wx*Math.cos(a)-wz*Math.sin(a);
    const rz=wx*Math.sin(a)+wz*Math.cos(a);
    // Scale to screen space
    let sx=s/2+rx*sc, sz=s/2+rz*sc;
    // Clamp to inside the minimap circle
    const pad=10, cr=s/2-pad;
    const dist=Math.hypot(sx-s/2, sz-s/2);
    let clamped=false;
    if(dist>cr){clamped=true;const f=cr/dist;sx=s/2+(sx-s/2)*f;sz=s/2+(sz-s/2)*f;}
    // Draw red dot (pulsing if clamped = off-screen)
    mg.save();
    mg.fillStyle=clamped?'#ff6600':'#ff3333';
    if(clamped){
      // Arrow pointing toward them
      mg.translate(sx,sz);
      mg.rotate(Math.atan2(sz-s/2,sx-s/2));
      mg.beginPath();mg.moveTo(8,0);mg.lineTo(-6,-5);mg.lineTo(-6,5);mg.closePath();mg.fill();
    } else {
      mg.beginPath();mg.arc(sx,sz,6,0,6.28);mg.fill();
      // Name tag on minimap
      mg.fillStyle='#ffaaaa';mg.font='bold 9px sans-serif';mg.textAlign='center';
      mg.fillText((g.username||'?').slice(0,8),sx,sz-9);
    }
    mg.restore();
  }
  // Self — white triangle
  mg.save();
  mg.translate(s/2,s/2);
  mg.fillStyle='#ffffff';
  mg.beginPath();mg.moveTo(0,-9);mg.lineTo(-6,6);mg.lineTo(6,6);mg.closePath();mg.fill();
  mg.restore();
}

// ═══════════════════════════════════════════════════════════════
// COMPASS ARROWS  — edge-of-screen arrows toward each opponent
// ═══════════════════════════════════════════════════════════════
// Uses an overlay canvas drawn on top each frame
let compassCtx=null;
function ensureCompass(){
  if(compassCtx)return;
  const oc=document.createElement('canvas');
  oc.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:11';
  oc.width=innerWidth;oc.height=innerHeight;
  document.body.appendChild(oc);
  compassCtx=oc.getContext('2d');
  addEventListener('resize',()=>{oc.width=innerWidth;oc.height=innerHeight;});
}
function drawCompass(){
  if(!compassCtx)return;
  const W=compassCtx.canvas.width, H=compassCtx.canvas.height;
  compassCtx.clearRect(0,0,W,H);
  if(!started||dead)return;
  const MARGIN=52;
  for(const g of Object.values(ghosts)){
    // Direction in world space
    const dx=g.x-p.x, dz=g.z-p.z;
    const dist3d=Math.round(Math.hypot(dx,dz));
    // Project ghost head to screen
    const wp3=new THREE.Vector3(g.x,g.y+20,g.z);
    wp3.project(cam);
    const sx=(wp3.x*.5+.5)*W, sy=(-.5*wp3.y+.5)*H;
    const onScreen=wp3.z<1&&sx>0&&sx<W&&sy>0&&sy<H;
    if(onScreen){
      // Draw name tag above them in 3D
      compassCtx.save();
      // HP bar
      const bw=60,bh=5;
      const hpFrac=Math.max(0,g.hp/100);
      compassCtx.fillStyle='rgba(0,0,0,.55)';compassCtx.fillRect(sx-bw/2,sy-38,bw,bh);
      compassCtx.fillStyle=hpFrac>.5?'#44ff77':hpFrac>.25?'#ffc83d':'#ff4d4d';
      compassCtx.fillRect(sx-bw/2,sy-38,bw*hpFrac,bh);
      // Name
      compassCtx.font='bold 13px Bungee,sans-serif';
      compassCtx.textAlign='center';
      compassCtx.strokeStyle='rgba(0,0,0,.8)';compassCtx.lineWidth=3;
      compassCtx.strokeText((g.username||'Enemy').slice(0,12),sx,sy-44);
      compassCtx.fillStyle='#ff8888';
      compassCtx.fillText((g.username||'Enemy').slice(0,12),sx,sy-44);
      // Distance
      compassCtx.font='11px sans-serif';
      compassCtx.fillStyle='rgba(255,200,200,.8)';
      compassCtx.fillText(dist3d+'m',sx,sy-30);
      compassCtx.restore();
    } else {
      // Off-screen: draw arrow at screen edge
      const angle=Math.atan2(dz,dx)+cyaw+Math.PI/2;
      const cx=W/2, cy2=H/2;
      const edgeX=cx+Math.sin(angle)*(W/2-MARGIN);
      const edgeY=cy2-Math.cos(angle)*(H/2-MARGIN);
      const ex=Math.max(MARGIN,Math.min(W-MARGIN,edgeX));
      const ey=Math.max(MARGIN,Math.min(H-MARGIN,edgeY));
      compassCtx.save();
      compassCtx.translate(ex,ey);
      compassCtx.rotate(angle);
      compassCtx.fillStyle='rgba(255,60,60,.88)';
      compassCtx.strokeStyle='rgba(0,0,0,.6)';compassCtx.lineWidth=2;
      compassCtx.beginPath();compassCtx.moveTo(0,-16);compassCtx.lineTo(-10,8);compassCtx.lineTo(10,8);compassCtx.closePath();
      compassCtx.stroke();compassCtx.fill();
      compassCtx.restore();
      // Distance label
      compassCtx.save();
      compassCtx.font='bold 11px sans-serif';
      compassCtx.textAlign='center';
      compassCtx.fillStyle='#ff8888';
      compassCtx.fillText(dist3d+'m',ex,ey+22);
      compassCtx.restore();
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// RENDER
// ═══════════════════════════════════════════════════════════════
function render(){
  // Update own model
  p.m.position.set(p.x,p.y,p.z);p.m.rotation.y=-yaw;
  if(p.m.userData.rf)p.m.userData.rf.rotation.z=aim.ny*.5;
  const sw=p.moving&&(p.gnd||p.wr)?Math.sin(T*.35)*.65:0;
  const pl=p.m.userData.lg;if(pl){pl[0].rotation.z=sw;pl[1].rotation.z=-sw}

  // Update ghost models (opponent soldiers)
  for(const[uid,g] of Object.entries(ghosts)){
    g.m.position.set(g.x,g.y,g.z);g.m.rotation.y=-g.a;
    const gpl=g.m.userData.lg;if(gpl){const gsw=Math.sin(T*.3)*.5;gpl[0].rotation.z=gsw;gpl[1].rotation.z=-gsw}
  }

  // Camera
  const cy=Math.cos(cyaw),sy=Math.sin(cyaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  camD.set(cp*cy,sp,cp*sy);
  camA.set(p.x-sy*9,p.y+17,p.z+cy*9);
  const bt=castB(camA.x,camA.y,camA.z,-camD.x,-camD.y,-camD.z);
  const dist=Math.min(44,Math.max(8,bt-4));
  const rj=()=>(Math.random()-.5)*shake;
  cam.position.set(camA.x-camD.x*dist+rj(),Math.max(2,camA.y-camD.y*dist+4)+rj(),camA.z-camD.z*dist+rj());
  cam.lookAt(camA.x+camD.x*80,camA.y+camD.y*80+2,camA.z+camD.z*80);

  wp.position.set(Math.round(p.x/200)*200,-2,Math.round(p.z/200)*200);
  wtex.offset.x=T*.0005;wtex.offset.y=T*.0004;
  ren.render(scene,cam);
  // Draw compass arrows + name tags on overlay canvas
  ensureCompass();
  drawCompass();
}

// ═══════════════════════════════════════════════════════════════
// TICK
// ═══════════════════════════════════════════════════════════════
function tick(){
  T++;
  // Always broadcast our position (even on the lobby screen before Deploy)
  // so other players can see us on their minimap immediately
  if(T%6===0&&window.ReactNativeWebView){
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type:'state',x:p.x,y:p.y,z:p.z,yaw,hp:p.hp,score,kills
    }));
  }
  if(started&&!dead){
    pUpdate();stream();
    pruneGhosts();
    shake*=.84;
  }
  par=par.filter(q=>{
    q.m.position.x+=q.vx;q.m.position.z+=q.vz;q.m.position.y=Math.max(.5,q.m.position.y+q.vy);
    q.vy-=.12;q.vx*=.95;q.vz*=.95;
    q.m.scale.setScalar(Math.min(1,--q.l/14)+.01);
    if(q.l<=0)scene.remove(q.m);return q.l>0;
  });
  trc=trc.filter(t=>{if(--t.l<=0)scene.remove(t.m);return t.l>0});
  // HUD + minimap always (shows opponents even on lobby screen)
  $('score').textContent=score.toLocaleString();
  $('kills').textContent='Kills: '+kills;
  $('hpb').style.width=Math.max(0,p.hp)+'%';
  if(started){
    $('hurt').style.opacity=Math.max(0,p.hurt/18)+(p.hp<30?.2:0);
  }
  mini();
}

// ═══════════════════════════════════════════════════════════════
// GAME FLOW
// ═══════════════════════════════════════════════════════════════
function startGame(){
  score=kills=T=0;dead=false;started=true;
  shake=0;p.cd=0;
  const sp=arenaSpawn();
  Object.assign(p,{x:sp.x,y:0,z:sp.z,vx:0,vy:0,vz:0,hp:100,hurt:0,last:0,gnd:1,sw:0,wr:0,moving:false});
  p.m.position.set(p.x,p.y,p.z);yaw=0;cyaw=0;
  stream();
  $('intro').style.display='none';$('over').style.display='none';
  if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'started'}));
}
function reset(){
  for(const uid of Object.keys(ghosts))removeGhost(uid);
  startGame();
}
$('go').onclick=startGame;
$('again').onclick=()=>{
  if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'redeploy'}));
  reset();
};

// ═══════════════════════════════════════════════════════════════
// LOOP
// ═══════════════════════════════════════════════════════════════
let last=performance.now(),acc=0;
(function loop(t){
  acc+=Math.min(100,t-last);last=t;
  while(acc>=16.667){tick();acc-=16.667}
  render();
  requestAnimationFrame(loop);
})(last);

// Try to request landscape on mobile
try{screen.orientation&&screen.orientation.lock&&screen.orientation.lock('landscape').catch(()=>{})}catch(_){}
</script>
</body>
</html>`;

// ─────────────────────────────────────────────────────────────────────────────
// React Native wrapper
// ─────────────────────────────────────────────────────────────────────────────
type OpponentEntry = {
  userId: string;
  username: string;
  x: number; y: number; z: number;
  yaw: number; hp: number;
  score: number; kills: number;
};

type ScoreEntry = {
  userId: string;
  username: string;
  score: number;
  kills: number;
};

export default function SoShootScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { roomId } = useLocalSearchParams<{ roomId?: string }>();

  const webViewRef = useRef<WebView>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const webViewReady = useRef(false);

  // Live opponents state (positions + scores)
  const opponentsRef = useRef<Record<string, OpponentEntry>>({});
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [scorePanelOpen, setScorePanelOpen] = useState(false);
  const panelY = useRef(new Animated.Value(300)).current;

  const username = profile?.username ?? profile?.full_name ?? user?.email?.split('@')[0] ?? 'Player';
  const isMultiplayer = !!roomId && !!user;

  // Push the current opponent list into the WebView
  const pushOpponents = useCallback(() => {
    if (!webViewRef.current || !webViewReady.current) return;
    const list = Object.values(opponentsRef.current).filter(o => o.userId !== user?.id);
    webViewRef.current.injectJavaScript(
      `window._updateOpponents(${JSON.stringify(list)});true;`
    );
    const allScores: ScoreEntry[] = Object.values(opponentsRef.current).map(o => ({
      userId: o.userId, username: o.username, score: o.score, kills: o.kills,
    }));
    webViewRef.current.injectJavaScript(
      `window._updateScoreboard(${JSON.stringify(allScores)});true;`
    );
    setScores(allScores);
  }, [user?.id]);

  // ── Inject player identity into WebView once it loads ──────────────────────
  const injectIdentity = useCallback(() => {
    if (!webViewRef.current) return;
    webViewReady.current = true;
    webViewRef.current.injectJavaScript(
      `window._initPlayer(${JSON.stringify(user?.id ?? '')}, ${JSON.stringify(username)});true;`
    );
    // Immediately push any opponents already in the ref (e.g. joined before WebView loaded)
    pushOpponents();
  }, [user?.id, username, pushOpponents]);

  // ── Supabase Realtime channel ──────────────────────────────────────────────
  useEffect(() => {
    if (!isMultiplayer) return;

    // Heartbeat: re-push full opponent list every 1s so minimap stays live
    // even when no new broadcasts arrive (e.g. opponent stopped moving)
    const heartbeat = setInterval(() => { pushOpponents(); }, 1000);

    const ch = supabase.channel(`soshoot:${roomId}`, {
      config: { presence: { key: user!.id }, broadcast: { self: false, ack: false } },
    });

    // Presence: track online count
    ch.on('presence', { event: 'sync' }, () => {
      setOnlineCount(Object.keys(ch.presenceState()).length);
    });

    // Broadcast: opponent position state
    ch.on('broadcast', { event: 'ps' }, ({ payload }: { payload: OpponentEntry }) => {
      // Store latest state
      opponentsRef.current[payload.userId] = payload;
      // Push immediately to WebView
      pushOpponents();
    });

    // Broadcast: someone hit us
    ch.on('broadcast', { event: 'hit' }, ({ payload }: { payload: { targetId: string; dmg: number; shooterId: string; headshot: boolean } }) => {
      if (payload.targetId !== user!.id) return;
      webViewRef.current?.injectJavaScript(
        `window._takeDamage(${payload.dmg}, ${JSON.stringify(payload.shooterId)});true;`
      );
    });

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track({ userId: user!.id, username });
      }
    });

    channelRef.current = ch;
    return () => {
      clearInterval(heartbeat);
      supabase.removeChannel(ch);
      channelRef.current = null;
      webViewReady.current = false;
    };
  }, [roomId, user?.id, isMultiplayer, username, pushOpponents]);

  // ── Handle postMessage from the game ──────────────────────────────────────
  const handleMessage = useCallback(async (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);

      if (msg.type === 'state') {
        // Broadcast our position to all other players
        if (channelRef.current && isMultiplayer) {
          const entry: OpponentEntry = {
            userId: user!.id, username,
            x: msg.x, y: msg.y, z: msg.z,
            yaw: msg.yaw, hp: msg.hp,
            score: msg.score, kills: msg.kills,
          };
          channelRef.current.send({ type: 'broadcast', event: 'ps', payload: entry });
          // Keep own entry up to date in the ref so the scoreboard shows us too
          opponentsRef.current[user!.id] = entry;
        }
      } else if (msg.type === 'hit') {
        // We hit someone — tell them via broadcast
        if (channelRef.current && isMultiplayer) {
          channelRef.current.send({
            type: 'broadcast', event: 'hit',
            payload: { targetId: msg.targetId, dmg: msg.dmg, shooterId: user!.id, headshot: msg.headshot },
          });
        }
      } else if (msg.type === 'kill') {
        // Update DB kill count
        if (user && roomId) {
          updatePlayerStats(roomId, user.id, 0, 1).catch(() => {});
        }
      } else if (msg.type === 'dead') {
        if (user && roomId && msg.score > 0) {
          await updatePlayerStats(roomId, user.id, msg.score, msg.kills, 'dead').catch(() => {});
          await saveSoShootScore(user.id, roomId, msg.score, msg.kills, 0).catch(() => {});
        }
      }
    } catch (_) {}
  }, [user?.id, username, roomId, isMultiplayer]);

  // ── Back handler ──────────────────────────────────────────────────────────
  const handleBack = useCallback(async () => {
    if (isMultiplayer && user && roomId) {
      await leaveRoom(roomId, user.id).catch(() => {});
    }
    router.back();
  }, [isMultiplayer, user?.id, roomId]);

  // ── Score panel toggle ─────────────────────────────────────────────────────
  const togglePanel = useCallback(() => {
    const open = !scorePanelOpen;
    setScorePanelOpen(open);
    Animated.spring(panelY, { toValue: open ? 0 : 300, useNativeDriver: true, tension: 70, friction: 10 }).start();
  }, [scorePanelOpen, panelY]);

  const sortedScores = [...scores].sort((a, b) => b.score - a.score);

  return (
    <View style={styles.root}>
      {/* Close */}
      <View style={[styles.closeBtn, { top: insets.top + 8 }]}>
        <Pressable onPress={handleBack} hitSlop={12} style={styles.closePill}>
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </View>

      {/* Multiplayer badge */}
      {isMultiplayer && (
        <View style={[styles.mpBadge, { top: insets.top + 8 }]}>
          <Pressable onPress={togglePanel} style={styles.mpPill}>
            <View style={styles.liveDot} />
            <Text style={styles.mpText}>{onlineCount} online</Text>
            <Ionicons name="trophy-outline" size={13} color="#ffc83d" style={{ marginLeft: 4 }} />
          </Pressable>
        </View>
      )}

      {/* Game */}
      {Platform.OS === 'web' ? (
        <iframe srcDoc={GAME_HTML}
          style={{ flex: 1, border: 'none', width: '100%', height: '100%' } as any}
          title="Strike Force" />
      ) : (
        <WebView
          ref={webViewRef}
          source={{ html: GAME_HTML }}
          style={styles.webview}
          javaScriptEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          originWhitelist={['*']}
          onMessage={handleMessage}
          onLoad={injectIdentity}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          // Keep WebView in landscape on Android
          contentMode="mobile"
        />
      )}

      {/* Slide-up scoreboard panel */}
      {isMultiplayer && (
        <Animated.View
          style={[styles.scorePanel, { bottom: insets.bottom + 16, transform: [{ translateY: panelY }] }]}
          pointerEvents={scorePanelOpen ? 'auto' : 'none'}
        >
          <View style={styles.scorePanelHeader}>
            <Text style={styles.scorePanelTitle}>🏆 Live Scoreboard</Text>
            <Pressable onPress={togglePanel} hitSlop={10}>
              <Ionicons name="chevron-down" size={20} color="#6b7280" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 240 }} showsVerticalScrollIndicator={false}>
            {sortedScores.length === 0 ? (
              <Text style={styles.noPlayers}>Waiting for opponents…</Text>
            ) : (
              sortedScores.map((pl, i) => (
                <View key={pl.userId} style={styles.scoreRow}>
                  <Text style={[styles.rank, i === 0 && styles.rankFirst]}>
                    {i === 0 ? '👑' : `#${i + 1}`}
                  </Text>
                  <Text style={[styles.pname, pl.userId === user?.id && styles.pnameMe]} numberOfLines={1}>
                    {pl.username}{pl.userId === user?.id ? ' (you)' : ''}
                  </Text>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.pscore}>{pl.score.toLocaleString()}</Text>
                    <Text style={styles.pkills}>{pl.kills} kills</Text>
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
  root: { flex: 1, backgroundColor: '#14161d' },
  webview: { flex: 1 },
  closeBtn: { position: 'absolute', left: 12, zIndex: 100 },
  closePill: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, padding: 8 },
  mpBadge: { position: 'absolute', right: 12, zIndex: 100 },
  mpPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 7,
    borderWidth: 1, borderColor: 'rgba(255,200,61,0.4)',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22c55e' },
  mpText: { color: '#ffc83d', fontSize: 12, fontWeight: '700' },
  scorePanel: {
    position: 'absolute', left: 12, right: 12,
    backgroundColor: 'rgba(13,14,20,0.97)',
    borderRadius: 18, borderWidth: 1, borderColor: '#2a2a3a',
    padding: 14, zIndex: 200,
  },
  scorePanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  scorePanelTitle: { color: '#ffc83d', fontSize: 15, fontWeight: '900' },
  scoreRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#1f2030', gap: 8 },
  rank: { width: 28, color: '#6b7280', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  rankFirst: { color: '#ffc83d' },
  pname: { flex: 1, color: '#f4f1ea', fontSize: 14 },
  pnameMe: { color: '#35e0ff' },
  pscore: { color: '#ffc83d', fontSize: 14, fontWeight: '900' },
  pkills: { color: '#6b7280', fontSize: 11 },
  noPlayers: { color: '#4b5563', fontSize: 13, textAlign: 'center', paddingVertical: 20 },
});
