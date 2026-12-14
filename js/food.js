// 먹어도 돼?: 음식 검색 + 출처가 달린 상세 화면
import { $, escapeHTML, getJSON, normalize } from "./util.js";

// 나중에 GitHub에 foods.json을 올리면 이 주소를 raw 주소로 바꾸면 돼요.
const FOODS_URL = "data/foods.json";

const STATUS_LABEL = { safe: "괜찮아요", caution: "주의", danger: "위험" };
const STATUS_ICON = { safe: "🟢", caution: "🟡", danger: "🔴" };
const rank = { danger: 0, caution: 1, safe: 2 };

let data = { foods: [], sources: {} };
let activeCategory = "전체";

const worst = (f) => Math.min(rank[f.dog], rank[f.cat]);
const matches = (f, q) => !q || [f.name, ...(f.aliases || [])].some((n) => normalize(n).includes(q));

function renderChips() {
  const cats = ["전체", ...new Set(data.foods.map((f) => f.category))];
  $("#food-chips").innerHTML = cats
    .map((c) => `<button class="chip${c === activeCategory ? " is-active" : ""}" data-cat="${escapeHTML(c)}">${escapeHTML(c)}</button>`)
    .join("");
}

function renderList() {
  const q = normalize($("#food-search").value.trim());
  const items = data.foods
    .filter((f) => activeCategory === "전체" || f.category === activeCategory)
    .filter((f) => matches(f, q))
    .sort((a, b) => worst(a) - worst(b) || a.name.localeCompare(b.name, "ko"));

  $("#food-count").textContent = `${items.length}개 음식`;
  const list = $("#food-list");

  if (!items.length) {
    list.innerHTML = `<li class="empty">아직 데이터에 없는 음식이에요.<br>모르는 음식은 주기 전에 수의사에게 물어보세요.</li>`;
    return;
  }

  list.innerHTML = items
    .map(
      (f) => `
      <li>
        <button class="row-card" data-id="${escapeHTML(f.id)}">
          <span class="row-emoji" aria-hidden="true">${f.emoji}</span>
          <span class="row-body">
            <span class="row-title">${escapeHTML(f.name)}</span>
            <span class="row-desc">${escapeHTML(f.summary)}</span>
            <span class="verdicts">
              <span>🐶 <span class="badge ${f.dog}">${STATUS_LABEL[f.dog]}</span></span>
              <span>🐱 <span class="badge ${f.cat}">${STATUS_LABEL[f.cat]}</span></span>
            </span>
          </span>
        </button>
      </li>`
    )
    .join("");
}

function renderDetail(food) {
  const sources = (food.sources || [])
    .map((s) => {
      const src = data.sources[s.id];
      if (!src) return "";
      const authors = src.authorsKo || src.authors;
      const publisher = src.publisherKo || src.publisher;
      const meta = [publisher?.includes(authors) ? null : authors, publisher, src.year && `${src.year}년`]
        .filter(Boolean)
        .join(" · ");
      return `
        <li>
          <span class="source-type">${escapeHTML(src.type)}</span>
          <a href="${escapeHTML(src.url)}" target="_blank" rel="noopener">${escapeHTML(src.titleKo || src.title)}</a>
          <span class="source-meta">${escapeHTML(meta)}</span>
          <span class="source-meta">원제: ${escapeHTML(src.title)}${src.doi ? ` · DOI ${escapeHTML(src.doi)}` : ""}</span>
          <span class="source-meta">참고한 부분: ${escapeHTML(s.note)}</span>
        </li>`;
    })
    .join("");

  const box = (who, status) => `<div class="verdict-box ${status}">${who} ${STATUS_ICON[status]} ${STATUS_LABEL[status]}</div>`;

  $("#food-detail").innerHTML = `
    <div class="detail-head">
      <span class="detail-emoji" aria-hidden="true">${food.emoji}</span>
      <div>
        <h2>${escapeHTML(food.name)}</h2>
        <span class="muted small">${escapeHTML(food.category)}</span>
      </div>
    </div>
    <div class="detail-verdicts">${box("🐶 강아지", food.dog)}${box("🐱 고양이", food.cat)}</div>
    <p><strong>${escapeHTML(food.summary)}</strong></p>
    <h3>자세히</h3>
    <p>${escapeHTML(food.detail)}</p>
    ${food.dose ? `<h3>얼마나 먹으면 위험해요?</h3><p class="dose">${escapeHTML(food.dose)}</p>` : ""}
    <h3>출처</h3>
    <ol class="source-list">${sources}</ol>
    <p class="muted small">참고용 정보예요. 먹었다면 바로 동물병원에 연락하세요.</p>`;
  $("#food-dialog").showModal();
}

export async function initFood() {
  $("#food-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-cat]");
    if (!chip) return;
    activeCategory = chip.dataset.cat;
    renderChips();
    renderList();
  });
  $("#food-search").addEventListener("input", renderList);
  $("#food-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-id]");
    const food = btn && data.foods.find((f) => f.id === btn.dataset.id);
    if (food) renderDetail(food);
  });

  try {
    data = await getJSON(FOODS_URL);
    renderChips();
    renderList();
  } catch (e) {
    console.error(e);
    $("#food-list").innerHTML = `<li class="empty">음식 데이터를 못 불러왔어요.<br>index.html을 더블클릭하지 말고 로컬 서버로 열어 주세요.</li>`;
  }
}
