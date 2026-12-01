/* 「如何遊玩」：全畫面、分成幾個段落（一頁一個重點），每頁一張精緻內嵌 SVG 示意圖＋短文字。
 * 全部用純 SVG（零外部圖檔）；文字走 i18n（data-i18n／data-i18n-html，切語言時 ui.js 會更新）。 */
import { ICONS } from './icons.js';

/* ---------- 顏色（跟遊戲裡一致） ---------- */
const COL = {
  skin: '#94b26e', skinDark: '#69834b', playerSkin: '#f0caa4', playerSkinDark: '#c79a72',
  player: '#eb7a3c', playerDark: '#b34f1d', jeans: '#3c4f7a', jeansDark: '#263454',
  sand: '#cbb381', sandMid: '#a99162', sandDark: '#7d6944', ground: '#212534', groundDeep: '#121521',
  rusher: '#e04e45', rusherDark: '#9e2b25',
  pathfinder: '#f0c94a', pathfinderDark: '#b58f22',
  breaker: '#a56ae6', breakerDark: '#6a3ca3',
  vaulter: '#34d1c0', vaulterDark: '#1b8e84',
  part: '#5fe0ff', gold: '#f2cb52', stripe: '#f2a83b', dark: '#2d3245',
  mark: '#ffd34d', alert: '#ff4238', brain: '#ef8fab', meat: '#c24730', bone: '#f3ebd8',
};

/* ---------- 共用 SVG 漸層與濾鏡（一次插在 #hwPages 裡，避免重複 ID 衝突） ---------- */
const SHARED_DEFS = `<svg class="hw-defs" aria-hidden="true" width="0" height="0" style="position:absolute;pointer-events:none"><defs>
  <linearGradient id="hwSky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#171d33"/><stop offset="65%" stop-color="#0e1222"/><stop offset="100%" stop-color="#090c16"/>
  </linearGradient>
  <linearGradient id="hwGround" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#2a2f44"/><stop offset="30%" stop-color="#1d2131"/><stop offset="100%" stop-color="#111420"/>
  </linearGradient>
  <linearGradient id="hwCard" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#1d2236"/><stop offset="100%" stop-color="#121625"/>
  </linearGradient>
  <linearGradient id="hwPartBeam" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0%" stop-color="#5fe0ff" stop-opacity=".75"/><stop offset="55%" stop-color="#5fe0ff" stop-opacity=".22"/><stop offset="100%" stop-color="#5fe0ff" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="hwFireGlow" cx="50%" cy="62%" r="52%">
    <stop offset="0%" stop-color="#ffe082" stop-opacity=".9"/><stop offset="32%" stop-color="#ff8a2a" stop-opacity=".55"/><stop offset="70%" stop-color="#ff5a14" stop-opacity=".16"/><stop offset="100%" stop-color="#ff5a14" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="hwFlash" x1="0" y1="0.5" x2="1" y2="0.5">
    <stop offset="0%" stop-color="#fff4cf" stop-opacity=".52"/><stop offset="60%" stop-color="#ffe7a8" stop-opacity=".18"/><stop offset="100%" stop-color="#ffe7a8" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="hwSearch" x1="0.5" y1="0" x2="0.5" y2="1">
    <stop offset="0%" stop-color="#dff4ff" stop-opacity=".42"/><stop offset="100%" stop-color="#a8dcff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="hwBrainFill" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#d86492"/><stop offset="60%" stop-color="#ef8fab"/><stop offset="100%" stop-color="#ffc1d6"/>
  </linearGradient>
  <linearGradient id="hwMetal" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#dfe5f2"/><stop offset="50%" stop-color="#8b95ab"/><stop offset="100%" stop-color="#4e566b"/>
  </linearGradient>
  <linearGradient id="hwGoldBar" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#e5a92e"/><stop offset="100%" stop-color="#ffe178"/>
  </linearGradient>
  <linearGradient id="hwKey" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#2e354d"/><stop offset="100%" stop-color="#1b2032"/>
  </linearGradient>
  <radialGradient id="hwSpot-rusher" cx="50%" cy="48%" r="54%">
    <stop offset="0%" stop-color="#e04e45" stop-opacity=".35"/><stop offset="100%" stop-color="#e04e45" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="hwSpot-pathfinder" cx="50%" cy="48%" r="54%">
    <stop offset="0%" stop-color="#f0c94a" stop-opacity=".32"/><stop offset="100%" stop-color="#f0c94a" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="hwSpot-breaker" cx="50%" cy="48%" r="54%">
    <stop offset="0%" stop-color="#a56ae6" stop-opacity=".36"/><stop offset="100%" stop-color="#a56ae6" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="hwSpot-vaulter" cx="50%" cy="48%" r="54%">
    <stop offset="0%" stop-color="#34d1c0" stop-opacity=".34"/><stop offset="100%" stop-color="#34d1c0" stop-opacity="0"/>
  </radialGradient>
  <filter id="hwGlow" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="hwSoft" x="-30%" y="-30%" width="160%" height="160%">
    <feGaussianBlur stdDeviation="4"/>
  </filter>
</defs></svg>`;

/* ---------- 基礎組件 ---------- */
const svg = (body, vb = '0 0 420 260') =>
  `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** 內嵌介面圖示（24×24 SVG）到 (x, y)，大小 s */
const icon = (name, x, y, s, color) =>
  `<g transform="translate(${x} ${y}) scale(${s / 24})" color="${color}"><g fill="none" stroke="currentColor" stroke-width="2.1">${ICONS[name].replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></g>`;

/** 夜晚廢墟背景＋遠景建築剪影＋微星光＋柏油路面 */
const backdrop = (w = 420, h = 260, gy = 202, { skyline = true } = {}) => {
  const stars = [[36, 26, 1.1], [94, 42, 0.9], [162, 22, 1.2], [248, 34, 0.8], [322, 18, 1.1], [386, 40, 1.0]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#c8d6ff" opacity=".45"/>`).join('');
  const ruins = skyline ? `<path d="M0 ${gy}V146h22v-18h18v12h14v-28h28v34h16v-16h24v20h34v-36h22l8 12h16v24h36v-22h24v-16h18v28h32v-32h26v18h20v-14h24v22h18V${gy}Z" fill="#0d1120" opacity=".88"/>
    <path d="M0 ${gy}V166h34v-12h26v16h48v-20h30v14h44v-18h24v16h54v-14h28v18h46v-16h34v14h52V${gy}Z" fill="#13182a" opacity=".9"/>` : '';
  return `<rect width="${w}" height="${h}" rx="16" fill="url(#hwSky)"/>${stars}${ruins}
    <rect x="0" y="${gy}" width="${w}" height="${h - gy}" fill="url(#hwGround)"/>
    <path d="M0 ${gy}H${w}" stroke="#3e4663" stroke-width="2"/>
    <path d="M18 ${gy + 26}h34M84 ${gy + 26}h42M164 ${gy + 26}h38M244 ${gy + 26}h42M330 ${gy + 26}h44" stroke="#d8c37c" stroke-width="2.5" stroke-dasharray="14 14" opacity=".18"/>
    <path d="M48 ${gy + 12}l16 8 10 -4M210 ${gy + 14}l-14 10 18 7M340 ${gy + 10}l14 12" stroke="#090b12" stroke-width="1.5" fill="none" opacity=".55"/>`;
};

/** 精緻箭頭（支援實線／虛線與光暈） */
const flowArrow = (x1, y1, x2, y2, c = '#8d96b3', { dashed = false, glow = false } = {}) => {
  const a = Math.atan2(y2 - y1, x2 - x1), hl = 8;
  const lx = x2 - hl * Math.cos(a - 0.52), ly = y2 - hl * Math.sin(a - 0.52);
  const rx = x2 - hl * Math.cos(a + 0.52), ry = y2 - hl * Math.sin(a + 0.52);
  return `<g${glow ? ' filter="url(#hwGlow)"' : ''}>
    <line x1="${x1}" y1="${y1}" x2="${x2 - Math.cos(a) * 4}" y2="${y2 - Math.sin(a) * 4}" stroke="${c}" stroke-width="2.6"${dashed ? ' stroke-dasharray="5 5"' : ''}/>
    <path d="M${lx.toFixed(1)} ${ly.toFixed(1)}L${x2} ${y2}L${rx.toFixed(1)} ${ry.toFixed(1)}" stroke="${c}" stroke-width="2.8" fill="none"/>
  </g>`;
};

/**
 * 精緻側面人物：腳底在 (x, y)，預設面向右（flip = 面向左）。
 * 外型與遊戲 3D 模型一致：雙層上衣陰影、褲腳鞋履、特色配件與發光眼睛。
 */
function figure(kind, x, y, { s = 1, flip = false, run = 0, air = false, shadow = true, torch = false } = {}) {
  const isP = kind === 'player';
  const shirt = isP ? '#f0681e' : kind === 'rusher' ? '#b82924' : kind === 'pathfinder' ? '#ebb920' : kind === 'breaker' ? '#d8dce4' : '#15a4a4';
  const shirtDark = isP ? '#c24c12' : kind === 'rusher' ? '#7c1816' : kind === 'pathfinder' ? '#bd8e12' : kind === 'breaker' ? '#b2b8c4' : '#0e757a';
  const skin = isP ? '#e3b28c' : '#5c8c48';
  const skinDark = isP ? '#c8926a' : '#416632';
  const pants = isP ? '#222733' : kind === 'rusher' ? '#2b3230' : kind === 'pathfinder' ? '#2d415c' : kind === 'breaker' ? '#4b3b75' : '#128c8e';
  const pantsDark = isP ? '#171b24' : kind === 'breaker' ? '#382b59' : '#1b2432';
  const big = kind === 'breaker' ? 1.2 : kind === 'vaulter' ? 0.9 : 1;
  const lean = kind === 'rusher' ? 20 : kind === 'vaulter' ? 26 : isP ? (run > 0.5 ? 16 : 8) : kind === 'pathfinder' ? 7 : 6;
  const eyeCol = kind === 'rusher' ? '#ff2e22' : kind === 'pathfinder' ? '#ffe838' : kind === 'breaker' ? '#ff6a1a' : '#40fff2';

  const gShadow = shadow && !air
    ? `<ellipse cx="${x}" cy="${y + 1}" rx="${16 * s * big}" ry="${4.2 * s * big}" fill="#05070e" opacity=".62"/>`
    : '';

  // 腿部＋鞋子（依各角色褲色與跑酷白色側條紋）
  const legStripe = kind === 'vaulter' ? `<path d="M4 -26L${8 + run * 8} -5" stroke="#f0f6fa" stroke-width="1.6" fill="none"/>` : '';
  const legs = air
    ? `<path d="M-4 -27L-14 -16L-8 -7" stroke="${pantsDark}" stroke-width="6.5" fill="none"/>
       <path d="M-8 -7l-6 2" stroke="#1b1f2e" stroke-width="5"/>
       <path d="M4 -27L13 -15L22 -17" stroke="${pants}" stroke-width="6.5" fill="none"/>
       <path d="M22 -17l6 2" stroke="${isP ? '#f4f0e8' : '#24293a'}" stroke-width="5"/>`
    : `<path d="M-3 -27L${-7 - run * 8} -4" stroke="${pantsDark}" stroke-width="6.5" fill="none"/>
       <path d="M${-7 - run * 8} -3h7" stroke="${kind === 'vaulter' ? '#f0f6fa' : '#181c29'}" stroke-width="5"/>
       <path d="M3 -27L${7 + run * 8} -4" stroke="${pants}" stroke-width="6.5" fill="none"/>${legStripe}
       <path d="M${7 + run * 8} -3h8" stroke="${isP ? '#efe9dc' : kind === 'vaulter' ? '#f0f6fa' : '#252b3d'}" stroke-width="5"/>`;

  let backArm = '', frontArm = '', backGear = '', headGear = '', torchBeam = '', extraTorso = '';
  if (isP) {
    // 主角：深色後背包、頸後橘帽兜、白內搭下襬、白色頭帶（含腦後飄帶）＋棕色刺蝟頭＋胸前發光胸燈
    backGear = `<rect x="-15" y="-49" width="9" height="19" rx="4" fill="#29303b" stroke="#1a1f28" stroke-width="1.2"/>
      <path d="M-11 -51c-4 -2 -4 -7 1 -8" stroke="${shirtDark}" stroke-width="4.5" fill="none"/>`;
    backArm = `<path d="M-3 -46L${-12 - run * 4} -33" stroke="${shirtDark}" stroke-width="5.5" fill="none"/>`;
    frontArm = `<path d="M3 -45L14 -34L20 -36" stroke="${shirt}" stroke-width="5.5" fill="none"/>
      <circle cx="21" cy="-36" r="2.6" fill="${skin}"/>`;
    extraTorso = `<rect x="-8" y="-27" width="16" height="4" rx="1.5" fill="#f0f3f8"/>
      <path d="M-6 -49L8 -36" stroke="#1a1f28" stroke-width="2.4"/>
      <circle cx="9" cy="-40" r="3.4" fill="#e8f6ff" filter="url(#hwGlow)"/>`;
    headGear = `<path d="M-9 -64c2 -7 12 -9 18 -3l-2 3c-5 -2 -11 -2 -16 0Z" fill="#6b3e22"/>
      <path d="M-9 -62h19" stroke="#f2f5fa" stroke-width="3.2"/>
      <path d="M-9 -62c-6 2 -10 5 -14 4" stroke="#f2f5fa" stroke-width="2.2" fill="none"/>
      <path d="M1 -52c4 0 8 -2 8 -5" stroke="#4b2a17" stroke-width="2.2" fill="none"/>`;
    if (torch) {
      torchBeam = `<polygon points="11,-40 104,-66 104,-14" fill="url(#hwFlash)"/>`;
    }
  } else if (kind === 'rusher') {
    // 盲衝：破爛深紅 T 恤＋露出綠皮膚＋幾撮黑髮＋駝背前撲
    backArm = `<path d="M1 -45L23 -43" stroke="${skinDark}" stroke-width="5" fill="none"/>`;
    frontArm = `<path d="M4 -47L26 -40" stroke="${skin}" stroke-width="5.2" fill="none"/>
      <path d="M26 -40l4 -2M26 -40l4 2" stroke="${skin}" stroke-width="2"/>`;
    extraTorso = `<path d="M-8 -25l4 -4 4 4 4 -4 4 4" stroke="${pants}" stroke-width="2.2" fill="none"/>
      <rect x="-5" y="-36" width="5" height="5" fill="${skinDark}" opacity=".8"/>`;
    headGear = `<path d="M-6 -67l3 -4 4 3 4 -3" stroke="#242026" stroke-width="2.2" fill="none"/>`;
  } else if (kind === 'pathfinder') {
    // 繞路：黃色長版大衣／風衣＋棕色大背包（含天線與睡袋捲）＋深灰內搭＋無帽棕色碎髮
    backGear = `<rect x="-20" y="-54" width="13" height="24" rx="4" fill="#45372a" stroke="#2b2119" stroke-width="1.4"/>
      <rect x="-19" y="-58" width="11" height="5" rx="2.5" fill="#332920"/>
      <line x1="-16" y1="-58" x2="-16" y2="-70" stroke="#9aa4b8" stroke-width="1.6"/>`;
    backArm = `<path d="M0 -45L18 -40" stroke="${shirtDark}" stroke-width="5.2" fill="none"/>`;
    frontArm = `<path d="M4 -46L21 -38" stroke="${shirt}" stroke-width="5.4" fill="none"/>
      <circle cx="22" cy="-38" r="2.6" fill="${skin}"/>`;
    extraTorso = `<path d="M-9 -24h18v10l-4 1h-10l-4 -1Z" fill="${shirt}"/>
      <rect x="-8.5" y="-35" width="17" height="3.2" fill="#2b241d"/>
      <rect x="4" y="-35" width="4" height="3.2" fill="#d4ad42"/>
      <path d="M-7 -52h14l-2 4h-10Z" fill="${shirtDark}"/>`;
    headGear = `<path d="M-8 -65c2 -6 11 -7 16 -2l-3 2c-4 -1 -8 -1 -13 0Z" fill="#5c3820"/>`;
  } else if (kind === 'breaker') {
    // 拆除：白汗衫＋紫色吊帶工作褲＋黃銅扣＋切面白色安全帽＋巨型大鐵鎚
    backArm = `<path d="M-1 -48L14 -60" stroke="${skinDark}" stroke-width="6.2" fill="none"/>`;
    frontArm = `<path d="M4 -47L17 -58" stroke="${skin}" stroke-width="6.5" fill="none"/>
      <path d="M17 -57L6 -84" stroke="#6e492a" stroke-width="4.2"/>
      <rect x="-5" y="-93" width="22" height="12" rx="2.5" fill="url(#hwMetal)" stroke="#2c3242" stroke-width="1.3"/>
      <path d="M-2 -90h16" stroke="#fff" stroke-width="1.2" opacity=".55"/>`;
    extraTorso = `<rect x="-10" y="-38" width="20" height="15" rx="3" fill="#5d4b8c"/>
      <path d="M-5 -50v13M5 -50v13" stroke="#5d4b8c" stroke-width="3.6"/>
      <circle cx="5" cy="-38" r="1.6" fill="#dcb24a"/>`;
    headGear = `<path d="M-11 -66c0 -9 22 -9 22 0Z" fill="#eef1f6" stroke="#9aa3b5" stroke-width="1.2"/>
      <path d="M-12 -66h26" stroke="#d0d7e3" stroke-width="3"/>
      <path d="M-4 -72c4 -2 9 -2 12 1" stroke="#fff" stroke-width="1.6" opacity=".8" fill="none"/>`;
  } else if (kind === 'vaulter') {
    // 跑酷：青綠高領拉鍊運動套裝＋白色賽車條紋＋無頭帶俐落綠頭
    backArm = `<path d="M-2 -45L-14 -36" stroke="${shirtDark}" stroke-width="4.8" fill="none"/>`;
    frontArm = `<path d="M4 -46L18 -40L24 -44" stroke="${shirt}" stroke-width="5" fill="none"/>
      <path d="M5 -44L17 -39" stroke="#f0f6fa" stroke-width="1.4"/>
      <circle cx="24" cy="-44" r="2.4" fill="${skin}"/>`;
    extraTorso = `<rect x="-5" y="-54" width="10" height="4" rx="1.5" fill="${shirtDark}"/>
      <path d="M4 -51v25" stroke="#f0f6fa" stroke-width="1.8"/>`;
  }

  const torsoW = kind === 'breaker' ? 20 : kind === 'vaulter' ? 14 : 17;
  const torso = `<rect x="${-torsoW / 2}" y="-51" width="${torsoW}" height="27" rx="6" fill="${shirt}"/>
    <path d="M${-torsoW / 2 + 2} -50h${torsoW / 2 - 2}v25h${-(torsoW / 2 - 2)}a5 5 0 0 1 -2 -4v-17a4 4 0 0 1 2 -4Z" fill="${shirtDark}" opacity=".42"/>
    ${extraTorso}`;

  const head = `<circle cx="1" cy="-60" r="9.5" fill="${skin}"/>
    <path d="M-7 -63a9.5 9.5 0 0 0 9 12a9.5 9.5 0 0 1 -9 -12Z" fill="${skinDark}" opacity=".45"/>
    ${isP
      ? `<circle cx="5.5" cy="-60.5" r="1.4" fill="#1d2233"/>`
      : `<circle cx="6.2" cy="-61.5" r="4.2" fill="${eyeCol}" opacity=".36" filter="url(#hwGlow)"/>
         <circle cx="6.2" cy="-61.5" r="2.1" fill="${eyeCol}"/>`}`;

  return `${gShadow}<g transform="translate(${x} ${y}) scale(${(flip ? -1 : 1) * s * big} ${s * big})">
    ${legs}
    <g transform="translate(0 -26) rotate(${lean}) translate(0 26)">
      ${torchBeam}${backGear}${backArm}${torso}${head}${headGear}${frontArm}
    </g>
  </g>`;
}

/** 立體沙包矮牆 */
const sandbags = (x, y, cols = 3, rows = 3) => {
  let o = `<ellipse cx="${x + cols * 12}" cy="${y + 2}" rx="${cols * 13}" ry="5" fill="#05070e" opacity=".55"/>`;
  for (let r = 0; r < rows; r++) {
    const cnt = cols - (r % 2), ox = (r % 2) * 12;
    for (let k = 0; k < cnt; k++) {
      const bx = x + ox + k * 24, by = y - (r + 1) * 13;
      const fill = r % 2 ? COL.sand : COL.sandMid;
      o += `<g>
        <rect x="${bx}" y="${by}" width="24" height="13.5" rx="6.5" fill="${fill}" stroke="#4e4028" stroke-width="1.3"/>
        <path d="M${bx + 4} ${by + 3.2}h14" stroke="#efe2be" stroke-width="1.4" opacity=".45"/>
        <path d="M${bx + 3} ${by + 10.5}h18" stroke="${COL.sandDark}" stroke-width="1.8" opacity=".6"/>
      </g>`;
    }
  }
  return o;
};

/** 施工路障（斜紋＋雙反光燈） */
const barrier = (x, y, w = 48) => `<g>
  <ellipse cx="${x + w / 2}" cy="${y + 2}" rx="${w * 0.56}" ry="4" fill="#05070e" opacity=".55"/>
  <path d="M${x + 6} ${y - 26}L${x + 3} ${y}M${x + w - 6} ${y - 26}L${x + w - 3} ${y}" stroke="#474e66" stroke-width="4.5"/>
  <rect x="${x}" y="${y - 36}" width="${w}" height="15" rx="3" fill="${COL.stripe}" stroke="#232838" stroke-width="1.4"/>
  <clipPath id="bClip-${x}-${y}"><rect x="${x}" y="${y - 36}" width="${w}" height="15" rx="3"/></clipPath>
  <g clip-path="url(#bClip-${x}-${y})">
    ${[-1, 0, 1, 2, 3, 4].map(k => `<path d="M${x + k * 12} ${y - 20}l10 -18h5l-10 18Z" fill="#232838"/>`).join('')}
  </g>
  <circle cx="${x + 7}" cy="${y - 39}" r="3" fill="#ffcf4d" filter="url(#hwGlow)"/>
  <circle cx="${x + w - 7}" cy="${y - 39}" r="3" fill="#ffcf4d" filter="url(#hwGlow)"/>
</g>`;

/** 金屬捕獸夾 */
const trap = (x, y, active = false) => `<g>
  <ellipse cx="${x}" cy="${y + 1}" rx="22" ry="5.5" fill="#05070e" opacity=".6"/>
  ${active ? `<ellipse cx="${x}" cy="${y - 2}" rx="24" ry="8" fill="none" stroke="${COL.gold}" stroke-width="1.5" stroke-dasharray="4 4" opacity=".8"/>` : ''}
  <ellipse cx="${x}" cy="${y - 2}" rx="18" ry="5" fill="#5e3e23" stroke="#2d1c0f" stroke-width="1.3"/>
  <path d="M${x - 16} ${y - 3}l4 -11 4 9 4 -11 4 9 4 -11 4 9 4 -11 4 11" stroke="url(#hwMetal)" stroke-width="2.4" fill="none"/>
  <circle cx="${x}" cy="${y - 2}" r="4.5" fill="#8b6238" stroke="#c8cfdf" stroke-width="1.2"/>
</g>`;

/** 帶骨生肉誘餌＋誘引波紋 */
const meat = (x, y, rings = true) => `<g transform="translate(${x} ${y})">
  ${rings ? `<ellipse cx="0" cy="-2" rx="28" ry="8" fill="none" stroke="${COL.gold}" stroke-width="1.4" opacity=".32"/>
    <ellipse cx="0" cy="-2" rx="19" ry="5.5" fill="none" stroke="${COL.gold}" stroke-width="1.5" opacity=".58"/>` : ''}
  <ellipse cx="2" cy="1" rx="15" ry="4" fill="#05070e" opacity=".55"/>
  <path d="M10 -8h13" stroke="${COL.bone}" stroke-width="4.5"/>
  <circle cx="24" cy="-10.5" r="3.2" fill="${COL.bone}"/><circle cx="24" cy="-5.5" r="3.2" fill="${COL.bone}"/>
  <ellipse cx="0" cy="-8" rx="13" ry="8.5" fill="${COL.meat}" stroke="#6e2216" stroke-width="1.3"/>
  <ellipse cx="-2" cy="-10" rx="8" ry="4.5" fill="#df644d" opacity=".45"/>
  <circle cx="3" cy="-10.5" r="3.2" fill="#f2b8a2"/>
</g>`;

/** 無線電據點＋發亮營火 */
const radioCamp = (x, y) => `<g>
  <!-- 營火地面暖光 -->
  <ellipse cx="${x - 36}" cy="${y - 2}" rx="56" ry="20" fill="url(#hwFireGlow)"/>
  <!-- 無線電主機 -->
  <ellipse cx="${x + 6}" cy="${y + 2}" rx="34" ry="7" fill="#05070e" opacity=".6"/>
  <rect x="${x - 22}" y="${y - 28}" width="52" height="28" rx="4" fill="#3a4561" stroke="#1d2336" stroke-width="1.5"/>
  <rect x="${x - 18}" y="${y - 24}" width="44" height="10" rx="2" fill="#1b2132"/>
  <rect x="${x - 14}" y="${y - 21}" width="18" height="4" rx="1" fill="#6fdc8c" filter="url(#hwGlow)"/>
  <circle cx="${x + 12}" cy="${y - 19}" r="2" fill="#ffcf4d"/><circle cx="${x + 19}" cy="${y - 19}" r="2" fill="#5fe0ff"/>
  <rect x="${x - 16}" y="${y - 10}" width="12" height="6" rx="1.5" fill="#505d7d"/>
  <!-- 天線與紅燈 -->
  <path d="M${x + 18} ${y - 28}V${y - 96}" stroke="#cfd6e6" stroke-width="3"/>
  <path d="M${x + 10} ${y - 76}h16M${x + 13} ${y - 62}h10" stroke="#9aa4bd" stroke-width="2"/>
  <circle cx="${x + 18}" cy="${y - 98}" r="9" fill="#ff4040" opacity=".32" filter="url(#hwGlow)"/>
  <circle cx="${x + 18}" cy="${y - 98}" r="4" fill="#ff5449"/>
  <!-- 營火：石圈、木柴、三層火焰、火星 -->
  <g transform="translate(${x - 40} ${y})">
    <path d="M-14 0l28 -8M-14 -8l28 8" stroke="#5a3b26" stroke-width="5"/>
    <circle cx="-12" cy="1" r="3.5" fill="#5b6070"/><circle cx="0" cy="3" r="3.5" fill="#4c5161"/><circle cx="12" cy="1" r="3.5" fill="#5b6070"/>
    <ellipse cx="0" cy="-2" rx="10" ry="3.5" fill="#ff5a14" filter="url(#hwGlow)"/>
    <path d="M-12 -3c0 -18 8 -30 12 -36c4 6 12 18 12 36Z" fill="#ff5e1a" opacity=".9"/>
    <path d="M-8 -3c0 -14 5 -22 8 -27c3 5 8 13 8 27Z" fill="#ffa32e"/>
    <path d="M-4 -3c0 -8 3 -14 4 -17c1 3 4 9 4 17Z" fill="#fff2a8"/>
    <circle cx="-8" cy="-38" r="1.6" fill="#ffd26a"/><circle cx="7" cy="-46" r="1.4" fill="#ffaa42"/><circle cx="2" cy="-54" r="1.2" fill="#ffe794"/>
  </g>
</g>`;

/** 救援直升機＋探照燈＋停機坪 */
const heli = (x, y, gy = 202) => `<g>
  <!-- 停機坪 H -->
  <ellipse cx="${x}" cy="${gy + 12}" rx="34" ry="9" fill="none" stroke="#e6dc9e" stroke-width="2" opacity=".35"/>
  <text x="${x}" y="${gy + 16}" text-anchor="middle" font-size="13" font-weight="900" fill="#e6dc9e" opacity=".4" font-family="sans-serif">H</text>
  <!-- 探照燈光束 -->
  <polygon points="${x - 8},${y - 6} ${x - 32},${gy + 12} ${x + 26},${gy + 12}" fill="url(#hwSearch)"/>
  <ellipse cx="${x - 3}" cy="${gy + 12}" rx="28" ry="7" fill="#bfe8ff" opacity=".25"/>
  <!-- 機身 -->
  <g transform="translate(${x} ${y})">
    <path d="M18 -18h30l4 -10h5l-4 14h-35Z" fill="#4f5c41" stroke="#283022" stroke-width="1.3"/>
    <circle cx="51" cy="-24" r="6" fill="none" stroke="#c7d0e0" stroke-width="1.4" opacity=".6"/>
    <ellipse cx="0" cy="-16" rx="25" ry="13" fill="#5e6d4b" stroke="#283022" stroke-width="1.4"/>
    <path d="M-21 -18c3 -8 12 -10 18 -9v12h-19Z" fill="#9cdbff" opacity=".82"/>
    <path d="M-16 -22l8 -2" stroke="#fff" stroke-width="1.5" opacity=".7"/>
    <path d="M-16 -2h32M-10 -2v-4M10 -2v-4" stroke="#8e97ad" stroke-width="2.6"/>
    <path d="M0 -29v-5" stroke="#c7d0e0" stroke-width="3"/>
    <ellipse cx="0" cy="-34" rx="38" ry="3.2" fill="#d8e0f0" opacity=".4"/>
    <path d="M-36 -34h72" stroke="#e4ebf7" stroke-width="2.4"/>
  </g>
</g>`;

const stepBadge = (x, y, n) => `<g>
  <circle cx="${x}" cy="${y}" r="13" fill="#131829" stroke="#34d1c0" stroke-width="2" filter="url(#hwGlow)"/>
  <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" font-weight="900" fill="#34d1c0" font-family="sans-serif">${n}</text>
</g>`;

const alertTri = (x, y, c = COL.mark) => `<g filter="url(#hwGlow)">
  <path d="M${x} ${y - 12}l8 14h-16Z" fill="${c}" stroke="#1b1f2e" stroke-width="1.2"/>
  <path d="M${x} ${y - 7}v4M${x} ${y}v.5" stroke="#181b26" stroke-width="2"/>
</g>`;

const speedLines = (x, y, n = 5) => Array.from({ length: n }, (_, k) =>
  `<line x1="${x - k * 4}" y1="${y - 54 + k * 12}" x2="${x - 34 - (k % 2) * 18}" y2="${y - 54 + k * 12}" stroke="#fff1cf" stroke-width="${2.6 - k * 0.25}" opacity="${0.85 - k * 0.13}"/>`
).join('');

const dustPuff = (x, y) => [[-16, -3, 5.5], [-6, -7, 7], [6, -6, 6], [16, -2, 4.5]]
  .map(([dx, dy, r]) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="#b7ae9c" opacity=".55"/>`).join('');

const stunStars = (x, y) => `<g fill="${COL.mark}" filter="url(#hwGlow)">
  ${[[-13, 2, 0.9], [0, -7, 1.1], [13, 2, 0.9]].map(([dx, dy, sc]) =>
    `<path transform="translate(${x + dx} ${y + dy}) scale(${sc})" d="M0 -5L1.4 -1.4L5 0L1.4 1.4L0 5L-1.4 1.4L-5 0L-1.4 -1.4Z"/>`).join('')}
</g>`;

/* ---------- 6 頁示意圖 ---------- */
const ART = {
  // 1. 目標：光柱找 6 零件 → 營火無線電呼叫 → 撐 30 秒 → 上直升機
  goal: () => svg(`${backdrop(420, 260, 202)}
    ${stepBadge(64, 30, 1)}${stepBadge(214, 30, 2)}${stepBadge(354, 30, 3)}
    <!-- Step 1: 藍色光柱＋浮空零件＋6 格 HUD -->
    <rect x="44" y="48" width="38" height="154" fill="url(#hwPartBeam)"/>
    <ellipse cx="63" cy="202" rx="22" ry="6" fill="#5fe0ff" opacity=".45" filter="url(#hwGlow)"/>
    <g transform="translate(63 162)">
      <polygon points="0,-16 14,0 0,16 -14,0" fill="#132538" stroke="#5fe0ff" stroke-width="2" filter="url(#hwGlow)"/>
      ${icon('part0', -9, -9, 18, '#9bf0ff')}
    </g>
    <!-- 6 個零件進度小面板 -->
    <rect x="16" y="54" width="96" height="58" rx="10" fill="url(#hwCard)" stroke="#2e3b5c" stroke-width="1.4"/>
    ${[0, 1, 2, 3, 4, 5].map(k => {
      const px = 24 + (k % 3) * 28, py = 62 + (k / 3 | 0) * 24, on = k < 4;
      return `<rect x="${px}" y="${py}" width="22" height="20" rx="5" fill="${on ? '#132a3d' : '#161b2c'}" stroke="${on ? '#5fe0ff' : '#2d344d'}" stroke-width="1.2"/>
        ${icon('part' + k, px + 3, py + 2, 16, on ? COL.part : '#596380')}`;
    }).join('')}
    ${flowArrow(120, 126, 152, 126, '#5fe0ff', { dashed: true, glow: true })}

    <!-- Step 2: 無線電＋營火 -->
    ${radioCamp(220, 202)}
    ${flowArrow(262, 126, 294, 126, '#6fdc8c', { dashed: true, glow: true })}

    <!-- Step 3: 30s 倒數徽章＋直升機 -->
    <rect x="314" y="52" width="76" height="28" rx="14" fill="#173828" stroke="#6fdc8c" stroke-width="1.6"/>
    ${icon('clock', 322, 57, 18, '#9cf0b3')}
    <text x="364" y="71" text-anchor="middle" font-size="14" font-weight="900" fill="#ece6d8" font-family="sans-serif">30s</text>
    ${heli(352, 154, 202)}`),

  // 2. 只能逃：翻過矮牆加速甩掉，殭屍卡在牆後
  run: () => svg(`${backdrop(420, 260, 204)}
    <!-- 沙包矮牆 -->
    ${sandbags(156, 204, 3, 3)}
    <!-- 左：被擋住的盲衝殭屍 -->
    ${figure('rusher', 120, 204, { s: 1.18, run: 0.45 })}
    ${alertTri(124, 114, COL.mark)}
    <!-- 翻越弧線與半透明空中姿態 -->
    <path d="M168 182 Q218 68 292 172" stroke="#5fe0ff" stroke-width="2.5" stroke-dasharray="6 6" fill="none" opacity=".75" filter="url(#hwGlow)"/>
    <g opacity=".42">${figure('player', 206, 146, { s: 0.9, air: true, shadow: false })}</g>
    ${dustPuff(162, 204)}${dustPuff(292, 204)}
    <!-- 右：落地衝刺＋速度線＋手電筒光束 -->
    ${speedLines(300, 198, 5)}
    ${figure('player', 324, 204, { s: 1.18, run: 1, torch: true })}`),

  // 3. 道具：頂部材料箱條 + 三張道具情境卡
  items: () => {
    const card = (x, ico, content) => `<g transform="translate(${x} 54)">
      <rect width="126" height="196" rx="14" fill="url(#hwCard)" stroke="#2c344f" stroke-width="1.4"/>
      <rect x="1" y="150" width="124" height="45" rx="0" fill="#181c2c"/>
      <path d="M2 150h122" stroke="#363f5e" stroke-width="1.5"/>
      <circle cx="63" cy="24" r="16" fill="#23293f" stroke="${COL.gold}" stroke-width="1.6"/>
      ${icon(ico, 52, 13, 22, COL.gold)}
      ${content}
    </g>`;
    return svg(`<rect width="420" height="260" rx="16" fill="url(#hwSky)"/>
      <!-- 頂部：金色材料箱 → 腳下材料條一格 -->
      <g transform="translate(86 12)">
        <rect x="0" y="2" width="28" height="24" rx="5" fill="#d9a528" stroke="#ffe58c" stroke-width="1.5" filter="url(#hwGlow)"/>
        <path d="M0 10h28M14 2v24" stroke="#7d5810" stroke-width="2"/>
        ${flowArrow(38, 14, 70, 14, COL.gold)}
        <rect x="78" y="6" width="166" height="16" rx="8" fill="#171b2b" stroke="#3a4363" stroke-width="1.4"/>
        <rect x="81" y="9" width="102" height="10" rx="5" fill="url(#hwGoldBar)"/>
        ${[1, 2, 3, 4, 5, 6, 7].map(k => `<line x1="${81 + k * 20}" y1="8" x2="${81 + k * 20}" y2="20" stroke="#111522" stroke-width="1.5"/>`).join('')}
      </g>
      <!-- 卡 1：障礙 -->
      ${card(12, 'obstacle', `
        ${figure('player', 24, 150, { s: 0.78 })}
        ${barrier(42, 150, 38)}
        ${figure('rusher', 104, 150, { s: 0.78, flip: true, run: 0.3 })}
        ${alertTri(98, 86, COL.mark)}`)}
      <!-- 卡 2：陷阱 -->
      ${card(147, 'trap', `
        ${trap(46, 152, true)}
        ${figure('vaulter', 46, 150, { s: 0.78, run: 0.1 })}
        ${stunStars(48, 78)}
        ${speedLines(88, 146, 3)}
        ${figure('player', 102, 150, { s: 0.78, run: 1 })}`)}
      <!-- 卡 3：誘餌 -->
      ${card(282, 'bait', `
        ${figure('player', 24, 150, { s: 0.76 })}
        <path d="M36 106 Q68 58 92 140" stroke="#ffe18c" stroke-width="2" stroke-dasharray="4 4" fill="none" opacity=".8"/>
        ${meat(92, 150, true)}
        ${figure('pathfinder', 62, 150, { s: 0.68, run: 0.6 })}`)}`, '0 0 420 260');
  },

  // 4. 屍群會學：頂部發光屍腦條 + 四條進化對應卡（四招對四型）
  evo: () => {
    const rows = [
      { k: 'breaker', y: 66, col: COL.breaker, left: `${barrier(22, 42, 42)}` },
      { k: 'vaulter', y: 126, col: COL.vaulter, left: `<g transform="translate(12 42) scale(.58)">${sandbags(0, 0, 3, 2)}</g><path d="M18 24 Q42 -2 68 20" stroke="#5fe0ff" stroke-width="2.3" stroke-dasharray="4 4" fill="none"/>` },
      { k: 'pathfinder', y: 186, col: COL.pathfinder, left: `<g transform="translate(28 40) scale(.62)">${trap(0, 0)}</g><g transform="translate(56 12)"><rect x="0" y="5" width="24" height="25" rx="3" fill="#464d66" stroke="#252a3a" stroke-width="1.4"/><path d="M5 5V0M12 5V2M19 5V1" stroke="#7d86a3" stroke-width="1.5"/><path d="M4 14l7 4 6 -3" stroke="#1e2230" stroke-width="1.3" fill="none"/></g>` },
      { k: 'rusher', y: 246, col: COL.rusher, left: `<g transform="translate(42 36) scale(.86)">${meat(0, 0, true)}</g>` },
    ];
    return svg(`<rect width="420" height="310" rx="16" fill="url(#hwSky)"/>
      <!-- 頂部：屍腦進度條 -->
      <rect x="16" y="12" width="388" height="42" rx="12" fill="url(#hwCard)" stroke="#3d2c3f" stroke-width="1.5"/>
      <circle cx="42" cy="33" r="14" fill="#2c1c2c" stroke="${COL.brain}" stroke-width="1.5" filter="url(#hwGlow)"/>
      ${icon('brain', 32, 23, 20, COL.brain)}
      <rect x="68" y="26" width="290" height="14" rx="7" fill="#2d1f2d"/>
      <rect x="68" y="26" width="232" height="14" rx="7" fill="url(#hwBrainFill)" filter="url(#hwGlow)"/>
      <text x="378" y="37" text-anchor="middle" font-size="12" font-weight="900" fill="${COL.brain}" font-family="sans-serif">MAX</text>
      <!-- 四條對應卡 -->
      ${rows.map(r => `<g transform="translate(16 ${r.y})">
        <rect width="388" height="52" rx="11" fill="url(#hwCard)" stroke="#2c334c" stroke-width="1.3"/>
        <rect x="0" y="0" width="5" height="52" rx="2.5" fill="${r.col}"/>
        <ellipse cx="304" cy="29" rx="76" ry="22" fill="url(#hwSpot-${r.k})"/>
        ${r.left}
        ${flowArrow(102, 27, 178, 27, r.col, { glow: true })}
        ${figure(r.k, 232, 47, { s: r.k === 'breaker' ? 0.42 : 0.54, flip: true, run: 0.4 })}
        ${figure(r.k, 286, 47, { s: r.k === 'breaker' ? 0.42 : 0.54, flip: true, run: 0.2 })}
        ${figure(r.k, 340, 47, { s: r.k === 'breaker' ? 0.42 : 0.54, flip: true, run: 0.5 })}
      </g>`).join('')}`, '0 0 420 310');
  },

  // 5. 四種殭屍角色立繪（放大主角比例、減少上下留白）
  zombie: k => svg(`<rect width="128" height="128" rx="12" fill="#131726"/>
    <ellipse cx="64" cy="66" rx="54" ry="54" fill="url(#hwSpot-${k})"/>
    <rect x="0" y="111" width="128" height="17" fill="#1a1f31"/>
    <path d="M0 111h128" stroke="#2f3754" stroke-width="1.5"/>
    <circle cx="20" cy="22" r="1.3" fill="${COL[k]}" opacity=".45"/>
    <circle cx="108" cy="34" r="1.6" fill="${COL[k]}" opacity=".38"/>
    <circle cx="98" cy="16" r="1.1" fill="#fff" opacity=".3"/>
    ${k === 'vaulter' ? speedLines(50, 110, 3) : ''}
    ${figure(k, 62, 115, { s: k === 'breaker' ? 0.98 : k === 'vaulter' ? 1.32 : 1.28, run: k === 'vaulter' ? 0.9 : 0.35 })}`, '0 0 128 128'),

  // 6. 操作：電腦鍵盤＋滑鼠、手機橫向實機畫面（收緊邊距讓圖面更飽滿）
  keys: () => {
    const key = (x, y, label, { w = 38, accent = false } = {}) => `<g>
      <rect x="${x}" y="${y + 3}" width="${w}" height="34" rx="7" fill="#0d101b"/>
      <rect x="${x}" y="${y}" width="${w}" height="34" rx="7" fill="url(#hwKey)" stroke="${accent ? COL.gold : '#4b5578'}" stroke-width="1.6"/>
      <text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" font-size="15" font-weight="800" fill="${accent ? '#ffe594' : '#ece6d8'}" font-family="sans-serif">${label}</text>
    </g>`;
    return svg(`<rect width="360" height="126" rx="14" fill="url(#hwSky)"/>
      <!-- WASD -->
      ${key(56, 22, 'W')}${key(14, 62, 'A')}${key(56, 62, 'S')}${key(98, 62, 'D')}
      <!-- 1 2 3 道具鍵 -->
      ${key(154, 24, '1', { accent: true })}${key(198, 24, '2', { accent: true })}${key(242, 24, '3', { accent: true })}
      ${icon('obstacle', 161, 68, 24, COL.gold)}${icon('trap', 205, 68, 24, COL.gold)}${icon('bait', 249, 68, 24, COL.gold)}
      <!-- 滑鼠左鍵點擊 -->
      <g transform="translate(298 14)">
        <rect x="0" y="4" width="46" height="76" rx="23" fill="#0d101b"/>
        <rect x="0" y="0" width="46" height="76" rx="23" fill="url(#hwKey)" stroke="#4b5578" stroke-width="1.6"/>
        <path d="M23 0v32M0 32h46" stroke="#4b5578" stroke-width="1.6"/>
        <path d="M1 23A22 22 0 0 1 22 1V31H1Z" fill="${COL.player}" opacity=".85"/>
        <rect x="20" y="10" width="6" height="13" rx="3" fill="#141826" stroke="#7c87ab" stroke-width="1"/>
        <circle cx="23" cy="96" r="9" fill="none" stroke="#fff" stroke-width="1.5" opacity=".6"/>
        <circle cx="23" cy="96" r="3" fill="#fff" opacity=".8"/>
      </g>`, '0 0 360 126');
  },
  phone: () => svg(`<rect width="360" height="156" rx="14" fill="url(#hwSky)"/>
    <!-- 手機外框 -->
    <rect x="10" y="6" width="340" height="144" rx="22" fill="#0c0f1a" stroke="#535d82" stroke-width="3"/>
    <rect x="24" y="16" width="312" height="124" rx="12" fill="#141928"/>
    <!-- 迷你遊戲場景預覽 -->
    <ellipse cx="182" cy="80" rx="58" ry="32" fill="url(#hwFireGlow)" opacity=".55"/>
    <polygon points="182,78 242,50 242,106" fill="url(#hwFlash)" opacity=".65"/>
    <circle cx="182" cy="78" r="6.5" fill="${COL.player}" stroke="#fff" stroke-width="1.5"/>
    <circle cx="230" cy="66" r="2.4" fill="#a8f5ff"/><circle cx="226" cy="92" r="2.4" fill="#ffe98a"/>
    <!-- 左手浮動虛擬搖桿 -->
    <circle cx="84" cy="94" r="32" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.32)" stroke-width="2"/>
    <circle cx="97" cy="86" r="14" fill="rgba(255,255,255,.45)" stroke="#fff" stroke-width="1.4"/>
    <!-- 右手三顆圓形道具按鈕 -->
    ${[[296, 62, 'trap'], [256, 104, 'obstacle'], [304, 108, 'bait']].map(([x, y, k]) =>
      `<circle cx="${x}" cy="${y}" r="19" fill="rgba(16,20,34,.88)" stroke="rgba(242,203,82,.5)" stroke-width="1.6"/>${icon(k, x - 11, y - 11, 22, COL.gold)}`).join('')}
    <!-- 手機聽筒與底部手勢條 -->
    <rect x="15" y="64" width="3" height="28" rx="1.5" fill="#2c334d"/>
    <rect x="148" y="133" width="64" height="3" rx="1.5" fill="#465070"/>`, '0 0 360 156'),
};

const PAGES = [
  { k: 'goal', art: ART.goal },
  { k: 'run', art: ART.run },
  { k: 'items', art: ART.items },
  { k: 'evo', art: ART.evo },
  { k: 'zombies', art: () => `<div class="hw-zgrid">${['rusher', 'pathfinder', 'breaker', 'vaulter'].map(z =>
      `<div class="hw-z" style="--zc:${COL[z]}">${ART.zombie(z)}<b data-i18n="z.${z}"></b><small data-i18n-html="how.z.${z}"></small></div>`).join('')}</div>` },
  { k: 'ctrl', art: () => `<div class="hw-ctrl"><div><b data-i18n="how.ctrl.pc"></b>${ART.keys()}<small data-i18n-html="how.ctrl.pcKeys"></small></div>
      <div><b data-i18n="how.ctrl.mobile"></b>${ART.phone()}<small data-i18n-html="how.ctrl.mobileKeys"></small></div></div>` },
];
export const HOWTO_PAGES = PAGES.length;

/** 建立所有頁面（在 setLang 之前呼叫，文字由 setLang 填入） */
export function buildHowto(pagesEl, tabsEl, dotsEl) {
  pagesEl.innerHTML = SHARED_DEFS + PAGES.map((p, i) => `<article class="hw-page${p.k === 'zombies' || p.k === 'ctrl' ? ' wide' : ''}" data-k="${i}">
      <div class="hw-art">${p.art()}</div>
      <div class="hw-text"><span class="hw-num">${i + 1} / ${PAGES.length}</span><h3 data-i18n="how.${p.k}.t"></h3><div class="hw-body" data-i18n-html="how.${p.k}.b"></div></div>
    </article>`).join('');
  tabsEl.innerHTML = PAGES.map((p, i) => `<button class="hw-tab" data-k="${i}"><i>${i + 1}</i><span data-i18n="how.${p.k}.t"></span></button>`).join('');
  dotsEl.innerHTML = PAGES.map((_, i) => `<i data-k="${i}"></i>`).join('');
}
