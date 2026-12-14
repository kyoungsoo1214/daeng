// 커뮤니티: 반려동물 사진 올리기, 좋아요, 댓글
// 지금은 브라우저의 IndexedDB(이 기기)에 저장해요.
// 나중에 서버(Firebase, Supabase 등)를 붙일 때는 아래 postStore 부분만 바꾸면 돼요.
import { $, escapeHTML, store, uid, kindById, kindOptionsHTML, ANIMAL_KINDS, toast } from "./util.js";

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

function renderChips() {
  const counts = posts.reduce((acc, p) => ((acc[p.kind] = (acc[p.kind] || 0) + 1), acc), {});
  const chips = [{ id: "all", emoji: "✨", name: "전체" }, ...ANIMAL_KINDS];
  $("#post-chips").innerHTML = chips
    .map((k) => {
      const n = k.id === "all" ? posts.length : counts[k.id] || 0;
      return `<button class="chip${filter === k.id ? " is-active" : ""}" data-kind="${k.id}">${k.emoji} ${k.name}${n ? ` <span class="muted">${n}</span>` : ""}</button>`;
    })
    .join("");
}

function renderFeed() {
  const list = posts.filter((p) => filter === "all" || p.kind === filter).sort((a, b) => b.createdAt - a.createdAt);
  const feed = $("#feed");
  if (!list.length) {
    feed.innerHTML = `<li class="empty">아직 올라온 사진이 없어요.<br>첫 번째로 우리 아이를 자랑해 보세요!</li>`;
    return;
  }
  feed.innerHTML = list
    .map((p) => {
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
          <ul class="comments">
            ${(p.comments || [])
              .map((c) => `<li><strong>${escapeHTML(c.author)}</strong> ${escapeHTML(c.text)}</li>`)
              .join("")}
          </ul>
          <form class="comment-form" data-act="comment">
            <input name="text" maxlength="150" placeholder="댓글 달기…" aria-label="댓글" required>
            <button class="link-btn">게시</button>
          </form>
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

export function initCommunity() {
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
    if (act === "like") {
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
