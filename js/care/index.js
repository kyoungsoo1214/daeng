// 건강수첩 탭: 위쪽 반려동물 선택 + 아래 5개 작은 탭(오늘·달력·기록·리포트·가족공유)
import { $, $$, escapeHTML, store, kindById } from "../util.js";
import * as S from "./store.js";
import { renderToday, handleTodayClick } from "./today.js";
import { renderCalendar, handleCalendarClick } from "./calendar.js";
import { renderRecords, handleRecordsClick } from "./records.js";
import { renderReport, handleReportEvent } from "./report.js";
import { renderFamily, handleFamilyEvent, petProfileForm } from "./family.js";
import { renderExpense, handleExpenseClick } from "./expense.js";
import { renderStats, handleStatsClick } from "./stats.js";
import { onPlusChange } from "../plus.js";

const SUB_KEY = "dn.care.sub";
let activePet = "all";
let activeSub = store.get(SUB_KEY, "today");

const SUBS = {
  today: { render: renderToday, click: handleTodayClick },
  calendar: { render: renderCalendar, click: handleCalendarClick },
  records: { render: renderRecords, click: handleRecordsClick },
  expense: { render: renderExpense, click: handleExpenseClick },
  stats: { render: renderStats, click: handleStatsClick },
  report: { render: renderReport, click: handleReportEvent, change: handleReportEvent },
  family: { render: renderFamily, click: handleFamilyEvent, change: handleFamilyEvent },
};

const ctx = () => ({ petId: activePet, rerender: render });

function renderTop() {
  const list = S.pets();
  if (activePet !== "all" && !list.some((p) => p.id === activePet)) activePet = "all";
  $("#care-pets").innerHTML = [
    list.length > 1 ? `<button class="chip${activePet === "all" ? " is-active" : ""}" data-care-pet="all">전체</button>` : "",
    ...list.map(
      (p) => `<button class="chip${activePet === p.id || (list.length === 1 && activePet === "all") ? " is-active" : ""}" data-care-pet="${p.id}">${kindById(p.kind).emoji} ${escapeHTML(p.name)}</button>`
    ),
  ].join("");
  $("#care-edit-pet").hidden = !(activePet !== "all" || list.length === 1);

  const me = S.getMe();
  $("#care-me").innerHTML = me
    ? `✍️ 기록하는 사람: <button class="link-btn" data-care-me>${escapeHTML(S.memberLabel(me))}</button>`
    : `✍️ <button class="link-btn" data-care-me>누가 기록하는지 정하기</button> <span class="muted">(가족·펫시터와 함께 쓸 때)</span>`;
}

function render() {
  // 반려동물이 한 마리면 '전체' 대신 그 아이로 보여줘요.
  const list = S.pets();
  if (list.length === 1) activePet = list[0].id;
  renderTop();
  $$("#view-care .subtab").forEach((b) => {
    const on = b.dataset.sub === activeSub;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-selected", on);
  });
  const el = $("#care-body");
  SUBS[activeSub].render(el, ctx());
}

export function initCare() {
  $("#care-top").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-care-pet]");
    if (chip) {
      activePet = chip.dataset.carePet;
      return render();
    }
    if (e.target.closest("#care-add-pet")) return petProfileForm(null);
    if (e.target.closest("#care-edit-pet")) {
      const id = activePet !== "all" ? activePet : S.pets()[0]?.id;
      if (id) petProfileForm(S.petById(id));
      return;
    }
    if (e.target.closest("[data-care-me]")) {
      activeSub = "family";
      store.set(SUB_KEY, activeSub);
      render();
    }
  });

  $("#care-subtabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sub]");
    if (!b) return;
    activeSub = b.dataset.sub;
    store.set(SUB_KEY, activeSub);
    render();
  });

  const body = $("#care-body");
  body.addEventListener("click", (e) => SUBS[activeSub].click?.(e, ctx()));
  body.addEventListener("change", (e) => SUBS[activeSub].change?.(e, ctx()));

  // 기록이 바뀔 때마다 지금 화면을 다시 그려요.
  S.onChange(() => {
    if ($("#view-care").classList.contains("is-active")) render();
  });
  onPlusChange(render);

  if (!SUBS[activeSub]) activeSub = "today";
  render();
}

export function onCareShown() {
  render();
}
