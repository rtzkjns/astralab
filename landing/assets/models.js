/* Copied unchanged from orbit-assay-planner/public/models.js (2026-12-05) so the landing page stays self-contained and opens from file://. */
/* Orbit Assay trip render: procedural launch vehicles, spacecraft, launch pad and reflection
   environments, built with Three.js r149 (global THREE). Exposes window.OAModels.
   Every texture is drawn on a canvas at load time, so the page also works from file://.
   Models are in metres, long axis +y for rockets, flight axis +z for spacecraft.
   Painted decals carry the Orbit Assay wordmark only. */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) return;

  /* ------------------------------------------------------------------ helpers */
  let seed = 1;
  const reseed = (s) => { seed = s % 2147483647; if (seed <= 0) seed += 2147483646; };
  const srand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const sr = (a, b) => a + srand() * (b - a);
  const grey = (v) => { const c = Math.round(v); return 'rgb(' + c + ',' + c + ',' + c + ')'; };
  const FONT = '"Instrument Sans", "Helvetica Neue", Arial, sans-serif';
  const MAX_ANISO = 8;

  function canvasTex(w, h, draw, srgb, wrap) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    if (srgb) t.encoding = T.sRGBEncoding;
    if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = MAX_ANISO;
    return t;
  }
  function radialTexture(stops, size) {
    return canvasTex(size || 128, size || 128, (g, w) => {
      const r = w / 2;
      const grd = g.createRadialGradient(r, r, 0, r, r, r);
      stops.forEach(([o, col]) => grd.addColorStop(o, col));
      g.fillStyle = grd;
      g.fillRect(0, 0, w, w);
    }, true);
  }
  const DOT_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']], 64);
  const GLOW_TEX = radialTexture([[0, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,214,150,0.9)'], [0.45, 'rgba(255,128,60,0.35)'], [1, 'rgba(255,80,30,0)']], 128);
  const WARM_TEX = radialTexture([[0, 'rgba(255,244,220,1)'], [0.25, 'rgba(255,214,160,0.55)'], [1, 'rgba(255,190,120,0)']], 64);

  // the wordmark, drawn twice so it wraps cleanly across u=0 (which faces +z on lathe and cylinder meshes)
  function wordmark(g, w, x, y, size, color, vertical, text) {
    const draw = (xx) => {
      g.save();
      g.translate(xx, y);
      if (vertical) g.rotate(-Math.PI / 2);
      g.fillStyle = color;
      g.font = '600 ' + size + 'px ' + FONT;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text || 'ORBIT ASSAY', 0, 0);
      g.restore();
    };
    draw(x);
    if (x < w * 0.2) draw(x + w);
    if (x > w * 0.8) draw(x - w);
  }

  /* Painted metal body: one layout drawn three times (albedo, roughness, bump) so details line up.
     o = { w, h, seed, base, rough, seams:[v], vlines:[u], bands:[{v,h,color}], soot:{from, strength},
           decals:[{text,u,v,size,color,vertical}], hatches:[{u,v,w,h}], carbon, speckle } */
  function bodySet(o) {
    const layer = (mode) => (g, w, h) => {
      reseed(o.seed || 11);
      const A = mode === 'a';
      const R = mode === 'r';
      const B = mode === 'b';
      g.fillStyle = A ? o.base : R ? grey(o.rough != null ? o.rough : 105) : grey(128);
      g.fillRect(0, 0, w, h);
      if (o.carbon) {
        const s = o.carbon;
        for (let y = 0; y < h; y += s) {
          for (let x = 0; x < w; x += s) {
            const odd = ((x + y) / s) % 2;
            if (A) { g.fillStyle = odd ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.16)'; g.fillRect(x, y, s, s); }
            if (B) { g.fillStyle = odd ? grey(136) : grey(120); g.fillRect(x, y, s, s); }
            if (R) { g.fillStyle = odd ? grey((o.rough || 90) - 14) : grey((o.rough || 90) + 10); g.fillRect(x, y, s, s); }
          }
        }
      }
      // sheet panels: subtle tone variation between rolled sheets
      if (A && o.panels) {
        for (let i = 0; i < o.panels; i++) {
          g.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(150,160,175,0.07)';
          g.fillRect((i * w) / o.panels, 0, w / o.panels, h);
        }
      }
      // circumferential weld seams
      (o.seams || []).forEach((v) => {
        const y = Math.round(v * h);
        if (A) { g.fillStyle = 'rgba(96,104,116,0.5)'; g.fillRect(0, y - 1, w, 3); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, y + 2, w, 1); }
        if (B) { g.fillStyle = grey(62); g.fillRect(0, y - 2, w, 4); g.fillStyle = grey(150); g.fillRect(0, y + 2, w, 2); }
        if (R) { g.fillStyle = grey((o.rough || 105) + 50); g.fillRect(0, y - 2, w, 4); }
      });
      // longitudinal panel lines
      (o.vlines || []).forEach((u) => {
        const x = Math.round(u * w);
        if (A) { g.fillStyle = 'rgba(96,104,116,0.32)'; g.fillRect(x, 0, 2, h); }
        if (B) { g.fillStyle = grey(84); g.fillRect(x - 1, 0, 3, h); }
      });
      (o.bands || []).forEach((b) => {
        if (A) { g.fillStyle = b.color; g.fillRect(0, b.v * h - b.h / 2, w, b.h); }
        if (R) { g.fillStyle = grey(70); g.fillRect(0, b.v * h - b.h / 2, w, b.h); }
      });
      // access hatches and fastener rows
      (o.hatches || []).forEach((hh) => {
        const x = hh.u * w;
        const y = hh.v * h;
        if (A) { g.strokeStyle = 'rgba(70,78,90,0.55)'; g.lineWidth = 2; g.strokeRect(x, y, hh.w, hh.h); }
        if (B) { g.strokeStyle = grey(70); g.lineWidth = 3; g.strokeRect(x, y, hh.w, hh.h); }
        for (let k = 0; k < 6; k++) {
          if (A) { g.fillStyle = 'rgba(60,66,76,0.6)'; g.fillRect(x + (k * hh.w) / 5 - 1, y - 6, 3, 3); }
          if (B) { g.fillStyle = grey(160); g.fillRect(x + (k * hh.w) / 5 - 1, y - 6, 3, 3); }
        }
      });
      (o.decals || []).forEach((d) => {
        if (A) wordmark(g, w, d.u * w, d.v * h, d.size, d.color, d.vertical, d.text);
        if (R) wordmark(g, w, d.u * w, d.v * h, d.size, grey(55), d.vertical, d.text);
      });
      // engine soot: dense at the base, streaks climbing up the body
      if (o.soot) {
        const top = h * o.soot.from;
        const k = o.soot.strength;
        const sg = g.createLinearGradient(0, h, 0, top);
        if (A) { sg.addColorStop(0, 'rgba(30,23,18,' + 0.92 * k + ')'); sg.addColorStop(0.3, 'rgba(44,34,26,' + 0.55 * k + ')'); sg.addColorStop(1, 'rgba(60,48,38,0)'); }
        else if (R) { sg.addColorStop(0, grey(235)); sg.addColorStop(1, 'rgba(110,110,110,0)'); }
        else { sg.addColorStop(0, 'rgba(110,110,110,0.5)'); sg.addColorStop(1, 'rgba(128,128,128,0)'); }
        g.fillStyle = sg;
        g.fillRect(0, top, w, h - top);
        const n = Math.round(700 * k);
        for (let i = 0; i < n; i++) {
          const len = sr(30, (h - top) * 0.95);
          const x = srand() * w;
          const y0 = h - sr(0, (h - top) * 0.12) - len;
          const sw = sr(1, 6);
          if (A) { g.fillStyle = 'rgba(36,28,22,' + sr(0.03, 0.14).toFixed(3) + ')'; g.fillRect(x, y0, sw, len); }
          if (R) { g.fillStyle = 'rgba(230,230,230,' + sr(0.05, 0.2).toFixed(3) + ')'; g.fillRect(x, y0, sw, len); }
        }
        // frost line where the propellant tanks meet the warm skirt
        if (A && o.soot.frost) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, h * o.soot.frost, w, 4); }
      }
      if (o.speckle && (B || A)) {
        for (let i = 0; i < o.speckle; i++) {
          const c = B ? 118 + srand() * 22 : 0;
          g.fillStyle = B ? grey(c) : 'rgba(0,0,0,' + sr(0.02, 0.06).toFixed(3) + ')';
          g.fillRect(srand() * w, srand() * h, 2, 2);
        }
      }
    };
    return {
      map: canvasTex(o.w, o.h, layer('a'), true),
      roughnessMap: canvasTex(o.w >> 1, o.h >> 1, layer('r'), false),
      bumpMap: canvasTex(o.w >> 1, o.h >> 1, layer('b'), false),
    };
  }

  function paintMat(set, extra) {
    return new T.MeshPhysicalMaterial(Object.assign({
      map: set.map, roughnessMap: set.roughnessMap, bumpMap: set.bumpMap, bumpScale: 0.035,
      roughness: 1, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.35,
    }, extra || {}));
  }
  const CARBON = bodySet({ w: 512, h: 512, seed: 5, base: '#15171b', rough: 88, carbon: 8, speckle: 0 });
  CARBON.map.wrapS = CARBON.map.wrapT = T.RepeatWrapping;
  CARBON.roughnessMap.wrapS = CARBON.roughnessMap.wrapT = T.RepeatWrapping;
  CARBON.bumpMap.wrapS = CARBON.bumpMap.wrapT = T.RepeatWrapping;
  function carbonMat(rx, ry) {
    const m = new T.MeshPhysicalMaterial({
      map: CARBON.map.clone(), roughnessMap: CARBON.roughnessMap.clone(), bumpMap: CARBON.bumpMap.clone(), bumpScale: 0.012,
      roughness: 1, metalness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.22,
    });
    [m.map, m.roughnessMap, m.bumpMap].forEach((t) => { t.needsUpdate = true; t.repeat.set(rx || 4, ry || 2); });
    return m;
  }
  const GRID_TEX = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#9097a1';
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.lineWidth = 5;
    for (let i = -w; i < w * 2; i += 26) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  }, true);
  // regeneratively cooled nozzle: fine longitudinal tubes as a bump map
  const TUBE_BUMP = canvasTex(512, 64, (g, w, h) => {
    for (let x = 0; x < w; x += 4) { g.fillStyle = grey(150); g.fillRect(x, 0, 2, h); g.fillStyle = grey(95); g.fillRect(x + 2, 0, 2, h); }
  }, false, true);
  const NOZZLE_MAP = canvasTex(256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#2b2c30');
    grd.addColorStop(0.55, '#4a4640');
    grd.addColorStop(1, '#6a5a4a');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  }, true);
  const BLANKET_MAP = canvasTex(256, 256, (g, w, h) => {
    reseed(31);
    g.fillStyle = '#c9c4b8';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(80,72,60,' + sr(0.05, 0.22).toFixed(3) + ')'; g.fillRect(x + 1, y + 1, 14, 14); }
    const sg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
    sg.addColorStop(0, 'rgba(20,16,12,0.7)');
    sg.addColorStop(1, 'rgba(20,16,12,0.1)');
    g.fillStyle = sg;
    g.fillRect(0, 0, w, h);
  }, true);

  function engineBell(len, rThroat, rExit, mats) {
    const prof = [];
    for (let i = 0; i <= 18; i++) { const t = i / 18; prof.push(new T.Vector2(rThroat + (rExit - rThroat) * Math.pow(t, 0.6), -len * t)); }
    const bell = new T.Mesh(new T.LatheGeometry(prof, 40), mats.bell);
    const g = new T.Group();
    g.add(bell);
    const chamber = new T.Mesh(new T.CylinderGeometry(rThroat * 1.25, rThroat * 1.05, len * 0.28, 24), mats.metal);
    chamber.position.y = len * 0.12;
    g.add(chamber);
    const lip = new T.Mesh(new T.TorusGeometry(rExit, len * 0.012 + 0.005, 6, 40), mats.metal);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = -len;
    g.add(lip);
    return g;
  }
  function commonMats() {
    const tube = TUBE_BUMP.clone();
    tube.needsUpdate = true;
    return {
      bell: new T.MeshStandardMaterial({ map: NOZZLE_MAP, bumpMap: tube, bumpScale: 0.02, roughness: 0.32, metalness: 0.9, side: T.DoubleSide }),
      metal: new T.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.28, metalness: 0.95 }),
      dark: new T.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.55, metalness: 0.5 }),
      white: new T.MeshPhysicalMaterial({ color: 0xe7e9ec, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.35 }),
      blanket: new T.MeshStandardMaterial({ map: BLANKET_MAP, roughness: 0.92, metalness: 0 }),
      grid: new T.MeshStandardMaterial({ map: GRID_TEX, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.38, metalness: 0.9 }),
    };
  }

  // ogive fairing profile split into two halves with a seam and a separation band
  function fairing(rBase, rMax, cylH, noseH, set, gap) {
    const g = new T.Group();
    const fp = [new T.Vector2(rBase, 0), new T.Vector2(rMax * 0.985, (rMax - rBase) * 0.9 + 0.05), new T.Vector2(rMax, (rMax - rBase) * 1.6 + 0.1), new T.Vector2(rMax, cylH)];
    for (let i = 1; i <= 24; i++) { const t = i / 24; fp.push(new T.Vector2(Math.max(0.0005, rMax * Math.pow(Math.cos((t * Math.PI) / 2), 0.75)), cylH + noseH * t)); }
    const mA = paintMat(set);
    const mB = paintMat(set);
    // half A spans phi -pi/2..pi/2 (faces +z, carries the wordmark at u=0.5); half B the other side
    const a = new T.Mesh(new T.LatheGeometry(fp, 64, -Math.PI / 2 + gap, Math.PI - 2 * gap), mA);
    const b = new T.Mesh(new T.LatheGeometry(fp, 64, Math.PI / 2 + gap, Math.PI - 2 * gap), mB);
    g.add(a, b);
    // dark inner core so the seam gap never shows the sky
    const core = new T.Mesh(new T.LatheGeometry(fp.map((p) => new T.Vector2(p.x * 0.97, p.y)), 32), new T.MeshBasicMaterial({ color: 0x0c0d10 }));
    g.add(core);
    g.userData.top = cylH + noseH;
    return g;
  }
  function fairingSet(seedN, wordSize) {
    return bodySet({
      w: 1024, h: 1024, seed: seedN, base: '#eef0f2', rough: 95,
      vlines: [0.0, 0.5, 0.999], seams: [0.93],
      bands: [{ v: 0.965, h: 22, color: 'rgba(28,32,40,0.9)' }],
      decals: [{ text: 'ORBIT ASSAY', u: 0.5, v: 0.6, size: wordSize || 86, color: '#1c2028', vertical: true }],
      hatches: [{ u: 0.36, v: 0.8, w: 60, h: 46 }], speckle: 2500,
    });
  }

  /* ------------------------------------------------------------- vehicles */
  // Falcon 9 class: about 70 m, 3.7 m diameter, nine engines in an octaweb, grid fins, folded legs, raceway
  function falcon9() {
    const g = new T.Group();
    const M = commonMats();
    const R = 1.83;
    const S1 = 41.2;
    const s1Set = bodySet({
      w: 1024, h: 2048, seed: 101, base: '#e8eaed', rough: 100, panels: 16,
      seams: Array.from({ length: 13 }, (_, k) => (k + 1) / 13.6),
      vlines: [0.125, 0.375, 0.625, 0.875],
      decals: [{ text: 'ORBIT ASSAY', u: 0.0, v: 0.36, size: 120, color: '#1b1f27', vertical: true }],
      hatches: [{ u: 0.2, v: 0.9, w: 70, h: 54 }, { u: 0.62, v: 0.12, w: 50, h: 40 }],
      soot: { from: 0.42, strength: 1, frost: 0.11 }, speckle: 6000,
    });
    const s1 = new T.Mesh(new T.CylinderGeometry(R, R, S1, 96, 1, true), paintMat(s1Set));
    s1.position.y = S1 / 2;
    g.add(s1);
    const thrustSection = new T.Mesh(new T.CylinderGeometry(R * 1.01, R * 1.03, 1.4, 96, 1, true), new T.MeshStandardMaterial({ color: 0x24221f, roughness: 0.8, metalness: 0.3 }));
    thrustSection.position.y = 0.7;
    g.add(thrustSection);
    // octaweb heat shield and nine engines
    const shield = new T.Mesh(new T.CylinderGeometry(R * 1.02, R * 1.02, 0.12, 8), M.blanket);
    shield.position.y = 0.0;
    g.add(shield);
    const engines = [[0, 0]];
    for (let i = 0; i < 8; i++) engines.push([Math.cos((i / 8) * Math.PI * 2) * 1.22, Math.sin((i / 8) * Math.PI * 2) * 1.22]);
    engines.forEach(([x, z], i) => {
      const e = engineBell(1.9, 0.19, 0.46, M);
      e.position.set(x, -0.05, z);
      g.add(e);
      if (i) {
        const skirt = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.32, 24, 1, true), M.dark);
        skirt.position.set(x, -0.18, z);
        g.add(skirt);
      }
    });
    // raceway on the +x side, covers every few metres
    const race = new T.Mesh(new T.BoxGeometry(0.34, S1 - 3, 0.22), M.white);
    race.position.set(R + 0.1, S1 / 2 + 1, 0);
    g.add(race);
    for (let y = 4; y < S1 - 2; y += 4.5) {
      const cov = new T.Mesh(new T.BoxGeometry(0.42, 0.5, 0.3), M.dark);
      cov.position.set(R + 0.12, y, 0);
      g.add(cov);
    }
    // folded landing legs at 45, 135, 225, 315 degrees
    const legMat = carbonMat(1, 6);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const nx = Math.sin(a);
      const nz = Math.cos(a);
      const leg = new T.Group();
      const panel = new T.Mesh(new T.BoxGeometry(0.86, 9.4, 0.18), legMat);
      panel.position.z = 0.12;
      leg.add(panel);
      const tip = new T.Mesh(new T.BoxGeometry(0.92, 0.8, 0.34), new T.MeshStandardMaterial({ color: 0x8c9098, roughness: 0.35, metalness: 0.85 }));
      tip.position.set(0, -4.9, 0.1);
      leg.add(tip);
      const piston = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 6.2, 10), M.metal);
      piston.position.set(0, 4.4, 0.24);
      leg.add(piston);
      leg.position.set(nx * (R + 0.18), 5.6, nz * (R + 0.18));
      leg.rotation.y = a;
      g.add(leg);
    }
    // carbon interstage with stowed grid fins
    const IS = 6.4;
    const inter = new T.Mesh(new T.CylinderGeometry(R, R, IS, 96, 1, true), carbonMat(6, 2));
    inter.position.y = S1 + IS / 2;
    g.add(inter);
    const ring = new T.Mesh(new T.CylinderGeometry(R * 1.008, R * 1.008, 0.25, 96, 1, true), M.dark);
    ring.position.y = S1 + 0.1;
    g.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const fin = new T.Mesh(new T.BoxGeometry(1.5, 1.25, 0.12), M.grid);
      fin.position.set(Math.sin(a) * (R + 0.42), S1 + IS - 0.9, Math.cos(a) * (R + 0.42));
      fin.rotation.y = a;
      fin.rotation.x = -0.12;
      g.add(fin);
      const act = new T.Mesh(new T.BoxGeometry(0.42, 0.5, 0.42), M.dark);
      act.position.set(Math.sin(a) * (R + 0.15), S1 + IS - 0.2, Math.cos(a) * (R + 0.15));
      act.rotation.y = a;
      g.add(act);
    }
    // second stage
    const S2 = 9.6;
    const s2Set = bodySet({
      w: 1024, h: 512, seed: 202, base: '#eceef1', rough: 95,
      seams: [0.3, 0.62], vlines: [0.25, 0.75],
      decals: [{ text: 'OA', u: 0.0, v: 0.5, size: 90, color: '#1c2028', vertical: false }], speckle: 2500,
    });
    const s2 = new T.Mesh(new T.CylinderGeometry(R, R, S2, 96, 1, true), paintMat(s2Set));
    s2.position.y = S1 + IS + S2 / 2;
    g.add(s2);
    const race2 = new T.Mesh(new T.BoxGeometry(0.28, S2 - 0.6, 0.18), M.white);
    race2.position.set(R + 0.08, S1 + IS + S2 / 2, 0);
    g.add(race2);
    // payload fairing in two halves
    const fair = fairing(R, 2.6, 6.8, 6.7, fairingSet(303, 92), 0.004);
    fair.position.y = S1 + IS + S2;
    g.add(fair);
    const height = S1 + IS + S2 + fair.userData.top;
    // LOX vents (vapor before launch) on the side facing +z, slightly toward -x
    const va = -0.35;
    const vents = [S1 - 1.2, S1 + IS + S2 - 0.8].map((y) => new T.Vector3(Math.sin(va) * (R + 0.15), y, Math.cos(va) * (R + 0.15)));
    vents.forEach((v) => {
      const m = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.3, 14), M.metal);
      m.position.copy(v);
      m.rotation.set(Math.PI / 2, 0, 0);
      m.rotation.y = va;
      g.add(m);
    });
    return finish(g, { height, radius: R, nozzleY: -1.95, vents, plume: 2.1, towerH: height * 1.2, armY: S1 + IS + S2 - 1.5, tower: true });
  }

  // Electron class: about 18 m, 1.2 m diameter, black carbon composite, nine small engines
  function electron() {
    const g = new T.Group();
    const M = commonMats();
    const R = 0.6;
    const S1 = 12.1;
    const blackSet = (seedN, hh, decal) => bodySet({
      w: 512, h: hh, seed: seedN, base: '#121316', rough: 80, carbon: 6,
      seams: hh > 600 ? [0.06, 0.52, 0.94] : [0.5],
      decals: decal ? [decal] : [], soot: hh > 600 ? { from: 0.7, strength: 0.6 } : null, speckle: 1200,
    });
    const s1 = new T.Mesh(new T.CylinderGeometry(R, R, S1, 64, 1, true), paintMat(blackSet(401, 1536, { text: 'ORBIT ASSAY', u: 0, v: 0.42, size: 54, color: '#e9ebee', vertical: true }), { clearcoat: 0.8, clearcoatRoughness: 0.2, bumpScale: 0.01 }));
    s1.position.y = S1 / 2;
    g.add(s1);
    const base = new T.Mesh(new T.CylinderGeometry(R * 1.02, R * 1.04, 0.5, 64, 1, true), M.dark);
    base.position.y = 0.25;
    g.add(base);
    const shield = new T.Mesh(new T.CylinderGeometry(R, R, 0.06, 32), M.blanket);
    g.add(shield);
    const engines = [[0, 0]];
    for (let i = 0; i < 8; i++) engines.push([Math.cos((i / 8) * Math.PI * 2) * 0.4, Math.sin((i / 8) * Math.PI * 2) * 0.4]);
    engines.forEach(([x, z]) => {
      const e = engineBell(0.5, 0.05, 0.13, M);
      e.position.set(x, -0.02, z);
      g.add(e);
    });
    const inter = new T.Mesh(new T.CylinderGeometry(R, R, 0.7, 64, 1, true), new T.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.5, metalness: 0.4 }));
    inter.position.y = S1 + 0.35;
    g.add(inter);
    const S2 = 2.4;
    const s2 = new T.Mesh(new T.CylinderGeometry(R, R, S2, 64, 1, true), paintMat(blackSet(402, 512, { text: 'OA', u: 0, v: 0.5, size: 70, color: '#e9ebee' }), { clearcoat: 0.8, clearcoatRoughness: 0.2, bumpScale: 0.01 }));
    s2.position.y = S1 + 0.7 + S2 / 2;
    g.add(s2);
    const fset = bodySet({
      w: 512, h: 512, seed: 403, base: '#141518', rough: 75, carbon: 6, vlines: [0, 0.5, 0.999],
      bands: [{ v: 0.96, h: 12, color: 'rgba(200,204,210,0.8)' }],
      decals: [{ text: 'ORBIT ASSAY', u: 0.5, v: 0.55, size: 40, color: '#e9ebee', vertical: true }],
    });
    const fair = fairing(R, R * 1.0, 1.0, 1.75, fset, 0.006);
    fair.traverse((o) => { if (o.material && o.material.clearcoat !== undefined) { o.material.clearcoat = 0.8; o.material.bumpScale = 0.008; } });
    fair.position.y = S1 + 0.7 + S2;
    g.add(fair);
    const height = S1 + 0.7 + S2 + fair.userData.top;
    const vents = [new T.Vector3(0, S1 - 0.8, R + 0.05)];
    return finish(g, { height, radius: R, nozzleY: -0.52, vents, plume: 0.7, towerH: height * 1.15, armY: height - 2, tower: true });
  }

  // New Shepard class: a single-engine reusable booster with a ring fin and a crew-capsule-like payload capsule
  function newShepard() {
    const g = new T.Group();
    const M = commonMats();
    const R = 1.85;
    const B = 15;
    const bSet = bodySet({
      w: 1024, h: 1536, seed: 501, base: '#e9ebee', rough: 100, panels: 12,
      seams: [0.12, 0.3, 0.48, 0.66, 0.84], vlines: [0.25, 0.75],
      decals: [{ text: 'ORBIT ASSAY', u: 0, v: 0.5, size: 110, color: '#1b1f27', vertical: true }],
      soot: { from: 0.55, strength: 0.75 }, speckle: 4000,
    });
    const body = new T.Mesh(new T.CylinderGeometry(R, R, B, 96, 1, true), paintMat(bSet));
    body.position.y = B / 2;
    g.add(body);
    // ring fin near the top
    const ringProf = [new T.Vector2(R * 1.02, 0), new T.Vector2(R * 1.32, 0.15), new T.Vector2(R * 1.36, 0.9), new T.Vector2(R * 1.02, 1.2)];
    const ringFin = new T.Mesh(new T.LatheGeometry(ringProf, 96), new T.MeshPhysicalMaterial({ color: 0xdfe2e6, roughness: 0.45, metalness: 0.2, clearcoat: 0.4, side: T.DoubleSide }));
    ringFin.position.y = B - 2.2;
    g.add(ringFin);
    // wedge fins and drag brakes at the base
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4; // keeps the +z side (wordmark) clear
      const sh = new T.Shape();
      sh.moveTo(0, 0); sh.lineTo(1.3, 0); sh.lineTo(0.5, 3.2); sh.lineTo(0, 3.6); sh.closePath();
      const fin = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }), M.white);
      fin.position.set(Math.sin(a) * R, 0.6, Math.cos(a) * R);
      fin.rotation.y = a - Math.PI / 2;
      fin.translateZ(-0.09);
      g.add(fin);
      const leg = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 2.2, 10), M.metal);
      const la = a + Math.PI / 4;
      leg.position.set(Math.sin(la) * (R + 0.15), 0.4, Math.cos(la) * (R + 0.15));
      leg.rotation.set(Math.cos(la) * 0.25, 0, -Math.sin(la) * 0.25);
      g.add(leg);
      const brake = new T.Mesh(new T.BoxGeometry(1.0, 1.6, 0.08), M.dark);
      brake.position.set(Math.sin(a) * (R + 0.03), B - 4.2, Math.cos(a) * (R + 0.03));
      brake.rotation.y = a;
      g.add(brake);
    }
    const aft = new T.Mesh(new T.CylinderGeometry(R * 1.01, R * 0.92, 0.8, 64), M.dark);
    aft.position.y = 0.0;
    g.add(aft);
    const e = engineBell(1.7, 0.32, 0.9, M);
    e.position.y = -0.4;
    g.add(e);
    // payload capsule on an adapter
    const adapter = new T.Mesh(new T.CylinderGeometry(R * 0.98, R, 0.5, 64), M.dark);
    adapter.position.y = B + 0.25;
    g.add(adapter);
    const cap = buildPayloadCapsule();
    cap.position.y = B + 0.5;
    g.add(cap);
    const height = B + 0.5 + 3.4;
    const vents = [new T.Vector3(0, B - 5, R + 0.05)];
    return finish(g, { height, radius: R, nozzleY: -2.1, vents, plume: 1.6, towerH: 0, armY: 0, tower: false, capsule: cap });
  }
  function buildPayloadCapsule() {
    const g = new T.Group();
    const set = bodySet({
      w: 1024, h: 512, seed: 601, base: '#eceef0', rough: 85, vlines: [0.0833, 0.25, 0.4167, 0.5833, 0.75, 0.9167],
      seams: [0.2, 0.86], decals: [{ text: 'ORBIT ASSAY', u: 0.0, v: 0.8, size: 30, color: '#1b1f27' }], speckle: 1500,
    });
    const prof = [new T.Vector2(1.84, 0), new T.Vector2(1.84, 0.35), new T.Vector2(1.7, 1.2), new T.Vector2(1.45, 2.2), new T.Vector2(1.1, 2.9), new T.Vector2(0.55, 3.25), new T.Vector2(0.0005, 3.4)];
    g.add(new T.Mesh(new T.LatheGeometry(prof, 96), paintMat(set, { clearcoat: 0.6 })));
    // six large windows
    const glass = new T.MeshPhysicalMaterial({ color: 0x0b0f18, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 });
    const frame = new T.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.4, metalness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const w = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.06, 32), glass);
      const f = new T.Mesh(new T.TorusGeometry(0.43, 0.04, 8, 32), frame);
      const r = 1.6;
      [w, f].forEach((m) => {
        m.position.set(Math.sin(a) * r, 1.35, Math.cos(a) * r);
        m.lookAt(Math.sin(a) * 10, 1.35 + 10 * 0.22, Math.cos(a) * 10);
        if (m === w) m.rotateX(Math.PI / 2);
        g.add(m);
      });
    }
    const chute = new T.Mesh(new T.CylinderGeometry(0.5, 0.56, 0.18, 32), frame);
    chute.position.y = 3.3;
    g.add(chute);
    return g;
  }

  // two-stage sounding rocket, slender, with fins on both motors
  function soundingRocket() {
    const g = new T.Group();
    const M = commonMats();
    const motor = (seedN, r, len, sootK) => bodySet({
      w: 512, h: 1024, seed: seedN, base: '#d9dbdf', rough: 110, seams: [0.04, 0.96], vlines: [0.5],
      bands: [{ v: 0.5, h: 14, color: '#d6b47c' }], soot: sootK ? { from: 0.6, strength: sootK } : null, speckle: 2000,
    });
    const r1 = 0.28;
    const L1 = 4.2;
    const s1 = new T.Mesh(new T.CylinderGeometry(r1, r1, L1, 48, 1, true), paintMat(motor(701, r1, L1, 0.8)));
    s1.position.y = L1 / 2;
    g.add(s1);
    const finMat = new T.MeshPhysicalMaterial({ color: 0x2a2d33, roughness: 0.4, metalness: 0.6, clearcoat: 0.3 });
    const fins = (y, r, span, root, n) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / 4;
        const sh = new T.Shape();
        sh.moveTo(0, 0); sh.lineTo(span, 0.25); sh.lineTo(span, root * 0.7); sh.lineTo(0, root); sh.closePath();
        const f = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), finMat);
        f.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
        f.rotation.y = a - Math.PI / 2;
        f.translateZ(-0.015);
        g.add(f);
      }
    };
    fins(0.1, r1, 0.62, 1.3, 4);
    const noz = engineBell(0.35, 0.1, 0.2, M);
    noz.position.y = 0.0;
    g.add(noz);
    const ad = new T.Mesh(new T.CylinderGeometry(0.22, r1, 0.35, 48), M.dark);
    ad.position.y = L1 + 0.175;
    g.add(ad);
    const r2 = 0.22;
    const L2 = 3.4;
    const s2 = new T.Mesh(new T.CylinderGeometry(r2, r2, L2, 48, 1, true), paintMat(motor(702, r2, L2, 0.25)));
    s2.position.y = L1 + 0.35 + L2 / 2;
    g.add(s2);
    fins(L1 + 0.4, r2, 0.36, 0.8, 4);
    const L3 = 3.8;
    const pset = bodySet({
      w: 512, h: 1024, seed: 703, base: '#f0f1f3', rough: 90, seams: [0.25, 0.5, 0.75],
      decals: [{ text: 'ORBIT ASSAY', u: 0, v: 0.5, size: 64, color: '#1c2028', vertical: true }],
      hatches: [{ u: 0.4, v: 0.15, w: 40, h: 60 }], speckle: 1500,
    });
    const s3 = new T.Mesh(new T.CylinderGeometry(r2, r2, L3, 48, 1, true), paintMat(pset));
    s3.position.y = L1 + 0.35 + L2 + L3 / 2;
    g.add(s3);
    const nose = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; nose.push(new T.Vector2(Math.max(0.0005, r2 * Math.pow(Math.cos((t * Math.PI) / 2), 0.7)), 1.5 * t)); }
    const n = new T.Mesh(new T.LatheGeometry(nose, 48), M.white);
    n.position.y = L1 + 0.35 + L2 + L3;
    g.add(n);
    const height = L1 + 0.35 + L2 + L3 + 1.5;
    return finish(g, { height, radius: r1, nozzleY: -0.36, vents: [], plume: 0.45, towerH: height * 1.25, armY: height - 1, tower: true, rail: true });
  }

  function finish(g, info) {
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.userData = Object.assign(g.userData || {}, info);
    return g;
  }

  /* ------------------------------------------------------------ spacecraft */
  // tiled back shell with hatch outline, RCS ports and a scorch option
  function tileSet(scorched) {
    const layer = (mode) => (g, w, h) => {
      reseed(scorched ? 811 : 801);
      const A = mode === 'a';
      const B = mode === 'b';
      g.fillStyle = A ? '#7d828a' : B ? grey(70) : grey(150);
      g.fillRect(0, 0, w, h);
      const cols = 64;
      const rows = 18;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = (c * w) / cols + ((r % 2) * w) / cols / 2;
          const y = (r * h) / rows;
          const v = 192 + Math.floor(sr(-14, 14));
          g.fillStyle = A ? 'rgb(' + v + ',' + (v + 2) + ',' + (v + 5) + ')' : B ? grey(150 + sr(-10, 10)) : grey(120 + sr(-25, 25));
          g.fillRect(x + 1.5, y + 1.5, w / cols - 3, h / rows - 3);
        }
      }
      // hatch outline
      if (!B || B) { g.strokeStyle = A ? 'rgba(46,50,58,0.9)' : B ? grey(40) : grey(90); g.lineWidth = 5; g.strokeRect(w * 0.47, h * 0.36, w * 0.07, h * 0.26); }
      // RCS port clusters (dark recesses)
      [0.125, 0.375, 0.625, 0.875].forEach((u) => {
        for (let k = 0; k < 3; k++) {
          g.fillStyle = A ? 'rgba(24,26,32,0.95)' : B ? grey(30) : grey(60);
          g.beginPath(); g.arc(u * w + (k - 1) * 18, h * 0.17, k === 1 ? 8 : 6, 0, Math.PI * 2); g.fill();
        }
      });
      if (A) {
        g.fillStyle = '#a4b8ff';
        g.fillRect(0, h * 0.68, w, 10);
        wordmark(g, w, w * 0.0, h * 0.5, 34, '#1d2129', false, 'ORBIT ASSAY');
      }
      if (scorched) {
        const sg = g.createLinearGradient(0, h, 0, 0);
        if (A) { sg.addColorStop(0, 'rgba(32,22,15,0.92)'); sg.addColorStop(0.45, 'rgba(56,40,27,0.55)'); sg.addColorStop(1, 'rgba(70,52,36,0.15)'); }
        else { sg.addColorStop(0, grey(230)); sg.addColorStop(1, 'rgba(150,150,150,0)'); }
        if (!B) { g.fillStyle = sg; g.fillRect(0, 0, w, h); }
      }
    };
    return { map: canvasTex(1024, 512, layer('a'), true), bumpMap: canvasTex(1024, 512, layer('b'), false), roughnessMap: canvasTex(512, 256, layer('r'), false) };
  }
  function hexSet(charred) {
    const layer = (mode) => (g, w, h) => {
      reseed(charred ? 911 : 901);
      const A = mode === 'a';
      g.fillStyle = A ? (charred ? '#1a1410' : '#3b2d22') : grey(150);
      g.fillRect(0, 0, w, h);
      const r = 8;
      const dx = r * Math.sqrt(3);
      const dy = r * 1.5;
      g.strokeStyle = A ? (charred ? 'rgba(0,0,0,0.55)' : 'rgba(18,12,8,0.75)') : grey(70);
      g.lineWidth = 1.8;
      for (let y = 0, row = 0; y < h + r; y += dy, row++) {
        for (let x = ((row % 2) * dx) / 2; x < w + dx; x += dx) {
          g.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = Math.PI / 6 + (k * Math.PI) / 3;
            if (k) g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); else g.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
          }
          g.closePath();
          g.stroke();
        }
      }
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = A ? (charred ? 'rgba(0,0,0,' + sr(0.05, 0.3).toFixed(2) + ')' : 'rgba(92,68,46,' + sr(0.05, 0.2).toFixed(2) + ')') : grey(130 + sr(-20, 20));
        g.fillRect(srand() * w, srand() * h, 2, 2);
      }
    };
    return { map: canvasTex(512, 512, layer('a'), true), bumpMap: canvasTex(512, 512, layer('b'), false) };
  }
  function buildCapsule(opts) {
    const scorched = !!(opts && opts.scorched);
    const g = new T.Group();
    const hs = hexSet(scorched);
    const ts = tileSet(scorched);
    const shieldM = new T.MeshStandardMaterial({ map: hs.map, bumpMap: hs.bumpMap, bumpScale: 0.02, roughness: 0.95, metalness: 0, side: T.DoubleSide, emissive: new T.Color(0, 0, 0) });
    const shellM = new T.MeshStandardMaterial({ map: ts.map, bumpMap: ts.bumpMap, bumpScale: 0.015, roughnessMap: ts.roughnessMap, roughness: scorched ? 1 : 0.8, metalness: 0.05, side: T.DoubleSide });
    const darkM = new T.MeshStandardMaterial({ color: 0x23262c, roughness: 0.45, metalness: 0.65 });
    const shieldProf = [];
    for (let i = 0; i <= 12; i++) { const r = (1.33 * i) / 12; shieldProf.push(new T.Vector2(Math.max(0.0005, r), 0.11 * (r / 1.33) * (r / 1.33))); }
    shieldProf.push(new T.Vector2(1.345, 0.17), new T.Vector2(1.33, 0.27));
    g.add(new T.Mesh(new T.LatheGeometry(shieldProf, 96), shieldM));
    const shellProf = [[1.33, 0.27], [1.3, 0.34], [1.22, 0.55], [1.1, 0.86], [0.97, 1.18], [0.84, 1.48], [0.72, 1.72], [0.64, 1.8], [0.52, 1.84], [0.0005, 1.86]].map(([x, y]) => new T.Vector2(x, y));
    g.add(new T.Mesh(new T.LatheGeometry(shellProf, 96), shellM));
    // parachute cover with separation seam
    const cover = new T.Mesh(new T.CylinderGeometry(0.42, 0.5, 0.16, 48), new T.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.6 }));
    cover.position.y = 1.92;
    g.add(cover);
    const seam = new T.Mesh(new T.TorusGeometry(0.5, 0.018, 6, 48), darkM);
    seam.rotation.x = Math.PI / 2;
    seam.position.y = 1.85;
    g.add(seam);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const pod = new T.Mesh(new T.CylinderGeometry(0.05, 0.08, 0.12, 12), darkM);
      pod.position.set(Math.sin(a) * 0.98, 1.2, Math.cos(a) * 0.98);
      pod.rotation.set(Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6);
      g.add(pod);
    }
    g.userData.shieldMat = shieldM;
    return g;
  }
  function crinkleNormal(size) {
    reseed(77);
    const H = new Float32Array(size * size);
    for (let k = 0; k < 70; k++) {
      const a = srand() * Math.PI;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const period = sr(10, 46);
      const off = srand() * period;
      const amp = sr(0.3, 1.0);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const t = ((((x * ca + y * sa + off) % period) + period) % period) / period;
          H[y * size + x] += amp * Math.abs(t - 0.5);
        }
      }
    }
    return canvasTex(size, size, (g) => {
      const img = g.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = y * size + x;
          const dx = H[y * size + ((x + 1) % size)] - H[y * size + ((x - 1 + size) % size)];
          const dy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
          let nx = -dx * 1.6;
          let ny = -dy * 1.6;
          const l = Math.hypot(nx, ny, 1);
          nx /= l; ny /= l;
          img.data[i * 4] = (nx * 0.5 + 0.5) * 255;
          img.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
          img.data[i * 4 + 2] = ((1 / l) * 0.5 + 0.5) * 255;
          img.data[i * 4 + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    }, false, true);
  }
  let CRINKLE = null;
  let CELL = null;
  function buildBus() {
    if (!CRINKLE) { CRINKLE = crinkleNormal(256); CRINKLE.repeat.set(3, 2); }
    if (!CELL) {
      CELL = canvasTex(512, 320, (g, w, h) => {
        g.fillStyle = '#d4d8de';
        g.fillRect(0, 0, w, h);
        const cols = 12;
        const rows = 7;
        const m = 8;
        const gap = 3;
        const cw = (w - m * 2 - gap * (cols - 1)) / cols;
        const ch = (h - m * 2 - gap * (rows - 1)) / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = m + c * (cw + gap);
            const y = m + r * (ch + gap);
            const grd = g.createLinearGradient(x, y, x + cw, y + ch);
            grd.addColorStop(0, '#1a2a56');
            grd.addColorStop(1, '#0c1532');
            g.fillStyle = grd;
            g.fillRect(x, y, cw, ch);
            g.fillStyle = 'rgba(190,200,220,0.35)';
            g.fillRect(x + cw * 0.33, y, 1, ch);
            g.fillRect(x + cw * 0.66, y, 1, ch);
          }
        }
      }, true);
    }
    const g = new T.Group();
    const gold = new T.MeshPhysicalMaterial({ color: 0xd9ac52, metalness: 1, roughness: 0.3, normalMap: CRINKLE, normalScale: new T.Vector2(0.85, 0.85) });
    const white = new T.MeshStandardMaterial({ color: 0xe9ebee, roughness: 0.55 });
    const dark = new T.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.45, metalness: 0.6 });
    const metal = new T.MeshStandardMaterial({ color: 0xb9bdc5, roughness: 0.32, metalness: 0.95 });
    const bus = new T.Mesh(new T.CylinderGeometry(1.12, 1.12, 2.3, 8), gold);
    bus.rotation.x = Math.PI / 2;
    bus.rotation.y = Math.PI / 8;
    bus.position.z = -3.1;
    g.add(bus);
    const ring = new T.Mesh(new T.CylinderGeometry(0.62, 0.92, 0.24, 48), metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = -1.98;
    g.add(ring);
    [-1, 1].forEach((sd) => {
      const rad = new T.Mesh(new T.BoxGeometry(1.25, 0.04, 1.85), white);
      rad.position.set(0, sd * 1.06, -3.1);
      g.add(rad);
    });
    const deck = new T.Mesh(new T.CylinderGeometry(1.12, 1.12, 0.06, 8), dark);
    deck.rotation.x = Math.PI / 2;
    deck.rotation.y = Math.PI / 8;
    deck.position.z = -4.28;
    g.add(deck);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const noz = new T.Mesh(new T.ConeGeometry(0.11, 0.26, 16, 1, true), metal);
      noz.rotation.x = -Math.PI / 2;
      noz.position.set(Math.cos(a) * 0.58, Math.sin(a) * 0.58, -4.42);
      g.add(noz);
    }
    const mainNoz = new T.Mesh(new T.ConeGeometry(0.22, 0.5, 24, 1, true), metal);
    mainNoz.rotation.x = -Math.PI / 2;
    mainNoz.position.z = -4.55;
    g.add(mainNoz);
    const dishProf = [];
    for (let i = 0; i <= 12; i++) { const r = (0.42 * i) / 12; dishProf.push(new T.Vector2(Math.max(0.0005, r), r * r * 0.9)); }
    const dish = new T.Mesh(new T.LatheGeometry(dishProf, 40), new T.MeshStandardMaterial({ color: 0xf1f2f4, roughness: 0.5, side: T.DoubleSide }));
    dish.position.set(0, 1.42, -3.55);
    dish.rotation.x = -0.65;
    g.add(dish);
    const boom = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.42, 8), metal);
    boom.position.set(0, 1.22, -3.55);
    g.add(boom);
    [-0.78, 0.78].forEach((x) => {
      const st = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 0.22), dark);
      st.position.set(x, -0.78, -2.5);
      g.add(st);
    });
    const cellM = new T.MeshPhysicalMaterial({ map: CELL, metalness: 0.25, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 });
    const backM = new T.MeshStandardMaterial({ color: 0xcdd1d7, roughness: 0.7 });
    [-1, 1].forEach((sd) => {
      const yoke = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.9, 8), metal);
      yoke.rotation.z = Math.PI / 2;
      yoke.position.set(sd * 1.55, 0, -3.1);
      g.add(yoke);
      for (let k = 0; k < 3; k++) {
        const panel = new T.Mesh(new T.BoxGeometry(1.66, 0.035, 1.25), [backM, backM, cellM, backM, backM, backM]);
        panel.position.set(sd * (2.15 + k * 1.72), 0, -3.1);
        g.add(panel);
      }
    });
    return g;
  }
  // spacecraft for a platform kind, flight axis +z
  function buildSpacecraft(kind) {
    const g = new T.Group();
    if (kind === 'orbital-no-return') {
      const b = buildBus();
      b.position.z = 3.1;
      g.add(b);
      return g;
    }
    const cap = buildCapsule({});
    cap.rotation.x = Math.PI / 2;
    g.add(cap);
    if (kind !== 'iss') g.add(buildBus());
    else {
      // unpressurised trunk with body-mounted arrays for station cargo
      const trunkM = new T.MeshStandardMaterial({ color: 0xdfe2e6, roughness: 0.6 });
      const trunk = new T.Mesh(new T.CylinderGeometry(1.33, 1.33, 2.2, 48, 1, true), trunkM);
      trunk.rotation.x = Math.PI / 2;
      trunk.position.z = -1.1;
      g.add(trunk);
      buildBus(); // makes sure the cell texture exists
      const cellM = new T.MeshPhysicalMaterial({ map: CELL, metalness: 0.25, roughness: 0.2, clearcoat: 1 });
      const arr = new T.Mesh(new T.CylinderGeometry(1.345, 1.345, 1.6, 48, 1, true, 0, Math.PI), cellM);
      arr.rotation.x = Math.PI / 2;
      arr.position.z = -1.1;
      g.add(arr);
    }
    return g;
  }

  /* ----------------------------------------------------------- launch pad */
  const TRUSS_TEX = canvasTex(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6f757e';
    g.lineCap = 'square';
    g.lineWidth = 14;
    g.beginPath(); g.moveTo(7, 0); g.lineTo(7, h); g.moveTo(w - 7, 0); g.lineTo(w - 7, h); g.stroke();
    g.lineWidth = 8;
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.lineWidth = 5;
    for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 64); g.moveTo(w, y); g.lineTo(0, y + 64); g.stroke(); }
  }, true, true);
  function buildPad(info) {
    const g = new T.Group();
    const k = Math.max(0.35, Math.min(1, (info.height || 70) / 70));
    const concrete = new T.MeshStandardMaterial({
      map: canvasTex(512, 512, (cg, w, h) => {
        reseed(1201);
        cg.fillStyle = '#7a7d82'; cg.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) { const v = 100 + Math.floor(srand() * 40); cg.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 3) + ',0.35)'; cg.fillRect(srand() * w, srand() * h, 2, 2); }
        cg.strokeStyle = 'rgba(40,40,44,0.5)'; cg.lineWidth = 2;
        for (let i = 1; i < 8; i++) { cg.beginPath(); cg.moveTo((i * w) / 8, 0); cg.lineTo((i * w) / 8, h); cg.moveTo(0, (i * h) / 8); cg.lineTo(w, (i * h) / 8); cg.stroke(); }
        cg.fillStyle = 'rgba(20,18,16,0.6)'; cg.beginPath(); cg.arc(w / 2, h / 2, w * 0.22, 0, Math.PI * 2); cg.fill();
      }, true),
      roughness: 0.95,
    });
    const steel = new T.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, metalness: 0.55 });
    const truss = new T.MeshStandardMaterial({ map: TRUSS_TEX, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.55, metalness: 0.6 });
    const padR = 28 * k;
    const pad = new T.Mesh(new T.CylinderGeometry(padR, padR * 1.14, 3, 8), concrete);
    pad.position.y = 1.5;
    g.add(pad);
    const trench = new T.Mesh(new T.BoxGeometry(8 * k, 0.2, padR * 1.6), new T.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 1 }));
    trench.position.set(0, 3.05, padR * 0.7);
    g.add(trench);
    if (info.tower) {
      const H = info.towerH;
      const tw = Math.max(2.4, 7 * k);
      const tower = new T.Group();
      const tex = TRUSS_TEX.clone();
      tex.needsUpdate = true;
      tex.repeat.set(1, H / 48);
      const lattice = new T.Mesh(new T.BoxGeometry(tw, H, tw), new T.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.55, metalness: 0.6 }));
      lattice.position.y = H / 2;
      tower.add(lattice);
      const core = new T.Mesh(new T.BoxGeometry(tw * 0.37, H, tw * 0.37), steel);
      core.position.y = H / 2;
      tower.add(core);
      for (let y = 12 * k; y < H; y += 12 * k) {
        const deck = new T.Mesh(new T.BoxGeometry(tw * 1.17, 0.4 * k, tw * 1.17), steel);
        deck.position.y = y;
        tower.add(deck);
      }
      const armLen = (info.radius || 1.8) + tw * 0.6 + 1.5 * k;
      const arm = new T.Mesh(new T.BoxGeometry(armLen, 2.2 * k, 2.4 * k), truss);
      arm.position.set(armLen / 2 + tw / 2, info.armY, 0);
      tower.add(arm);
      tower.position.set(-(info.radius || 1.8) - armLen - tw / 2 + 0.6, 3, 0);
      tower.userData.noShadow = true;
      g.add(tower);
    }
    const lampM = new T.MeshStandardMaterial({ color: 0x222428, emissive: new T.Color(2.4, 2.1, 1.7) });
    const glows = [];
    [[-24, -24], [24, -24], [-24, 24], [24, 24]].forEach(([x, z]) => {
      const mh = 34 * Math.max(0.6, k);
      const mast = new T.Mesh(new T.CylinderGeometry(0.35, 0.5, mh, 10), steel);
      mast.position.set(x * 1.6 * k, mh / 2, z * 1.6 * k);
      g.add(mast);
      const lamp = new T.Mesh(new T.BoxGeometry(2.2, 1.2, 0.5), lampM);
      lamp.position.set(x * 1.6 * k, mh + 0.3, z * 1.6 * k);
      lamp.lookAt(0, mh * 0.85, 0);
      g.add(lamp);
      const glow = new T.Sprite(new T.SpriteMaterial({ map: WARM_TEX, color: 0xffe6c4, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
      glow.position.set(x * 1.6 * k, mh + 0.5, z * 1.6 * k);
      glow.scale.set(5.5, 5.5, 1);
      g.add(glow);
      glows.push(glow);
    });
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // the open truss would throw striped shadows across the vehicle; it only receives
    g.traverse((o) => { if (o.userData && o.userData.noShadow) o.traverse((m) => { if (m.isMesh) m.castShadow = false; }); });
    g.userData = { lampMat: lampM, glows, mastH: 34 * Math.max(0.6, k), spread: 38 * k };
    return g;
  }

  /* ---------------------------------------------- reflection environments */
  const ENV_VS = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // mode: 'night' (sky gradient, city glow on the horizon, floodlight spots), 'day', 'space'
  function buildEnv(renderer, mode) {
    const pm = new T.PMREMGenerator(renderer);
    const sc = new T.Scene();
    const frag = {
      night: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.05, 0.07, 0.13), vec3(0.008, 0.012, 0.03), smoothstep(0.0, 0.7, h)); c = mix(c, vec3(0.025, 0.022, 0.02), smoothstep(0.0, -0.25, h)); c += vec3(0.28, 0.15, 0.06) * pow(max(-vD.x, 0.0), 2.0) * exp(-abs(h) * 7.0); c += vec3(0.18, 0.1, 0.05) * pow(max(vD.z, 0.0), 3.0) * exp(-abs(h) * 9.0); gl_FragColor = vec4(c, 1.0); }',
      day: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.62, 0.72, 0.86), vec3(0.22, 0.42, 0.78), smoothstep(0.0, 0.8, h)); c = mix(c, vec3(0.24, 0.22, 0.19), smoothstep(0.0, -0.2, h)); gl_FragColor = vec4(c, 1.0); }',
      space: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.004, 0.006, 0.012), vec3(0.20, 0.30, 0.48), smoothstep(0.05, -0.65, h)); c += vec3(0.55, 0.68, 0.95) * exp(-pow(h * 9.0, 2.0)) * 0.3; gl_FragColor = vec4(c, 1.0); }',
    }[mode] || '';
    sc.add(new T.Mesh(new T.SphereGeometry(50, 48, 24), new T.ShaderMaterial({ side: T.BackSide, vertexShader: ENV_VS, fragmentShader: frag })));
    if (mode === 'night') {
      [[-40, 14, 42], [42, 14, -40], [-42, 14, -40], [40, 14, 42], [-62, 26, 66], [56, 22, -62]].forEach(([x, y, z]) => {
        const m = new T.Mesh(new T.SphereGeometry(2.6, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(7, 6, 4.6) }));
        m.position.set(x, y, z);
        sc.add(m);
      });
    } else {
      const sun = new T.Mesh(new T.SphereGeometry(4, 16, 8), new T.MeshBasicMaterial({ color: new T.Color(40, 38, 34) }));
      sun.position.set(-20, 26, 30);
      sc.add(sun);
    }
    const tex = pm.fromScene(sc, 0.035).texture;
    pm.dispose();
    return tex;
  }

  function presetFor(vehicle, kind) {
    const v = String(vehicle || '').toLowerCase();
    if (/electron|haste/.test(v)) return 'electron';
    if (/shepard|suborbital/.test(v) || kind === 'suborbital') return 'new-shepard';
    if (kind === 'sounding-rocket' || /maser|texus|sounding|vsb|brant|terrier|orion|improved/.test(v)) return 'sounding';
    return 'falcon9';
  }
  function buildRocket(preset) {
    if (preset === 'electron') return electron();
    if (preset === 'new-shepard') return newShepard();
    if (preset === 'sounding') return soundingRocket();
    return falcon9();
  }

  window.OAModels = {
    presetFor, buildRocket, buildCapsule, buildBus, buildSpacecraft, buildPayloadCapsule, buildPad, buildEnv,
    canvasTex, radialTexture, DOT_TEX, GLOW_TEX, WARM_TEX,
  };
})();
