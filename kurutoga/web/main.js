import * as THREE from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';
import { LINES, GAP, TAIL, CLIPS } from './lines.js';
const OVONLY = new URLSearchParams(location.search).get('ov') === '1';

const P = new URLSearchParams(location.search);
const W = +(P.get('w') || 1080), H = +(P.get('h') || 1920);
const S = W / 1080; // overlay scale

// ---------- math ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const eio = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;      // easeInOutCubic
const eout = t => 1 - Math.pow(1 - t, 3);
const eoutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const sstep = t => t * t * (3 - 2 * t);
const D2R = Math.PI / 180;
// 결정적 노이즈(핸드헬드 카메라 흔들림)
const noise = (t, f) => Math.sin(t * f) * .5 + Math.sin(t * f * 2.13 + 1.3) * .3 + Math.sin(t * f * 4.7 + 2.1) * .2;

// ---------- timeline ----------
let T = [], TOTAL = 0;
function setup(durs) {
  let t = 0.0; T = [];
  LINES.forEach((l, i) => { const d = (durs && durs[l.id]) || l.d; T.push({ ...l, s: t, e: t + d, h: l.hold || 0 }); t += d + GAP + (l.hold || 0); });
  TOTAL = t + TAIL; window.TOTAL = TOTAL; window.TL = T;
  return TOTAL;
}
const L = id => T.find(x => x.id === id);

// ---------- renderer ----------
const glc = document.getElementById('gl'), ov = document.getElementById('ov');
glc.width = W; glc.height = H; ov.width = W; ov.height = H;
const ctx = ov.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;
const cam = new THREE.PerspectiveCamera(35, W / H, 0.01, 100);

const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xb8c0ca, metalness: 0.9, roughness: 0.28 }),
  steelDark: new THREE.MeshStandardMaterial({ color: 0x6d7580, metalness: 0.9, roughness: 0.35 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xff6a1a, metalness: 0.15, roughness: 0.35, emissive: 0x401000 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd4a94e, metalness: 0.95, roughness: 0.32 }),
  lead: new THREE.MeshStandardMaterial({ color: 0x3a3b40, metalness: 0.55, roughness: 0.38 }),
  red: new THREE.MeshStandardMaterial({ color: 0xff2a4a, emissive: 0x550010, roughness: .4 }),
  sil: new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: .9 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: .55, metalness: .05 }),
  floor: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: .8 }),
  wall: new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: .95 }),
  navy: new THREE.MeshStandardMaterial({ color: 0x1b2a4a, metalness: .35, roughness: .3 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: .85 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, metalness: 0, roughness: .05, transmission: 0, transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide }),
  spring: new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 1, roughness: .2 }),
};

// ---------- sawtooth ring (y-up) ----------
// top/bot: 'none' | 'saw' | 'rsaw'. 각 이빨 프로파일 f∈[0,1], phase(도)
function sawRing({ N = 40, rIn = .34, rOut = .62, b = .16, tooth = .1, top = 'none', bot = 'none', phase = 0, S = 5 }) {
  const smp = [];
  for (let i = 0; i < N; i++) for (let j = 0; j <= S; j++) smp.push({ th: (phase * D2R) + (i + j / S) / N * Math.PI * 2, f: j / S });
  smp.push(smp[0]); // close
  const hp = (m, f) => m === 'saw' ? tooth * f : m === 'rsaw' ? tooth * (1 - f) : 0;
  const pos = [];
  const v = (r, th, y) => [r * Math.cos(th), y, -r * Math.sin(th)];
  const quad = (a, b2, c, d) => { pos.push(...a, ...b2, ...c, ...a, ...c, ...d); };
  for (let k = 0; k < smp.length - 1; k++) {
    const A = smp[k], B = smp[k + 1];
    const tA = b / 2 + hp(top, A.f), tB = b / 2 + hp(top, B.f);
    const bA = -b / 2 - hp(bot, A.f), bB = -b / 2 - hp(bot, B.f);
    quad(v(rIn, A.th, tA), v(rOut, A.th, tA), v(rOut, B.th, tB), v(rIn, B.th, tB));       // top
    quad(v(rIn, A.th, bA), v(rIn, B.th, bB), v(rOut, B.th, bB), v(rOut, A.th, bA));       // bottom
    quad(v(rOut, A.th, bA), v(rOut, B.th, bB), v(rOut, B.th, tB), v(rOut, A.th, tA));     // outer
    quad(v(rIn, A.th, bA), v(rIn, A.th, tA), v(rIn, B.th, tB), v(rIn, B.th, bB));         // inner
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x10121a, .35); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0x6fb6ff, 1.6); rim.position.set(-4, 2, -3); scene.add(rim);

// =====================================================================
// A. 회의실
// =====================================================================
const gRoom = new THREE.Group(); scene.add(gRoom);
{
  const fl = mesh(new THREE.PlaneGeometry(14, 14), M.floor); fl.rotation.x = -Math.PI / 2; gRoom.add(fl);
  const wl = mesh(new THREE.PlaneGeometry(14, 6), M.wall); wl.position.set(0, 3, -3.2); gRoom.add(wl);
  const wl2 = mesh(new THREE.PlaneGeometry(14, 6), M.wall); wl2.position.set(-3.6, 3, 0); wl2.rotation.y = Math.PI / 2; gRoom.add(wl2);
  const top = mesh(new THREE.BoxGeometry(3.6, .08, 1.5), M.wood); top.position.set(0, .76, 0); gRoom.add(top);
  for (const [x, z] of [[-1.6, -.6], [1.6, -.6], [-1.6, .6], [1.6, .6]]) { const l = mesh(new THREE.BoxGeometry(.08, .74, .08), M.wood); l.position.set(x, .37, z); gRoom.add(l); }
  for (const x of [-1.2, 0, 1.2]) for (const s of [-1, 1]) {
    const c = new THREE.Group();
    const seat = mesh(new THREE.BoxGeometry(.5, .06, .5), M.sil); seat.position.y = .48; c.add(seat);
    const back = mesh(new THREE.BoxGeometry(.5, .6, .06), M.sil); back.position.set(0, .8, .25); c.add(back);
    const leg = mesh(new THREE.CylinderGeometry(.03, .03, .46), M.steelDark); leg.position.y = .23; c.add(leg);
    c.position.set(x, 0, s * 1.15); c.rotation.y = s > 0 ? 0 : Math.PI; gRoom.add(c);
  }
  // 서류·컵 소품
  for (let i = 0; i < 5; i++) { const p = mesh(new THREE.BoxGeometry(.3, .005, .42), new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: .9 })); p.position.set(-1.3 + i * .62, .805, (i % 2 ? .35 : -.4)); p.rotation.y = (i * 37 % 20 - 10) * D2R; gRoom.add(p); }
  const shade = mesh(new THREE.ConeGeometry(.45, .35, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x222, side: THREE.DoubleSide, roughness: .6 })); shade.position.set(0, 2.65, 0); gRoom.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.09), new THREE.MeshBasicMaterial({ color: 0xfff0c8 })); bulb.position.set(0, 2.5, 0); gRoom.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, 3), M.sil); cord.position.set(0, 4.3, 0); gRoom.add(cord);
}
const lamp = new THREE.SpotLight(0xffe2b0, 60, 9, 0.75, 0.6, 1.6); lamp.position.set(0, 2.5, 0); lamp.target.position.set(0, .7, 0);
lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); gRoom.add(lamp, lamp.target);
const doorMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
const door = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.1), doorMat); door.position.set(1.9, 1.05, -3.19); gRoom.add(door);
const doorLight = new THREE.SpotLight(0xffc98a, 0, 10, .9, .8, 1.2); doorLight.position.set(1.9, 1.6, -3.4); doorLight.target.position.set(1.0, 0, 0); gRoom.add(doorLight, doorLight.target);
// 연구원 실루엣
const fig = new THREE.Group(); gRoom.add(fig);
{
  const body = mesh(new THREE.CapsuleGeometry(.21, .7, 8, 16), M.sil); body.position.y = 1.0; fig.add(body);
  const head = mesh(new THREE.SphereGeometry(.15, 24, 16), M.sil); head.position.y = 1.62; fig.add(head);
  for (const s of [-1, 1]) { const leg = mesh(new THREE.CapsuleGeometry(.08, .55, 6, 10), M.sil); leg.position.set(s * .1, .36, 0); leg.name = 'leg' + s; fig.add(leg); }
  const arm = mesh(new THREE.CapsuleGeometry(.06, .5, 6, 10), M.sil); arm.position.set(.26, 1.08, .12); arm.rotation.x = -.9; fig.add(arm);
}
const handGear = mesh(sawRing({ N: 16, rIn: .25, rOut: .6, b: .25, tooth: .22, top: 'saw' }), new THREE.MeshStandardMaterial({ color: 0xffc060, metalness: .9, roughness: .3, emissive: 0x6a3a00 }));
handGear.scale.setScalar(.12); handGear.position.set(.3, 1.0, .42); fig.add(handGear);
const handGlow = new THREE.PointLight(0xffb040, 0, 1.5); handGlow.position.copy(handGear.position); fig.add(handGlow);

// A2. 시제품 톱니 클로즈업
const gProto = new THREE.Group(); scene.add(gProto);
const protoGear = mesh(sawRing({ N: 20, rIn: .3, rOut: .7, b: .22, tooth: .16, top: 'saw', S: 4 }), M.brass);
gProto.add(protoGear);
{
  const felt = mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1 })); felt.rotation.x = -Math.PI / 2; felt.position.y = -.12; gProto.add(felt);
  // 금속 부스러기
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    const r = .9 + rnd() * 1.2, a = rnd() * 6.28;
    const sh = mesh(new THREE.TorusGeometry(.03 + rnd() * .04, .006, 4, 10, 2 + rnd() * 3), M.brass);
    sh.position.set(r * Math.cos(a), -.11, r * Math.sin(a)); sh.rotation.set(Math.PI / 2 + rnd() * .5, rnd() * 6, rnd() * 6); gProto.add(sh);
  }
  const f = mesh(new THREE.BoxGeometry(1.6, .05, .14), M.steelDark); f.position.set(-1.1, -.07, .9); f.rotation.y = .5; gProto.add(f); // 줄(file)
}
const protoSpot = new THREE.SpotLight(0xfff1d6, 40, 8, .5, .7, 1.5); protoSpot.position.set(.5, 3, 1); protoSpot.target.position.set(0, 0, 0); protoSpot.castShadow = true; gProto.add(protoSpot, protoSpot.target);

// =====================================================================
// B. 닳은 심 / C. 엔진
// =====================================================================
function makeLead({ r = .35, len = 4, tipH = .9, worn = false }) {
  const g = new THREE.Group();
  const mat = M.lead.clone();
  if (worn) { const n = new THREE.Vector3(1, .8, 0).normalize(); mat.clippingPlanes = [new THREE.Plane(n, -n.dot(new THREE.Vector3(.12, -.1, 0)))]; mat.side = THREE.DoubleSide; }
  const body = mesh(new THREE.CylinderGeometry(r, r, len, 48), mat); body.position.y = len / 2; g.add(body);
  const tip = mesh(new THREE.ConeGeometry(r, tipH, 48), mat); tip.rotation.x = Math.PI; tip.position.y = -tipH / 2; g.add(tip);
  return g;
}
const gLead = new THREE.Group(); scene.add(gLead);
const leadWorn = makeLead({ worn: true }); gLead.add(leadWorn);
const leadSharp = makeLead({}); gLead.add(leadSharp);
const stripe = mesh(new THREE.BoxGeometry(.06, 3.6, .06), M.red); stripe.position.set(0, 2.1, .35); leadSharp.add(stripe);
// 흑연 가루
const dust = []; {
  const dm = new THREE.MeshStandardMaterial({ color: 0x55565c, roughness: .8 });
  let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const d = mesh(new THREE.IcosahedronGeometry(.008 + rnd() * .014, 0), dm); d.userData = { x: (rnd() - .5) * .8, z: (rnd() - .5) * .8, sp: .4 + rnd(), ph: rnd() }; gLead.add(d); dust.push(d); }
}
// 종이
const paper = mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: .95 })); paper.rotation.x = -Math.PI / 2; paper.position.y = -.92; gLead.add(paper);

// 엔진
const E = { N: 40, b: .16, tooth: .1 };
const travel = E.tooth;
const U0 = (2 * E.b + 3 * E.tooth) / 2, D0 = -U0;   // 상/하 고정 캠 높이
const gEng = new THREE.Group(); scene.add(gEng);
const upperCam = mesh(sawRing({ N: E.N, b: E.b, tooth: E.tooth, bot: 'rsaw', phase: 4.5 }), M.steel);
const lowerCam = mesh(sawRing({ N: E.N, b: E.b, tooth: E.tooth, top: 'rsaw' }), M.steel);
const rotGroup = new THREE.Group();
const rotator = mesh(sawRing({ N: E.N, b: E.b, tooth: E.tooth, top: 'saw', bot: 'saw' }), M.orange);
rotGroup.add(rotator);
const marker = mesh(new THREE.BoxGeometry(.08, .2, .08), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: .6 })); marker.position.set(.64, 0, 0); rotGroup.add(marker);
const clutch = mesh(new THREE.CylinderGeometry(.16, .16, 1.6, 40), M.steelDark); clutch.position.y = -.85; rotGroup.add(clutch);
const chuckJaw = mesh(new THREE.CylinderGeometry(.2, .14, .25, 40), M.steel); chuckJaw.position.y = -1.7; rotGroup.add(chuckJaw);
const engLead = mesh(new THREE.CylinderGeometry(.075, .075, 5, 32), M.lead); engLead.position.y = -.3; rotGroup.add(engLead);
const engLeadTip = mesh(new THREE.ConeGeometry(.075, .18, 32), M.lead); engLeadTip.rotation.x = Math.PI; engLeadTip.position.y = -2.89; rotGroup.add(engLeadTip);
const engStripe = mesh(new THREE.BoxGeometry(.03, 4.6, .03), M.red); engStripe.position.set(0, -.3, .075); rotGroup.add(engStripe);
gEng.add(upperCam, lowerCam, rotGroup);
// 스프링 (위에서 회전 톱니를 누름)
const springH = 1.3;
const helixCurve = new (class extends THREE.Curve { getPoint(t) { const a = t * Math.PI * 2 * 9; return new THREE.Vector3(.25 * Math.cos(a), -t * springH, .25 * Math.sin(a)); } })();
const spring = mesh(new THREE.TubeGeometry(helixCurve, 500, .028, 8), M.spring); gEng.add(spring);
const springCap = mesh(new THREE.CylinderGeometry(.33, .33, .06, 40), M.steelDark); gEng.add(springCap);
// 펜 몸통(투명)
const shell = mesh(new THREE.CylinderGeometry(.85, .85, 5.2, 64, 1, true), M.glass); shell.position.y = .5; shell.castShadow = false; gEng.add(shell);
const shellTip = mesh(new THREE.CylinderGeometry(.85, .14, 1.2, 64, 1, true), M.glass.clone()); shellTip.position.y = -2.7; shellTip.castShadow = false; gEng.add(shellTip);

function engineState(strokes) {
  // strokes: 연속값. 정수 = 뗀 상태(아래 캠 맞물림). 0.5 부근 = 누른 상태
  const k = Math.floor(strokes), fr = strokes - k;
  let rise, rot;
  if (fr < .5) { const p = sstep(seg(fr, .05, .4)); rise = p; rot = 4.5 * p; }
  else { const p = sstep(seg(fr, .55, .9)); rise = 1 - p; rot = 4.5 + 4.5 * p; }
  return { rise, psi: k * 9 + rot, pressed: fr < .5 ? seg(fr, .02, .1) : 1 - seg(fr, .52, .6), k };
}
function poseEngine(st, explode = 0) {
  const Rdn = D0 + E.b + E.tooth;
  rotGroup.position.y = Rdn + travel * st.rise;
  rotGroup.rotation.y = st.psi * D2R;
  upperCam.position.y = U0 + explode * .9;
  lowerCam.position.y = D0 - explode * .9;
  rotGroup.position.y += explode * 0;
  const top = U0 + 1.45 + explode * .9;
  const bot = rotGroup.position.y + E.b / 2 + E.tooth + .02;
  spring.position.y = top; spring.scale.y = (top - bot) / springH; springCap.position.y = top + .03;
  shell.material.opacity = .18 * (1 - explode);
  shellTip.material.opacity = .18 * (1 - explode);
  shell.position.y = .5 + explode * 2.5; shellTip.position.y = -2.7 - explode * 2.5;
}

// =====================================================================
// D. 히어로 펜 (무브랜드 제네릭 모델)
// =====================================================================
const gHero = new THREE.Group(); scene.add(gHero);
const pen = new THREE.Group(); gHero.add(pen);
{
  const add = (g, m, y) => { const o = mesh(g, m); o.position.y = y; pen.add(o); return o; };
  add(new THREE.CylinderGeometry(.36, .36, 3.4, 64), M.navy, 1.0);
  add(new THREE.CylinderGeometry(.38, .38, 1.5, 64), M.rubber, -1.45);
  for (let i = 0; i < 9; i++) add(new THREE.TorusGeometry(.38, .012, 8, 48), M.rubber, -2.1 + i * .16).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(.37, .37, .35, 64), new THREE.MeshPhysicalMaterial({ color: 0xeaf4ff, transparent: true, opacity: .35, roughness: .05 }), -.55);
  const win = add(sawRing({ N: 20, rIn: .2, rOut: .33, b: .12, tooth: .05, top: 'saw', bot: 'saw' }), M.orange, -.55); win.name = 'win';
  add(new THREE.CylinderGeometry(.36, .1, .9, 64), M.steel, -2.65);
  add(new THREE.CylinderGeometry(.03, .03, .35, 16), M.steel, -3.27);
  add(new THREE.CylinderGeometry(.012, .012, .12, 12), M.lead, -3.5);
  add(new THREE.CylinderGeometry(.33, .36, .5, 64), M.steel, 2.95);
  add(new THREE.CylinderGeometry(.22, .25, .35, 32), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: .6 }), 3.35);
  const clip = mesh(new THREE.BoxGeometry(.14, 1.8, .06), M.steel); clip.position.set(0, 2.1, .42); pen.add(clip);
  const ball = mesh(new THREE.SphereGeometry(.07, 16, 12), M.steel); ball.position.set(0, 1.25, .44); pen.add(ball);
}
const heroBg = mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x0c1220, roughness: .9 })); heroBg.position.z = -4; gHero.add(heroBg);

// ---------- overlay helpers ----------
function txt(s, x, y, { size = 60, w = 900, color = '#fff', align = 'center', stroke = 0, sc = '#000', alpha = 1, base = 'middle', shadow = 0 } = {}) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = `${w} ${size * S}px KR`; ctx.textAlign = align; ctx.textBaseline = base;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = shadow * S; }
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = stroke * S; ctx.strokeStyle = sc; ctx.strokeText(s, x * S, y * S); }
  ctx.shadowBlur = 0; ctx.fillStyle = color; ctx.fillText(s, x * S, y * S); ctx.restore();
}
function pill(x, y, w, h, color, alpha = 1) { ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect((x - w / 2) * S, (y - h / 2) * S, w * S, h * S, h / 2 * S); ctx.fill(); ctx.restore(); }
function proj(v) { const p = v.clone().project(cam); return [(p.x + 1) / 2 * 1080, (1 - p.y) / 2 * 1920]; }
function callout(wp, label, dx, dy, a, color = '#FFD400') {
  if (a <= 0) return; const [x, y] = proj(wp); const x2 = x + dx, y2 = y + dy;
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = 4 * S;
  ctx.beginPath(); ctx.moveTo(x * S, y * S); ctx.lineTo(lerp(x, x2, eout(a)) * S, lerp(y, y2, eout(a)) * S); ctx.stroke();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x * S, y * S, 9 * S, 0, 7); ctx.fill(); ctx.restore();
  const tw = ctx.measureText ? 0 : 0;
  ctx.save(); ctx.font = `900 ${44 * S}px KR`; const mw = ctx.measureText(label).width / S; ctx.restore();
  const bx = x2 + (dx > 0 ? mw / 2 + 24 : -mw / 2 - 24);
  pill(bx, y2, mw + 44, 78, 'rgba(10,12,18,.85)', a);
  txt(label, bx, y2 + 2, { size: 44, color, alpha: a });
}
const HL = /(엔진|집요함|\d[\d,]*\s?(?:년|도|획|개|만 개)?|9도|40획|300만 개|80만 개|쿠루토가|심을 돌리자!)/g;
function caption(str, a, pop) {
  const lines = str.split('\n'); const size = 64, lh = 86; const y0 = 1460 - (lines.length - 1) * lh / 2;
  ctx.save(); ctx.font = `900 ${size * S}px KR`;
  lines.forEach((ln, i) => {
    let fs = size; let wd = ctx.measureText(ln).width / S; if (wd > 990) { fs = size * 990 / wd; }
    ctx.font = `900 ${fs * S}px KR`; wd = ctx.measureText(ln).width / S;
    const parts = ln.split(HL).filter(Boolean);
    let x = 540 - wd / 2; const y = y0 + i * lh;
    const sc = lerp(.86, 1, eoutBack(pop));
    ctx.save(); ctx.translate(540 * S, y * S); ctx.scale(sc, sc); ctx.translate(-540 * S, -y * S);
    for (const p of parts) {
      const hl = HL.test(p); HL.lastIndex = 0;
      const pw = ctx.measureText(p).width / S;
      ctx.globalAlpha = a; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 12 * S; ctx.strokeStyle = '#000'; ctx.strokeText(p, x * S, y * S);
      ctx.fillStyle = hl ? '#FFD400' : '#fff'; ctx.fillText(p, x * S, y * S); x += pw;
    }
    ctx.restore();
  });
  ctx.restore();
}
function vignette(a = .55) { const g = ctx.createRadialGradient(W / 2, H / 2, H * .25, W / 2, H / 2, H * .75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
function header(part, a = 1) {
  pill(540, 150, 520, 84, 'rgba(0,0,0,.55)', a);
  txt('쿠루토가 개발 비화', 540, 152, { size: 44, color: '#fff', alpha: a });
  if (part) { pill(540, 236, 300, 56, '#FFD400', a); txt(part, 540, 238, { size: 32, color: '#111', alpha: a }); }
}
function flash(t, at, dur = .16) { const d = Math.abs(t - at); if (d < dur) { ctx.fillStyle = `rgba(255,255,255,${(1 - d / dur) * .35})`; ctx.fillRect(0, 0, W, H); } }

// ---------- camera with smoothing ----------
function setCam(pos, look, fov = 35, shake = 0, t = 0) {
  cam.position.set(pos[0] + noise(t, 1.1) * shake, pos[1] + noise(t + 9, .9) * shake, pos[2] + noise(t + 4, .7) * shake * .5);
  cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(look[0], look[1], look[2]);
}
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ---------- main render ----------
function show(g) { for (const x of [gRoom, gProto, gLead, gEng, gHero]) x.visible = x === g; }
function renderAt(t) {
  ctx.clearRect(0, 0, W, H);
  const l = id => L(id);
  const cur = T.find(x => t >= x.s && t < x.e + GAP + x.h) || (t < T[0].s ? T[0] : T[T.length - 1]);
  let part = '';
  hemi.intensity = .35; key.intensity = 2.2; rim.intensity = 1.6; scene.background = new THREE.Color(0x0b0f18);

  if (t < l('L01').s) {                                   // ── 0 후킹
    part = ''; show(gEng); scene.background = new THREE.Color(0x0b1120); hemi.intensity = .5;
    const u = seg(t, 0, l('L01').s);
    poseEngine(engineState(t * 3.2), 0);
    const ang = lerp(.2, 1.3, eio(u));
    setCam([7.4 * Math.sin(ang), lerp(1.4, .4, eio(u)), 7.4 * Math.cos(ang)], [0, lerp(.1, .9, eio(u)), 0], lerp(40, 36, eout(u)), .01 + (1 - seg(t, .14, .5)) * (t > .14 ? .12 : 0), t);
    vignette(.5);
    // 세련된 타이틀: 가운데에서 쾅 → 위로 이동
    const sl = seg(t, 0, .18), up = eio(seg(t, .95, 1.45));
    const sc = lerp(1.35, 1, eout(sl)) * lerp(1, .82, up);
    const sh = (1 - seg(t, .16, .45)) * (t > .16 ? 10 : 0);
    const cy = lerp(900, 340, up);
    ctx.fillStyle = `rgba(4,7,14,${.55 * (1 - up) * clamp(sl * 2)})`; ctx.fillRect(0, 0, W, H);
    { const g = ctx.createLinearGradient(0, 0, 0, 760 * S); g.addColorStop(0, `rgba(4,7,14,${.92 * up})`); g.addColorStop(.7, `rgba(4,7,14,${.75 * up})`); g.addColorStop(1, 'rgba(4,7,14,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 760 * S); }
    ctx.save(); ctx.translate((540 + Math.sin(t * 90) * sh) * S, (cy + Math.cos(t * 77) * sh) * S); ctx.scale(sc, sc); ctx.globalAlpha = clamp(sl * 2.5);
    // kicker
    const kw = 300 * eout(seg(t, .15, .5));
    ctx.fillStyle = '#FFD400'; ctx.fillRect(-kw / 2 * S, -150 * S, kw * S, 4 * S);
    txt('MECHANICAL PENCIL  ·  JAPAN', 0, -118, { size: 26, w: 700, color: 'rgba(255,255,255,.75)' });
    txt('샤프심 끝 하나 때문에', 0, -40, { size: 62, w: 700, color: '#fff', shadow: 24 });
    ctx.save(); ctx.font = `900 ${118 * S}px KR`; const w1 = ctx.measureText('엔진').width / S, w2 = ctx.measureText('까지 만든 일본').width / S; ctx.restore();
    const x0 = -(w1 + w2) / 2;
    txt('엔진', x0, 70, { size: 118, color: '#FFD400', align: 'left', shadow: 30 });
    txt('까지 만든 일본', x0 + w1, 70, { size: 118, color: '#fff', align: 'left', shadow: 30 });
    ctx.restore();
    const tg = eout(seg(t, 1.3, 1.6));
    txt('— 일본의 집요함 —', 540, cy + 175 * lerp(1, .82, up), { size: 36, w: 700, color: 'rgba(255,255,255,.8)', alpha: tg });
  } else if (t < l('L03').s) {                            // ── A1 회의실
    part = '① 이야기 시작'; show(gRoom); scene.background = new THREE.Color(0x050608);
    hemi.intensity = .08; key.intensity = .15; rim.intensity = .25;
    const a = l('L01').s, b = l('L03').s, u = seg(t, a, b);
    const op = eio(seg(t, l('L02').s - .2, l('L02').s + .7));
    door.scale.x = lerp(.02, 1, op); door.position.x = 1.9 - (1 - door.scale.x) * .5; doorLight.intensity = 40 * op;
    const w = eio(seg(t, l('L02').s + .3, b + .2));
    fig.position.set(lerp(1.9, .75, w), 0, lerp(-3.0, -.95, w)); fig.rotation.y = lerp(-.5, -.25, w);
    const step = (t - l('L02').s) * 6.5; const walking = w > 0 && w < 1 ? 1 : 0;
    fig.children.forEach(c => { if (c.name === 'leg1') c.rotation.x = Math.sin(step) * .45 * walking; if (c.name === 'leg-1') c.rotation.x = -Math.sin(step) * .45 * walking; });
    fig.position.y = Math.abs(Math.sin(step)) * .03 * walking;
    fig.visible = t > l('L02').s;
    handGear.rotation.y = t * 1.5; handGlow.intensity = 1.5 * op;
    const camPos = mix3([3.6, 2.4, 5.2], [2.4, 1.75, 3.3], eio(u)); const look = mix3([0, .9, 0], [.9, 1.0, -1.2], eio(u));
    setCam(camPos, look, 38, .025, t);
    vignette(.7);
    const ya = eout(seg(t, a, a + .5)) * (1 - seg(t, l('L02').s, l('L02').s + .4));
    txt('2005', 540, 640 - (1 - ya) * 40, { size: 200, color: '#FFD400', alpha: ya, stroke: 10, w: 900 });
    txt('일본 · 미쓰비시 연필 회의실', 540, 800, { size: 50, color: '#fff', alpha: ya, stroke: 10 });
  } else if (t < l('L04').s) {                            // ── A2 시제품
    part = '① 이야기 시작'; show(gProto); scene.background = new THREE.Color(0x070605);
    hemi.intensity = .1; key.intensity = .6; rim.intensity = 1.2;
    const u = seg(t, l('L03').s, l('L04').s);
    protoGear.rotation.y = t * .6;
    const ang = lerp(-.6, .4, eio(u)); const r = lerp(3.2, 2.2, eio(u));
    setCam([r * 1.4 * Math.sin(ang), lerp(2.6, 1.6, eio(u)), r * 1.4 * Math.cos(ang)], [0, 0, 0], 34, .01, t);
    vignette(.6);
    callout(new THREE.Vector3(.62, .2, 0), '직접 깎은 시제품', 140, -260, eout(seg(t, l('L03').s + .2, l('L03').s + .6)));
  } else if (t < l('L06').s) {                            // ── B 닳은 심
    part = '② 문제'; show(gLead); leadWorn.visible = true; leadSharp.visible = false;
    scene.background = new THREE.Color(0xe9e5da); hemi.intensity = .7;
    const a = l('L04').s, b = l('L06').s, u = seg(t, a, b);
    const ang = lerp(-.5, .5, eio(u));
    const r = lerp(9.5, 7.8, eio(u));
    setCam([r * Math.sin(ang), lerp(1.4, .5, eio(u)), r * Math.cos(ang)], [0, .9, 0], 30, .01, t);
    const dA = seg(t, l('L05').s + .3, b);
    dust.forEach(d => { const k = (dA * d.userData.sp + d.userData.ph) % 1; d.visible = dA > 0; d.position.set(d.userData.x * (.4 + k), -.9 + .02 + (1 - k) * .05, d.userData.z * (.4 + k)); d.rotation.set(k * 6, k * 4, 0); });
    callout(new THREE.Vector3(-.15, -.35, 0), '한쪽만 닳은 심 끝', -120, -320, eout(seg(t, a + .4, a + .9)), '#ff3355');
    if (t > l('L05').s) {                                 // 굵어지는 선 그래픽
      const p = seg(t, l('L05').s + .1, l('L05').e - .2);
      pill(540, 430, 920, 300, 'rgba(255,255,255,.95)', eout(seg(t, l('L05').s, l('L05').s + .3)));
      ctx.save(); ctx.lineCap = 'round';
      const n = 60; for (let i = 0; i < n * p; i++) {
        const x1 = 140 + i / n * 800, x2 = 140 + (i + 1) / n * 800;
        const y1 = 430 + Math.sin(i / n * 18) * 50, y2 = 430 + Math.sin((i + 1) / n * 18) * 50;
        ctx.strokeStyle = `rgb(${lerp(70, 40, i / n)},${lerp(70, 40, i / n)},${lerp(80, 45, i / n)})`; ctx.lineWidth = lerp(5, 30, i / n) * S;
        ctx.beginPath(); ctx.moveTo(x1 * S, y1 * S); ctx.lineTo(x2 * S, y2 * S); ctx.stroke();
      }
      ctx.restore();
      txt('얇게', 170, 330, { size: 36, color: '#2a7', alpha: p > .05 ? 1 : 0 });
      txt('뚱뚱하게', 880, 330, { size: 36, color: '#e23', alpha: p > .8 ? 1 : 0 });
    }
    vignette(.25);
  } else if (t < l('L07').s) {                            // ── C1 심을 돌리자
    part = '③ 해설'; show(gLead); leadWorn.visible = false; leadSharp.visible = true;
    dust.forEach(d => d.visible = false);
    scene.background = new THREE.Color(0x0d1424); hemi.intensity = .5;
    const u = seg(t, l('L06').s, l('L07').s);
    leadSharp.rotation.y = eio(u) * Math.PI * 4;
    setCam([0, lerp(1.2, .6, eio(u)), lerp(4.2, 3.3, eio(u))], [0, .4, 0], 32, .01, t);
    const pa = eoutBack(seg(t, l('L06').s + 1.2, l('L06').s + 1.6));
    ctx.save(); ctx.translate(540 * S, 560 * S); ctx.scale(pa, pa); txt('심을 돌리자!', 0, 0, { size: 120, color: '#FFD400', stroke: 14 }); ctx.restore();
    // 회전 화살표
    const ra = seg(t, l('L06').s + 1.2, l('L06').s + 1.5);
    if (ra > 0) { ctx.save(); ctx.globalAlpha = ra; ctx.strokeStyle = '#FFD400'; ctx.lineWidth = 12 * S; ctx.lineCap = 'round';
      const st = t * 3; ctx.beginPath(); ctx.ellipse(540 * S, 1000 * S, 260 * S, 70 * S, 0, st, st + 4.4); ctx.stroke();
      const ex = 540 + 260 * Math.cos(st + 4.4), ey = 1000 + 70 * Math.sin(st + 4.4);
      ctx.fillStyle = '#FFD400'; ctx.beginPath(); ctx.arc(ex * S, ey * S, 18 * S, 0, 7); ctx.fill(); ctx.restore(); }
    vignette(.5);
  } else if (t < l('L11').s) {                            // ── C2 엔진
    part = '③ 해설'; show(gEng); scene.background = new THREE.Color(0x0b1120); hemi.intensity = .45;
    const a7 = l('L07').s, a8 = l('L08').s, a9 = l('L09').s, a10 = l('L10').s, b = l('L11').s;
    // 분해: L07 동안 펼치고, L08 초반에 다시 조립
    const ex = eio(seg(t, a7, a7 + .9)) * (1 - eio(seg(t, a8 + .1, a8 + .9)));
    let strokes = 0;
    if (t >= a8 + .9) strokes = Math.min(4, (t - a8 - .9) / 0.95);             // 천천히 누름/뗌
    if (t >= a9) { const p = seg(t, a9, a10 - .1); strokes = 4 + 36 * (p * p * (3 - 2 * p)); }   // 40획까지 가속
    if (t >= a10) strokes = 40;
    const st = engineState(strokes);
    poseEngine(st, ex);
    gEng.rotation.y = 0;
    // 카메라
    let pos, look, fov = 32;
    if (t < a9) { const u = seg(t, a7, a9); pos = mix3([4.6, 1.8, 7.4], [3.4, 1.0, 5.4], eio(u)); look = [0, lerp(.3, .1, eio(u)), 0]; }
    else if (t < a10) { const u = seg(t, a9, a10); const ang = lerp(.55, 1.6, eio(u)); pos = [6.2 * Math.sin(ang), lerp(1.6, 3.0, eio(u)), 6.2 * Math.cos(ang)]; look = [0, -.4, 0]; }
    else { const u = seg(t, a10, b); pos = mix3([.0, -2.2, 2.4], [0, -2.7, 1.5], eio(u)); look = [0, -2.9, 0]; fov = 30; }
    setCam(pos, look, fov, .006, t);
    vignette(.5);
    // 라벨
    const la = eout(seg(t, a7 + .5, a7 + .9)) * (1 - seg(t, a8, a8 + .3));
    callout(new THREE.Vector3(.62, upperCam.position.y, 0), '고정 톱니 (위)', 140, -60, la);
    callout(new THREE.Vector3(.62, rotGroup.position.y, 0), '회전 톱니', 140, 0, la, '#ff8a3a');
    callout(new THREE.Vector3(.62, lowerCam.position.y, 0), '고정 톱니 (아래)', 140, 60, la);
    if (t >= a8 + .9 && t < a9) {
      const pr = st.pressed;
      pill(540, 1290, 560, 110, pr > .5 ? 'rgba(40,200,120,.92)' : 'rgba(60,120,255,.92)', 1);
      txt(pr > .5 ? '누름 ▲  +4.5°' : '뗌 ▼  +4.5°', 540, 1292, { size: 56, color: '#fff' });
      callout(new THREE.Vector3(.0, .9, 0), '스프링', -160, -120, eout(seg(t, a8 + .9, a8 + 1.3)), '#9fd0ff');
    }
    if (t >= a9 && t < a10) {                             // 카운터
      const deg = Math.min(360, st.psi), k = Math.min(40, Math.round(strokes));
      ctx.save(); ctx.fillStyle = 'rgba(6,10,20,.78)'; ctx.beginPath(); ctx.arc(540 * S, 520 * S, 205 * S, 0, 7); ctx.fill(); ctx.lineWidth = 22 * S; ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.arc(540 * S, 520 * S, 170 * S, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#FFD400'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(540 * S, 520 * S, 170 * S, -Math.PI / 2, -Math.PI / 2 + deg * D2R); ctx.stroke(); ctx.restore();
      txt(`${Math.round(deg)}°`, 540, 505, { size: 96, color: '#fff' });
      txt(`${k}획`, 540, 590, { size: 44, color: '#FFD400' });
      txt('1획 = 9°', 540, 790 + 0 * 0, { size: 50, color: '#fff', stroke: 10 });
    }
    if (t >= a10) { const a = eout(seg(t, a10 + .2, a10 + .6)); callout(new THREE.Vector3(0, -2.98, 0), '늘 뾰족!', 150, -200, a); }
  } else if (t < l('L12').s) {                            // ── D1 출시 히어로
    part = '④ 결말'; show(gHero); hemi.intensity = .4; scene.background = new THREE.Color(0x0c1220);
    const u = seg(t, l('L11').s, l('L12').s);
    pen.rotation.set(0, eio(u) * Math.PI * .9 - .6, lerp(-.5, -.35, eio(u)));
    pen.position.set(0, lerp(-.3, 0, eio(u)), 0);
    pen.getObjectByName('win').rotation.y = t * 2;
    setCam([0, 0, lerp(13, 10.5, eio(u))], [0, 0, 0], 32, .02, t);
    vignette(.6);
    const a = eout(seg(t, l('L11').s, l('L11').s + .5));
    txt('2008', 540, 440, { size: 170, color: '#FFD400', alpha: a, stroke: 10 });
    txt('쿠루토가 출시', 540, 580, { size: 64, color: '#fff', alpha: eout(seg(t, l('L11').s + .8, l('L11').s + 1.2)), stroke: 10 });
  } else if (t < l('L14').s) {                            // ── D2 판매량
    part = '④ 결말'; show(gHero); scene.background = new THREE.Color(0x0c1220);
    pen.rotation.set(0, t * .5, -.35); pen.position.set(2.2, 0, -3); pen.getObjectByName('win').rotation.y = t * 2;
    setCam([0, 0, 11], [0, 0, 0], 32, .02, t);
    ctx.fillStyle = 'rgba(8,12,22,.72)'; ctx.fillRect(0, 0, W, H);
    const base = 1250, maxH = 760;
    const g1 = eoutBack(seg(t, l('L12').s + .1, l('L12').s + .7)), g2 = eout(seg(t, l('L13').s + .05, l('L13').s + 1.0));
    const bar = (x, v, c, lab, grow) => {
      const h = maxH * v / 300 * grow;
      ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect((x - 120) * S, (base - h) * S, 240 * S, h * S, [18 * S, 18 * S, 0, 0]); ctx.fill();
      txt(lab, x, base + 60, { size: 46, color: '#cfd6e4' });
    };
    bar(330, 80, '#5b6b8a', '목표', g1);
    if (g1 > 0) txt(`${Math.round(80 * clamp(g1))}만 개`, 330, base - maxH * 80 / 300 * g1 - 60, { size: 58, color: '#fff' });
    bar(750, 300, '#FFD400', '실제 판매', g2);
    if (g2 > 0) txt(`${Math.round(300 * g2)}만 개`, 750, base - maxH * g2 - 60, { size: 72, color: '#FFD400', stroke: 8 });
    const bA = eoutBack(seg(t, l('L13').s + 1.0, l('L13').s + 1.3));
    if (bA > 0) { ctx.save(); ctx.translate(540 * S, 330 * S); ctx.rotate(-.06); ctx.scale(bA, bA); pill(0, 0, 420, 120, '#ff3355'); txt('약 3.75배!', 0, 3, { size: 70, color: '#fff' }); ctx.restore(); }
    txt('첫해 판매량', 540, base + 150, { size: 40, color: '#8a93a6' });
  } else {                                                // ── D3 엔딩
    part = '④ 결말'; show(gHero); scene.background = new THREE.Color(0x0c1220);
    const u = seg(t, l('L14').s, TOTAL);
    pen.rotation.set(-.15, lerp(-.4, .3, eio(u)), -.25); pen.position.set(0, 0, 0); pen.getObjectByName('win').rotation.y = t * 2;
    gHero.updateMatrixWorld(true);
    const tip = new THREE.Vector3(0, -3.5, 0).applyMatrix4(pen.matrixWorld);
    setCam(mix3([0, -1.0, 9], [.4, -3.0, 2.2], eio(u)), mix3([0, -.5, 0], [tip.x, tip.y, tip.z], eio(u)), 32, .01, t);
    vignette(.6);
  }

  const clipLine = T.find(x => CLIPS[x.id] && t >= x.s - .03 && t < x.e + GAP + x.h + (x.id === 'L14' ? 9 : 0));
  if (OVONLY) { ctx.clearRect(0, 0, W, H); if (clipLine) txt('영상: 三菱鉛筆 공식 YouTube', 1040, 1188, { size: 26, w: 700, color: 'rgba(255,255,255,.85)', align: 'right', stroke: 6 }); }
  if (part) header(part);
  if (t >= l('L15').s - .05) {                            // CTA
    const ca = eoutBack(seg(t, l('L15').s - .05, l('L15').s + .3));
    ctx.save(); ctx.translate(540 * S, 1270 * S); ctx.scale(ca, ca); pill(0, 0, 620, 104, '#e0102e'); txt('고정 댓글 확인 ▼', 0, 3, { size: 52, color: '#fff' }); ctx.restore();
  }
  // 자막
  if (cur.id !== 'L00' && t >= cur.s - .05 && t < cur.e + GAP + cur.h) caption(cur.cap, 1, seg(t, cur.s - .05, cur.s + .15));
  // 컷 플래시
  if (t < .4) { const f = t < .16 ? 0 : 1 - seg(t, .16, .4); ctx.fillStyle = `rgba(255,255,255,${f * .3})`; ctx.fillRect(0, 0, W, H); }
  for (const id of ['L01', 'L03', 'L04', 'L06', 'L07', 'L11', 'L12', 'L14']) flash(t, l(id).s);
  if (!OVONLY) renderer.render(scene, cam);
}
// 실사 구간·효과음 이벤트 목록
function events() {
  const ev = [], l = id => L(id);
  ev.push({ t: 0.14, s: 'boom', g: -3, cut: 1.2 }); ev.push({ t: 0.95, s: 'whoosh1', g: -14 }); ev.push({ t: 0.0, s: 'whoosh1', g: -10 }); ev.push({ t: .7, s: 'click1', g: -6, cut: .35 });
  for (const id of ['L01', 'L03', 'L04', 'L06', 'L07', 'L11', 'L12', 'L14']) ev.push({ t: l(id).s - .12, s: id === 'L07' ? 'whoosh2' : 'whoosh1', g: -10 });
  ev.push({ t: l('L02').s - .1, s: 'boom', g: -16, cut: 1.2 });           // 문 열림
  ev.push({ t: l('L03').s + .25, s: 'pop', g: -12 });                     // 시제품 라벨
  ev.push({ t: l('L05').s + .1, s: 'pencil', g: -8 });                    // 사각사각
  ev.push({ t: l('L06').s + 1.2, s: 'pop', g: -8 });                      // 심을 돌리자
  // 엔진 클릭: strokes(t) 재현
  const a8 = l('L08').s, a9 = l('L09').s, a10 = l('L10').s;
  const strokesAt = t => { let s = 0; if (t >= a8 + .9) s = Math.min(4, (t - a8 - .9) / .95); if (t >= a9) { const p = seg(t, a9, a10 - .1); s = 4 + 36 * (p * p * (3 - 2 * p)); } if (t >= a10) s = 40; return s; };
  let prev = 0;
  for (let t = a8; t < a10; t += 1 / 240) { const s = strokesAt(t); for (const m of [.4, .9]) { if (Math.floor(prev - m) < Math.floor(s - m)) ev.push({ t, s: t < a9 ? 'click1' : 'click2', g: t < a9 ? -6 : -14, cut: t < a9 ? .35 : .12 }); } prev = s; }
  ev.push({ t: a10 + .2, s: 'pop', g: -10 });
  ev.push({ t: l('L11').s, s: 'boom', g: -12, cut: 1.5 });
  ev.push({ t: l('L12').s + .1, s: 'pop', g: -12 });
  ev.push({ t: l('L13').s + 1.0, s: 'boom', g: -9, cut: 2.0 });
  const clips = T.filter(x => CLIPS[x.id]).map(x => ({ slot: CLIPS[x.id], s: +(x.s - .03).toFixed(3), e: +(x.id === 'L14' ? TOTAL : x.e + GAP + x.h).toFixed(3) }));
  return { total: TOTAL, lines: T.map(x => ({ id: x.id, s: +x.s.toFixed(3), e: +x.e.toFixed(3) })), clips, sfx: ev.map(e => ({ ...e, t: +e.t.toFixed(3) })) };
}
window.events = events;

window.setup = setup; window.renderAt = renderAt;
window.ready = (async () => {
  await Promise.all([document.fonts.load('900 60px KR', '가나다0'), document.fonts.load('700 60px KR', '가')]);
  setup(window.DUR || null);
  if (OVONLY) { glc.style.display = 'none'; document.body.style.background = 'transparent'; document.documentElement.style.background = 'transparent'; }
  renderAt(0);
  return TOTAL;
})();
