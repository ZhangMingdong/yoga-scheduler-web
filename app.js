/* 瑜伽排课系统 · 静态版前端（无后端：数据靠下载 / 上传 JSON 文件） */

const SIDE_LABEL = { none: "单侧/正中", both: "左右各", left: "左侧", right: "右侧" };
const DRAFT_KEY = "yoga.static.draft";
const SPLIT_KEY = "yoga.static.splitSides";
const FORMAT = "yoga-scheduler";

const state = {
  poses: [],
  poseMap: new Map(),
  filters: { level: 9, cat: "", stance: "", q: "" },
  splitSides: localStorage.getItem(SPLIT_KEY) !== "0",
  seq: { name: "", level: 3, minutes: 60, focus: "综合", note: "", items: [] },
};

const $ = (id) => document.getElementById(id);
const imgUrl = (p) => `data/${p}`;

function toast(msg, ms = 1900) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), ms);
}

/* ---------------- 初始化 ---------------- */
function init() {
  if (typeof POSES_LIB === "undefined") {
    document.body.innerHTML = '<pre style="padding:30px">体式数据没加载到：data/poses.js 缺失或损坏。</pre>';
    return;
  }
  state.poses = POSES_LIB.poses;
  state.poseMap = new Map(state.poses.map((p) => [p.id, p]));
  setPoseLibrary(state.poses, POSES_LIB.meta.levels);

  const levels = POSES_LIB.meta.levels;
  $("levelSel").innerHTML = levels.filter((l) => l.level >= 1)
    .map((l) => `<option value="${l.level}" ${l.level === 3 ? "selected" : ""}>${l.name}</option>`)
    .join("");
  $("focusSel").innerHTML = Object.keys(FOCUS_PRESETS)
    .map((f) => `<option value="${f}">${f}</option>`).join("");

  const cats = {}, stances = {};
  for (const p of state.poses) {
    cats[p.category] = (cats[p.category] || 0) + 1;
    stances[p.stance] = (stances[p.stance] || 0) + 1;
  }
  $("catSel").innerHTML = '<option value="">全部类别</option>'
    + Object.entries(cats).map(([k, v]) => `<option value="${k}">${k}（${v}）</option>`).join("");
  $("stanceSel").innerHTML = '<option value="">全部体态</option>'
    + Object.entries(stances).map(([k, v]) => `<option value="${k}">${k}（${v}）</option>`).join("");

  $("levelChips").innerHTML = '<button class="chip on" data-lv="9">全部</button>'
    + levels.map((l) => `<button class="chip" data-lv="${l.level}">${l.name}${l.count}</button>`).join("");

  bindEvents();
  syncSplitBtn();
  renderLibrary();
  restoreDraft();
  renderSeq();
}

function bindEvents() {
  $("levelChips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    state.filters.level = Number(b.dataset.lv);
    [...$("levelChips").children].forEach((c) => c.classList.toggle("on", c === b));
    renderLibrary();
  });
  $("search").addEventListener("input", (e) => {
    state.filters.q = e.target.value.trim();
    renderLibrary();
  });
  $("catSel").addEventListener("change", (e) => { state.filters.cat = e.target.value; renderLibrary(); });
  $("stanceSel").addEventListener("change", (e) => { state.filters.stance = e.target.value; renderLibrary(); });

  $("btnGen").addEventListener("click", doGenerate);
  $("btnDownload").addEventListener("click", downloadCourse);
  $("btnOpen").addEventListener("click", () => $("fileInput").click());
  $("fileInput").addEventListener("change", openCourseFile);
  $("btnPrint").addEventListener("click", doPrint);
  $("btnCsv").addEventListener("click", exportCsv);
  $("btnSplit").addEventListener("click", toggleSplit);
  $("btnDoPrint").addEventListener("click", () => window.print());
  $("btnExitPrint").addEventListener("click", exitPrint);
  $("btnClear").addEventListener("click", () => {
    if (!state.seq.items.length) return;
    if (!confirm("清空当前编排？")) return;
    state.seq.items = [];
    renderSeq();
    touch();
  });
  ["seqName", "levelSel", "minSel", "focusSel", "seqNote"].forEach((id) => {
    $(id).addEventListener("change", syncHead);
    $(id).addEventListener("input", syncHead);
  });
  window.addEventListener("beforeunload", () => saveDraft());
}

function syncHead() {
  state.seq.name = $("seqName").value;
  state.seq.level = Number($("levelSel").value);
  state.seq.minutes = Number($("minSel").value);
  state.seq.focus = $("focusSel").value;
  state.seq.note = $("seqNote").value;
  touch();
}

/* ---------------- 体式库 ---------------- */
function renderLibrary() {
  const f = state.filters;
  const list = state.poses.filter((p) =>
    p.level <= f.level
    && (!f.cat || p.category === f.cat)
    && (!f.stance || p.stance === f.stance)
    && (!f.q || p.name.includes(f.q) || p.id.includes(f.q)));

  $("libCount").textContent = `${list.length} 式`;
  $("poseGrid").innerHTML = list.map((p) => `
    <div class="pose-card" draggable="true" data-pose="${p.id}">
      <span class="badge">${p.level_name}</span>
      <button class="add" title="加入课程" data-add="${p.id}">+</button>
      <img class="thumb" src="${imgUrl(p.image)}" alt="${p.name}" loading="lazy" />
      <div class="pname">${p.name}</div>
      <div class="pmeta">${p.id} · ${p.category}</div>
    </div>`).join("");

  $("poseGrid").querySelectorAll(".pose-card").forEach((card) => {
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/pose-id", card.dataset.pose);
      e.dataTransfer.effectAllowed = "copy";
    });
    card.querySelector("[data-add]").addEventListener("click", (e) => {
      e.stopPropagation();
      addPose(card.dataset.pose);
    });
  });
}

function addPose(poseId) {
  if (!state.poseMap.has(poseId)) return;
  state.seq.items.push(...newItem(poseId));
  renderSeq();
  touch();
  const el = $("seqList").lastElementChild;
  if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/* ---------------- 左右拆行 ---------------- */
function splitItem(it) {
  if (it.side !== "both") return [it];
  return [{ ...it, side: "left" }, { ...it, side: "right" }];
}

function expandAll(items) {
  return items.flatMap(splitItem);
}

function mergeAll(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i], nx = items[i + 1];
    if (it.side === "left" && nx && nx.side === "right" && nx.pose_id === it.pose_id) {
      out.push({ ...it, side: "both" });
      i++;
    } else out.push(it);
  }
  return out;
}

function newItem(poseId, seconds = 60) {
  const p = state.poseMap.get(poseId);
  const base = {
    pose_id: poseId,
    seconds,
    side: bilateral(p) ? "both" : "none",
    phase: phaseOf(p),
    note: "",
  };
  return state.splitSides ? splitItem(base) : [base];
}

function toggleSplit() {
  state.splitSides = !state.splitSides;
  localStorage.setItem(SPLIT_KEY, state.splitSides ? "1" : "0");
  state.seq.items = state.splitSides ? expandAll(state.seq.items) : mergeAll(state.seq.items);
  syncSplitBtn();
  renderSeq();
  touch();
  toast(state.splitSides ? "已把「左右各」拆成左右两行计时" : "已合并回「左右各」单行");
}

function syncSplitBtn() {
  const b = $("btnSplit");
  b.classList.toggle("on", state.splitSides);
  b.textContent = state.splitSides ? "左右拆行 ✓" : "左右拆行";
}

/* ---------------- 编排表 ---------------- */
function renderSeq() {
  const wrap = $("seqList");
  if (!state.seq.items.length) {
    wrap.innerHTML = '<div class="empty">从左侧拖入体式，或点「智能生成」先出一版草稿</div>';
    updateStats();
    return;
  }
  let html = "";
  let lastPhase = null;
  state.seq.items.forEach((it, i) => {
    const p = state.poseMap.get(it.pose_id) || {};
    const ph = it.phase || phaseOf(p);
    if (ph !== lastPhase) {
      html += `<div class="phase-head">${ph}</div>`;
      lastPhase = ph;
    }
    html += `
      <div class="item" draggable="true" data-i="${i}">
        <div class="idx">${i + 1}</div>
        <img src="${imgUrl(p.image || "")}" alt="" loading="lazy" />
        <div class="info">
          <div class="title">${p.name || it.pose_id}</div>
          <div class="meta">${p.id} · ${p.level_name || ""} · ${p.category || ""} · ${p.stance || ""}</div>
        </div>
        <input class="sec" type="number" min="10" max="600" step="5" value="${it.seconds}" data-sec="${i}" />
        <select class="side" data-side="${i}">
          ${Object.entries(SIDE_LABEL).map(([k, v]) =>
    `<option value="${k}" ${it.side === k ? "selected" : ""}>${v}</option>`).join("")}
        </select>
        <div class="ops">
          <button data-up="${i}" title="上移">↑</button>
          <button data-down="${i}" title="下移">↓</button>
          <button data-del="${i}" title="删除">×</button>
        </div>
      </div>`;
  });
  wrap.innerHTML = html;

  wrap.querySelectorAll("[data-sec]").forEach((el) =>
    el.addEventListener("change", (e) => {
      const i = Number(el.dataset.sec);
      state.seq.items[i].seconds = Math.max(10, Number(e.target.value) || 60);
      updateStats();
      touch();
    }));
  wrap.querySelectorAll("[data-side]").forEach((el) =>
    el.addEventListener("change", (e) => {
      state.seq.items[Number(el.dataset.side)].side = e.target.value;
      updateStats();
      touch();
    }));
  wrap.querySelectorAll("[data-del]").forEach((el) =>
    el.addEventListener("click", () => {
      state.seq.items.splice(Number(el.dataset.del), 1);
      renderSeq();
      touch();
    }));
  wrap.querySelectorAll("[data-up]").forEach((el) =>
    el.addEventListener("click", () => move(Number(el.dataset.up), -1)));
  wrap.querySelectorAll("[data-down]").forEach((el) =>
    el.addEventListener("click", () => move(Number(el.dataset.down), 1)));

  // 列表内拖拽排序
  let dragFrom = null;
  wrap.querySelectorAll(".item").forEach((row) => {
    row.addEventListener("dragstart", (e) => {
      dragFrom = Number(row.dataset.i);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(dragFrom));
    });
    row.addEventListener("dragover", (e) => { e.preventDefault(); row.classList.add("drag-over"); });
    row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("drag-over");
      const to = Number(row.dataset.i);
      const fromLib = e.dataTransfer.getData("text/pose-id");
      if (fromLib) {
        state.seq.items.splice(to, 0, ...newItem(fromLib));
        renderSeq();
        touch();
        return;
      }
      if (dragFrom === null || dragFrom === to) return;
      const [moved] = state.seq.items.splice(dragFrom, 1);
      state.seq.items.splice(to, 0, moved);
      dragFrom = null;
      renderSeq();
      touch();
    });
  });

  wrap.ondragover = (e) => e.preventDefault();
  wrap.ondrop = (e) => {
    const pid = e.dataTransfer.getData("text/pose-id");
    if (pid && !e.target.closest(".item")) {
      state.seq.items.push(...newItem(pid));
      renderSeq();
      touch();
    }
  };
  updateStats();
}

function move(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= state.seq.items.length) return;
  const items = state.seq.items;
  [items[i], items[j]] = [items[j], items[i]];
  renderSeq();
  touch();
}

function updateStats() {
  const items = state.seq.items;
  const total = totalSeconds(items);
  $("statCount").textContent = `${items.length} 式`;
  $("statTime").textContent = `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
}

/* ---------------- 生成 ---------------- */
function doGenerate() {
  syncHead();
  if (state.seq.items.length && !confirm("生成新草稿会替换当前编排，继续？")) return;
  const btn = $("btnGen");
  btn.disabled = true;
  try {
    const draft = generate({
      level: state.seq.level,
      minutes: state.seq.minutes,
      focus: state.seq.focus,
    });
    state.seq.name = draft.name;
    let items = draft.items.map((it) => ({
      pose_id: it.pose_id, seconds: it.seconds, side: it.side, phase: it.phase, note: "",
    }));
    if (state.splitSides) items = expandAll(items);
    state.seq.items = items;
    $("seqName").value = draft.name;

    const bar = $("warnBar");
    if (draft.warnings.length) {
      bar.textContent = draft.warnings.join(" ");
      bar.classList.remove("hidden");
    } else bar.classList.add("hidden");

    renderSeq();
    touch();
    toast(`已生成 ${draft.items.length} 个体式`);
  } catch (err) {
    toast("生成失败：" + err.message);
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- 课程文件：下载 / 打开 ---------------- */
function coursePayload() {
  return {
    format: FORMAT,
    version: 1,
    saved_at: new Date().toISOString(),
    course: {
      name: state.seq.name || "未命名课程",
      level: state.seq.level,
      minutes: state.seq.minutes,
      focus: state.seq.focus,
      note: state.seq.note,
      items: state.seq.items.map((it) => ({
        pose_id: it.pose_id,
        seconds: it.seconds,
        side: it.side,
        phase: it.phase || "",
        note: it.note || "",
      })),
    },
  };
}

function safeFileName(name) {
  return (name || "课表").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
}

function downloadCourse() {
  syncHead();
  if (!state.seq.items.length) return toast("先编排几个体式再下载");
  const data = coursePayload();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeFileName(state.seq.name)}.yoga.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("课程已下载，下次点「打开课程」选这个文件即可继续");
}

async function openCourseFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const c = data.course || data;          // 兼容扁平结构
    if (!c || !Array.isArray(c.items)) throw new Error("文件里没有 items 列表");

    const items = [];
    let skipped = 0;
    for (const it of c.items) {
      if (!it || !state.poseMap.has(it.pose_id)) { skipped++; continue; }
      items.push({
        pose_id: it.pose_id,
        seconds: Math.max(10, Math.min(600, Number(it.seconds) || 60)),
        side: ["none", "both", "left", "right"].includes(it.side) ? it.side : "none",
        phase: it.phase || phaseOf(it.pose_id),
        note: it.note || "",
      });
    }
    if (!items.length) throw new Error("体式都对不上，可能不是本系统导出的文件");

    state.seq = {
      name: c.name || "未命名课程",
      level: Number(c.level) || 3,
      minutes: Number(c.minutes) || 60,
      focus: c.focus || "综合",
      note: c.note || "",
      items: state.splitSides ? expandAll(items) : mergeAll(items),
    };
    $("seqName").value = state.seq.name;
    $("levelSel").value = String(state.seq.level);
    $("minSel").value = String(state.seq.minutes);
    $("focusSel").value = state.seq.focus;
    $("seqNote").value = state.seq.note;
    $("warnBar").classList.add("hidden");
    renderSeq();
    touch();
    toast(skipped ? `已打开课程（${skipped} 个体式不在库中，已跳过）` : `已打开：${state.seq.name}`);
  } catch (err) {
    toast("打开失败：" + err.message, 3200);
  } finally {
    e.target.value = "";   // 允许再次选同一个文件
  }
}

function exportCsv() {
  syncHead();
  if (!state.seq.items.length) return toast("先编排几个体式再导出");
  const rows = ["序号,阶段,体式,级别,类别,体态,时长(秒),侧,备注"];
  state.seq.items.forEach((it, i) => {
    const p = state.poseMap.get(it.pose_id) || {};
    const side = SIDE_LABEL[it.side] || "";
    rows.push([i + 1, it.phase || "", p.name || it.pose_id, p.level_name || "",
      p.category || "", p.stance || "", it.seconds, side, (it.note || "").replace(/"/g, '""')]
      .map((v) => (String(v).includes(",") ? `"${v}"` : v)).join(","));
  });
  const blob = new Blob(["\ufeff" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeFileName(state.seq.name)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("CSV 已下载（可直接用 Excel 打开）");
}

function doPrint() {
  syncHead();
  if (!state.seq.items.length) return toast("先编排几个体式再打印");
  enterPrint(state.seq);
}

/* ---------------- 自动暂存（localStorage） ---------------- */
let draftTimer = null;

function touch() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 400);
}

function saveDraft() {
  if (!state.seq.items.length) {
    localStorage.removeItem(DRAFT_KEY);
    $("draftBar").classList.add("hidden");
    return;
  }
  const payload = coursePayload();
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
    const d = new Date();
    $("draftBar").innerHTML = `<span class="grow">已自动暂存到本浏览器（${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}）。想长期保存或换设备，请点「下载课程」。</span><button class="btn ghost small" id="btnDropDraft">清除暂存</button>`;
    $("draftBar").classList.remove("hidden");
    $("btnDropDraft").onclick = () => {
      localStorage.removeItem(DRAFT_KEY);
      $("draftBar").classList.add("hidden");
      toast("已清除本机暂存");
    };
  } catch (_) { /* 隐私模式下写不进去，忽略 */ }
}

function restoreDraft() {
  let raw = null;
  try { raw = localStorage.getItem(DRAFT_KEY); } catch (_) { return; }
  if (!raw) return;
  try {
    const c = JSON.parse(raw).course;
    if (!c || !Array.isArray(c.items) || !c.items.length) return;
    const items = c.items.filter((it) => it && state.poseMap.has(it.pose_id));
    if (!items.length) return;
    state.seq = {
      name: c.name || "未命名课程",
      level: Number(c.level) || 3,
      minutes: Number(c.minutes) || 60,
      focus: c.focus || "综合",
      note: c.note || "",
      items: state.splitSides ? expandAll(items) : mergeAll(items),
    };
    $("seqName").value = state.seq.name;
    $("levelSel").value = String(state.seq.level);
    $("minSel").value = String(state.seq.minutes);
    $("focusSel").value = state.seq.focus;
    $("seqNote").value = state.seq.note;
    saveDraft();
    toast("已恢复上次自动暂存的编排");
  } catch (_) { /* 坏数据就当没有 */ }
}

init();
