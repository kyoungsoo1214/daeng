// 댕냥이 플러스: 구독 상태, 기능 목록, 구독 화면
//
// ⚠️ 지금은 '테스트 결제'예요. 실제로 돈이 나가지 않고, 이 기기에 구독 상태만 저장해요.
// 진짜 정기결제를 붙이려면 결제대행사(예: 토스페이먼츠 정기결제)와
// 결제 결과를 확인하는 서버가 필요해요. 그때 subscribe() 안쪽만 바꾸면 되게 나눠 두었어요.
import { $, escapeHTML, store, toast } from "./util.js";
import { PLUS_UNLOCKED, PLUS_PRICE } from "./config.js";

const KEY = "dn.plus.v1"; // { since, expiresAt, autoRenew, method }
const DAY = 24 * 60 * 60 * 1000;

export const won = (n) => `${Number(n).toLocaleString("ko-KR")}원`;

// 플러스에서 열리는 기능 (구독 화면과 잠금 안내에 같이 써요)
export const PLUS_FEATURES = [
  { id: "expense", emoji: "💰", name: "반려동물 가계부", desc: "사료·병원·용품 지출을 기록하고 월별·항목별로 한눈에 봐요. 병원 기록의 진료비도 자동으로 합쳐요.", isNew: true, where: "건강수첩 → 가계부" },
  { id: "stats", emoji: "👨‍👩‍👧", name: "가족 돌봄 통계", desc: "누가 밥을 주고 산책을 얼마나 했는지, 가족별로 돌봄을 나눠 본 결과를 보여줘요.", isNew: true, where: "건강수첩 → 통계" },
  { id: "report", emoji: "🏥", name: "병원용 건강 리포트", desc: "체중·증상·투약·병원 기록을 모아 진료 볼 때 보여줄 리포트를 인쇄하거나 PDF로 저장해요.", where: "건강수첩 → 리포트" },
  { id: "sheet", emoji: "📋", name: "펫시터 돌봄 안내서", desc: "밥 시간, 약, 주의할 점, 병원 연락처를 한 장으로 정리해 맡길 때 건네요.", where: "건강수첩 → 가족·공유" },
  { id: "share", emoji: "🔄", name: "가족·펫시터와 기록 주고받기", desc: "공유 파일로 기록을 보내고 합쳐서, 누가 언제 무엇을 했는지 함께 봐요.", where: "건강수첩 → 가족·공유" },
  { id: "notify", emoji: "⏰", name: "약·돌봄 알림과 캘린더", desc: "약 먹일 시간을 알려주고, 휴대폰 캘린더에 정기 일정을 넣어줘요.", where: "건강수첩 → 가족·공유" },
];

// 플러스가 아니어도 계속 무료인 기능 (안전과 관련된 건 유료로 막지 않아요)
export const FREE_FEATURES = [
  "🍽️ 먹어도 돼? 음식 확인 (출처 포함)",
  "🚨 실종 전단지 만들기",
  "📍 주변 동물병원 찾기",
  "🦮 산책 날씨·미세먼지와 산책 기록",
  "📒 건강수첩 기본 기록 (오늘 할 일·달력·체중·증상·병원)",
  "📷 커뮤니티",
];

export const getPlus = () => store.get(KEY, null);

export function isPlus() {
  if (PLUS_UNLOCKED) return true; // 개발할 때 모두 열어 보는 스위치 (config.js)
  const p = getPlus();
  return !!p && p.expiresAt > Date.now();
}

function notify() {
  window.dispatchEvent(new CustomEvent("dn:plus"));
}
export const onPlusChange = (fn) => window.addEventListener("dn:plus", fn);

// 한 달 뒤 같은 날 (1월 31일 → 2월 28일처럼 말일에 맞춰요)
function addMonth(ts) {
  const d = new Date(ts);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

// 테스트 결제: 실제 결제 대신 구독 상태만 저장해요.
function subscribe(method) {
  const now = Date.now();
  store.set(KEY, { since: now, expiresAt: addMonth(now), autoRenew: true, method });
  notify();
}

// 해지해도 이미 낸 기간이 끝날 때까지는 쓸 수 있어요.
function setAutoRenew(on) {
  const p = getPlus();
  if (!p) return;
  store.set(KEY, { ...p, autoRenew: on });
  notify();
}

// 테스트 결제는 갱신 서버가 없어서, 자동 갱신이 켜져 있으면 앱을 열 때 기간을 이어 붙여요.
function renewIfNeeded() {
  const p = getPlus();
  if (!p?.autoRenew) return;
  let { expiresAt } = p;
  while (expiresAt <= Date.now()) expiresAt = addMonth(expiresAt);
  if (expiresAt !== p.expiresAt) store.set(KEY, { ...p, expiresAt });
}

const fmtDay = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
};

// 잠긴 기능을 눌렀을 때: 플러스 화면으로 보내고 그 기능을 표시해요.
export function goPlus(featureId = "") {
  store.set("dn.plus.highlight", featureId);
  location.hash = "#plus";
}

// 잠긴 화면 대신 보여줄 안내 카드
export function lockedCardHTML(featureId) {
  const f = PLUS_FEATURES.find((x) => x.id === featureId);
  return `
    <div class="card pad plus-locked">
      <p class="big-emoji">${f?.emoji || "🔒"}</p>
      <h3>${escapeHTML(f?.name || "플러스 기능")} <span class="plus-badge">PLUS</span></h3>
      <p class="muted">${escapeHTML(f?.desc || "")}</p>
      <button class="primary-btn plus-btn" data-go-plus="${featureId}">월 ${won(PLUS_PRICE)}으로 플러스 시작하기</button>
    </div>`;
}

// 어디서든 data-go-plus 버튼을 누르면 플러스 화면으로 가요.
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go-plus]");
  if (b) goPlus(b.dataset.goPlus);
});

// ===== 구독 화면 =====
const METHODS = [
  { id: "card", name: "신용·체크카드" },
  { id: "kakaopay", name: "카카오페이" },
  { id: "tosspay", name: "토스페이" },
  { id: "naverpay", name: "네이버페이" },
];

function statusHTML() {
  const p = getPlus();
  if (PLUS_UNLOCKED && !(p && p.expiresAt > Date.now())) {
    return `<div class="notice info-notice small">개발용 스위치(<code>js/config.js</code>의 <code>PLUS_UNLOCKED = true</code>)가 켜져 있어서 모든 플러스 기능이 열려 있어요.</div>`;
  }
  if (!p || p.expiresAt <= Date.now()) return "";
  const method = METHODS.find((m) => m.id === p.method)?.name || "";
  return `
    <div class="card pad plus-status">
      <h3 class="sec-title">✅ 플러스 이용 중</h3>
      <p class="small">${fmtDay(p.since)}부터 · ${escapeHTML(method)}</p>
      ${
        p.autoRenew
          ? `<p class="small">다음 결제일: <strong>${fmtDay(p.expiresAt)}</strong> · ${won(PLUS_PRICE)}</p>
             <button class="link-btn danger-text" data-plus="cancel">구독 해지하기</button>`
          : `<p class="small caution-text">해지했어요. <strong>${fmtDay(p.expiresAt)}</strong>까지는 계속 쓸 수 있어요.</p>
             <button class="link-btn" data-plus="resume">해지 취소하기</button>`
      }
    </div>`;
}

function renderPlus() {
  renewIfNeeded();
  const highlight = store.get("dn.plus.highlight", "");
  const active = (() => {
    const p = getPlus();
    return !!p && p.expiresAt > Date.now();
  })();
  $("#plus-body").innerHTML = `
    <div class="plus-hero">
      <p class="plus-hero-badge">댕냥이 PLUS</p>
      <h2>기록이 쌓일수록 더 똑똑해지는 건강수첩</h2>
      <p class="plus-price"><strong>월 ${won(PLUS_PRICE)}</strong> <span class="muted small">부가세 포함 · 언제든 해지</span></p>
    </div>
    ${statusHTML()}
    <div class="card pad">
      <h3 class="sec-title">플러스에서 열리는 기능</h3>
      <ul class="plus-features">
        ${PLUS_FEATURES.map(
          (f) => `
          <li class="${f.id === highlight ? "is-highlight" : ""}">
            <span class="pf-emoji" aria-hidden="true">${f.emoji}</span>
            <span>
              <strong>${escapeHTML(f.name)}</strong>${f.isNew ? ` <span class="new-badge">NEW</span>` : ""}
              <span class="pf-desc">${escapeHTML(f.desc)}</span>
              <span class="pf-where">${escapeHTML(f.where)}</span>
            </span>
          </li>`
        ).join("")}
      </ul>
    </div>
    <div class="card pad">
      <h3 class="sec-title">무료로 계속 쓸 수 있어요</h3>
      <p class="muted small">반려동물 안전과 관련된 기능은 플러스가 아니어도 모두 무료예요.</p>
      <ul class="plain-list free-list">${FREE_FEATURES.map((t) => `<li>${escapeHTML(t)}</li>`).join("")}</ul>
    </div>
    ${
      active
        ? ""
        : `<div class="card pad plus-checkout">
            <h3 class="sec-title">결제하기</h3>
            <div class="checkout-line"><span>댕냥이 플러스 (1개월, 자동 갱신)</span><strong>${won(PLUS_PRICE)}</strong></div>
            <fieldset class="check-group pay-methods"><legend>결제 수단</legend>
              ${METHODS.map((m, i) => `<label class="check-chip"><input type="radio" name="plus-method" value="${m.id}"${i === 0 ? " checked" : ""}><span>${m.name}</span></label>`).join("")}
            </fieldset>
            <label class="agree small"><input type="checkbox" id="plus-agree"> 매월 ${won(PLUS_PRICE)}이 자동으로 결제되는 것에 동의해요. 해지하면 남은 기간까지 쓸 수 있어요.</label>
            <button class="primary-btn plus-btn big" data-plus="subscribe">월 ${won(PLUS_PRICE)} 결제하고 시작하기</button>
            <p class="notice caution-notice small"><strong>테스트 모드</strong> · 아직 결제대행사와 연결하지 않아서 실제로 돈이 나가지 않아요. 버튼을 누르면 이 기기에서만 플러스가 켜져요.</p>
          </div>`
    }`;
  if (highlight) {
    store.set("dn.plus.highlight", "");
    // 화면 전환이 맨 위로 스크롤한 다음에 옮겨야 해서 조금 기다려요.
    setTimeout(() => $("#plus-body .is-highlight")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
  }
}

export function initPlus() {
  $("#plus-body").addEventListener("click", (e) => {
    const act = e.target.closest("[data-plus]")?.dataset.plus;
    if (!act) return;
    if (act === "subscribe") {
      if (!$("#plus-agree").checked) return toast("자동 결제에 동의해 주세요.");
      subscribe($("input[name='plus-method']:checked").value);
      toast("플러스가 시작됐어요! 🎉 (테스트 결제)");
    }
    if (act === "cancel" && confirm("구독을 해지할까요? 이번 결제 기간이 끝날 때까지는 계속 쓸 수 있어요.")) {
      setAutoRenew(false);
      toast("해지했어요.");
    }
    if (act === "resume") {
      setAutoRenew(true);
      toast("해지를 취소했어요.");
    }
    renderPlus();
    window.scrollTo({ top: 0 });
  });
  renderPlus();
}

export const onPlusShown = renderPlus;

// 헤더의 PLUS 버튼 글자: 구독 중이면 '✓ PLUS'
export function renderPlusButton() {
  const btn = $("#plus-top-btn");
  if (btn) btn.textContent = isPlus() ? "✓ PLUS" : "PLUS";
}
onPlusChange(renderPlusButton);
