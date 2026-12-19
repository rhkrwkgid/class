// =====================================================================
// 연결 담당: Firebase(실제 수업) 또는 체험 모드(같은 PC 브라우저 탭끼리)
// =====================================================================
import { firebaseConfig, ROOM } from "./config.js";

const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
export const isDemo = !firebaseConfig || !firebaseConfig.apiKey;

export async function connect() {
  return isDemo ? demoBackend() : firebaseBackend();
}

// ---------------------------------------------------------------------
// Firebase
// ---------------------------------------------------------------------
async function firebaseBackend() {
  const { initializeApp } = await import(FB + "firebase-app.js");
  const A = await import(FB + "firebase-auth.js");
  const D = await import(FB + "firebase-database.js");
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  const cred = await A.signInAnonymously(auth);
  const uid = cred.user.uid;
  const room = (p) => D.ref(db, `rooms/${ROOM}/${p}`);

  return {
    uid,
    mode: "firebase",
    onConnection(cb) {
      D.onValue(D.ref(db, ".info/connected"), (s) => cb(!!s.val()));
    },
    onState(cb) {
      D.onValue(room("state"), (s) => cb(s.val() || {}));
    },
    async becomeTeacher(pin) {
      await D.set(D.ref(db, `teachers/${uid}`), String(pin));
    },
    setState(patch) {
      return D.update(room("state"), patch);
    },
    answer(pollId, value) {
      return D.set(room(`answers/${pollId}/${uid}`), String(value));
    },
    onAnswers(pollId, cb) {
      return D.onValue(room(`answers/${pollId}`), (s) => cb(s.val() || {}));
    },
    removeAnswer(pollId, who) {
      return D.remove(room(`answers/${pollId}/${who}`));
    },
    async join() {
      const me = room(`presence/${uid}`);
      await D.set(me, D.serverTimestamp());
      D.onDisconnect(me).remove();
      // 다시 연결되면 다시 등록
      D.onValue(D.ref(db, ".info/connected"), async (s) => {
        if (s.val()) { await D.set(me, D.serverTimestamp()); D.onDisconnect(me).remove(); }
      });
    },
    onPresence(cb) {
      D.onValue(room("presence"), (s) => cb(s.val() || {}));
    },
    async resetRoom() {
      await D.remove(room("answers"));
      await D.set(room("state"), { slide: 1, maxSlide: 1, poll: null, t: Date.now() });
    },
  };
}

// ---------------------------------------------------------------------
// 체험 모드: localStorage + BroadcastChannel (같은 PC, 같은 브라우저 안에서만)
// ---------------------------------------------------------------------
function demoBackend() {
  const KEY = `classsync-demo-${ROOM}`;
  let uid = sessionStorage.getItem("demo-uid");
  if (!uid) { uid = "u" + Math.random().toString(36).slice(2, 9); sessionStorage.setItem("demo-uid", uid); }
  const bc = "BroadcastChannel" in window ? new BroadcastChannel(KEY) : null;
  const subs = new Set();
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = (data) => {
    localStorage.setItem(KEY, JSON.stringify(data));
    bc && bc.postMessage("x");
    setTimeout(() => subs.forEach((f) => f(read())), 0);
  };
  const listen = (f) => { subs.add(f); f(read()); return () => subs.delete(f); };
  const fire = () => { const d = read(); subs.forEach((f) => f(d)); };
  bc && (bc.onmessage = fire);
  window.addEventListener("storage", (e) => { if (e.key === KEY) fire(); });

  // 접속 표시: 2초마다 갱신, 8초 넘게 소식 없으면 나간 것으로 봄
  const beat = () => { const d = read(); d.presence = d.presence || {}; d.presence[uid] = Date.now(); write(d); };

  return {
    uid,
    mode: "demo",
    onConnection(cb) { cb(true); },
    onState(cb) { listen((d) => cb(d.state || {})); },
    async becomeTeacher() {},
    async setState(patch) { const d = read(); d.state = { ...(d.state || {}), ...patch }; write(d); },
    async answer(pollId, value) {
      const d = read(); d.answers = d.answers || {}; d.answers[pollId] = d.answers[pollId] || {};
      d.answers[pollId][uid] = String(value); write(d);
    },
    onAnswers(pollId, cb) { return listen((d) => cb((d.answers || {})[pollId] || {})); },
    async removeAnswer(pollId, who) { const d = read(); if (d.answers?.[pollId]) delete d.answers[pollId][who]; write(d); },
    async join() { beat(); setInterval(beat, 2000); },
    onPresence(cb) {
      const emit = (d) => {
        const now = Date.now(); const p = {};
        Object.entries(d.presence || {}).forEach(([k, t]) => { if (now - t < 8000) p[k] = t; });
        cb(p);
      };
      listen(emit); setInterval(() => emit(read()), 3000);
    },
    async resetRoom() { write({ state: { slide: 1, maxSlide: 1, poll: null, t: Date.now() } }); },
  };
}
