// 건강수첩 데이터: 반려동물, 가족 구성원, 기록, 정기 일정, 매일 할 일
// 이 기기의 localStorage에 저장하고, 공유 파일로 다른 기기와 합칠 수 있어요.
import { store, uid, ymd, parseYmd } from "../util.js";

const KEY = "dn.care.v2";
const ME_KEY = "dn.care.me"; // "이 기기를 쓰는 사람"은 기기마다 달라서 따로 저장
const OLD_MEDS_KEY = "dn.meds.v1";

export const ROLES = {
  owner: { name: "보호자", emoji: "👑" },
  family: { name: "가족", emoji: "🏠" },
  sitter: { name: "펫시터", emoji: "🧑‍🍼" },
};

export const RECORD_TYPES = {
  med: { name: "약", emoji: "💊" },
  vaccine: { name: "예방접종", emoji: "💉" },
  weight: { name: "체중", emoji: "⚖️" },
  vet: { name: "병원", emoji: "🏥" },
  symptom: { name: "증상", emoji: "🤒" },
  routine: { name: "돌봄 체크", emoji: "✅" },
  walk: { name: "산책", emoji: "🦮" },
  note: { name: "메모", emoji: "📝" },
  expense: { name: "지출", emoji: "💰" },
};

// 가계부 항목 (병원 기록의 진료비는 '병원·약'으로 자동으로 들어가요)
export const EXPENSE_CATS = [
  { id: "food", name: "사료·간식", emoji: "🍖", color: "#e07a3f" },
  { id: "vet", name: "병원·약", emoji: "🏥", color: "#d9534f" },
  { id: "goods", name: "용품", emoji: "🛍️", color: "#2f7d5b" },
  { id: "grooming", name: "미용·목욕", emoji: "✂️", color: "#8e6bbf" },
  { id: "insurance", name: "보험", emoji: "🛡️", color: "#3b82f6" },
  { id: "care", name: "호텔·돌봄", emoji: "🏨", color: "#c99a2e" },
  { id: "etc", name: "기타", emoji: "📦", color: "#8a8178" },
];
export const SHARED_PET = "shared"; // 여러 아이가 같이 쓰는 지출

export const SYMPTOMS = ["구토", "설사", "기침", "식욕 없음", "기운 없음", "가려움", "절뚝거림", "눈곱·눈물", "귀 냄새", "물 많이 마심", "기타"];

const DEFAULT_ROUTINES = [
  { title: "아침밥", emoji: "🍚", time: "08:00" },
  { title: "저녁밥", emoji: "🍚", time: "19:00" },
  { title: "물 갈아주기", emoji: "💧", time: "" },
];

function emptyDB() {
  return { version: 2, household: { id: uid(), name: "우리집", createdAt: Date.now() }, members: [], pets: [], records: [], schedules: [], routines: [] };
}

// 예전 '약 달력' 기록을 새 구조로 옮겨요.
function migrateOldMeds(db) {
  const old = store.get(OLD_MEDS_KEY, null);
  if (!old || !old.pets?.length) return;
  const now = Date.now();
  for (const p of old.pets) {
    if (db.pets.some((x) => x.id === p.id)) continue;
    db.pets.push({ id: p.id, name: p.name, kind: p.kind || "dog", updatedAt: now });
    for (const r of DEFAULT_ROUTINES) db.routines.push({ id: uid(), petId: p.id, ...r, updatedAt: now });
  }
  for (const l of old.logs || []) {
    if (db.records.some((r) => r.id === l.id)) continue;
    db.records.push({
      id: l.id, petId: l.petId, type: "med", date: l.date, time: l.time || "", by: null,
      data: { name: l.med, memo: l.memo || "" }, createdAt: now, updatedAt: now,
    });
    if (l.nextDate) {
      db.schedules.push({
        id: uid(), petId: l.petId, title: l.med, type: "med", startDate: l.nextDate,
        repeat: null, time: "", updatedAt: now,
      });
    }
  }
  store.set(`${OLD_MEDS_KEY}.migrated`, old);
  try { localStorage.removeItem(OLD_MEDS_KEY); } catch {}
}

let db = store.get(KEY, null);
if (!db) {
  db = emptyDB();
  migrateOldMeds(db);
  store.set(KEY, db);
}

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

export function save() {
  const ok = store.set(KEY, db);
  listeners.forEach((fn) => fn());
  return ok;
}

export const getDB = () => db;
const alive = (x) => !x.deleted;

// ===== 사람 =====
export const members = () => db.members.filter(alive);
export const memberById = (id) => db.members.find((m) => m.id === id);
export const getMe = () => {
  const id = store.get(ME_KEY, null);
  return memberById(id) && alive(memberById(id)) ? id : null;
};
export const setMe = (id) => store.set(ME_KEY, id);
export const memberLabel = (id) => {
  const m = memberById(id);
  return m ? m.name : "누군가";
};

export function upsertMember(m) {
  const now = Date.now();
  if (!m.id) m = { ...m, id: uid() };
  const i = db.members.findIndex((x) => x.id === m.id);
  const next = { ...(i >= 0 ? db.members[i] : {}), ...m, updatedAt: now };
  if (i >= 0) db.members[i] = next;
  else db.members.push(next);
  save();
  return next;
}

// ===== 반려동물 =====
export const pets = () => db.pets.filter(alive);
export const petById = (id) => db.pets.find((p) => p.id === id);

export function upsertPet(p) {
  const now = Date.now();
  const isNew = !p.id;
  if (isNew) p = { ...p, id: uid() };
  const i = db.pets.findIndex((x) => x.id === p.id);
  const next = { ...(i >= 0 ? db.pets[i] : {}), ...p, updatedAt: now };
  if (i >= 0) db.pets[i] = next;
  else db.pets.push(next);
  if (isNew) {
    for (const r of DEFAULT_ROUTINES) db.routines.push({ id: uid(), petId: next.id, ...r, updatedAt: now });
  }
  save();
  return next;
}

// 지울 때는 바로 없애지 않고 'deleted' 표시만 해요. 그래야 공유 파일을 합칠 때 지운 게 되살아나지 않아요.
export function remove(collection, id) {
  const item = db[collection].find((x) => x.id === id);
  if (!item) return;
  item.deleted = true;
  item.updatedAt = Date.now();
  if (collection === "pets") {
    for (const c of ["records", "schedules", "routines"]) {
      db[c].forEach((x) => {
        if (x.petId === id && !x.deleted) {
          x.deleted = true;
          x.updatedAt = Date.now();
        }
      });
    }
  }
  save();
}

// ===== 기록 =====
export function addRecord({ petId, type, date, time = "", data = {}, scheduleId = null, routineId = null }) {
  const now = Date.now();
  const rec = { id: uid(), petId, type, date, time, by: getMe(), data, scheduleId, routineId, createdAt: now, updatedAt: now };
  db.records.push(rec);
  save();
  return rec;
}

export const records = (filter = {}) =>
  db.records
    .filter(alive)
    .filter((r) => (!filter.petId || filter.petId === "all" || r.petId === filter.petId))
    .filter((r) => (!filter.type || r.type === filter.type))
    .filter((r) => (!filter.date || r.date === filter.date))
    .filter((r) => (!filter.from || r.date >= filter.from))
    .filter((r) => (!filter.to || r.date <= filter.to));

// ===== 매일 할 일 =====
export const routines = (petId) => db.routines.filter(alive).filter((r) => !petId || petId === "all" || r.petId === petId);

export function upsertRoutine(r) {
  const now = Date.now();
  if (!r.id) r = { ...r, id: uid() };
  const i = db.routines.findIndex((x) => x.id === r.id);
  if (i >= 0) db.routines[i] = { ...db.routines[i], ...r, updatedAt: now };
  else db.routines.push({ ...r, updatedAt: now });
  save();
}

// ===== 정기 일정 =====
// repeat: null(한 번) | { unit: "day" | "week" | "month", n: 숫자 }
export const schedules = (petId) => db.schedules.filter(alive).filter((s) => !petId || petId === "all" || s.petId === petId);

export function upsertSchedule(s) {
  const now = Date.now();
  if (!s.id) s = { ...s, id: uid() };
  const i = db.schedules.findIndex((x) => x.id === s.id);
  if (i >= 0) db.schedules[i] = { ...db.schedules[i], ...s, updatedAt: now };
  else db.schedules.push({ ...s, updatedAt: now });
  save();
}

function addMonthsClamped(start, months) {
  const d = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(start.getDate(), last));
  return d;
}

// 이 일정이 dateStr에 해당하는지
export function occursOn(s, dateStr) {
  if (dateStr < s.startDate) return false;
  if (s.endDate && dateStr > s.endDate) return false;
  if (!s.repeat) return dateStr === s.startDate;
  const start = parseYmd(s.startDate);
  const day = parseYmd(dateStr);
  const n = Math.max(1, Number(s.repeat.n) || 1);
  if (s.repeat.unit === "month") {
    const months = (day.getFullYear() - start.getFullYear()) * 12 + (day.getMonth() - start.getMonth());
    return months % n === 0 && ymd(addMonthsClamped(start, months)) === dateStr;
  }
  const diff = Math.round((day - start) / 86400000);
  const step = s.repeat.unit === "week" ? 7 * n : n;
  return diff % step === 0;
}

export function nextOccurrence(s, fromStr) {
  const d = parseYmd(fromStr);
  for (let i = 0; i < 400; i++) {
    const ds = ymd(d);
    if (occursOn(s, ds)) return ds;
    d.setDate(d.getDate() + 1);
  }
  return null;
}

export const isScheduleDone = (s, dateStr) =>
  db.records.some((r) => alive(r) && r.scheduleId === s.id && r.data?.forDate === dateStr);

export function dueSchedules(petId, dateStr) {
  return schedules(petId).filter((s) => occursOn(s, dateStr));
}

// 지난 7일 동안 놓친 일정
export function missedSchedules(petId, todayStr) {
  const out = [];
  const d = parseYmd(todayStr);
  for (let i = 1; i <= 7; i++) {
    d.setDate(d.getDate() - 1);
    const ds = ymd(d);
    for (const s of dueSchedules(petId, ds)) if (!isScheduleDone(s, ds)) out.push({ schedule: s, date: ds });
  }
  return out;
}

export function repeatLabel(rep) {
  if (!rep) return "한 번";
  const n = Number(rep.n) || 1;
  if (rep.unit === "day") return n === 1 ? "매일" : `${n}일마다`;
  if (rep.unit === "week") return n === 1 ? "매주" : `${n}주마다`;
  return n === 1 ? "매달 같은 날" : `${n}달마다`;
}

// ===== 공유 파일 (내보내기 / 합치기) =====
export function exportShare() {
  return {
    app: "daengnyang",
    kind: "care-share",
    exportedAt: Date.now(),
    exportedBy: getMe(),
    data: db,
  };
}

// 같은 id는 더 나중에 고친 쪽(updatedAt이 큰 쪽)을 남겨요.
export function mergeShare(payload) {
  if (payload?.app !== "daengnyang" || payload?.kind !== "care-share" || !payload.data) {
    throw new Error("댕냥이 공유 파일이 아니에요.");
  }
  const incoming = payload.data;
  const stats = { added: 0, updated: 0 };
  for (const c of ["members", "pets", "records", "schedules", "routines"]) {
    for (const item of incoming[c] || []) {
      if (!item?.id) continue;
      const i = db[c].findIndex((x) => x.id === item.id);
      if (i < 0) {
        db[c].push(item);
        stats.added++;
      } else if ((item.updatedAt || 0) > (db[c][i].updatedAt || 0)) {
        db[c][i] = item;
        stats.updated++;
      }
    }
  }
  // 두 기기가 같은 '우리집'을 쓰도록, 먼저 만들어진 쪽 정보로 맞춰요.
  if (incoming.household?.createdAt && incoming.household.createdAt < db.household.createdAt) db.household = incoming.household;
  save();
  return stats;
}
