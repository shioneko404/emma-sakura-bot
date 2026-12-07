'use strict';

// 櫻花樹的資料：每個伺服器一棵。
// - today：今天說過話的成員 ID（只用來去重複、算人數，每天換日就清空）
// - history：最近 30 天每天的人數
// - growth：樹齡（「至少 2 個人來過」的天數）；連續 3 天以上冷清會慢慢倒退，但不會掉階段
// 時間一律用台灣時間（UTC+8）。

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'sakura.json');
const HISTORY_DAYS = 30;
const HEALTHY_MIN = 2;
const RECORD_MIN = 3; // 紀錄至少要 3 人以上才值得慶祝

const STAGES = [
  { min: 0, name: '種子', emoji: '🌰' },
  { min: 1, name: '發芽', emoji: '🌱' },
  { min: 4, name: '幼苗', emoji: '🌿' },
  { min: 10, name: '小樹', emoji: '🪴' },
  { min: 21, name: '櫻花樹', emoji: '🌳' },
  { min: 45, name: '大櫻花樹', emoji: '🌸' },
  { min: 100, name: '百年櫻', emoji: '🌸' },
  { min: 365, name: '千年櫻', emoji: '✨' },
];
const BLOOMS = ['還沒有花', '含苞待放', '五分開', '滿開', '花吹雪'];

function twNow() {
  return new Date(Date.now() + 8 * 3600e3);
}
function twDay() {
  return twNow().toISOString().slice(0, 10);
}
function twHour() {
  return twNow().getUTCHours();
}
function isEmmaBirthday(day) {
  return day.slice(5) === '03-05';
}
function shortDate(day) {
  const [, m, d] = day.split('-');
  return `${Number(m)}/${Number(d)}`;
}

function stageIndex(growth) {
  let i = 0;
  while (i + 1 < STAGES.length && growth >= STAGES[i + 1].min) i++;
  return i;
}

// --- 存檔 ---------------------------------------------------------------------
let all = {};
try {
  all = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  all = {};
}
let dirty = false;
const todaySets = new Map(); // guildId -> Set（記憶體裡的快速查詢）

function flush() {
  if (!dirty) return;
  dirty = false;
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(all));
  fs.renameSync(`${FILE}.tmp`, FILE);
}
setInterval(flush, 5000).unref();

function guildState(guildId) {
  if (!all[guildId]) {
    all[guildId] = {
      day: twDay(),
      today: [],
      history: [],
      growth: 0,
      quiet: 0,
      streak: 0,
      record: { n: 0, d: '' },
      recordDay: '',
      pending: null,
    };
    dirty = true;
  }
  return all[guildId];
}

function todaySet(guildId) {
  const g = guildState(guildId);
  let s = todaySets.get(guildId);
  if (!s || s.day !== g.day) {
    s = new Set(g.today);
    s.day = g.day;
    todaySets.set(guildId, s);
  }
  return s;
}

// 平常的熱鬧程度：最近 14 個「有開花」的日子的平均人數
function normalPeople(g) {
  const days = g.history.slice(-14).filter((h) => h.n >= HEALTHY_MIN);
  if (!days.length) return null;
  return days.reduce((a, h) => a + h.n, 0) / days.length;
}

function bloomOf(n, normal, day, isRecord) {
  if (isEmmaBirthday(day)) return 4;
  if (n === 0) return 0;
  if (isRecord) return 4;
  const ratio = n / Math.max(normal ?? n, HEALTHY_MIN);
  if (ratio >= 1.5) return 4;
  if (ratio >= 1.0) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

// --- 對外 ---------------------------------------------------------------------

// 換日結算。回傳 null（還沒換日）或結算結果；結果也會存成 pending，等早上再發日記。
function rollover(guildId) {
  const g = guildState(guildId);
  const today = twDay();
  if (g.day === today) return null;

  const day = g.day;
  const n = g.today.length;
  const normal = normalPeople(g);
  const before = stageIndex(g.growth);
  const isRecord = n > g.record.n && n >= RECORD_MIN;

  g.history.push({ d: day, n });
  if (g.history.length > HISTORY_DAYS) g.history.splice(0, g.history.length - HISTORY_DAYS);

  let wilted = false;
  if (n >= HEALTHY_MIN) {
    g.growth += 1;
    g.streak += 1;
    g.quiet = 0;
  } else {
    g.streak = 0;
    g.quiet += 1;
    if (g.quiet >= 3) g.growth = Math.max(STAGES[stageIndex(g.growth)].min, g.growth - 1);
    wilted = g.quiet === 3;
  }
  if (n > g.record.n) g.record = { n, d: day };

  g.today = [];
  g.day = today;
  todaySets.delete(guildId);

  const after = stageIndex(g.growth);
  g.pending = {
    day,
    n,
    bloom: bloomOf(n, normal, day, isRecord),
    isRecord,
    grew: after > before,
    stage: after,
    growth: g.growth,
    streak: g.streak,
    healthy: n >= HEALTHY_MIN,
    wilted,
  };
  dirty = true;
  return g.pending;
}

function takePending(guildId) {
  const g = guildState(guildId);
  const p = g.pending;
  if (p) {
    g.pending = null;
    dirty = true;
  }
  return p;
}

// 有人說話。回傳 { first, people, newRecord }
function touch(guildId, userId) {
  const g = guildState(guildId);
  const s = todaySet(guildId);
  if (s.has(userId)) return { first: false, people: s.size, newRecord: false };
  s.add(userId);
  g.today.push(userId);
  dirty = true;
  const people = g.today.length;
  let newRecord = false;
  if (people > g.record.n && people >= RECORD_MIN && g.record.n >= RECORD_MIN && g.recordDay !== g.day) {
    g.recordDay = g.day;
    newRecord = true;
  }
  return { first: true, people, newRecord };
}

function status(guildId) {
  const g = guildState(guildId);
  const people = g.today.length;
  const isRecord = people > g.record.n && people >= RECORD_MIN;
  const si = stageIndex(g.growth);
  const next = STAGES[si + 1] || null;
  const last = g.history[g.history.length - 1];
  return {
    day: g.day,
    people,
    bloom: bloomOf(people, normalPeople(g), g.day, isRecord),
    stage: si,
    growth: g.growth,
    streak: g.streak,
    quiet: g.quiet,
    record: people > g.record.n ? { n: people, d: g.day } : g.record,
    yesterday: last ? last.n : null,
    next,
  };
}

function guildIds() {
  return Object.keys(all);
}

module.exports = {
  STAGES,
  BLOOMS,
  HEALTHY_MIN,
  twDay,
  twHour,
  shortDate,
  isEmmaBirthday,
  rollover,
  takePending,
  touch,
  status,
  guildIds,
  flush,
};
