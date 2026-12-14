// 달력: 날짜별 모든 기록과 일정
import { escapeHTML, ymd, parseYmd } from "../util.js";
import * as S from "./store.js";
import { needPet, petLabel, byLabel, fmtDate, recordSummary, openRecordForm } from "./ui.js";

let viewMonth = new Date();
viewMonth.setDate(1);
let selected = ymd(new Date());

const TYPE_ORDER = ["med", "vaccine", "vet", "symptom", "weight", "walk", "note"];

export function renderCalendar(el, { petId }) {
  if (needPet(el)) return;
  const y = viewMonth.getFullYear();
  const m = viewMonth.getMonth();
  const firstDay = new Date(y, m, 1).getDay();
  const lastDate = new Date(y, m + 1, 0).getDate();
  const today = ymd(new Date());
  const from = ymd(new Date(y, m, 1));
  const to = ymd(new Date(y, m, lastDate));
  const monthRecs = S.records({ petId, from, to }).filter((r) => r.type !== "routine");

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(`<span class="cal-cell empty"></span>`);
  for (let d = 1; d <= lastDate; d++) {
    const ds = ymd(new Date(y, m, d));
    const recs = monthRecs.filter((r) => r.date === ds);
    const types = [...new Set(recs.map((r) => r.type))].sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
    const due = S.dueSchedules(petId, ds).filter((s) => !S.isScheduleDone(s, ds));
    const cls = ["cal-cell", ds === today && "today", ds === selected && "selected", (firstDay + d - 1) % 7 === 0 && "sun"].filter(Boolean).join(" ");
    const label = `${m + 1}월 ${d}일${recs.length ? `, 기록 ${recs.length}개` : ""}${due.length ? `, 예정 ${due.length}개` : ""}`;
    cells.push(`
      <button class="${cls}" data-date="${ds}" aria-label="${label}">
        <span class="cal-num">${d}</span>
        <span class="cal-dots">${types.slice(0, 3).map((t) => `<i class="dot t-${t}"></i>`).join("")}${due.length ? `<i class="dot due"></i>` : ""}</span>
      </button>`);
  }

  const dayRecs = S.records({ petId, date: selected }).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const dayDue = S.dueSchedules(petId, selected);

  el.innerHTML = `
    <div class="card cal-card">
      <div class="cal-head">
        <button class="icon-btn" data-cal="prev" aria-label="이전 달">‹</button>
        <h2 class="cal-title">${y}년 ${m + 1}월</h2>
        <button class="icon-btn" data-cal="next" aria-label="다음 달">›</button>
      </div>
      <div class="cal-week"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>
      <div class="cal-grid">${cells.join("")}</div>
      <div class="cal-legend small muted">
        <span><i class="dot t-med"></i>약</span><span><i class="dot t-vaccine"></i>접종</span><span><i class="dot t-vet"></i>병원</span>
        <span><i class="dot t-symptom"></i>증상</span><span><i class="dot t-walk"></i>산책</span><span><i class="dot due"></i>예정</span>
        <button class="link-btn" data-cal="today">오늘로</button>
      </div>
    </div>

    <div class="card pad">
      <h3 class="sec-title">${fmtDate(selected)}</h3>
      <ul class="plain-list">
        ${dayDue
          .map((s) => {
            const done = S.isScheduleDone(s, selected);
            return `<li class="${done ? "" : "due-line"}">${done ? "✅" : "⏰"} ${escapeHTML(s.title)} <span class="muted small">${petLabel(s.petId)} · ${done ? "완료" : "예정"}</span></li>`;
          })
          .join("")}
        ${dayRecs
          .map(
            (r) => `<li class="rec-line">
              <span>${S.RECORD_TYPES[r.type].emoji} ${recordSummary(r)} <span class="muted small">${petLabel(r.petId)} ${byLabel(r)} ${r.time || ""}</span></span>
              <button class="icon-btn small" data-del-record="${r.id}" aria-label="기록 삭제">🗑️</button>
            </li>`
          )
          .join("")}
        ${!dayDue.length && !dayRecs.length ? `<li class="muted small">이 날은 기록이 없어요.</li>` : ""}
      </ul>
      <div class="quick-row">
        ${["med", "weight", "symptom", "vet", "vaccine", "note"]
          .map((t) => `<button class="chip small-chip" data-add-type="${t}">${S.RECORD_TYPES[t].emoji} ${S.RECORD_TYPES[t].name}</button>`)
          .join("")}
      </div>
    </div>`;
}

export function handleCalendarClick(e, { petId, rerender }) {
  const nav = e.target.closest("[data-cal]")?.dataset.cal;
  if (nav === "prev") viewMonth.setMonth(viewMonth.getMonth() - 1);
  if (nav === "next") viewMonth.setMonth(viewMonth.getMonth() + 1);
  if (nav === "today") {
    viewMonth = new Date();
    viewMonth.setDate(1);
    selected = ymd(new Date());
  }
  if (nav) return rerender();

  const cell = e.target.closest("[data-date]");
  if (cell) {
    selected = cell.dataset.date;
    const d = parseYmd(selected);
    if (d.getMonth() !== viewMonth.getMonth()) viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    return rerender();
  }

  const del = e.target.closest("[data-del-record]");
  if (del && confirm("이 기록을 지울까요?")) return S.remove("records", del.dataset.delRecord);

  const add = e.target.closest("[data-add-type]");
  if (add) openRecordForm({ type: add.dataset.addType, petId: petId !== "all" ? petId : S.pets()[0]?.id, date: selected });
}
