'use strict';

// 畫伺服器的櫻花樹。圖裡不放文字（避免字型問題），數字都寫在 embed 裡。
// 樹的形狀用伺服器 ID 當亂數種子，所以每個伺服器都有一棵自己的、每天長得一樣的樹；
// 花的位置用「伺服器 ID＋日期」當種子，同一天看幾次都一樣。

const { createCanvas } = require('@napi-rs/canvas');

const W = 900;
const H = 560;
const GROUND_Y = 488;

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 各階段的樹：主幹長度、分岔層數、主幹粗細
const SHAPES = [
  null, // 0 種子
  null, // 1 發芽
  { trunk: 62, depth: 4, width: 7 }, // 2 幼苗
  { trunk: 84, depth: 5, width: 11 }, // 3 小樹
  { trunk: 100, depth: 6, width: 15 }, // 4 櫻花樹
  { trunk: 112, depth: 7, width: 19 }, // 5 大櫻花樹
  { trunk: 120, depth: 7, width: 23 }, // 6 百年櫻
  { trunk: 116, depth: 8, width: 27 }, // 7 千年櫻
];

function drawBackground(ctx, night) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  if (night) {
    sky.addColorStop(0, '#1d2340');
    sky.addColorStop(1, '#4a3f6b');
  } else {
    sky.addColorStop(0, '#dff1ff');
    sky.addColorStop(1, '#fff0f5');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (night) {
    const rnd = mulberry32(7);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 70; i++) {
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * GROUND_Y * 0.8, rnd() * 1.4 + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff6d5';
    ctx.beginPath();
    ctx.arc(760, 90, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // 草地小丘
  const hill = ctx.createLinearGradient(0, GROUND_Y - 40, 0, H);
  hill.addColorStop(0, night ? '#3d5a3a' : '#b9e08f');
  hill.addColorStop(1, night ? '#2a3f29' : '#8cc66a');
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, GROUND_Y + 18);
  ctx.quadraticCurveTo(W / 2, GROUND_Y - 46, W, GROUND_Y + 18);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function branch(ctx, x, y, len, angle, width, depth, maxDepth, rnd, out) {
  const x2 = x + Math.cos(angle) * len;
  const y2 = y + Math.sin(angle) * len;
  const bend = (rnd() - 0.5) * len * 0.25;
  const cx = (x + x2) / 2 + Math.cos(angle + Math.PI / 2) * bend;
  const cy = (y + y2) / 2 + Math.sin(angle + Math.PI / 2) * bend;
  ctx.lineWidth = Math.max(1, width);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();

  if (depth >= maxDepth - 2) out.push([x2, y2, depth]);
  if (depth >= maxDepth) return;

  const kids = depth === 0 ? 2 : rnd() < 0.32 ? 3 : 2;
  for (let i = 0; i < kids; i++) {
    const spread = 0.32 + rnd() * 0.34;
    let a = angle + (i - (kids - 1) / 2) * spread * 1.6 + (rnd() - 0.5) * 0.25;
    a = Math.min(-0.25, Math.max(-Math.PI + 0.25, a)); // 不要往地下長
    branch(ctx, x2, y2, len * (0.7 + rnd() * 0.1), a, width * 0.66, depth + 1, maxDepth, rnd, out);
  }
}

function drawBlossom(ctx, x, y, r, rnd) {
  const pinks = ['#ffd1e1', '#ffb7cf', '#f8a5c2', '#ffe4ee', '#f78fb3'];
  ctx.fillStyle = pinks[Math.floor(rnd() * pinks.length)];
  const rot = rnd() * Math.PI;
  for (let p = 0; p < 5; p++) {
    const a = rot + (p * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.55, r * 0.38, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e75480';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

function drawFallingPetals(ctx, count, rnd) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,183,207,0.9)' : 'rgba(255,214,228,0.9)';
    ctx.beginPath();
    ctx.ellipse(rnd() * W, 60 + rnd() * (GROUND_Y - 30), 4.5, 2.6, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * @param {object} o
 * @param {string} o.guildId
 * @param {string} o.day        YYYY-MM-DD（台灣時間）
 * @param {number} o.stage      0–7
 * @param {number} o.people     今天來過的人數
 * @param {number} o.bloom      0–4：沒花／含苞／五分開／滿開／花吹雪
 * @param {boolean} [o.night]
 * @returns {Buffer} PNG
 */
function renderTree({ guildId, day, stage, people, bloom, night = false }) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, night);

  const baseX = W / 2;
  const baseY = GROUND_Y - 6;
  const flowerRnd = mulberry32(hashString(`${guildId}:${day}`));

  if (stage <= 1) {
    // 種子／發芽：小土堆
    ctx.fillStyle = '#8a6248';
    ctx.beginPath();
    ctx.ellipse(baseX, baseY + 4, 46, 14, 0, Math.PI, 0);
    ctx.fill();
    if (stage === 0) {
      ctx.fillStyle = '#6b4226';
      ctx.beginPath();
      ctx.ellipse(baseX, baseY - 9, 9, 6, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#5b9a3c';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(baseX, baseY - 4);
      ctx.quadraticCurveTo(baseX - 4, baseY - 30, baseX + 2, baseY - 52);
      ctx.stroke();
      ctx.fillStyle = '#7cc45a';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(baseX + dir * 16, baseY - 50, 16, 7, dir * -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 有人來過：周圍飄幾片花瓣
    if (people > 0) drawFallingPetals(ctx, Math.min(24, people * 3), flowerRnd);
    return canvas.toBuffer('image/png');
  }

  const shape = SHAPES[Math.min(stage, SHAPES.length - 1)];
  const treeRnd = mulberry32(hashString(guildId));
  const spots = [];
  ctx.strokeStyle = night ? '#4a3328' : '#6b4a3a';
  ctx.lineCap = 'round';
  branch(ctx, baseX, baseY, shape.trunk, -Math.PI / 2 + (treeRnd() - 0.5) * 0.12, shape.width, 0, shape.depth, treeRnd, spots);

  // 年輕的樹先長一點葉子
  if (stage <= 3) {
    ctx.fillStyle = night ? 'rgba(96,150,80,0.85)' : 'rgba(124,196,90,0.9)';
    for (const [x, y] of spots) {
      if (flowerRnd() < 0.6) {
        ctx.beginPath();
        ctx.ellipse(x + (flowerRnd() - 0.5) * 10, y + (flowerRnd() - 0.5) * 10, 7, 4, flowerRnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 花：每個來過的人開好幾朵，有上限
  const perPerson = [0, 2, 4, 6, 8][bloom] || 0;
  const maxFlowers = Math.min(spots.length * 4, 420);
  const flowers = Math.min(maxFlowers, people * perPerson);
  const r = stage >= 5 ? 8 : 7;
  for (let i = 0; i < flowers; i++) {
    const [x, y] = spots[Math.floor(flowerRnd() * spots.length)];
    drawBlossom(ctx, x + (flowerRnd() - 0.5) * 26, y + (flowerRnd() - 0.5) * 22, r * (0.8 + flowerRnd() * 0.5), flowerRnd);
  }

  // 地上落花
  const fallen = Math.min(60, Math.floor(flowers / 5));
  for (let i = 0; i < fallen; i++) {
    ctx.fillStyle = 'rgba(255,183,207,0.85)';
    ctx.beginPath();
    ctx.ellipse(baseX + (flowerRnd() - 0.5) * 360, GROUND_Y - 8 + flowerRnd() * 30, 4, 2.3, flowerRnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  if (bloom >= 3) drawFallingPetals(ctx, bloom === 4 ? 70 : 30, flowerRnd);
  return canvas.toBuffer('image/png');
}

module.exports = { renderTree };
