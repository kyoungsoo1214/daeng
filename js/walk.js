// 산책 도우미 (무료 기능)
// 1) 지금 산책하기 좋은지: 날씨 + 미세먼지 (기상청·에어코리아, 키가 없으면 Open-Meteo)
// 2) 산책 기록: 시간, 거리(GPS), 배변 체크 → 건강수첩에 함께 저장돼서 가족도 볼 수 있어요.
import { $, $$, escapeHTML, ymd, kindById, toast } from "./util.js";
import * as S from "./care/store.js";
import { getWalkWeather, SIDO, airPref, setAirPref } from "./weather.js";
import { getLocation, onLocationChange, placeLabel, reasonText } from "./location.js";

// ===== 날씨 =====
function weatherLabel({ rain, sky, thunder }) {
  if (thunder) return ["⛈️", "뇌우"];
  if (rain === 1) return ["🌧️", "비"];
  if (rain === 2) return ["🌨️", "비/눈"];
  if (rain === 3) return ["❄️", "눈"];
  if (rain === 4) return ["🌦️", "소나기"];
  if (sky === 1) return ["☀️", "맑음"];
  if (sky === 3) return ["⛅", "구름 많음"];
  return ["☁️", "흐림"];
}

// 미세먼지 등급: 환경부 예보 등급 기준 (㎍/㎥)
const PM10_GRADE = (v) => (v <= 30 ? 0 : v <= 80 ? 1 : v <= 150 ? 2 : 3);
const PM25_GRADE = (v) => (v <= 15 ? 0 : v <= 35 ? 1 : v <= 75 ? 2 : 3);
const GRADE_NAME = ["좋음", "보통", "나쁨", "매우나쁨"];

// 0: 좋아요, 1: 주의, 2: 피하세요
function judge({ feels, pm10, pm25, precip, rain, thunder, wind }) {
  const reasons = [];
  let level = 0;
  const bump = (l, msg) => {
    level = Math.max(level, l);
    reasons.push({ l, msg });
  };
  if (feels >= 33) bump(2, `체감 ${Math.round(feels)}°C로 너무 더워요. 바닥이 뜨거워 발바닥 화상과 열사병 위험이 있어요.`);
  else if (feels >= 28) bump(1, `체감 ${Math.round(feels)}°C예요. 그늘 위주로 짧게, 물을 꼭 챙기세요.`);
  if (feels <= -10) bump(2, `체감 ${Math.round(feels)}°C로 아주 추워요. 짧게 다녀오거나 실내 놀이를 추천해요.`);
  else if (feels <= 0) bump(1, `체감 ${Math.round(feels)}°C예요. 작은 아이·털이 짧은 아이는 옷을 입히고, 눈길의 염화칼슘을 조심하세요.`);
  if (pm10 != null && PM10_GRADE(pm10) >= 2) bump(PM10_GRADE(pm10) === 3 ? 2 : 1, `미세먼지 ${GRADE_NAME[PM10_GRADE(pm10)]} (${Math.round(pm10)}㎍/㎥)`);
  if (pm25 != null && PM25_GRADE(pm25) >= 2) bump(PM25_GRADE(pm25) === 3 ? 2 : 1, `초미세먼지 ${GRADE_NAME[PM25_GRADE(pm25)]} (${Math.round(pm25)}㎍/㎥)`);
  if (thunder) bump(2, "천둥·번개가 칠 수 있어요.");
  else if (precip >= 4) bump(2, "비나 눈이 많이 와요.");
  else if (precip > 0.2 || rain > 0) bump(1, "비나 눈이 와요. 우비와 발 닦을 수건을 챙기세요.");
  if (wind >= 40) bump(1, "바람이 강해요.");
  return { level, reasons };
}

const VERDICT = [
  { emoji: "😊", text: "산책하기 좋아요!", cls: "safe" },
  { emoji: "😐", text: "짧게, 조심해서 다녀오세요", cls: "caution" },
  { emoji: "😣", text: "오늘은 실내 놀이를 추천해요", cls: "danger" },
];

const SOURCE_TEXT = {
  kma: `<a href="https://www.data.go.kr/data/15084084/openapi.do" target="_blank" rel="noopener">기상청 단기예보</a>`,
  airkorea: `<a href="https://www.data.go.kr/data/15073861/openapi.do" target="_blank" rel="noopener">한국환경공단 에어코리아</a> (실시간 측정값, 확정 전 자료)`,
  "open-meteo": `<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0, 개발용)`,
};

let loc = null;
let weatherCache = null;

// 위치 줄: "📍 역삼동 기준" / 기본 위치면 이유와 '내 위치 쓰기' 버튼
function locLineHTML() {
  if (!loc.isDefault) return `<p class="loc-line small">📍 <strong>${escapeHTML(placeLabel(loc))}</strong> 기준 <button class="link-btn" data-walk="relocate">위치 새로 찾기</button></p>`;
  return `<p class="loc-line small">📍 ${escapeHTML(reasonText(loc))} <button class="link-btn" data-walk="use-loc">내 위치 쓰기</button></p>`;
}

function airPicker(air) {
  if (!air?.sido) return "";
  const pref = airPref() || {};
  return `
    <details class="air-picker">
      <summary>미세먼지 지역: ${escapeHTML(air.label)} · 바꾸기</summary>
      <div class="form-row form">
        <label>시·도<select id="air-sido">${SIDO.map(([n]) => `<option${n === air.sido ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>측정소<select id="air-station">
          <option value="">전체 중간값</option>
          ${air.stations.map((s) => `<option${s === pref.station && air.sido === pref.sido ? " selected" : ""}>${escapeHTML(s)}</option>`).join("")}
        </select></label>
      </div>
    </details>`;
}

function renderWeather(data) {
  const c = data.current;
  const air = data.air || {};
  const { level, reasons } = judge({ ...c, pm10: air.pm10, pm25: air.pm25 });
  const v = VERDICT[level];
  const [wEmoji, wText] = weatherLabel(c);

  // 앞으로 12시간 중 산책하기 좋은 시간 (시간별 미세먼지 예보는 없어서 날씨만 봐요)
  const hours = data.hours.map((h) => ({ ...h, level: judge(h).level }));

  $("#walk-weather").innerHTML = `
    <div class="verdict ${v.cls}">
      <span class="verdict-emoji" aria-hidden="true">${v.emoji}</span>
      <span><strong>${v.text}</strong><br><span class="small">${escapeHTML(placeLabel(loc))} · ${wEmoji} ${wText}</span></span>
    </div>
    ${locLineHTML()}
    <div class="metrics">
      <div><span class="m-label">기온</span><strong>${Math.round(c.temp)}°</strong><span class="m-sub">체감 ${Math.round(c.feels)}°</span></div>
      <div><span class="m-label">미세먼지</span><strong>${air.pm10 != null ? GRADE_NAME[PM10_GRADE(air.pm10)] : "-"}</strong><span class="m-sub">${air.pm10 != null ? `${Math.round(air.pm10)}㎍/㎥` : ""}</span></div>
      <div><span class="m-label">초미세</span><strong>${air.pm25 != null ? GRADE_NAME[PM25_GRADE(air.pm25)] : "-"}</strong><span class="m-sub">${air.pm25 != null ? `${Math.round(air.pm25)}㎍/㎥` : ""}</span></div>
      <div><span class="m-label">바람</span><strong>${Math.round(c.wind)}</strong><span class="m-sub">km/h${c.humidity != null ? ` · 습도 ${Math.round(c.humidity)}%` : ""}</span></div>
    </div>
    ${reasons.length ? `<ul class="reason-list">${reasons.map((r) => `<li class="${r.l === 2 ? "danger-text" : ""}">${escapeHTML(r.msg)}</li>`).join("")}</ul>` : ""}
    ${airPicker(data.air)}
    <h4 class="sub-title">앞으로 12시간</h4>
    <div class="hours" role="list">
      ${hours
        .map((x) => `<span class="hour ${VERDICT[x.level].cls}" role="listitem" title="${VERDICT[x.level].text}${x.pop ? ` · 강수확률 ${x.pop}%` : ""}"><span>${x.hour}시</span><span>${weatherLabel(x)[0]}</span><span>${Math.round(x.temp)}°</span></span>`)
        .join("")}
    </div>
    ${data.notes.length ? `<p class="small caution-text">${data.notes.map(escapeHTML).join("<br>")}</p>` : ""}
    <p class="muted tiny">🟢 좋음 · 🟡 주의 · 🔴 피하기 — 미세먼지는 환경부 예보 등급, 기온 기준은 앱이 정한 참고값이에요. 여름엔 손등을 바닥에 7초 대 봐서 뜨거우면 산책을 미뤄 주세요.
    <br>날씨: ${SOURCE_TEXT[data.source.weather] || "-"}${data.source.air ? ` · 미세먼지: ${SOURCE_TEXT[data.source.air]}${air.dataTime ? ` ${escapeHTML(air.dataTime)} 기준` : ""}` : ""}</p>`;
}

// locOpts: location.js의 getLocation 옵션 (ask: 동의 창 띄우기, reask: '아니요'였어도 다시 묻기, fresh: 새로 찾기)
async function loadWeather(force = false, locOpts = { ask: false }) {
  const box = $("#walk-weather");
  if (!force && weatherCache && Date.now() - weatherCache.at < 10 * 60 * 1000) return renderWeather(weatherCache);
  box.innerHTML = `<p class="muted center">날씨 확인 중…</p>`;
  try {
    loc = await getLocation(locOpts);
    weatherCache = { ...(await getWalkWeather(loc.lat, loc.lon)), at: Date.now() };
    renderWeather(weatherCache);
  } catch (e) {
    console.error(e);
    box.innerHTML = `<p class="muted center">날씨를 못 불러왔어요. <button class="link-btn" data-walk="refresh">다시 시도</button></p>`;
  }
}

// ===== 산책 기록 =====
const walk = { state: "idle", startAt: 0, elapsedBefore: 0, resumedAt: 0, meters: 0, last: null, watchId: null, poop: 0, pee: 0, pets: new Set(), timer: null, wake: null, gps: "" };

const elapsedSec = () => Math.floor((walk.elapsedBefore + (walk.state === "running" ? Date.now() - walk.resumedAt : 0)) / 1000);
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function distance(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function onPosition(p) {
  if (walk.state !== "running") return;
  const { latitude: lat, longitude: lon, accuracy } = p.coords;
  walk.gps = accuracy <= 35 ? "ok" : "weak";
  if (accuracy > 35) return updateTracker(); // 너무 부정확한 위치는 버려요
  const pt = { lat, lon, t: p.timestamp };
  if (walk.last) {
    const d = distance(walk.last, pt);
    const sec = Math.max(1, (pt.t - walk.last.t) / 1000);
    if (d < 3) return; // 제자리 흔들림
    if (d / sec > 8) { walk.last = pt; return; } // 사람이 걷기엔 너무 빠른 이동(튐)
    walk.meters += d;
  }
  walk.last = pt;
  updateTracker();
}

async function keepScreenOn(on) {
  try {
    if (on && "wakeLock" in navigator) walk.wake = await navigator.wakeLock.request("screen");
    else if (!on && walk.wake) {
      await walk.wake.release();
      walk.wake = null;
    }
  } catch {}
}

function startWatch() {
  if (!navigator.geolocation) {
    walk.gps = "none";
    return;
  }
  walk.watchId = navigator.geolocation.watchPosition(onPosition, () => {
    walk.gps = "none";
    updateTracker();
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}

function stopWatch() {
  if (walk.watchId != null) navigator.geolocation.clearWatch(walk.watchId);
  walk.watchId = null;
  walk.last = null;
}

function updateTracker() {
  const s = elapsedSec();
  $("#walk-time").textContent = fmtTime(s);
  $("#walk-dist").textContent = (walk.meters / 1000).toFixed(2);
  $("#walk-poop").textContent = walk.poop;
  $("#walk-pee").textContent = walk.pee;
  const gpsText = { ok: "📍 위치 잡는 중", weak: "📍 위치 신호가 약해요", none: "📍 위치 권한이 없어서 시간만 기록해요", "": "" }[walk.gps];
  $("#walk-gps").textContent = walk.state === "idle" ? "" : gpsText;

  const st = walk.state;
  $("#walk-controls").innerHTML =
    st === "idle"
      ? `<button class="primary-btn big" data-walk="start">🦮 산책 시작</button>`
      : `<div class="btn-row grow">
          ${st === "running" ? `<button class="chip big-chip" data-walk="pause">⏸ 잠깐 멈춤</button>` : `<button class="chip big-chip" data-walk="resume">▶ 계속</button>`}
          <button class="primary-btn" data-walk="finish">🏁 산책 끝</button>
        </div>`;
  $$("#walk-pets input").forEach((i) => (i.disabled = st !== "idle"));
  $$("[data-walk='poop'], [data-walk='pee']").forEach((b) => (b.disabled = st === "idle"));
}

function renderPets() {
  const list = S.pets();
  if (!walk.pets.size) list.forEach((p) => walk.pets.add(p.id));
  $("#walk-pets").innerHTML = list.length
    ? list
        .map(
          (p) => `<label class="check-chip"><input type="checkbox" value="${p.id}" ${walk.pets.has(p.id) ? "checked" : ""}><span>${kindById(p.kind).emoji} ${escapeHTML(p.name)}</span></label>`
        )
        .join("")
    : `<p class="muted small">건강수첩에서 반려동물을 등록하면 산책 기록이 저장되고 가족도 볼 수 있어요. <a href="#care">등록하러 가기</a></p>`;
}

function renderHistory() {
  const recs = S.records({ type: "walk" });
  // 여러 마리가 같이 간 산책은 하나로 묶어서 보여줘요.
  const sessions = new Map();
  for (const r of recs) {
    const k = r.data.sessionId || r.id;
    if (!sessions.has(k)) sessions.set(k, { ...r, petIds: [] });
    sessions.get(k).petIds.push(r.petId);
  }
  const list = [...sessions.values()].sort((a, b) => b.createdAt - a.createdAt);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 6);
  const week = list.filter((s) => s.date >= ymd(weekAgo));
  const km = week.reduce((a, s) => a + (s.data.meters || 0), 0) / 1000;
  const min = week.reduce((a, s) => a + (s.data.seconds || 0), 0) / 60;

  $("#walk-week").innerHTML = `
    <div><strong>${week.length}</strong><span>번</span></div>
    <div><strong>${km.toFixed(1)}</strong><span>km</span></div>
    <div><strong>${Math.round(min)}</strong><span>분</span></div>`;

  $("#walk-history").innerHTML =
    list
      .slice(0, 20)
      .map((s) => {
        const pets = s.petIds.map((id) => S.petById(id)).filter(Boolean).map((p) => kindById(p.kind).emoji + escapeHTML(p.name)).join(", ");
        const [, m, d] = s.date.split("-");
        return `<li class="rec-line">
          <span><strong>${Number(m)}/${Number(d)} ${s.time}</strong> · ${Math.round(s.data.seconds / 60)}분${s.data.meters ? ` · ${(s.data.meters / 1000).toFixed(2)}km` : ""}${s.data.poop ? ` · 💩${s.data.poop}` : ""}${s.data.pee ? ` · 💧${s.data.pee}` : ""}
          <br><span class="muted small">${pets}${s.by ? ` · ${escapeHTML(S.memberLabel(s.by))}` : ""}</span></span>
          <button class="icon-btn small" data-walk="delete" data-session="${escapeHTML(s.data.sessionId || s.id)}" aria-label="산책 기록 삭제">🗑️</button>
        </li>`;
      })
      .join("") || `<li class="muted small">아직 산책 기록이 없어요.</li>`;
}

function finishWalk() {
  const seconds = elapsedSec();
  stopWatch();
  clearInterval(walk.timer);
  keepScreenOn(false);
  const petIds = [...walk.pets].filter((id) => S.petById(id) && !S.petById(id).deleted);

  if (seconds < 30) {
    toast("30초보다 짧은 산책은 저장하지 않았어요.");
  } else if (!petIds.length) {
    toast(`${Math.round(seconds / 60)}분 산책했어요! 반려동물을 등록하면 기록이 저장돼요.`);
  } else {
    const start = new Date(walk.startAt);
    const sessionId = `walk-${walk.startAt}`;
    const data = { seconds, meters: Math.round(walk.meters), poop: walk.poop, pee: walk.pee, sessionId };
    const time = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
    petIds.forEach((petId) => S.addRecord({ petId, type: "walk", date: ymd(start), time, data }));
    toast(`산책 저장! ${Math.round(seconds / 60)}분 · ${(walk.meters / 1000).toFixed(2)}km 🐾`);
  }
  Object.assign(walk, { state: "idle", startAt: 0, elapsedBefore: 0, resumedAt: 0, meters: 0, poop: 0, pee: 0, gps: "" });
  updateTracker();
  renderHistory();
}

export function initWalk() {
  $("#view-walk").addEventListener("click", (e) => {
    const act = e.target.closest("[data-walk]")?.dataset.walk;
    if (!act) return;
    if (act === "refresh" || act === "relocate") loadWeather(true, { ask: false, fresh: true });
    if (act === "use-loc") loadWeather(true, { ask: true, reask: true, fresh: true });
    if (act === "start") {
      Object.assign(walk, { state: "running", startAt: Date.now(), resumedAt: Date.now(), elapsedBefore: 0, meters: 0, poop: 0, pee: 0, gps: "ok" });
      startWatch();
      keepScreenOn(true);
      walk.timer = setInterval(updateTracker, 1000);
    }
    if (act === "pause") {
      walk.elapsedBefore += Date.now() - walk.resumedAt;
      walk.state = "paused";
      walk.last = null;
    }
    if (act === "resume") {
      walk.resumedAt = Date.now();
      walk.state = "running";
    }
    if (act === "finish") finishWalk();
    if (act === "poop") walk.poop++;
    if (act === "pee") walk.pee++;
    if (act === "delete" && confirm("이 산책 기록을 지울까요?")) {
      const sid = e.target.closest("[data-session]").dataset.session;
      S.records({ type: "walk" }).filter((r) => (r.data.sessionId || r.id) === sid).forEach((r) => S.remove("records", r.id));
      renderHistory();
    }
    updateTracker();
  });

  // 미세먼지 지역 바꾸기 (시·도를 바꾸면 측정소는 '전체 중간값'으로)
  $("#walk-weather").addEventListener("change", (e) => {
    if (e.target.id === "air-sido") setAirPref({ sido: e.target.value, station: "" });
    else if (e.target.id === "air-station") setAirPref({ sido: $("#air-sido").value, station: e.target.value });
    else return;
    loadWeather(true);
  });

  $("#walk-pets").addEventListener("change", (e) => {
    if (e.target.checked) walk.pets.add(e.target.value);
    else walk.pets.delete(e.target.value);
  });

  // 화면을 다시 켰을 때 화면 켜짐 유지를 다시 요청해요.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && walk.state === "running") keepScreenOn(true);
  });

  S.onChange(() => {
    if ($("#view-walk").classList.contains("is-active") && walk.state === "idle") {
      renderPets();
      renderHistory();
    }
  });

  // 다른 화면(주변·전단지)에서 위치가 바뀌면 날씨도 그 위치로 바꿔요.
  onLocationChange((next) => {
    if (!loc || (loc.lat === next.lat && loc.lon === next.lon)) return;
    loadWeather(true);
  });

  renderPets();
  updateTracker();
  renderHistory();
  loadWeather(false, { ask: true });
}

export function onWalkShown() {
  renderPets();
  renderHistory();
  if (weatherCache) loadWeather();
}
