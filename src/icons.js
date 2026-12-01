/* 介面圖示（內嵌 SVG，不用外部檔案）。顏色跟著 CSS 的 color（currentColor）。
 * part0~part5：六個通訊器零件，順序跟 i18n 的 part.0~part.5 一致，也跟場景裡撿到的模型一致。 */
const S = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const ICONS = {
  clock: S('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  brain: S('<path d="M9 4a3 3 0 0 0-3 3v.2A3 3 0 0 0 4 10a3 3 0 0 0 1 2.2A3 3 0 0 0 6 17a3 3 0 0 0 3 3V4zM15 4a3 3 0 0 1 3 3v.2A3 3 0 0 1 20 10a3 3 0 0 1-1 2.2A3 3 0 0 1 18 17a3 3 0 0 1-3 3V4z"/><path d="M9 9h1.5M15 13h-1.5M9 15h1.5"/>'),
  // 道具（多色風格化低面數圖示，與 3D 模型及示意圖一致）
  obstacle: S(
    // A 字型鐵腳架＋頂端警示燈
    '<path d="M5.5 7L3.5 21M18.5 7L20.5 21M7 7l1.2 14M17 7l-1.2 14" stroke="#6c768c" stroke-width="1.9"/>'
    + '<circle cx="18.2" cy="4.2" r="2" fill="#ffd24d" stroke="#d9771c" stroke-width="1"/>'
    // 上層橘白斜紋橫板
    + '<rect x="2.2" y="7.5" width="19.6" height="5.2" rx="1" fill="#f2efe6" stroke="#2c3242" stroke-width="1.2"/>'
    + '<path d="M5.5 7.9l-2.3 4.4h2.5l2.3-4.4zM11 7.9l-2.3 4.4h2.5l2.3-4.4zM16.5 7.9l-2.3 4.4h2.5l2.3-4.4z" fill="#eb6a1e" stroke="none"/>'
    // 下層橘白斜紋橫板
    + '<rect x="3" y="14.5" width="18" height="3.8" rx="0.8" fill="#e6e2d8" stroke="#2c3242" stroke-width="1.1"/>'
    + '<path d="M6.2 14.9l-1.8 3h2.3l1.8-3zM11.4 14.9l-1.8 3h2.3l1.8-3zM16.6 14.9l-1.8 3h2.3l1.8-3z" fill="#eb6a1e" stroke="none"/>'
  ),
  trap: S(
    // 底座圓盤與側面彈簧桿
    '<ellipse cx="12" cy="15.5" rx="9" ry="5.2" fill="#5e3c1f" stroke="#2d1d10" stroke-width="1.3"/>'
    + '<path d="M2 15.5h2.2M19.8 15.5H22" stroke="#9ea7ba" stroke-width="2"/>'
    // 中央金色踏板
    + '<ellipse cx="12" cy="15.5" rx="3.4" ry="2" fill="#e8a138" stroke="#8a5614" stroke-width="1.1"/>'
    // 金屬鋸齒夾爪（左右立體齒列）
    + '<path d="M4.2 14.2L5.6 9.5l2 3.2 2-4.2 2.4 3.8 2.4-3.8 2 4.2 2-3.2 1.4 4.7" fill="none" stroke="#dce2ee" stroke-width="1.9"/>'
    + '<path d="M5 17.6l1.8-2.3 2.2 2.5 3-2.6 3 2.6 2.2-2.5 1.8 2.3" fill="none" stroke="#b6bfd0" stroke-width="1.6"/>'
  ),
  bait: S(
    // 左下露出來的白色大骨頭（含雙關節圓頭）
    '<path d="M9.5 14.5L5.2 18.8" stroke="#f4eee0" stroke-width="3.2"/>'
    + '<circle cx="3.8" cy="18.2" r="2.1" fill="#f4eee0" stroke="#bdb29c" stroke-width="1"/>'
    + '<circle cx="5.8" cy="20.2" r="2.1" fill="#f4eee0" stroke="#bdb29c" stroke-width="1"/>'
    // 飽滿多汁的紅肉本體＋陰影切面
    + '<path d="M15.8 4.2c3.2 0 5.5 2.4 5.5 5.4 0 4-3.8 7.6-8.4 7.6-3.1 0-5.4-1.8-5.4-4.6 0-4.2 4-8.4 8.3-8.4z" fill="#c93e2e" stroke="#6e1d15" stroke-width="1.3"/>'
    + '<path d="M19.8 7.5c.6 1.8-.3 4.4-2.5 6.3-2.1 1.8-4.7 2.4-6.9 1.7 1.3 1.1 3 1.5 4.9 1.2 3.7-.5 6.4-3.8 5.9-7.1-.1-.8-.6-1.5-1.4-2.1z" fill="#99281d" stroke="none"/>'
    // 油花與骨頭斷面高光
    + '<ellipse cx="15.5" cy="9.4" rx="2.7" ry="1.8" transform="rotate(-24 15.5 9.4)" fill="#f2b29b" stroke="none"/>'
    + '<circle cx="15.6" cy="9.3" r="0.95" fill="#f7f2e6" stroke="none"/>'
  ),
  // 六個通訊器零件
  part0: S('<path d="M12 21V8M8 21h8"/><circle cx="12" cy="6" r="2"/><path d="M7.5 3.5a6 6 0 0 0 0 5M16.5 3.5a6 6 0 0 1 0 5"/>'),     // 天線
  part1: S('<rect x="4" y="7" width="15" height="10" rx="2"/><path d="M19 10.5h2v3h-2M8 12h4M10 10v4"/>'),                           // 電池
  part2: S('<rect x="5" y="5" width="14" height="14" rx="1.5"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),   // 電路板
  part3: S('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),                         // 喇叭
  part4: S('<path d="M6 3h4l1.5 5-2.5 1.5a11 11 0 0 0 5.5 5.5l1.5-2.5 5 1.5v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z"/>'),       // 話筒
  part5: S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 4v3M4 12h2M18 12h2M6.3 6.3l1.4 1.4M17.7 6.3l-1.4 1.4"/>'),   // 調頻旋鈕
  // 音效開關與暫停
  soundOn: S('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'),
  soundOff: S('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M23 9l-6 6M17 9l6 6"/>'),
  pause: S('<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>'),
};
