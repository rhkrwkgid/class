import { LESSON, COPY, LINKS } from "./lesson.js?v=20261221z";
import { connect, isDemo } from "./sync.js";

const $ = (id) => document.getElementById(id);
const N = LESSON.slideCount;
let api = null;
let S = { slide: 1, maxSlide: 1 };   // 강사 쪽 상태
let view = 1;                         // 내가 보고 있는 장
let following = true;

$("sub").textContent = LESSON.subtitle;

// 자료 링크 버튼 (url이 있는 것만)
(function renderLinks() {
  const box = $("links");
  const items = (LINKS || []).filter((l) => l.url);
  if (!items.length) return;
  for (const l of items) {
    const a = document.createElement("a");
    a.className = "btn primary";
    a.href = l.url; a.target = "_blank"; a.rel = "noopener";
    a.textContent = l.label;
    if (l.note) { const s = document.createElement("small"); s.textContent = l.note; a.appendChild(s); }
    box.appendChild(a);
  }
  box.classList.remove("hidden");
})();
if (isDemo) document.body.insertAdjacentHTML("afterbegin", '<div class="demo-flag">체험 모드 · 같은 PC의 탭끼리만 연결돼요</div>');

// ---------------- 화면 그리기 ----------------
function limit() { return S.openAll ? N : Math.max(1, Math.min(N, S.maxSlide || S.slide || 1)); }

function renderSlide() {
  const img = $("slide");
  const src = LESSON.slidePath(view);
  if (!img.src.endsWith(src)) img.src = src;
  if (view < N) { const pre = new Image(); pre.src = LESSON.slidePath(view + 1); }
  $("pos").textContent = `${view} / ${N}`;
  $("prev").disabled = view <= 1;
  $("next").disabled = view >= limit();
  const live = view === (S.slide || 1);
  $("badge").classList.toggle("hidden", live || !S.slide);
  $("badge").textContent = view < (S.slide || 1) ? "지난 장을 보고 있어요" : "앞 장을 보고 있어요";
  const f = $("follow");
  if (following) { f.textContent = "강사 화면 따라가는 중"; f.className = "btn follow follow-on"; }
  else { f.textContent = `강사 화면으로 (${S.slide || 1}장)`; f.className = "btn follow primary"; }
  renderCopies();
}

let copiesFor = 0;
function renderCopies() {
  const box = $("copies");
  if (copiesFor === view) return;
  copiesFor = view;
  const items = COPY[view] || [];
  if (!items.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<h4>복사 상자 · 복사 버튼을 눌러 AI 대화창에 붙여 넣어요</h4>` + items.map((c, i) => `
    <div class="copybox">
      <div class="hd">${esc(c.label)}<button class="btn small primary" data-i="${i}">복사</button></div>
      <pre>${esc(c.text)}</pre>
    </div>`).join("");
  box.querySelectorAll("button[data-i]").forEach((b) => {
    b.onclick = async () => {
      const t = items[+b.dataset.i].text;
      try { await navigator.clipboard.writeText(t); }
      catch { const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      b.textContent = "복사됨"; b.classList.add("copied");
      setTimeout(() => { b.textContent = "복사"; b.classList.remove("copied"); }, 1500);
    };
  });
}

// ---------------- 질문 ----------------
const mineKey = (id) => `ans-${id}`;
function renderPoll() {
  const el = $("poll");
  const p = S.poll;
  if (!p || (!p.open && !p.show)) { el.classList.add("hidden"); el.dataset.full = ""; el.dataset.sig = ""; return; }
  el.classList.remove("hidden");
  const mine = localStorage.getItem(mineKey(p.id));
  const fullSig = JSON.stringify(p) + "|" + mine;
  if (el.dataset.full === fullSig) return;
  el.dataset.full = fullSig;
  const tag = p.open ? "지금 답해 주세요" : "마감";
  const kind = { quiz: "퀴즈", group: "투표", text: "한 문장", word: "한 단어", choice: "설문" }[p.type] || "질문";

  if (p.type === "text" || p.type === "word") {
    // 입력 중인 글이 날아가지 않게, 같은 질문이면 다시 그리지 않음
    const sig = `${p.id}|${p.open}|${!!mine}`;
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    el.innerHTML = `
      <span class="tag ${p.open ? "" : "closed"}">${kind} · ${tag}</span>
      <h3>${esc(p.q)}</h3>
      ${p.open ? `<div class="textin"><input id="tin" maxlength="${p.max || 60}" placeholder="${p.type === "word" ? "한 단어로 적어요" : "여기에 적어요"} (${p.max || 60}자 안)" value="${esc(mine || "")}"><button class="btn primary" id="tsend">${mine ? "고쳐 보내기" : "보내기"}</button></div>` : ""}
      <div class="note ${mine ? "ok" : ""}">${mine ? (p.type === "word" ? "보냈어요. 강사 화면의 단어 구름에 더해져요. 이름은 나오지 않아요." : "보냈어요. 강사 화면에 함께 모아서 보여 줄 수 있어요. 이름은 나오지 않아요.") : p.open ? "이름은 나오지 않아요. 개인정보는 적지 말아 주세요." : "답하지 않았어요."}</div>`;
    if (p.open) {
      const send = async () => {
        const v = $("tin").value.trim(); if (!v) return;
        await api.answer(p.id, v); localStorage.setItem(mineKey(p.id), v); el.dataset.sig = ""; el.dataset.full = ""; renderPoll();
      };
      $("tsend").onclick = send;
      $("tin").onkeydown = (e) => { if (e.key === "Enter") send(); };
    }
    return;
  }

  el.dataset.sig = "";
  const opts = p.options || [];
  const res = p.show && p.result ? p.result : null;
  const total = res ? Object.values(res).reduce((a, b) => a + b, 0) : 0;
  el.innerHTML = `
    <span class="tag ${p.open ? "" : "closed"}">${kind} · ${tag}</span>
    <h3>${esc(p.q)}</h3>
    <div class="opts">${opts.map((o, i) => {
      const n = res ? (res[i] || 0) : 0;
      const pct = total ? Math.round((n / total) * 100) : 0;
      const cls = ["opt", String(i) === mine ? "mine" : "", res && p.type === "quiz" && i === p.answer ? "correct" : ""].join(" ");
      return `<button class="${cls}" data-i="${i}" ${p.open ? "" : "disabled"}>
        ${res ? `<div class="bar" style="width:${pct}%"></div>` : ""}
        <span>${esc(o)}</span>${res ? `<span class="n">${n}</span>` : ""}</button>`;
    }).join("")}</div>
    <div class="note ${mine != null ? "ok" : ""}">${
      mine != null ? (p.open ? "골랐어요. 마감 전까지 바꿀 수 있어요." : "답을 냈어요.") : (p.open ? "하나를 눌러 골라요." : "답하지 않았어요.")
    }${res && p.type === "quiz" ? ` 정답은 「${esc(opts[p.answer])}」` : ""}</div>`;
  if (p.open) el.querySelectorAll(".opt").forEach((b) => {
    b.onclick = async () => {
      await api.answer(p.id, b.dataset.i);
      localStorage.setItem(mineKey(p.id), b.dataset.i); el.dataset.full = ""; renderPoll();
    };
  });
}

function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ---------------- 조작 ----------------
function go(n) {
  view = Math.max(1, Math.min(limit(), n));
  following = view === (S.slide || 1);
  renderSlide();
}
$("prev").onclick = () => go(view - 1);
$("next").onclick = () => go(view + 1);
$("follow").onclick = () => { following = true; view = S.slide || 1; renderSlide(); };
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
  if (e.key === "ArrowLeft") go(view - 1);
  if (e.key === "ArrowRight") go(view + 1);
});

// ---------------- 시작 ----------------
renderSlide();
(async () => {
  try {
    api = await connect();
  } catch (err) {
    console.error(err);
    $("dot").className = "dot off"; $("connText").textContent = "연결 실패 · 새로고침해 주세요";
    return;
  }
  api.onConnection((on) => {
    $("dot").className = "dot " + (on ? "on" : "off");
    $("connText").textContent = on ? "연결됨" : "연결 끊김 · 다시 연결 중";
  });
  api.onState((st) => {
    S = st || {};
    if (following) view = S.slide || 1;
    if (view > limit()) view = limit();
    renderSlide(); renderPoll();
  });
  api.join().catch(console.error);
})();
