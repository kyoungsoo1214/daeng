// 탭 이동을 담당해요. 각 화면은 처음 열릴 때 한 번만 준비(init)해요.
import { $, $$ } from "./util.js";
import { initHome } from "./home.js";
import { initFood } from "./food.js";
import { initCare, onCareShown } from "./care/index.js";
import { initWalk, onWalkShown } from "./walk.js";
import { startNotifyLoop } from "./care/notify.js";
import { initCommunity } from "./community.js";
import { initShop } from "./shop.js";
import { initNearby, onNearbyShown } from "./nearby.js";
import { initPlus, onPlusShown, renderPlusButton } from "./plus.js";

// 앱을 처음 열었을 때 보여줄 화면
const DEFAULT_VIEW = "food";

const views = {
  home: { init: initHome },
  food: { init: initFood },
  care: { init: initCare, onShow: onCareShown },
  walk: { init: initWalk, onShow: onWalkShown },
  community: { init: initCommunity },
  shop: { init: initShop },
  nearby: { init: initNearby, onShow: onNearbyShown },
  plus: { init: initPlus, onShow: onPlusShown },
};
renderPlusButton();
const started = new Set();

function show(name) {
  if (!views[name]) name = DEFAULT_VIEW;
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".bottom-nav a").forEach((a) => {
    const on = a.dataset.view === name;
    a.classList.toggle("is-active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("#view-title").textContent = $(`#view-${name}`).dataset.title;

  if (!started.has(name)) {
    started.add(name);
    views[name].init();
  }
  views[name].onShow?.();
  window.scrollTo({ top: 0 });
}

// 예전 '약 달력' 주소로 들어오면 건강수첩으로 보내요.
const route = () => {
  const h = location.hash.slice(1);
  return h === "meds" ? "care" : h || DEFAULT_VIEW;
};
window.addEventListener("hashchange", () => show(route()));
show(route());

// 알림이 켜져 있으면, 앱이 열려 있는 동안 약·돌봄 시간을 확인해요.
startNotifyLoop();

// 시트(다이얼로그) 바깥이나 ✕ 버튼을 누르면 닫기
$$("dialog").forEach((d) => {
  d.addEventListener("click", (e) => {
    if (e.target === d || e.target.closest("[data-close]")) d.close();
  });
});
