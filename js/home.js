// 홈: 랜덤 사진 + 오늘의 상식(한국어로 번역)
import { $, $$, getJSON, translateToKorean } from "./util.js";

let pet = "dog";
let requestNo = 0;

// 사진 API가 하나 실패하면 다음 걸 시도해요.
const photoSources = {
  dog: [
    async () => (await getJSON("https://dog.ceo/api/breeds/image/random")).message,
    async () => (await getJSON("https://random.dog/woof.json?filter=mp4,webm")).url,
  ],
  cat: [
    async () => (await getJSON("https://api.thecatapi.com/v1/images/search"))[0].url,
    async () => {
      const d = await getJSON("https://cataas.com/cat?json=true");
      return d.url.startsWith("http") ? d.url : `https://cataas.com${d.url}`;
    },
  ],
};

const factSources = {
  dog: [async () => (await getJSON("https://dogapi.dog/api/v2/facts?limit=1")).data[0].attributes.body],
  cat: [
    async () => (await getJSON("https://catfact.ninja/fact")).fact,
    async () => (await getJSON("https://meowfacts.herokuapp.com/")).data[0],
  ],
};

async function firstThatWorks(list) {
  for (const fn of list) {
    try {
      return await fn();
    } catch (e) {
      console.warn(e);
    }
  }
  return null;
}

async function loadPet() {
  const myNo = ++requestNo; // 버튼을 빠르게 여러 번 눌러도 마지막 결과만 보여줘요.
  const photo = $("#pet-photo");
  const status = $("#photo-status");
  const factEl = $("#pet-fact");
  const original = $("#fact-original");
  const nextBtn = $("#next-btn");

  nextBtn.disabled = true;
  photo.hidden = true;
  status.hidden = false;
  status.textContent = "사진 불러오는 중…";
  factEl.textContent = "상식 불러오는 중…";
  original.hidden = true;

  const [url, factEn] = await Promise.all([firstThatWorks(photoSources[pet]), firstThatWorks(factSources[pet])]);
  if (myNo !== requestNo) return;

  if (url) {
    photo.onload = () => {
      photo.hidden = false;
      status.hidden = true;
    };
    photo.onerror = () => (status.textContent = "사진을 못 불러왔어요 😢");
    photo.src = url;
    photo.alt = pet === "dog" ? "랜덤 강아지 사진" : "랜덤 고양이 사진";
  } else {
    status.textContent = "사진을 못 불러왔어요 😢";
  }
  nextBtn.disabled = false;

  if (!factEn) {
    factEl.textContent = "상식을 못 불러왔어요. 잠시 후 다시 시도해 주세요.";
    return;
  }

  factEl.textContent = "한국어로 바꾸는 중…";
  const ko = await translateToKorean(factEn);
  if (myNo !== requestNo) return;

  $("#pet-fact-en").textContent = factEn;
  original.hidden = false;
  factEl.textContent = ko || "번역을 잠시 못 하고 있어요. 아래 '원문 보기'에서 영어로 볼 수 있어요.";
}

export function initHome() {
  $$("[data-pet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pet = btn.dataset.pet;
      $$("[data-pet]").forEach((b) => b.classList.toggle("is-active", b === btn));
      loadPet();
    });
  });
  $("#next-btn").addEventListener("click", loadPet);
  loadPet();
}
