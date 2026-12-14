// 기록: 종류별로 모아 보기 (체중 그래프 포함)
import { escapeHTML, ymd } from "../util.js";
import * as S from "./store.js";
import { needPet, petLabel, byLabel, fmtDate, recordSummary, openRecordForm } from "./ui.js";
import { weightChartSVG } from "./chart.js";

let filterType = "weight";
const TYPES = ["weight", "med", "vaccine", "vet", "symptom", "walk", "note"];

export function renderRecords(el, { petId }) {
  if (needPet(el)) return;
  const all = S.records({ petId, type: filterType }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  let top = "";
  if (filterType === "weight") {
    const targetPet = petId !== "all" ? petId : S.pets()[0]?.id;
    const points = S.records({ petId: targetPet, type: "weight" })
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({ date: r.date, kg: r.data.kg }));
    top = `<div class="card pad">
      <h3 class="sec-title">체중 변화 ${petId === "all" ? `<span class="muted small">${petLabel(targetPet)}</span>` : ""}</h3>
      ${weightChartSVG(points)}
    </div>`;
  }

  el.innerHTML = `
    <div class="chips" role="group" aria-label="기록 종류">
      ${TYPES.map((t) => `<button class="chip${t === filterType ? " is-active" : ""}" data-rtype="${t}">${S.RECORD_TYPES[t].emoji} ${S.RECORD_TYPES[t].name}</button>`).join("")}
    </div>
    ${top}
    <div class="card pad">
      <div class="row-between">
        <h3 class="sec-title">${S.RECORD_TYPES[filterType].name} 기록 <span class="muted small">${all.length}개</span></h3>
        ${filterType !== "walk" ? `<button class="chip small-chip" data-new-record>+ 추가</button>` : ""}
      </div>
      <ul class="plain-list">
        ${all
          .slice(0, 100)
          .map(
            (r) => `<li class="rec-line">
              <span><strong>${fmtDate(r.date)}</strong> ${recordSummary(r)}
                <span class="muted small">${petId === "all" ? petLabel(r.petId) : ""} ${byLabel(r)}</span>
                ${r.type === "vet" && r.data.memo ? `<br><span class="muted small">${escapeHTML(r.data.memo)}</span>` : ""}
              </span>
              <button class="icon-btn small" data-del-record="${r.id}" aria-label="기록 삭제">🗑️</button>
            </li>`
          )
          .join("") || `<li class="muted small">아직 기록이 없어요.</li>`}
      </ul>
    </div>`;
}

export function handleRecordsClick(e, { petId, rerender }) {
  const chip = e.target.closest("[data-rtype]");
  if (chip) {
    filterType = chip.dataset.rtype;
    return rerender();
  }
  if (e.target.closest("[data-new-record]")) {
    return openRecordForm({ type: filterType, petId: petId !== "all" ? petId : S.pets()[0]?.id, date: ymd(new Date()) });
  }
  const del = e.target.closest("[data-del-record]");
  if (del && confirm("이 기록을 지울까요?")) S.remove("records", del.dataset.delRecord);
}
