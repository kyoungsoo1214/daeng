// 반려동물 가계부 (플러스)
// - 지출은 건강수첩 기록(type: "expense")으로 저장해서, 공유 파일로 가족과 같이 합쳐져요.
// - 병원 기록에 적은 진료비는 '병원·약'으로 자동으로 들어가요. (같은 돈을 두 번 적지 않게)
import { escapeHTML, ymd, toast } from "../util.js";
import * as S from "./store.js";
import { needPet, openForm, field, petOptions, petLabel, byLabel, fmtDate, plusBadge } from "./ui.js";
import { isPlus, lockedCardHTML, won } from "../plus.js";

let month = ymd(new Date()).slice(0, 7); // "2026-12"

const catById = (id) => S.EXPENSE_CATS.find((c) => c.id === id) || S.EXPENSE_CATS.at(-1);

function shiftMonth(ym, n) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const monthRange = (ym) => ({ from: `${ym}-01`, to: `${ym}-31` });
const monthLabel = (ym) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월`;

// 선택한 아이(또는 전체)의 지출 목록. 특정 아이를 볼 때는 '공통' 지출도 함께 보여줘요.
function items(petId, { from, to }) {
  const forPet = (r) => petId === "all" || r.petId === petId || r.petId === S.SHARED_PET;
  const own = S.records({ type: "expense", from, to })
    .filter(forPet)
    .map((r) => ({ id: r.id, date: r.date, petId: r.petId, by: r.by, category: r.data.category, amount: Number(r.data.amount) || 0, item: r.data.item, memo: r.data.memo }));
  const vet = S.records({ type: "vet", from, to })
    .filter(forPet)
    .filter((r) => Number(r.data.cost) > 0)
    .map((r) => ({ id: r.id, date: r.date, petId: r.petId, by: r.by, category: "vet", amount: Number(r.data.cost), item: [r.data.hospital, r.data.reason].filter(Boolean).join(" · "), fromVet: true }));
  return [...own, ...vet].sort((a, b) => b.date.localeCompare(a.date));
}

const sum = (list) => list.reduce((s, x) => s + x.amount, 0);

// 최근 6개월 막대그래프 (SVG)
function trendSVG(petId) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const totals = months.map((m) => sum(items(petId, monthRange(m))));
  const max = Math.max(...totals, 1);
  const W = 600, H = 180, pad = { t: 22, b: 26 }, bw = 56, gap = (W - bw * 6) / 6;
  const bars = months
    .map((m, i) => {
      const h = Math.round((totals[i] / max) * (H - pad.t - pad.b));
      const x = gap / 2 + i * (bw + gap);
      const y = H - pad.b - h;
      const cur = m === month;
      const label = totals[i] >= 10000 ? `${Math.round(totals[i] / 1000) / 10}만` : totals[i] ? `${totals[i].toLocaleString()}` : "";
      return `
        <rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, totals[i] ? 2 : 0)}" rx="6" class="bar${cur ? " cur" : ""}"><title>${monthLabel(m)} ${won(totals[i])}</title></rect>
        <text x="${x + bw / 2}" y="${y - 6}" text-anchor="middle" class="val">${label}</text>
        <text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="axis${cur ? " cur" : ""}">${Number(m.slice(5))}월</text>`;
    })
    .join("");
  return `<svg class="chart trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 6개월 지출">${bars}</svg>`;
}

export function renderExpense(el, { petId }) {
  if (needPet(el)) return;
  if (!isPlus()) {
    el.innerHTML = lockedCardHTML("expense");
    return;
  }
  const list = items(petId, monthRange(month));
  const total = sum(list);
  const prev = sum(items(petId, monthRange(shiftMonth(month, -1))));
  const year = sum(items(petId, { from: `${month.slice(0, 4)}-01-01`, to: `${month.slice(0, 4)}-12-31` }));
  const diff = total - prev;

  const byCat = S.EXPENSE_CATS.map((c) => ({ ...c, amount: sum(list.filter((x) => x.category === c.id)) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const isThisMonth = month === ymd(new Date()).slice(0, 7);

  el.innerHTML = `
    <div class="card pad">
      <div class="row-between">
        <h3 class="sec-title">💰 가계부 ${plusBadge()}</h3>
        <button class="chip small-chip" data-exp="add">+ 지출 추가</button>
      </div>
      <div class="month-nav">
        <button class="icon-btn small" data-exp="prev" aria-label="이전 달">◀</button>
        <strong>${monthLabel(month)}</strong>
        <button class="icon-btn small" data-exp="next" aria-label="다음 달"${isThisMonth ? " disabled" : ""}>▶</button>
      </div>
      <div class="week-stats exp-stats">
        <div><strong>${won(total)}</strong><span>이번 달</span></div>
        <div><strong class="${diff > 0 ? "up" : diff < 0 ? "down" : ""}">${diff === 0 ? "-" : `${diff > 0 ? "▲" : "▼"} ${won(Math.abs(diff))}`}</strong><span>지난달보다</span></div>
        <div><strong>${won(year)}</strong><span>${Number(month.slice(0, 4))}년 합계</span></div>
      </div>
      ${
        byCat.length
          ? `<h4 class="sub-title">어디에 썼나요?</h4>
             <ul class="cat-bars">
               ${byCat
                 .map(
                   (c) => `<li>
                     <span class="cb-name">${c.emoji} ${c.name}</span>
                     <span class="cb-track"><span class="cb-fill" style="width:${Math.max(3, Math.round((c.amount / total) * 100))}%;background:${c.color}"></span></span>
                     <span class="cb-val">${won(c.amount)} <span class="muted">${Math.round((c.amount / total) * 100)}%</span></span>
                   </li>`
                 )
                 .join("")}
             </ul>`
          : `<p class="muted small center">${monthLabel(month)}에는 아직 지출 기록이 없어요.</p>`
      }
    </div>
    <div class="card pad">
      <h3 class="sec-title">최근 6개월</h3>
      ${trendSVG(petId)}
    </div>
    <div class="card pad">
      <h3 class="sec-title">${monthLabel(month)} 지출 <span class="muted small">${list.length}건</span></h3>
      <ul class="plain-list">
        ${
          list
            .map(
              (x) => `<li class="rec-line">
                <span><strong>${fmtDate(x.date)}</strong> ${catById(x.category).emoji} ${won(x.amount)}${x.item ? ` · ${escapeHTML(x.item)}` : ""}
                  <span class="muted small">${petId === "all" || x.petId === S.SHARED_PET ? petLabel(x.petId) : ""} ${byLabel(x)}${x.fromVet ? " · 병원 기록에서" : ""}</span>
                  ${x.memo ? `<br><span class="muted small">${escapeHTML(x.memo)}</span>` : ""}
                </span>
                ${x.fromVet ? "" : `<button class="icon-btn small" data-exp-del="${x.id}" aria-label="지출 삭제">🗑️</button>`}
              </li>`
            )
            .join("") || `<li class="muted small">아직 기록이 없어요. '+ 지출 추가'로 시작해 보세요.</li>`
        }
      </ul>
      <p class="muted tiny">병원 기록에 적은 진료비는 '병원·약'으로 자동으로 들어가요. 고치려면 기록 탭의 병원 기록에서 바꿔 주세요.</p>
    </div>`;
}

function openExpenseForm(petId) {
  const today = ymd(new Date());
  const date = today.startsWith(month) ? today : `${month}-01`;
  const multi = S.pets().length > 1;
  openForm({
    title: "💰 지출 기록",
    fields: `
      <div class="form-row">
        ${field("반려동물", `<select name="petId" required>${multi ? `<option value="${S.SHARED_PET}"${petId === "all" ? " selected" : ""}>🐾 공통 (여러 아이)</option>` : ""}${petOptions(petId === "all" ? "" : petId)}</select>`)}
        ${field("날짜", `<input type="date" name="date" value="${date}" max="${today}" required>`)}
      </div>
      <fieldset class="check-group"><legend>항목</legend>
        ${S.EXPENSE_CATS.filter((c) => c.id !== "vet")
          .concat(S.EXPENSE_CATS.filter((c) => c.id === "vet"))
          .map((c, i) => `<label class="check-chip"><input type="radio" name="category" value="${c.id}"${i === 0 ? " checked" : ""}><span>${c.emoji} ${c.name}</span></label>`)
          .join("")}
      </fieldset>
      <div class="form-row">
        ${field("금액 (원)", `<input type="number" name="amount" min="1" max="100000000" step="1" inputmode="numeric" required placeholder="예: 32000">`)}
        ${field("내용", `<input name="item" maxlength="40" placeholder="예: 사료 6kg">`, "(선택)")}
      </div>
      ${field("메모", `<input name="memo" maxlength="80">`, "(선택)")}
      <p class="muted small">병원 진료비는 기록 탭의 '병원' 기록에 적으면 여기에도 자동으로 들어가요.</p>`,
    submitLabel: "기록하기",
    onSubmit: (fd) => {
      const amount = Math.round(Number(fd.get("amount")));
      if (!(amount > 0)) {
        toast("금액을 확인해 주세요.");
        return false;
      }
      S.addRecord({
        petId: fd.get("petId"),
        type: "expense",
        date: fd.get("date"),
        data: { category: fd.get("category"), amount, item: fd.get("item").trim(), memo: fd.get("memo").trim() },
      });
      month = fd.get("date").slice(0, 7);
      toast("기록했어요 ✅");
    },
  });
}

export function handleExpenseClick(e, { petId, rerender }) {
  const act = e.target.closest("[data-exp]")?.dataset.exp;
  if (act === "prev") month = shiftMonth(month, -1);
  if (act === "next") month = shiftMonth(month, 1);
  if (act === "add") return openExpenseForm(petId);
  const del = e.target.closest("[data-exp-del]")?.dataset.expDel;
  if (del && confirm("이 지출 기록을 지울까요?")) S.remove("records", del);
  if (act || del) rerender();
}
