/* 程式產生的低面數模型：角色、荒涼都市建築／商店／住家／廢棄汽車、路障、道具。
 *
 * 做法：每個模型由多個切面零件（錐形方塊、多邊形球、圓柱）組成，合併成單一幾何並用頂點顏色上色，
 * 搭配 flatShading 呈現類似概念圖的風格化低面數（stylized low-poly）光影。
 * 一個身體只要 1 次 draw call；要動的部位（手、腳）分開掛在關節（pivot）上旋轉。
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

/** 角色與道具共用材質：頂點顏色＋flatShading 切面質感＋自發光零件 */
export function glowMaterial() {
  // Phong（逐像素打光）：手電筒光圈清楚；flatShading 呈現俐落的低面數切面光影
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 6, specular: 0x161a24, flatShading: true });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float glow;\nvarying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGlow = glow;');
    sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader.replace(
      'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
      'gl_FragColor = vec4( mix( outgoingLight, diffuseColor.rgb * 1.55, vGlow ), diffuseColor.a );');
  };
  return m;
}

/* ---------------- 基本形狀 ---------------- */
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const SPH = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
const CYL = (r1, r2, h, n = 7) => new THREE.CylinderGeometry(r1, r2, h, n);
const CONE = (r, h, n = 5) => new THREE.ConeGeometry(r, h, n);
const OCT = r => new THREE.OctahedronGeometry(r, 0);

/** 錐形方塊（上下底寬深不同）：用來塑出修長軀幹、雨衣下襬、屋頂斜坡、汽車引擎蓋與擋風玻璃 */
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

/* ============================== 殭屍 ==============================
 * 參考示意圖打造四種風格化低面數殭屍（輪廓、服裝與發光瞳色一眼可辨）：
 *   盲衝（rusher）：破爛深紅短袖上衣、露皮膚／撕裂衣角、深色破褲、發光紅眼、前傾猛撲
 *   繞路（pathfinder）：亮黃色連帽雨衣（兜帽蓋頭＋A 字下襬）、深色大背包、牛仔褲＋雨靴、發光黃眼
 *   拆除（breaker）：壯碩體型、白汗衫＋紫色吊帶工作服、白色工程安全帽、雙手／右手巨型大鐵鎚、發光橘紅眼
 *   跑酷（vaulter）：修長敏捷、青綠色拉鍊運動套裝＋白色肩臂／褲側條紋、運動鞋、發光青眼 */
const ZSKIN = 0x5c8b48, ZSKIN_D = 0x416632, ZSKIN_L = 0x73a15c;
const ZEYE_BG = 0x1c2618, ZMOUTH = 0x1b1316, ZTOOTH = 0xc8c4b0;
const SHOE = 0x1f2128, HAIR = 0x242126;

export const ZOMBIE_LOOK = {
  rusher:     { shirt: 0xb82924, shirt2: 0x7a1917, pants: 0x2c3330, eye: 0xff2e22, lean: 0.30, reach: -1.35, legLen: 0.34, w: 0.98 },
  pathfinder: { shirt: 0xebb920, shirt2: 0xc29314, pants: 0x2d415c, eye: 0xffe838, lean: 0.12, reach: -0.62, legLen: 0.34, w: 1.0 },
  breaker:    { shirt: 0xd8dce4, shirt2: 0x5d4b8c, pants: 0x4b3b75, eye: 0xff6a1a, lean: 0.14, reach: -0.45, legLen: 0.32, w: 1.24 },
  vaulter:    { shirt: 0x15a4a4, shirt2: 0x0e757a, pants: 0x128c8e, eye: 0x40fff2, lean: 0.36, reach: -0.88, legLen: 0.42, w: 0.94 },
};

/** 殭屍頭部共通造型：帶下顎收窄與眉骨的低面數頭顱＋凹陷眼窩＋發光雙眼＋張口利齒 */
function addZombieHead(P, hY, eyeColor, skin = ZSKIN, skinD = ZSKIN_D, scale = 1, jawOpen = 0.04) {
  const s = scale;
  // 脖子
  P.push(part(CYL(0.055 * s, 0.068 * s, 0.09 * s, 6), skinD, [0, hY - 0.14 * s, 0.01]));
  // 頭骨上半＋收窄的下顎
  P.push(part(TB(0.24 * s, 0.25 * s, 0.26 * s, 0.26 * s, 0.15 * s), skin, [0, hY + 0.055 * s, 0.02]));
  P.push(part(TB(0.25 * s, 0.25 * s, 0.16 * s, 0.18 * s, 0.12 * s), skin, [0, hY - 0.075 * s, 0.025]));
  // 眉骨與耳朵
  P.push(part(B(0.23 * s, 0.04 * s, 0.05 * s), skinD, [0, hY + 0.07 * s, 0.135 * s]));
  P.push(part(B(0.04 * s, 0.07 * s, 0.05 * s), skinD, [0.135 * s, hY, 0.01]));
  P.push(part(B(0.04 * s, 0.07 * s, 0.05 * s), skinD, [-0.135 * s, hY, 0.01]));
  // 凹陷暗眼窩＋發光眼睛
  P.push(part(B(0.075 * s, 0.055 * s, 0.025 * s), ZEYE_BG, [0.062 * s, hY + 0.022 * s, 0.138 * s]));
  P.push(part(B(0.075 * s, 0.055 * s, 0.025 * s), ZEYE_BG, [-0.062 * s, hY + 0.022 * s, 0.138 * s]));
  P.push(part(B(0.052 * s, 0.036 * s, 0.024 * s), eyeColor, [0.062 * s, hY + 0.022 * s, 0.148 * s], [0, 0, 0], [1, 1, 1], 1));
  P.push(part(B(0.052 * s, 0.036 * s, 0.024 * s), eyeColor, [-0.062 * s, hY + 0.022 * s, 0.148 * s], [0, 0, 0], [1, 1, 1], 1));
  // 鼻梁與張開的嘴
  P.push(part(TB(0.02 * s, 0.02 * s, 0.04 * s, 0.04 * s, 0.045 * s), skinD, [0, hY - 0.015 * s, 0.148 * s]));
  P.push(part(B(0.11 * s, jawOpen * s, 0.03 * s), ZMOUTH, [0, hY - 0.075 * s, 0.132 * s]));
  P.push(part(B(0.08 * s, 0.014 * s, 0.025 * s), ZTOOTH, [0, hY - 0.06 * s, 0.138 * s]));
}

/** 殭屍身體（不含手腳）：原點在腳底，前方是 +z */
function zombieBody(type) {
  const L = ZOMBIE_LOOK[type], w = L.w, hip = L.legLen, P = [];
  const tH = type === 'breaker' ? 0.39 : type === 'vaulter' ? 0.40 : 0.36;
  const tY = hip + tH / 2;
  const hY = hip + tH + 0.19;

  if (type === 'rusher') {
    // 盲衝：破爛紅 T 恤（收腰倒梯形）＋撕裂衣角＋露出綠皮膚
    P.push(part(TB(0.35 * w, 0.22, 0.28 * w, 0.18, tH), L.shirt, [0, tY, 0]));
    P.push(part(B(0.28 * w, 0.08, 0.19), L.pants, [0, hip + 0.03, 0]));
    // 衣領與撕裂破損細節
    P.push(part(B(0.18, 0.04, 0.225), L.shirt2, [0, hip + tH - 0.01, 0.01]));
    P.push(part(B(0.11, 0.11, 0.025), L.shirt2, [0.07, tY - 0.05, 0.105], [0, 0, 0.2]));
    P.push(part(B(0.08, 0.07, 0.025), ZSKIN_D, [-0.08, tY + 0.06, 0.105], [0, 0, -0.15]));
    // 撕裂下襬布條
    P.push(part(TB(0.09, 0.03, 0.02, 0.02, 0.11), L.shirt, [-0.11, hip - 0.02, 0.09], [0.15, 0, 0.12]));
    P.push(part(TB(0.08, 0.03, 0.02, 0.02, 0.09), L.shirt2, [0.09, hip - 0.01, 0.09], [0.1, 0, -0.15]));
    P.push(part(TB(0.1, 0.03, 0.03, 0.02, 0.1), L.shirt2, [0, hip - 0.02, -0.095], [-0.15, 0, 0]));
    addZombieHead(P, hY, L.eye, ZSKIN, ZSKIN_D, 1.0, 0.05);
    // 凌亂稀疏黑髮
    P.push(part(TB(0.22, 0.22, 0.26, 0.26, 0.06), HAIR, [0, hY + 0.145, 0.0]));
    P.push(part(B(0.09, 0.05, 0.08), HAIR, [-0.09, hY + 0.15, -0.05], [0.2, 0, 0.3]));
  } else if (type === 'pathfinder') {
    // 繞路：亮黃色連帽雨衣（A 字型寬下襬＋正面拉鍊襟＋口袋）＋深色探險大背包
    P.push(part(TB(0.35, 0.23, 0.38, 0.25, tH * 0.65), L.shirt, [0, hip + tH * 0.68, 0]));
    P.push(part(TB(0.38, 0.25, 0.44, 0.29, 0.22), L.shirt, [0, hip + 0.04, 0]));            // 雨衣外擴下襬
    P.push(part(B(0.05, tH + 0.1, 0.03), L.shirt2, [0, tY - 0.03, 0.128]));                 // 正面門襟拉鍊
    P.push(part(B(0.11, 0.09, 0.03), L.shirt2, [0.12, hip + 0.05, 0.132]));                 // 口袋
    P.push(part(B(0.11, 0.09, 0.03), L.shirt2, [-0.12, hip + 0.05, 0.132]));
    // 背包＋肩帶
    P.push(part(TB(0.28, 0.15, 0.31, 0.18, 0.33), 0x45372a, [0, tY + 0.04, -0.19]));        // 大背包本體
    P.push(part(B(0.29, 0.07, 0.19), 0x5c4a38, [0, tY + 0.21, -0.19]));                     // 背包上蓋
    P.push(part(CYL(0.045, 0.045, 0.28, 6), 0x352b22, [0, tY + 0.26, -0.21], [0, 0, Math.PI / 2])); // 睡袋捲
    P.push(part(B(0.038, 0.28, 0.03), 0x26221e, [0.1, tY + 0.05, 0.122]));                  // 胸前背包肩帶
    P.push(part(B(0.038, 0.28, 0.03), 0x26221e, [-0.1, tY + 0.05, 0.122]));
    P.push(part(CYL(0.01, 0.012, 0.28, 4), 0x8d97aa, [0.11, tY + 0.38, -0.23]));            // 小天線
    // 頭＋包覆式黃色雨衣兜帽（內層深色陰影讓黃眼更突出）
    addZombieHead(P, hY, L.eye, ZSKIN, ZSKIN_D, 0.94, 0.04);
    P.push(part(TB(0.30, 0.30, 0.36, 0.34, 0.24), L.shirt, [0, hY + 0.02, -0.02]));         // 兜帽外殼
    P.push(part(TB(0.22, 0.24, 0.31, 0.31, 0.11), L.shirt, [0, hY + 0.16, -0.01]));         // 兜帽頂部收尖
    P.push(part(B(0.32, 0.05, 0.09), L.shirt2, [0, hY + 0.145, 0.125], [0.2, 0, 0]));       // 兜帽前帽簷
    P.push(part(B(0.05, 0.24, 0.07), L.shirt2, [0.155, hY + 0.02, 0.105]));                 // 兜帽兩側邊緣
    P.push(part(B(0.05, 0.24, 0.07), L.shirt2, [-0.155, hY + 0.02, 0.105]));
  } else if (type === 'breaker') {
    // 拆除：寬肩壯漢、白色短袖汗衫＋紫色吊帶工作褲＋黃銅扣＋白色工程安全帽
    P.push(part(TB(0.42 * w, 0.28, 0.35 * w, 0.24, tH), L.shirt, [0, tY, 0]));              // 白汗衫上身
    P.push(part(TB(0.37 * w, 0.26, 0.39 * w, 0.26, 0.18), L.pants, [0, hip + 0.07, 0]));    // 吊帶褲腰臀部
    P.push(part(B(0.28 * w, 0.24, 0.04), L.shirt2, [0, tY - 0.01, 0.132]));                 // 吊帶褲前胸片
    P.push(part(B(0.14 * w, 0.10, 0.03), L.pants, [0, tY - 0.04, 0.148]));                  // 胸前口袋
    P.push(part(B(0.28 * w, 0.22, 0.04), L.shirt2, [0, tY - 0.02, -0.13]));                 // 吊帶褲背面
    // 兩條紫色吊帶＋黃銅鈕扣
    P.push(part(B(0.055, 0.24, 0.04), L.shirt2, [0.125 * w, tY + 0.09, 0.132]));
    P.push(part(B(0.055, 0.24, 0.04), L.shirt2, [-0.125 * w, tY + 0.09, 0.132]));
    P.push(part(B(0.055, 0.04, 0.26), L.shirt2, [0.125 * w, hip + tH + 0.005, 0]));         // 跨過肩膀的吊帶
    P.push(part(B(0.055, 0.04, 0.26), L.shirt2, [-0.125 * w, hip + tH + 0.005, 0]));
    P.push(part(CYL(0.02, 0.02, 0.02, 6), 0xdcb24a, [0.125 * w, tY + 0.07, 0.156], [Math.PI / 2, 0, 0]));
    P.push(part(CYL(0.02, 0.02, 0.02, 6), 0xdcb24a, [-0.125 * w, tY + 0.07, 0.156], [Math.PI / 2, 0, 0]));
    // 重型深色工具腰帶
    P.push(part(B(0.41 * w, 0.055, 0.28), 0x26242c, [0, hip + 0.12, 0]));
    P.push(part(B(0.07, 0.06, 0.03), 0xb89640, [0, hip + 0.12, 0.145]));
    // 寬大厚實的頭＋貼合的白色工程安全帽
    addZombieHead(P, hY, L.eye, 0x528242, 0x395e2d, 1.06, 0.055);
    P.push(part(SPH(0.165, 10, 6), 0xe6ebf2, [0, hY + 0.115, 0.015], [0, 0, 0], [1.0, 0.62, 1.04])); // 安全帽圓頂
    P.push(part(B(0.045, 0.04, 0.24), 0xf4f7fc, [0, hY + 0.205, 0.015]));                             // 中央加強稜
    P.push(part(CYL(0.185, 0.195, 0.026, 10), 0xc9d0dc, [0, hY + 0.11, 0.02]));                       // 帽緣
    P.push(part(B(0.18, 0.022, 0.10), 0xdbe0ea, [0, hY + 0.108, 0.16], [0.12, 0, 0]));                // 前帽簷
  } else if (type === 'vaulter') {
    // 跑酷：青綠色拉鍊運動外套＋高領＋白色拉鍊線與雙肩白條紋
    P.push(part(TB(0.36 * w, 0.22, 0.27 * w, 0.17, tH), L.shirt, [0, tY, 0]));
    P.push(part(B(0.27 * w, 0.07, 0.18), L.pants, [0, hip + 0.025, 0]));
    // 高立領＋正面白色拉鍊條＋肩膀白色賽車線
    P.push(part(CYL(0.10, 0.12, 0.08, 7), L.shirt2, [0, hip + tH + 0.03, 0]));
    P.push(part(B(0.03, tH + 0.04, 0.026), 0xeef4f8, [0, tY + 0.01, 0.11]));
    P.push(part(B(0.38 * w, 0.035, 0.05), 0xeef4f8, [0, hip + tH - 0.005, 0.01]));          // 橫貫肩膀的白條紋
    P.push(part(B(0.038, tH * 0.85, 0.026), 0xeef4f8, [0.155 * w, tY, 0]));                 // 側腰白線
    P.push(part(B(0.038, tH * 0.85, 0.026), 0xeef4f8, [-0.155 * w, tY, 0]));
    addZombieHead(P, hY + 0.02, L.eye, 0x589152, 0x3b6938, 1.08, 0.055);
  }
  return merge(P, [0.68, 0, hip + tH]);
}

/** 殭屍手臂（原點＝肩膀，往下垂，旋轉 x 往前伸）：拆除型右手握巨型鐵鎚 */
function zombieArm(type, right) {
  const L = ZOMBIE_LOOK[type], P = [];
  const len = type === 'vaulter' ? 0.36 : type === 'breaker' ? 0.36 : 0.32;
  const th = type === 'breaker' ? 0.13 : type === 'vaulter' ? 0.082 : 0.092;

  if (type === 'rusher') {
    P.push(part(TB(th + 0.025, th + 0.025, th + 0.01, th + 0.01, 0.12), L.shirt, [0, -0.05, 0]));  // 破紅短袖
    P.push(part(TB(th * 0.95, th * 0.95, th * 0.72, th * 0.72, len - 0.1), right ? ZSKIN_D : ZSKIN, [0, -0.11 - (len - 0.1) / 2, 0]));
    P.push(part(TB(th * 0.78, th * 0.85, th * 0.65, th * 1.0, 0.07), ZSKIN_D, [0, -len - 0.02, 0.015]));
  } else if (type === 'pathfinder') {
    // 黃色長袖雨衣袖子＋袖口＋綠手
    P.push(part(TB(th + 0.025, th + 0.025, th + 0.01, th + 0.01, len - 0.02), L.shirt, [0, -(len - 0.02) / 2, 0]));
    P.push(part(B(th + 0.025, 0.04, th + 0.025), L.shirt2, [0, -len + 0.01, 0]));
    P.push(part(B(th * 0.82, 0.065, th * 0.9), ZSKIN, [0, -len - 0.03, 0.01]));
  } else if (type === 'breaker') {
    // 白色短袖＋粗壯肌肉綠手臂＋巨型大鐵鎚（右手）
    P.push(part(TB(th + 0.03, th + 0.03, th + 0.015, th + 0.015, 0.14), L.shirt, [0, -0.06, 0]));
    P.push(part(TB(th * 1.05, th * 1.05, th * 0.82, th * 0.82, len - 0.12), 0x528242, [0, -0.12 - (len - 0.12) / 2, 0]));
    P.push(part(B(th * 0.92, 0.08, th * 0.95), 0x395e2d, [0, -len - 0.02, 0.015]));
    if (right) {
      // 重型長柄大鐵鎚（對齊示意圖左側拆除殭屍）
      P.push(part(CYL(0.022, 0.026, 0.68, 6), 0x6e492a, [0, -len - 0.02, 0.18], [Math.PI / 2, 0, 0]));
      P.push(part(B(0.15, 0.16, 0.28), 0x3a404d, [0, -len - 0.02, 0.50]));
      P.push(part(B(0.16, 0.13, 0.05), 0x5c6475, [0, -len - 0.02, 0.64]));   // 鎚面金屬亮邊
      P.push(part(B(0.16, 0.13, 0.05), 0x5c6475, [0, -len - 0.02, 0.36]));
    }
  } else {
    // 跑酷：青綠長袖運動服＋外側白色條紋＋綠手
    P.push(part(TB(th + 0.018, th + 0.018, th * 0.82, th * 0.82, len - 0.02), L.shirt, [0, -(len - 0.02) / 2, 0]));
    P.push(part(B(0.022, len - 0.04, 0.028), 0xeef4f8, [right ? th * 0.55 : -th * 0.55, -(len - 0.02) / 2, 0]));
    P.push(part(B(th * 0.85, 0.03, th * 0.85), L.shirt2, [0, -len + 0.01, 0]));
    P.push(part(B(th * 0.8, 0.06, th * 0.85), 0x589152, [0, -len - 0.025, 0.01]));
  }
  return merge(P);
}

/** 殭屍腿部（原點＝髖關節，往下垂） */
function zombieLeg(type) {
  const L = ZOMBIE_LOOK[type], len = L.legLen;
  const th = type === 'vaulter' ? 0.105 : type === 'breaker' ? 0.15 : 0.125;
  const P = [];
  if (type === 'pathfinder') {
    // 牛仔褲＋及膝深色雨靴
    P.push(part(TB(th, th, th * 0.84, th * 0.84, len * 0.52), L.pants, [0, -len * 0.26, 0]));
    P.push(part(TB(th * 0.9, th * 0.92, th * 0.8, th * 0.85, len * 0.44), SHOE, [0, -len * 0.72, 0]));
    P.push(part(B(th * 0.95, 0.055, th + 0.08), SHOE, [0, -len + 0.028, 0.032]));
  } else if (type === 'vaulter') {
    // 青色運動長褲＋外側白條紋＋白色跑鞋
    P.push(part(TB(th, th, th * 0.74, th * 0.74, len - 0.05), L.pants, [0, -(len - 0.05) / 2, 0]));
    P.push(part(B(th * 1.04, len - 0.07, 0.024), 0xeef4f8, [0, -(len - 0.05) / 2, 0]));
    P.push(part(TB(th * 0.85, th + 0.04, th * 0.95, th + 0.08, 0.055), 0xeef4f8, [0, -len + 0.03, 0.03]));
    P.push(part(B(th * 0.96, 0.02, th + 0.085), L.shirt, [0, -len + 0.01, 0.03]));
  } else {
    // 盲衝（破褲）／拆除（紫色工作褲＋重型工作靴）
    P.push(part(TB(th, th, th * 0.78, th * 0.78, len - 0.05), L.pants, [0, -(len - 0.05) / 2, 0]));
    if (type === 'breaker') P.push(part(B(th * 0.95, 0.07, 0.02), L.shirt2, [0, -len * 0.45, th * 0.44])); // 護膝補丁
    P.push(part(TB(th * 0.9, th + 0.04, th * 1.05, th + 0.085, 0.06), SHOE, [0, -len + 0.03, 0.035]));
  }
  return merge(P, [0.72, -len, 0]);
}

const zCache = {};
/** 每型殭屍幾何只建一次，所有同型共用 */
export function zombieGeos(type) {
  if (!zCache[type]) zCache[type] = { body: zombieBody(type), armR: zombieArm(type, true), armL: zombieArm(type, false), leg: zombieLeg(type) };
  return zCache[type];
}

/* ============================== 玩家 ==============================
 * 參考示意圖打造跑酷主角：
 *   橘色連帽衛衣（帽兜垂在頸後、白色內搭下襬）、深色後背包＋胸前十字背帶與發光胸燈、
 *   棕髮刺蝟頭（往右後掠）＋白色運動頭帶、深灰修身運動褲、白襪邊、棕色白底球鞋。 */
const HOODIE = 0xf0681e, HOODIE_D = 0xc24c12, HOODIE_IN = 0x8f340b;
const PPANTS = 0x222733, PSKIN = 0xe3b28c, PSKIN_D = 0xc9946d, PHAIR = 0x4b2a17, PHAIR_L = 0x693d22;
const PACK = 0x29303b, PACK_D = 0x1a1f28;

export function playerGeos() {
  const hip = 0.34, tH = 0.33, tY = hip + tH / 2, hY = hip + tH + 0.17;
  const P = [
    // 腰部褲頭＋露出的白色內搭衣襬
    part(TB(0.26, 0.18, 0.25, 0.18, 0.06), PPANTS, [0, hip + 0.01, 0]),
    part(TB(0.275, 0.19, 0.28, 0.195, 0.045), 0xeef1f6, [0, hip + 0.05, 0]),
    // 橘色帽 T 軀幹（倒梯形運動體態）＋前口袋＋抽繩
    part(TB(0.35, 0.22, 0.27, 0.18, tH), HOODIE, [0, tY + 0.02, 0]),
    part(TB(0.18, 0.03, 0.21, 0.035, 0.11), HOODIE_D, [0, hip + 0.125, 0.102]),
    part(B(0.016, 0.11, 0.016), 0xebedf2, [0.042, hip + tH - 0.03, 0.112], [0, 0, -0.06]),
    part(B(0.016, 0.11, 0.016), 0xebedf2, [-0.042, hip + tH - 0.03, 0.112], [0, 0, 0.06]),
    // 垂在頸後的橘色帽兜（示意圖中主角沒戴帽子，帽兜自然疊在領口後方）
    part(TB(0.24, 0.14, 0.30, 0.18, 0.095), HOODIE_D, [0, hip + tH + 0.035, -0.05], [0.22, 0, 0]),
    part(B(0.22, 0.045, 0.06), HOODIE_IN, [0, hip + tH + 0.04, 0.04]),
    // 深色戰術小背包＋胸前背帶＋發光胸燈（對齊示意圖）
    part(TB(0.21, 0.11, 0.24, 0.13, 0.28), PACK, [0, tY + 0.03, -0.155]),
    part(B(0.22, 0.06, 0.135), 0x3b4454, [0, tY + 0.16, -0.15]),
    part(B(0.036, 0.28, 0.025), PACK_D, [0.09, tY + 0.03, 0.108], [0, 0, -0.1]),
    part(B(0.036, 0.28, 0.025), PACK_D, [-0.09, tY + 0.03, 0.108], [0, 0, 0.1]),
    part(B(0.20, 0.036, 0.025), PACK_D, [0, tY + 0.055, 0.112]),                            // 胸扣橫帶
    part(CYL(0.042, 0.046, 0.04, 8), PACK_D, [0, tY + 0.055, 0.125], [Math.PI / 2, 0, 0]),  // 胸燈外殼
    part(CYL(0.032, 0.032, 0.02, 8), 0xffffff, [0, tY + 0.055, 0.145], [Math.PI / 2, 0, 0], [1, 1, 1], 1), // 發光燈芯
    // 脖子＋立體低面數頭部（收窄下巴＋五官）
    part(CYL(0.052, 0.058, 0.08, 6), PSKIN_D, [0, hY - 0.13, 0.01]),
    part(TB(0.23, 0.23, 0.23, 0.23, 0.13), PSKIN, [0, hY + 0.03, 0.015]),
    part(TB(0.22, 0.22, 0.14, 0.16, 0.10), PSKIN, [0, hY - 0.08, 0.02]),
    part(B(0.035, 0.055, 0.04), PSKIN_D, [0.12, hY - 0.01, 0.01]),                          // 耳朵
    part(B(0.035, 0.055, 0.04), PSKIN_D, [-0.12, hY - 0.01, 0.01]),
    part(TB(0.016, 0.016, 0.032, 0.036, 0.04), PSKIN_D, [0, hY - 0.025, 0.13]),             // 鼻梁
    part(B(0.048, 0.018, 0.02), PHAIR, [0.052, hY + 0.03, 0.128], [0, 0, -0.08]),           // 濃眉
    part(B(0.048, 0.018, 0.02), PHAIR, [-0.052, hY + 0.03, 0.128], [0, 0, 0.08]),
    part(B(0.032, 0.028, 0.02), 0x1c1715, [0.052, hY + 0.002, 0.126]),                      // 眼睛
    part(B(0.032, 0.028, 0.02), 0x1c1715, [-0.052, hY + 0.002, 0.126]),
    // 白色運動頭帶（＋腦後飄帶）
    part(TB(0.255, 0.255, 0.25, 0.25, 0.052), 0xf4f6fa, [0, hY + 0.072, 0.01]),
    part(B(0.045, 0.085, 0.025), 0xe2e6ee, [0.02, hY + 0.045, -0.135], [0.45, 0, -0.2]),
    part(B(0.04, 0.07, 0.025), 0xd4dae6, [-0.025, hY + 0.04, -0.135], [0.55, 0, 0.25]),
    // 棕色往後掠的刺蝟髮型（多層低面數髮束）
    part(TB(0.24, 0.25, 0.26, 0.26, 0.08), PHAIR, [0, hY + 0.13, -0.01], [-0.12, 0, 0]),
    part(TB(0.05, 0.06, 0.13, 0.13, 0.12), PHAIR_L, [0.05, hY + 0.185, 0.02], [-0.45, 0, -0.35]),
    part(TB(0.04, 0.05, 0.12, 0.12, 0.11), PHAIR, [-0.04, hY + 0.18, 0.04], [-0.35, 0, -0.15]),
    part(TB(0.04, 0.05, 0.12, 0.12, 0.11), PHAIR_L, [0.02, hY + 0.17, -0.06], [-0.65, 0, -0.25]),
    part(B(0.24, 0.11, 0.07), PHAIR, [0, hY + 0.02, -0.11]),                                // 後腦髮量
  ];
  const body = merge(P, [0.78, 0.3, 0.95]);
  // 腿：深灰修身運動褲＋白襪邊＋棕色白底運動鞋
  const leg = merge([
    part(TB(0.115, 0.115, 0.082, 0.085, 0.27), PPANTS, [0, -0.135, 0]),
    part(CYL(0.038, 0.036, 0.04, 6), 0xeef1f6, [0, -0.285, 0]),
    part(TB(0.092, 0.145, 0.105, 0.185, 0.05), 0x6b4226, [0, -0.315, 0.03]),
    part(B(0.11, 0.022, 0.192), 0xf0f2f7, [0, -0.34, 0.03]),
  ], [0.78, -0.34, 0]);
  // 手：橘色長袖＋袖口＋膚色手掌
  const arm = merge([
    part(TB(0.102, 0.102, 0.078, 0.078, 0.25), HOODIE, [0, -0.125, 0]),
    part(B(0.082, 0.032, 0.082), HOODIE_D, [0, -0.25, 0]),
    part(TB(0.072, 0.075, 0.062, 0.085, 0.065), PSKIN, [0, -0.295, 0.01]),
  ]);
  return { body, leg, arm };
}

/* ============================== 荒涼都市建築／商店／住家／汽車 ==============================
 * 遊戲場內（Grid.rock）高度控制在 0.8~1.55，既保有鮮明建築／商店／住家／車輛辨識度，又不會遮住後方角色；
 * 場外圍牆外圍則放 2.6~5.2 單位高的都市廢墟天際線建築，營造概念圖的荒涼都市包圍感。 */

/** 1×1 都市廢墟變化（三種）：街頭小亭／破敗磚牆轉角／油桶與垃圾箱雜物堆 */
export function ruinGeos() {
  const WALL = 0xffffff, TRIM = 0xc8ccd8, DARK = 0x262a36, WOOD = 0x6b4e35, RUST = 0x7d4c32;
  // 0: 荒廢街頭小亭／公車亭（小斜頂＋深色窗口＋封窗木板）
  const kiosk = merge([
    part(B(0.94, 0.96, 0.94), WALL, [0, 0.48, 0]),
    part(B(1.04, 0.09, 1.04), TRIM, [0, 0.99, 0]),
    part(B(0.62, 0.44, 0.04), DARK, [0, 0.56, 0.47]),
    part(B(0.66, 0.07, 0.06), WOOD, [0, 0.62, 0.49], [0, 0, 0.16]),
    part(B(0.66, 0.07, 0.06), WOOD, [0, 0.46, 0.49], [0, 0, -0.12]),
    part(B(0.56, 0.36, 0.04), DARK, [0.47, 0.56, 0], [0, Math.PI / 2, 0]),
    part(B(0.32, 0.16, 0.28), 0x8e96a8, [0.18, 1.11, -0.15]),         // 屋頂冷氣機
  ], [0.48, 0, 1.0]);

  // 1: 崩塌水泥／磚造建築殘角（階梯狀崩落＋露出鏽鋼筋）
  const ruinedCorner = merge([
    part(B(0.96, 0.78, 0.96), WALL, [0, 0.39, 0]),
    part(B(0.56, 0.34, 0.52), WALL, [-0.18, 0.92, -0.2], [0, 0, 0.06]),
    part(B(0.36, 0.22, 0.38), TRIM, [0.24, 0.86, 0.22], [0.1, 0.15, 0]),
    part(B(0.98, 0.06, 0.98), TRIM, [0, 0.78, 0]),
    part(B(0.42, 0.34, 0.04), DARK, [0, 0.44, 0.485]),
    part(CYL(0.02, 0.02, 0.46, 4), RUST, [0.2, 1.04, 0.15], [0.22, 0, 0.14]),
    part(CYL(0.02, 0.02, 0.42, 4), RUST, [-0.12, 1.12, -0.18], [-0.18, 0, -0.28]),
  ], [0.45, 0, 1.0]);

  // 2: 都市街角雜物（大型綠色垃圾箱＋兩顆生鏽油桶＋木箱，呼應示意圖左側油桶）
  const urbanDebris = merge([
    part(TB(0.76, 0.48, 0.68, 0.44, 0.62), 0x3b5949, [-0.08, 0.31, -0.18]),          // 垃圾子車
    part(B(0.78, 0.06, 0.5), 0x262b34, [-0.08, 0.64, -0.18], [0.08, 0, 0]),          // 蓋子微開
    part(CYL(0.17, 0.17, 0.52, 8), 0x7a412d, [0.26, 0.26, 0.25]),                    // 鏽紅油桶
    part(CYL(0.18, 0.18, 0.04, 8), 0x4b281c, [0.26, 0.40, 0.25]),
    part(CYL(0.18, 0.18, 0.04, 8), 0x4b281c, [0.26, 0.14, 0.25]),
    part(CYL(0.16, 0.16, 0.48, 8), 0x3f4c5e, [-0.26, 0.24, 0.26], [0.06, 0, 0.08]),  // 灰藍油桶
    part(B(0.28, 0.24, 0.28), WOOD, [0.02, 0.12, 0.26], [0, 0.3, 0]),                // 破木箱
  ], [0.5, 0, 0.65]);

  return [kiosk, ruinedCorner, urbanDebris];
}

/** 荒涼都市中大型建築與廢棄車輛（搭配 Grid.rock 的 2×2 與 2×1 區塊使用，原點在區塊中心地面） */
export function urbanGeos() {
  const WALL = 0xffffff, TRIM = 0xc5cad6, ROOF = 0x393f4e, DARK = 0x1a2232, WOOD = 0x78573a, AWNING = 0xc9493b, AWNING_W = 0xe8e4d8;

  // 2×2 街角商店（便利商店／雜貨店：條紋遮雨棚、大片櫥窗、封木板、招牌框、屋頂冷氣機）
  const shop2x2P = [
    part(B(1.9, 1.28, 1.9), WALL, [0, 0.64, 0]),
    part(B(1.98, 0.12, 1.98), TRIM, [0, 1.32, 0]),                          // 女兒牆頂緣
    part(B(1.74, 0.08, 1.74), ROOF, [0, 1.30, 0]),                          // 凹陷屋頂
    // 正面與側面大片深色玻璃櫥窗
    part(B(1.42, 0.64, 0.05), DARK, [0, 0.54, 0.955]),
    part(B(1.24, 0.56, 0.05), DARK, [0.955, 0.54, 0], [0, Math.PI / 2, 0]),
    part(B(0.46, 0.72, 0.06), 0x263145, [-0.52, 0.36, 0.96]),               // 商店大門
    // 破窗封木板
    part(B(0.75, 0.08, 0.06), WOOD, [0.22, 0.60, 0.98], [0, 0, 0.14]),
    part(B(0.72, 0.08, 0.06), WOOD, [0.18, 0.42, 0.98], [0, 0, -0.10]),
    // 招牌底板（微歪斜，有荒廢感）
    part(B(1.36, 0.24, 0.08), 0x2b364a, [0, 1.18, 0.98], [0, 0, -0.04]),
    part(B(1.16, 0.12, 0.09), 0xe6983e, [0, 1.18, 0.99], [0, 0, -0.04], [1, 1, 1], 0.18),
    // 屋頂設備（冷氣室外機＋排氣管）
    part(B(0.48, 0.24, 0.38), 0x7c8496, [-0.42, 1.44, -0.35]),
    part(B(0.32, 0.20, 0.30), 0x6b7385, [0.38, 1.42, -0.42]),
    part(CYL(0.06, 0.06, 0.32, 6), 0x5c6370, [0.55, 1.48, 0.35]),
  ];
  // 紅白條紋遮雨棚（正面＋右側街角轉彎）
  for (let k = 0; k < 5; k++) {
    shop2x2P.push(part(TB(0.32, 0.06, 0.32, 0.36, 0.16), k % 2 ? AWNING_W : AWNING, [-0.64 + k * 0.32, 0.93, 1.06], [0.18, 0, 0]));
    shop2x2P.push(part(TB(0.32, 0.06, 0.32, 0.36, 0.16), k % 2 ? AWNING : AWNING_W, [1.06, 0.93, -0.64 + k * 0.32], [0.18, Math.PI / 2, 0]));
  }
  const shop2x2 = merge(shop2x2P, [0.46, 0, 1.2]);

  // 2×2 荒廢住家／小公寓（人字斜屋頂、紅磚煙囪、多扇暗窗與木板、玄關門廊）
  const house2x2 = merge([
    part(B(1.86, 1.12, 1.86), WALL, [0, 0.56, 0]),
    part(B(1.94, 0.08, 1.94), TRIM, [0, 1.13, 0]),
    // 斜屋頂（人字頂）＋煙囪
    part(TB(0.06, 1.98, 2.02, 1.98, 0.52), 0x453b42, [0, 1.42, 0]),
    part(B(0.28, 0.52, 0.28), 0x7a483e, [0.52, 1.56, -0.45]),
    // 四面住家窗戶＋門
    part(B(0.42, 0.42, 0.05), DARK, [-0.46, 0.62, 0.935]),
    part(B(0.42, 0.42, 0.05), DARK, [0.46, 0.62, 0.935]),
    part(B(0.48, 0.07, 0.06), WOOD, [0.46, 0.62, 0.955], [0, 0, 0.22]),     // 封窗木板
    part(B(0.38, 0.64, 0.06), 0x4d3728, [0, 0.32, 0.94]),                   // 住家木門
    part(B(0.56, 0.07, 0.26), TRIM, [0, 0.68, 1.04]),                       // 門廊雨遮
    part(B(0.42, 0.42, 0.05), DARK, [0.935, 0.62, -0.38], [0, Math.PI / 2, 0]),
    part(B(0.42, 0.42, 0.05), DARK, [0.935, 0.62, 0.38], [0, Math.PI / 2, 0]),
    part(B(0.42, 0.42, 0.05), DARK, [-0.935, 0.62, 0], [0, Math.PI / 2, 0]),
  ], [0.46, 0, 1.15]);

  // 2×1 街邊小店（寬 1.92、深 0.94：門面遮雨棚、玻璃窗、屋頂冷氣）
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

  // 2×1 連棟住家（寬 1.90、深 0.92：斜屋頂、窗戶、小門、煙囪）
  const house2x1 = merge([
    part(B(1.88, 1.02, 0.90), WALL, [0, 0.51, 0]),
    part(TB(1.96, 0.06, 1.96, 1.02, 0.42), 0x3f4352, [0, 1.22, 0]),
    part(B(0.22, 0.36, 0.22), 0x734942, [-0.55, 1.38, -0.15]),
    part(B(0.36, 0.38, 0.05), DARK, [-0.52, 0.58, 0.455]),
    part(B(0.36, 0.38, 0.05), DARK, [0.52, 0.58, 0.455]),
    part(B(0.34, 0.58, 0.05), 0x543c2c, [0, 0.29, 0.455]),
    part(B(0.36, 0.38, 0.05), DARK, [0, 0.58, -0.455]),
  ], [0.48, 0, 1.1]);

  // 2×1 廢棄轎車（佔 2×1 格，車身朝 +x/-x 方向；底盤、斜引擎蓋、車頂座艙、玻璃、四輪、頭尾燈）
  const car2x1 = merge([
    part(TB(1.66, 0.78, 1.78, 0.84, 0.30), WALL, [0, 0.30, 0]),             // 車身主體
    part(TB(0.82, 0.68, 1.14, 0.76, 0.26), WALL, [-0.08, 0.56, 0]),         // 車廂座艙
    part(TB(0.84, 0.70, 1.08, 0.78, 0.20), DARK, [-0.08, 0.56, 0]),         // 車窗玻璃環
    part(B(0.82, 0.04, 0.68), TRIM, [-0.08, 0.70, 0]),                      // 車頂
    part(B(1.84, 0.08, 0.86), 0x262933, [0, 0.18, 0]),                      // 前後保險桿與側裙
    // 頭燈與尾燈
    part(B(0.05, 0.08, 0.16), 0xd8d2b4, [0.89, 0.32, 0.26]),
    part(B(0.05, 0.08, 0.16), 0xd8d2b4, [0.89, 0.32, -0.26]),
    part(B(0.05, 0.08, 0.16), 0xa82a2a, [-0.89, 0.32, 0.26]),
    part(B(0.05, 0.08, 0.16), 0xa82a2a, [-0.89, 0.32, -0.26]),
    // 四顆輪胎（6 邊低面數圓柱，省面數又俐落）
    part(CYL(0.16, 0.16, 0.12, 6), 0x1a1c22, [0.54, 0.16, 0.40], [Math.PI / 2, 0, 0]),
    part(CYL(0.16, 0.16, 0.12, 6), 0x1a1c22, [0.54, 0.16, -0.40], [Math.PI / 2, 0, 0]),
    part(CYL(0.16, 0.16, 0.12, 6), 0x1a1c22, [-0.54, 0.16, 0.40], [Math.PI / 2, 0, 0]),
    part(CYL(0.16, 0.16, 0.12, 6), 0x1a1c22, [-0.54, 0.16, -0.40], [Math.PI / 2, 0, 0]),
  ], [0.55, 0, 0.65]);

  // 2×1 廢棄廂型車／小貨車
  const van2x1 = merge([
    part(TB(1.64, 0.80, 1.76, 0.86, 0.62), WALL, [-0.04, 0.46, 0]),
    part(TB(0.28, 0.76, 0.36, 0.84, 0.30), WALL, [0.76, 0.30, 0]),          // 車頭引擎蓋
    part(TB(0.32, 0.74, 0.42, 0.80, 0.26), DARK, [0.56, 0.58, 0]),          // 前擋風玻璃
    part(B(0.86, 0.20, 0.82), DARK, [-0.24, 0.58, 0]),                      // 側窗
    part(B(1.86, 0.08, 0.88), 0x242730, [0, 0.17, 0]),
    part(B(1.05, 0.05, 0.68), 0x3b4150, [-0.22, 0.80, 0]),                  // 車頂行李架
    part(CYL(0.17, 0.17, 0.12, 6), 0x1a1c22, [0.56, 0.17, 0.41], [Math.PI / 2, 0, 0]),
    part(CYL(0.17, 0.17, 0.12, 6), 0x1a1c22, [0.56, 0.17, -0.41], [Math.PI / 2, 0, 0]),
    part(CYL(0.17, 0.17, 0.12, 6), 0x1a1c22, [-0.56, 0.17, 0.41], [Math.PI / 2, 0, 0]),
    part(CYL(0.17, 0.17, 0.12, 6), 0x1a1c22, [-0.56, 0.17, -0.41], [Math.PI / 2, 0, 0]),
  ], [0.55, 0, 0.75]);

  return { shop2x2, house2x2, shop2x1, house2x1, car2x1, van2x1 };
}

/** 場外都市天際線建築（高 2.5~4.5，放在圍牆外圍，不影響場內視線，呈現荒涼都會剪影） */
export function skylineGeos() {
  const WALL = 0xffffff, TRIM = 0xb8becf, DARK = 0x131926, WOOD = 0x6b4e35;
  // 0: 破敗公寓大樓（多層窗戶＋水塔＋屋頂崩角）
  const aptP = [
    part(B(2.8, 3.6, 2.4), WALL, [0, 1.8, 0]),
    part(B(2.94, 0.16, 2.54), TRIM, [0, 3.64, 0]),
    part(CYL(0.32, 0.32, 0.55, 6), 0x5c6270, [-0.7, 4.15, -0.4]),           // 屋頂水塔
    part(B(0.75, 0.35, 0.55), 0x4f5563, [0.65, 3.88, 0.3]),                 // 機房
  ];
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      aptP.push(part(B(0.46, 0.56, 0.06), DARK, [col * 0.82, 0.8 + row * 1.02, 1.21]));
      aptP.push(part(B(0.46, 0.56, 0.06), DARK, [col * 0.82, 0.8 + row * 1.02, -1.21]));
    }
  }
  const apt = merge(aptP, [0.38, 0, 3.4]);

  // 1: 雙層街屋商店（一樓遮雨棚櫥窗＋二樓住家＋封窗木板）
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

  // 2: 荒廢路燈（微傾斜的都市街燈柱）
  const lamp = merge([
    part(CYL(0.055, 0.08, 2.9, 5), 0x454d5e, [0, 1.45, 0]),
    part(B(0.85, 0.07, 0.08), 0x454d5e, [0.38, 2.86, 0]),
    part(B(0.28, 0.09, 0.16), 0x2e3442, [0.78, 2.82, 0]),
    part(B(0.22, 0.03, 0.12), 0x9bbcff, [0.78, 2.77, 0], [0, 0, 0], [1, 1, 1], 0.5),
  ]);

  // 3: 風格化低面數荒野灌木叢（呼應示意圖前景的深綠切面葉叢）
  const bush = merge([
    part(OCT(0.38), 0x2e4c36, [0, 0.24, 0], [0.2, 0.4, 0.1], [1.15, 0.8, 1.0]),
    part(OCT(0.28), 0x3b6142, [0.28, 0.20, 0.16], [0.5, 1.1, 0], [1.0, 0.85, 0.95]),
    part(OCT(0.26), 0x233b2a, [-0.26, 0.18, -0.14], [0.1, 0.8, 0.4], [1.1, 0.75, 1.0]),
  ], [0.55, 0, 0.45]);

  return { apt, store, lamp, bush };
}

/** 矮牆（可翻越）：都市紐澤西水泥護欄與沙包兩種變化，明顯低矮、一看就知翻得過去 */
export function sandbagGeo() {
  const bag = (x, y, z, r) => part(SPH(0.5, 6, 3), 0xffffff, [x, y, z], [0, r, 0], [0.46, 0.15, 0.34]);
  return merge([
    bag(-0.26, 0.08, -0.18, 0.1), bag(0.26, 0.08, -0.18, -0.05), bag(-0.26, 0.08, 0.18, 0), bag(0.26, 0.08, 0.18, 0.08),
    bag(0, 0.22, -0.16, 0.05), bag(-0.38, 0.22, -0.16, 0), bag(0.38, 0.22, -0.16, -0.1),
    bag(0, 0.22, 0.16, -0.05), bag(-0.38, 0.22, 0.16, 0.08), bag(0.38, 0.22, 0.16, 0),
    bag(-0.2, 0.34, 0, 0.1), bag(0.2, 0.34, 0, -0.08),
  ], [0.55, 0, 0.40]);
}

/** 都市紐澤西水泥護欄（可翻越矮牆的第二種造型） */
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
    // A 字型兩側斜腳架
    part(B(0.075, 0.50, 0.075), FRAME, [-0.36, 0.24, 0.11], [-0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [-0.36, 0.24, -0.11], [0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [0.36, 0.24, 0.11], [-0.26, 0, 0]),
    part(B(0.075, 0.50, 0.075), FRAME, [0.36, 0.24, -0.11], [0.26, 0, 0]),
    part(B(0.09, 0.04, 0.40), FRAME_D, [-0.36, 0.02, 0]),
    part(B(0.09, 0.04, 0.40), FRAME_D, [0.36, 0.02, 0]),
    // 上下兩塊白色底板
    part(B(0.96, 0.15, 0.055), WHITE, [0, 0.37, 0]),
    part(B(0.96, 0.11, 0.05), WHITE, [0, 0.15, 0]),
  ];
  // 橘色斜紋（上下兩層橫板皆有）
  for (let k = 0; k < 5; k++) {
    const x = -0.36 + k * 0.18;
    P.push(part(B(0.085, 0.165, 0.065), ORANGE, [x, 0.37, 0], [0, 0, -0.52]));
    P.push(part(B(0.08, 0.125, 0.058), ORANGE, [x, 0.15, 0], [0, 0, -0.52]));
  }
  P.push(part(SPH(0.04, 6, 4), 0xffb347, [0.36, 0.51, 0], [0, 0, 0], [1, 1, 1], 1));   // 警示燈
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
    part(B(1.18, 0.48, 0.92), BASE, [0, 0.24, 0]),                         // 通訊主機箱
    part(B(0.88, 0.28, 0.06), 0x222836, [-0.05, 0.38, 0.47]),              // 儀表板
    part(B(0.58, 0.44, 0.44), 0x6b5a3a, [-0.92, 0.22, 0.28]),              // 發電機
    part(CYL(0.05, 0.05, 0.32, 6), 0x2a2e3a, [-0.92, 0.54, 0.28]),         // 排氣管
  ];
  // 4 根斜傾桁架主柱（底寬 0.58 → 頂寬 0.16，高 3.5）
  const H = 3.5, rx = 0.28, rz = 0.0;
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    P.push(part(CYL(0.024, 0.036, H, 5), STEEL, [rx + sx * 0.17, 0.45 + H / 2, rz + sz * 0.17], [sz * 0.065, 0, -sx * 0.065]));
  }
  // 橫向與交叉支撐桁架
  for (let lv = 0; lv < 5; lv++) {
    const t = lv / 5, y = 0.72 + t * 2.9, w = 0.52 * (1 - t * 0.65);
    P.push(part(B(w, 0.032, 0.032), STEEL_D, [rx, y, rz + w / 2]));
    P.push(part(B(w, 0.032, 0.032), STEEL_D, [rx, y, rz - w / 2]));
    P.push(part(B(0.032, 0.032, w), STEEL_D, [rx + w / 2, y, rz]));
    P.push(part(B(0.032, 0.032, w), STEEL_D, [rx - w / 2, y, rz]));
    P.push(part(B(w * 1.15, 0.022, 0.022), STEEL, [rx, y + 0.28, rz + w * 0.45], [0, 0, lv % 2 ? 0.62 : -0.62]));
    P.push(part(B(w * 1.15, 0.022, 0.022), STEEL, [rx, y + 0.28, rz - w * 0.45], [0, 0, lv % 2 ? -0.62 : 0.62]));
  }
  // 塔頂天線橫桿＋微波碟盤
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
    case 0: return merge([   // 天線
      part(CYL(0.025, 0.035, 0.6, 6), METAL, [0, 0.3, 0]), part(B(0.16, 0.06, 0.16), DARKM, [0, 0.03, 0]),
      part(SPH(0.05, 8, 6), GLOW, [0, 0.62, 0], [0, 0, 0], [1, 1, 1], 1),
      part(new THREE.TorusGeometry(0.1, 0.012, 4, 12, Math.PI), GLOW, [0, 0.45, 0], [0, 0, 0], [1, 1, 1], 0.8)]);
    case 1: return merge([   // 電池
      part(B(0.34, 0.2, 0.2), DARKM, [0, 0.1, 0]), part(B(0.36, 0.06, 0.21), GLOW, [0, 0.1, 0], [0, 0, 0], [1, 1, 1], 0.9),
      part(CYL(0.03, 0.03, 0.05, 6), METAL, [0.1, 0.22, 0]), part(CYL(0.03, 0.03, 0.05, 6), 0xd9483f, [-0.1, 0.22, 0])]);
    case 2: { const P = [part(B(0.4, 0.03, 0.3), 0x2f6b40, [0, 0.015, 0]), part(B(0.14, 0.05, 0.12), 0x1e222e, [0, 0.05, 0])];   // 電路板
      for (let j = 0; j < 3; j++) P.push(part(B(0.3, 0.008, 0.012), GLOW, [0, 0.035, -0.1 + j * 0.1], [0, 0, 0], [1, 1, 1], 0.9));
      P.push(part(CYL(0.03, 0.03, 0.07, 8), 0xe9a23b, [0.13, 0.06, 0.08]));
      return merge(P); }
    case 3: return merge([   // 喇叭
      part(B(0.3, 0.3, 0.12), DARKM, [0, 0.15, 0]), part(CYL(0.1, 0.1, 0.02, 12), 0x1e222e, [0, 0.15, 0.065], [Math.PI / 2, 0, 0]),
      part(CYL(0.04, 0.04, 0.025, 8), GLOW, [0, 0.15, 0.07], [Math.PI / 2, 0, 0], [1, 1, 1], 0.9)]);
    case 4: return merge([   // 話筒
      part(B(0.08, 0.06, 0.34), DARKM, [0, 0.05, 0]), part(B(0.12, 0.1, 0.1), DARKM, [0, 0.06, 0.16]), part(B(0.12, 0.1, 0.1), DARKM, [0, 0.06, -0.16]),
      part(B(0.06, 0.02, 0.2), GLOW, [0, 0.085, 0], [0, 0, 0], [1, 1, 1], 0.8)]);
    default: return merge([  // 調頻旋鈕
      part(CYL(0.16, 0.18, 0.08, 12), METAL, [0, 0.04, 0]), part(CYL(0.1, 0.1, 0.1, 10), DARKM, [0, 0.12, 0]),
      part(B(0.02, 0.02, 0.1), GLOW, [0, 0.175, 0.04], [0, 0, 0], [1, 1, 1], 1),
      part(new THREE.TorusGeometry(0.17, 0.012, 4, 16), GLOW, [0, 0.085, 0], [Math.PI / 2, 0, 0], [1, 1, 1], 0.7)]);
  }
}

/* ============================== 救援直升機 ==============================
 * body：機身＋座艙＋尾桁＋起落架（一個 mesh）；rotor：主旋翼；tail：尾旋翼（分開才能轉） */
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
