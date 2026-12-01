/* 表現層：three.js 場景、模型、特效、鏡頭。只讀取邏輯層狀態，不改遊戲規則。 */
import * as THREE from 'three';
import { CFG, C, R, N, idx, ix, iy, inB, clamp, rnd, cellOf, DIR4, DIR8, RADIO, HELIPAD, TYPES } from './config.js';
import { Feel, FX } from './fx.js';
import { Grid } from './grid.js';
import { lerpAngle, hash01 } from './physics.js';
import { Memory } from './memory.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { glowMaterial, zombieGeos, ZOMBIE_LOOK, playerGeos, ruinGeos, urbanGeos, compactCarGeo, skylineGeos, sandbagGeo, barrierGeo, rubbleGeo, scrapGeo, obstacleGeo, trapGeo, baitGeo, campfireGeo, weedGeo, radioTowerGeo, partGeo, heliGeos } from './models.js';
import { t as tr } from './i18n.js';
import { Sound } from './audio.js';

/** 風格化低面數材質：Phong（逐像素打光）讓手電筒光圈清楚；flatShading 呈現俐落切面 */
const phong = o => new THREE.MeshPhongMaterial(Object.assign({ shininess: 4, specular: 0x101420, flatShading: true }, o));

const MAX_BLOBS = 80;         // 腳下圓形陰影（殭屍用，一次畫完）的上限
const MAX_Z_INST = 64;        // 每型殭屍的 InstancedMesh 上限（全場上限 50 隻＋餘裕）
const MAX_OBS = 128;          // 障礙物 InstancedMesh 上限（一次放 3 格）
const MAX_TRAP = 64;          // 陷阱 InstancedMesh 上限
const MAX_BAIT = 32;          // 誘餌 InstancedMesh 上限
const MAX_SCRAP = 32;         // 材料箱 InstancedMesh 上限
const MAX_PARTS = 90;         // 粒子合批上限（InstancedMesh）
const MAX_SPEED_LINES = 18;   // 速度線合批上限（InstancedMesh）
const MAX_EMBERS = 10;        // 營火火星合批上限（InstancedMesh）
const MIST_COUNT = 34;        // 飄動霧團數量（合併為單一 InstancedMesh）

// 每幀共用的暫存物件，避免在 sync 迴圈裡反覆 new 造成 GC 抖動
const _m4 = new THREE.Matrix4(), _mG = new THREE.Matrix4(), _mBody = new THREE.Matrix4(), _mTorso = new THREE.Matrix4(), _mPart = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);
const _qAlert = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
const _qRing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const _qTop = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.45);
const _v3 = new THREE.Vector3(), _v3b = new THREE.Vector3(), _v3c = new THREE.Vector3(), _col = new THREE.Color();

/* =====================================================================
 * 表現層：Three.js
 * ===================================================================== */
export const W2 = (x, y) => [x - C / 2, y - R / 2];
export const yawOf = a => Math.PI / 2 - a;

export const View = {
  r: null, scene: null, cam: null, sun: null, shake: 0, zMap: new Map(), sMap: new Map(), scMap: new Map(), corpses: [], parts: [],
  zPools: { rusher: [], tracker: [], breaker: [], runner: [] }, sPools: { obstacle: [], trap: [], bait: [] }, scPool: [],
  camLook: null, camDir: null, camDist: 20, portrait: false, rocksMesh: null,

  init() {
    const cv = document.getElementById('cv');
    // 手機：解析度上限 1.25 倍。實測幀時間幾乎跟像素數成正比（陰影、光源的影響小很多），高 DPI 螢幕畫 2 倍不划算
    this.mobile = window.matchMedia('(pointer: coarse)').matches;
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 2));
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0b1222);
    this.scene.fog = new THREE.Fog(0x0b1222, 18, 36);   // 依鏡頭距離在 resize 裡調整（冷藍夜霧，呼應示意圖）
    this.cam = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
    this.camDir = new THREE.Vector3(0, 0.82, 0.57).normalize();
    this.camLook = new THREE.Vector3();
    // 夜晚：深藍冷色月光＋環境光，主要靠手電筒照路，殭屍發光眼睛在暗霧中特別醒目
    this.scene.add(new THREE.HemisphereLight(0x7c9fe0, 0x1a2030, 0.42));
    const sun = new THREE.DirectionalLight(0xaec6ff, 0.28);
    sun.castShadow = !this.mobile; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0015;
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
    this.scene.add(sun, sun.target); this.sun = sun;
    // 手電筒：從角色胸口往面向的方向照，建築與車輛會擋住光（有陰影）。角度放寬、瞄準點拉近，光圈從腳前就開始亮
    this.flash = new THREE.SpotLight(0xf6f9ff, 3.4, 12.5, 0.72, 0.55, 1.1);
    this.flash.castShadow = true; this.flash.shadow.mapSize.set(512, 512); this.flash.shadow.bias = -0.002;
    Object.assign(this.flash.shadow.camera, { near: 0.3, far: 13.5 });
    this.scene.add(this.flash, this.flash.target);
    // 角色身上的暖光：看得清自己，背後貼身的殭屍也看得到
    this.pLight = new THREE.PointLight(0xffb478, 1.55, 5.5, 1.3); this.scene.add(this.pLight);
    // 營火：無線電據點的照明，標題畫面和遊戲中一眼就找得到據點（固定位置、會閃爍）
    this.fireLight = new THREE.PointLight(0xff8830, 2.5, 9.5, 1.3); this.scene.add(this.fireLight);
    // 即時光源只留這 5 個（環境、月光、手電筒、身邊暖光、營火）：每多一個光源，每個像素都要多算一次，手機最吃這個。
    // 無線電燈光、直升機探照燈改用「地面發光貼圖」假裝，看起來差不多、幾乎不花效能。
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gg = gc.getContext('2d');
    const grd = gg.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = grd; gg.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(gc);
    this.makeShared(); this.makeArena(); this.makePlayer(); this.makePools(); this.makeSpeedLines(); this.makeOverlay(); this.makeRadio(); this.makeHeli(); this.prewarmPools();
    // 霧團貼圖：柔邊圓形，全部 34 團合併成單一 InstancedMesh（34 draw call → 1）
    const fc = document.createElement('canvas'); fc.width = fc.height = 64; const fg = fc.getContext('2d');
    const gr = fg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(175,198,235,0.9)'); gr.addColorStop(1, 'rgba(175,198,235,0)');
    fg.fillStyle = gr; fg.fillRect(0, 0, 64, 64);
    const ft = new THREE.CanvasTexture(fc);
    this.mistMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: ft, color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, fog: false }),
      MIST_COUNT
    );
    this.mistMesh.frustumCulled = false;
    this.mist = [];
    for (let k = 0; k < MIST_COUNT; k++) {
      const a = Math.random() * 6.283, r = 6 + Math.random() * 10, s = 4 + Math.random() * 4;
      this.mist.push({
        x: Math.cos(a) * r, y: 0.5 + Math.random() * 0.8, z: Math.sin(a) * r,
        sx: s, sy: s * 0.55, vx: (Math.random() - 0.5) * 0.4, vz: (Math.random() - 0.5) * 0.4,
      });
      this.mistMesh.setColorAt(k, _col.setScalar(0.65 + Math.random() * 0.55));
    }
    if (this.mistMesh.instanceColor) this.mistMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.mistMesh);
    this.cv = cv;
    this.lastW = 0; this.lastH = 0;
    this.resize();
    const onResize = () => this.resize();
    setTimeout(onResize, 120);
    setTimeout(onResize, 450);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => { this.resize(); setTimeout(onResize, 250); });
    window.visualViewport && window.visualViewport.addEventListener('resize', onResize);
    window.addEventListener('pageshow', () => { this.resize(); setTimeout(onResize, 200); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.resize(); setTimeout(onResize, 200); } });
    // iOS PWA 切到背景或冷啟動時 WebGL context 可能遺失，允許瀏覽器自動復原並重畫貼圖
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ctxLost = true; });
    cv.addEventListener('webglcontextrestored', () => { this.ctxLost = false; this.resize(); this.paintFloor(); this.drawOverlay(); });
  },
  resize() {
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
    const w = Math.round(Math.max(this.cv?.clientWidth || 0, window.innerWidth || 0));
    const h = Math.round(Math.max(this.cv?.clientHeight || 0, window.innerHeight || 0));
    if (w < 2 || h < 2) return;   // iOS PWA 冷啟動瞬間視窗可能是 0×0，跳過以免算出 NaN 導致白畫面／黑畫面
    this.lastW = w; this.lastH = h;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.portrait = h > w; Game.portrait = this.portrait;
    this.camDir.set(this.portrait ? 0.57 : 0, 0.82, this.portrait ? 0 : 0.57).normalize();
    const want = this.portrait ? 12 : 19;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect);
    this.camDist = clamp((want / 2) / Math.tan(hf / 2), 11, 28);
    this.scene.fog.near = this.camDist * 0.9; this.scene.fog.far = this.camDist * 1.55;   // 畫面上緣（遠處）漸漸沒入霧裡
    UI.sizeMinimap && UI.sizeMinimap();
  },

  makeArena() {
    // 地板：整張地圖一張貼圖（每局重畫，見 paintFloor），不會有重複貼圖的感覺
    this.floorCv = document.createElement('canvas'); this.floorCv.width = C * 32; this.floorCv.height = R * 32;
    this.floorTex = new THREE.CanvasTexture(this.floorCv); this.floorTex.generateMipmaps = false; this.floorTex.minFilter = THREE.LinearFilter;
    // Phong 是逐像素打光，地板不需要切成 C×R 格（2400 → 2 個三角形）；shininess 設 1 避開手機 GPU 上 pow(0,0) 產生 NaN 雜點
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(C, R, 1, 1), new THREE.MeshPhongMaterial({ map: this.floorTex, shininess: 1, specular: 0x000000 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    const out = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshPhongMaterial({ color: 0x101624, shininess: 1, specular: 0x000000 }));
    out.rotation.x = -Math.PI / 2; out.position.y = -0.02; this.scene.add(out);
    // 外牆：都市水泥圍牆＋鐵欄柱
    const wm = phong({ color: 0x3b4152 }), wt = phong({ color: 0x525a6e }), pm = phong({ color: 0x333a4a });
    const mk = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.05, d), wm); m.position.set(x, 0.525, z); m.castShadow = m.receiveShadow = true; this.scene.add(m);
      const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.08, d + 0.12), wt); t.position.set(x, 1.09, z); this.scene.add(t);
    };
    mk(C + 2, 1, 0, -R / 2 - 0.5); mk(C + 2, 1, 0, R / 2 + 0.5); mk(1, R, -C / 2 - 0.5, 0); mk(1, R, C / 2 + 0.5, 0);
    const posts = [];
    for (let x = -C / 2 - 0.5; x <= C / 2 + 0.5; x += 4) posts.push([x, -R / 2 - 0.5], [x, R / 2 + 0.5]);
    for (let z = -R / 2 + 3.5; z < R / 2; z += 4) posts.push([-C / 2 - 0.5, z], [C / 2 + 0.5, z]);
    const pi = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 5), pm, posts.length), mt = new THREE.Matrix4();
    posts.forEach(([x, z], k) => { mt.makeTranslation(x, 1.52, z); pi.setMatrixAt(k, mt); });
    this.scene.add(pi);

    // 場外荒涼都市天際線：圍牆外圍一圈高大廢棄公寓、雙層商店、歪斜路燈與荒野灌木叢
    const sky = skylineGeos();
    this.skyline = sky;
    const skyMat = phong({ vertexColors: true });
    const apts = [], stores = [], lamps = [], bushes = [];
    const pushBldg = (x, z, rot, k) => {
      const isStore = (k % 3 === 1);
      const sy = 0.85 + hash01(k, 71) * 0.55;
      const col = new THREE.Color().setHSL(0.58 + (hash01(k, 73) - 0.5) * 0.14, 0.12 + hash01(k, 74) * 0.08, 0.24 + hash01(k, 75) * 0.1);
      (isStore ? stores : apts).push({ pos: new THREE.Vector3(x, 0, z), rot, scale: new THREE.Vector3(1.0 + hash01(k, 72) * 0.25, sy, 1.0), col });
    };
    let bk = 1;
    // 上下兩排城市街屋天際線
    for (let x = -C / 2 - 3; x <= C / 2 + 3; x += 4.2) {
      pushBldg(x + (hash01(bk, 1) - 0.5) * 0.7, -R / 2 - 3.2 - hash01(bk, 2) * 1.4, 0, bk++);
      pushBldg(x + (hash01(bk, 3) - 0.5) * 0.7, R / 2 + 3.2 + hash01(bk, 4) * 1.4, Math.PI, bk++);
      if (bk % 2 === 0) {
        lamps.push({ pos: new THREE.Vector3(x, 0, -R / 2 - 1.35), rot: Math.PI / 2, scale: new THREE.Vector3(1, 1, 1), col: new THREE.Color(0xffffff) });
        lamps.push({ pos: new THREE.Vector3(x + 1.5, 0, R / 2 + 1.35), rot: -Math.PI / 2, scale: new THREE.Vector3(1, 1, 1), col: new THREE.Color(0xffffff) });
      }
      bushes.push({ pos: new THREE.Vector3(x + 1.2, 0, -R / 2 - 1.25), rot: hash01(bk, 9) * 6.28, scale: new THREE.Vector3(1.1, 1.0, 1.1), col: new THREE.Color(0xffffff) });
      bushes.push({ pos: new THREE.Vector3(x - 1.0, 0, R / 2 + 1.25), rot: hash01(bk, 10) * 6.28, scale: new THREE.Vector3(1.1, 1.0, 1.1), col: new THREE.Color(0xffffff) });
    }
    // 左右兩排城市街屋天際線
    for (let z = -R / 2; z <= R / 2; z += 4.2) {
      pushBldg(-C / 2 - 3.2 - hash01(bk, 5) * 1.4, z + (hash01(bk, 6) - 0.5) * 0.7, Math.PI / 2, bk++);
      pushBldg(C / 2 + 3.2 + hash01(bk, 7) * 1.4, z + (hash01(bk, 8) - 0.5) * 0.7, -Math.PI / 2, bk++);
      if (bk % 2 === 0) {
        lamps.push({ pos: new THREE.Vector3(-C / 2 - 1.35, 0, z), rot: 0, scale: new THREE.Vector3(1, 1, 1), col: new THREE.Color(0xffffff) });
        lamps.push({ pos: new THREE.Vector3(C / 2 + 1.35, 0, z), rot: Math.PI, scale: new THREE.Vector3(1, 1, 1), col: new THREE.Color(0xffffff) });
      }
      bushes.push({ pos: new THREE.Vector3(-C / 2 - 1.25, 0, z + 1.1), rot: hash01(bk, 11) * 6.28, scale: new THREE.Vector3(1.1, 1.0, 1.1), col: new THREE.Color(0xffffff) });
      bushes.push({ pos: new THREE.Vector3(C / 2 + 1.25, 0, z - 1.1), rot: hash01(bk, 12) * 6.28, scale: new THREE.Vector3(1.1, 1.0, 1.1), col: new THREE.Color(0xffffff) });
    }
    const mkSkyInst = (geo, list, matUse) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, matUse, list.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), mx = new THREE.Matrix4();
      list.forEach((o, k) => { q.setFromAxisAngle(up, o.rot); mx.compose(o.pos, q, o.scale); m.setMatrixAt(k, mx); m.setColorAt(k, o.col); });
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    };
    mkSkyInst(sky.apt, apts, skyMat);
    mkSkyInst(sky.store, stores, skyMat);
    mkSkyInst(sky.lamp, lamps, this.zMat);
    mkSkyInst(sky.bush, bushes, skyMat);

    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.32, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.y = 0.03; this.scene.add(this.marker);
  },

  /** 每局重建：把 Grid.rock 群組為商店、住家、廢棄汽車、街頭小亭與雜物堆；Grid.low 畫成水泥護欄與沙包；
   *  全部用 InstancedMesh 批次繪製（維持低 draw call），且嚴格貼齊原本格子碰撞範圍。 */
  hideLow(i) {
    const ref = this.lowRefs && this.lowRefs.get(i);
    if (!ref) return;
    const anyLeft = ref.cells.some(c => Grid.low[c]);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ref.rot);
    const sc = anyLeft ? new THREE.Vector3(ref.scale.x, ref.scale.y * 0.45, ref.scale.z) : new THREE.Vector3(0, 0, 0);
    mat.compose(ref.pos, q, sc);
    ref.mesh.setMatrixAt(ref.k, mat);
    ref.mesh.instanceMatrix.needsUpdate = true;
  },
  buildRocks() {
    for (const m of this.envMeshes || []) { this.scene.remove(m); m.dispose && m.dispose(); }
    this.envMeshes = [];
    if (!this.envGeo) {
      this.envGeo = {
        ruins: ruinGeos(), urban: urbanGeos(), car: compactCarGeo(), sand: sandbagGeo(), barrier: barrierGeo(),
        rubble: rubbleGeo(), weed: weedGeo(), bush: this.skyline.bush, mat: phong({ vertexColors: true }),
      };
    }
    // 都市道路位置（先決定，好讓汽車優先出現在馬路附近，建築物出現在街區內）
    this.roads = {
      h1: Math.round(R * (0.24 + Math.random() * 0.06)),
      h2: Math.round(R * (0.70 + Math.random() * 0.06)),
      v1: Math.round(C * (0.24 + Math.random() * 0.06)),
      v2: Math.round(C * (0.70 + Math.random() * 0.06)),
    };
    const nearRoad = (gx, gy) =>
      Math.abs(gy - this.roads.h1) <= 2.3 || Math.abs(gy - this.roads.h2) <= 2.3 ||
      Math.abs(gx - this.roads.v1) <= 2.3 || Math.abs(gx - this.roads.v2) <= 2.3;

    const E = this.envGeo, mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const inst = (geo, list, shadow) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(geo, E.mat, list.length);
      list.forEach((o, k) => { q.setFromAxisAngle(up, o.rot); mat.compose(o.pos, q, o.scale); m.setMatrixAt(k, mat); m.setColorAt(k, o.col); });
      m.count = list.length; m.castShadow = shadow; m.receiveShadow = true;
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m); this.envMeshes.push(m);
      return m;
    };

    // 都市建築色盤（冷灰混凝土、暗紅磚、暖灰灰泥、藍灰店面）與可翻越廢棄轎車色盤
    const BLDG_COLS = [0x5d6475, 0x6b5c58, 0x56616e, 0x736c62, 0x4e5869, 0x705852];
    const CAR_COLS = [0xb88b2e, 0x8f3834, 0x3a5170, 0x6c7582, 0x455e4c, 0x7c7468];
    const pickCol = (arr, seed, jitter = 0.04) => {
      const c = new THREE.Color(arr[(hash01(seed, 31) * arr.length) | 0]);
      c.offsetHSL(0, 0, (hash01(seed, 33) - 0.5) * jitter);
      return c;
    };

    const used = new Uint8Array(N);
    const shop2x2 = [], house2x2 = [], shop2x1 = [], house2x1 = [];
    const ruins = [[], [], []];

    // 1. 先配對 2×2 區塊 → 街角商店（shop2x2）或住家公寓（house2x2）
    for (let y = 0; y < R - 1; y++) {
      for (let x = 0; x < C - 1; x++) {
        const i0 = idx(x, y), i1 = idx(x + 1, y), i2 = idx(x, y + 1), i3 = idx(x + 1, y + 1);
        if (!Grid.rock[i0] || !Grid.rock[i1] || !Grid.rock[i2] || !Grid.rock[i3]) continue;
        if (used[i0] || used[i1] || used[i2] || used[i3]) continue;
        used[i0] = used[i1] = used[i2] = used[i3] = 1;
        const [wx, wz] = W2(x + 1, y + 1);
        const rots = [0, 0, Math.PI / 2, -Math.PI / 2];
        const rot = rots[(hash01(i0, 13) * rots.length) | 0];
        const sy = 0.88 + hash01(i0, 7) * 0.22;
        const entry = { pos: new THREE.Vector3(wx, 0, wz), rot, scale: new THREE.Vector3(1, sy, 1), col: pickCol(BLDG_COLS, i0, 0.06) };
        if (hash01(i0, 17) < 0.52) shop2x2.push(entry); else house2x2.push(entry);
      }
    }

    // 2. 再配對 2×1（橫向或直向）→ 全部作為實體街邊小店或連棟住家（確保 Grid.rock 一律不可翻越、視覺明確）
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < C; x++) {
        const i0 = idx(x, y);
        if (!Grid.rock[i0] || used[i0]) continue;
        const canH = x + 1 < C && Grid.rock[idx(x + 1, y)] && !used[idx(x + 1, y)];
        const canV = y + 1 < R && Grid.rock[idx(x, y + 1)] && !used[idx(x, y + 1)];
        if (!canH && !canV) continue;
        const horiz = canH && (!canV || hash01(i0, 19) < 0.5);
        const i1 = horiz ? idx(x + 1, y) : idx(x, y + 1);
        used[i0] = used[i1] = 1;
        const gx = horiz ? x + 1 : x + 0.5, gy = horiz ? y + 0.5 : y + 1;
        const [wx, wz] = W2(gx, gy);
        const baseRot = horiz ? 0 : (hash01(i0, 23) < 0.5 ? Math.PI / 2 : -Math.PI / 2);
        const sy = 0.88 + hash01(i0, 7) * 0.24;
        const entry = { pos: new THREE.Vector3(wx, 0, wz), rot: baseRot, scale: new THREE.Vector3(1, sy, 1), col: pickCol(BLDG_COLS, i0, 0.06) };
        if (hash01(i0, 43) < 0.5) shop2x1.push(entry); else house2x1.push(entry);
      }
    }

    // 3. 剩餘 1×1 障礙 → 街頭小亭／崩塌建築殘角／垃圾箱與生鏽油桶
    for (let i = 0; i < N; i++) {
      if (!Grid.rock[i] || used[i]) continue;
      const [wx, wz] = W2(ix(i) + 0.5, iy(i) + 0.5), v = hash01(i, 11);
      const kind = v < 0.34 ? 0 : v < 0.70 ? 1 : 2;
      const h = kind === 2 ? 0.95 + hash01(i, 7) * 0.2 : 0.8 + hash01(i, 7) * 0.45;
      ruins[kind].push({
        pos: new THREE.Vector3(wx, 0, wz),
        rot: ((hash01(i, 13) * 4) | 0) * Math.PI / 2,
        scale: new THREE.Vector3(0.98, h, 0.98),
        col: kind === 2 ? new THREE.Color(0xffffff) : pickCol(BLDG_COLS, i, 0.08),
      });
    }

    inst(E.urban.shop2x2, shop2x2, true);
    inst(E.urban.house2x2, house2x2, true);
    inst(E.urban.shop2x1, shop2x1, true);
    inst(E.urban.house2x1, house2x1, true);
    ruins.forEach((list, k) => inst(E.ruins[k], list, true));

    // 矮牆（可翻越 Grid.low）：連續 2×1 格優先做成可翻越的「低矮廢棄小轎車」，其餘做成紐澤西水泥護欄與沙包
    this.lowRefs = new Map();
    const lowUsed = new Uint8Array(N);
    const cars = [], sand = [], barriers = [];
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < C; x++) {
        const i0 = idx(x, y);
        if (!Grid.low[i0] || lowUsed[i0]) continue;
        const canH = x + 1 < C && Grid.low[idx(x + 1, y)] && !lowUsed[idx(x + 1, y)];
        const canV = y + 1 < R && Grid.low[idx(x, y + 1)] && !lowUsed[idx(x, y + 1)];
        if (!canH && !canV) continue;
        const horiz = canH && (!canV || hash01(i0, 57) < 0.5);
        const gx = horiz ? x + 1 : x + 0.5, gy = horiz ? y + 0.5 : y + 1;
        const onRoad = nearRoad(gx, gy);
        // 馬路旁與部分空地的 2×1 矮牆變成可翻越廢棄小轎車
        if (hash01(i0, 59) < (onRoad ? 0.68 : 0.42)) {
          const i1 = horiz ? idx(x + 1, y) : idx(x, y + 1);
          lowUsed[i0] = lowUsed[i1] = 1;
          const [wx, wz] = W2(gx, gy);
          const flip = hash01(i0, 23) < 0.5 ? 0 : Math.PI;
          const jitter = (hash01(i0, 37) - 0.5) * 0.14;
          cars.push({ pos: new THREE.Vector3(wx, 0, wz), rot: (horiz ? 0 : Math.PI / 2) + flip + jitter, scale: new THREE.Vector3(1, 1, 1), col: pickCol(CAR_COLS, i0, 0.08), cells: [i0, i1] });
        }
      }
    }
    for (let i = 0; i < N; i++) {
      if (!Grid.low[i] || lowUsed[i]) continue;
      const [x, z] = W2(ix(i) + 0.5, iy(i) + 0.5), x0 = ix(i), y0 = iy(i);
      const horiz = (inB(x0 - 1, y0) && Grid.low[idx(x0 - 1, y0)]) || (inB(x0 + 1, y0) && Grid.low[idx(x0 + 1, y0)]);
      const rot = (horiz ? 0 : Math.PI / 2) + (hash01(i, 9) - 0.5) * 0.08;
      if (nearRoad(x0, y0) || hash01(i, 53) < 0.55) {
        barriers.push({ pos: new THREE.Vector3(x, 0, z), rot, scale: new THREE.Vector3(1, 0.96 + hash01(i, 4) * 0.1, 1), col: new THREE.Color().setHSL(0.6, 0.08, 0.52 + hash01(i, 9) * 0.08), cells: [i] });
      } else {
        sand.push({ pos: new THREE.Vector3(x, 0, z), rot, scale: new THREE.Vector3(1, 0.95 + hash01(i, 4) * 0.14, 1), col: new THREE.Color().setHSL(0.1, 0.28, 0.5 + hash01(i, 9) * 0.08), cells: [i] });
      }
    }
    const regLow = (mesh, list) => mesh && list.forEach((o, k) => {
      const ref = { mesh, k, pos: o.pos, rot: o.rot, scale: o.scale, cells: o.cells };
      for (const c of o.cells) this.lowRefs.set(c, ref);
      if (o.cells.length === 2) { Grid.lowPair[o.cells[0]] = o.cells[1]; Grid.lowPair[o.cells[1]] = o.cells[0]; }
    });
    regLow(inst(E.car, cars, true), cars);
    regLow(inst(E.sand, sand, true), sand);
    regLow(inst(E.barrier, barriers, true), barriers);

    // 碎石：撒在建築與廢墟旁的空地上（純裝飾，不擋路）
    const rub = [], bushes = [];
    for (let i = 0; i < N; i++) {
      if (Grid.rock[i] || Grid.low[i]) continue;
      let near = 0; for (const [dx, dy] of DIR4) { const x = ix(i) + dx, y = iy(i) + dy; if (inB(x, y) && Grid.rock[idx(x, y)]) near++; }
      if (!near) continue;
      if (hash01(i, 21) < 0.45) {
        const [x, z] = W2(ix(i) + 0.2 + hash01(i, 22) * 0.6, iy(i) + 0.2 + hash01(i, 23) * 0.6);
        rub.push({ pos: new THREE.Vector3(x, 0, z), rot: hash01(i, 24) * 6.28, scale: new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + hash01(i, 25) * 0.6),
          col: new THREE.Color().setHSL(0.62, 0.08, 0.44 + hash01(i, 26) * 0.1) });
      } else if (hash01(i, 61) < 0.16) {
        // 建築牆腳的荒野低面數灌木叢（小巧裝飾，呼應示意圖前景的深綠切面葉叢）
        const [x, z] = W2(ix(i) + 0.25 + hash01(i, 62) * 0.5, iy(i) + 0.25 + hash01(i, 63) * 0.5);
        bushes.push({ pos: new THREE.Vector3(x, 0, z), rot: hash01(i, 64) * 6.28, scale: new THREE.Vector3(1, 1, 1).multiplyScalar(0.45 + hash01(i, 65) * 0.28), col: new THREE.Color(0xffffff) });
      }
    }
    inst(E.rubble, rub, false);
    inst(E.bush, bushes, false);

    // 雜草：從裂縫和廢墟腳邊長出來（避開營火與無線電周圍）
    const weeds = [];
    for (let i = 0; i < N; i++) {
      if (Grid.rock[i] || Grid.low[i] || hash01(i, 41) > 0.16) continue;
      if (Math.hypot(ix(i) + 0.5 - RADIO.x, iy(i) + 0.5 - RADIO.y) < 3.5) continue;
      const [x, z] = W2(ix(i) + hash01(i, 42), iy(i) + hash01(i, 43));
      weeds.push({ pos: new THREE.Vector3(x, 0, z), rot: hash01(i, 44) * 6.28, scale: new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + hash01(i, 45) * 0.8),
        col: new THREE.Color().setHSL(0.26 + hash01(i, 46) * 0.06, 0.32, 0.28 + hash01(i, 47) * 0.1) });
    }
    inst(E.weed, weeds, false);
    this.paintFloor();
  },

  /** 地板：荒涼都市街區地面（雙向柏油大馬路、人行道磚與路緣石、斑馬線、車道虛線、裂縫、水窪、人孔蓋）。
   *  每局重畫一次；建築與車輛下方畫接觸陰影與灰塵，讓場景物件穩穩「站」在地上。 */
  paintFloor() {
    const S = 32, g = this.floorCv.getContext('2d'), W = C * S, H = R * S, rnd01 = Math.random;
    const blot = (x, y, r, c, sy = 1) => { g.save(); g.translate(x, y); g.scale(1, sy); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); };
    const noise = (cols, rows, alpha, col) => {
      const c = document.createElement('canvas'); c.width = cols; c.height = rows; const cg = c.getContext('2d');
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { cg.fillStyle = `rgba(${col},${(rnd01() * alpha).toFixed(3)})`; cg.fillRect(x, y, 1, 1); }
      g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, W, H);
    };
    // 底色：荒廢都市水泥街區地坪
    g.fillStyle = '#2d3242'; g.fillRect(0, 0, W, H);
    noise(16, 12, 0.42, '14,17,28'); noise(16, 12, 0.16, '110,120,145'); noise(64, 48, 0.2, '10,12,20');

    // 人行道水泥方磚格紋（淡淡的都市地磚感）
    g.strokeStyle = 'rgba(12,15,24,.22)'; g.lineWidth = 1.5;
    for (let x = 0; x < W; x += S * 1.5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += S * 1.5) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }

    // 都市十字大馬路（兩條橫向＋兩條直向柏油路，搭配路緣石、人行道與車道標線）
    const Rds = this.roads || { h1: R * 0.26, h2: R * 0.74, v1: C * 0.26, v2: C * 0.74 };
    const hList = [Rds.h1 * S, Rds.h2 * S], vList = [Rds.v1 * S, Rds.v2 * S];
    const rw = S * 1.95;   // 半路寬（總路寬約 3.9 格）
    const drawSidewalk = (hor, at) => {
      g.fillStyle = 'rgba(92,98,116,.38)';
      if (hor) { g.fillRect(0, at - rw - S * 0.65, W, S * 0.65); g.fillRect(0, at + rw, W, S * 0.65); }
      else { g.fillRect(at - rw - S * 0.65, 0, S * 0.65, H); g.fillRect(at + rw, 0, S * 0.65, H); }
      // 路緣石邊線
      g.fillStyle = 'rgba(155,165,185,.22)';
      if (hor) { g.fillRect(0, at - rw - 3, W, 3); g.fillRect(0, at + rw, W, 3); }
      else { g.fillRect(at - rw - 3, 0, 3, H); g.fillRect(at + rw, 0, 3, H); }
    };
    const drawAsphalt = (hor, at) => {
      g.fillStyle = '#1b1f2c';
      if (hor) g.fillRect(0, at - rw, W, rw * 2); else g.fillRect(at - rw, 0, rw * 2, H);
    };
    const drawMarkings = (hor, at) => {
      const len = hor ? W : H;
      for (let d = 10; d < len; d += 44) {
        if (rnd01() < 0.2) continue;
        // 路口中央不畫車道虛線
        const inCross = (hor ? vList : hList).some(c => Math.abs(d - c) < rw * 1.15);
        if (inCross) continue;
        g.fillStyle = `rgba(222,196,112,${0.26 + rnd01() * 0.14})`;
        if (hor) g.fillRect(d, at - 2.5, 24, 5); else g.fillRect(at - 2.5, d, 5, 24);
      }
      // 路肩白線
      g.fillStyle = 'rgba(215,222,235,.14)';
      for (let d = 0; d < len; d += 12) {
        if (rnd01() < 0.22) continue;
        if (hor) { g.fillRect(d, at - rw + 6, 10, 2); g.fillRect(d, at + rw - 8, 10, 2); }
        else { g.fillRect(at - rw + 6, d, 2, 10); g.fillRect(at + rw - 8, d, 2, 10); }
      }
    };
    for (const y of hList) drawSidewalk(true, y);
    for (const x of vList) drawSidewalk(false, x);
    for (const y of hList) drawAsphalt(true, y);
    for (const x of vList) drawAsphalt(false, x);
    for (const y of hList) drawMarkings(true, y);
    for (const x of vList) drawMarkings(false, x);

    // 十字路口斑馬線
    g.fillStyle = 'rgba(215,222,235,.22)';
    for (const y of hList) {
      for (const x of vList) {
        for (let k = -3; k <= 3; k++) {
          g.fillRect(x + rw + 6, y + k * 14 - 4, 24, 7);
          g.fillRect(x - rw - 30, y + k * 14 - 4, 24, 7);
          g.fillRect(x + k * 14 - 4, y + rw + 6, 7, 24);
          g.fillRect(x + k * 14 - 4, y - rw - 30, 7, 24);
        }
      }
    }

    // 泥土、水窪、油污、苔蘚斑塊（荒廢感；避開營火與無線電周邊，避免強光下出現雜色斑點）
    const [rx, rz] = [RADIO.x * S, RADIO.y * S], nearBase = (x, y, r) => Math.hypot(x - rx, y - rz) < S * 4.5 + r;
    for (let k = 0; k < 18; k++) { const x = rnd01() * W, y = rnd01() * H, r = 38 + rnd01() * 82; if (!nearBase(x, y, r)) blot(x, y, r, 'rgba(65,54,40,.24)', 0.6 + rnd01() * 0.6); }
    for (let k = 0; k < 12; k++) { const x = rnd01() * W, y = rnd01() * H, r = 18 + rnd01() * 34; if (!nearBase(x, y, r)) { blot(x, y, r, 'rgba(8,14,32,.62)', 0.55); blot(x - r * 0.2, y - r * 0.1, r * 0.5, 'rgba(130,155,210,.1)', 0.4); } }
    for (let k = 0; k < 14; k++) { const x = rnd01() * W, y = rnd01() * H, r = 20 + rnd01() * 48; if (!nearBase(x, y, r)) blot(x, y, r, 'rgba(5,7,12,.45)', 0.7); }
    for (let k = 0; k < 10; k++) { const x = rnd01() * W, y = rnd01() * H, r = 18 + rnd01() * 32; if (!nearBase(x, y, r)) blot(x, y, r, 'rgba(42,72,36,.24)', 0.8); }

    // 柏油大裂縫（呼應示意圖前景崩裂的路面）
    g.strokeStyle = 'rgba(6,8,15,.72)'; g.lineCap = 'round';
    const crack = (x, y, a, w, depth) => {
      g.beginPath(); g.moveTo(x, y); g.lineWidth = w;
      const n = 5 + rnd01() * 7;
      for (let j = 0; j < n; j++) {
        a += (rnd01() - 0.5) * 1.1; x += Math.cos(a) * 12; y += Math.sin(a) * 12; g.lineTo(x, y);
        if (depth < 2 && rnd01() < 0.18) { g.stroke(); crack(x, y, a + (rnd01() < 0.5 ? 1 : -1) * (0.6 + rnd01()), w * 0.6, depth + 1); g.beginPath(); g.moveTo(x, y); g.lineWidth = w; }
      }
      g.stroke();
    };
    for (let k = 0; k < 44; k++) crack(rnd01() * W, rnd01() * H, rnd01() * 6.28, 1.8 + rnd01() * 1.6, 0);

    // 馬路上的人孔蓋
    for (let k = 0; k < 6; k++) {
      const onH = k % 2 === 0;
      const x = onH ? rnd01() * W : vList[k % vList.length] + (rnd01() - 0.5) * rw;
      const y = onH ? hList[k % hList.length] + (rnd01() - 0.5) * rw : rnd01() * H;
      g.fillStyle = 'rgba(30,34,44,.92)'; g.beginPath(); g.arc(x, y, 10, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(115,122,140,.4)'; g.lineWidth = 2; g.stroke();
      g.beginPath(); for (let d = -6; d <= 6; d += 4) { g.moveTo(x - 7, y + d); g.lineTo(x + 7, y + d); } g.stroke();
    }

    // 無線電旁：直升機停機坪（救援直升機會降在這裡）
    const [hx, hy] = [HELIPAD.x * S, HELIPAD.y * S];
    g.strokeStyle = 'rgba(230,220,160,.25)'; g.lineWidth = 5; g.beginPath(); g.arc(hx, hy, S * 1.9, 0, 6.283); g.stroke();
    g.fillStyle = 'rgba(230,220,160,.22)'; g.font = `900 ${S * 1.9}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', hx, hy + 2);

    // 建築、汽車與矮牆腳邊：灰塵＋接觸陰影
    for (let i = 0; i < N; i++) {
      const x = (ix(i) + 0.5) * S, y = (iy(i) + 0.5) * S;
      if (Grid.rock[i]) { blot(x, y, S * 1.5, 'rgba(110,115,130,.12)'); blot(x, y, S * 1.05, 'rgba(3,5,10,.62)'); }
      else if (Grid.low[i]) blot(x, y, S * 0.8, 'rgba(3,5,10,.42)');
    }
    this.floorTex.needsUpdate = true;
  },
  makeRadio() {
    const g = new THREE.Group();
    const tower = new THREE.Mesh(radioTowerGeo(), this.zMat);
    tower.castShadow = true; tower.receiveShadow = true; g.add(tower);
    this.radioLight = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4040 })); this.radioLight.position.set(0.28, 4.6, 0); g.add(this.radioLight);
    this.radioZone = new THREE.Mesh(new THREE.RingGeometry(CFG.EVAC.radius - 0.08, CFG.EVAC.radius, 64), new THREE.MeshBasicMaterial({ color: 0x6fdc8c, transparent: true, opacity: 0, depthWrite: false }));
    this.radioZone.rotation.x = -Math.PI / 2; this.scene.add(this.radioZone);
    this.radioBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 16, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x6fdc8c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.scene.add(this.radioBeam);
    this.radioLeds = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0x6fdc8c })); this.radioLeds.position.set(-0.05, 0.44, 0.50); g.add(this.radioLeds);
    // 撿到的零件會一個個裝到無線電上（看得到進度）
    const slots = [[0.3, 0.55, -0.25], [-0.35, 0.5, -0.1], [0, 0.5, 0.15], [-0.4, 0.5, 0.25], [0.35, 0.52, 0.25], [-0.05, 0.5, -0.3]];
    this.radioParts = slots.map((p, k) => { const m = new THREE.Mesh(partGeo(k), this.zMat); m.position.set(...p); m.scale.setScalar(0.75); m.visible = false; g.add(m); return m; });
    const [x, z] = W2(RADIO.x, RADIO.y); g.position.set(x, 0, z); this.scene.add(g);
    this.rGlow = this.glowDecal(0xff5040, 3.2); this.rGlow.position.set(x + 0.3, 0.04, z);
    this.makeFire(x - 1.6, z + 0.9);
  },
  /** 營火：合併木柴與石頭底座＋火焰（加法混合錐體）＋合批火星（InstancedMesh）＋地面光暈＋真光源 */
  makeFire(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const base = new THREE.Mesh(campfireGeo(), this.zMat); base.castShadow = true; base.receiveShadow = true; g.add(base);
    // 燒紅的炭火核心（溫和發光）
    const coals = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 7), new THREE.MeshBasicMaterial({ color: 0xd94816, fog: false }));
    coals.scale.set(1.15, 0.32, 1.15); coals.position.y = 0.07; g.add(coals);
    const flame = (col, r, h) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 1, true),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      m.position.y = 0.12 + h / 2; g.add(m); return m;
    };
    const flames = [flame(0xff5a14, 0.29, 0.82), flame(0xff9a28, 0.20, 0.64), flame(0xffe68a, 0.11, 0.42)];
    // 10 顆火星合併成 1 個 InstancedMesh（加法混合下，調暗顏色即淡出）
    const emberMesh = new THREE.InstancedMesh(
      this.G.part,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      MAX_EMBERS
    );
    emberMesh.frustumCulled = false;
    const embers = Array.from({ length: MAX_EMBERS }, (_, k) => {
      emberMesh.setColorAt(k, _col.setHex(0xffb848));
      return { t: Math.random(), a: Math.random() * 6.283, r: 0, w: 1 };
    });
    if (emberMesh.instanceColor) emberMesh.instanceColor.needsUpdate = true;
    g.add(emberMesh);
    this.scene.add(g);
    const glow = this.glowDecal(0xff7824, 6.8); glow.position.set(x, 0.045, z);
    this.fireLight.position.set(x, 1.15, z);
    this.fire = { g, coals, flames, embers, emberMesh, glow };
  },
  updateFire(real, t) {
    const F = this.fire, n = Math.sin(t * 11) * 0.5 + Math.sin(t * 17.3) * 0.3 + Math.sin(t * 5.1) * 0.2;   // 不規則的閃爍
    F.flames.forEach((m, k) => {
      const s = 1 + n * 0.12 * (k + 1), h = m.geometry.parameters.height;
      m.scale.set(1 - n * 0.05, s, 1 - n * 0.05); m.rotation.y = t * (1 + k) * 0.7; m.position.y = 0.12 + h * s / 2;
    });
    this.fireLight.intensity = 2.5 + n * 0.45;
    F.glow.material.opacity = 0.38 + n * 0.07;
    for (let k = 0; k < F.embers.length; k++) {
      const u = F.embers[k]; u.t += real * 0.7;
      if (u.t > 1) { u.t = 0; u.a = Math.random() * 6.283; u.r = Math.random() * 0.2; u.w = 0.5 + Math.random(); }
      const r = u.r + u.t * 0.25, a = u.a + u.t * u.w * 3, sc = 0.7 * (1 - u.t * 0.6);
      _m4.makeScale(sc, sc, sc);
      _m4.setPosition(Math.cos(a) * r, 0.3 + u.t * 1.8, Math.sin(a) * r);
      F.emberMesh.setMatrixAt(k, _m4);
      F.emberMesh.setColorAt(k, _col.setHex(0xffb848).multiplyScalar(1 - u.t));
    }
    F.emberMesh.instanceMatrix.needsUpdate = true;
    if (F.emberMesh.instanceColor) F.emberMesh.instanceColor.needsUpdate = true;
  },
  makeShared() {
    const L = c => phong({ color: c });
    this.G = {
      leg: new THREE.BoxGeometry(0.13, 0.3, 0.13), torso: new THREE.BoxGeometry(0.38, 0.34, 0.24),
      head: new THREE.BoxGeometry(0.36, 0.33, 0.33), hair: new THREE.BoxGeometry(0.38, 0.12, 0.35),
      arm: new THREE.BoxGeometry(0.1, 0.1, 0.36), bar: new THREE.PlaneGeometry(0.6, 0.07),
      cone: new THREE.ConeGeometry(0.09, 0.22, 6), cube: new THREE.BoxGeometry(1, 1, 1), part: new THREE.BoxGeometry(0.07, 0.07, 0.07),
      crate: new THREE.BoxGeometry(0.36, 0.3, 0.36), torus: new THREE.TorusGeometry(0.22, 0.07, 8, 16),
      beam: new THREE.CylinderGeometry(0.22, 0.22, 12, 12, 1, true), ring: new THREE.RingGeometry(0.4, 0.5, 24),
    };
    this.M = {
      jeans: L(0x3c4f7a), skin: L(0x93ad6c), hair: L(0x2a2522),
      shirt: { rusher: L(0xd9483f), tracker: L(0xf0c94a), breaker: L(0x9b62d9), runner: L(0x34d1c0) },
      stuck: new THREE.MeshBasicMaterial({ color: 0xffd34d }), dust: new THREE.MeshBasicMaterial({ color: 0x8f8678 }),
      obstacle: L(0x3a3f52), stripe: L(0xe9a23b),
      barBg: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false }),
      barFg: new THREE.MeshBasicMaterial({ color: 0x7be08f, depthTest: false }),
      alert: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
      wall: L(0x9aa0ae), wallTop: L(0x7d8393), turretBase: L(0x39445c), turret: L(0x4d9bf0), barrel: L(0xcfe4ff),
      trap: L(0xa8713f), spike: L(0x5a3a1f), bait: L(0xb8452f), meatFat: L(0xe9a48c), bone: L(0xf1e9d6),
      blood: new THREE.MeshBasicMaterial({ color: 0x6cff5a }), gold: new THREE.MeshBasicMaterial({ color: 0xf2cb52 }),
      crate: L(0xc89a3c), crateTop: L(0xf2cb52), partM: new THREE.MeshBasicMaterial({ color: 0x5fe0ff }),
      beam: new THREE.MeshBasicMaterial({ color: 0x5fe0ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      goldRing: new THREE.MeshBasicMaterial({ color: 0xf2cb52, transparent: true, opacity: 0.45, depthWrite: false }),
    };
    this.zMat = glowMaterial();     // 所有殭屍、玩家、道具共用一個材質（頂點顏色）
    this.obsGeo = obstacleGeo(); this.trapGeo = trapGeo(); this.baitGeo = baitGeo();
    // 殭屍腳下的圓形陰影：全部殭屍一次畫完（比讓每隻殭屍投射真陰影便宜很多）
    const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d');
    const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(0.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }), MAX_BLOBS);
    this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.scene.add(this.blobs);
    this.makeZombieBatches();
    this.makePropBatches();
  },
  /** 道具（障礙／陷阱／誘餌）與材料箱（底座／浮動蓋／金圈）各合批成 InstancedMesh，不再隨場上數量增加 draw call */
  makePropBatches() {
    const mk = (geo, mat, cap, cast, recv) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.count = 0; m.castShadow = cast; m.receiveShadow = recv; m.frustumCulled = false;
      this.scene.add(m); return m;
    };
    this.sBatches = {
      obstacle: mk(this.obsGeo, this.zMat, MAX_OBS, true, true),
      trap:     mk(this.trapGeo, this.zMat, MAX_TRAP, false, true),
      bait:     mk(this.baitGeo, this.zMat, MAX_BAIT, true, false),
    };
    this.scrapG = scrapGeo();
    this.scBatches = {
      base: mk(this.scrapG.base, this.zMat, MAX_SCRAP, true, true),
      top:  mk(this.scrapG.top, this.zMat, MAX_SCRAP, true, false),
      ring: mk(this.G.ring, this.M.goldRing, MAX_SCRAP, false, false),
    };
  },
  /** 四型殭屍各建 4 個 InstancedMesh（軀幹、雙腿共用、右臂、左臂）＋1 個共用警示錐：不論 5 隻或 50 隻最多固定 17 次 draw call */
  makeZombieBatches() {
    this.zBatches = {};
    const mk = (geo, cap) => {
      const m = new THREE.InstancedMesh(geo, this.zMat, cap);
      m.count = 0; m.frustumCulled = false; this.scene.add(m); return m;
    };
    for (const type of TYPES) {
      const geo = zombieGeos(type);
      this.zBatches[type] = {
        body: mk(geo.body, MAX_Z_INST),
        leg:  mk(geo.leg, MAX_Z_INST * 2),
        armR: mk(geo.armR, MAX_Z_INST),
        armL: mk(geo.armL, MAX_Z_INST),
        n: 0,
      };
    }
    this.alertInst = new THREE.InstancedMesh(this.G.cone, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_Z_INST);
    this.alertInst.frustumCulled = false;
    for (let k = 0; k < MAX_Z_INST; k++) this.alertInst.setColorAt(k, _col.setHex(0xff3b30));
    this.alertInst.count = 0;
    if (this.alertInst.instanceColor) this.alertInst.instanceColor.needsUpdate = true;
    this.scene.add(this.alertInst);
  },
  makeZombie(z) {
    return {
      type: z.type, look: ZOMBIE_LOOK[z.type], phase: Math.random() * 6, hop: 0, yaw: undefined,
      quirk: (Math.random() - 0.5) * 0.18, armBias: (Math.random() - 0.5) * 0.24,
      wx: 0, wz: 0, scale: z.def.scale, fx: 1, fy: 1, bx: 0, bodyRz: 0,
      tx: ZOMBIE_LOOK[z.type].lean, ty: 0, tz: 0, l1x: 0, l2x: 0, a1x: 0, a1z: 0, a2x: 0, a2z: 0,
    };
  },
  /** 從物件池取出殭屍動畫狀態並重設；池空才新建 */
  acquireZombie(z) {
    const pool = this.zPools[z.type];
    const o = pool.length ? pool.pop() : this.makeZombie(z);
    o.yaw = undefined; o.hop = 0; o.phase = Math.random() * 6;
    o.scale = z.def.scale; o.fx = 1; o.fy = 1; o.bx = 0; o.bodyRz = 0;
    o.tx = o.look.lean; o.ty = 0; o.tz = 0; o.l1x = 0; o.l2x = 0; o.a1x = 0; o.a1z = 0; o.a2x = 0; o.a2z = 0;
    return o;
  },
  releaseZombie(o) {
    this.zPools[o.type].push(o);
  },
  /** 把單一殭屍的關節矩陣寫入對應類型的 InstancedMesh（與原本 Group 階層完全等價） */
  pushZombieInst(o, gy) {
    const B = this.zBatches[o.type];
    if (!B || B.n >= MAX_Z_INST) return;
    const n = B.n++, L = o.look, legLen = L.legLen, lx = 0.095 * L.w;
    const sh = o.type === 'breaker' || o.type === 'runner' ? 0.35 : 0.32, sx = 0.225 * L.w;
    // g：世界位置與面向
    _q.setFromAxisAngle(_up, o.yaw || 0);
    _mG.compose(_v3.set(o.wx, gy, o.wz), _q, _v3b.set(1, 1, 1));
    // body：抖動位移、左右搖擺、受擊壓扁縮放
    _e.set(0, 0, o.bodyRz); _q.setFromEuler(_e);
    _m4.compose(_v3.set(o.bx, 0, 0), _q, _v3b.set(o.scale * o.fx, o.scale * o.fy, o.scale * o.fx));
    _mBody.multiplyMatrices(_mG, _m4);
    // torso：以髖部為軸前傾／轉身
    _e.set(o.tx, o.ty, o.tz); _q.setFromEuler(_e);
    _m4.compose(_v3.set(0, legLen, 0), _q, _v3b.set(1, 1, 1));
    _mTorso.multiplyMatrices(_mBody, _m4);
    // 軀幹（往下偏移 -legLen）
    _m4.makeTranslation(0, -legLen, 0);
    _mPart.multiplyMatrices(_mTorso, _m4);
    B.body.setMatrixAt(n, _mPart);
    // 雙腿（共用同一個 leg InstancedMesh）
    _e.set(o.l1x, 0, 0); _q.setFromEuler(_e);
    _m4.compose(_v3.set(lx, legLen, 0), _q, _v3b.set(1, 1, 1));
    _mPart.multiplyMatrices(_mBody, _m4);
    B.leg.setMatrixAt(n * 2, _mPart);
    _e.set(o.l2x, 0, 0); _q.setFromEuler(_e);
    _m4.compose(_v3.set(-lx, legLen, 0), _q, _v3b.set(1, 1, 1));
    _mPart.multiplyMatrices(_mBody, _m4);
    B.leg.setMatrixAt(n * 2 + 1, _mPart);
    // 雙臂
    _e.set(o.a1x, 0, o.a1z); _q.setFromEuler(_e);
    _m4.compose(_v3.set(sx, sh, 0), _q, _v3b.set(1, 1, 1));
    _mPart.multiplyMatrices(_mTorso, _m4);
    B.armR.setMatrixAt(n, _mPart);
    _e.set(o.a2x, 0, o.a2z); _q.setFromEuler(_e);
    _m4.compose(_v3.set(-sx, sh, 0), _q, _v3b.set(1, 1, 1));
    _mPart.multiplyMatrices(_mTorso, _m4);
    B.armL.setMatrixAt(n, _mPart);
  },
  makePlayer() {
    // 跑酷者：身體一個 mesh，手腳掛在關節上擺動，胸前加柔和漸層的手電筒體積光錐（呼應示意圖）
    const geo = playerGeos(), g = new THREE.Group();
    const bm = new THREE.Mesh(geo.body, this.zMat); bm.castShadow = true; g.add(bm);
    const limb = (x, y, lg) => { const piv = new THREE.Group(); piv.position.set(x, y, 0); const m = new THREE.Mesh(lg, this.zMat); m.castShadow = true; piv.add(m); g.add(piv); return piv; };
    const legL = limb(0.085, 0.35, geo.leg), legR = limb(-0.085, 0.35, geo.leg);
    const armL = limb(0.205, 0.66, geo.arm), armR = limb(-0.205, 0.66, geo.arm);
    // 胸燈體積光錐：柔和半透明漸層，保留光束氛圍而不搶走地面與角色焦點
    const bc = document.createElement('canvas'); bc.width = 16; bc.height = 64; const bg = bc.getContext('2d');
    const bgr = bg.createLinearGradient(0, 0, 0, 64);
    bgr.addColorStop(0, 'rgba(235,246,255,0.28)');
    bgr.addColorStop(0.35, 'rgba(215,236,255,0.10)');
    bgr.addColorStop(0.75, 'rgba(195,224,255,0.025)');
    bgr.addColorStop(1, 'rgba(195,224,255,0)');
    bg.fillStyle = bgr; bg.fillRect(0, 0, 16, 64);
    const coneGeo = new THREE.CylinderGeometry(0.04, 1.45, 4.0, 14, 1, true);
    coneGeo.translate(0, -2.0, 0); coneGeo.rotateX(-Math.PI / 2 + 0.14);
    const beam = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(bc), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    beam.position.set(0, 0.56, 0.15); beam.renderOrder = 2; g.add(beam);
    this.scene.add(g);
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    wave.rotation.x = -Math.PI / 2; wave.position.y = 0.06; this.scene.add(wave);
    const ready = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.47, 32), new THREE.MeshBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0, depthWrite: false }));
    ready.rotation.x = -Math.PI / 2; ready.position.y = 0.04; this.scene.add(ready);
    this.P = { g, armL, armR, legL, legR, wave, ready, runPh: 0 };
  },
  makePools() {
    // 全部 90 顆粒子合併為 1 個 InstancedMesh（最多 90 draw call → 1）
    this.partInst = new THREE.InstancedMesh(this.G.part, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_PARTS);
    this.partInst.frustumCulled = false;
    this.parts = Array.from({ length: MAX_PARTS }, (_, k) => {
      this.partInst.setColorAt(k, _col.setHex(0xffffff));   // 先初始化 instanceColor，讓 shader 首次編譯就啟用頂點實例色
      return { t: 0, t0: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, col: 0xffffff };
    });
    this.partInst.count = 0;
    if (this.partInst.instanceColor) this.partInst.instanceColor.needsUpdate = true;
    this.scene.add(this.partInst);
    const pg = new THREE.Group();
    const tor = new THREE.Group(); tor.position.y = 0.55; pg.add(tor);
    const kinds = Array.from({ length: 6 }, (_, k) => { const m = new THREE.Mesh(partGeo(k), this.zMat); m.scale.setScalar(1.6); m.position.y = -0.15; m.visible = false; tor.add(m); return m; });
    const beam = new THREE.Mesh(this.G.beam, this.M.beam); beam.position.y = 6; pg.add(beam);
    const ring = new THREE.Mesh(this.G.ring, new THREE.MeshBasicMaterial({ color: 0x5fe0ff, transparent: true, opacity: 0.6, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; pg.add(ring);
    pg.visible = false; this.scene.add(pg); this.partMesh = { g: pg, tor, ring, kinds };
  },
  makeOverlay() {
    this.ovCv = document.createElement('canvas'); this.ovCv.width = C * 8; this.ovCv.height = R * 8;
    this.ovTex = new THREE.CanvasTexture(this.ovCv); this.ovTex.magFilter = THREE.NearestFilter;
    this.ov = new THREE.Mesh(new THREE.PlaneGeometry(C, R), new THREE.MeshBasicMaterial({ map: this.ovTex, transparent: true, depthWrite: false }));
    this.ov.rotation.x = -Math.PI / 2; this.ov.position.y = 0.015; this.ov.visible = false; this.scene.add(this.ov);
  },
  drawOverlay() {
    const g = this.ovCv.getContext('2d'); g.clearRect(0, 0, C * 8, R * 8);
    let hm = 0; for (let i = 0; i < N; i++) hm = Math.max(hm, Memory.heat(i));
    for (let i = 0; i < N; i++) {
      const d = Memory.danger[i], h = hm ? Memory.heat(i) / hm : 0;
      if (h > 0.06) { g.fillStyle = `rgba(190,90,255,${Math.min(0.75, 0.15 + h * 0.7)})`; g.fillRect(ix(i) * 8, iy(i) * 8, 8, 8); }
      if (d > 0.1) { g.fillStyle = `rgba(255,60,50,${Math.min(0.7, 0.12 + d * 0.1)})`; g.fillRect(ix(i) * 8, iy(i) * 8, 8, 8); }
      if (Memory.stuck[i] > 0.2) { g.fillStyle = `rgba(255,190,60,${Math.min(0.8, 0.3 + Memory.stuck[i] * 0.15)})`; g.fillRect(ix(i) * 8, iy(i) * 8, 8, 8); }
    }
    this.ovTex.needsUpdate = true;
  },
  makeStructure(type) {
    return { type, born: 0, g: { rotation: { y: 0 } } };
  },
  acquireStructure(type) {
    const pool = this.sPools[type];
    const o = pool.length ? pool.pop() : this.makeStructure(type);
    o.born = 0; o.g.rotation.y = 0;
    return o;
  },
  releaseStructure(o) {
    this.sPools[o.type].push(o);
  },
  /** 啟動時預熱物件池：先建好殭屍與道具的動畫狀態物件放進池中（3D 模型皆已合批成 InstancedMesh） */
  prewarmPools() {
    const zWarm = { rusher: 10, tracker: 7, breaker: 6, runner: 7 };
    for (const type of TYPES) {
      const stub = { type, def: CFG.ZOMBIE[type] };
      for (let k = 0; k < zWarm[type]; k++) this.releaseZombie(this.makeZombie(stub));
    }
    const sWarm = { obstacle: 18, trap: 10, bait: 4 };
    for (const [type, n] of Object.entries(sWarm)) {
      for (let k = 0; k < n; k++) this.releaseStructure(this.makeStructure(type));
    }
  },
  /** 重開一局時把所有場上動態實體放回物件池並清空 InstancedMesh 計數 */
  clearEntities() {
    for (const o of this.zMap.values()) this.releaseZombie(o);
    for (const c of this.corpses) this.releaseZombie(c.o);
    for (const o of this.sMap.values()) this.releaseStructure(o);
    this.zMap.clear(); this.sMap.clear(); this.scMap.clear(); this.corpses.length = 0;
    if (this.zBatches) for (const type of TYPES) { const B = this.zBatches[type]; B.body.count = B.leg.count = B.armR.count = B.armL.count = 0; }
    if (this.sBatches) this.sBatches.obstacle.count = this.sBatches.trap.count = this.sBatches.bait.count = 0;
    if (this.scBatches) this.scBatches.base.count = this.scBatches.top.count = this.scBatches.ring.count = 0;
    if (this.alertInst) this.alertInst.count = 0;
    if (this.blobs) this.blobs.count = 0;
    for (const p of this.parts) p.t = 0;
    if (this.partInst) this.partInst.count = 0;
    for (const L of this.speedLines) L.t = 0;
    if (this.speedMesh) this.speedMesh.count = 0;
  },
  /** 效能面板用：顯示各池「使用中 / 池內待命」數量 */
  poolStats() {
    const zIdle = TYPES.reduce((a, k) => a + this.zPools[k].length, 0);
    const sIdle = this.sPools.obstacle.length + this.sPools.trap.length + this.sPools.bait.length;
    return `Z:${this.zMap.size}/${zIdle} S:${this.sMap.size}/${sIdle}`;
  },
  burst(x, y, mat, n, up) {
    const col = typeof mat === 'number' ? mat : mat.color.getHex(), [wx, wz] = W2(x, y);
    for (let k = 0; k < n; k++) {
      const p = this.parts.find(q => q.t <= 0); if (!p) break;
      const a = Math.random() * 6.28, s = 1 + Math.random() * 2.5;
      p.t = 0.6; p.t0 = 0; p.col = col; p.x = wx; p.y = 0.5; p.z = wz; p.s = 1;
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = up + Math.random() * 2;
    }
  },
  /** 塵土：貼著地面往外散、比較大顆、慢慢縮小 */
  dustPuff(x, y, n) {
    const col = this.M.dust.color.getHex(), [wx, wz] = W2(x, y);
    for (let k = 0; k < n; k++) {
      const p = this.parts.find(q => q.t <= 0); if (!p) break;
      const a = Math.random() * 6.28, s = 0.8 + Math.random() * 1.4;
      p.t = p.t0 = 0.45 + Math.random() * 0.25; p.col = col;
      p.x = wx + Math.cos(a) * 0.2; p.y = 0.06; p.z = wz + Math.sin(a) * 0.2; p.s = 2.2 + Math.random() * 1.6;
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = 0.6 + Math.random() * 0.8;
    }
  },
  /** 速度線：加速時從角色身邊往後拉的細長光條（InstancedMesh 合批，18 draw call → 1） */
  makeSpeedLines() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 4; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 4);
    const tex = new THREE.CanvasTexture(c), geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.speedMesh = new THREE.InstancedMesh(
      geo,
      new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      MAX_SPEED_LINES
    );
    this.speedMesh.frustumCulled = false; this.speedMesh.renderOrder = 3;
    this.speedLines = Array.from({ length: MAX_SPEED_LINES }, (_, k) => {
      this.speedMesh.setColorAt(k, _col.setHex(0xfff1d6));
      return { t: 0, life: 0.3, x: 0, y: 0, z: 0, vx: 0, vz: 0, ry: 0, sx: 1, sz: 0.08 };
    });
    this.speedMesh.count = 0;
    if (this.speedMesh.instanceColor) this.speedMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.speedMesh);
    this.lineAcc = 0;
  },
  updateSpeedLines(real, Pd, px, pz) {
    const sp = Math.hypot(Pd.vx, Pd.vy), on = Pd.boostT > 0 && sp > 1 && !this.boarded;
    if (on) {
      this.lineAcc += real * (this.lineKick ? 70 : 38); this.lineKick = 0;
      const a = Math.atan2(Pd.vy, Pd.vx), dx = Math.cos(a), dz = Math.sin(a);
      while (this.lineAcc >= 1) {
        this.lineAcc--;
        const L = this.speedLines.find(q => q.t <= 0); if (!L) break;
        const side = (Math.random() - 0.5) * 1.5, back = 0.2 + Math.random() * 0.9, len = 0.9 + Math.random() * 1.1;
        L.t = L.life = 0.18 + Math.random() * 0.14;
        L.x = px - dx * back - dz * side; L.y = 0.25 + Math.random() * 1.0; L.z = pz - dz * back + dx * side;
        L.ry = -a; L.sx = len; L.sz = 0.06 + Math.random() * 0.05;
        L.vx = -dx * 5; L.vz = -dz * 5;                         // 往後飄：跟角色往前跑加起來，線條快速掠過
      }
    } else this.lineAcc = 0;
    let n = 0;
    for (const L of this.speedLines) {
      if (L.t <= 0) continue;
      L.t -= real;
      if (L.t <= 0) continue;
      L.x += L.vx * real; L.z += L.vz * real;
      const op = Math.max(0, Math.sin((L.t / L.life) * Math.PI)) * 0.95;
      _q.setFromAxisAngle(_up, L.ry);
      _m4.compose(_v3.set(L.x, L.y, L.z), _q, _v3b.set(L.sx, 1, L.sz));
      this.speedMesh.setMatrixAt(n, _m4);
      this.speedMesh.setColorAt(n, _col.setHex(0xfff1d6).multiplyScalar(op));
      n++;
    }
    this.speedMesh.count = n;
    if (n > 0) {
      this.speedMesh.instanceMatrix.needsUpdate = true;
      if (this.speedMesh.instanceColor) this.speedMesh.instanceColor.needsUpdate = true;
    }
  },

  bindFX() {
    FX.hit = (z, dir) => {
      Sound.hit();
      if (Feel.shake) this.shake = Math.max(this.shake, 0.12);
      if (!Feel.hitfx) return;
      const col = this.M.dust.color.getHex(), [wx, wz] = W2(z.x, z.y);
      for (let k = 0; k < 7; k++) {
        const p = this.parts.find(q => q.t <= 0); if (!p) break;
        const a = (dir ?? Math.random() * 6.28) + (Math.random() - 0.5) * 1.6, s = 2 + Math.random() * 3;
        p.t = 0.45; p.t0 = 0; p.col = col; p.x = wx; p.y = 0.6; p.z = wz; p.s = 1;
        p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = 1.5 + Math.random() * 2.5;
      }
    };
    // 遠處被回收的殭屍直接回物件池；畫面附近才播沉入地面動畫，播完再回池
    FX.despawn = z => {
      const o = this.zMap.get(z.id); if (!o) return;
      this.zMap.delete(z.id);
      if (Math.hypot(z.x - Game.player.x, z.y - Game.player.y) > 16) this.releaseZombie(o);
      else this.corpses.push({ o, t: 0 });
    };
    FX.alert = () => Sound.alert();
    FX.stuck = () => {};
    FX.vault = e => { if (Feel.hitfx) this.dustPuff(e.x, e.y, 4); Sound.vault(e === Game.player); }; // 起跳：腳下揚起一點塵土
    FX.boost = e => { if (Feel.hitfx) this.dustPuff(e.x, e.y, 9); this.lineKick = 1; Sound.boost(); }; // 落地：一圈塵土＋速度線開始
    FX.place = type => Sound.place(type);
    FX.deny = type => { Sound.deny(); UI.denyItem(type); };
    FX.trap = () => Sound.trap();
    FX.bait = () => Sound.bait();
    FX.hurt = () => {
      Sound.hurt();
      if (Feel.shake) this.shake = Math.max(this.shake, 0.35);
      const f = document.getElementById('flash'); f.style.transition = 'none'; f.style.opacity = '1';
      requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; });
    };
    FX.shove = () => { this.P.waveVis = 1; if (Feel.shake) this.shake = Math.max(this.shake, 0.2); };
    FX.pickup = s => { this.burst(s.x, s.y, this.M.gold, 8, 2); UI.flashMat(); Sound.pickup(); };   // 不跳文字：材料條閃一下就知道補了一格
    FX.part = (p, n) => { this.burst(p.x, p.y, this.M.partM, 16, 3); Sound.part(n); if (n < CFG.PARTS.goal) UI.msg(tr('msg.part', { part: tr('part.' + ((n - 1) % 6)), n, goal: CFG.PARTS.goal })); if (Feel.slowmo) Game.slowT = 0.35; };
    FX.horde = (dir, warn) => {
      const d = this.dirName(dir);
      UI.alarm(tr(warn ? 'horde.warn' : 'horde.go', { dir: d }));
      UI.hordeDir = dir; UI.hordeFlash = warn ? CFG.HORDE.warn + 4 : 4;
      Sound.horde(warn);
    };
    FX.report = (n, lines, grew) => { UI.showReport(n, lines, grew); this.drawOverlay(); Sound.evo(); };
    FX.broke = (i, type) => {
      if (Feel.shake) this.shake = Math.max(this.shake, 0.15);
      if (Feel.hitfx && i !== undefined) this.dustPuff(ix(i) + 0.5, iy(i) + 0.5, 8);
      if (type === 'low') this.hideLow(i);
      Sound.broke();
    };
    FX.evac = k => { UI.alarm(tr(k === 'start' ? 'evac.start' : 'evac.pickup')); if (k === 'start') UI.flashMat(); if (Feel.shake) this.shake = 0.3; Sound.evac(k); };
    FX.msg = (m, dur) => UI.msg(m, dur);
    // 結束：贏了先看直升機把你載走，輸了停一下再出結算
    FX.over = win => {
      Sound.over(win);
      if (win) { this.boarded = true; this.heliLeaveT = 0; }
      clearTimeout(this.overTimer); this.overTimer = setTimeout(() => UI.over(win), win ? 2800 : 900);
    };
  },
  /** 地面發光貼圖（假光源）：加法混合的圓形漸層 */
  glowDecal(color, size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: this.glowTex, color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 2; this.scene.add(m); return m;
  },
  /* ---------- 救援直升機：倒數最後 10 秒飛進來、降落等你、你上機後飛走 ---------- */
  makeHeli() {
    const geo = heliGeos(), g = new THREE.Group();
    const body = new THREE.Mesh(geo.body, this.zMat); body.castShadow = true; g.add(body);
    const rotor = new THREE.Mesh(geo.rotor, this.zMat); rotor.position.y = 1.78; g.add(rotor);
    const tail = new THREE.Mesh(geo.tail, this.zMat); tail.position.set(0.08, 1.45, -2.7); g.add(tail);
    g.visible = false; this.scene.add(g);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.6, 1, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.visible = false; this.scene.add(beam);
    const spot = this.glowDecal(0xe8f4ff, 4.5); spot.visible = false;
    const [hx, hz] = W2(HELIPAD.x, HELIPAD.y);
    this.heli = { g, rotor, tail, beam, spot, pad: new THREE.Vector3(hx, 0, hz), from: new THREE.Vector3(hx - 34, 9, hz - 26) };
  },
  resetEvac() {
    this.boarded = false; this.heliLeaveT = undefined; clearTimeout(this.overTimer);
    this.heli.g.visible = false; this.heli.beam.visible = this.heli.spot.visible = false;
  },
  updateHeli(real, t) {
    const H = this.heli, ev = Game.evac, ease = k => 1 - Math.pow(1 - k, 3);
    let show = true;
    const pos = _v3;
    if (this.boarded) {                                   // 上機了：爬升、往遠處飛走
      this.heliLeaveT += real;
      const k = Math.min(1, this.heliLeaveT / 3);
      pos.set(H.pad.x + 18 * k * k, H.pad.y + 1.2 + 9 * k, H.pad.z - 22 * k * k);
      H.g.rotation.x = -0.25 * Math.min(1, k * 3);
    } else if (ev === 'pickup') {                         // 已降落在停機坪地面等你
      pos.set(H.pad.x, Math.sin(t * 3) * 0.03, H.pad.z);
      H.g.rotation.x = 0;
    } else if (ev === 'active' && Game.evacT < 10) {      // 最後 10 秒飛進來，最後 2.5 秒剛好降落到地面
      if (Game.evacT > 2.5) {
        const k = ease(1 - (Game.evacT - 2.5) / 7.5);
        _v3b.set(H.pad.x, 4.5, H.pad.z);
        pos.lerpVectors(H.from, _v3b, k);
        H.g.rotation.x = 0.18 * (1 - k);
      } else {
        const k = ease(1 - Game.evacT / 2.5);
        pos.set(H.pad.x, 4.5 * (1 - k), H.pad.z);
        H.g.rotation.x = 0;
      }
    } else show = false;
    H.g.visible = show;
    H.beam.visible = H.spot.visible = show;
    if (!show) return;
    H.g.position.copy(pos);
    H.g.rotation.y = Math.atan2(H.pad.x - H.from.x, H.pad.z - H.from.z);
    H.rotor.rotation.y += real * 26; H.tail.rotation.x += real * 30;
    // 探照燈：從機頭往下的光柱＋地上的光圈
    H.beam.position.set(pos.x, (pos.y + 0.8) / 2, pos.z); H.beam.scale.set(1, pos.y + 0.8, 1);
    H.spot.position.set(pos.x, 0.05, pos.z); H.spot.material.opacity = 0.55 + Math.sin(t * 9) * 0.05;
    if (pos.y < 3 && Math.random() < 0.6) {               // 螺旋槳把地上的灰塵吹起來
      const a = Math.random() * 6.283, r = 1.5 + Math.random() * 1.5;
      this.burst(RADIO.x + 2.5 + Math.cos(a) * r, RADIO.y + Math.sin(a) * r, this.M.dust, 1, 0.6);
    }
    if (pos.y < 2.5 && Feel.shake) this.shake = Math.max(this.shake, 0.04);
  },
  /** 邏輯方向 → 螢幕上的方位文字（直向時地圖轉了 90°） */
  dirName(a) {
    const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return tr('dir.' + ((k + (this.portrait ? 2 : 0)) % 8));
  },

  syncPlayer(real, t, Pd, px, pz) {
    const P = this.P, S = CFG.PLAYER, sk = Pd.shoveT > 0 ? 1 - Pd.shoveT / S.shoveTime : 1;
    P.hop = (P.hop || 0) + ((Pd.vaulting ? 0.34 : 0) - (P.hop || 0)) * Math.min(1, real * 14);
    const spd = Math.hypot(Pd.vx, Pd.vy);
    P.g.position.set(px, P.hop + (spd > 0.5 ? Math.abs(Math.sin(t * 14)) * 0.05 : 0), pz);
    P.yaw = P.yaw === undefined ? yawOf(Pd.face) : lerpAngle(P.yaw, yawOf(Pd.face), 1 - Math.exp(-(Pd.shoveT > 0 ? 30 : 14) * real));
    P.g.rotation.y = P.yaw;
    P.g.visible = !this.boarded && !(Pd.iframe > 0 && Math.floor(t * 20) % 2 === 0);
    // 跑步擺手擺腳；推開時雙手往前推；翻越時收腿
    Sound.tick(real, { phase: Game.phase, spotted: Game.spotted, evac: Game.evac, moving: spd > 0.5 && !this.boarded, boost: Pd.boostT > 0, vaulting: Pd.vaulting, paused: UI.paused });
    P.runPh += real * (4 + spd * 4);
    const sw = Math.min(1, spd / 2) * Math.sin(P.runPh) * 0.9;
    P.legL.rotation.x = Pd.vaulting ? -1.1 : sw; P.legR.rotation.x = Pd.vaulting ? -0.4 : -sw;
    if (Pd.shoveT > 0) { const push = -1.5 * Math.sin(sk * Math.PI); P.armL.rotation.x = push; P.armR.rotation.x = push; }
    else { P.armL.rotation.x = -sw * 0.9; P.armR.rotation.x = sw * 0.9; }
    P.wave.position.set(px, 0.06, pz); P.wave.scale.setScalar(0.3 + sk * (S.shoveRange + 0.2));
    P.wave.material.opacity = Pd.shoveT > 0 && P.waveVis ? 0.7 * (1 - sk) : 0;
    P.ready.position.set(px, 0.04, pz);
    P.ready.material.opacity = !S.shoveEnabled ? 0 : Pd.shoveCd <= 0 ? 0.45 + Math.sin(t * 5) * 0.12 : 0.1 * (1 - Pd.shoveCd / S.shoveCd);
    if (Pd.dest) { const [mx, mz] = W2(Pd.dest.x, Pd.dest.y); this.marker.visible = true; this.marker.position.x = mx; this.marker.position.z = mz; this.marker.scale.setScalar(1 + Math.sin(t * 6) * 0.1); }
    else this.marker.visible = false;
    // 暖光放在角色前上方（靠鏡頭那一側），照亮看得到的那一面，而不是只照頭頂
    this.pLight.position.set(px + this.camDir.x * 0.9, 1.5 + P.hop, pz + this.camDir.z * 0.9);
    // 手電筒跟著角色面向（用畫面上的轉向角度，比較順）
    const fd = Math.PI / 2 - (P.yaw ?? 0), fx = Math.cos(fd), fz = Math.sin(fd);
    this.flash.position.set(px + fx * 0.25, 1.15 + P.hop, pz + fz * 0.25);
    this.flash.target.position.set(px + fx * 3.6, 0, pz + fz * 3.6);
    this.flash.intensity = this.boarded ? 0 : 3.2;
  },
  syncZombies(dt, real, t) {
    for (const type of TYPES) this.zBatches[type].n = 0;
    let nb = 0, na = 0;
    // 視距粗篩：超過鏡頭可見範圍一大截的殭屍直接跳過上傳，避免無謂頂點計算
    const cullR = Math.max(18, this.camDist * 1.25), cx = this.camLook.x, cz = this.camLook.z;
    for (const z of Game.zombies) {
      let o = this.zMap.get(z.id);
      if (!o) { o = this.acquireZombie(z); this.zMap.set(z.id, o); }
      const [wx, wz] = W2(z.x, z.y), L = o.look, tp = z.type;
      o.wx = wx; o.wz = wz;
      o.hop += ((z.vaulting ? 0.36 : 0) - o.hop) * Math.min(1, real * 14);   // 跨越時往上跳
      o.yaw = o.yaw === undefined ? yawOf(z.dir) : lerpAngle(o.yaw, yawOf(z.dir), 1 - Math.exp(-8 * real * UI.speed));
      const cadence = tp === 'breaker' ? 4.4 : tp === 'runner' ? 6.8 : tp === 'tracker' ? 5.6 : 6.2;
      o.phase += dt * (z.moving ? z.def.speed * cadence : z.attacking ? (tp === 'breaker' ? 9.5 : 14) : 2.1);
      if (Math.abs(wx - cx) > cullR || Math.abs(wz - cz) > cullR) continue;
      const ph = o.phase, sp = Math.sin(ph), cp = Math.cos(ph);
      let bob = 0;

      if (tp === 'rusher') {
        // 盲衝：前撲奔跑、雙臂不對稱前伸抓撲、適度重心晃動（避免左右搖擺過大）
        const sw = z.moving ? sp * 0.62 : 0;
        o.l1x = sw; o.l2x = -sw * 0.9;
        bob = z.moving ? Math.abs(sp) * 0.035 : 0;
        if (z.attacking) {
          o.a1x = L.reach - 0.35 + sp * 0.72; o.a1z = 0.18;
          o.a2x = L.reach - 0.35 - sp * 0.72; o.a2z = -0.18;
        } else {
          o.a1x = L.reach + o.armBias - sp * 0.28; o.a1z = 0.12 + cp * 0.05;
          o.a2x = L.reach - o.armBias + cp * 0.32; o.a2z = -0.12 - sp * 0.05;
        }
        o.tx = L.lean * (z.moving ? 1.1 : 0.65) + (z.attacking ? 0.22 + sp * 0.08 : 0);
        o.ty = z.moving ? sp * 0.08 : 0;
        o.tz = o.quirk * 0.35 + (z.moving ? cp * 0.03 : 0);
        o.bodyRz = z.moving ? sp * 0.045 : 0;
      } else if (tp === 'tracker') {
        // 追蹤：冷靜敏捷的追蹤步伐、雙臂自然前後擺動（不僵直平舉）、待機時左右張望
        const sw = z.moving ? sp * 0.68 : 0;
        o.l1x = sw; o.l2x = -sw;
        bob = z.moving ? Math.abs(sp) * 0.032 : 0;
        if (z.attacking) {
          o.a1x = -1.35 + sp * 0.65; o.a1z = 0.12;
          o.a2x = -1.1 - sp * 0.55; o.a2z = -0.12;
        } else {
          o.a1x = z.moving ? -0.32 - sw * 0.85 : -0.18 + sp * 0.06; o.a1z = 0.08;
          o.a2x = z.moving ? -0.32 + sw * 0.85 : -0.18 - sp * 0.06; o.a2z = -0.08;
        }
        o.tx = L.lean * (z.moving ? 1.2 : 0.5) + (z.attacking ? 0.2 : 0);
        o.ty = !z.moving && !z.attacking ? Math.sin(t * 1.6 + o.phase) * 0.22 : (z.moving ? -sp * 0.14 : 0);
        o.tz = o.quirk * 0.35;
        o.bodyRz = z.moving ? sp * 0.04 : 0;
      } else if (tp === 'breaker') {
        // 拆除：沉重踏步＋右手高舉扛大鐵鎚，拆牆／攻擊時大幅高舉往下重砸！
        const sw = z.moving ? sp * 0.48 : 0;
        o.l1x = sw; o.l2x = -sw;
        bob = z.moving ? Math.abs(sp) * 0.055 : 0;
        if (z.attacking) {
          // 蓄力高舉 → 猛力下砸的雙拍重鎚揮擊
          o.a1x = sp > 0 ? -2.45 - sp * 0.35 : -0.35 + sp * 0.45; o.a1z = 0.12;
          o.a2x = -0.65 - sp * 0.3; o.a2z = -0.24;
          o.tx = 0.18 + (sp > 0 ? -0.18 : 0.32); o.ty = sp * 0.14; o.tz = 0;
        } else {
          // 走路時右手將大鐵鎚斜扛在肩側上方（呼應示意圖左側拆除殭屍），左手低垂平衡
          o.a1x = -2.05 + (z.moving ? sp * 0.16 : sp * 0.05); o.a1z = 0.22;
          o.a2x = -0.28 + sw * 0.65; o.a2z = -0.20;
          o.tx = L.lean * (z.moving ? 1.0 : 0.6); o.ty = z.moving ? sp * 0.1 : 0; o.tz = o.quirk * 0.5;
        }
        o.bodyRz = z.moving ? sp * 0.13 : 0;
      } else {
        // 跑酷（runner）：壓低身體的高速衝刺擺臂＋翻牆時的騰空收腿張臂跑酷姿勢（呼應示意圖空中青衣殭屍）
        const sw = z.moving ? sp * 0.88 : 0;
        if (z.vaulting) {
          o.l1x = -1.18; o.l2x = -0.42;
          o.a1x = -1.05; o.a1z = 0.72; o.a2x = -0.85; o.a2z = -0.72;
          o.tx = 0.55; o.ty = 0; o.tz = 0.08; o.bodyRz = 0;
        } else {
          o.l1x = sw; o.l2x = -sw;
          bob = z.moving ? Math.abs(sp) * 0.06 : 0;
          if (z.attacking) {
            o.a1x = -1.35 + sp * 0.75; o.a1z = 0.18;
            o.a2x = -1.35 - sp * 0.75; o.a2z = -0.18;
          } else {
            // 像短跑選手一樣大幅度前後交替擺臂
            o.a1x = z.moving ? -0.45 - sw * 1.1 : -0.35 + sp * 0.08; o.a1z = 0.12;
            o.a2x = z.moving ? -0.45 + sw * 1.1 : -0.35 - sp * 0.08; o.a2z = -0.12;
          }
          o.tx = (z.moving ? 0.48 : 0.22) + (z.attacking ? 0.18 : 0);
          o.ty = z.moving ? -sp * 0.22 : 0;
          o.tz = o.quirk * 0.4;
          o.bodyRz = z.moving ? sp * 0.07 : 0;
        }
      }
      const f = z.flash > 0 ? 1.18 : 1;
      o.scale = z.def.scale; o.fx = f; o.fy = 1 / f;
      o.bx = z.stuckMark > 0 ? Math.sin(t * 40) * 0.03 : 0;
      const gy = o.hop + bob;
      this.pushZombieInst(o, gy);
      if (nb < MAX_BLOBS) { const s = z.r * 3 * z.def.scale; _m4.makeScale(s, 1, s); _m4.setPosition(wx, 0.025, wz); this.blobs.setMatrixAt(nb++, _m4); }
      // 頭上標記：紅 = 發現你；黃 = 被障礙卡住／識破陷阱（合批成 1 個 InstancedMesh）
      if ((z.alertT > 0 || z.stuckMark > 0 || z.trapMark > 0) && na < MAX_Z_INST) {
        _m4.compose(_v3.set(wx, gy + 1.48 * z.def.scale + Math.sin(t * 12) * 0.05, wz), _qAlert, _v3b.set(1, 1, 1));
        this.alertInst.setMatrixAt(na, _m4);
        this.alertInst.setColorAt(na, _col.setHex(z.alertT > 0 ? 0xff3b30 : 0xffd34d));
        na++;
      }
    }
    // 沉入地面的殭屍也寫入同一個 InstancedMesh 批次
    for (let k = this.corpses.length - 1; k >= 0; k--) {
      const c = this.corpses[k]; c.t += real;
      if (c.t > 0.9) { this.releaseZombie(c.o); this.corpses.splice(k, 1); continue; }
      this.pushZombieInst(c.o, -c.t * 1.4);
    }
    for (const type of TYPES) {
      const B = this.zBatches[type], n = B.n;
      B.body.count = n; B.leg.count = n * 2; B.armR.count = n; B.armL.count = n;
      if (n > 0) {
        B.body.instanceMatrix.needsUpdate = true; B.leg.instanceMatrix.needsUpdate = true;
        B.armR.instanceMatrix.needsUpdate = true; B.armL.instanceMatrix.needsUpdate = true;
      }
    }
    this.alertInst.count = na;
    if (na > 0) { this.alertInst.instanceMatrix.needsUpdate = true; if (this.alertInst.instanceColor) this.alertInst.instanceColor.needsUpdate = true; }
    this.blobs.count = nb; this.blobs.instanceMatrix.needsUpdate = true;
  },
  syncStructures(real, t) {
    let no = 0, nt = 0, nb = 0;
    const SB = this.sBatches;
    for (let i = 0; i < N; i++) {
      const s = Grid.cells[i]; let o = this.sMap.get(i);
      if (o && (!s || o.type !== s.type)) { this.releaseStructure(o); this.sMap.delete(i); o = null; }
      if (!s) continue;
      if (!o) { o = this.acquireStructure(s.type); o.g.rotation.y = s.face !== undefined ? yawOf(s.face) : 0; o.born = t; this.sMap.set(i, o); }
      const pop = Math.min(1, (t - o.born) / 0.18), psc = 0.4 + 0.6 * pop + Math.sin(pop * Math.PI) * 0.15;
      const [tx, tz] = W2(ix(i) + 0.5, iy(i) + 0.5);
      if (s.type === 'obstacle') {
        if (no >= MAX_OBS) continue;
        const ky = 0.45 + 0.55 * (s.hp / CFG.BUILD.obstacle.hp);   // 被拆時壓扁
        _q.setFromAxisAngle(_up, o.g.rotation.y);
        _m4.compose(_v3.set(tx, 0, tz), _q, _v3b.set(psc, psc * ky, psc));
        SB.obstacle.setMatrixAt(no++, _m4);
      } else if (s.type === 'trap') {
        if (nt >= MAX_TRAP) continue;
        let sx = psc, sy = psc * (0.35 + 0.65 * s.uses / CFG.BUILD.trap.uses), sz = psc;   // 尖刺隨使用次數磨平
        if (s.flash > 0) { s.flash -= real; const k = 1 + 0.35 * Math.abs(Math.sin(t * 18)); sx *= k; sz *= k; }   // 被殭屍識破：閃一下
        _q.identity();
        _m4.compose(_v3.set(tx, 0, tz), _q, _v3b.set(sx, sy, sz));
        SB.trap.setMatrixAt(nt++, _m4);
      } else {
        if (nb >= MAX_BAIT) continue;
        const k = s.from ? (Game.time - s.t0) / 0.35 : 1;
        let px = tx, py = 0.2 * psc, pz = tz, sc = psc;
        if (k < 1) {                                          // 丟出去的拋物線
          const [fx, fz] = W2(s.from.x, s.from.y);
          px = fx + (tx - fx) * k; pz = fz + (tz - fz) * k; py = (0.25 + Math.sin(k * Math.PI) * 1.3) * psc;
          _e.set(0, 0, k * 6); _q.setFromEuler(_e);
        } else {
          _e.set(0, i, 0); _q.setFromEuler(_e);
          sc = psc * (s.life < 3 ? 0.5 + 0.5 * s.life / 3 : 1);   // 快過期時縮小
        }
        _m4.compose(_v3.set(px, py, pz), _q, _v3b.set(sc, sc, sc));
        SB.bait.setMatrixAt(nb++, _m4);
      }
    }
    SB.obstacle.count = no; if (no > 0) SB.obstacle.instanceMatrix.needsUpdate = true;
    SB.trap.count = nt;     if (nt > 0) SB.trap.instanceMatrix.needsUpdate = true;
    SB.bait.count = nb;     if (nb > 0) SB.bait.instanceMatrix.needsUpdate = true;
  },
  syncScraps(t) {
    const SC = this.scBatches; let n = 0;
    for (const s of Game.scraps) {
      if (n >= MAX_SCRAP) break;
      const [wx, wz] = W2(s.x, s.y);
      _m4.makeTranslation(wx, 0, wz);
      SC.base.setMatrixAt(n, _m4);
      const by = 0.4 + Math.sin(t * 3 + s.id) * 0.05;
      _m4.compose(_v3.set(wx + 0.03, by, wz + 0.02), _qTop, _v3b.set(1, 1, 1));
      SC.top.setMatrixAt(n, _m4);
      const rs = 1 + Math.sin(t * 4 + s.id) * 0.1;
      _m4.compose(_v3.set(wx, 0.03, wz), _qRing, _v3b.set(rs, rs, rs));
      SC.ring.setMatrixAt(n, _m4);
      n++;
    }
    SC.base.count = SC.top.count = SC.ring.count = n;
    if (n > 0) {
      SC.base.instanceMatrix.needsUpdate = true;
      SC.top.instanceMatrix.needsUpdate = true;
      SC.ring.instanceMatrix.needsUpdate = true;
    }
  },
  syncPartAndRadio(t) {
    // 零件
    const pm = this.partMesh;
    if (Game.part) { const [wx, wz] = W2(Game.part.x, Game.part.y); pm.g.visible = true; pm.g.position.set(wx, 0, wz); pm.tor.rotation.y = t * 1.6; pm.kinds.forEach((m, k) => { m.visible = k === Game.parts % 6; }); pm.tor.position.y = 0.55 + Math.sin(t * 3) * 0.08; pm.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.15); }
    else pm.g.visible = false;
    // 無線電與撤離區（叫救援時在無線電、直升機降落後移到停機坪）
    const ev = Game.evac, tgt = ev === 'pickup' ? HELIPAD : RADIO, [zx, zz] = W2(tgt.x, tgt.y);
    this.radioLight.material.color.setHex(ev === 'none' ? 0xff4040 : 0x6fdc8c);
    this.radioLight.visible = ev === 'none' ? Math.floor(t * 2) % 2 === 0 : true;
    this.radioZone.position.set(zx, 0.03, zz);
    this.radioZone.material.opacity = ev === 'ready' || ev === 'pickup' ? 0.5 + Math.sin(t * 4) * 0.2 : 0;
    this.radioZone.scale.setScalar(ev === 'pickup' ? CFG.EVAC.pickupR / CFG.EVAC.radius : 1);
    this.radioBeam.position.set(zx, 7, zz);
    this.radioBeam.material.opacity = ev === 'ready' || ev === 'pickup' ? 0.22 : 0;
    this.rGlow.material.color.setHex(ev === 'none' ? 0xff5040 : 0x6fdc8c);
    this.rGlow.material.opacity = ev === 'none' ? (this.radioLight.visible ? 0.25 : 0.14) : 0.6 + Math.sin(t * 4) * 0.1;
    this.radioLeds.material.color.setHex(Math.floor(t * 3) % 2 ? 0x6fdc8c : 0x2f6b40);
    this.radioParts.forEach((m, k) => { m.visible = k < Game.parts; });
  },
  syncParticles(dt) {
    let n = 0;
    for (const p of this.parts) {
      if (p.t <= 0) continue;
      p.t -= dt;
      if (p.t <= 0) continue;
      if (p.t0) { p.vx *= 0.9; p.vz *= 0.9; p.vy *= 0.9; p.s *= 0.97; }   // 塵土：很快慢下來、縮小
      else p.vy -= 12 * dt;
      p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      _m4.makeScale(p.s, p.s, p.s); _m4.setPosition(p.x, p.y, p.z);
      this.partInst.setMatrixAt(n, _m4);
      this.partInst.setColorAt(n, _col.setHex(p.col));
      n++;
    }
    this.partInst.count = n;
    if (n > 0) {
      this.partInst.instanceMatrix.needsUpdate = true;
      if (this.partInst.instanceColor) this.partInst.instanceColor.needsUpdate = true;
    }
  },
  syncCamera(real, Pd, px, pz) {
    // 鏡頭與陰影跟隨：角色在畫面正中央（只有靠近地圖邊緣時鏡頭才停住）
    const ext = this.portrait ? [R / 2 - 5, C / 2 - 6] : [C / 2 - 8.5, R / 2 - 4.5];
    let tx, tz;
    if (this.portrait) { tx = clamp(px, -ext[1], ext[1]); tz = clamp(pz, -ext[0], ext[0]); }
    else { tx = clamp(px, -ext[0], ext[0]); tz = clamp(pz, -ext[1], ext[1]); }
    // 開場運鏡期間（intro）和「再玩一次」（camSnap）：注視點直接對準主角，鏡頭位置由運鏡負責
    const kc = this.camSnap || this.intro ? 1 : Math.min(1, real * 6); this.camSnap = false;
    this.camLook.x += (tx - this.camLook.x) * kc; this.camLook.z += (tz - this.camLook.z) * kc;
    let look = this.camLook;
    if (Game.phase === 'title') {
      // 標題畫面：鏡頭慢慢繞著無線電轉，角色在畫面右半邊（左半邊留給 Logo）
      this.orbit = (this.orbit || 0) + real * 0.06;
      const [rx, rz] = W2(RADIO.x, RADIO.y), d = 12;
      this.camLook.set(rx - 3.2 * Math.cos(this.orbit), 0, rz + 3.2 * Math.sin(this.orbit) * 0.3);
      this.cam.position.set(rx + Math.sin(this.orbit) * d, 7.5, rz + Math.cos(this.orbit) * d);
    } else {
      this.cam.position.copy(this.camDir).multiplyScalar(this.camDist).add(this.camLook);
      if (this.intro) {   // 開場運鏡：從主角後斜上方較遠處 zoom in 到遊玩鏡位
        const I = this.intro; I.t += real;
        const u = Math.min(1, I.t / I.dur), k = 1 - Math.pow(1 - u, 3);
        _v3.copy(this.cam.position);
        this.cam.position.lerpVectors(I.pos, _v3, k);
        look = _v3b.lerpVectors(I.look, this.camLook, k);
        const fogMul = 1 + (1 - k) * 1.1;
        this.scene.fog.near = this.camDist * 0.9 * fogMul;
        this.scene.fog.far = this.camDist * 1.55 * fogMul;
        if (u >= 1) this.intro = null;
      }
    }
    if (this.shake > 0) {
      const s = this.shake * this.shake;
      this.cam.position.x += (Math.random() - 0.5) * s * 1.6; this.cam.position.y += (Math.random() - 0.5) * s; this.cam.position.z += (Math.random() - 0.5) * s * 1.6;
      this.shake = Math.max(0, this.shake - real * 1.6);
    }
    this.cam.lookAt(look);
    // 飄動的霧團：面朝鏡頭的單一 InstancedMesh，在玩家周圍一圈慢慢漂，離太遠就換到另一邊
    const cq = this.cam.quaternion;
    for (let k = 0; k < this.mist.length; k++) {
      const m = this.mist[k];
      m.x += m.vx * real; m.z += m.vz * real;
      const dx = m.x - this.camLook.x, dz = m.z - this.camLook.z;
      if (Math.hypot(dx, dz) > 17) { const a = Math.random() * 6.283, r = 9 + Math.random() * 6; m.x = this.camLook.x + Math.cos(a) * r; m.z = this.camLook.z + Math.sin(a) * r; }
      _m4.compose(_v3.set(m.x, m.y, m.z), cq, _v3c.set(m.sx, m.sy, 1));
      this.mistMesh.setMatrixAt(k, _m4);
    }
    this.mistMesh.instanceMatrix.needsUpdate = true;
    // 加速時鏡頭視角稍微拉寬，增加速度感
    const fov = 42 + (Pd.boostT > 0 && !this.boarded && Game.phase === 'play' ? 4 : 0);
    if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov += (fov - this.cam.fov) * Math.min(1, real * 8); this.cam.updateProjectionMatrix(); }
    this.sun.target.position.copy(this.camLook); this.sun.position.set(this.camLook.x - 6, 16, this.camLook.z + 8);
  },

  sync(dt, real) {
    if (this.ctxLost) return;
    const cw = Math.round(Math.max(this.cv?.clientWidth || 0, window.innerWidth || 0));
    const ch = Math.round(Math.max(this.cv?.clientHeight || 0, window.innerHeight || 0));
    if (cw >= 2 && ch >= 2 && (cw !== this.lastW || ch !== this.lastH)) this.resize();
    const Pd = Game.player, t = performance.now() / 1000, [px, pz] = W2(Pd.x, Pd.y);
    this.syncPlayer(real, t, Pd, px, pz);
    this.syncZombies(dt, real, t);
    this.syncStructures(real, t);
    this.syncScraps(t);
    this.syncPartAndRadio(t);
    this.updateHeli(real, t);
    this.updateFire(real, t);
    this.syncParticles(dt);
    this.ov.visible = UI.mem;
    this.syncCamera(real, Pd, px, pz);
    this.updateSpeedLines(real, Pd, px, pz);
    this.r.render(this.scene, this.cam);
  },
  /** 開始遊戲：從主角後斜上方較遠處，以 zoom in 運鏡平滑帶進遊玩鏡位 */
  startIntro(dur = 1.35) {
    const P = Game.player, [px, pz] = W2(P.x, P.y);
    const ext = this.portrait ? [R / 2 - 5, C / 2 - 6] : [C / 2 - 8.5, R / 2 - 4.5];
    const tx = this.portrait ? clamp(px, -ext[1], ext[1]) : clamp(px, -ext[0], ext[0]);
    const tz = this.portrait ? clamp(pz, -ext[0], ext[0]) : clamp(pz, -ext[1], ext[1]);
    this.camLook.set(tx, 0, tz);
    const side = new THREE.Vector3(-this.camDir.z, 0, this.camDir.x).normalize();
    const pos = this.camDir.clone().multiplyScalar(this.camDist * 1.95)
      .addScaledVector(side, this.camDist * 0.48)
      .add(new THREE.Vector3(tx, 3.5, tz));
    this.intro = { pos, look: new THREE.Vector3(tx, 0.5, tz), t: 0, dur };
  },
  /** 世界座標 → 螢幕座標（給指引箭頭用） */
  toScreen(x, y, h = 0.5) {
    const [wx, wz] = W2(x, y), v = new THREE.Vector3(wx, h, wz).project(this.cam);
    return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight, behind: v.z > 1 };
  },
  pick(cx, cy) {
    const v = new THREE.Vector2(cx / window.innerWidth * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(v, this.cam);
    const hit = new THREE.Vector3();
    if (!rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
    return [hit.x + C / 2, hit.z + R / 2];
  },
};
