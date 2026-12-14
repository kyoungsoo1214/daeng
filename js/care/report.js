// 리포트: 병원에 보여줄 건강 요약 → 인쇄 / PDF로 저장 (플러스)
import { $, escapeHTML, ymd, kindById } from "../util.js";
import * as S from "./store.js";
import { needPet, fmtDate, petOptions, recordSummary, plusBadge, requirePlus } from "./ui.js";
import { weightChartSVG } from "./chart.js";

let months = 3;
let reportPet = null;

function ageText(birth) {
  if (!birth) return "";
  const b = new Date(birth);
  const now = new Date();
  let m = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
  if (now.getDate() < b.getDate()) m--;
  if (m < 0) return "";
  return m < 12 ? `${m}개월` : `${Math.floor(m / 12)}살${m % 12 ? ` ${m % 12}개월` : ""}`;
}

export function buildReportHTML(petId, monthsBack) {
  const pet = S.petById(petId);
  const to = ymd(new Date());
  const fromD = new Date();
  fromD.setMonth(fromD.getMonth() - monthsBack);
  const from = ymd(fromD);
  const recs = (type) => S.records({ petId, type, from, to }).sort((a, b) => a.date.localeCompare(b.date));

  const weights = recs("weight");
  const meds = recs("med");
  const medGroups = Object.values(
    meds.reduce((acc, r) => {
      const k = r.data.name;
      acc[k] = acc[k] || { name: k, count: 0, last: r.date };
      acc[k].count++;
      if (r.date > acc[k].last) acc[k].last = r.date;
      return acc;
    }, {})
  );
  const vaccines = S.records({ petId, type: "vaccine" }).sort((a, b) => b.date.localeCompare(a.date));
  const vets = recs("vet").reverse();
  const symptoms = recs("symptom").reverse();
  const walks = recs("walk");
  const walkKm = walks.reduce((s, r) => s + (r.data.meters || 0), 0) / 1000;
  const walkMin = walks.reduce((s, r) => s + (r.data.seconds || 0), 0) / 60;
  const upcoming = S.schedules(petId)
    .map((s) => ({ s, next: S.nextOccurrence(s, to) }))
    .filter((x) => x.next)
    .sort((a, b) => a.next.localeCompare(b.next))
    .slice(0, 8);

  const row = (k, v) => (v ? `<tr><th>${k}</th><td>${escapeHTML(v)}</td></tr>` : "");
  const sex = { m: "수컷", f: "암컷" }[pet.sex] || "";
  const neutered = pet.neutered === "yes" ? "했음" : pet.neutered === "no" ? "안 했음" : "";

  return `
    <article class="report">
      <header class="report-head">
        <div>
          <h2>${kindById(pet.kind).emoji} ${escapeHTML(pet.name)} 건강 리포트</h2>
          <p class="muted small">기간: ${fmtDate(from)} ~ ${fmtDate(to)} (최근 ${monthsBack}개월)</p>
        </div>
        <p class="muted small">댕냥이 건강수첩</p>
      </header>

      <section>
        <h3>기본 정보</h3>
        <table class="kv">
          ${row("종류", kindById(pet.kind).name)}
          ${row("나이", ageText(pet.birth) && `${ageText(pet.birth)} (${pet.birth})`)}
          ${row("성별", sex)}
          ${row("중성화", neutered)}
          ${row("알레르기·주의", pet.allergies)}
          ${row("먹는 사료·급여량", pet.feeding)}
          ${row("다니는 병원", [pet.vetName, pet.vetPhone].filter(Boolean).join(" · "))}
        </table>
      </section>

      <section>
        <h3>체중</h3>
        ${weightChartSVG(weights.map((r) => ({ date: r.date, kg: r.data.kg })), { width: 640, height: 200 })}
      </section>

      <section>
        <h3>먹인 약 <span class="muted small">${meds.length}회</span></h3>
        ${medGroups.length ? `<table class="grid-table"><tr><th>약</th><th>횟수</th><th>마지막</th></tr>${medGroups.map((g) => `<tr><td>${escapeHTML(g.name)}</td><td>${g.count}회</td><td>${fmtDate(g.last)}</td></tr>`).join("")}</table>` : `<p class="muted small">기록 없음</p>`}
      </section>

      <section>
        <h3>예방접종 <span class="muted small">(전체 기간)</span></h3>
        ${vaccines.length ? `<ul>${vaccines.map((r) => `<li>${fmtDate(r.date)} · ${recordSummary(r)}</li>`).join("")}</ul>` : `<p class="muted small">기록 없음</p>`}
      </section>

      <section>
        <h3>증상 기록 <span class="muted small">${symptoms.length}건</span></h3>
        ${symptoms.length ? `<ul>${symptoms.map((r) => `<li>${fmtDate(r.date)}${r.time ? ` ${r.time}` : ""} · ${recordSummary(r)}</li>`).join("")}</ul>` : `<p class="muted small">기록 없음</p>`}
      </section>

      <section>
        <h3>병원 방문 <span class="muted small">${vets.length}회</span></h3>
        ${vets.length ? `<ul>${vets.map((r) => `<li>${fmtDate(r.date)} · ${recordSummary(r)}${r.data.memo ? `<br><span class="muted small">${escapeHTML(r.data.memo)}</span>` : ""}</li>`).join("")}</ul>` : `<p class="muted small">기록 없음</p>`}
      </section>

      <section>
        <h3>산책</h3>
        <p>${walks.length ? `${walks.length}회 · 총 ${walkKm.toFixed(1)}km · 한 번에 평균 ${Math.round(walkMin / walks.length)}분` : `<span class="muted small">기록 없음</span>`}</p>
      </section>

      <section>
        <h3>다가오는 일정</h3>
        ${upcoming.length ? `<ul>${upcoming.map(({ s, next }) => `<li>${fmtDate(next)} · ${escapeHTML(s.title)} <span class="muted small">(${S.repeatLabel(s.repeat)})</span></li>`).join("")}</ul>` : `<p class="muted small">없음</p>`}
      </section>

      <footer class="report-foot muted small">
        보호자가 직접 남긴 기록을 모은 자료예요. 진단 자료가 아니며, 진료는 수의사와 상의하세요. · 만든 날: ${fmtDate(to)}
      </footer>
    </article>`;
}

export function renderReport(el, { petId }) {
  if (needPet(el)) return;
  if (!reportPet || !S.petById(reportPet) || S.petById(reportPet).deleted) reportPet = petId !== "all" ? petId : S.pets()[0].id;
  if (petId !== "all") reportPet = petId;

  el.innerHTML = `
    <div class="card pad report-controls">
      <h3 class="sec-title">병원용 건강 리포트 ${plusBadge()}</h3>
      <p class="muted small">진료 볼 때 보여주면 체중 변화, 먹인 약, 증상을 한눈에 설명할 수 있어요.</p>
      <div class="form-row form">
        <label>반려동물<select id="report-pet">${petOptions(reportPet)}</select></label>
        <label>기간<select id="report-months">
          ${[1, 3, 6, 12].map((m) => `<option value="${m}"${m === months ? " selected" : ""}>최근 ${m}개월</option>`).join("")}
        </select></label>
      </div>
      <button class="primary-btn" id="report-print">🖨️ 인쇄 / PDF로 저장</button>
      <p class="muted small center">인쇄 창에서 '대상'을 'PDF로 저장'으로 고르면 파일로 저장돼요.</p>
    </div>
    <div class="card pad report-preview">${buildReportHTML(reportPet, months)}</div>`;
}

export function handleReportEvent(e, { rerender }) {
  if (e.type === "change" && e.target.id === "report-pet") {
    reportPet = e.target.value;
    return rerender();
  }
  if (e.type === "change" && e.target.id === "report-months") {
    months = Number(e.target.value);
    return rerender();
  }
  if (e.type === "click" && e.target.closest("#report-print")) {
    if (!requirePlus("건강 리포트")) return;
    printHTML(buildReportHTML(reportPet, months));
  }
}

// 화면의 다른 부분은 숨기고 이 내용만 인쇄해요.
export function printHTML(html) {
  const area = $("#print-area");
  area.innerHTML = html;
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    area.innerHTML = "";
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}
