/* 引擎自检：node tests/engine-check.mjs
   校验纯前端排课引擎在各级别 / 时长 / 主题下的硬约束（不比对随机结果，只查规则）。 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const ctx = vm.createContext({ console, Math, Date, JSON });
for (const f of ["data/poses.js", "engine.js"]) {
  vm.runInContext(readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
}

const run = (code) => vm.runInContext(code, ctx);
run("setPoseLibrary(POSES_LIB.poses, POSES_LIB.meta.levels)");

const PHASES = ["调息热身", "站立序列", "主体高峰", "地面收束", "放松结束"];
const fails = [];

function check(level, minutes, focus, seed) {
  const draft = run(
    `JSON.stringify(generate({level:${level}, minutes:${minutes}, focus:${JSON.stringify(focus)}, seed:${seed}}))`
  );
  const d = JSON.parse(draft);
  const items = d.items;
  const tag = `L${level}/${minutes}min/${focus}/seed${seed}`;

  const total = items.reduce((s, it) => s + it.seconds * (it.side === "both" ? 2 : 1), 0);
  // 允许 ±10 秒的 5 秒档取整差；级别太低、库里体式不够时可排不满，但必须给出提示
  if (Math.abs(total - minutes * 60) > 10) {
    const capacity = items.reduce(
      (s, it) => s + 185 * (it.side === "both" ? 2 : 1), 0);
    if (!(d.warnings.length && total <= minutes * 60 && capacity < minutes * 60)) {
      fails.push(`${tag}: 合计 ${total} 秒 偏离 ${minutes * 60} 超过 10 秒`);
    }
  }

  if (!items.length) fails.push(`${tag}: 没有体式`);
  if (items.length > 30) fails.push(`${tag}: 体式 ${items.length} 个 > 30`);

  for (const it of items) {
    if (it.seconds < 40 || it.seconds > 185) fails.push(`${tag}: ${it.pose_id} 时长 ${it.seconds} 越界`);
    if (it.seconds % 5 !== 0) fails.push(`${tag}: ${it.pose_id} 时长 ${it.seconds} 非 5 的倍数`);
    if (!PHASES.includes(it.phase)) fails.push(`${tag}: ${it.pose_id} 阶段异常 ${it.phase}`);
  }

  // 阶段顺序必须按 PHASES 单调前进
  const seqPhases = [];
  for (const it of items) if (seqPhases[seqPhases.length - 1] !== it.phase) seqPhases.push(it.phase);
  const idx = seqPhases.map((p) => PHASES.indexOf(p));
  for (let i = 1; i < idx.length; i++) {
    if (idx[i] < idx[i - 1]) fails.push(`${tag}: 阶段顺序乱了 ${seqPhases.join("→")}`);
  }

  // 收尾固定 婴儿式 -> 仰卧放松
  const tail = items.slice(-2).map((it) => it.pose_id);
  if (tail.join(",") !== "0-06,0-05") fails.push(`${tag}: 收尾是 ${tail.join(",")}`);

  // 不重复（收尾两式除外）
  const body = items.slice(0, -2).map((it) => it.pose_id);
  if (new Set(body).size !== body.length) fails.push(`${tag}: 体式重复`);

  // 不超出级别上限
  for (const it of items) if (it.level > level) fails.push(`${tag}: ${it.pose_id} 超出级别上限`);

  // 舒缓放松不含倒立 / 支撑
  if (focus === "舒缓放松") {
    for (const it of items) {
      if (it.category === "倒立" || it.category === "支撑") {
        fails.push(`${tag}: 舒缓课混入 ${it.category} ${it.pose_id}`);
      }
    }
  }
  return items.length;
}

let n = 0;
for (let level = 0; level <= 9; level++) {
  for (const minutes of [30, 45, 60, 75, 90]) {
    for (const focus of ["综合", "舒缓放松", "倒立平衡"]) {
      for (const seed of [1, 7, 42]) {
        n += check(level, minutes, focus, seed);
      }
    }
  }
}

if (fails.length) {
  console.log(`✗ ${fails.length} 项不符合：`);
  for (const f of fails.slice(0, 30)) console.log("  - " + f);
  process.exit(1);
}
console.log(`✓ 全部通过（450 组组合，共校验 ${n} 个体式条目）`);
