import * as THREE from 'three';
import { ENVS } from './envs.js';
import { makeControls, makeKeyboard, makeReticle } from './ui.js';

// ---------- Ajustes (perfil del visor) ----------
const DEFAULTS = {
  ipd: 62,          // distancia entre centros de lentes, mm
  lensDist: 39,     // lente a pantalla, mm
  k1: 0.22,
  k2: 0.24,
  vOffset: 0,       // desplazamiento vertical del centro de lentes, mm (+ arriba)
  fov: 50,          // medio campo de visión máximo, grados
  mmPerPx: 0,       // 0 = autodetectar
  screenSize: 1,    // multiplicador del tamaño de la pantalla de cine
  videoMode: '2d',  // 2d | sbs | tb
  env: 'cabana',    // cabana | cine | vacio
  dwell: 1.2,       // segundos mirando un botón para pulsarlo (0 = apagado)
};
const KEY = 'cine-gearvr-ajustes-v1';
const S = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function autoMmPerPx() {
  // iPhone 15 Pro Max / 16 Plus / etc.: 460 ppi, DPR 3 → 3/460 pulgadas por px CSS
  const long = Math.max(screen.width, screen.height);
  const table = { 932: 460, 926: 458, 956: 460, 852: 460, 844: 460, 874: 460, 896: 414, 812: 458, 667: 326, 736: 401 };
  const ppi = table[long] || 460;
  return (devicePixelRatio / ppi) * 25.4;
}
const mmPerPx = () => S.mmPerPx > 0 ? S.mmPerPx : autoMmPerPx();

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const menu = $('menu'), canvas = $('c'), hud = $('hud');
const video = document.createElement('video');
video.playsInline = true;
video.setAttribute('playsinline', '');
video.setAttribute('webkit-playsinline', '');
video.crossOrigin = 'anonymous';
video.loop = false;

// ---------- Escena ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.autoClear = false;

const scene = new THREE.Scene();
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
videoTex.minFilter = THREE.LinearFilter;
videoTex.magFilter = THREE.LinearFilter;

// Material de pantalla con soporte 2D / SBS / TB (por ojo)
const screenMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: videoTex }, eye: { value: 0 }, mode: { value: 0 }, hasVideo: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: `
    uniform sampler2D map; uniform float eye; uniform int mode; uniform float hasVideo; varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      if(mode==1){ uv.x = uv.x*0.5 + eye*0.5; }
      else if(mode==2){ uv.y = uv.y*0.5 + (1.0-eye)*0.5; }
      vec3 c = hasVideo>0.5 ? texture2D(map, uv).rgb : vec3(0.08,0.09,0.12);
      gl_FragColor = vec4(c,1.0);
      #include <colorspace_fragment>
    }`,
});
const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenMat);
scene.add(screenMesh);

// Ambiente (cabaña, cine, vacío)
let env = null;
function setEnv(name) {
  if (env) { scene.remove(env.group); env.group.traverse((o) => { o.geometry?.dispose(); }); }
  env = (ENVS[name] || ENVS.cabana)();
  scene.add(env.group);
  scene.background = new THREE.Color(env.background);
  scene.fog = env.fog ? new THREE.Fog(env.background, env.fog[0], env.fog[1]) : null;
  layoutScreen();
}

function layoutScreen() {
  if (!env) return;
  const aspect = video.videoWidth && video.videoHeight
    ? (S.videoMode === 'sbs' ? video.videoWidth / 2 / video.videoHeight
      : S.videoMode === 'tb' ? video.videoWidth / (video.videoHeight / 2)
      : video.videoWidth / video.videoHeight)
    : 16 / 9;
  const sc = env.screen;
  const w = sc.width * S.screenSize, h = w / aspect;
  screenMesh.scale.set(w, h, 1);
  screenMesh.position.set(sc.x, sc.y, sc.z);
  env.frame?.(w, h, sc.x, sc.y, sc.z);
}
setEnv(S.env);

// ---------- Cámaras estéreo ----------
const head = new THREE.Object3D(); scene.add(head);
const eyeCams = [0, 1].map(() => new THREE.PerspectiveCamera(90, 1, 0.05, 100));
eyeCams.forEach((c) => head.add(c));
let eyeRT = null, rtSize = 0;

// ---------- Pase de distorsión ----------
const distMat = new THREE.ShaderMaterial({
  uniforms: {
    tex: { value: null }, k1: { value: S.k1 }, k2: { value: S.k2 },
    lensCenterPx: { value: new THREE.Vector2() }, pxToTan: { value: 1 }, maxTan: { value: 1 },
    halfMin: { value: 0 }, halfMax: { value: 1 },
  },
  vertexShader: `void main(){ gl_Position=vec4(position.xy,0.0,1.0);} `,
  fragmentShader: `
    uniform sampler2D tex; uniform float k1,k2,pxToTan,maxTan,halfMin,halfMax; uniform vec2 lensCenterPx;
    void main(){
      vec2 p = (gl_FragCoord.xy - lensCenterPx) * pxToTan;   // tangente en la pantalla (distorsionada)
      vec2 q = p;
      for(int i=0;i<6;i++){ float r2=dot(q,q); q = p/(1.0+k1*r2+k2*r2*r2); } // inversa iterativa
      vec2 uv = q/maxTan*0.5+0.5;
      if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0)))){ gl_FragColor=vec4(0,0,0,1); return; }
      gl_FragColor = texture2D(tex, uv);
    }`,
  depthTest: false, depthWrite: false,
});
const quadScene = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), distMat); quad.frustumCulled = false;
quadScene.add(quad);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  const size = Math.min(2048, Math.round(Math.max(innerWidth, innerHeight) * renderer.getPixelRatio() * 0.6));
  if (size !== rtSize) {
    eyeRT?.dispose();
    eyeRT = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    eyeRT.texture.colorSpace = THREE.SRGBColorSpace;
    rtSize = size;
  }
}
addEventListener('resize', resize);

// ---------- Orientación del teléfono ----------
let orient = null;
const zee = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const euler = new THREE.Euler();
const qTmp = new THREE.Quaternion();
const yawOffset = new THREE.Quaternion();
let recenterPending = true;
addEventListener('deviceorientation', (e) => { if (e.alpha !== null) orient = e; });
function screenAngle() {
  const a = screen.orientation?.angle ?? window.orientation ?? 0;
  return THREE.MathUtils.degToRad(a);
}
function updateHead() {
  if (!orient) return;
  const D = THREE.MathUtils.degToRad;
  euler.set(D(orient.beta), D(orient.alpha), -D(orient.gamma), 'YXZ');
  qTmp.setFromEuler(euler);
  qTmp.multiply(q1);
  qTmp.multiply(new THREE.Quaternion().setFromAxisAngle(zee, -screenAngle()));
  if (recenterPending) {
    const e2 = new THREE.Euler().setFromQuaternion(qTmp, 'YXZ');
    yawOffset.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -e2.y);
    recenterPending = false;
  }
  head.quaternion.copy(yawOffset).multiply(qTmp);
}
const recenter = () => { recenterPending = true; flash('Centrado'); };

// ---------- Render ----------
function renderEye(i, W, H) {
  const pr = renderer.getPixelRatio();
  const mm = mmPerPx() / pr;              // mm por píxel de dispositivo del canvas
  const ipdPx = S.ipd / mm;
  const cx = W / 2 + (i === 0 ? -ipdPx / 2 : ipdPx / 2);
  const cy = H / 2 + S.vOffset / mm;
  const maxTan = Math.tan(THREE.MathUtils.degToRad(S.fov));

  // vista del ojo
  const cam = eyeCams[i];
  cam.position.set((i === 0 ? -1 : 1) * S.ipd / 2000, 0, 0);
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(maxTan));
  cam.aspect = 1; cam.updateProjectionMatrix();
  screenMat.uniforms.eye.value = i;
  renderer.setRenderTarget(eyeRT);
  renderer.clear();
  renderer.render(scene, cam);

  // distorsión a su mitad de pantalla
  renderer.setRenderTarget(null);
  const x0 = i === 0 ? 0 : W / 2;
  renderer.setScissorTest(true);
  renderer.setScissor(x0 / pr, 0, W / 2 / pr, H / pr);
  renderer.setViewport(0, 0, W / pr, H / pr);
  Object.assign(distMat.uniforms, {});
  distMat.uniforms.tex.value = eyeRT.texture;
  distMat.uniforms.k1.value = S.k1; distMat.uniforms.k2.value = S.k2;
  distMat.uniforms.lensCenterPx.value.set(cx, cy);
  distMat.uniforms.pxToTan.value = mm / S.lensDist;
  distMat.uniforms.maxTan.value = maxTan;
  renderer.render(quadScene, quadCam);
  renderer.setScissorTest(false);
}

let running = false;
function frame() {
  if (!running) return;
  requestAnimationFrame(frame);
  updateHead();
  env.update(performance.now() / 1000, !video.paused);
  updateGaze(performance.now());
  screenMat.uniforms.mode.value = { '2d': 0, sbs: 1, tb: 2 }[S.videoMode];
  const W = canvas.width, H = canvas.height;
  renderer.setRenderTarget(null);
  renderer.setViewport(0, 0, W / renderer.getPixelRatio(), H / renderer.getPixelRatio());
  renderer.clear();
  renderEye(0, W, H);
  renderEye(1, W, H);
  updateHud();
}

// ---------- HUD (dentro del visor, en ambos ojos) ----------
let flashMsg = '', flashUntil = 0;
function flash(m) { flashMsg = m; flashUntil = performance.now() + 1500; }
function fmt(t) { if (!isFinite(t)) return '--:--'; t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); }
function updateHud() {
  const now = performance.now();
  const show = now < flashUntil || video.paused;
  hud.style.opacity = show ? 1 : 0;
  const txt = now < flashUntil ? flashMsg : (video.paused ? '⏸ ' + fmt(video.currentTime) + ' / ' + fmt(video.duration) : '');
  if (hud.dataset.t !== txt) { hud.dataset.t = txt; hud.querySelectorAll('span').forEach((s) => s.textContent = txt); }
  // posicionar un texto bajo cada lente
  const mm = mmPerPx();
  const spans = hud.querySelectorAll('span');
  const ipdCss = S.ipd / mm;
  spans[0].style.left = (innerWidth / 2 - ipdCss / 2) + 'px';
  spans[1].style.left = (innerWidth / 2 + ipdCss / 2) + 'px';
}

// ---------- Controles: touchpad del visor (llega como clics del puntero) ----------
let lastTap = 0, tapTimer = null;
canvas.addEventListener('click', () => {
  showControlsUntil = performance.now() + 4000;
  if (gazeHit) { activate(gazeHit); return; }
  const now = performance.now();
  if (now - lastTap < 350) { clearTimeout(tapTimer); recenter(); lastTap = 0; return; }
  lastTap = now;
  tapTimer = setTimeout(togglePlay, 360);
});
function togglePlay() {
  if (!video.src) return;
  if (video.paused) { video.play(); flash('▶'); } else { video.pause(); }
}
// Arrastre horizontal del puntero = adelantar/atrasar
let dragX = null, dragT = 0;
canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; dragT = video.currentTime; });
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null || !(e.buttons & 1)) return;
  const dx = e.clientX - dragX;
  if (Math.abs(dx) > 40 && isFinite(video.duration)) {
    const t = Math.max(0, Math.min(video.duration, dragT + dx * 0.5));
    video.currentTime = t; flash((dx > 0 ? '⏩ ' : '⏪ ') + fmt(t));
    lastTap = 0; clearTimeout(tapTimer);
  }
});
canvas.addEventListener('pointerup', () => { dragX = null; });
addEventListener('keydown', (e) => {
  if (!running) return;
  if (keyboardOpen) return;
  if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') exitCinema();
  else if (e.key === ' ' || e.key === 'Enter') togglePlay();
  else if (e.key === 'ArrowRight') video.currentTime += 10;
  else if (e.key === 'ArrowLeft') video.currentTime -= 10;
  else if (e.key === 'c') recenter();
});


// ---------- Mirar para pulsar (gaze + dwell) ----------
const ENV_ORDER = ['cabana', 'cine', 'vacio'];
const ENV_NAMES = { cabana: 'Cabaña', cine: 'Sala de cine', vacio: 'Vacío' };
let showControlsUntil = 0, keyboardOpen = false;
const controls = makeControls({
  isPlaying: () => !video.paused,
  toggle: togglePlay,
  back10: () => { video.currentTime = Math.max(0, video.currentTime - 10); },
  fwd10: () => { video.currentTime = Math.min(video.duration || 0, video.currentTime + 10); },
  recenter: () => recenter(),
  smaller: () => { S.screenSize = Math.max(0.4, +(S.screenSize - 0.1).toFixed(2)); save(); layoutScreen(); },
  bigger: () => { S.screenSize = Math.min(3, +(S.screenSize + 0.1).toFixed(2)); save(); layoutScreen(); },
  nextEnv: () => { S.env = ENV_ORDER[(ENV_ORDER.indexOf(S.env) + 1) % ENV_ORDER.length]; save(); setEnv(S.env); $('env').value = S.env; flash(ENV_NAMES[S.env]); },
  keyboard: () => { keyboardOpen = true; },
  exit: () => exitCinema(),
  time: () => ({ frac: video.duration ? video.currentTime / video.duration : 0, text: fmt(video.currentTime) + ' / ' + fmt(video.duration) }),
});
controls.mesh.position.set(0, -0.62, -1.8);
controls.mesh.rotation.x = -0.28;
scene.add(controls.mesh);

const keyboard = makeKeyboard({
  onEnter: (text) => {
    let url = text.trim(); if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    keyboardOpen = false;
    video.crossOrigin = 'anonymous'; video.src = url; currentName = url;
    video.play().catch(() => flash('Toca para reproducir'));
    flash('Cargando…');
  },
  onClose: () => { keyboardOpen = false; },
});
keyboard.mesh.position.set(0, -0.15, -1.9);
keyboard.mesh.rotation.x = -0.08;
scene.add(keyboard.mesh);

const reticle = makeReticle();
scene.add(reticle);
const raycaster = new THREE.Raycaster();
const gazeDir = new THREE.Vector3();
let gazeHit = null, gazeStart = 0, lastTimeDraw = 0;

function activate(hit) {
  hit.fn?.();
  hit.panel.dirty = true; controls.dirty = true;
  gazeStart = performance.now() + 400; // pausa antes de poder repetir
  showControlsUntil = performance.now() + 4000;
}

function updateGaze(now) {
  gazeDir.set(0, 0, -1).applyQuaternion(head.quaternion);
  const lookingDown = gazeDir.y < -0.12;
  controls.mesh.visible = !keyboardOpen && (video.paused || !video.src || lookingDown || now < showControlsUntil);
  keyboard.mesh.visible = keyboardOpen;
  const panels = [controls, keyboard].filter((p) => p.mesh.visible);
  raycaster.set(head.position, gazeDir);
  const hits = raycaster.intersectObjects(panels.map((p) => p.mesh), false);
  let hitBtn = null, dist = 3;
  if (hits.length) {
    const h = hits[0]; dist = h.distance;
    const panel = h.object.userData.panel;
    const b = panel.buttonAt(h.uv);
    if (b) hitBtn = { ...b, panel, ref: b };
    panels.forEach((p) => p.setHover(p === panel ? b : null));
  } else panels.forEach((p) => p.setHover(null));

  if ((hitBtn && hitBtn.ref) !== (gazeHit && gazeHit.ref)) { gazeHit = hitBtn; gazeStart = now; }
  let progress = 0;
  if (gazeHit && S.dwell > 0) {
    progress = Math.max(0, (now - gazeStart) / (S.dwell * 1000));
    if (progress >= 1) { activate(gazeHit); progress = 0; }
  }
  reticle.visible = panels.length > 0;
  reticle.position.copy(gazeDir).multiplyScalar(dist - 0.02);
  reticle.quaternion.copy(head.quaternion);
  const sz = 0.035 * dist; reticle.scale.set(sz, sz, sz);
  reticle.material.uniforms.progress.value = Math.min(progress, 1);
  reticle.material.uniforms.hot.value = gazeHit ? 1 : 0;

  if (now - lastTimeDraw > 500) { controls.dirty = true; lastTimeDraw = now; }
  controls.redraw(); keyboard.redraw();
}

// ---------- Menú ----------
function bindSetting(id, key, parse = parseFloat) {
  const el = $(id); if (!el) return;
  el.value = S[key];
  const out = $(id + '-v'); if (out) out.textContent = el.value;
  el.addEventListener('input', () => { S[key] = parse(el.value); if (out) out.textContent = el.value; save(); layoutScreen(); });
}
bindSetting('ipd', 'ipd'); bindSetting('lensDist', 'lensDist'); bindSetting('k1', 'k1'); bindSetting('k2', 'k2');
bindSetting('vOffset', 'vOffset'); bindSetting('fov', 'fov'); bindSetting('screenSize', 'screenSize');
bindSetting('videoMode', 'videoMode', String);
bindSetting('env', 'env', String);
bindSetting('dwell', 'dwell');
$('env').addEventListener('change', () => setEnv(S.env));
$('reset').addEventListener('click', () => { Object.assign(S, DEFAULTS); save(); location.reload(); });

let currentName = '';
$('file').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('crossorigin');
  video.src = URL.createObjectURL(f);
  currentName = f.name;
  $('chosen').textContent = '🎬 ' + f.name;
  $('go').disabled = false;
});


video.addEventListener('loadedmetadata', layoutScreen);
video.addEventListener('playing', () => { screenMat.uniforms.hasVideo.value = 1; });
video.addEventListener('error', () => { flash('No se pudo reproducir este video'); });

async function enterCinema() {
  const url = $('url').value.trim();
  if (url && !currentName) { video.crossOrigin = 'anonymous'; video.src = url; currentName = url; }
  // iOS exige que play() y el permiso de movimiento salgan del mismo toque, sin esperas antes
  const playP = video.src ? video.play().catch(() => { }) : Promise.resolve();
  let permP = Promise.resolve('granted');
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    permP = DeviceOrientationEvent.requestPermission().catch((err) => 'error: ' + err.message);
  }
  const p = await permP; await playP;
  if (p !== 'granted') alertMsg('Sin permiso de movimiento (' + p + '): la pantalla no seguirá tu cabeza.');
  menu.hidden = true; canvas.hidden = false; hud.hidden = false;
  document.body.classList.add('vr');
  try { await screen.orientation?.lock?.('landscape'); } catch { }
  try { await document.documentElement.requestFullscreen?.(); } catch { }
  resize(); recenter();
  running = true; frame();
}
function exitCinema() {
  running = false; video.pause();
  menu.hidden = false; canvas.hidden = true; hud.hidden = true;
  document.body.classList.remove('vr');
  if (document.fullscreenElement) document.exitFullscreen?.();
}
function alertMsg(m) { $('msg').textContent = m; }
$('go').addEventListener('click', enterCinema);
$('back').addEventListener('click', exitCinema);

// Aviso si no está en modo app (pantalla completa)
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!standalone && /iPhone|iPad/.test(navigator.userAgent)) $('a2hs').hidden = false;

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

// Para pruebas
window.__cine = { S, video, enterCinema, exitCinema, renderer, head, recenter, openKeyboard: () => { keyboardOpen = true; } };
