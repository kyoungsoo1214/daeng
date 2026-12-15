// 내 위치: 산책 날씨·미세먼지, 주변 동물병원, 실종 전단지가 같이 써요.
//
// 1) 처음 위치가 필요할 때 앱 안에서 먼저 "왜 필요한지"를 보여주고 동의를 받아요.
// 2) 동의하면 브라우저의 위치 권한 창이 떠요. 동의 여부는 이 기기에 기억해요.
// 3) 동의하지 않았거나 위치를 못 찾으면 서울시청을 기준으로 보여주고, 이유를 함께 알려줘요.
// 정확한 좌표는 이 기기 밖에 저장하지 않아요. (화면이 열려 있는 동안 메모리에만 둬요)
import { $, store, withTimeout, getJSON } from "./util.js";

export const DEFAULT_LOC = { lat: 37.5665, lon: 126.978, label: "서울시청", isDefault: true };

const CONSENT_KEY = "dn.locConsent"; // "yes" | "no" | 없음(아직 안 물어봄)
const FRESH_MS = 10 * 60 * 1000;

let current = null; // { lat, lon, label, place, isDefault, reason, at }
let pending = null;

export const consent = () => store.get(CONSENT_KEY, null);
export function setConsent(v) {
  store.set(CONSENT_KEY, v);
  if (v === "no") {
    current = null;
    announce({ ...DEFAULT_LOC, reason: "off" });
  }
}

// 위치가 바뀌면 산책·주변 화면이 알 수 있게 알려줘요.
function announce(loc) {
  window.dispatchEvent(new CustomEvent("dn:location", { detail: loc }));
}
export function onLocationChange(fn) {
  window.addEventListener("dn:location", (e) => fn(e.detail));
}

// ===== 동의 창 =====
function askConsent() {
  const dialog = $("#loc-dialog");
  if (!dialog) return Promise.resolve(false);
  return new Promise((resolve) => {
    let answer = null;
    const onClick = (e) => {
      const btn = e.target.closest("[data-loc-answer]");
      if (!btn) return;
      answer = btn.dataset.locAnswer;
      dialog.close();
    };
    dialog.addEventListener("click", onClick);
    dialog.addEventListener(
      "close",
      () => {
        dialog.removeEventListener("click", onClick);
        // 바깥을 눌러 닫으면 '나중에'로 보고, 다음에 다시 물어봐요.
        if (answer) setConsent(answer);
        resolve(answer === "yes");
      },
      { once: true }
    );
    dialog.showModal();
  });
}

function browserPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: "unsupported" });
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
}

const REASON_TEXT = {
  off: "위치 사용에 동의하지 않아서",
  later: "아직 위치 사용을 정하지 않아서",
  blocked: "브라우저에서 위치 권한이 막혀 있어서",
  unsupported: "이 브라우저는 위치 찾기를 지원하지 않아서",
  fail: "위치를 찾지 못해서",
};

// 기본 위치일 때 화면에 보여줄 한 줄 설명
export function reasonText(loc) {
  if (!loc?.isDefault) return "";
  const why = REASON_TEXT[loc.reason] || "";
  const fix = loc.reason === "blocked" ? " 주소창 왼쪽 자물쇠(ⓘ) → 위치 → 허용으로 바꿔 주세요." : "";
  return `${why} ${DEFAULT_LOC.label} 기준으로 보여줘요.${fix}`;
}

export const placeLabel = (loc) => (loc?.isDefault ? DEFAULT_LOC.label : loc?.place || "내 위치");

/**
 * 지금 위치를 돌려줘요. 실패해도 항상 { lat, lon } 이 있는 값을 돌려줘요.
 * - ask: 아직 동의를 안 받았으면 동의 창을 띄울지
 * - reask: '아니요'라고 했어도 다시 물어볼지 (사용자가 '내 위치' 버튼을 직접 눌렀을 때)
 * - fresh: 저장해 둔 위치 말고 새로 찾을지
 */
export function getLocation({ ask = true, reask = false, fresh = false } = {}) {
  if (!fresh && current && !current.isDefault && Date.now() - current.at < FRESH_MS) return Promise.resolve(current);
  if (pending) return pending;
  pending = (async () => {
    let c = consent();
    if ((c === null && ask) || (c === "no" && reask)) c = (await askConsent()) ? "yes" : consent();
    if (c !== "yes") return { ...DEFAULT_LOC, reason: c === "no" ? "off" : "later" };
    try {
      const p = await browserPosition();
      const loc = { lat: p.coords.latitude, lon: p.coords.longitude, label: "내 위치", isDefault: false, at: Date.now() };
      loc.place = await placeName(loc.lat, loc.lon);
      current = loc;
      announce(loc);
      return loc;
    } catch (e) {
      const reason = e?.code === 1 ? "blocked" : e?.code === "unsupported" ? "unsupported" : "fail";
      return { ...DEFAULT_LOC, reason };
    }
  })().finally(() => (pending = null));
  return pending;
}

// ===== 좌표 → 동네 이름 (오픈스트리트맵 Nominatim, 키 없음) =====
// 같은 동네는 다시 묻지 않도록 화면이 열려 있는 동안 기억해요.
const names = new Map();
export async function placeName(lat, lon) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (names.has(key)) return names.get(key);
  const t = withTimeout(6000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=ko&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    const a = (await getJSON(url, { signal: t.signal })).address || {};
    const big = a.borough || a.county || a.city_district || a.city || a.town || a.province || a.state;
    const small = a.quarter || a.suburb || a.neighbourhood || a.village || a.town;
    const name = [big, small].filter((x, i, arr) => x && arr.indexOf(x) === i).join(" ") || "내 위치";
    names.set(key, name);
    return name;
  } catch {
    return "내 위치";
  } finally {
    t.done();
  }
}
