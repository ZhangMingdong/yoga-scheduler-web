/* 打印版课表：A4 竖排、双列卡片、带体式图（纯前端，无后端） */

const SIDE_TEXT = { both: "左右各", left: "左", right: "右" };

function mmss(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}′${String(s % 60).padStart(2, "0")}″`;
}

/* seconds 记的是单侧时长，「左右各」按两侧计入总时长 */
function totalSeconds(items) {
  return items.reduce((sum, it) =>
    sum + (Number(it.seconds) || 0) * (it.side === "both" ? 2 : 1), 0);
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderPrintSheet(seq) {
  const total = totalSeconds(seq.items);
  const groups = new Map();
  for (const it of seq.items) {
    const ph = it.phase || "体式";
    if (!groups.has(ph)) groups.set(ph, []);
    groups.get(ph).push(it);
  }

  let idx = 0;
  const sections = [];
  for (const [ph, list] of groups) {
    const cards = list.map((raw) => {
      idx += 1;
      const it = { ...(POSES.get(raw.pose_id) || {}), ...raw };
      const side = SIDE_TEXT[it.side] || "";
      const sideHtml = side ? `<span class="side">${side}</span>` : "";
      return `
      <div class="card">
        <img src="data/${esc(it.image || "")}" alt="" />
        <div class="info">
          <div class="t">${idx}. ${esc(it.name || it.pose_id)}${sideHtml}</div>
          <div class="s">${esc(it.level_name || "")} · ${esc(it.category || "")} · ${esc(it.stance || "")}</div>
        </div>
        <div class="dur"><b>${mmss(it.seconds)}</b></div>
      </div>`;
    }).join("");
    sections.push(`<div class="phase">${esc(ph)}</div><div class="list">${cards}</div>`);
  }

  const note = seq.note ? `<div class="note"><b>课程说明：</b>${esc(seq.note)}</div>` : "";
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-`
    + `${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:`
    + `${String(now.getMinutes()).padStart(2, "0")}`;

  document.getElementById("printSheet").innerHTML = `
    <div class="head">
      <h1>${esc(seq.name || "未命名课程")}</h1>
      <div class="meta">
        <span>级别上限：${esc(levelName(seq.level))}</span>
        <span>主题：${esc(seq.focus)}</span>
        <span>目标时长：${esc(seq.minutes)} 分钟</span>
        <span>共 ${seq.items.length} 式</span>
        <span class="total">合计 ${mmss(total)}</span>
      </div>
    </div>
    ${sections.join("")}
    ${note}
    <div class="foot">体式来源：健身瑜伽体位标准 180 式 · 生成于 ${stamp}</div>`;
}

function enterPrint(seq) {
  renderPrintSheet(seq);
  document.body.classList.add("printing");
  document.getElementById("printBar").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
}

function exitPrint() {
  document.body.classList.remove("printing");
  document.getElementById("printBar").classList.add("hidden");
  document.getElementById("printSheet").innerHTML = "";
  window.scrollTo({ top: 0 });
}
