/* 排课引擎：与完整版 server.py 的规则一致，纯前端实现（无后端） */

const PHASES = ["调息热身", "站立序列", "主体高峰", "地面收束", "放松结束"];
const CLOSING = ["0-06", "0-05"];          // 婴儿式 -> 仰卧放松

const CAT_ORDER = { 伸展: 0, 侧展: 1, 后弯: 2, 支撑: 3, 平衡: 4, 扭转: 5, 倒立: 6, 前屈: 7 };
const STANCE_ORDER = { 站姿: 0, 跪姿: 1, 坐姿: 2, 俯卧: 3, 仰卧: 4 };

const FOCUS_PRESETS = {
  "综合": { bias: {} },
  "肩颈": { bias: { 站姿: 1.0, 后弯: 1.2, 扭转: 1.2 } },
  "腰背": { bias: { 后弯: 1.3, 扭转: 1.1 } },
  "髋部": { bias: { 前屈: 1.3, 坐姿: 1.2 } },
  "腿部力量": { bias: { 站姿: 1.3, 平衡: 1.2 } },
  "核心": { bias: { 支撑: 1.4, 平衡: 1.1 } },
  "舒缓放松": { bias: { 前屈: 1.2, 仰卧: 1.3 }, calm: true },
  "后弯进阶": { bias: { 后弯: 1.6 } },
  "倒立平衡": { bias: { 倒立: 1.8, 平衡: 1.3 } },
};

const BILATERAL_KEYS = ["单侧", "单腿", "单臂", "侧角", "三角", "扭转", "侧板", "半月",
  "风吹树", "侧伸展", "侧鸽", "单", "扭脊", "侧斜板", "战士"];

let POSES = new Map();
let LEVELS = [];

function setPoseLibrary(list, levels) {
  POSES = new Map(list.map((p) => [p.id, p]));
  LEVELS = levels || [];
}

function bilateral(p) {
  if (!p) return false;
  return BILATERAL_KEYS.some((k) => p.name.includes(k));
}

function levelName(level) {
  const l = LEVELS.find((x) => x.level === level);
  return l ? l.name : `${level}级`;
}

/* 与 Python round() 一致：.5 取偶 */
function pyRound(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

function bucket(p, maxLevel = 9) {
  const { stance, category, level } = p;
  if (CLOSING.includes(p.id)) return "放松结束";
  if (category === "倒立" || category === "支撑") return "主体高峰";
  if (category === "平衡" && (level >= 4 || maxLevel <= 2)) return "主体高峰";
  if (category === "后弯" && (level >= 3 || maxLevel <= 2)) return "主体高峰";
  if (stance === "站姿") return "站立序列";
  return "地面收束";
}

function phaseOf(poseIdOrPose) {
  const p = typeof poseIdOrPose === "string" ? POSES.get(poseIdOrPose) : poseIdOrPose;
  if (!p) return "地面收束";
  return bucket(p, 9);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick(list, weights, rnd) {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return list[Math.floor(rnd() * list.length)];
  let r = rnd() * total;
  for (let i = 0; i < list.length; i++) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

/** 按级别上限、时长、主题生成一节课的体式序列（不落库，纯草稿） */
function generate({ level, minutes, focus = "综合", seed }) {
  const rnd = mulberry32(seed === undefined || seed === null
    ? Math.floor(Math.random() * 4294967296) : seed);
  const preset = FOCUS_PRESETS[focus] || { bias: {} };
  const calm = !!preset.calm;

  let pool = [...POSES.values()].filter((p) => p.level <= level && !CLOSING.includes(p.id));
  if (calm) pool = pool.filter((p) => p.category !== "倒立" && p.category !== "支撑");

  const targetItems = Math.max(8, Math.min(30, pyRound(minutes * 60 / 120)));

  let share = { 调息热身: 0.15, 站立序列: 0.28, 主体高峰: 0.22, 地面收束: 0.25, 放松结束: 0.10 };
  if (calm) {
    share = { 调息热身: 0.18, 站立序列: 0.15, 主体高峰: 0.07, 地面收束: 0.45, 放松结束: 0.15 };
  }

  const bucketed = Object.fromEntries(PHASES.map((k) => [k, []]));
  for (const p of pool) bucketed[bucket(p, level)].push(p);

  // 热身只取温和、低难度的伸展类
  const warmPool = pool.filter((p) => p.level <= Math.min(level, 2)
    && (p.category === "伸展" || p.category === "侧展")
    && (p.stance === "站姿" || p.stance === "坐姿"));
  if (warmPool.length >= 3) bucketed["调息热身"] = warmPool;

  // 低级别可能没有任何「高峰」类体式，用最高级别的后弯/扭转/平衡兜底
  if (!bucketed["主体高峰"].length) {
    bucketed["主体高峰"] = pool
      .filter((p) => ["后弯", "扭转", "平衡"].includes(p.category))
      .sort((a, b) => b.level - a.level)
      .slice(0, 3);
  }

  const bias = preset.bias || {};
  const picked = Object.fromEntries(PHASES.map((k) => [k, []]));
  const used = new Set();

  const weight = (p, phase) => {
    let w = 1.0;
    w *= bias[p.category] ?? 1.0;
    w *= bias[p.stance] ?? 1.0;
    if (p.level >= level - 1) w *= 1.25;
    if (p.level <= 1) w *= 0.8;
    const same = picked[phase].filter((q) => q.category === p.category).length;
    if (same >= 2) w *= 0.45;   // 同类体式同阶段出现两次以上降权
    return w;
  };

  for (const phase of PHASES) {
    if (phase === "放松结束") continue;
    const cands = bucketed[phase];
    const n = Math.max(1, pyRound(targetItems * share[phase]));
    for (let k = 0; k < n; k++) {
      const fresh = cands.filter((p) => !used.has(p.id));
      if (!fresh.length) break;
      const ch = weightedPick(fresh, fresh.map((p) => weight(p, phase)), rnd);
      used.add(ch.id);
      picked[phase].push(ch);
    }
  }

  // 阶段内排序，保证体位流向自然
  for (const phase of ["站立序列", "地面收束", "主体高峰", "调息热身"]) {
    picked[phase].sort((a, b) =>
      (STANCE_ORDER[a.stance] ?? 9) - (STANCE_ORDER[b.stance] ?? 9)
      || (CAT_ORDER[a.category] ?? 9) - (CAT_ORDER[b.category] ?? 9)
      || a.level - b.level);
  }

  const items = [];
  for (const phase of PHASES) {
    if (phase === "放松结束") {
      for (const pid of CLOSING) {
        const p = POSES.get(pid);
        if (p) items.push({ pose: p, phase });
      }
    } else {
      for (const p of picked[phase]) items.push({ pose: p, phase });
    }
  }

  // 分配时长：seconds 记「单侧时长」，「左右各」按两侧合计
  const totalSec = minutes * 60;
  const n = items.length;
  const nEff = items.reduce((s, it) => s + (bilateral(it.pose) ? 2 : 1), 0);
  const base = Math.min(185, Math.max(40, pyRound(totalSec / nEff / 5) * 5));
  const secs = new Array(n).fill(base);
  const usedSec = () => secs.reduce((s, v, i) =>
    s + v * (bilateral(items[i].pose) ? 2 : 1), 0);

  let k = 0;
  while (usedSec() < totalSec && k < n * 60) {
    const idx = k % n;
    if (secs[idx] < 185) secs[idx] += 5;
    k++;
  }
  k = 0;
  while (usedSec() > totalSec && k < n * 60) {
    const idx = n - 1 - (k % n);
    if (secs[idx] > 40) secs[idx] -= 5;
    k++;
  }

  items.forEach((it, i) => {
    it.seconds = secs[i];
    it.side = bilateral(it.pose) ? "both" : "none";
  });

  const warnings = [];
  const usedTotal = usedSec();
  if (usedTotal < totalSec * 0.88) {
    warnings.push(`体式合计约 ${Math.floor(usedTotal / 60)} 分钟，剩余 `
      + `${Math.floor((totalSec - usedTotal) / 60)} 分钟留给呼吸调整与过渡，也可把个别体式时长调长。`);
  } else if (usedTotal < totalSec - 10) {
    warnings.push(`该级别可选体式已排到较长时长（合计约 ${Math.floor(usedTotal / 60)} 分钟 `
      + `${usedTotal % 60} 秒），比目标少约 ${Math.round((totalSec - usedTotal) / 5) * 5} 秒。`
      + `想更接近目标可放宽级别上限、增加时长或排完后手动微调。`);
  }
  if (usedTotal > totalSec * 1.12) {
    warnings.push(`体式合计约 ${Math.floor(usedTotal / 60)} 分钟，超出目标 ${minutes} 分钟，可删减几式或缩短单式时长。`);
  }
  const missing = PHASES.filter((ph) => ph !== "放松结束" && !picked[ph].length);
  if (missing.length) warnings.push("以下阶段该级别可选体式不足，已自动略过：" + missing.join("、"));

  return {
    name: `${focus}·${levelName(level)}·${minutes}分钟`,
    level, minutes, focus,
    items: items.map((it, i) => ({
      position: i + 1, pose_id: it.pose.id, name: it.pose.name,
      level: it.pose.level, level_name: it.pose.level_name,
      category: it.pose.category, stance: it.pose.stance,
      image: it.pose.image, phase: it.phase,
      seconds: it.seconds, side: it.side, note: "",
    })),
    warnings,
  };
}
