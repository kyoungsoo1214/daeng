// 산책용 날씨·미세먼지 가져오기
//
// 키가 서버(.env 또는 Vercel 환경변수)에 있으면 → 기상청 단기예보 + 에어코리아 (무료·상업 이용 가능)
// 키가 없거나 실패하면 → Open-Meteo (키 없음, 비상업용 · 개발할 때만)
// 어느 쪽이든 아래 같은 모양으로 돌려줘요.
//   { current: { temp, feels, humidity, precip, rain, sky, wind, thunder },
//     hours: [{ hour, temp, feels, precip, pop, rain, sky, wind, thunder }],
//     air: { pm10, pm25, label, sido, stations, dataTime } | null,
//     source: { weather, air }, notes: [] }
// rain: 0 없음 · 1 비 · 2 비/눈 · 3 눈 · 4 소나기 / sky: 1 맑음 · 3 구름많음 · 4 흐림 / wind: km/h
import { getJSON, withTimeout, store } from "./util.js";
import { OPEN_METEO_KEY } from "./config.js";

// ===== 서버에 키가 있는지 =====
let statusPromise = null;
export function keyStatus() {
  if (!statusPromise) {
    statusPromise = getJSON("/api/public?svc=status")
      .then((s) => ({ kma: !!s.kma, air: !!s.air }))
      .catch(() => ({ kma: false, air: false })); // 서버 없이 파일만 올린 경우
  }
  return statusPromise;
}

// 공공데이터 응답 읽기: 키 오류 등은 JSON이 아니라 XML로 올 때가 있어요.
async function callPublic(params) {
  const t = withTimeout(15000);
  try {
    const res = await fetch(`/api/public?${new URLSearchParams(params)}`, { signal: t.signal });
    const text = await res.text();
    if (text.trim().startsWith("<")) {
      const msg = text.match(/<returnAuthMsg>([^<]+)/)?.[1] || text.match(/<resultMsg>([^<]+)/)?.[1] || "알 수 없는 오류";
      throw new Error(msg);
    }
    const json = JSON.parse(text);
    if (json.error) throw new Error(json.error);
    const header = json.response?.header;
    if (header && header.resultCode !== "00") {
      const err = new Error(header.resultMsg || header.resultCode);
      err.code = header.resultCode;
      throw err;
    }
    const items = json.response?.body?.items;
    return Array.isArray(items) ? items : items?.item || [];
  } finally {
    t.done();
  }
}

// ===== 기상청 격자 좌표 (위도·경도 → nx, ny) =====
// 기상청이 공개한 람베르트 정각원추도법 변환식이에요.
export function toKmaGrid(lat, lon) {
  const RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0, OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136;
  const D = Math.PI / 180;
  const re = RE / GRID;
  const slat1 = SLAT1 * D, slat2 = SLAT2 * D, olon = OLON * D, olat = OLAT * D;
  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (re * sf) / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * D * 0.5);
  ra = (re * sf) / Math.pow(ra, sn);
  let theta = lon * D - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5) };
}

// 한국 시간 기준 날짜·시각 (기기 시간대와 상관없이)
function kst(offsetMin = 0) {
  const d = new Date(Date.now() + 9 * 3600 * 1000 + offsetMin * 60000);
  const p = (n) => String(n).padStart(2, "0");
  return { date: `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`, hour: d.getUTCHours(), min: d.getUTCMinutes() };
}

// 초단기실황: 정시 자료가 조금 뒤에 나와서 40분 전 기준의 정시를 써요.
function ncstBase(hoursBack = 0) {
  const t = kst(-40 - hoursBack * 60);
  return { base_date: t.date, base_time: `${String(t.hour).padStart(2, "0")}00` };
}

// 단기예보: 하루 8번(02·05·08·11·14·17·20·23시) 발표, 발표 후 10분쯤 뒤부터 받을 수 있어요.
function vilageBase() {
  const t = kst(-10);
  const hours = [2, 5, 8, 11, 14, 17, 20, 23].filter((h) => h <= t.hour);
  if (hours.length) return { base_date: t.date, base_time: `${String(hours.at(-1)).padStart(2, "0")}00` };
  const y = kst(-10 - 24 * 60);
  return { base_date: y.date, base_time: "2300" };
}

// "강수없음", "1mm 미만", "30.0~50.0mm", "50.0mm 이상" 같은 글자를 숫자로
function parsePrecip(v) {
  if (v == null) return 0;
  const s = String(v);
  if (s.includes("없음")) return 0;
  if (s.includes("미만")) return 0.5;
  const n = parseFloat(s.replace(/[^0-9.~]/g, "").split("~")[0]);
  return Number.isFinite(n) ? n : 0;
}

// 초단기 강수형태(5 빗방울, 6 빗방울눈날림, 7 눈날림)를 단기 기준으로 맞춰요.
const normRain = (pty) => ({ 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 1, 6: 2, 7: 3 }[Number(pty)] ?? 0);

// 체감온도 계산 (기상청 공식): 겨울은 바람, 여름은 습도를 반영해요.
export function feelsLike(temp, windKmh, humidity) {
  if (temp <= 10 && windKmh >= 4.8) {
    const v = Math.pow(windKmh, 0.16);
    return 13.12 + 0.6215 * temp - 11.37 * v + 0.3965 * temp * v;
  }
  if (temp >= 20 && humidity != null) {
    const rh = humidity;
    const tw =
      temp * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
      Math.atan(temp + rh) - Math.atan(rh - 1.67633) +
      0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
    return -0.2442 + 0.55399 * tw + 0.45535 * temp - 0.0022 * tw * tw + 0.00278 * tw * temp + 3.0;
  }
  return temp;
}

async function kmaWeather(lat, lon) {
  const { nx, ny } = toKmaGrid(lat, lon);
  const common = { svc: "kma", dataType: "JSON", pageNo: 1, nx, ny };

  // 현재: 초단기실황 (자료가 아직 없으면 한 시간 전 걸로)
  let ncst;
  try {
    ncst = await callPublic({ ...common, op: "getUltraSrtNcst", numOfRows: 20, ...ncstBase(0) });
  } catch (e) {
    if (e.code !== "03") throw e;
    ncst = await callPublic({ ...common, op: "getUltraSrtNcst", numOfRows: 20, ...ncstBase(1) });
  }
  const obs = Object.fromEntries(ncst.map((i) => [i.category, i.obsrValue]));

  // 앞으로: 단기예보
  const fc = await callPublic({ ...common, op: "getVilageFcst", numOfRows: 1000, ...vilageBase() });
  const byTime = new Map();
  for (const i of fc) {
    const k = `${i.fcstDate}${i.fcstTime}`;
    if (!byTime.has(k)) byTime.set(k, { k });
    byTime.get(k)[i.category] = i.fcstValue;
  }
  const now = kst();
  const nowKey = `${now.date}${String(now.hour).padStart(2, "0")}00`;
  const hours = [...byTime.values()]
    .filter((h) => h.k > nowKey)
    .sort((a, b) => a.k.localeCompare(b.k))
    .slice(0, 12)
    .map((h) => {
      const temp = Number(h.TMP);
      const wind = Number(h.WSD || 0) * 3.6;
      const humidity = h.REH != null ? Number(h.REH) : null;
      return {
        hour: Number(h.k.slice(8, 10)),
        temp,
        feels: feelsLike(temp, wind, humidity),
        precip: parsePrecip(h.PCP),
        pop: Number(h.POP || 0),
        rain: normRain(h.PTY),
        sky: Number(h.SKY || 1),
        wind,
        thunder: false,
      };
    });

  const temp = Number(obs.T1H);
  const wind = Number(obs.WSD || 0) * 3.6;
  const humidity = obs.REH != null ? Number(obs.REH) : null;
  return {
    current: {
      temp,
      feels: feelsLike(temp, wind, humidity),
      humidity,
      precip: parseFloat(obs.RN1) || 0,
      rain: normRain(obs.PTY),
      sky: hours[0]?.sky ?? 1, // 실황에는 하늘 상태가 없어서 가장 가까운 예보 값을 써요
      wind,
      thunder: false,
    },
    hours,
  };
}

// ===== 에어코리아 =====
export const SIDO = [
  ["서울", 37.5665, 126.978], ["부산", 35.1796, 129.0756], ["대구", 35.8714, 128.6014], ["인천", 37.4563, 126.7052],
  ["광주", 35.1595, 126.8526], ["대전", 36.3504, 127.3845], ["울산", 35.5384, 129.3114], ["세종", 36.48, 127.289],
  ["경기", 37.275, 127.0094], ["강원", 37.8813, 127.7298], ["충북", 36.6424, 127.489], ["충남", 36.6588, 126.6728],
  ["전북", 35.8242, 127.148], ["전남", 34.8161, 126.4629], ["경북", 36.576, 128.5056], ["경남", 35.2383, 128.6925],
  ["제주", 33.4996, 126.5312],
];
const AIR_PREF = "dn.walk.air"; // { sido, station } 사용자가 고른 지역

// 시·도청 위치 중 가장 가까운 곳으로 대략 고르고, 사용자가 바꿀 수 있게 해요.
function guessSido(lat, lon) {
  let best = SIDO[0][0];
  let bestD = Infinity;
  for (const [name, a, b] of SIDO) {
    const d = (a - lat) ** 2 + ((b - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

export const airPref = () => store.get(AIR_PREF, null);
export const setAirPref = (p) => store.set(AIR_PREF, p);

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

async function airKorea(lat, lon) {
  const pref = airPref();
  const sido = pref?.sido || guessSido(lat, lon);
  const items = await callPublic({ svc: "air", op: "getCtprvnRltmMesureDnsty", returnType: "json", numOfRows: 300, pageNo: 1, sidoName: sido, ver: "1.0" });
  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null; // 점검 중이면 "-" 등으로 와요
  };
  const rows = items.map((i) => ({ station: i.stationName, pm10: num(i.pm10Value), pm25: num(i.pm25Value), dataTime: i.dataTime }));
  const stations = rows.map((r) => r.station).filter(Boolean).sort((a, b) => a.localeCompare(b, "ko"));
  const picked = pref?.station && rows.find((r) => r.station === pref.station);
  if (picked) return { pm10: picked.pm10, pm25: picked.pm25, label: `${sido} ${picked.station}`, sido, stations, dataTime: picked.dataTime };
  return {
    pm10: median(rows.map((r) => r.pm10).filter((v) => v != null)),
    pm25: median(rows.map((r) => r.pm25).filter((v) => v != null)),
    label: `${sido} 측정소 ${rows.length}곳 중간값`,
    sido,
    stations,
    dataTime: rows.find((r) => r.dataTime)?.dataTime || "",
  };
}

// ===== Open-Meteo (개발용 대체) =====
function meteoURL(host, params) {
  const h = OPEN_METEO_KEY ? `customer-${host}` : host;
  return `https://${h}/v1/${params}${OPEN_METEO_KEY ? `&apikey=${encodeURIComponent(OPEN_METEO_KEY)}` : ""}`;
}

function meteoCodeToKma(code) {
  if (code >= 95) return { rain: 1, sky: 4, thunder: true };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { rain: code >= 80 ? 4 : 1, sky: 4, thunder: false };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { rain: 3, sky: 4, thunder: false };
  return { rain: 0, sky: code === 0 ? 1 : code <= 2 ? 3 : 4, thunder: false };
}

async function meteoWeather(lat, lon) {
  const q = `latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=Asia%2FSeoul&forecast_hours=13`;
  const wx = await getJSON(
    meteoURL("api.open-meteo.com", `forecast?${q}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,wind_speed_10m`)
  );
  const c = wx.current;
  const h = wx.hourly;
  return {
    current: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, precip: c.precipitation, wind: c.wind_speed_10m, ...meteoCodeToKma(c.weather_code) },
    hours: h.time.slice(1, 13).map((time, i) => ({
      hour: Number(time.slice(11, 13)),
      temp: h.temperature_2m[i + 1],
      feels: h.apparent_temperature[i + 1],
      precip: h.precipitation[i + 1],
      pop: h.precipitation_probability[i + 1],
      wind: h.wind_speed_10m[i + 1],
      ...meteoCodeToKma(h.weather_code[i + 1]),
    })),
  };
}

async function meteoAir(lat, lon) {
  const q = `latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=Asia%2FSeoul`;
  const a = await getJSON(meteoURL("air-quality-api.open-meteo.com", `air-quality?${q}&current=pm10,pm2_5`));
  return { pm10: a.current.pm10, pm25: a.current.pm2_5, label: "모델 추정값", sido: null, stations: [], dataTime: "" };
}

// ===== 합치기 =====
export async function getWalkWeather(lat, lon) {
  const status = await keyStatus();
  const notes = [];
  let weather = null;
  let air = null;
  const source = {};

  if (status.kma) {
    try {
      weather = await kmaWeather(lat, lon);
      source.weather = "kma";
    } catch (e) {
      console.warn("기상청 실패", e);
      notes.push(`기상청 자료를 못 받아 임시 자료를 보여줘요. (${e.message}${/SERVICE_KEY|등록/.test(e.message) ? " · 새 키는 활성화까지 시간이 걸릴 수 있어요" : ""})`);
    }
  }
  if (!weather) {
    weather = await meteoWeather(lat, lon);
    source.weather = "open-meteo";
  }

  if (status.air) {
    try {
      air = await airKorea(lat, lon);
      source.air = "airkorea";
    } catch (e) {
      console.warn("에어코리아 실패", e);
      notes.push(`에어코리아 자료를 못 받았어요. (${e.message})`);
    }
  }
  if (!air) {
    air = await meteoAir(lat, lon).catch(() => null);
    source.air = air ? "open-meteo" : null;
  }

  return { ...weather, air, source, notes, status };
}
