import * as THREE from 'three';

// Texturas procedurales (sin archivos externos)
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);

function woodPlanks(base, plankH = 32) {
  return (g, w, h) => {
    for (let y = 0; y < h; y += plankH) {
      const l = rnd(-12, 12);
      g.fillStyle = `hsl(${base[0]}, ${base[1]}%, ${base[2] + l * 0.5}%)`;
      g.fillRect(0, y, w, plankH);
      for (let i = 0; i < 14; i++) {
        g.strokeStyle = `hsla(${base[0]}, ${base[1]}%, ${base[2] - 8}%, ${rnd(0.1, 0.35)})`;
        g.lineWidth = rnd(0.5, 2);
        g.beginPath(); const yy = y + rnd(2, plankH - 2); g.moveTo(0, yy);
        g.bezierCurveTo(w * 0.3, yy + rnd(-4, 4), w * 0.6, yy + rnd(-4, 4), w, yy + rnd(-3, 3)); g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, y, w, 2);
      const seam = rnd(0, w); g.fillRect(seam, y, 2, plankH);
    }
  };
}
function stones(g, w, h) {
  g.fillStyle = '#3a3633'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = rnd(0, w), y = rnd(0, h), r = rnd(10, 26), l = rnd(30, 55);
    g.fillStyle = `hsl(30, ${rnd(3, 12)}%, ${l}%)`;
    g.beginPath(); g.ellipse(x, y, r, r * rnd(0.6, 0.9), rnd(0, 3), 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2; g.stroke();
  }
}
function fabric(color) {
  return (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0, 0.04)})`; g.fillRect(rnd(0, w), rnd(0, h), 1, 1); }
  };
}

// ---------- Sala de cine ----------
export function buildCinema() {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: 0x15151b }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2; group.add(floor);
  const seatMat = new THREE.MeshLambertMaterial({ color: 0x4a1016 });
  const seatGeo = new THREE.BoxGeometry(0.55, 0.9, 0.5);
  for (let row = 1; row <= 3; row++) for (let i = -6; i <= 6; i++) {
    if (row === 1 && Math.abs(i) < 1) continue;
    const s = new THREE.Mesh(seatGeo, seatMat);
    s.position.set(i * 0.65, -1.2 + 0.45 - row * 0.25, -row * 1.1 + 0.6);
    group.add(s);
  }
  group.add(new THREE.AmbientLight(0xffffff, 0.3));
  const screenLight = new THREE.PointLight(0xffffff, 25, 25, 1.3); screenLight.position.set(0, 0.6, -6); group.add(screenLight);
  return {
    group, background: 0x050507, fog: [8, 30],
    screen: { x: 0, y: 0.6, z: -8, width: 9 },
    update() { },
  };
}

// ---------- Cabaña de montaña con chimenea ----------
export function buildCabin() {
  const group = new THREE.Group();
  const W = 9, D = 9, H = 4.2, FY = -1.15;          // cuarto: x[-4.5,4.5], z[-6.5,2.5]
  const z0 = -6.5, z1 = 2.5, cz = (z0 + z1) / 2;

  const floorTex = canvasTex(512, 512, woodPlanks([28, 45, 30], 40), [4, 4]);
  const wallTex = canvasTex(512, 512, woodPlanks([30, 40, 38], 48), [3, 2]);
  const lambert = (o) => new THREE.MeshLambertMaterial(o);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), lambert({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, cz); group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), lambert({ map: wallTex, color: 0x9a8a7a }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, FY + H, cz); group.add(ceil);

  const wallMat = lambert({ map: wallTex });
  const wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat); m.position.set(x, FY + H / 2, z); m.rotation.y = ry; group.add(m); return m; };
  wall(W, 0, z0, 0);                 // frente (pantalla)
  wall(W, 0, z1, Math.PI);           // atrás
  wall(D, -W / 2, cz, Math.PI / 2);  // izquierda (chimenea)
  // derecha con ventana: dos tramos + arriba/abajo
  const winZ = -2.2, winW = 3.2, winH = 1.9, winY = FY + 1.0 + winH / 2;
  const rightX = W / 2;
  const seg = (w, h, z, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(rightX, y, z); m.rotation.y = -Math.PI / 2; group.add(m); };
  const frontLen = (winZ - winW / 2) - z0, backLen = z1 - (winZ + winW / 2);
  seg(frontLen, H, z0 + frontLen / 2, FY + H / 2);
  seg(backLen, H, z1 - backLen / 2, FY + H / 2);
  seg(winW, winY - winH / 2 - FY, winZ, (FY + winY - winH / 2) / 2);
  seg(winW, FY + H - (winY + winH / 2), winZ, (winY + winH / 2 + FY + H) / 2);

  // vigas del techo
  const beamMat = lambert({ color: 0x3b2616 });
  for (let i = -1; i <= 1; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.25, 0.3), beamMat);
    b.position.set(0, FY + H - 0.13, cz + i * 2.8); group.add(b);
  }

  // Paisaje nevado afuera de la ventana
  const sky = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1430'); gr.addColorStop(0.6, '#2a3a62'); gr.addColorStop(1, '#5b6c95');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0.3, 0.9)})`; g.fillRect(rnd(0, w), rnd(0, h * 0.5), 1.5, 1.5); }
    g.fillStyle = '#f3f1e6'; g.beginPath(); g.arc(w * 0.72, h * 0.2, 22, 0, 7); g.fill();
    const ridge = (base, amp, col, snow) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      const pts = []; for (let x = 0; x <= w; x += 32) pts.push([x, base - Math.abs(Math.sin(x * 0.006 + amp)) * amp * 90 - rnd(0, 20)]);
      pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(w, h); g.fill();
      if (snow) { g.fillStyle = 'rgba(235,240,255,.85)'; pts.forEach(([x, y], i) => { if (i % 2 === 0) { g.beginPath(); g.moveTo(x - 30, y + 26); g.lineTo(x, y); g.lineTo(x + 30, y + 26); g.fill(); } }); }
    };
    ridge(h * 0.62, 1.3, '#3d4a6e', true);
    ridge(h * 0.8, 0.7, '#28324d', true);
    g.fillStyle = '#dfe6f2'; g.fillRect(0, h * 0.86, w, h);
    for (let i = 0; i < 26; i++) { const x = rnd(0, w), s = rnd(25, 60), y = h * rnd(0.8, 0.95); g.fillStyle = '#0f1d1a'; g.beginPath(); g.moveTo(x, y - s * 2); g.lineTo(x - s * 0.5, y); g.lineTo(x + s * 0.5, y); g.fill(); }
  });
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ map: sky, fog: false }));
  outside.position.set(rightX + 2.5, winY + 1.3, winZ); outside.rotation.y = -Math.PI / 2; group.add(outside);
  // marco de la ventana
  const frameMat = lambert({ color: 0x2b1a0e });
  const fbar = (w, h, d, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), frameMat); m.position.set(rightX - 0.02, y, z); group.add(m); };
  fbar(winW + 0.2, 0.12, 0.15, winY + winH / 2, winZ); fbar(winW + 0.2, 0.12, 0.25, winY - winH / 2, winZ);
  fbar(0.12, winH, 0.15, winY, winZ - winW / 2); fbar(0.12, winH, 0.15, winY, winZ + winW / 2);
  fbar(0.06, winH, 0.08, winY, winZ); fbar(winW, 0.06, 0.08, winY, winZ);
  // nieve que cae afuera
  const snowN = 400, snowPos = new Float32Array(snowN * 3);
  for (let i = 0; i < snowN; i++) { snowPos[i * 3] = rightX + rnd(0.3, 3.5); snowPos[i * 3 + 1] = rnd(FY, FY + H + 1); snowPos[i * 3 + 2] = winZ + rnd(-2.5, 2.5); }
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.03, transparent: true, opacity: 0.85, fog: false }));
  group.add(snow);

  // Chimenea de piedra en la pared izquierda
  const fx = -W / 2, fz = -2.4;
  const stoneMat = lambert({ map: canvasTex(512, 512, stones, [1.5, 2]) });
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, H, 2.4), stoneMat);
  chimney.position.set(fx + 0.4, FY + H / 2, fz); group.add(chimney);
  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 2.8), stoneMat);
  hearth.position.set(fx + 0.7, FY + 0.075, fz); group.add(hearth);
  const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 2.7), beamMat);
  mantel.position.set(fx + 0.55, FY + 1.45, fz); group.add(mantel);
  const opening = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({ color: 0x060302 }));
  opening.position.set(fx + 0.81, FY + 0.62, fz); opening.rotation.y = Math.PI / 2; group.add(opening);
  // leños
  const logMat = lambert({ color: 0x2a170b });
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), logMat);
    log.rotation.x = Math.PI / 2; log.rotation.z = (i - 1) * 0.25;
    log.position.set(fx + 0.95, FY + 0.22 + (i === 1 ? 0.1 : 0), fz + (i - 1) * 0.15); group.add(log);
  }
  // fuego: llamas con shader animado (aditivo)
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
      uniform float t; varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){
        vec2 uv=vUv; float y=uv.y;
        float nz=n(vec2(uv.x*6.0, y*4.0 - t*3.5))*0.6 + n(vec2(uv.x*12.0, y*8.0 - t*6.0))*0.4;
        float shape = 1.0 - abs(uv.x-0.5)*2.0/(1.0-y*0.85+0.001);
        float f = clamp(shape*1.4 - y*1.2 + nz*0.9 - 0.35, 0.0, 1.0);
        vec3 col = mix(vec3(1.0,0.25,0.02), vec3(1.0,0.85,0.4), f*f);
        gl_FragColor = vec4(col*f*1.4, f);
      }`,
  });
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.7), flameMat);
    fl.position.set(fx + 0.97 - i * 0.02, FY + 0.55, fz + (i - 1) * 0.06);
    fl.rotation.y = Math.PI / 2 + (i - 1) * 0.5; group.add(fl); flames.push(fl);
  }
  const fireLight = new THREE.PointLight(0xff8a3a, 30, 12, 1.4);
  fireLight.position.set(fx + 1.4, FY + 0.7, fz); group.add(fireLight);

  // Sofá donde estás sentado (se ve si miras abajo)
  const couchMat = lambert({ map: canvasTex(128, 128, fabric('#5c4f43'), [3, 1]) });
  const couch = new THREE.Group();
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), couchMat); m.position.set(x, y, z); couch.add(m); };
  box(2.4, 0.45, 0.95, 0, FY + 0.225, 0.15);         // base
  box(2.4, 0.85, 0.25, 0, FY + 0.65, 0.65);          // respaldo
  box(0.22, 0.65, 0.95, -1.31, FY + 0.33, 0.15);     // brazo izq
  box(0.22, 0.65, 0.95, 1.31, FY + 0.33, 0.15);      // brazo der
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 0.15), lambert({ color: 0x8a3b2a }));
  pillow.position.set(0.95, FY + 0.65, 0.45); pillow.rotation.z = 0.2; couch.add(pillow);
  group.add(couch);
  // tapete y mesita
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), lambert({ map: canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#6b2b22'; g.fillRect(0, 0, w, h);
    for (let r = 120; r > 0; r -= 14) { g.strokeStyle = r % 28 ? '#a8742f' : '#3d1a15'; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); }
  }) }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, FY + 0.01, -1.6); group.add(rug);
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.6), beamMat);
  table.position.set(0, FY + 0.42, -1.3); group.add(table);
  for (const [x, z] of [[-0.5, -1.05], [0.5, -1.05], [-0.5, -1.55], [0.5, -1.55]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), beamMat); leg.position.set(x, FY + 0.2, z); group.add(leg);
  }
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 12), lambert({ color: 0xd9d2c5 }));
  mug.position.set(0.3, FY + 0.51, -1.25); group.add(mug);

  // lámpara de pie al otro lado
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), beamMat);
  lampPole.position.set(2.0, FY + 0.8, 0.4); group.add(lampPole);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.3, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.DoubleSide }));
  shade.position.set(2.0, FY + 1.65, 0.4); group.add(shade);
  const lampLight = new THREE.PointLight(0xffc98a, 8, 9, 1.4); lampLight.position.set(2.0, FY + 1.5, 0.4); group.add(lampLight);

  const ambient = new THREE.AmbientLight(0xb0a8c0, 0.7); group.add(ambient);
  const screenLight = new THREE.PointLight(0xdfe8ff, 10, 10, 1.4); screenLight.position.set(0, 0.6, -5); group.add(screenLight);

  // marco del televisor (la pantalla en sí la pone main.js)
  const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.08), lambert({ color: 0x0a0a0a }));
  group.add(tvFrame);

  let dim = 0;
  return {
    group, background: 0x0b0f1a, fog: null,
    screen: { x: 0, y: 0.75, z: z0 + 0.12, width: 5.6 },
    frame(w, h, x, y, z) { tvFrame.scale.set(w + 0.12, h + 0.12, 1); tvFrame.position.set(x, y, z - 0.05); },
    update(t, playing) {
      flameMat.uniforms.t.value = t;
      // las luces bajan un poco cuando hay película, como en el cine
      dim += ((playing ? 1 : 0) - dim) * 0.03;
      fireLight.intensity = (26 + Math.sin(t * 13) * 2.5 + Math.sin(t * 7.3) * 3 + Math.random() * 2) * (1 - dim * 0.45);
      lampLight.intensity = 8 * (1 - dim * 0.7);
      ambient.intensity = 0.7 * (1 - dim * 0.5);
      flames.forEach((f, i) => { f.scale.y = 1 + Math.sin(t * (5 + i)) * 0.08; });
      const p = snowGeo.attributes.position.array;
      for (let i = 0; i < snowN; i++) {
        p[i * 3 + 1] -= 0.006 + (i % 5) * 0.001;
        p[i * 3 + 2] += Math.sin(t + i) * 0.0015;
        if (p[i * 3 + 1] < FY) p[i * 3 + 1] = FY + H + 0.5;
      }
      snowGeo.attributes.position.needsUpdate = true;
    },
  };
}

// ---------- Vacío (solo la pantalla flotando) ----------
export function buildVoid() {
  const group = new THREE.Group();
  return { group, background: 0x000000, fog: null, screen: { x: 0, y: 0.3, z: -7, width: 9 }, update() { } };
}

export const ENVS = { cabana: buildCabin, cine: buildCinema, vacio: buildVoid };
