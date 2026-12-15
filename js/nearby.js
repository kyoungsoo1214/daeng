// 주변: 동물병원·애견카페·용품점을 지도에 보여줘요.
// 지도: Leaflet + 오픈스트리트맵(OSM) 타일 / 장소 자료: Overpass API — 모두 무료, 키 없음.
import { $, $$, escapeHTML, store } from "./util.js";
import { DEFAULT_LOC, getLocation, onLocationChange, placeLabel, reasonText } from "./location.js";

const LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
const DEFAULT_CENTER = { lat: DEFAULT_LOC.lat, lon: DEFAULT_LOC.lon, label: DEFAULT_LOC.label };

// Overpass 서버는 가끔 붐벼요. 여러 곳에 동시에 물어보고 먼저 답한 곳을 써요.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const TYPES = {
  vet: { name: "동물병원", emoji: "🏥", color: "#d9534f", kakao: "동물병원" },
  cafe: { name: "애견·고양이 카페", emoji: "☕", color: "#8a5a2b", kakao: "애견카페" },
  shop: { name: "용품점·미용", emoji: "🛍️", color: "#2f7d5b", kakao: "애견용품" },
};

let map = null;
let markersLayer = null;
let places = [];
let placeFilter = "all";
let center = { ...DEFAULT_CENTER };
let meMarker = null;
let searchNo = 0;

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = LEAFLET_JS;
    s.onload = resolve;
    s.onerror = () => reject(new Error("지도 라이브러리를 못 불러왔어요"));
    document.head.append(s);
  });
}

// 카페 이름으로 거르는 일을 서버에 맡기면 아주 느려요.
// 그래서 주변 카페를 다 받아온 뒤, 이름이나 '반려견 동반' 태그로 앱에서 직접 걸러요.
// '멍', '냥' 한 글자나 'petit'처럼 우연히 겹치는 이름은 빼려고 키워드를 좁혀 두었어요.
const PET_CAFE_NAME = /애견|반려|펫|고양이|강아지|댕댕|도그|캣|\b(dogs?|cats?|pets?|puppy|kitty)\b/i;
const NOT_PET = /핫도그|hot ?dog|카펫/i;
const nameLooksPet = (name = "") => PET_CAFE_NAME.test(name) && !NOT_PET.test(name);
const isPetCafe = (t) => nameLooksPet(t.name) || /^(yes|designated)$/.test(t.dog || "");

function buildQuery({ lat, lon }, radius) {
  const a = `(around:${radius},${lat},${lon})`;
  return `[out:json][timeout:25];
(
  nwr["amenity"="veterinary"]${a};
  nwr["amenity"="cafe"]${a};
  nwr["shop"="pet"]${a};
  nwr["shop"="pet_grooming"]${a};
);
out tags center;`;
}

async function fetchOverpass(query) {
  const controllers = OVERPASS.map(() => new AbortController());
  const timer = setTimeout(() => controllers.forEach((c) => c.abort()), 30000);
  try {
    return await Promise.any(
      OVERPASS.map(async (url, i) => {
        const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal: controllers[i].signal });
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        const json = await res.json();
        controllers.forEach((c, j) => j !== i && c.abort()); // 나머지 요청은 취소
        return json;
      })
    );
  } finally {
    clearTimeout(timer);
  }
}

function typeOf(tags) {
  if (tags.amenity === "veterinary") return "vet";
  if (tags.amenity === "cafe") return "cafe";
  return "shop";
}

function distanceM(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const fmtDist = (m) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`);

function addressOf(t) {
  if (t["addr:full"]) return t["addr:full"];
  const parts = [t["addr:city"], t["addr:district"], t["addr:street"], t["addr:housenumber"]].filter(Boolean);
  return parts.join(" ");
}

function toPlace(el) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat == null) return null;
  const type = typeOf(t);
  if (type === "cafe" && !isPetCafe(t)) return null;
  return {
    id: `${el.type}/${el.id}`,
    type,
    name: t["name:ko"] || t.name || `이름 없는 ${TYPES[type].name}`,
    lat,
    lon,
    address: addressOf(t),
    phone: t.phone || t["contact:phone"] || "",
    hours: t.opening_hours || "",
    petFriendlyOnly: type === "cafe" && !nameLooksPet(t.name),
    dist: distanceM(center, { lat, lon }),
  };
}

function iconFor(type) {
  return L.divIcon({
    className: "place-pin",
    html: `<span style="background:${TYPES[type].color}"><b>${TYPES[type].emoji}</b></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 30],
    popupAnchor: [0, -28],
  });
}

function kakaoLink(p, kind = "map") {
  return `https://map.kakao.com/link/${kind}/${encodeURIComponent(p.name)},${p.lat},${p.lon}`;
}

function popupHTML(p) {
  return `<strong>${escapeHTML(p.name)}</strong><br>${TYPES[p.type].name} · ${fmtDist(p.dist)}
    ${p.address ? `<br>${escapeHTML(p.address)}` : ""}
    <br><a href="${kakaoLink(p)}" target="_blank" rel="noopener">카카오맵</a> · <a href="${kakaoLink(p, "to")}" target="_blank" rel="noopener">길찾기</a>`;
}

const visiblePlaces = () => places.filter((p) => placeFilter === "all" || p.type === placeFilter);

function render() {
  const list = visiblePlaces();
  markersLayer.clearLayers();
  list.forEach((p) => {
    p.marker = L.marker([p.lat, p.lon], { icon: iconFor(p.type), title: p.name }).bindPopup(popupHTML(p));
    markersLayer.addLayer(p.marker);
  });

  $("#place-list").innerHTML = list.length
    ? list
        .slice(0, 60)
        .map(
          (p) => `
      <li class="row-card static place" data-place-id="${p.id}">
        <span class="row-emoji" aria-hidden="true">${TYPES[p.type].emoji}</span>
        <span class="row-body">
          <button class="row-title as-link" data-focus="${p.id}">${escapeHTML(p.name)}</button>
          <span class="row-desc">${TYPES[p.type].name}${p.petFriendlyOnly ? " (반려동물 동반 가능)" : ""} · ${fmtDist(p.dist)}${p.address ? ` · ${escapeHTML(p.address)}` : ""}</span>
          ${p.hours ? `<span class="row-desc">🕒 ${escapeHTML(p.hours)}</span>` : ""}
          <span class="shop-links">
            <a class="chip" href="${kakaoLink(p)}" target="_blank" rel="noopener">카카오맵</a>
            <a class="chip" href="${kakaoLink(p, "to")}" target="_blank" rel="noopener">길찾기</a>
            ${p.phone ? `<a class="chip" href="tel:${escapeHTML(p.phone.replace(/[^0-9+]/g, ""))}">📞 전화</a>` : ""}
          </span>
        </span>
      </li>`
        )
        .join("")
    : `<li class="empty">이 근처에서 찾은 곳이 없어요.<br>반경을 넓히거나 아래 지도 앱 링크로 찾아보세요.</li>`;
}

// area: 내 동네 이름이 있으면 "역삼동 동물병원"처럼 붙여서 검색해요.
function renderExternalLinks(area = "") {
  $("#external-links").innerHTML = Object.values(TYPES)
    .map((t) => ({ ...t, q: encodeURIComponent(`${area} ${t.kakao}`.trim()) }))
    .map(
      (t) => `
      <span class="ext-row">${t.emoji} ${t.name}
        <a class="chip" href="https://map.kakao.com/?q=${t.q}" target="_blank" rel="noopener">카카오맵</a>
        <a class="chip" href="https://map.naver.com/p/search/${t.q}" target="_blank" rel="noopener">네이버지도</a>
      </span>`
    )
    .join("");
}

// 한 번 찾은 결과는 하루 동안 저장해 두고 다시 써요. (같은 동네·같은 반경일 때)
const CACHE_PREFIX = "dn.places.";
const CACHE_MS = 24 * 60 * 60 * 1000;
const cacheKey = (c, r) => `${CACHE_PREFIX}${c.lat.toFixed(3)},${c.lon.toFixed(3)},${r}`;

function showResults(found) {
  places = found;
  if (places.length) {
    const bounds = L.latLngBounds([[center.lat, center.lon], ...places.map((p) => [p.lat, p.lon])]);
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
  }
  const count = (t) => places.filter((p) => p.type === t).length;
  $("#nearby-status").textContent = `동물병원 ${count("vet")} · 카페 ${count("cafe")} · 용품점 ${count("shop")}곳을 찾았어요.`;
  render();
}

async function search() {
  const myNo = ++searchNo;
  const radius = Number($("#radius").value);
  const status = $("#nearby-status");
  const key = cacheKey(center, radius);

  const cached = store.get(key, null);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    showResults(cached.places.map((p) => ({ ...p, dist: distanceM(center, p) })));
    return;
  }

  status.textContent = `${center.label || "이 지역"} 주변 ${radius / 1000}km를 찾는 중… (조금 걸릴 수 있어요)`;
  $("#search-here-btn").disabled = true;

  try {
    let json;
    try {
      json = await fetchOverpass(buildQuery(center, radius));
    } catch {
      if (myNo !== searchNo) return;
      status.textContent = "서버가 붐벼서 한 번 더 시도하는 중…";
      await new Promise((r) => setTimeout(r, 2000));
      json = await fetchOverpass(buildQuery(center, radius));
    }
    if (myNo !== searchNo) return;

    // OSM에는 같은 가게가 점(node)과 건물(way)로 두 번 들어 있기도 해요. 이름이 같고 50m 안이면 하나로 봐요.
    const found = [];
    for (const p of json.elements.map(toPlace).filter(Boolean).sort((a, b) => a.dist - b.dist)) {
      const dup = found.some((q) => q.id === p.id || (q.name === p.name && distanceM(q, p) < 50));
      if (!dup) found.push(p);
    }
    store.set(key, { at: Date.now(), places: found });
    showResults(found);
  } catch (e) {
    console.error(e);
    if (myNo !== searchNo) return;
    places = [];
    render();
    $("#place-list").innerHTML = `<li class="empty">지도 자료 서버가 지금 바빠서 못 찾았어요.<br>잠시 뒤 '이 지역 다시 찾기'를 누르거나 아래 지도 앱 링크를 써 주세요.</li>`;
    status.textContent = "지도 자료 서버가 지금 바빠요.";
  } finally {
    if (myNo === searchNo) $("#search-here-btn").disabled = false;
  }
}

// 지도 가운데를 내 위치(또는 기본 위치)로 옮기고 찾아요.
function useLocation(loc) {
  center = { lat: loc.lat, lon: loc.lon, label: placeLabel(loc) };
  map.setView([center.lat, center.lon], 14);
  if (meMarker) meMarker.remove();
  meMarker = null;
  const line = $("#nearby-loc");
  if (loc.isDefault) {
    line.innerHTML = `📍 ${escapeHTML(reasonText(loc))} <button class="link-btn" data-loc="use">내 위치 쓰기</button>`;
  } else {
    meMarker = L.circleMarker([center.lat, center.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#3b82f6", fillOpacity: 1 })
      .addTo(map)
      .bindPopup("내 위치");
    line.innerHTML = `📍 <strong>${escapeHTML(center.label)}</strong> 기준으로 찾았어요.`;
  }
  renderExternalLinks(loc.isDefault || loc.place === "내 위치" ? "" : loc.place);
  search();
}

async function locate(opts) {
  $("#nearby-status").textContent = "내 위치를 찾는 중…";
  useLocation(await getLocation(opts));
}

export async function initNearby() {
  renderExternalLinks();
  try {
    await loadLeaflet();
  } catch (e) {
    $("#nearby-status").textContent = e.message;
    return;
  }

  map = L.map("map", { zoomControl: true }).setView([center.lat, center.lon], 14);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자',
  }).addTo(map);
  markersLayer = L.layerGroup().addTo(map);

  $$("#place-chips [data-place]").forEach((chip) =>
    chip.addEventListener("click", () => {
      placeFilter = chip.dataset.place;
      $$("#place-chips [data-place]").forEach((c) => c.classList.toggle("is-active", c === chip));
      render();
    })
  );
  const askAgain = () => locate({ ask: true, reask: true, fresh: true });
  $("#locate-btn").addEventListener("click", askAgain);
  $("#nearby-loc").addEventListener("click", (e) => e.target.closest("[data-loc='use']") && askAgain());
  $("#radius").addEventListener("change", search);
  $("#search-here-btn").addEventListener("click", () => {
    const c = map.getCenter();
    center = { lat: c.lat, lon: c.lng, label: "지도 가운데" };
    $("#nearby-loc").textContent = "📍 지도 가운데를 기준으로 찾았어요.";
    search();
  });

  // 산책 화면 등에서 위치를 새로 찾으면, 지도를 직접 옮기지 않았을 때만 따라가요.
  onLocationChange((next) => {
    if (center.label === "지도 가운데" || (center.lat === next.lat && center.lon === next.lon)) return;
    useLocation(next);
  });
  $("#place-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-focus]");
    const p = btn && places.find((x) => x.id === btn.dataset.focus);
    if (!p) return;
    map.setView([p.lat, p.lon], 17);
    p.marker?.openPopup();
    $("#map").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  locate({ ask: true });
}

// 숨겨져 있던 지도가 다시 보이면 크기를 다시 계산해야 해요.
export function onNearbyShown() {
  if (map) setTimeout(() => map.invalidateSize(), 50);
}
