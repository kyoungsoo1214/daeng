// 오늘: 매일 할 일 체크 + 오늘 일정 + 놓친 일정 + 빠른 기록
import { escapeHTML, ymd, toast } from "../util.js";
import * as S from "./store.js";
import { openForm, field, petOptions, petLabel, byLabel, needPet, openRecordForm, fmtDate, recordSummary } from "./ui.js";

const timeOf = (ts) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function renderToday(el, { petId }) {
  if (needPet(el)) return;
  const today = ymd(new Date());
  const showPet = petId === "all";

  // 매일 할 일
  const routineRows = S.routines(petId)
    .sort((a, b) => (a.time || "99").localeCompare(b.time || "99"))
    .map((r) => {
      const done = S.records({ type: "routine", date: today }).find((x) => x.routineId === r.id);
      return `
      <li class="check-row${done ? " done" : ""}">
        <button class="check-btn" data-act="${done ? "undo-routine" : "do-routine"}" data-id="${done ? done.id : r.id}" aria-pressed="${!!done}" aria-label="${escapeHTML(r.title)} ${done ? "체크 취소" : "체크"}">${done ? "✅" : "⬜"}</button>
        <span class="check-main">
          <span>${r.emoji || "•"} ${escapeHTML(r.title)} ${showPet ? `<span class="muted small">${petLabel(r.petId)}</span>` : ""}</span>
          <span class="muted small">${done ? `${byLabel(done) || "체크함"} · ${timeOf(done.createdAt)}` : r.time ? `${r.time}까지` : "오늘 중"}</span>
        </span>
        <button class="icon-btn small" data-act="edit-routine" data-id="${r.id}" aria-label="할 일 고치기">✏️</button>
      </li>`;
    });

  // 오늘 일정 + 놓친 일정
  const due = S.dueSchedules(petId, today).map((s) => ({ s, date: today, done: S.isScheduleDone(s, today) }));
  const missed = S.missedSchedules(petId, today).map((m) => ({ s: m.schedule, date: m.date, done: false, missed: true }));
  const scheduleRows = [...missed, ...due].map(({ s, date, done, missed }) => {
    const rec = done && S.records({ date }).find((r) => r.scheduleId === s.id && r.data?.forDate === date);
    return `
      <li class="check-row${done ? " done" : ""}${missed ? " missed" : ""}">
        <button class="check-btn" data-act="${done ? "noop" : "do-schedule"}" data-id="${s.id}" data-date="${date}" ${done ? "disabled" : ""} aria-label="${escapeHTML(s.title)} 완료">${done ? "✅" : missed ? "⚠️" : "⏰"}</button>
        <span class="check-main">
          <span>${S.RECORD_TYPES[s.type]?.emoji || "📌"} ${escapeHTML(s.title)} ${showPet ? `<span class="muted small">${petLabel(s.petId)}</span>` : ""}</span>
          <span class="muted small">${done ? `${rec ? byLabel(rec) : ""} 완료` : missed ? `${fmtDate(date)} 일정을 놓쳤어요` : `${S.repeatLabel(s.repeat)}${s.time ? ` · ${s.time}` : ""}`}</span>
        </span>
      </li>`;
  });

  // 오늘 남긴 기록 (돌봄 체크 제외)
  const todayRecs = S.records({ petId, date: today })
    .filter((r) => r.type !== "routine")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 8)
    .map(
      (r) => `<li>${S.RECORD_TYPES[r.type].emoji} ${recordSummary(r)} ${showPet ? `<span class="muted small">${petLabel(r.petId)}</span>` : ""} <span class="muted small">${byLabel(r)} ${r.time || timeOf(r.createdAt)}</span></li>`
    );

  const total = routineRows.length + due.length;
  const doneCount = S.records({ type: "routine", date: today }).filter((x) => S.routines(petId).some((r) => r.id === x.routineId)).length + due.filter((d) => d.done).length;

  el.innerHTML = `
    <div class="card pad">
      <div class="row-between">
        <h3 class="sec-title">오늘 할 일 <span class="muted small">${fmtDate(today)}</span></h3>
        <span class="progress-pill">${doneCount}/${total}</span>
      </div>
      <ul class="check-list">${routineRows.join("") || `<li class="muted small">매일 할 일이 없어요.</li>`}</ul>
      <button class="link-btn small" data-act="add-routine">+ 매일 할 일 추가</button>
    </div>

    <div class="card pad">
      <h3 class="sec-title">약·접종 일정</h3>
      <ul class="check-list">${scheduleRows.join("") || `<li class="muted small">오늘 예정된 일정이 없어요.</li>`}</ul>
      <button class="link-btn small" data-act="manage-schedules">정기 일정 관리 (${S.schedules(petId).length})</button>
    </div>

    <div class="card pad">
      <h3 class="sec-title">빠른 기록</h3>
      <div class="quick-grid">
        ${["med", "weight", "symptom", "vet", "vaccine", "note"]
          .map((t) => `<button class="quick-btn" data-act="quick" data-type="${t}"><span>${S.RECORD_TYPES[t].emoji}</span>${S.RECORD_TYPES[t].name}</button>`)
          .join("")}
      </div>
      ${todayRecs.length ? `<h4 class="sub-title">오늘 남긴 기록</h4><ul class="plain-list">${todayRecs.join("")}</ul>` : ""}
    </div>`;
}

function scheduleForm(s, petId) {
  const rep = s?.repeat;
  const repVal = rep ? `${rep.unit}:${rep.n}` : "none";
  const opts = [
    ["none", "한 번만"], ["day:1", "매일"], ["week:1", "매주"], ["week:2", "2주마다"],
    ["month:1", "매달 같은 날"], ["month:3", "3달마다"], ["month:6", "6달마다"], ["month:12", "1년마다"],
  ];
  openForm({
    title: s ? "정기 일정 고치기" : "정기 일정 추가",
    fields: `
      ${field("반려동물", `<select name="petId" required>${petOptions(s?.petId || (petId !== "all" ? petId : ""))}</select>`)}
      ${field("이름", `<input name="title" list="med-presets" required maxlength="40" value="${escapeHTML(s?.title || "")}" placeholder="예: 심장사상충약">`)}
      <div class="form-row">
        ${field("종류", `<select name="type">${["med", "vaccine", "vet", "note"].map((t) => `<option value="${t}"${s?.type === t ? " selected" : ""}>${S.RECORD_TYPES[t].emoji} ${S.RECORD_TYPES[t].name}</option>`).join("")}</select>`)}
        ${field("반복", `<select name="repeat">${opts.map(([v, l]) => `<option value="${v}"${v === repVal ? " selected" : ""}>${l}</option>`).join("")}</select>`)}
      </div>
      <div class="form-row">
        ${field("시작일", `<input type="date" name="startDate" required value="${s?.startDate || ymd(new Date())}">`)}
        ${field("시간", `<input type="time" name="time" value="${s?.time || ""}">`, "(선택)")}
      </div>`,
    danger: s && { label: "이 일정 삭제", confirm: "이 정기 일정을 지울까요? 지난 기록은 남아요.", onClick: () => S.remove("schedules", s.id) },
    onSubmit: (fd) => {
      const r = fd.get("repeat");
      const [unit, n] = r === "none" ? [] : r.split(":");
      S.upsertSchedule({
        id: s?.id,
        petId: fd.get("petId"),
        title: fd.get("title").trim(),
        type: fd.get("type"),
        repeat: unit ? { unit, n: Number(n) } : null,
        startDate: fd.get("startDate"),
        time: fd.get("time"),
      });
      toast("일정을 저장했어요.");
    },
  });
}

function manageSchedules(petId) {
  const list = S.schedules(petId);
  const today = ymd(new Date());
  openForm({
    title: "정기 일정",
    fields: `
      <ul class="plain-list sched-list">
        ${list
          .map((s) => {
            const next = S.nextOccurrence(s, today);
            return `<li><button type="button" class="as-link" data-edit-schedule="${s.id}">${S.RECORD_TYPES[s.type]?.emoji || "📌"} ${escapeHTML(s.title)}</button>
              <span class="muted small">${petLabel(s.petId)} · ${S.repeatLabel(s.repeat)} · 다음: ${next ? fmtDate(next) : "없음"}</span></li>`;
          })
          .join("") || `<li class="muted small">아직 일정이 없어요. 심장사상충약처럼 정기적으로 주는 약을 등록해 보세요.</li>`}
      </ul>`,
    submitLabel: "+ 새 일정 추가",
    onSubmit: () => {
      setTimeout(() => scheduleForm(null, petId), 0);
    },
  });
  document.querySelectorAll("[data-edit-schedule]").forEach((b) =>
    b.addEventListener("click", () => {
      const s = S.schedules().find((x) => x.id === b.dataset.editSchedule);
      document.getElementById("care-dialog").close();
      setTimeout(() => scheduleForm(s, petId), 0);
    })
  );
}

function routineForm(r, petId) {
  openForm({
    title: r ? "매일 할 일 고치기" : "매일 할 일 추가",
    fields: `
      ${field("반려동물", `<select name="petId" required>${petOptions(r?.petId || (petId !== "all" ? petId : ""))}</select>`)}
      <div class="form-row">
        ${field("이름", `<input name="title" required maxlength="30" value="${escapeHTML(r?.title || "")}" placeholder="예: 저녁 산책">`)}
        ${field("아이콘", `<select name="emoji">${["🍚", "💧", "🦮", "🪥", "🧹", "💊", "🧸", "🛁", "🐾"].map((e) => `<option${r?.emoji === e ? " selected" : ""}>${e}</option>`).join("")}</select>`)}
      </div>
      ${field("시간", `<input type="time" name="time" value="${r?.time || ""}">`, "(선택)")}`,
    danger: r && { label: "이 할 일 삭제", confirm: "매일 할 일에서 지울까요?", onClick: () => S.remove("routines", r.id) },
    onSubmit: (fd) => {
      S.upsertRoutine({ id: r?.id, petId: fd.get("petId"), title: fd.get("title").trim(), emoji: fd.get("emoji"), time: fd.get("time") });
    },
  });
}

export function handleTodayClick(e, { petId }) {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const today = ymd(new Date());
  const firstPet = petId !== "all" ? petId : S.pets()[0]?.id;
  const act = btn.dataset.act;

  if (act === "do-routine") {
    const r = S.routines().find((x) => x.id === btn.dataset.id);
    if (r) S.addRecord({ petId: r.petId, type: "routine", date: today, routineId: r.id, data: { title: r.title } });
  } else if (act === "undo-routine") {
    S.remove("records", btn.dataset.id);
  } else if (act === "do-schedule") {
    const s = S.schedules().find((x) => x.id === btn.dataset.id);
    if (!s) return;
    const date = btn.dataset.date;
    if (s.type === "med" || s.type === "vaccine") {
      // 확인 없이 바로 기록 (자주 쓰는 동작이라 한 번에)
      S.addRecord({ petId: s.petId, type: s.type, date: today, scheduleId: s.id, data: { name: s.title, forDate: date } });
      toast(`${s.title} 완료 ✅`);
    } else {
      S.addRecord({ petId: s.petId, type: "note", date: today, scheduleId: s.id, data: { memo: s.title, forDate: date } });
    }
  } else if (act === "quick") {
    openRecordForm({ type: btn.dataset.type, petId: firstPet, date: today });
  } else if (act === "add-routine") {
    routineForm(null, petId);
  } else if (act === "edit-routine") {
    routineForm(S.routines().find((x) => x.id === btn.dataset.id), petId);
  } else if (act === "manage-schedules") {
    manageSchedules(petId);
  }
}
