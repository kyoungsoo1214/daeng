// 커뮤니티: 반려동물 사진 올리기, 좋아요, 댓글
// 지금은 브라우저의 IndexedDB(이 기기)에 저장해요.
// 나중에 서버(Firebase, Supabase 등)를 붙일 때는 아래 postStore 부분만 바꾸면 돼요.
import { $, escapeHTML, store, uid, ymd, kindById, kindOptionsHTML, ANIMAL_KINDS, toast } from "./util.js";
import { drawFlyer, formatLostWhen, lostWho, objParticle } from "./lostpet.js";
import { getLocation, reasonText } from "./location.js";
import { printHTML } from "./care/report.js";

// ===== 저장소 =====
const DB_NAME = "dn-community";
const STORE = "posts";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const result = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(result?.result ?? result);
        t.onerror = () => reject(t.error);
      })
  );
}

const postStore = {
  all: () => tx("readonly", (s) => s.getAll()),
  put: (post) => tx("readwrite", (s) => s.put(post)),
  remove: (id) => tx("readwrite", (s) => s.delete(id)),
};

// ===== 사진 줄이기: 긴 쪽을 1080px로 맞추고 JPEG로 저장 =====
async function shrinkImage(file, max = 1080) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

// ===== 화면 =====
let posts = [];
let filter = "all";
const objectURLs = new Map();
const ME_KEY = "dn.nickname";

function imageURL(post) {
  if (!objectURLs.has(post.id)) objectURLs.set(post.id, URL.createObjectURL(post.image));
  return objectURLs.get(post.id);
}

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

const isLost = (p) => p.type === "lost";

function renderChips() {
  const counts = posts.reduce((acc, p) => ((acc[p.kind] = (acc[p.kind] || 0) + 1), acc), {});
  counts.lost = posts.filter((p) => isLost(p) && !p.found).length;
  const chips = [{ id: "all", emoji: "✨", name: "전체" }, { id: "lost", emoji: "🚨", name: "실종" }, ...ANIMAL_KINDS];
  $("#post-chips").innerHTML = chips
    .map((k) => {
      const n = k.id === "all" ? posts.length : counts[k.id] || 0;
      return `<button class="chip${filter === k.id ? " is-active" : ""}" data-kind="${k.id}">${k.emoji} ${k.name}${n ? ` <span class="muted">${n}</span>` : ""}</button>`;
    })
    .join("");
}

function commentsHTML(p, placeholder = "댓글 달기…") {
  return `
          <ul class="comments">
            ${(p.comments || []).map((c) => `<li><strong>${escapeHTML(c.author)}</strong> ${escapeHTML(c.text)}</li>`).join("")}
          </ul>
          <form class="comment-form" data-act="comment">
            <input name="text" maxlength="150" placeholder="${placeholder}" aria-label="댓글" required>
            <button class="link-btn">게시</button>
          </form>`;
}

function lostPostHTML(p) {
  const k = kindById(p.kind);
  const L = p.lost;
  const info = [
    ["품종", [L.breed, L.sexAge].filter(Boolean).join(" · ")],
    ["특징", L.features],
    ["날짜", formatLostWhen(L.date, L.time)],
    ["장소", L.place],
    ["사례금", L.reward],
  ].filter(([, v]) => v);
  return `
      <li class="card post lost-post${p.found ? " found" : ""}" data-id="${p.id}">
        <div class="lost-banner">${p.found ? "🎉 가족을 찾았어요" : `🚨 실종 ${lostWho(p.kind)}${objParticle(lostWho(p.kind))} 찾아요`}</div>
        <header class="post-head">
          <span class="avatar" aria-hidden="true">${k.emoji}</span>
          <span>
            <strong>${escapeHTML(p.petName)}</strong> <span class="muted small">${k.name}</span><br>
            <span class="muted small">${escapeHTML(p.author)} · ${timeAgo(p.createdAt)}</span>
          </span>
          <button class="icon-btn small post-del" data-act="delete" aria-label="게시물 삭제">🗑️</button>
        </header>
        <img class="post-img" src="${imageURL(p)}" alt="${escapeHTML(p.petName)} 사진" loading="lazy">
        <div class="post-body">
          <table class="kv lost-info">${info.map(([a, b]) => `<tr><th>${a}</th><td>${escapeHTML(b)}</td></tr>`).join("")}</table>
          ${p.found ? "" : `<p class="lost-contact">📞 <a href="tel:${escapeHTML(L.contact.replace(/[^0-9+]/g, ""))}">${escapeHTML(L.contact)}</a></p>`}
          <div class="btn-row">
            <button class="chip" data-act="flyer">📄 전단지 보기</button>
            <button class="chip" data-act="found">${p.found ? "↩️ 다시 찾는 중으로" : "✅ 찾았어요"}</button>
          </div>
          ${commentsHTML(p, "목격했다면 언제·어디서 봤는지 남겨 주세요")}
        </div>
      </li>`;
}

function renderFeed() {
  const list = posts
    .filter((p) => filter === "all" || (filter === "lost" ? isLost(p) : p.kind === filter))
    // 아직 못 찾은 실종 글을 맨 위에 보여줘요.
    .sort((a, b) => (isLost(b) && !b.found) - (isLost(a) && !a.found) || b.createdAt - a.createdAt);
  const feed = $("#feed");
  if (!list.length) {
    feed.innerHTML =
      filter === "lost"
        ? `<li class="empty">실종 글이 없어요. 모두 집에 잘 있기를 바라요 🏠</li>`
        : `<li class="empty">아직 올라온 사진이 없어요.<br>첫 번째로 우리 아이를 자랑해 보세요!</li>`;
    return;
  }
  feed.innerHTML = list
    .map((p) => {
      if (isLost(p)) return lostPostHTML(p);
      const k = kindById(p.kind);
      return `
      <li class="card post" data-id="${p.id}">
        <header class="post-head">
          <span class="avatar" aria-hidden="true">${k.emoji}</span>
          <span>
            <strong>${escapeHTML(p.petName)}</strong> <span class="muted small">${k.name}</span><br>
            <span class="muted small">${escapeHTML(p.author)} · ${timeAgo(p.createdAt)}</span>
          </span>
          <button class="icon-btn small post-del" data-act="delete" aria-label="게시물 삭제">🗑️</button>
        </header>
        <img class="post-img" src="${imageURL(p)}" alt="${escapeHTML(p.petName)} 사진" loading="lazy">
        <div class="post-body">
          <button class="like-btn${p.liked ? " on" : ""}" data-act="like" aria-pressed="${!!p.liked}">${p.liked ? "❤️" : "🤍"} ${p.likes || 0}</button>
          ${p.caption ? `<p class="caption">${escapeHTML(p.caption)}</p>` : ""}
          ${commentsHTML(p)}
        </div>
      </li>`;
    })
    .join("");
}

async function reload() {
  try {
    posts = await postStore.all();
  } catch (e) {
    console.error(e);
    posts = [];
    toast("이 브라우저에서는 사진 저장을 쓸 수 없어요.");
  }
  renderChips();
  renderFeed();
}

// ===== 실종 전단지 =====
let flyer = null; // { blob, url, post }

async function showFlyer(post) {
  toast("전단지를 만드는 중…");
  const blob = await drawFlyer(post);
  if (flyer) URL.revokeObjectURL(flyer.url);
  flyer = { blob, url: URL.createObjectURL(blob), post };
  $("#flyer-img").src = flyer.url;
  $("#flyer-dialog").showModal();
}

const flyerFileName = () => `실종전단지_${flyer.post.petName}.png`;

async function flyerAction(act) {
  if (!flyer) return;
  if (act === "save") {
    const a = document.createElement("a");
    a.href = flyer.url;
    a.download = flyerFileName();
    a.click();
  } else if (act === "share") {
    const file = new File([flyer.blob], flyerFileName(), { type: "image/png" });
    const L = flyer.post.lost;
    const name = flyer.post.petName;
    const text = `[실종] ${kindById(flyer.post.kind).name} ${name}${objParticle(name)} 찾아요. ${formatLostWhen(L.date, L.time)} ${L.place}. 보신 분은 ${L.contact}로 연락 주세요.`;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "실종 전단지", text });
      } catch (e) {
        if (e.name !== "AbortError") toast("공유하지 못했어요. 이미지를 저장해서 올려 주세요.");
      }
    } else {
      await navigator.clipboard?.writeText(text).catch(() => {});
      toast("이 브라우저는 이미지 공유를 지원하지 않아요. 글은 복사했으니 이미지를 저장해서 함께 올려 주세요.");
    }
  } else if (act === "print") {
    printHTML(`<img class="flyer-print" src="${flyer.url}" alt="실종 전단지">`);
  }
}

function initLostForm() {
  const dialog = $("#lost-dialog");
  const fileInput = $("#lost-file");
  const preview = $("#lost-preview");
  $("#lost-kind").innerHTML = kindOptionsHTML("dog");

  $("#new-lost-btn").addEventListener("click", () => {
    $("#lost-form").reset();
    preview.hidden = true;
    $("#lost-upload-text").hidden = false;
    $("#lost-date").value = ymd(new Date());
    $("#lost-date").max = ymd(new Date());
    dialog.showModal();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
    $("#lost-upload-text").hidden = true;
  });

  // 동의를 받아 내 위치의 동네 이름을 넣어요. 자세한 장소는 직접 덧붙여요.
  $("#lost-use-loc").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "📍 위치 찾는 중…";
    const loc = await getLocation({ ask: true, reask: true, fresh: true });
    btn.disabled = false;
    btn.textContent = "📍 지금 내 위치의 동네 이름 넣기";
    if (loc.isDefault || !loc.place || loc.place === "내 위치") return toast(loc.isDefault ? reasonText(loc) : "동네 이름을 찾지 못했어요. 직접 적어 주세요.");
    const input = $("#lost-place");
    input.value = `${loc.place} ${input.value.replace(loc.place, "").trim()}`.trim() + " ";
    input.focus();
  });

  $("#lost-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = fileInput.files[0];
    if (!file) return toast("사진을 골라 주세요.");
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = "만드는 중…";
    try {
      const v = (id) => $(id).value.trim();
      const post = {
        id: uid(),
        type: "lost",
        createdAt: Date.now(),
        author: store.get(ME_KEY, "") || "보호자",
        kind: $("#lost-kind").value,
        petName: v("#lost-name"),
        image: await shrinkImage(file),
        lost: {
          breed: v("#lost-breed"),
          sexAge: v("#lost-sexage"),
          features: v("#lost-features"),
          date: v("#lost-date"),
          time: v("#lost-time"),
          place: v("#lost-place"),
          contact: v("#lost-contact"),
          reward: v("#lost-reward"),
        },
        found: false,
        likes: 0,
        liked: false,
        comments: [],
      };
      await postStore.put(post);
      dialog.close();
      filter = "lost";
      await reload();
      await showFlyer(post);
    } catch (err) {
      console.error(err);
      toast("전단지를 만들지 못했어요. 다른 사진으로 해 보세요.");
    } finally {
      btn.disabled = false;
      btn.textContent = "전단지 만들기";
    }
  });

  $("#flyer-dialog").addEventListener("click", (e) => {
    const act = e.target.closest("[data-flyer]")?.dataset.flyer;
    if (act) flyerAction(act);
  });
}

export function initCommunity() {
  initLostForm();
  const dialog = $("#post-dialog");
  const fileInput = $("#post-file");
  const preview = $("#post-preview");
  $("#post-kind").innerHTML = kindOptionsHTML("dog");

  $("#new-post-btn").addEventListener("click", () => {
    $("#post-form").reset();
    preview.hidden = true;
    $("#post-upload-text").hidden = false;
    $("#post-author").value = store.get(ME_KEY, "");
    dialog.showModal();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
    $("#post-upload-text").hidden = true;
  });

  $("#post-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = fileInput.files[0];
    if (!file) return toast("사진을 골라 주세요.");
    const btn = e.submitter;
    btn.disabled = true;
    btn.textContent = "올리는 중…";
    try {
      const author = $("#post-author").value.trim();
      store.set(ME_KEY, author);
      await postStore.put({
        id: uid(),
        createdAt: Date.now(),
        author,
        kind: $("#post-kind").value,
        petName: $("#post-pet").value.trim(),
        caption: $("#post-caption").value.trim(),
        image: await shrinkImage(file),
        likes: 0,
        liked: false,
        comments: [],
      });
      dialog.close();
      filter = "all";
      await reload();
      toast("올렸어요! 🎉");
    } catch (err) {
      console.error(err);
      toast("사진을 올리지 못했어요. 다른 사진으로 해 보세요.");
    } finally {
      btn.disabled = false;
      btn.textContent = "올리기";
    }
  });

  $("#post-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-kind]");
    if (!chip) return;
    filter = chip.dataset.kind;
    renderChips();
    renderFeed();
  });

  const feed = $("#feed");
  feed.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    const post = posts.find((p) => p.id === e.target.closest("[data-id]")?.dataset.id);
    if (!post) return;
    if (act === "flyer") {
      showFlyer(post).catch((err) => (console.error(err), toast("전단지를 만들지 못했어요.")));
    } else if (act === "found") {
      post.found = !post.found;
      await postStore.put(post);
      renderChips();
      renderFeed();
      if (post.found) toast("정말 다행이에요! 🎉 붙인 전단지도 떼어 주세요.");
    } else if (act === "like") {
      post.liked = !post.liked;
      post.likes = Math.max(0, (post.likes || 0) + (post.liked ? 1 : -1));
      await postStore.put(post);
      renderFeed();
    } else if (act === "delete" && confirm("이 사진을 지울까요? 되돌릴 수 없어요.")) {
      await postStore.remove(post.id);
      URL.revokeObjectURL(objectURLs.get(post.id));
      objectURLs.delete(post.id);
      await reload();
    }
  });

  feed.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target.closest("[data-act='comment']");
    const post = posts.find((p) => p.id === e.target.closest("[data-id]")?.dataset.id);
    if (!form || !post) return;
    const text = form.text.value.trim();
    if (!text) return;
    post.comments = [...(post.comments || []), { author: store.get(ME_KEY, "") || "익명", text, at: Date.now() }];
    await postStore.put(post);
    renderFeed();
  });

  reload();
}
