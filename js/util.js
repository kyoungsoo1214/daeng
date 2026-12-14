// 여러 화면에서 같이 쓰는 도구들

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export const normalize = (s) => String(s).toLowerCase().replace(/\s+/g, "");

export async function getJSON(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
}

// 정해진 시간 안에 응답이 없으면 실패로 처리
export function withTimeout(ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, done: () => clearTimeout(timer) };
}

// localStorage는 막혀 있을 수도 있어서 항상 try/catch로 감싸요.
export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// 날짜 → "2026-11-30" (내 시간대 기준)
export function ymd(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function parseYmd(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// ===== 영어 → 한국어 번역 (MyMemory 무료 API, 키 없음) =====
// 한 번 번역한 문장은 저장해 두고 다시 쓰기 때문에 하루 무료 한도를 아낄 수 있어요.
const TR_KEY = "dn.translations.v1";

export async function translateToKorean(text) {
  const cache = store.get(TR_KEY, {});
  if (cache[text]) return cache[text];

  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|ko`;
  const t = withTimeout(8000);
  try {
    const data = await getJSON(url, { signal: t.signal });
    const ko = data?.responseData?.translatedText;
    // 한도 초과 등으로 실패하면 안내 문구가 영어로 와요. 한글이 들어 있을 때만 성공으로 봐요.
    if (data.responseStatus !== 200 || !ko || !/[가-힣]/.test(ko)) return null;
    const decoded = decodeEntities(ko);
    const keys = Object.keys(cache);
    if (keys.length > 300) delete cache[keys[0]];
    cache[text] = decoded;
    store.set(TR_KEY, cache);
    return decoded;
  } catch {
    return null;
  } finally {
    t.done();
  }
}

function decodeEntities(s) {
  const el = document.createElement("textarea");
  el.innerHTML = s;
  return el.value;
}

// 동물 종류 목록 (약 달력·커뮤니티에서 같이 씀)
export const ANIMAL_KINDS = [
  { id: "dog", name: "강아지", emoji: "🐶" },
  { id: "cat", name: "고양이", emoji: "🐱" },
  { id: "rabbit", name: "토끼", emoji: "🐰" },
  { id: "hamster", name: "햄스터·소동물", emoji: "🐹" },
  { id: "bird", name: "새", emoji: "🐦" },
  { id: "fish", name: "물고기", emoji: "🐠" },
  { id: "reptile", name: "파충류", emoji: "🦎" },
  { id: "etc", name: "기타", emoji: "🐾" },
];

export const kindById = (id) => ANIMAL_KINDS.find((k) => k.id === id) || ANIMAL_KINDS.at(-1);

export function kindOptionsHTML(selected = "dog") {
  return ANIMAL_KINDS.map((k) => `<option value="${k.id}"${k.id === selected ? " selected" : ""}>${k.emoji} ${k.name}</option>`).join("");
}

export function toast(msg) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2200);
}
