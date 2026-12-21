import { LESSON, POLLS } from "./lesson.js?v=20261221z";
import { connect, isDemo } from "./sync.js";

const $ = (id) => document.getElementById(id);
const N = LESSON.slideCount;
let api = null;
let S = {};                 // 공유 상태
let slide = 1;
let answers = {};           // 지금 질문의 응답 {uid: 값}
let unsubAnswers = null;
let watchingId = null;
let resultOpen = false;
let pollCollapsed = false;
let groupCount = 5;

if (isDemo) document.body.insertAdjacentHTML("afterbegin", '<div class="demo-flag">체험 모드 · 같은 PC의 탭끼리만 연결돼요</div>');

// ---------------- 입장 주소 ----------------
const studentUrl = (() => {
  const u = new URL("index.html", location.href);
  let s = (u.host + u.pathname).replace(/index\.html$/, "");
  return s.replace(/\/$/, "");
})();
(() => {
  const shown = LESSON.shortUrl || studentUrl;
  const i = shown.indexOf("/");
  $("joinUrl").innerHTML = i > 0 ? `${esc(shown.slice(0, i))}<span>${esc(shown.slice(i))}</span>` : esc(shown);
  if (LESSON.shortUrl) $("joinLong").textContent = "대문자·소문자를 그대로 입력해 주세요 · 원래 주소: " + studentUrl;
})();

// ---------------- 장 넘기기 ----------------
function show(n) {
  slide = n;
  const img = $("slide");
  const src = LESSON.slidePath(n);
  if (!img.src.endsWith(src)) img.src = src;
  if (n < N) { const pre = new Image(); pre.src = LESSON.slidePath(n + 1); }
  $("pos").textContent = `${n} / ${N}`;
  $("prev").disabled = n <= 1; $("first").disabled = n <= 1; $("next").disabled = n >= N;
  renderPollPanel();
}
function go(n) {
  n = Math.max(1, Math.min(N, n));
  if (n === slide && S.slide === n) return;
  // 다른 장으로 넘어가면 열려 있던 질문은 학생 화면에서 내려요 (응답은 그대로 남고, 돌아오면 다시 열 수 있어요)
  const patch = { slide: n, maxSlide: Math.max(S.maxSlide || 1, n), t: Date.now() };
  if (S.poll && (S.poll.open || S.poll.show) && S.poll.slide !== n) {
    patch.poll = { ...S.poll, open: false, show: false };
    S.poll = patch.poll;
  }
  if (resultOpen) { resultOpen = false; renderResult(); }
  show(n);
  api && api.setState(patch);
}
$("first").onclick = () => go(1);
$("prev").onclick = () => go(slide - 1);
$("next").onclick = () => go(slide + 1);

// ---------------- 질문 조작판 ----------------
function activePollDef() {
  // 열려 있거나 결과를 띄운 질문이 있으면 그것, 아니면 지금 장의 질문
  if (S.poll && (S.poll.open || S.poll.show)) return { def: S.poll, live: true };
  const d = POLLS[slide];
  if (d && S.poll && S.poll.id === d.id) return { def: { ...d, ...S.poll }, live: false };
  return d ? { def: d, live: false } : null;
}

function optionsFor(def) {
  if (def.type === "group") return Array.from({ length: groupCount }, (_, i) => `${i + 1}조`);
  return def.options || [];
}

function counts(def) {
  const opts = def.options || optionsFor(def);
  const c = opts.map(() => 0);
  Object.values(answers).forEach((v) => { const i = +v; if (i >= 0 && i < c.length) c[i]++; });
  return c;
}

function renderPollPanel() {
  const el = $("tpoll");
  const a = activePollDef();
  $("pollBtn").classList.toggle("hidden", !a);
  if (!a) { el.classList.add("hidden"); el.dataset.sig = ""; return; }
  const { def, live } = a;
  watch(def.id);
  el.classList.remove("hidden");
  el.classList.toggle("collapsed", pollCollapsed);
  const kind = { quiz: "퀴즈", group: "조 투표", text: "한 문장", word: "한 단어", choice: "설문" }[def.type] || "질문";
  const state = S.poll && S.poll.id === def.id ? S.poll : null;
  const n = Object.keys(answers).length;
  const fromOther = live && POLLS[slide]?.id !== def.id;

  let buttons = "";
  if (!state || (!state.open && !state.show)) {
    buttons = `<button class="btn primary" data-a="open">질문 열기</button>`;
    if (state) buttons += `<button class="btn" data-a="result">결과 화면</button>`;
  } else if (state.open) {
    buttons = `<button class="btn primary" data-a="close">마감</button><button class="btn" data-a="result">${resultOpen ? "결과 닫기" : "결과 화면"}</button>`;
  } else {
    buttons = `<button class="btn" data-a="reopen">다시 열기</button><button class="btn" data-a="result">${resultOpen ? "결과 닫기" : "결과 화면"}</button><button class="btn" data-a="hide">질문 내리기</button>`;
  }

  const sig = JSON.stringify([def.id, state, n, pollCollapsed, resultOpen, groupCount, slide]);
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.innerHTML = `
    <div class="head"><span class="tag">${kind}${fromOther ? ` · ${def.slide || ""}장 질문` : ""}</span>
      <button class="min" data-a="fold" title="접기/펴기">${pollCollapsed ? "▢" : "–"}</button>
      ${pollCollapsed ? `<b style="color:var(--blue)">${n}명</b>` : ""}</div>
    <h4>${esc(def.q)}</h4>
    ${def.type === "group" && !(state && state.open) ? `<div class="row" style="margin-bottom:8px"><label>조 수 <input type="number" id="gcount" min="2" max="12" value="${groupCount}"></label></div>` : ""}
    <div class="row">${buttons}</div>
    <div class="cnt">응답 <b>${n}</b>명${state && state.open ? " · 받는 중" : state ? " · 마감됨" : ""}</div>`;

  el.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => pollAction(b.dataset.a, def)));
  const g = $("gcount"); if (g) g.onchange = () => { groupCount = Math.max(2, Math.min(12, +g.value || 5)); };
}

async function pollAction(a, def) {
  if (a === "fold") { pollCollapsed = !pollCollapsed; renderPollPanel(); return; }
  if (a === "open") {
    const opts = isText(def.type) ? [] : optionsFor(def);
    const p = { id: def.id, type: def.type, q: def.q, options: opts, open: true, show: false, slide: def.slide || slide };
    if (def.type === "quiz") p.answer = def.answer;
    if (isText(def.type)) p.max = def.max || (def.type === "word" ? 12 : 60);
    await api.setState({ poll: p });
  }
  if (a === "close") await api.setState({ poll: { ...S.poll, open: false } });
  if (a === "reopen") await api.setState({ poll: { ...S.poll, open: true, show: false } });
  if (a === "hide") { resultOpen = false; renderResult(); await api.setState({ poll: null }); }
  if (a === "result") {
    resultOpen = !resultOpen;
    renderResult();
    if (S.poll && S.poll.id === def.id && !isText(S.poll.type)) {
      await api.setState({ poll: { ...S.poll, show: resultOpen, result: resultOpen ? counts(S.poll) : null } });
    }
  }
}

function watch(id) {
  if (watchingId === id) return;
  watchingId = id;
  if (typeof unsubAnswers === "function") unsubAnswers();
  answers = {};
  unsubAnswers = api ? api.onAnswers(id, (v) => {
    answers = v || {};
    renderPollPanel();
    if (resultOpen) {
      renderResult();
      if (S.poll && S.poll.id === id && S.poll.show && !isText(S.poll.type)) {
        const c = counts(S.poll);
        if (JSON.stringify(c) !== JSON.stringify(S.poll.result || null)) api.setState({ poll: { ...S.poll, result: c } });
      }
    }
  }) : null;
}

// ---------------- 결과 화면 ----------------
function renderResult() {
  const el = $("tresult");
  const a = activePollDef();
  if (!resultOpen || !a) { el.classList.add("hidden"); return; }
  const def = S.poll && S.poll.id === a.def.id ? S.poll : a.def;
  el.classList.remove("hidden");
  const n = Object.keys(answers).length;
  let body = "";
  let useCloud = false;
  if (isText(def.type)) {
    const list = Object.entries(answers);
    useCloud = list.length > 0 && (cloudView[def.id] ?? def.type === "word");
    const toggle = list.length ? `<button class="btn ghost small" id="viewToggle" style="margin-bottom:2vh">${useCloud ? "카드로 보기" : "단어 구름으로 보기"}</button>` : "";
    body = !list.length
      ? `<div class="sub">아직 들어온 답이 없어요</div>`
      : useCloud
        ? `${toggle}<div class="cloud" id="cloud"></div><div class="sub" style="margin-top:1.5vh;font-size:14px">단어를 누르면 화면에서 숨겨져요</div>`
        : `${toggle}<div class="texts">${list.map(([u, t]) => `<div class="t">${esc(t)}<button data-u="${esc(u)}" title="이 답 숨기기">✕</button></div>`).join("")}</div>`;
  } else {
    const opts = def.options && def.options.length ? def.options : optionsFor(def);
    const c = counts({ ...def, options: opts });
    const max = Math.max(1, ...c);
    body = `<div class="bars">${opts.map((o, i) => `
      <div class="b ${def.type === "quiz" && i === def.answer ? "correct" : ""}">
        <div class="lab">${esc(o)}${def.type === "quiz" && i === def.answer ? " ✓" : ""}</div>
        <div class="track"><div class="fill" style="width:${(c[i] / max) * 100}%"></div></div>
        <div class="num">${c[i]}명</div>
      </div>`).join("")}</div>`;
  }
  el.innerHTML = `<button class="btn ghost close" id="rClose">닫기 (Esc)</button>
    <h2>${esc(def.q)}</h2><div class="sub">응답 ${n}명</div>${body}`;
  $("rClose").onclick = () => pollAction("result", def);
  el.querySelectorAll("button[data-u]").forEach((b) => (b.onclick = () => api.removeAnswer(def.id, b.dataset.u)));
  const vt = $("viewToggle");
  if (vt) vt.onclick = () => { cloudView[def.id] = !useCloud; renderResult(); };
  if (useCloud) drawCloud($("cloud"), Object.values(answers), def.type === "word", def.id);
}

// ---------------- 단어 구름 ----------------
(() => { const st = document.createElement("style"); st.textContent = `.t-result{background:#0b0e1f}.t-result .cloud{position:relative;width:min(1200px,92vw);height:58vh}`; document.head.appendChild(st); })();
const cloudView = {};          // 질문별 보기 방식 (카드 / 단어 구름)
const hiddenWords = new Set(); // 강사가 눌러서 숨긴 단어 (질문별, 이 화면에서만)
const STOP = new Set("것 수 때 그 더 좀 너무 정말 아직 제가 저는 내가 나는 우리 있다 없다 있는 없는 합니다 하기 같은 대한 위한 하는 해서 되는 것이 것을 등 및 또는 그리고 그냥 많이 잘 없어요 있어요 같아요 올까 될까 하나 싶어요 싶습니다 싶다 싶은 맡기고 맡기기 해보고 해 보고".split(" "));
const JOSA = ["에서는", "으로는", "에게서", "이라는", "이라고", "라는", "라고", "에서", "으로", "에게", "까지", "부터", "처럼", "보다", "하고", "이랑", "랑", "들", "은", "는", "이", "가", "을", "를", "에", "의", "와", "과", "도", "로", "만"];
const ENDS = ["해서요", "어서요", "아서요", "입니다", "됩니다", "합니다", "습니다", "하기", "하는", "해서", "하고", "되는", "해요", "하면", "이다", "어요", "아요", "돼요", "까요", "을까", "ㄹ까", "까"];
function tokens(text, whole) {
  const t = String(text || "").trim();
  if (!t) return [];
  if (whole) return [t.replace(/\s+/g, " ").replace(/[.!?,~]+$/, "")];
  return t.split(/[\s.,!?·~"'()\[\]/]+/).map((w) => {
    for (const e of ENDS) if (w.length > e.length + 1 && w.endsWith(e)) { w = w.slice(0, -e.length); break; }
    for (let pass = 0; pass < 2; pass++)
      for (const j of JOSA) if (w.length > j.length + 1 && w.endsWith(j)) { w = w.slice(0, -j.length); break; }
    return w;
  }).filter((w) => w.length >= 2 && !STOP.has(w));
}
function drawCloud(box, list, whole, pid) {
  if (!box) return;
  const freq = new Map();
  list.forEach((a) => tokens(a, whole).forEach((w) => {
    const k = w.toLowerCase();
    if (!hiddenWords.has(pid + "|" + k)) freq.set(k, { w: (freq.get(k)?.w || w), n: (freq.get(k)?.n || 0) + 1 });
  }));
  const words = [...freq.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 60);
  box.innerHTML = "";
  if (!words.length) { box.innerHTML = `<div class="sub">보여 줄 단어가 없어요</div>`; return; }
  const W = box.clientWidth, H = box.clientHeight;
  const max = words[0][1].n, min = words[words.length - 1][1].n;
  const big = Math.min(W / 7, H / 3.2, 120), small = Math.max(18, big / 4.2);
  const colors = ["#ffffff", "#f28c3a", "#ffd2a8", "#a9b8ff", "#f5b97a", "#dfe4ff"];
  const placed = [];
  const hit = (r) => placed.some((p) => !(r.x + r.w < p.x || p.x + p.w < r.x || r.y + r.h < p.y || p.y + p.h < r.y));
  words.forEach(([k, { w, n }], i) => {
    const size = max === min ? (big + small) / 2.2 : small + (big - small) * Math.sqrt((n - min) / (max - min));
    const s = document.createElement("span");
    s.textContent = w; s.title = `${n}명 · 누르면 숨김`;
    s.style.cssText = `position:absolute;white-space:nowrap;font-weight:${n === max ? 800 : 700};font-size:${size}px;line-height:1;color:${colors[i % colors.length]};cursor:pointer;transition:opacity .2s`;
    box.appendChild(s);
    const bw = s.offsetWidth + 10, bh = s.offsetHeight + 6;
    let ok = false;
    for (let t = 0; t < 1400 && !ok; t += 1) {
      const a = t * 0.32, r = 3.2 * a;
      const x = W / 2 + r * Math.cos(a) * 1.5 - bw / 2, y = H / 2 + r * Math.sin(a) - bh / 2;
      const rect = { x, y, w: bw, h: bh };
      if (x >= 0 && y >= 0 && x + bw <= W && y + bh <= H && !hit(rect)) { placed.push(rect); s.style.left = x + 5 + "px"; s.style.top = y + 3 + "px"; ok = true; }
    }
    if (!ok) s.remove();
    s.onclick = () => { hiddenWords.add(pid + "|" + k); renderResult(); };
  });
}
const isText = (t) => t === "text" || t === "word";

// ---------------- 그 밖의 버튼 ----------------
$("pollBtn").onclick = () => { pollCollapsed = !pollCollapsed; renderPollPanel(); };
$("joinBtn").onclick = () => $("tjoin").classList.toggle("hidden");
$("joinClose").onclick = () => $("tjoin").classList.add("hidden");
$("openAll").onclick = () => api && api.setState({ openAll: !S.openAll });
$("fsBtn").onclick = toggleFs;
$("resetBtn").onclick = async () => {
  if (!confirm("응답을 모두 지우고 1장부터 다시 시작할까요?\n(새 반 수업을 시작할 때만 누르세요)")) return;
  resultOpen = false; watchingId = null;
  await api.resetRoom();
  show(1);
};

function toggleFs() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen();
}
document.addEventListener("fullscreenchange", () => {
  document.body.classList.toggle("fs", !!document.fullscreenElement);
  $("fsBtn").textContent = document.fullscreenElement ? "전체화면 끝" : "전체화면";
});
let barTimer;
document.addEventListener("mousemove", () => {
  if (!document.body.classList.contains("fs")) return;
  document.body.classList.add("show-bar");
  clearTimeout(barTimer); barTimer = setTimeout(() => document.body.classList.remove("show-bar"), 2200);
});

document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key;
  if (["ArrowRight", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); go(slide + 1); }
  else if (["ArrowLeft", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); go(slide - 1); }
  else if (k === "Home") go(1);
  else if (k === "End") go(N);
  else if (k === "f" || k === "F") toggleFs();
  else if (k === "j" || k === "J") $("tjoin").classList.toggle("hidden");
  else if (k === "Escape") {
    if (resultOpen) { const a = activePollDef(); a && pollAction("result", a.def); }
    $("tjoin").classList.add("hidden");
  }
});

function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ---------------- 시작 ----------------
async function login() {
  if (isDemo) return;
  const tryPin = async (pin) => {
    try { await api.becomeTeacher(pin); localStorage.setItem("teacher-pin", pin); return true; }
    catch { return false; }
  };
  const saved = localStorage.getItem("teacher-pin");
  if (saved && (await tryPin(saved))) return;
  $("login").classList.remove("hidden");
  $("pin").focus();
  await new Promise((resolve) => {
    const go = async () => {
      $("pinErr").textContent = "";
      if (await tryPin($("pin").value.trim())) { $("login").classList.add("hidden"); resolve(); }
      else $("pinErr").textContent = "PIN이 맞지 않아요. 보안 규칙에 넣은 PIN을 확인해 주세요.";
    };
    $("pinGo").onclick = go;
    $("pin").onkeydown = (e) => { if (e.key === "Enter") go(); };
  });
}

show(1);
(async () => {
  try { api = await connect(); }
  catch (err) { console.error(err); alert("연결하지 못했어요. config.js의 Firebase 설정값과 인터넷 연결을 확인해 주세요."); return; }
  await login();
  api.onConnection((on) => ($("dot").className = "dot " + (on ? "on" : "off")));
  let first = true;
  api.onState((st) => {
    S = st || {};
    if (first) {
      first = false;
      if (!S.slide) api.setState({ slide: 1, maxSlide: 1, t: Date.now() });
      else show(S.slide);
    }
    $("openAll").textContent = `모든 장 열기: ${S.openAll ? "켬" : "끔"}`;
    renderPollPanel();
    if (resultOpen) renderResult();
  });
  api.onPresence((p) => {
    const n = Object.keys(p || {}).length;
    $("count").textContent = n; $("joinCount").textContent = n;
  });
})();
