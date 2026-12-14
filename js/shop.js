// 용품: 카테고리별 용품 종류 + 쇼핑몰 검색 링크
import { $, $$, escapeHTML, getJSON, normalize } from "./util.js";

let data = { categories: [], items: [] };
let pet = "all";
let category = "all";

const PET_WORD = { dog: "강아지", cat: "고양이", etc: "" };

function shopLinks(item) {
  // 지금 보고 있는 동물에 맞춰 검색어를 조금 다듬어요.
  let q = item.query;
  if (pet !== "all" && PET_WORD[pet] && !q.includes(PET_WORD[pet]) && q.includes("반려동물")) {
    q = q.replace("반려동물", PET_WORD[pet]);
  }
  const enc = encodeURIComponent(q);
  return `
    <a class="chip" href="https://search.shopping.naver.com/search/all?query=${enc}" target="_blank" rel="noopener">네이버쇼핑</a>
    <a class="chip" href="https://www.coupang.com/np/search?q=${enc}" target="_blank" rel="noopener">쿠팡</a>`;
}

const visibleItems = () => {
  const q = normalize($("#shop-search").value.trim());
  return data.items.filter(
    (i) =>
      (pet === "all" || i.pets.includes(pet)) &&
      (category === "all" || i.category === category) &&
      (!q || normalize(i.name + i.desc).includes(q))
  );
};

function renderCats() {
  const forPet = data.items.filter((i) => pet === "all" || i.pets.includes(pet));
  const counts = forPet.reduce((acc, i) => ((acc[i.category] = (acc[i.category] || 0) + 1), acc), {});
  const cats = [{ id: "all", name: "전체", emoji: "🗂️" }, ...data.categories.filter((c) => counts[c.id])];
  if (category !== "all" && !counts[category]) category = "all";

  $("#shop-cats").innerHTML = cats
    .map(
      (c) => `
      <button class="cat-tile${category === c.id ? " is-active" : ""}" data-cat="${c.id}">
        <span class="cat-emoji" aria-hidden="true">${c.emoji}</span>
        <span>${escapeHTML(c.name)}</span>
        <span class="muted small">${c.id === "all" ? forPet.length : counts[c.id]}</span>
      </button>`
    )
    .join("");
}

function renderList() {
  const items = visibleItems();
  const catName = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
  $("#shop-count").textContent = `${items.length}개`;
  $("#shop-list").innerHTML = items.length
    ? items
        .map(
          (i) => `
      <li class="row-card static">
        <span class="row-emoji" aria-hidden="true">${i.emoji}</span>
        <span class="row-body">
          <span class="row-title">${escapeHTML(i.name)} <span class="muted small">${escapeHTML(catName[i.category])}</span></span>
          <span class="row-desc">${escapeHTML(i.desc)}</span>
          <span class="tip">💡 ${escapeHTML(i.tip)}</span>
          <span class="shop-links">${shopLinks(i)}</span>
        </span>
      </li>`
        )
        .join("")
    : `<li class="empty">찾는 용품이 없어요.</li>`;
}

export async function initShop() {
  $$("[data-shop-pet]").forEach((btn) =>
    btn.addEventListener("click", () => {
      pet = btn.dataset.shopPet;
      $$("[data-shop-pet]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderCats();
      renderList();
    })
  );
  $("#shop-cats").addEventListener("click", (e) => {
    const tile = e.target.closest("[data-cat]");
    if (!tile) return;
    category = tile.dataset.cat;
    renderCats();
    renderList();
  });
  $("#shop-search").addEventListener("input", renderList);

  try {
    data = await getJSON("data/shop.json");
    renderCats();
    renderList();
  } catch (e) {
    console.error(e);
    $("#shop-list").innerHTML = `<li class="empty">용품 데이터를 못 불러왔어요.</li>`;
  }
}
