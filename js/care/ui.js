// 건강수첩 화면에서 같이 쓰는 부품
import { $, escapeHTML, toast, kindById } from "../util.js";
import { isPlus, goPlus } from "../plus.js";
import * as S from "./store.js";

// 입력 창 하나를 여러 용도로 써요.
// fields: HTML 문자열, onSubmit(FormData, form) → false를 돌려주면 창을 닫지 않아요.
export function openForm({ title, fields, submitLabel = "저장", onSubmit, danger }) {
  const dialog = $("#care-dialog");
  dialog.innerHTML = `
    <form class="sheet-inner form" id="care-form" novalidate>
      <button type="button" class="close-btn" aria-label="닫기" data-close>✕</button>
      <h2>${escapeHTML(title)}</h2>
      ${fields}
      <button class="primary-btn" type="submit">${escapeHTML(submitLabel)}</button>
      ${danger ? `<button type="button" class="link-btn danger-text center" id="care-form-danger">${escapeHTML(danger.label)}</button>` : ""}
    </form>`;
  const form = $("#care-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const result = onSubmit(new FormData(form), form);
    if (result !== false) dialog.close();
  });
  if (danger) {
    $("#care-form-danger").addEventListener("click", () => {
      if (confirm(danger.confirm)) {
        danger.onClick();
        dialog.close();
      }
    });
  }
  dialog.showModal();
  form.querySelector("input:not([type=hidden]), select, textarea")?.focus();
}

export const field = (label, control, hint = "") =>
  `<label>${label}${hint ? ` <span class="muted small">${hint}</span>` : ""}${control}</label>`;

export const petOptions = (selected) =>
  S.pets()
    .map((p) => `<option value="${p.id}"${p.id === selected ? " selected" : ""}>${kindById(p.kind).emoji} ${escapeHTML(p.name)}</option>`)
    .join("");

export const petLabel = (id) => {
  if (id === S.SHARED_PET) return "🐾 공통";
  const p = S.petById(id);
  return p ? `${kindById(p.kind).emoji} ${escapeHTML(p.name)}` : "(삭제된 아이)";
};

export const byLabel = (rec) =>
  rec.by ? `<span class="by">${escapeHTML(S.memberLabel(rec.by))}</span>` : "";

export const plusBadge = () => `<span class="plus-badge">PLUS</span>`;

// 플러스 기능을 쓸 수 있는지. 아니면 안내하고 플러스 화면으로 보내요.
export function requirePlus(featureName) {
  if (isPlus()) return true;
  toast(`'${featureName}'은(는) 댕냥이 플러스 기능이에요.`);
  setTimeout(() => goPlus(PLUS_FEATURE_OF[featureName] || ""), 600);
  return false;
}

// requirePlus에 넘기는 이름 → 플러스 화면에서 강조할 기능 (js/plus.js의 PLUS_FEATURES id)
const PLUS_FEATURE_OF = {
  "건강 리포트": "report",
  "돌봄 안내서": "sheet",
  "기록 주고받기": "share",
  "알림": "notify",
  "캘린더 알림": "notify",
  "가계부": "expense",
  "돌봄 통계": "stats",
};

export function needPet(container) {
  if (S.pets().length) return false;
  container.innerHTML = `
    <div class="empty-state card">
      <p class="big-emoji">🐾</p>
      <p><strong>먼저 반려동물을 등록해 주세요</strong></p>
      <p class="muted small">위의 '+ 반려동물'을 누르면 돼요.</p>
    </div>`;
  return true;
}

export function fmtDate(ds) {
  const [y, m, d] = ds.split("-").map(Number);
  const week = "일월화수목금토"[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${week})`;
}

export function recordSummary(r) {
  const d = r.data || {};
  switch (r.type) {
    case "med":
      return `${escapeHTML(d.name)}${d.memo ? ` · ${escapeHTML(d.memo)}` : ""}`;
    case "vaccine":
      return `${escapeHTML(d.name)}${d.hospital ? ` · ${escapeHTML(d.hospital)}` : ""}`;
    case "weight":
      return `${Number(d.kg).toFixed(2).replace(/\.?0+$/, "")}kg`;
    case "vet":
      return `${escapeHTML(d.hospital || "병원")}${d.reason ? ` · ${escapeHTML(d.reason)}` : ""}${d.cost ? ` · ${Number(d.cost).toLocaleString()}원` : ""}`;
    case "symptom":
      return `${escapeHTML((d.symptoms || []).join(", "))}${d.level ? ` · ${["", "가벼움", "보통", "심함"][d.level]}` : ""}${d.memo ? ` · ${escapeHTML(d.memo)}` : ""}`;
    case "routine":
      return escapeHTML(d.title || "돌봄");
    case "walk":
      return `${Math.round((d.seconds || 0) / 60)}분${d.meters ? ` · ${(d.meters / 1000).toFixed(2)}km` : ""}${d.poop ? ` · 💩${d.poop}` : ""}`;
    case "expense": {
      const c = S.EXPENSE_CATS.find((x) => x.id === d.category);
      return `${c ? `${c.emoji} ${c.name}` : "지출"} · ${Number(d.amount || 0).toLocaleString()}원${d.item ? ` · ${escapeHTML(d.item)}` : ""}`;
    }
    default:
      return escapeHTML(d.memo || "");
  }
}

// 기록 추가 창: 종류별로 입력 칸이 달라요.
export function openRecordForm({ type, petId, date, time = "", preset = {} }) {
  const t = S.RECORD_TYPES[type];
  const now = new Date();
  const hhmm = time || `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const common = `
    <div class="form-row">
      ${field("반려동물", `<select name="petId" required>${petOptions(petId)}</select>`)}
      ${field("날짜", `<input type="date" name="date" value="${date}" required>`)}
    </div>`;

  let specific = "";
  if (type === "med") {
    specific = `
      ${field("약 이름", `<input name="name" list="med-presets" required maxlength="40" value="${escapeHTML(preset.name || "")}" placeholder="예: 심장사상충약">`)}
      <div class="form-row">
        ${field("시간", `<input type="time" name="time" value="${hhmm}">`)}
        ${field("메모", `<input name="memo" maxlength="80" placeholder="예: 반 알">`, "(선택)")}
      </div>`;
  } else if (type === "vaccine") {
    specific = `
      ${field("접종 이름", `<input name="name" list="vaccine-presets" required maxlength="40" placeholder="예: 종합백신">`)}
      ${field("병원", `<input name="hospital" maxlength="40">`, "(선택)")}
      ${field("다음 접종일", `<input type="date" name="next">`, "(선택 · 입력하면 정기 일정에 추가돼요)")}`;
  } else if (type === "weight") {
    specific = field("체중 (kg)", `<input type="number" name="kg" step="0.01" min="0.01" max="150" required inputmode="decimal" placeholder="예: 4.35">`);
  } else if (type === "vet") {
    specific = `
      ${field("병원 이름", `<input name="hospital" maxlength="40" value="${escapeHTML(S.petById(petId)?.vetName || "")}">`)}
      ${field("방문 이유", `<input name="reason" maxlength="60" required placeholder="예: 정기검진, 피부 진료">`)}
      <div class="form-row">
        ${field("진료비 (원)", `<input type="number" name="cost" min="0" step="100" inputmode="numeric">`, "(선택)")}
        ${field("다음 방문일", `<input type="date" name="next">`, "(선택)")}
      </div>
      ${field("수의사 소견·메모", `<textarea name="memo" rows="3" maxlength="400"></textarea>`, "(선택)")}`;
  } else if (type === "symptom") {
    specific = `
      <fieldset class="check-group"><legend>증상</legend>
        ${S.SYMPTOMS.map((s) => `<label class="check-chip"><input type="checkbox" name="symptoms" value="${s}"><span>${s}</span></label>`).join("")}
      </fieldset>
      <div class="form-row">
        ${field("정도", `<select name="level"><option value="1">가벼움</option><option value="2" selected>보통</option><option value="3">심함</option></select>`)}
        ${field("시간", `<input type="time" name="time" value="${hhmm}">`)}
      </div>
      ${field("메모", `<textarea name="memo" rows="2" maxlength="300" placeholder="예: 아침밥 먹고 30분 뒤 노란 토"></textarea>`, "(선택)")}
      <p class="muted small">증상이 심하거나 계속되면 기록보다 병원 연락이 먼저예요.</p>`;
  } else {
    specific = field("메모", `<textarea name="memo" rows="3" maxlength="400" required></textarea>`);
  }

  openForm({
    title: `${t.emoji} ${t.name} 기록`,
    fields: common + specific,
    submitLabel: "기록하기",
    onSubmit: (fd) => {
      const pid = fd.get("petId");
      const d = fd.get("date");
      let data = {};
      if (type === "med") data = { name: fd.get("name").trim(), memo: fd.get("memo").trim(), forDate: preset.forDate || null };
      if (type === "vaccine") data = { name: fd.get("name").trim(), hospital: fd.get("hospital").trim(), forDate: preset.forDate || null };
      if (type === "weight") data = { kg: Number(fd.get("kg")) };
      if (type === "vet") data = { hospital: fd.get("hospital").trim(), reason: fd.get("reason").trim(), cost: Number(fd.get("cost")) || 0, memo: fd.get("memo").trim() };
      if (type === "symptom") {
        const symptoms = fd.getAll("symptoms");
        if (!symptoms.length) {
          toast("증상을 하나 이상 골라 주세요.");
          return false;
        }
        data = { symptoms, level: Number(fd.get("level")), memo: fd.get("memo").trim() };
      }
      if (type === "note") data = { memo: fd.get("memo").trim() };

      S.addRecord({ petId: pid, type, date: d, time: fd.get("time") || "", data, scheduleId: preset.scheduleId || null });

      const next = fd.get("next");
      if (next) {
        S.upsertSchedule({
          petId: pid,
          type: type === "vet" ? "vet" : "vaccine",
          title: type === "vet" ? `병원: ${data.reason}` : data.name,
          startDate: next,
          repeat: null,
          time: "",
        });
      }
      toast("기록했어요 ✅");
    },
  });
}
