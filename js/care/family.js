// 가족·공유 (플러스): 함께 돌보는 사람, 돌봄 안내서, 기록 주고받기, 알림
import { escapeHTML, toast, kindById, ymd } from "../util.js";
import * as S from "./store.js";
import { openForm, field, needPet, plusBadge, requirePlus, fmtDate, petOptions } from "./ui.js";
import { printHTML } from "./report.js";
import { enableNotify, disableNotify, notifyOn, notifySupported, downloadICS } from "./notify.js";
import { SUPABASE_URL } from "../config.js";

let sheetPet = null;

export function renderFamily(el, { petId }) {
  if (needPet(el)) return;
  if (!sheetPet || !S.petById(sheetPet) || S.petById(sheetPet).deleted) sheetPet = petId !== "all" ? petId : S.pets()[0].id;
  const me = S.getMe();
  const list = S.members();
  const syncReady = !!SUPABASE_URL;

  el.innerHTML = `
    <div class="card pad">
      <div class="row-between">
        <h3 class="sec-title">함께 돌보는 사람 ${plusBadge()}</h3>
        <button class="chip small-chip" data-fam="add-member">+ 추가</button>
      </div>
      <p class="muted small">누가 밥을 줬는지, 약을 먹였는지 기록에 이름이 남아요.</p>
      <ul class="plain-list member-list">
        ${list
          .map(
            (m) => `<li class="member${m.id === me ? " me" : ""}">
              <span>${S.ROLES[m.role]?.emoji || "🙂"} <strong>${escapeHTML(m.name)}</strong> <span class="muted small">${S.ROLES[m.role]?.name || ""}${m.until ? ` · ${fmtDate(m.until)}까지` : ""}</span>
              ${m.id === me ? `<span class="me-tag">이 기기</span>` : ""}</span>
              <span class="member-acts">
                ${m.id !== me ? `<button class="link-btn small" data-fam="set-me" data-id="${m.id}">이 기기로</button>` : ""}
                <button class="icon-btn small" data-fam="edit-member" data-id="${m.id}" aria-label="고치기">✏️</button>
              </span>
            </li>`
          )
          .join("") || `<li class="muted small">아직 아무도 없어요. 나부터 추가해 보세요.</li>`}
      </ul>
    </div>

    <div class="card pad">
      <h3 class="sec-title">펫시터용 돌봄 안내서 ${plusBadge()}</h3>
      <p class="muted small">밥 양, 약 시간, 매일 할 일, 병원 연락처를 한 장에 모아요. 인쇄하거나 PDF로 보내 주세요.</p>
      <div class="form">
        <label>반려동물<select id="sheet-pet">${petOptions(sheetPet)}</select></label>
      </div>
      <div class="btn-row">
        <button class="chip" data-fam="edit-profile">✏️ 프로필·돌봄 정보 채우기</button>
        <button class="chip" data-fam="print-sheet">🖨️ 안내서 인쇄 / PDF</button>
      </div>
    </div>

    <div class="card pad">
      <h3 class="sec-title">기록 주고받기 ${plusBadge()}</h3>
      <p class="muted small">
        가족이나 펫시터 폰에 <strong>공유 파일</strong>을 보내면 그 폰에서 '받은 파일 합치기'로 열어요.
        서로 남긴 기록이 합쳐지고, 같은 기록은 나중에 고친 쪽이 남아요.
      </p>
      <div class="btn-row">
        <button class="chip" data-fam="export">📤 공유 파일 보내기</button>
        <label class="chip file-chip">📥 받은 파일 합치기<input type="file" accept=".json,application/json" id="share-import" hidden></label>
      </div>
      <p class="muted small sync-note">
        ${syncReady ? "실시간 공유 서버가 설정되어 있어요." : "💡 실시간 자동 공유(폰끼리 바로 반영)는 서버를 연결하면 쓸 수 있어요. 지금은 파일로 주고받아요."}
      </p>
    </div>

    <div class="card pad">
      <h3 class="sec-title">알림 ${plusBadge()}</h3>
      <div class="toggle-row">
        <span>
          <strong>앱 알림</strong><br>
          <span class="muted small">앱이 열려 있을 때, 약·돌봄 시간이 되면 알려줘요.</span>
        </span>
        ${notifySupported()
          ? `<button class="chip${notifyOn() ? " is-active" : ""}" data-fam="toggle-notify">${notifyOn() ? "켜짐" : "꺼짐"}</button>`
          : `<span class="muted small">지원 안 됨</span>`}
      </div>
      <div class="toggle-row">
        <span>
          <strong>휴대폰 캘린더에 추가</strong><br>
          <span class="muted small">앱을 닫아도 캘린더 앱이 알려줘요. 정기 일정과 시간이 정해진 할 일이 들어가요.</span>
        </span>
        <button class="chip" data-fam="ics">📅 파일 받기</button>
      </div>
    </div>`;
}

function memberForm(m) {
  openForm({
    title: m ? "구성원 고치기" : "함께 돌보는 사람 추가",
    fields: `
      ${field("이름", `<input name="name" required maxlength="16" value="${escapeHTML(m?.name || "")}" placeholder="예: 엄마, 민지, 펫시터 김OO">`)}
      ${field("역할", `<select name="role">${Object.entries(S.ROLES).map(([k, r]) => `<option value="${k}"${m?.role === k ? " selected" : ""}>${r.emoji} ${r.name}</option>`).join("")}</select>`)}
      ${field("돌봐주는 기간 끝", `<input type="date" name="until" value="${m?.until || ""}">`, "(펫시터라면 선택)")}
      ${!m ? `<label class="check-inline"><input type="checkbox" name="isMe" ${S.getMe() ? "" : "checked"}> 이 기기를 쓰는 사람이에요</label>` : ""}`,
    danger: m && { label: "이 사람 삭제", confirm: `${m.name}을(를) 목록에서 지울까요? 남긴 기록은 그대로 있어요.`, onClick: () => S.remove("members", m.id) },
    onSubmit: (fd) => {
      const saved = S.upsertMember({ id: m?.id, name: fd.get("name").trim(), role: fd.get("role"), until: fd.get("until") || "" });
      if (fd.get("isMe")) {
        S.setMe(saved.id);
        S.save();
      }
    },
  });
}

export function petProfileForm(pet) {
  openForm({
    title: pet ? `${pet.name} 프로필` : "반려동물 등록",
    fields: `
      <div class="form-row">
        ${field("이름", `<input name="name" required maxlength="20" value="${escapeHTML(pet?.name || "")}" placeholder="예: 콩이">`)}
        ${field("종류", `<select name="kind">${["dog", "cat", "rabbit", "hamster", "bird", "fish", "reptile", "etc"].map((k) => `<option value="${k}"${(pet?.kind || "dog") === k ? " selected" : ""}>${kindById(k).emoji} ${kindById(k).name}</option>`).join("")}</select>`)}
      </div>
      <div class="form-row">
        ${field("생일", `<input type="date" name="birth" value="${pet?.birth || ""}" max="${ymd(new Date())}">`, "(선택)")}
        ${field("성별", `<select name="sex"><option value="">-</option><option value="m"${pet?.sex === "m" ? " selected" : ""}>수컷</option><option value="f"${pet?.sex === "f" ? " selected" : ""}>암컷</option></select>`)}
      </div>
      ${field("중성화", `<select name="neutered"><option value="">-</option><option value="yes"${pet?.neutered === "yes" ? " selected" : ""}>했음</option><option value="no"${pet?.neutered === "no" ? " selected" : ""}>안 했음</option></select>`)}
      ${field("밥 (사료·양·횟수)", `<input name="feeding" maxlength="80" value="${escapeHTML(pet?.feeding || "")}" placeholder="예: ○○사료 하루 2번, 한 번에 종이컵 반">`, "(선택)")}
      ${field("알레르기·주의할 점", `<input name="allergies" maxlength="80" value="${escapeHTML(pet?.allergies || "")}" placeholder="예: 닭고기 알레르기, 천둥 무서워함">`, "(선택)")}
      <div class="form-row">
        ${field("다니는 병원", `<input name="vetName" maxlength="30" value="${escapeHTML(pet?.vetName || "")}">`, "(선택)")}
        ${field("병원 전화", `<input name="vetPhone" type="tel" maxlength="20" value="${escapeHTML(pet?.vetPhone || "")}">`, "(선택)")}
      </div>
      ${field("보호자 비상 연락처", `<input name="emergency" type="tel" maxlength="40" value="${escapeHTML(pet?.emergency || "")}">`, "(선택 · 안내서에 들어가요)")}
      ${field("펫시터에게 하고 싶은 말", `<textarea name="notes" rows="3" maxlength="400">${escapeHTML(pet?.notes || "")}</textarea>`, "(선택)")}`,
    submitLabel: pet ? "저장" : "등록",
    danger: pet && {
      label: `${pet.name} 삭제`,
      confirm: `${pet.name}와(과) 모든 기록·일정을 지울까요? 되돌릴 수 없어요.`,
      onClick: () => S.remove("pets", pet.id),
    },
    onSubmit: (fd) => {
      const data = Object.fromEntries(["name", "kind", "birth", "sex", "neutered", "feeding", "allergies", "vetName", "vetPhone", "emergency", "notes"].map((k) => [k, (fd.get(k) || "").trim()]));
      const saved = S.upsertPet({ id: pet?.id, ...data });
      toast(pet ? "저장했어요." : `${saved.name} 등록 완료! 매일 할 일 3개를 기본으로 넣었어요.`);
    },
  });
}

function careSheetHTML(petId) {
  const pet = S.petById(petId);
  const routines = S.routines(petId).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  const today = ymd(new Date());
  const scheds = S.schedules(petId)
    .map((s) => ({ s, next: S.nextOccurrence(s, today) }))
    .filter((x) => x.next)
    .sort((a, b) => a.next.localeCompare(b.next));
  const owners = S.members().filter((m) => m.role === "owner");
  const row = (k, v) => (v ? `<tr><th>${k}</th><td>${escapeHTML(v)}</td></tr>` : "");

  return `
    <article class="report care-sheet">
      <header class="report-head">
        <div>
          <h2>${kindById(pet.kind).emoji} ${escapeHTML(pet.name)} 돌봄 안내서</h2>
          <p class="muted small">돌봐주셔서 고마워요! 아래 내용을 꼭 확인해 주세요.</p>
        </div>
        <p class="muted small">${fmtDate(today)}</p>
      </header>
      <section>
        <h3>기본</h3>
        <table class="kv">
          ${row("밥", pet.feeding)}
          ${row("알레르기·주의", pet.allergies)}
          ${row("다니는 병원", [pet.vetName, pet.vetPhone].filter(Boolean).join(" · "))}
          ${row("보호자 연락처", [owners.map((o) => o.name).join(", "), pet.emergency].filter(Boolean).join(" · "))}
        </table>
      </section>
      <section>
        <h3>매일 할 일</h3>
        <table class="grid-table checkbox-table">
          <tr><th>할 일</th><th>시간</th><th>✓</th></tr>
          ${routines.map((r) => `<tr><td>${r.emoji || ""} ${escapeHTML(r.title)}</td><td>${r.time || "-"}</td><td class="box">☐</td></tr>`).join("") || `<tr><td colspan="3">없음</td></tr>`}
        </table>
      </section>
      <section>
        <h3>약·일정</h3>
        ${scheds.length ? `<ul>${scheds.slice(0, 10).map(({ s, next }) => `<li><strong>${fmtDate(next)}</strong> ${escapeHTML(s.title)}${s.time ? ` · ${s.time}` : ""} <span class="muted small">(${S.repeatLabel(s.repeat)})</span></li>`).join("")}</ul>` : `<p class="muted small">정해진 약·일정이 없어요.</p>`}
      </section>
      ${pet.notes ? `<section><h3>부탁드려요</h3><p class="pre">${escapeHTML(pet.notes)}</p></section>` : ""}
      <section class="danger-box">
        <h3>이럴 땐 바로 연락해 주세요</h3>
        <p>초콜릿·포도·양파·자일리톨(무설탕 껌) 등을 먹었을 때, 숨쉬기 힘들어할 때, 계속 토하거나 축 늘어질 때는 보호자와 병원에 바로 연락해 주세요.</p>
      </section>
      <footer class="report-foot muted small">댕냥이 건강수첩에서 만든 안내서예요.</footer>
    </article>`;
}

function exportShare() {
  const payload = S.exportShare();
  const json = JSON.stringify(payload);
  const name = `댕냥이-공유-${ymd(new Date())}.json`;
  const file = new File([json], name, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: "댕냥이 돌봄 기록", text: "댕냥이 앱의 '받은 파일 합치기'로 열어 주세요." }).catch(() => {});
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("공유 파일을 저장했어요. 카톡 등으로 보내 주세요.");
}

async function importShare(file) {
  try {
    const payload = JSON.parse(await file.text());
    const { added, updated } = S.mergeShare(payload);
    toast(`합치기 완료! 새 항목 ${added}개, 바뀐 항목 ${updated}개`);
    if (!S.getMe() && S.members().length) toast("가족·공유에서 '이 기기로'를 눌러 내 이름을 골라 주세요.");
  } catch (err) {
    console.error(err);
    toast(err.message.includes("댕냥이") ? err.message : "파일을 읽지 못했어요.");
  }
}

export function handleFamilyEvent(e, { rerender }) {
  if (e.type === "change") {
    if (e.target.id === "sheet-pet") {
      sheetPet = e.target.value;
      return;
    }
    if (e.target.id === "share-import" && e.target.files[0]) {
      if (!requirePlus("기록 주고받기")) return;
      importShare(e.target.files[0]);
      e.target.value = "";
    }
    return;
  }
  const btn = e.target.closest("[data-fam]");
  if (!btn) return;
  const act = btn.dataset.fam;
  if (act === "add-member") memberForm(null);
  if (act === "edit-member") memberForm(S.memberById(btn.dataset.id));
  if (act === "set-me") {
    S.setMe(btn.dataset.id);
    S.save();
    toast(`이 기기는 이제 '${S.memberLabel(btn.dataset.id)}'(으)로 기록해요.`);
  }
  if (act === "edit-profile") petProfileForm(S.petById(sheetPet));
  if (act === "print-sheet" && requirePlus("돌봄 안내서")) printHTML(careSheetHTML(sheetPet));
  if (act === "export" && requirePlus("기록 주고받기")) exportShare();
  if (act === "toggle-notify" && requirePlus("알림")) {
    if (notifyOn()) {
      disableNotify();
      rerender();
    } else enableNotify().then(rerender);
  }
  if (act === "ics" && requirePlus("캘린더 알림")) downloadICS();
}
