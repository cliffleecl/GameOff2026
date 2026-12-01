/* 程式產生的風格化低／中面數模型：角色、荒涼都市建築／商店／住家、可翻越廢棄轎車、路障、道具。
 *
 * 做法：
 *   - 角色（主角與四種殭屍）使用 10~12 邊 LatheGeometry / 球體 / 圓柱塑形，搭配平滑法線（smooth shading）
 *     呈現貼近示意圖的流線有機輪廓，擺脫方塊感；每個身體仍合併為單一幾何，維持低 draw call。
 *   - 建築與場景維持俐落低面數切面（flatShading）與 InstancedMesh 批次繪製。
 *
 * glow：0~1，該零件不受光照影響、自己發亮（殭屍眼睛、胸前手電筒、警示燈、無線電燈）。 */
import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpC = new THREE.Color();

/** 一個零件：幾何＋顏色＋位置／旋轉／縮放／自發光 */
export const part = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], glow = 0) => ({ geo, color, p, r, s, glow });

/** 把零件合併成一個幾何。ao：[最暗倍率, 開始變亮的高度, 全亮的高度]，做出腳邊環境遮蔽感 */
export function merge(parts, ao = null) {
  const list = parts.map(pt => {
    const g = pt.geo.index ? pt.geo.toNonIndexed() : pt.geo.clone();
    tmpE.set(pt.r[0], pt.r[1], pt.r[2]); tmpQ.setFromEuler(tmpE);
    tmpM.compose(new THREE.Vector3(...pt.p), tmpQ, new THREE.Vector3(...pt.s)); g.applyMatrix4(tmpM);
    const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3), glow = new Float32Array(n);
    tmpC.set(pt.color);
    for (let i = 0; i < n; i++) {
      let k = 1;
      if (ao && !pt.glow) { const t = Math.min(1, Math.max(0, (pos.getY(i) - ao[1]) / (ao[2] - ao[1]))); k = ao[0] + (1 - ao[0]) * t; }
      col[i * 3] = tmpC.r * k; col[i * 3 + 1] = tmpC.g * k; col[i * 3 + 2] = tmpC.b * k; glow[i] = pt.glow;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    return g;
  });
  const out = BufferGeometryUtils.mergeBufferGeometries(list);
  for (const g of list) g.dispose();
  out.computeBoundingSphere();
  return out;
}

/** 角色與道具共用材質：頂點顏色＋平滑陰影（smooth shading，讓圓潤角色曲面自然過渡）＋自發光零件 */
export function glowMaterial() {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 3, specular: 0x0a0d14, flatShading: false });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float glow;\nvarying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGlow = glow;');
    sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader.replace(
      'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
      'gl_FragColor = vec4( mix( outgoingLight, diffuseColor.rgb * 1.55, vGlow ), diffuseColor.a );');
  };
  return m;
}

/* ---------------- 基本與有機塑形幾何 ---------------- */
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const SPH = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const CYL = (r1, r2, h, n = 10) => new THREE.CylinderGeometry(r1, r2, h, n);
const CONE = (r, h, n = 7) => new THREE.ConeGeometry(r, h, n);
const OCT = r => new THREE.OctahedronGeometry(r, 0);

/** 旋轉體（Lathe）：用來塑出圓潤的頭型、倒梯形流線軀幹、衣領、大衣下襬與圓滑鞋型 */
const LATHE = (pts, segs = 12, sx = 1, sz = 1) => {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  if (sx !== 1 || sz !== 1) { g.scale(sx, 1, sz); g.computeVertexNormals(); }
  return g;
};

/** 錐形方塊（建築屋頂斜坡、汽車引擎蓋與擋風玻璃用） */
const TB = (wt, dt, wb, db, h) => {
  const g = new THREE.BoxGeometry(1, h, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const top = pos.getY(i) > 0;
    pos.setX(i, pos.getX(i) * (top ? wt : wb));
    pos.setZ(i, pos.getZ(i) * (top ? dt : db));
  }
  g.computeVertexNormals();
  return g;
};

/** 通用流線人頭剖面（圓顱骨＋臉頰＋收窄下巴），透過 scale 調整寬窄 */
const HEAD_PROFILE = [
  [0.001, -0.12], [0.055, -0.115], [0.095, -0.075], [0.118, -0.01],
  [0.122, 0.05], [0.115, 0.10], [0.085, 0.135], [0.001, 0.145],
];

/* ============================== 殭屍 ==============================
 * 參考示意圖打造四種高辨識度、曲面流線的風格化殭屍：
 *   盲衝（rusher）：破爛深紅短袖上衣、露膚撕裂衣角、深色破褲、發光紅眼、駝背前撲
 *   繞路（pathfinder）：亮黃色立領長版探險大衣（內搭深色衣＋腰帶＋大背包）＋深色鴨舌探險帽、發光黃眼
 *   拆除（breaker）：寬肩壯碩體型、白汗衫＋紫色吊帶工作服、圓弧白色安全帽、右手巨型大鐵鎚、發光橘紅眼
 *   跑酷（vaulter）：修長流線體態、青綠色高領拉鍊運動服＋白色條紋、運動鞋、發光青眼 */
const ZSKIN = 0x5c8c48, ZSKIN_D = 0x416632, ZEYE_BG = 0x1a2416, ZMOUTH = 0x1a1216, ZTOOTH = 0xcac6b4;
const SHOE = 0x1e2128, HAIR = 0x242026;

export const ZOMBIE_LOOK = {
  rusher:     { shirt: 0xb82924, shirt2: 0x7c1816, pants: 0x2b3230, eye: 0xff2e22, lean: 0.30, reach: -1.35, legLen: 0.35, w: 0.98 },
  pathfinder: { shirt: 0xebb920, shirt2: 0xbd8e12, pants: 0x2d415c, eye: 0xffe838, lean: 0.12, reach: -0.62, legLen: 0.35, w: 1.0 },
  breaker:    { shirt: 0xd8dce4, shirt2: 0x5d4b8c, pants: 0x4b3b75, eye: 0xff6a1a, lean: 0.14, reach: -0.45, legLen: 0.33, w: 1.24 },
  vaulter:    { shirt: 0x15a4a4, shirt2: 0x0e757a, pants: 0x128c8e, eye: 0x40fff2, lean: 0.36, reach: -0.88, legLen: 0.42, w: 0.94 },
};

/** 圓潤立體殭屍頭顱（12 邊 Lathe＋凹陷眼窩＋發光圓眼＋鼻梁＋張口牙齒） */
function addZombieHead(P, hY, eyeColor, skin = ZSKIN, skinD = ZSKIN_D, sx = 1.0, sz = 1.04, sy = 1.0) {
  const s = (sx + sy) * 0.5;
  P.push(part(CYL(0.052 * s, 0.066 * s, 0.10 * sy, 10), skinD, [0, hY - 0.13 * sy, 0.01]));
  P.push(part(LATHE(HEAD_PROFILE, 12, sx, sz), skin, [0, hY, 0.015], [0, 0, 0], [1, sy, 1]));
  // 眉骨與耳朵
  P.push(part(SPH(0.048 * s, 8, 6), skinD, [0.05 * sx, hY + 0.045 * sy, 0.108 * sz], [0, 0, 0], [1.2, 0.45, 0.6]));
  P.push(part(SPH(0.048 * s, 8, 6), skinD, [-0.05 * sx, hY + 0.045 * sy, 0.108 * sz], [0, 0, 0], [1.2, 0.45, 0.6]));
  P.push(part(SPH(0.032 * s, 8, 6), skinD, [0.118 * sx, hY, 0.005], [0, 0, 0], [0.55, 1.1, 0.8]));
  P.push(part(SPH(0.032 * s, 8, 6), skinD, [-0.118 * sx, hY, 0.005], [0, 0, 0], [0.55, 1.1, 0.8]));
  // 凹陷眼窩＋發光雙眼
  P.push(part(SPH(0.036 * s, 8, 6), ZEYE_BG, [0.054 * sx, hY + 0.016 * sy, 0.112 * sz], [0, 0, 0], [1.15, 0.85, 0.55]));
  P.push(part(SPH(0.036 * s, 8, 6), ZEYE_BG, [-0.054 * sx, hY + 0.016 * sy, 0.112 * sz], [0, 0, 0], [1.15, 0.85, 0.55]));
  P.push(part(SPH(0.025 * s, 8, 6), eyeColor, [0.054 * sx, hY + 0.016 * sy, 0.126 * sz], [0, 0, 0], [1.1, 0.82, 0.5], 1));
  P.push(part(SPH(0.025 * s, 8, 6), eyeColor, [-0.054 * sx, hY + 0.016 * sy, 0.126 * sz], [0, 0, 0], [1.1, 0.82, 0.5], 1));
  // 鼻子＋張開的嘴與牙齒
  P.push(part(CONE(0.02 * s, 0.042 * sy, 5), skinD, [0, hY - 0.018 * sy, 0.128 * sz], [0.4, 0, 0]));
  P.push(part(SPH(0.042 * s, 8, 6), ZMOUTH, [0, hY - 0.072 * sy, 0.104 * sz], [0, 0, 0], [1.15, 0.65, 0.5]));
  P.push(part(B(0.062 * sx, 0.014 * sy, 0.02), ZTOOTH, [0, hY - 0.058 * sy, 0.116 * sz]));
}

/** 殭屍身體（不含手腳）：原點在腳底，前方是 +z */
function zombieBody(type) {
  const L = ZOMBIE_LOOK[type], w = L.w, hip = L.legLen, P = [];
  const tH = type === 'breaker' ? 0.39 : type === 'vaulter' ? 0.40 : 0.36;
  const hY = hip + tH + 0.18;

  if (type === 'rusher') {
    // 盲衝：流線破爛紅 T 恤＋撕裂衣角＋露出綠皮膚
    const torsoProf = [[0.001, 0], [0.13, 0.01], [0.14, 0.12], [0.175, 0.28], [0.155, 0.355], [0.07, 0.37], [0.001, 0.37]];
    P.push(part(LATHE(torsoProf, 12, w, 0.68), L.shirt, [0, hip, 0]));
    P.push(part(CYL(0.135 * w, 0.13 * w, 0.08, 10), L.pants, [0, hip + 0.02, 0], [0, 0, 0], [1, 1, 0.72]));
    // 領口＋胸口破損與露膚
    P.push(part(new THREE.TorusGeometry(0.078, 0.018, 6, 12), L.shirt2, [0, hip + tH - 0.005, 0.01], [Math.PI / 2, 0, 0], [1.1, 0.85, 1]));
    P.push(part(SPH(0.055, 8, 6), L.shirt2, [0.06, hip + 0.15, 0.095], [0, 0, 0], [1.1, 1.0, 0.4]));
    P.push(part(SPH(0.045, 8, 6), ZSKIN_D, [-0.07, hip + 0.24, 0.098], [0, 0, 0], [1.0, 0.85, 0.35]));
    // 撕裂衣角布條
    P.push(part(CONE(0.045, 0.11, 5), L.shirt, [-0.09, hip - 0.02, 0.075], [Math.PI + 0.15, 0, 0.15]));
    P.push(part(CONE(0.04, 0.095, 5), L.shirt2, [0.08, hip - 0.015, 0.075], [Math.PI + 0.1, 0, -0.15]));
    P.push(part(CONE(0.05, 0.1, 5), L.shirt2, [0, hip - 0.02, -0.08], [Math.PI - 0.15, 0, 0]));
    addZombieHead(P, hY, L.eye, ZSKIN, ZSKIN_D, 1.0, 1.05, 1.02);
    // 凌亂稀疏黑髮（圓潤髮帽＋幾撮翹起髮束）
    P.push(part(new THREE.SphereGeometry(0.128, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), HAIR, [0, hY + 0.02, -0.005], [-0.15, 0, 0]));
    P.push(part(CONE(0.042, 0.09, 5), HAIR, [-0.06, hY + 0.145, -0.02], [-0.4, 0, 0.45]));
    P.push(part(CONE(0.036, 0.08, 5), HAIR, [0.05, hY + 0.14, 0.02], [0.2, 0, -0.35]));
  } else if (type === 'pathfinder') {
    // 繞路：亮黃色長版立領探險大衣（不再包住頭）＋深色內搭衣＋腰帶＋圓潤探險大背包＋深色鴨舌帽
    // 內搭深灰上衣（大衣微敞開的正面可見）
    const innerProf = [[0.001, 0], [0.135, 0.01], [0.155, 0.25], [0.145, 0.355], [0.068, 0.37], [0.001, 0.37]];
    P.push(part(LATHE(innerProf, 12, 0.96, 0.68), 0x2a3140, [0, hip, 0.01]));
    // 黃色長版大衣外殼（微外擴 A 字下襬＋厚實肩部）
    const coatProf = [
      [0.215, -0.09], [0.19, 0.02], [0.165, 0.14], [0.185, 0.29], [0.165, 0.355], [0.09, 0.375],
    ];
    P.push(part(LATHE(coatProf, 12, 1.04, 0.72), L.shirt, [0, hip, -0.01]));
    // 正面大衣開襟（深灰內搭前襟＋翻領與立領）
    P.push(part(B(0.068, 0.28, 0.028), 0x262d3b, [0, hip + 0.22, 0.118]));
    P.push(part(CYL(0.095, 0.105, 0.075, 10), L.shirt2, [0, hip + tH + 0.015, -0.005], [0, 0, 0], [1.05, 1, 0.9]));
    P.push(part(TB(0.058, 0.036, 0.038, 0.028, 0.17), L.shirt2, [0.068, hip + 0.27, 0.115], [0, 0, -0.18]));
    P.push(part(TB(0.058, 0.036, 0.038, 0.028, 0.17), L.shirt2, [-0.068, hip + 0.27, 0.115], [0, 0, 0.18]));
    // 深色大衣腰帶＋金屬扣＋口袋
    P.push(part(CYL(0.165, 0.168, 0.045, 12), 0x2b241d, [0, hip + 0.11, -0.005], [0, 0, 0], [1.06, 1, 0.74]));
    P.push(part(B(0.055, 0.052, 0.028), 0xd4ad42, [0, hip + 0.11, 0.125]));
    P.push(part(B(0.085, 0.075, 0.025), L.shirt2, [0.12, hip + 0.02, 0.115], [0, 0.25, 0]));
    P.push(part(B(0.085, 0.075, 0.025), L.shirt2, [-0.12, hip + 0.02, 0.115], [0, -0.25, 0]));
    // 圓潤探險大背包＋捲起的睡袋＋天線＋胸前斜背帶
    P.push(part(SPH(0.15, 10, 8), 0x45372a, [0, hip + 0.20, -0.185], [0, 0, 0], [0.95, 1.15, 0.65]));
    P.push(part(CYL(0.044, 0.044, 0.26, 8), 0x332920, [0, hip + 0.36, -0.195], [0, 0, Math.PI / 2]));
    P.push(part(CYL(0.009, 0.011, 0.26, 6), 0x9aa4b8, [0.10, hip + 0.48, -0.21]));
    P.push(part(B(0.036, 0.26, 0.024), 0x26211c, [0.095, hip + 0.23, 0.112], [0, 0, -0.08]));
    P.push(part(B(0.036, 0.26, 0.024), 0x26211c, [-0.095, hip + 0.23, 0.112], [0, 0, 0.08]));
    // 完整顯露的立體綠皮膚殭屍頭＋深色探險鴨舌帽（帽身圓潤＋黃色飾帶＋前帽簷）
    addZombieHead(P, hY, L.eye, ZSKIN, ZSKIN_D, 0.98, 1.04, 1.0);
    P.push(part(new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), 0x2b3240, [0, hY + 0.045, 0.005], [-0.12, 0, 0]));
    P.push(part(CYL(0.131, 0.133, 0.026, 12), L.shirt, [0, hY + 0.06, 0.008], [-0.12, 0, 0]));        // 帽緣黃色飾帶
    P.push(part(CYL(0.12, 0.13, 0.018, 10, 1, false, -Math.PI * 0.45, Math.PI * 0.9), 0x1e2430, [0, hY + 0.05, 0.085], [0.12, 0, 0], [1.05, 1, 1.2])); // 鴨舌帽前簷
  } else if (type === 'breaker') {
    // 拆除：寬厚壯碩體態、白汗衫＋紫色吊帶工作褲＋黃銅扣＋圓弧白色工程安全帽
    const bulkProf = [[0.001, 0], [0.165, 0.01], [0.18, 0.14], [0.215, 0.30], [0.185, 0.38], [0.085, 0.40], [0.001, 0.40]];
    P.push(part(LATHE(bulkProf, 12, w, 0.72), L.shirt, [0, hip, 0]));
    // 紫色吊帶褲腰臀部＋前胸片＋口袋＋雙肩吊帶
    const ovProf = [[0.17, -0.02], [0.185, 0.06], [0.19, 0.15]];
    P.push(part(LATHE(ovProf, 12, w * 1.02, 0.75), L.pants, [0, hip, 0]));
    P.push(part(B(0.28 * w, 0.22, 0.04), L.shirt2, [0, hip + 0.22, 0.132]));
    P.push(part(B(0.14 * w, 0.095, 0.025), L.pants, [0, hip + 0.19, 0.152]));
    P.push(part(B(0.28 * w, 0.20, 0.04), L.shirt2, [0, hip + 0.21, -0.13]));
    P.push(part(B(0.055, 0.22, 0.036), L.shirt2, [0.12 * w, hip + 0.30, 0.128]));
    P.push(part(B(0.055, 0.22, 0.036), L.shirt2, [-0.12 * w, hip + 0.30, 0.128]));
    P.push(part(CYL(0.028, 0.028, 0.24, 6), L.shirt2, [0.12 * w, hip + 0.39, 0], [Math.PI / 2, 0, 0]));
    P.push(part(CYL(0.028, 0.028, 0.24, 6), L.shirt2, [-0.12 * w, hip + 0.39, 0], [Math.PI / 2, 0, 0]));
    P.push(part(SPH(0.02, 8, 6), 0xdcb24a, [0.12 * w, hip + 0.29, 0.152]));
    P.push(part(SPH(0.02, 8, 6), 0xdcb24a, [-0.12 * w, hip + 0.29, 0.152]));
    // 重型圓弧工具腰帶
    P.push(part(CYL(0.195 * w, 0.195 * w, 0.055, 12), 0x25232b, [0, hip + 0.13, 0], [0, 0, 0], [1, 1, 0.76]));
    P.push(part(B(0.07, 0.06, 0.03), 0xb89640, [0, hip + 0.13, 0.152]));
    // 寬大厚實的圓潤頭顱＋流線白色工程安全帽
    addZombieHead(P, hY, L.eye, 0x528242, 0x395e2d, 1.12, 1.12, 1.06);
    P.push(part(new THREE.SphereGeometry(0.158, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), 0xe8edf4, [0, hY + 0.065, 0.015], [0, 0, 0], [1.0, 0.88, 1.05]));
    P.push(part(CYL(0.02, 0.024, 0.22, 8), 0xf6f8fc, [0, hY + 0.172, 0.015], [Math.PI / 2, 0, 0]));
    P.push(part(new THREE.TorusGeometry(0.16, 0.015, 6, 16), 0xd0d7e3, [0, hY + 0.068, 0.018], [Math.PI / 2, 0, 0], [1.0, 1.05, 1]));
    P.push(part(CYL(0.135, 0.145, 0.018, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84), 0xdde2ec, [0, hY + 0.062, 0.088], [0.1, 0, 0]));
  } else if (type === 'vaulter') {
    // 跑酷：修長流線運動體態、青綠色高領拉鍊外套＋白色拉鍊線與肩側賽車條紋
    const athProf = [[0.001, 0], [0.12, 0.01], [0.13, 0.14], [0.17, 0.32], [0.15, 0.39], [0.072, 0.41], [0.001, 0.41]];
    P.push(part(LATHE(athProf, 12, w, 0.66), L.shirt, [0, hip, 0]));
    P.push(part(CYL(0.125 * w, 0.12 * w, 0.07, 10), L.pants, [0, hip + 0.02, 0], [0, 0, 0], [1, 1, 0.7]));
    P.push(part(CYL(0.082, 0.098, 0.075, 10), L.shirt2, [0, hip + tH + 0.02, 0]));           // 運動立領
    P.push(part(B(0.024, tH + 0.03, 0.022), 0xf0f6fa, [0, hip + tH / 2 + 0.01, 0.108]));     // 白色正面拉鍊
    P.push(part(CYL(0.022, 0.022, 0.34 * w, 6), 0xf0f6fa, [0, hip + tH - 0.01, 0.01], [0, 0, Math.PI / 2])); // 肩部白條紋
    P.push(part(B(0.028, tH * 0.82, 0.024), 0xf0f6fa, [0.142 * w, hip + tH / 2, 0]));
    P.push(part(B(0.028, tH * 0.82, 0.024), 0xf0f6fa, [-0.142 * w, hip + tH / 2, 0]));
    addZombieHead(P, hY + 0.015, L.eye, 0x589152, 0x3b6938, 1.05, 1.08, 1.06);
  }
  return merge(P, [0.7, 0, hip + tH]);
}

/** 圓滑有機殭屍手臂（原點＝肩膀，往下垂；10 邊錐形圓柱＋圓肩關節＋手掌） */
function zombieArm(type, right) {
  const L = ZOMBIE_LOOK[type], P = [];
  const len = type === 'vaulter' ? 0.38 : type === 'breaker' ? 0.38 : 0.33;
  const r = type === 'breaker' ? 0.072 : type === 'vaulter' ? 0.048 : 0.052;

  if (type === 'rusher') {
    P.push(part(SPH(r * 1.18, 10, 7), L.shirt, [0, -0.01, 0]));
    P.push(part(CYL(r * 1.12, r * 1.02, 0.11, 10), L.shirt, [0, -0.06, 0]));
    P.push(part(CYL(r * 0.92, r * 0.70, len - 0.10, 10), right ? ZSKIN_D : ZSKIN, [0, -0.11 - (len - 0.10) / 2, 0]));
    P.push(part(SPH(r * 0.78, 8, 6), ZSKIN_D, [0, -len - 0.02, 0.012], [0, 0, 0], [0.9, 1.15, 1.1]));
  } else if (type === 'pathfinder') {
    P.push(part(SPH(r * 1.18, 10, 7), L.shirt, [0, -0.01, 0]));
    P.push(part(CYL(r * 1.12, r * 0.92, len - 0.02, 10), L.shirt, [0, -(len - 0.02) / 2, 0]));
    P.push(part(CYL(r * 1.02, r * 1.02, 0.036, 10), L.shirt2, [0, -len + 0.01, 0]));
    P.push(part(SPH(r * 0.78, 8, 6), ZSKIN, [0, -len - 0.025, 0.01], [0, 0, 0], [0.9, 1.1, 1.05]));
  } else if (type === 'breaker') {
    P.push(part(SPH(r * 1.2, 10, 7), L.shirt, [0, -0.01, 0]));
    P.push(part(CYL(r * 1.15, r * 1.05, 0.13, 10), L.shirt, [0, -0.065, 0]));
    P.push(part(CYL(r * 1.02, r * 0.78, len - 0.12, 10), 0x528242, [0, -0.125 - (len - 0.12) / 2, 0]));
    P.push(part(SPH(r * 0.85, 8, 6), 0x395e2d, [0, -len - 0.02, 0.015]));
    if (right) {
      // 重型長柄大鐵鎚
      P.push(part(CYL(0.022, 0.026, 0.70, 8), 0x6e492a, [0, -len - 0.02, 0.19], [Math.PI / 2, 0, 0]));
      P.push(part(B(0.15, 0.16, 0.28), 0x3a404d, [0, -len - 0.02, 0.52]));
      P.push(part(B(0.16, 0.13, 0.045), 0x646e80, [0, -len - 0.02, 0.66]));
      P.push(part(B(0.16, 0.13, 0.045), 0x646e80, [0, -len - 0.02, 0.38]));
    }
  } else {
    P.push(part(SPH(r * 1.15, 10, 7), L.shirt, [0, -0.01, 0]));
    P.push(part(CYL(r * 1.08, r * 0.84, len - 0.02, 10), L.shirt, [0, -(len - 0.02) / 2, 0]));
    P.push(part(B(0.02, len - 0.04, 0.024), 0xf0f6fa, [right ? r * 0.92 : -r * 0.92, -(len - 0.02) / 2, 0]));
    P.push(part(CYL(r * 0.9, r * 0.9, 0.028, 10), L.shirt2, [0, -len + 0.01, 0]));
    P.push(part(SPH(r * 0.78, 8, 6), 0x589152, [0, -len - 0.022, 0.01]));
  }
  return merge(P);
}

/** 圓滑有機殭屍腿部（原點＝髖關節，往下垂） */
function zombieLeg(type) {
  const L = ZOMBIE_LOOK[type], len = L.legLen;
  const r = type === 'vaulter' ? 0.056 : type === 'breaker' ? 0.082 : 0.068;
  const P = [];
  if (type === 'pathfinder') {
    P.push(part(CYL(r, r * 0.86, len * 0.52, 10), L.pants, [0, -len * 0.26, 0]));
    P.push(part(CYL(r * 0.92, r * 0.82, len * 0.44, 10), SHOE, [0, -len * 0.72, 0]));
    P.push(part(SPH(r * 0.96, 10, 6), SHOE, [0, -len + 0.035, 0.032], [0, 0, 0], [0.95, 0.62, 1.55]));
  } else if (type === 'vaulter') {
    P.push(part(CYL(r, r * 0.76, len - 0.05, 10), L.pants, [0, -(len - 0.05) / 2, 0]));
    P.push(part(B(r * 2.02, len - 0.07, 0.02), 0xf0f6fa, [0, -(len - 0.05) / 2, 0]));
    P.push(part(SPH(r * 0.92, 10, 6), 0xf0f6fa, [0, -len + 0.035, 0.032], [0, 0, 0], [0.98, 0.62, 1.6]));
    P.push(part(CYL(r * 0.95, r * 0.98, 0.02, 10), L.shirt, [0, -len + 0.01, 0.032], [0, 0, 0], [1.0, 1, 1.6]));
  } else {
    P.push(part(CYL(r, r * 0.80, len - 0.05, 10), L.pants, [0, -(len - 0.05) / 2, 0]));
    if (type === 'breaker') P.push(part(SPH(r * 0.82, 8, 6), L.shirt2, [0, -len * 0.46, r * 0.55], [0, 0, 0], [0.9, 0.9, 0.45]));
    P.push(part(SPH(r * 0.98, 10, 6), SHOE, [0, -len + 0.035, 0.035], [0, 0, 0], [1.0, 0.65, 1.55]));
  }
  return merge(P, [0.74, -len, 0]);
}

const zCache = {};
/** 每型殭屍幾何只建一次，所有同型共用 */
export function zombieGeos(type) {
  if (!zCache[type]) zCache[type] = { body: zombieBody(type), armR: zombieArm(type, true), armL: zombieArm(type, false), leg: zombieLeg(type) };
  return zCache[type];
}

/* ============================== 玩家 ==============================
 * 參考示意圖打造高精細流線低面數跑酷主角：
 *   圓潤立體頭型＋往後掠的多層棕色刺蝟髮束＋貼合額頭的白色頭帶（含腦後飄帶）、
 *   流線橘色帽 T（帽兜自然垂在頸後、白色內搭下襬、抽繩、前口袋）、
 *   圓弧深色後背包＋胸前十字背帶與發光胸燈、修身圓柱深灰運動褲、白襪邊、棕色白底圓弧球鞋。 */
const HOODIE = 0xf0681e, HOODIE_D = 0xc24c12, HOODIE_IN = 0x8f340b;
const PPANTS = 0x222733, PSKIN = 0xe3b28c, PSKIN_D = 0xc8926a, PHAIR = 0x4b2a17, PHAIR_L = 0x6b3e22;
const PACK = 0x29303b, PACK_D = 0x1a1f28;

export function playerGeos() {
  const hip = 0.35, tH = 0.34, tY = hip + tH / 2, hY = hip + tH + 0.175;
  const torsoProf = [[0.001, 0], [0.132, 0.01], [0.138, 0.12], [0.172, 0.28], [0.155, 0.34], [0.072, 0.355], [0.001, 0.355]];
  const P = [
    // 腰部褲頭＋圓弧白色內搭衣襬
    part(CYL(0.128, 0.125, 0.06, 12), PPANTS, [0, hip + 0.005, 0], [0, 0, 0], [1, 1, 0.72]),
    part(CYL(0.138, 0.142, 0.042, 12), 0xf0f3f8, [0, hip + 0.045, 0], [0, 0, 0], [1.02, 1, 0.74]),
    // 流線橘色帽 T 軀幹（12 邊橢圓 Lathe）＋前口袋＋白色抽繩
    part(LATHE(torsoProf, 12, 1.0, 0.68), HOODIE, [0, hip + 0.02, 0]),
    part(SPH(0.088, 10, 6), HOODIE_D, [0, hip + 0.135, 0.088], [0, 0, 0], [1.18, 0.68, 0.35]),
    part(CYL(0.008, 0.008, 0.11, 6), 0xf0f2f7, [0.04, hip + tH - 0.03, 0.112], [0, 0, -0.08]),
    part(CYL(0.008, 0.008, 0.11, 6), 0xf0f2f7, [-0.04, hip + tH - 0.03, 0.112], [0, 0, 0.08]),
    // 垂在頸後的圓弧橘色帽兜（環繞領口後方）
    part(new THREE.TorusGeometry(0.105, 0.042, 8, 14), HOODIE_D, [0, hip + tH + 0.03, -0.025], [Math.PI / 2 + 0.28, 0, 0], [1.18, 1.0, 0.9]),
    part(new THREE.TorusGeometry(0.075, 0.024, 6, 12), HOODIE_IN, [0, hip + tH + 0.035, 0.01], [Math.PI / 2 + 0.15, 0, 0], [1.1, 0.85, 0.9]),
    // 圓潤深色後背包＋胸前背帶＋圓柱發光胸燈
    part(SPH(0.135, 10, 8), PACK, [0, tY + 0.03, -0.15], [0, 0, 0], [0.88, 1.12, 0.56]),
    part(SPH(0.115, 10, 6), 0x3b4454, [0, tY + 0.135, -0.145], [0, 0, 0], [0.92, 0.45, 0.58]),
    part(B(0.034, 0.26, 0.022), PACK_D, [0.085, tY + 0.03, 0.105], [0, 0, -0.1]),
    part(B(0.034, 0.26, 0.022), PACK_D, [-0.085, tY + 0.03, 0.105], [0, 0, 0.1]),
    part(CYL(0.018, 0.018, 0.18, 6), PACK_D, [0, tY + 0.055, 0.11], [0, 0, Math.PI / 2]),
    part(CYL(0.042, 0.046, 0.04, 10), PACK_D, [0, tY + 0.055, 0.125], [Math.PI / 2, 0, 0]),
    part(SPH(0.034, 10, 8), 0xffffff, [0, tY + 0.055, 0.146], [0, 0, 0], [1, 1, 0.5], 1),      // 發光胸燈
    // 脖子＋圓潤立體頭型（12 邊 Lathe＋五官）
    part(CYL(0.05, 0.058, 0.09, 10), PSKIN_D, [0, hY - 0.125, 0.01]),
    part(LATHE(HEAD_PROFILE, 12, 1.0, 1.02), PSKIN, [0, hY, 0.015]),
    part(SPH(0.028, 8, 6), PSKIN_D, [0.115, hY - 0.01, 0.005], [0, 0, 0], [0.5, 1.0, 0.8]),
    part(SPH(0.028, 8, 6), PSKIN_D, [-0.115, hY - 0.01, 0.005], [0, 0, 0], [0.5, 1.0, 0.8]),
    part(CONE(0.016, 0.036, 5), PSKIN_D, [0, hY - 0.022, 0.124], [0.35, 0, 0]),               // 鼻子
    part(B(0.044, 0.015, 0.018), PHAIR, [0.048, hY + 0.028, 0.118], [0, 0, -0.08]),           // 濃眉
    part(B(0.044, 0.015, 0.018), PHAIR, [-0.048, hY + 0.028, 0.118], [0, 0, 0.08]),
    part(SPH(0.017, 8, 6), 0x1b1614, [0.048, hY + 0.002, 0.116], [0, 0, 0], [1.1, 0.9, 0.5]), // 眼睛
    part(SPH(0.017, 8, 6), 0x1b1614, [-0.048, hY + 0.002, 0.116], [0, 0, 0], [1.1, 0.9, 0.5]),
    // 貼合頭型的白色運動頭帶（12 邊圓環＋腦後兩條飄帶）
    part(CYL(0.126, 0.126, 0.048, 12), 0xf5f7fb, [0, hY + 0.068, 0.012], [-0.08, 0, 0], [1.02, 1, 1.04]),
    part(TB(0.042, 0.016, 0.022, 0.012, 0.095), 0xe4e8f0, [0.02, hY + 0.035, -0.13], [0.5, 0, -0.22]),
    part(TB(0.036, 0.016, 0.018, 0.012, 0.08), 0xd5dbe8, [-0.025, hY + 0.03, -0.13], [0.6, 0, 0.25]),
    // 棕色往後掠的多層刺蝟髮型（圓弧髮底＋6 撮流線錐形髮束）
    part(new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), PHAIR, [0, hY + 0.04, 0.002], [-0.18, 0, 0]),
    part(CONE(0.052, 0.14, 6), PHAIR_L, [0.04, hY + 0.165, 0.035], [-0.45, 0, -0.42]),
    part(CONE(0.048, 0.13, 6), PHAIR, [-0.035, hY + 0.16, 0.045], [-0.35, 0, -0.22]),
    part(CONE(0.046, 0.125, 6), PHAIR_L, [0.06, hY + 0.145, -0.035], [-0.75, 0, -0.45]),
    part(CONE(0.044, 0.12, 6), PHAIR, [-0.02, hY + 0.15, -0.055], [-0.85, 0, -0.18]),
    part(CONE(0.038, 0.10, 6), PHAIR_L, [0.085, hY + 0.125, 0.01], [-0.3, 0, -0.7]),
    part(SPH(0.105, 10, 6), PHAIR, [0, hY + 0.015, -0.06], [0, 0, 0], [1.1, 0.85, 0.72]),
  ];
  const body = merge(P, [0.8, 0.3, 0.96]);
  // 圓柱修身運動褲＋白襪邊＋圓弧棕色白底球鞋
  const leg = merge([
    part(SPH(0.06, 10, 7), PPANTS, [0, -0.01, 0]),
    part(CYL(0.06, 0.044, 0.275, 10), PPANTS, [0, -0.14, 0]),
    part(CYL(0.038, 0.036, 0.042, 8), 0xf0f3f8, [0, -0.29, 0]),
    part(SPH(0.056, 10, 7), 0x6e4326, [0, -0.32, 0.03], [0, 0, 0], [0.95, 0.65, 1.65]),
    part(CYL(0.056, 0.058, 0.022, 10), 0xf2f4f8, [0, -0.345, 0.03], [0, 0, 0], [0.98, 1, 1.68]),
  ], [0.78, -0.35, 0]);
  // 圓柱橘色長袖＋圓肩＋袖口＋圓潤手掌
  const arm = merge([
    part(SPH(0.056, 10, 7), HOODIE, [0, -0.01, 0]),
    part(CYL(0.054, 0.041, 0.255, 10), HOODIE, [0, -0.13, 0]),
    part(CYL(0.043, 0.043, 0.032, 10), HOODIE_D, [0, -0.258, 0]),
    part(SPH(0.04, 8, 6), PSKIN, [0, -0.295, 0.01], [0, 0, 0], [0.9, 1.12, 1.05]),
  ]);
  return { body, leg, arm };
}

/* ============================== 荒涼都市建築／商店／住家 ==============================
 * 遊戲場內（Grid.rock）全都是高過腰際的實體建築與雜物（不可翻越）；
 * 較小台的廢棄轎車（compactCarGeo）則放在可翻越的 Grid.low 矮牆位置，視覺高度低矮、翻得過去！ */

/** 1×1 都市廢墟變化（三種）：街頭小亭／破敗磚牆轉角／油桶與垃圾箱雜物堆 */
export function ruinGeos() {
  const WALL = 0xffffff, TRIM = 0xc8ccd8, DARK = 0x262a36, WOOD = 0x6b4e35, RUST = 0x7d4c32;
  const kiosk = merge([
    part(B(0.94, 0.96, 0.94), WALL, [0, 0.48, 0]),
    part(B(1.04, 0.09, 1.04), TRIM, [0, 0.99, 0]),
    part(B(0.62, 0.44, 0.04), DARK, [0, 0.56, 0.47]),
    part(B(0.66, 0.07, 0.06), WOOD, [0, 0.62, 0.49], [0, 0, 0.16]),
    part(B(0.66, 0.07, 0.06), WOOD, [0, 0.46, 0.49], [0, 0, -0.12]),
    part(B(0.56, 0.36, 0.04), DARK, [0.47, 0.56, 0], [0, Math.PI / 2, 0]),
    part(B(0.32, 0.16, 0.28), 0x8e96a8, [0.18, 1.11, -0.15]),
  ], [0.48, 0, 1.0]);

  const ruinedCorner = merge([
    part(B(0.96, 0.78, 0.96), WALL, [0, 0.39, 0]),
    part(B(0.56, 0.34, 0.52), WALL, [-0.18, 0.92, -0.2], [0, 0, 0.06]),
    part(B(0.36, 0.22, 0.38), TRIM, [0.24, 0.86, 0.22], [0.1, 0.15, 0]),
    part(B(0.98, 0.06, 0.98), TRIM, [0, 0.78, 0]),
    part(B(0.42, 0.34, 0.04), DARK, [0, 0.44, 0.485]),
    part(CYL(0.02, 0.02, 0.46, 4), RUST, [0.2, 1.04, 0.15], [0.22, 0, 0.14]),
    part(CYL(0.02, 0.02, 0.42, 4), RUST, [-0.12, 1.12, -0.18], [-0.18, 0, -0.28]),
  ], [0.45, 0, 1.0]);

  const urbanDebris = merge([
    part(TB(0.76, 0.48, 0.68, 0.44, 0.62), 0x3b5949, [-0.08, 0.31, -0.18]),
    part(B(0.78, 0.06, 0.5), 0x262b34, [-0.08, 0.64, -0.18], [0.08, 0, 0]),
    part(CYL(0.17, 0.17, 0.52, 7), 0x7a412d, [0.26, 0.26, 0.25]),
    part(CYL(0.18, 0.18, 0.04, 7), 0x4b281c, [0.26, 0.40, 0.25]),
    part(CYL(0.18, 0.18, 0.04, 7), 0x4b281c, [0.26, 0.14, 0.25]),
    part(CYL(0.16, 0.16, 0.48, 7), 0x3f4c5e, [-0.26, 0.24, 0.26], [0.06, 0, 0.08]),
    part(B(0.28, 0.24, 0.28), WOOD, [0.02, 0.12, 0.26], [0, 0.3, 0]),
  ], [0.5, 0, 0.65]);

  return [kiosk, ruinedCorner, urbanDebris];
}

/** 荒涼都市中大型建築（搭配 Grid.rock 的 2×2 與 2×1 區塊，全為實體不可翻越建築） */
export function urbanGeos() {
  const WALL = 0xffffff, TRIM = 0xc5cad6, ROOF = 0x393f4e, DARK = 0x1a2232, WOOD = 0x78573a, AWNING = 0xc9493b, AWNING_W = 0xe8e4d8;

  // 2×2 街角商店
  const shop2x2P = [
    part(B(1.9, 1.28, 1.9), WALL, [0, 0.64, 0]),
    part(B(1.98, 0.12, 1.98), TRIM, [0, 1.32, 0]),
    part(B(1.74, 0.08, 1.74), ROOF, [0, 1.30, 0]),
    part(B(1.42, 0.64, 0.05), DARK, [0, 0.54, 0.955]),
    part(B(1.24, 0.56, 0.05), DARK, [0.955, 0.54, 0], [0, Math.PI / 2, 0]),
    part(B(0.46, 0.72, 0.06), 0x263145, [-0.52, 0.36, 0.96]),
    part(B(0.75, 0.08, 0.06), WOOD, [0.22, 0.60, 0.98], [0, 0, 0.14]),
    part(B(0.72, 0.08, 0.06), WOOD, [0.18, 0.42, 0.98], [0, 0, -0.10]),
    part(B(1.36, 0.24, 0.08), 0x2b364a, [0, 1.18, 0.98], [0, 0, -0.04]),
    part(B(1.16, 0.12, 0.09), 0xe6983e, [0, 1.18, 0.99], [0, 0, -0.04], [1, 1, 1], 0.18),
    part(B(0.48, 0.24, 0.38), 0x7c8496, [-0.42, 1.44, -0.35]),
    part(B(0.32, 0.20, 0.30), 0x6b7385, [0.38, 1.42, -0.42]),
    part(CYL(0.06, 0.06, 0.32, 6), 0x5c6370, [0.55, 1.48, 0.35]),
  ];
  for (let k = 0; k < 5; k++) {
    shop2x2P.push(part(TB(0.32, 0.06, 0.32, 0.36, 0.16), k % 2 ? AWNING_W : AWNING, [-0.64 + k * 0.32, 0.93, 1.06], [0.18, 0, 0]));
    shop2x2P.push(part(TB(0.32, 0.06, 0.32, 0.36, 0.16), k % 2 ? AWNING : AWNING_W, [1.06, 0.93, -0.64 + k * 0.32], [0.18, Math.PI / 2, 0]));
  }
  const shop2x2 = merge(shop2x2P, [0.46, 0, 1.2]);

  // 2×2 荒廢住家／小公寓
  const house2x2 = merge([
    part(B(1.86, 1.12, 1.86), WALL, [0, 0.56, 0]),
    part(B(1.94, 0.08, 1.94), TRIM, [0, 1.13, 0]),
    part(TB(0.06, 1.98, 2.02, 1.98, 0.52), 0x453b42, [0, 1.42, 0]),
    part(B(0.28, 0.52, 0.28), 0x7a483e, [0.52, 1.56, -0.45]),
    part(B(0.42, 0.42, 0.05), DARK, [-0.46, 0.62, 0.935]),
    part(B(0.42, 0.42, 0.05), DARK, [0.46, 0.62, 0.935]),
    part(B(0.48, 0.07, 0.06), WOOD, [0.46, 0.62, 0.955], [0, 0, 0.22]),
    part(B(0.38, 0.64, 0.06), 0x4d3728, [0, 0.32, 0.94]),
    part(B(0.56, 0.07, 0.26), TRIM, [0, 0.68, 1.04]),
    part(B(0.42, 0.42, 0.05), DARK, [0.935, 0.62, -0.38], [0, Math.PI / 2, 0]),
    part(B(0.42, 0.42, 0.05), DARK, [0.935, 0.62, 0.38], [0, Math.PI / 2, 0]),
    part(B(0.42, 0.42, 0.05), DARK, [-0.935, 0.62, 0], [0, Math.PI / 2, 0]),
  ], [0.46, 0, 1.15]);

  // 2×1 街邊小店
  const shop2x1P = [
    part(B(1.90, 1.16, 0.92), WALL, [0, 0.58, 0]),
    part(B(1.96, 0.1, 0.98), TRIM, [0, 1.20, 0]),
    part(B(1.40, 0.52, 0.05), DARK, [0, 0.48, 0.465]),
    part(B(0.68, 0.07, 0.06), WOOD, [-0.25, 0.48, 0.485], [0, 0, -0.12]),
    part(B(1.22, 0.20, 0.06), 0x2c3e54, [0, 1.04, 0.48]),
    part(B(0.42, 0.20, 0.32), 0x7c8496, [0.42, 1.32, -0.1]),
  ];
  for (let k = 0; k < 4; k++) {
    shop2x1P.push(part(TB(0.38, 0.05, 0.38, 0.28, 0.14), k % 2 ? AWNING_W : 0x3b6e9c, [-0.57 + k * 0.38, 0.84, 0.56], [0.18, 0, 0]));
  }
  const shop2x1 = merge(shop2x1P, [0.48, 0, 1.15]);

  // 2×1 連棟住家
  const house2x1 = merge([
    part(B(1.88, 1.02, 0.90), WALL, [0, 0.51, 0]),
    part(TB(1.96, 0.06, 1.96, 1.02, 0.42), 0x3f4352, [0, 1.22, 0]),
    part(B(0.22, 0.36, 0.22), 0x734942, [-0.55, 1.38, -0.15]),
    part(B(0.36, 0.38, 0.05), DARK, [-0.52, 0.58, 0.455]),
    part(B(0.36, 0.38, 0.05), DARK, [0.52, 0.58, 0.455]),
    part(B(0.34, 0.58, 0.05), 0x543c2c, [0, 0.29, 0.455]),
    part(B(0.36, 0.38, 0.05), DARK, [0, 0.58, -0.455]),
  ], [0.48, 0, 1.1]);

  return { shop2x2, house2x2, shop2x1, house2x1 };
}

/** 2×1 低矮廢棄小轎車（放在可翻越的 Grid.low 兩格上！低趴車身讓人一眼覺得可以直接跑酷翻越） */
export function compactCarGeo() {
  const WALL = 0xffffff, TRIM = 0xc5cad6, DARK = 0x1a2232;
  return merge([
    part(TB(1.62, 0.72, 1.74, 0.78, 0.24), WALL, [0, 0.24, 0]),             // 低趴車身主體
    part(TB(0.76, 0.62, 1.08, 0.70, 0.20), WALL, [-0.08, 0.45, 0]),         // 低矮座艙（總高約 0.56，適合翻越）
    part(TB(0.78, 0.64, 1.02, 0.72, 0.15), DARK, [-0.08, 0.45, 0]),         // 車窗玻璃環
    part(B(0.76, 0.03, 0.62), TRIM, [-0.08, 0.56, 0]),                      // 車頂
    part(B(1.78, 0.07, 0.80), 0x262933, [0, 0.14, 0]),                      // 保險桿與底盤
    part(B(0.04, 0.06, 0.14), 0xd8d2b4, [0.86, 0.25, 0.24]),                // 頭燈
    part(B(0.04, 0.06, 0.14), 0xd8d2b4, [0.86, 0.25, -0.24]),
    part(B(0.04, 0.06, 0.14), 0xa82a2a, [-0.86, 0.25, 0.24]),               // 尾燈
    part(B(0.04, 0.06, 0.14), 0xa82a2a, [-0.86, 0.25, -0.24]),
    // 四顆低趴輪胎
    part(CYL(0.14, 0.14, 0.11, 6), 0x1a1c22, [0.52, 0.14, 0.37], [Math.PI / 2, 0, 0]),
    part(CYL(0.14, 0.14, 0.11, 6), 0x1a1c22, [0.52, 0.14, -0.37], [Math.PI / 2, 0, 0]),
    part(CYL(0.14, 0.14, 0.11, 6), 0x1a1c22, [-0.52, 0.14, 0.37], [Math.PI / 2, 0, 0]),
    part(CYL(0.14, 0.14, 0.11, 6), 0x1a1c22, [-0.52, 0.14, -0.37], [Math.PI / 2, 0, 0]),
  ], [0.55, 0, 0.56]);
}

/** 場外都市天際線建築（高 2.5~4.5，放在圍牆外圍，不影響場內視線，呈現荒涼都會剪影） */
export function skylineGeos() {
  const WALL = 0xffffff, TRIM = 0xb8becf, DARK = 0x131926, WOOD = 0x6b4e35;
  const aptP = [
    part(B(2.8, 3.6, 2.4), WALL, [0, 1.8, 0]),
    part(B(2.94, 0.16, 2.54), TRIM, [0, 3.64, 0]),
    part(CYL(0.32, 0.32, 0.55, 6), 0x5c6270, [-0.7, 4.15, -0.4]),
    part(B(0.75, 0.35, 0.55), 0x4f5563, [0.65, 3.88, 0.3]),
  ];
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      aptP.push(part(B(0.46, 0.56, 0.06), DARK, [col * 0.82, 0.8 + row * 1.02, 1.21]));
      aptP.push(part(B(0.46, 0.56, 0.06), DARK, [col * 0.82, 0.8 + row * 1.02, -1.21]));
    }
  }
  const apt = merge(aptP, [0.38, 0, 3.4]);

  const storeP = [
    part(B(3.0, 2.5, 2.2), WALL, [0, 1.25, 0]),
    part(B(3.12, 0.16, 2.32), TRIM, [0, 2.54, 0]),
    part(B(2.2, 0.85, 0.06), DARK, [0, 0.65, 1.11]),
    part(B(1.1, 0.1, 0.08), WOOD, [0.35, 0.65, 1.14], [0, 0, 0.12]),
    part(TB(2.4, 0.08, 2.4, 0.45, 0.22), 0x8f3a32, [0, 1.22, 1.25], [0.2, 0, 0]),
    part(B(0.54, 0.58, 0.06), DARK, [-0.85, 1.9, 1.11]),
    part(B(0.54, 0.58, 0.06), DARK, [0, 1.9, 1.11]),
    part(B(0.54, 0.58, 0.06), DARK, [0.85, 1.9, 1.11]),
  ];
  const store = merge(storeP, [0.4, 0, 2.4]);

  const lamp = merge([
    part(CYL(0.055, 0.08, 2.9, 5), 0x454d5e, [0, 1.45, 0]),
    part(B(0.85, 0.07, 0.08), 0x454d5e, [0.38, 2.86, 0]),
    part(B(0.28, 0.09, 0.16), 0x2e3442, [0.78, 2.82, 0]),
    part(B(0.22, 0.03, 0.12), 0x9bbcff, [0.78, 2.77, 0], [0, 0, 0], [1, 1, 1], 0.5),
  ]);

  const bush = merge([
    part(OCT(0.38), 0x2e4c36, [0, 0.24, 0], [0.2, 0.4, 0.1], [1.15, 0.8, 1.0]),
    part(OCT(0.28), 0x3b6142, [0.28, 0.20, 0.16], [0.5, 1.1, 0], [1.0, 0.85, 0.95]),
    part(OCT(0.26), 0x233b2a, [-0.26, 0.18, -0.14], [0.1, 0.8, 0.4], [1.1, 0.75, 1.0]),
  ], [0.55, 0, 0.45]);

  return { apt, store, lamp, bush };
}

/** 矮牆（可翻越）：沙包 */
export function sandbagGeo() {
  const bag = (x, y, z, r) => part(SPH(0.5, 6, 3), 0xffffff, [x, y, z], [0, r, 0], [0.46, 0.15, 0.34]);
  return merge([
    bag(-0.26, 0.08, -0.18, 0.1), bag(0.26, 0.08, -0.18, -0.05), bag(-0.26, 0.08, 0.18, 0), bag(0.26, 0.08, 0.18, 0.08),
    bag(0, 0.22, -0.16, 0.05), bag(-0.38, 0.22, -0.16, 0), bag(0.38, 0.22, -0.16, -0.1),
    bag(0, 0.22, 0.16, -0.05), bag(-0.38, 0.22, 0.16, 0.08), bag(0.38, 0.22, 0.16, 0),
    bag(-0.2, 0.34, 0, 0.1), bag(0.2, 0.34, 0, -0.08),
  ], [0.55, 0, 0.40]);
}

/** 都市紐澤西水泥護欄（可翻越矮牆） */
export function barrierGeo() {
  return merge([
    part(TB(0.96, 0.18, 0.96, 0.46, 0.20), 0xffffff, [0, 0.10, 0]),
    part(TB(0.96, 0.13, 0.96, 0.20, 0.22), 0xd8dce6, [0, 0.31, 0]),
    part(B(0.16, 0.08, 0.16), 0xe6a832, [-0.30, 0.34, 0]),
    part(B(0.16, 0.08, 0.16), 0xe6a832, [0.30, 0.34, 0]),
  ], [0.55, 0, 0.42]);
}

/** 地上的碎石（純裝飾，不影響碰撞） */
export function rubbleGeo() {
  return merge([
    part(OCT(0.11), 0xffffff, [0, 0.05, 0], [0.2, 0.4, 0.1], [1.2, 0.6, 0.9]),
    part(OCT(0.08), 0xffffff, [0.16, 0.04, 0.09], [0.4, 1.1, 0], [1.0, 0.65, 1.1]),
    part(OCT(0.06), 0xffffff, [-0.12, 0.03, 0.11], [0, 0.7, 0.3], [1.1, 0.6, 0.9]),
  ], [0.6, 0, 0.09]);
}

/* ============================== 道具 ============================== */
/** 障礙：示意圖前景的橘白斜紋 A 字型施工路障（雙層斜紋橫板＋斜撐腳架＋頂端警示燈） */
export function obstacleGeo() {
  const FRAME = 0x5c6475, FRAME_D = 0x353b4a, WHITE = 0xedeae2, ORANGE = 0xe8681c;
  const P = [
    part(B(0.075, 0.50, 0.075), FRAME, [-0.36, 0.24, 0.11], [-0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [-0.36, 0.24, -0.11], [0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [0.36, 0.24, 0.11], [-0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [0.36, 0.24, -0.11], [0.26, 0, 0]),
    part(B(0.09, 0.04, 0.40), FRAME_D, [-0.36, 0.02, 0]),
    part(B(0.09, 0.04, 0.40), FRAME_D, [0.36, 0.02, 0]),
    part(B(0.96, 0.15, 0.055), WHITE, [0, 0.37, 0]),
    part(B(0.96, 0.11, 0.05), WHITE, [0, 0.15, 0]),
  ];
  for (let k = 0; k < 5; k++) {
    const x = -0.36 + k * 0.18;
    P.push(part(B(0.085, 0.165, 0.065), ORANGE, [x, 0.37, 0], [0, 0, -0.52]));
    P.push(part(B(0.08, 0.125, 0.058), ORANGE, [x, 0.15, 0], [0, 0, -0.52]));
  }
  P.push(part(SPH(0.04, 8, 6), 0xffb347, [0.36, 0.51, 0], [0, 0, 0], [1, 1, 1], 1));
  return merge(P, [0.62, 0, 0.42]);
}

/** 陷阱：捕獸夾（圓盤＋一圈鋸齒） */
export function trapGeo() {
  const P = [part(CYL(0.36, 0.38, 0.05, 12), 0x5a3a1f, [0, 0.025, 0]), part(CYL(0.12, 0.12, 0.06, 8), 0xa8713f, [0, 0.05, 0])];
  P.push(part(new THREE.TorusGeometry(0.32, 0.025, 4, 16), 0x9aa0ae, [0, 0.07, 0], [Math.PI / 2, 0, 0]));
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    P.push(part(CONE(0.035, 0.14, 4), 0xcfd4de, [Math.cos(a) * 0.32, 0.13, Math.sin(a) * 0.32]));
  }
  P.push(part(B(0.5, 0.02, 0.04), 0x9aa0ae, [0, 0.06, 0], [0, 0.5, 0]));
  return merge(P);
}

/** 地上的雜草（純裝飾）：幾片細長的切面葉片 */
export function weedGeo() {
  const P = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2;
    P.push(part(CONE(0.032, 0.24 + (k % 2) * 0.09, 3), 0xffffff, [Math.cos(a) * 0.05, 0.12, Math.sin(a) * 0.05], [Math.sin(a) * 0.36, 0, Math.cos(a) * 0.36]));
  }
  return merge(P, [0.55, 0, 0.26]);
}

/** 中央無線電鐵塔（參考示意圖背景的紅色／鏽鐵桁架通訊塔） */
export function radioTowerGeo() {
  const STEEL = 0x7a4138, STEEL_D = 0x4c2d2a, BASE = 0x3f475c;
  const P = [
    part(B(1.18, 0.48, 0.92), BASE, [0, 0.24, 0]),
    part(B(0.88, 0.28, 0.06), 0x222836, [-0.05, 0.38, 0.47]),
    part(B(0.58, 0.44, 0.44), 0x6b5a3a, [-0.92, 0.22, 0.28]),
    part(CYL(0.05, 0.05, 0.32, 6), 0x2a2e3a, [-0.92, 0.54, 0.28]),
  ];
  const H = 3.5, rx = 0.28, rz = 0.0;
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    P.push(part(CYL(0.024, 0.036, H, 5), STEEL, [rx + sx * 0.17, 0.45 + H / 2, rz + sz * 0.17], [sz * 0.065, 0, -sx * 0.065]));
  }
  for (let lv = 0; lv < 5; lv++) {
    const t = lv / 5, y = 0.72 + t * 2.9, w = 0.52 * (1 - t * 0.65);
    P.push(part(B(w, 0.032, 0.032), STEEL_D, [rx, y, rz + w / 2]));
    P.push(part(B(w, 0.032, 0.032), STEEL_D, [rx, y, rz - w / 2]));
    P.push(part(B(0.032, 0.032, w), STEEL_D, [rx + w / 2, y, rz]));
    P.push(part(B(0.032, 0.032, w), STEEL_D, [rx - w / 2, y, rz]));
    P.push(part(B(w * 1.15, 0.022, 0.022), STEEL, [rx, y + 0.28, rz + w * 0.45], [0, 0, lv % 2 ? 0.62 : -0.62]));
    P.push(part(B(w * 1.15, 0.022, 0.022), STEEL, [rx, y + 0.28, rz - w * 0.45], [0, 0, lv % 2 ? -0.62 : 0.62]));
  }
  P.push(part(CYL(0.02, 0.03, 0.75, 6), 0xa8b0c0, [rx, 4.18, rz]));
  P.push(part(B(0.65, 0.03, 0.03), 0xa8b0c0, [rx, 3.85, rz]));
  P.push(part(CYL(0.14, 0.04, 0.1, 8), 0xc5ccd8, [rx + 0.22, 3.35, rz + 0.12], [0, 0, -Math.PI / 2]));
  return merge(P, [0.55, 0, 1.5]);
}

/* ============================== 通訊器零件（六種） ==============================
 * 順序跟 i18n 的 part.0~5、icons.js 的 part0~5 一致。藍色的部分會發光，在黑暗裡也找得到。 */
const METAL = 0x9aa3b5, DARKM = 0x3a4152, GLOW = 0x5fe0ff;
export function partGeo(k) {
  switch (k % 6) {
    case 0: return merge([
      part(CYL(0.025, 0.035, 0.6, 6), METAL, [0, 0.3, 0]), part(B(0.16, 0.06, 0.16), DARKM, [0, 0.03, 0]),
      part(SPH(0.05, 8, 6), GLOW, [0, 0.62, 0], [0, 0, 0], [1, 1, 1], 1),
      part(new THREE.TorusGeometry(0.1, 0.012, 4, 12, Math.PI), GLOW, [0, 0.45, 0], [0, 0, 0], [1, 1, 1], 0.8)]);
    case 1: return merge([
      part(B(0.34, 0.2, 0.2), DARKM, [0, 0.1, 0]), part(B(0.36, 0.06, 0.21), GLOW, [0, 0.1, 0], [0, 0, 0], [1, 1, 1], 0.9),
      part(CYL(0.03, 0.03, 0.05, 6), METAL, [0.1, 0.22, 0]), part(CYL(0.03, 0.03, 0.05, 6), 0xd9483f, [-0.1, 0.22, 0])]);
    case 2: { const P = [part(B(0.4, 0.03, 0.3), 0x2f6b40, [0, 0.015, 0]), part(B(0.14, 0.05, 0.12), 0x1e222e, [0, 0.05, 0])];
      for (let j = 0; j < 3; j++) P.push(part(B(0.3, 0.008, 0.012), GLOW, [0, 0.035, -0.1 + j * 0.1], [0, 0, 0], [1, 1, 1], 0.9));
      P.push(part(CYL(0.03, 0.03, 0.07, 8), 0xe9a23b, [0.13, 0.06, 0.08]));
      return merge(P); }
    case 3: return merge([
      part(B(0.3, 0.3, 0.12), DARKM, [0, 0.15, 0]), part(CYL(0.1, 0.1, 0.02, 12), 0x1e222e, [0, 0.15, 0.065], [Math.PI / 2, 0, 0]),
      part(CYL(0.04, 0.04, 0.025, 8), GLOW, [0, 0.15, 0.07], [Math.PI / 2, 0, 0], [1, 1, 1], 0.9)]);
    case 4: return merge([
      part(B(0.08, 0.06, 0.34), DARKM, [0, 0.05, 0]), part(B(0.12, 0.1, 0.1), DARKM, [0, 0.06, 0.16]), part(B(0.12, 0.1, 0.1), DARKM, [0, 0.06, -0.16]),
      part(B(0.06, 0.02, 0.2), GLOW, [0, 0.085, 0], [0, 0, 0], [1, 1, 1], 0.8)]);
    default: return merge([
      part(CYL(0.16, 0.18, 0.08, 12), METAL, [0, 0.04, 0]), part(CYL(0.1, 0.1, 0.1, 10), DARKM, [0, 0.12, 0]),
      part(B(0.02, 0.02, 0.1), GLOW, [0, 0.175, 0.04], [0, 0, 0], [1, 1, 1], 1),
      part(new THREE.TorusGeometry(0.17, 0.012, 4, 16), GLOW, [0, 0.085, 0], [Math.PI / 2, 0, 0], [1, 1, 1], 0.7)]);
  }
}

/* ============================== 救援直升機 ============================== */
export function heliGeos() {
  const BODY = 0x4b5a3e, BODY_D = 0x38442e, GLASS = 0x9fd6ff;
  const body = merge([
    part(SPH(0.7, 10, 7), BODY, [0, 1.0, 0.2], [0, 0, 0], [0.85, 0.75, 1.35]),
    part(SPH(0.55, 10, 7), GLASS, [0, 1.12, 0.85], [0, 0, 0], [0.75, 0.62, 0.7], 0.35),
    part(CYL(0.16, 0.08, 2.4, 8), BODY, [0, 1.15, -1.55], [Math.PI / 2, 0, 0]),
    part(B(0.06, 0.6, 0.35), BODY_D, [0, 1.45, -2.7]),
    part(B(0.7, 0.05, 0.25), BODY_D, [0, 1.2, -2.5]),
    part(CYL(0.12, 0.12, 0.2, 8), 0x2a2e3c, [0, 1.65, 0.1]),
    part(B(0.06, 0.06, 1.9), 0x2a2e3c, [0.5, 0.25, 0.2]), part(B(0.06, 0.06, 1.9), 0x2a2e3c, [-0.5, 0.25, 0.2]),
    part(B(0.05, 0.4, 0.05), 0x2a2e3c, [0.42, 0.45, 0.7], [0, 0, -0.3]), part(B(0.05, 0.4, 0.05), 0x2a2e3c, [-0.42, 0.45, 0.7], [0, 0, 0.3]),
    part(B(0.05, 0.4, 0.05), 0x2a2e3c, [0.42, 0.45, -0.3], [0, 0, -0.3]), part(B(0.05, 0.4, 0.05), 0x2a2e3c, [-0.42, 0.45, -0.3], [0, 0, 0.3]),
    part(B(0.5, 0.18, 0.04), 0xf2f2f2, [0, 1.0, -0.35], [0, 0, 0], [1, 1, 1]),
    part(SPH(0.06, 6, 4), 0xff4040, [0, 1.75, -2.85], [0, 0, 0], [1, 1, 1], 1),
  ]);
  const rotor = merge([part(B(4.2, 0.03, 0.2), 0x1e222e, [0, 0, 0]), part(B(0.2, 0.03, 4.2), 0x1e222e, [0, 0, 0])]);
  const tail = merge([part(B(0.04, 0.7, 0.08), 0x1e222e, [0, 0, 0])]);
  return { body, rotor, tail };
}
