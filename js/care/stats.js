// 가족 돌봄 통계 (플러스)
// 기록마다 붙는 '기록한 사람'(by)으로, 누가 밥·산책·약을 얼마나 챙겼는지 보여줘요.
import { escapeHTML, ymd, parseYmd } from "../util.js";
import * as S from "./store.js";
import { needPet, plusBadge } from "./ui.js";
import { isPlus, lockedCardHTML } from "../plus.js";

let period = "week";

const PERIODS = { week: "이번 주", lastweek: "지난주", month: "이번 달" };
const COLORS = ["#e07a3f", "#3b82f6", "#2f7d5b", "#8e6bbf", "#d9534f", "#c99a2e"];
const NOBODY = "__nobody";
const NOBODY_COLOR = "#b5aca3";

// 돌봄 종류: 기록 type → 묶음
const KINDS = [
  { id: "routine", name: "밥·물·돌봄", emoji: "🍚", types: ["routine"] },
  { id: "walk", name: "산책", emoji: "🦮", types: ["walk"] },
  { id: "med", name: "약·접종", emoji: "💊", types: ["med", "vaccine"] },
  { id: "health", name: "건강 기록", emoji: "📝", types: ["weight", "symptom", "vet", "note"] },
];
const kindOf = (type) => KINDS.find((k) => k.types.includes(type));

function range() {
  const today = new Date();
  if (period === "month") {
    const from = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: ymd(from), to: ymd(today), days: today.getDate(), start: from };
  }
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  if (period === "lastweek") monday.setDate(monday.getDate() - 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: ymd(monday), to: ymd(period === "week" ? today : sunday), days: 7, start: monday };
}

// 산책은 여러 아이를 같이 데리고 나가면 아이마다 기록이 생겨요. 같은 산책은 한 번으로 세요.
function careActions(petId, { from, to }) {
  const seenWalk = new Set();
  const out = [];
  for (const r of S.records({ petId, from, to })) {
    const kind = kindOf(r.type);
    if (!kind) continue;
    if (r.type === "walk") {
      const sid = r.data.sessionId || r.id;
      if (seenWalk.has(sid)) continue;
      seenWalk.add(sid);
    }
    out.push({ who: r.by && S.memberById(r.by) ? r.by : NOBODY, kind: kind.id, date: r.date, meters: r.type === "walk" ? Number(r.data.meters) || 0 : 0 });
  }
  return out;
}

const whoName = (id) => (id === NOBODY ? "이름 없음" : S.memberLabel(id));

function dailySVG(people, actions, { start, days }) {
  const dates = Array.from({ length: days }, (_, i) => ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const perDay = dates.map((d) => people.map((p) => actions.filter((a) => a.date === d && a.who === p.id).length));
  const max = Math.max(1, ...perDay.map((row) => row.reduce((s, n) => s + n, 0)));
  const W = 600, H = 170, pb = 24, pt = 10;
  const slot = W / days;
  const bw = Math.min(40, slot * 0.7);
  const unit = (H - pb - pt) / max;
  const week = "일월화수목금토";
  const bars = dates
    .map((d, i) => {
      let y = H - pb;
      const x = i * slot + (slot - bw) / 2;
      const rects = perDay[i]
        .map((n, j) => {
          if (!n) return "";
          const h = n * unit;
          y -= h;
          return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${people[j].color}"><title>${escapeHTML(people[j].name)} ${n}번</title></rect>`;
        })
        .join("");
      const label = days === 7 ? week[parseYmd(d).getDay()] : i % 5 === 0 || i === days - 1 ? String(parseYmd(d).getDate()) : "";
      return `${rects}<text x="${(i * slot + slot / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="axis">${label}</text>`;
    })
    .join("");
  return `<svg class="chart daily" viewBox="0 0 ${W} ${H}" role="img" aria-label="날짜별 돌봄 횟수">${bars}</svg>`;
}

export function renderStats(el, { petId }) {
  if (needPet(el)) return;
  if (!isPlus()) {
    el.innerHTML = lockedCardHTML("stats");
    return;
  }
  const r = range();
  const actions = careActions(petId, r);

  // 사람 목록: 기록이 많은 순서. 등록된 사람은 순서대로 같은 색을 써요.
  const memberIds = S.members().map((m) => m.id);
  const ids = [...new Set(actions.map((a) => a.who))];
  const people = ids
    .map((id) => {
      const mine = actions.filter((a) => a.who === id);
      return {
        id,
        name: whoName(id),
        color: id === NOBODY ? NOBODY_COLOR : COLORS[Math.max(0, memberIds.indexOf(id)) % COLORS.length],
        total: mine.length,
        byKind: Object.fromEntries(KINDS.map((k) => [k.id, mine.filter((a) => a.kind === k.id).length])),
        km: mine.reduce((s, a) => s + a.meters, 0) / 1000,
      };
    })
    .sort((a, b) => b.total - a.total);
  const total = actions.length;
  const named = people.filter((p) => p.id !== NOBODY);
  const mvp = named[0];

  const tabs = Object.entries(PERIODS)
    .map(([id, name]) => `<button class="seg-btn${id === period ? " is-active" : ""}" data-stat-period="${id}">${name}</button>`)
    .join("");

  const leaders = KINDS.map((k) => {
    const top = [...named].sort((a, b) => b.byKind[k.id] - a.byKind[k.id])[0];
    if (!top || !top.byKind[k.id]) return "";
    return `<li><span>${k.emoji} ${k.name}</span><strong>${escapeHTML(top.name)}</strong><span class="muted small">${top.byKind[k.id]}번${k.id === "walk" && top.km ? ` · ${top.km.toFixed(1)}km` : ""}</span></li>`;
  }).join("");

  const noNames = !S.members().length || !named.length;

  el.innerHTML = `
    <div class="card pad">
      <h3 class="sec-title">👨‍👩‍👧 가족 돌봄 통계 ${plusBadge()}</h3>
      <div class="seg">${tabs}</div>
      <p class="muted small">${r.from.slice(5).replace("-", "/")} ~ ${r.to.slice(5).replace("-", "/")} · 돌봄 ${total}번</p>
      ${
        noNames
          ? `<div class="notice info-notice small">누가 했는지 보려면 <strong>가족·공유 → 함께 돌보는 사람</strong>에 가족을 추가하고, 각자 기기에서 '이 기기를 쓰는 사람'을 골라 주세요. 그다음 기록부터 이름이 붙어요.</div>`
          : ""
      }
      ${
        mvp
          ? `<div class="mvp"><span class="mvp-crown" aria-hidden="true">👑</span><span>${PERIODS[period]} 돌봄왕은 <strong>${escapeHTML(mvp.name)}</strong>! <span class="muted small">${mvp.total}번 · 전체의 ${Math.round((mvp.total / total) * 100)}%</span></span></div>`
          : ""
      }
      ${
        total
          ? `<div class="share-bar" role="img" aria-label="사람별 돌봄 비율">
               ${people.map((p) => `<span style="width:${(p.total / total) * 100}%;background:${p.color}" title="${escapeHTML(p.name)} ${p.total}번"></span>`).join("")}
             </div>
             <ul class="people-stats">
               ${people
                 .map(
                   (p) => `<li>
                     <span class="dot" style="background:${p.color}"></span>
                     <strong>${escapeHTML(p.name)}</strong>
                     <span class="ps-total">${p.total}번 <span class="muted">${Math.round((p.total / total) * 100)}%</span></span>
                     <span class="ps-kinds muted small">${KINDS.filter((k) => p.byKind[k.id]).map((k) => `${k.emoji} ${p.byKind[k.id]}`).join(" · ")}${p.km ? ` · ${p.km.toFixed(1)}km` : ""}</span>
                   </li>`
                 )
                 .join("")}
             </ul>`
          : `<p class="muted small center">${PERIODS[period]}에는 아직 돌봄 기록이 없어요. 오늘 탭에서 밥·물을 체크하거나 산책을 기록해 보세요.</p>`
      }
    </div>
    ${
      total
        ? `<div class="card pad">
             <h3 class="sec-title">날짜별로 보기</h3>
             ${dailySVG(people, actions, r)}
             <p class="legend small">${people.map((p) => `<span><span class="dot" style="background:${p.color}"></span>${escapeHTML(p.name)}</span>`).join("")}</p>
           </div>`
        : ""
    }
    ${leaders ? `<div class="card pad"><h3 class="sec-title">이 분야 최고</h3><ul class="leaders">${leaders}</ul></div>` : ""}
    <p class="muted tiny">오늘 할 일 체크, 산책, 약·접종, 체중·증상·병원·메모 기록을 셌어요. 여러 아이를 함께 데려간 산책은 한 번으로 세요. 가족 기록은 공유 파일을 합치면 함께 보여요.</p>`;
}

export function handleStatsClick(e, { rerender }) {
  const p = e.target.closest("[data-stat-period]")?.dataset.statPeriod;
  if (p) {
    period = p;
    rerender();
  }
}
