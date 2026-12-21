import * as THREE from 'three';

// Paneles 3D dibujados en canvas, con botones que se activan mirándolos (dwell) o con un toque.
export class Panel {
  constructor({ width, cw, ch, buttons = [], draw = null, bg = 'rgba(14,14,18,0.97)' }) {
    this.cw = cw; this.ch = ch; this.buttons = buttons; this.extraDraw = draw; this.bg = bg;
    this.canvas = document.createElement('canvas'); this.canvas.width = cw; this.canvas.height = ch;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * ch / cw),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, fog: false }));
    this.mesh.renderOrder = 10; this.mesh.userData.panel = this;
    this.hover = null; this.dirty = true;
  }
  buttonAt(uv) {
    const x = uv.x * this.cw, y = (1 - uv.y) * this.ch;
    return this.buttons.find((b) => !b.hidden && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  }
  setHover(b) { if (b !== this.hover) { this.hover = b; this.dirty = true; } }
  redraw() {
    if (!this.dirty) return; this.dirty = false;
    const g = this.ctx; g.clearRect(0, 0, this.cw, this.ch);
    g.fillStyle = this.bg; roundRect(g, 0, 0, this.cw, this.ch, 28); g.fill();
    this.extraDraw?.(g);
    for (const b of this.buttons) {
      if (b.hidden) continue;
      const on = b === this.hover;
      g.fillStyle = on ? '#e50914' : (b.active?.() ? '#3a3a48' : '#26262e');
      roundRect(g, b.x, b.y, b.w, b.h, 14); g.fill();
      g.fillStyle = '#fff';
      g.font = `600 ${b.size || 40}px -apple-system, system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(typeof b.label === 'function' ? b.label() : b.label, b.x + b.w / 2, b.y + b.h / 2 + 2);
    }
    this.tex.needsUpdate = true;
  }
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// Barra de controles
export function makeControls(actions) {
  const labels = [
    ['⏪ 10', actions.back10], [() => actions.isPlaying() ? '⏸' : '▶', actions.toggle], ['10 ⏩', actions.fwd10],
    ['Centrar', actions.recenter], ['Pantalla −', actions.smaller], ['Pantalla +', actions.bigger],
    ['Ambiente', actions.nextEnv], ['⌨ Enlace', actions.keyboard], ['Salir', actions.exit],
  ];
  const cw = 1800, ch = 230, pad = 16, bw = (cw - pad * (labels.length + 1)) / labels.length;
  const buttons = labels.map(([label, fn], i) => ({ x: pad + i * (bw + pad), y: 100, w: bw, h: 110, label, fn, size: i === 1 ? 56 : 36 }));
  const p = new Panel({
    width: 2.4, cw, ch, buttons,
    draw: (g) => {
      // barra de progreso
      const t = actions.time();
      g.fillStyle = '#444'; roundRect(g, pad, 40, cw - pad * 2 - 260, 16, 8); g.fill();
      g.fillStyle = '#e50914'; roundRect(g, pad, 40, Math.max(16, (cw - pad * 2 - 260) * t.frac), 16, 8); g.fill();
      g.fillStyle = '#ddd'; g.font = '500 34px -apple-system, system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
      g.fillText(t.text, cw - pad, 50);
    },
  });
  return p;
}

// Teclado completo
export function makeKeyboard({ onEnter, onClose }) {
  let text = '', shift = false, symbols = false;
  const rowsAbc = ['1234567890', 'qwertyuiop', 'asdfghjklñ', 'zxcvbnm', '.:/-_?=&'];
  const rowsSym = ['1234567890', '!@#$%^*()+', '~`|\\[]{}<>', '\'";,', '.:/-_?=&'];
  const cw = 1600, kw = 140, kh = 110, gap = 12, top = 150;
  const buttons = [];
  const keyButtons = [];
  const rebuild = () => {
    const rows = symbols ? rowsSym : rowsAbc;
    keyButtons.forEach((b, i) => {
      const ch = rows[b.r]?.[b.c];
      b.hidden = ch === undefined;
      b.label = ch === undefined ? '' : (shift ? ch.toUpperCase() : ch);
    });
    p.dirty = true;
  };
  for (let r = 0; r < 5; r++) {
    const n = 10, rowW = n * kw + (n - 1) * gap, x0 = (cw - rowW) / 2 + (r === 3 ? kw / 2 : 0);
    for (let c = 0; c < n; c++) {
      const b = { r, c, x: x0 + c * (kw + gap), y: top + r * (kh + gap), w: kw, h: kh, label: '', size: 52 };
      b.fn = () => { if (!b.hidden) { text += b.label; if (shift) { shift = false; rebuild(); } p.dirty = true; } };
      buttons.push(b); keyButtons.push(b);
    }
  }
  const by = top + 5 * (kh + gap);
  const wide = (label, x, w, fn, active) => buttons.push({ label, x, y: by, w, h: kh, fn, size: 40, active });
  wide('⇧', 40, 170, () => { shift = !shift; rebuild(); }, () => shift);
  wide(() => symbols ? 'abc' : '#+=', 222, 170, () => { symbols = !symbols; rebuild(); });
  wide('espacio', 404, 520, () => { text += ' '; p.dirty = true; });
  wide('⌫ borrar', 936, 230, () => { text = text.slice(0, -1); p.dirty = true; });
  wide('Enter ⏎', 1178, 230, () => onEnter(text));
  wide('✕', 1420, 140, onClose);
  const p = new Panel({
    width: 2.2, cw, ch: by + kh + 30, buttons,
    draw: (g) => {
      g.fillStyle = '#000'; roundRect(g, 40, 30, cw - 80, 100, 16); g.fill();
      g.fillStyle = text ? '#fff' : '#777'; g.font = '500 44px -apple-system, system-ui, sans-serif';
      g.textAlign = 'left'; g.textBaseline = 'middle';
      let shown = text || 'Escribe el enlace del video…';
      g.save(); g.beginPath(); g.rect(56, 30, cw - 112, 100); g.clip();
      const tw = g.measureText(shown).width; const x = Math.min(60, cw - 70 - tw);
      g.fillText(shown + (text ? '▏' : ''), x, 82); g.restore();
    },
  });
  p.setText = (t) => { text = t; p.dirty = true; };
  p.getText = () => text;
  rebuild();
  return p;
}

// Retícula que muestra el avance del "mirar para pulsar"
export function makeReticle() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { progress: { value: 0 }, hot: { value: 0 } },
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
      uniform float progress, hot; varying vec2 vUv;
      void main(){
        vec2 p = vUv*2.0-1.0; float r = length(p);
        float a = atan(p.x, p.y)/6.28318 + 0.5;
        float dot_ = smoothstep(0.22,0.16,r);
        float ring = smoothstep(0.08,0.0,abs(r-0.75)) * step(1.0 - progress, a) * step(0.001, progress);
        float bg = smoothstep(0.08,0.0,abs(r-0.75)) * hot * 0.3;
        float alpha = max(max(dot_*0.9, ring), bg);
        vec3 col = mix(vec3(1.0), vec3(0.9,0.04,0.08), max(ring, 0.0));
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.renderOrder = 20;
  return m;
}
