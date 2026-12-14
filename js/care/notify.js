// 알림 (플러스)
// 1) 앱이 열려 있을 때: 정한 시간이 되면 브라우저 알림을 띄워요.
// 2) 앱이 닫혀 있어도: 일정을 휴대폰 캘린더 파일(.ics)로 내보내면 캘린더 앱이 알려줘요.
// (앱이 닫혀 있을 때 직접 푸시를 보내려면 서버가 필요해요.)
import { store, ymd, toast } from "../util.js";
import * as S from "./store.js";

const ON_KEY = "dn.care.notify";
const SENT_KEY = "dn.care.notified";

export const notifySupported = () => "Notification" in window;
export const notifyOn = () => notifySupported() && Notification.permission === "granted" && store.get(ON_KEY, false);

export async function enableNotify() {
  if (!notifySupported()) {
    toast("이 브라우저는 알림을 지원하지 않아요.");
    return false;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    toast("알림 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요.");
    return false;
  }
  store.set(ON_KEY, true);
  new Notification("댕냥이 알림이 켜졌어요 🐾", { body: "약·돌봄 시간이 되면 알려드릴게요. (앱이 열려 있을 때)" });
  return true;
}

export const disableNotify = () => store.set(ON_KEY, false);

function check() {
  if (!notifyOn()) return;
  const now = new Date();
  const today = ymd(now);
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const sent = store.get(SENT_KEY, {});
  if (sent.date !== today) {
    sent.date = today;
    sent.ids = [];
  }
  const fire = (id, title, body) => {
    if (sent.ids.includes(id)) return;
    sent.ids.push(id);
    new Notification(title, { body, tag: id });
  };

  for (const s of S.dueSchedules("all", today)) {
    if (s.time && s.time <= hhmm && !S.isScheduleDone(s, today)) {
      fire(`s-${s.id}`, `⏰ ${s.title} 시간이에요`, `${S.petById(s.petId)?.name || ""} · 주고 나면 앱에서 체크해 주세요.`);
    }
  }
  const doneRoutines = new Set(S.records({ type: "routine", date: today }).map((r) => r.routineId));
  for (const r of S.routines("all")) {
    if (r.time && r.time <= hhmm && !doneRoutines.has(r.id)) {
      fire(`r-${r.id}`, `${r.emoji || "🐾"} ${r.title} 할 시간이에요`, `${S.petById(r.petId)?.name || ""} · 아직 아무도 체크하지 않았어요.`);
    }
  }
  store.set(SENT_KEY, sent);
}

export function startNotifyLoop() {
  check();
  setInterval(check, 30000);
}

// ===== 휴대폰 캘린더(.ics) 내보내기 =====
const icsEscape = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const compactDate = (ds) => ds.replace(/-/g, "");

function rrule(rep) {
  if (!rep) return "";
  const freq = { day: "DAILY", week: "WEEKLY", month: "MONTHLY" }[rep.unit];
  return `RRULE:FREQ=${freq};INTERVAL=${Math.max(1, Number(rep.n) || 1)}`;
}

export function buildICS() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const events = [];
  const add = ({ uid, title, desc, date, time, rule }) => {
    const lines = ["BEGIN:VEVENT", `UID:${uid}@daengnyang`, `DTSTAMP:${stamp}`, `SUMMARY:${icsEscape(title)}`];
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    if (time) {
      const t = time.replace(":", "") + "00";
      lines.push(`DTSTART:${compactDate(date)}T${t}`, "DURATION:PT15M");
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, "TRIGGER:PT0M", "END:VALARM");
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(date)}`);
      // 시간이 없는 일정은 그날 오전 9시에 알려줘요.
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, "TRIGGER:PT9H", "END:VALARM");
    }
    if (rule) lines.push(rule);
    lines.push("END:VEVENT");
    events.push(lines.join("\r\n"));
  };

  const today = ymd(new Date());
  for (const s of S.schedules("all")) {
    if (!s.repeat && s.startDate < today) continue;
    const pet = S.petById(s.petId)?.name || "";
    add({ uid: `s-${s.id}`, title: `[${pet}] ${s.title}`, desc: `댕냥이 정기 일정 · ${S.repeatLabel(s.repeat)}`, date: s.startDate, time: s.time, rule: rrule(s.repeat) });
  }
  for (const r of S.routines("all")) {
    if (!r.time) continue;
    const pet = S.petById(r.petId)?.name || "";
    add({ uid: `r-${r.id}`, title: `[${pet}] ${r.title}`, desc: "댕냥이 매일 할 일", date: today, time: r.time, rule: "RRULE:FREQ=DAILY" });
  }

  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//daengnyang//care//KO", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
}

export function downloadICS() {
  const ics = buildICS();
  const count = (ics.match(/BEGIN:VEVENT/g) || []).length;
  if (!count) {
    toast("내보낼 일정이 없어요. 정기 일정이나 시간이 있는 할 일을 먼저 추가해 주세요.");
    return;
  }
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "댕냥이-일정.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`일정 ${count}개를 캘린더 파일로 만들었어요.`);
}
