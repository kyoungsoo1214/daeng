// 실종 전단지 그리기: A4 비율(1240×1754, 150dpi) 이미지를 캔버스로 만들어요.
// 같은 이미지를 인쇄·저장·SNS 공유에 같이 써요.
import { kindById } from "./util.js";

const W = 1240;
const H = 1754;
const RED = "#c62828";
const DARK = "#7f1414";
const BODY = '"Noto Sans KR", system-ui, sans-serif';
const TITLE = '"Jua", "Noto Sans KR", sans-serif';

// 받침이 있으면 '을', 없으면 '를'
export function objParticle(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "를";
  return code % 28 ? "을" : "를";
}

export function lostWho(kind) {
  if (kind === "dog") return "강아지";
  if (kind === "cat") return "고양이";
  return "반려동물";
}

// "2026-12-14" + "15:20" → "12월 14일 (일) 오후 3시 20분쯤"
export function formatLostWhen(date, time) {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  const day = "일월화수목금토"[new Date(y, m - 1, d).getDay()];
  let text = `${m}월 ${d}일 (${day})`;
  if (time) {
    const [hh, mm] = time.split(":").map(Number);
    const ampm = hh < 12 ? "오전" : "오후";
    const h12 = hh % 12 || 12;
    text += ` ${ampm} ${h12}시${mm ? ` ${mm}분` : ""}쯤`;
  }
  return text;
}

// 가로 폭에 맞게 글자 크기를 줄여요.
function fitFont(ctx, text, maxW, size, weight = 700, family = BODY, min = 28) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
    s -= 2;
  } while (s > min);
  return s;
}

// 글자 단위로 줄바꿈 (한국어는 띄어쓰기가 적어서 글자 단위가 자연스러워요)
function wrap(ctx, text, maxW, maxLines) {
  const lines = [];
  let line = "";
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      lines.push(line);
      line = ch.trim() ? ch : "";
      if (lines.length === maxLines) break;
    } else line += ch;
  }
  if (lines.length < maxLines && line) lines.push(line);
  else if (lines.length === maxLines && line) lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

// 사진을 잘라서 칸을 꽉 채워요 (가운데 기준)
function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** post: { kind, petName, image(Blob), lost: { breed, sexAge, features, date, time, place, contact, reward } } → PNG Blob */
export async function drawFlyer(post) {
  const L = post.lost;
  const who = lostWho(post.kind);
  const title = `${who}${objParticle(who)} 찾습니다`;
  // 웹 글꼴은 한글을 여러 조각으로 나눠 받아요. 전단지에 들어갈 글자를 미리 받아 둬야 글꼴이 섞이지 않아요.
  const allText = ["실 종 이름: 특징 날짜 장소 사례금 보신 분은 꼭 연락 주세요 ·…", post.petName, kindById(post.kind).name, ...Object.values(L), formatLostWhen(L.date, L.time)].join(" ");
  await Promise.all([
    document.fonts.load(`400 80px "Jua"`, title),
    document.fonts.load(`700 80px "Noto Sans KR"`, allText),
    document.fonts.load(`500 80px "Noto Sans KR"`, allText),
  ]).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);

  // 1) 머리띠
  ctx.fillStyle = RED;
  ctx.fillRect(0, 0, W, 270);
  ctx.fillStyle = "#fff";
  ctx.font = `700 44px ${BODY}`;
  ctx.fillText("실 종", W / 2, 62);
  fitFont(ctx, title, W - 120, 130, 400, TITLE);
  ctx.fillText(title, W / 2, 172);

  // 2) 사진
  // 세로 배치(최대): 사진 310~890 · 이름 960 · 정보 1025 · 특징/날짜/장소 1090~1400 · 사례금 1420~1490 · 연락처 1514~1754
  const px = 80, py = 310, pw = W - 160, ph = 580;
  const img = await createImageBitmap(post.image);
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 28);
  ctx.clip();
  drawCover(ctx, img, px, py, pw, ph);
  ctx.restore();
  img.close?.();
  ctx.lineWidth = 6;
  ctx.strokeStyle = RED;
  roundRect(ctx, px, py, pw, ph, 28);
  ctx.stroke();

  // 3) 이름과 기본 정보
  ctx.fillStyle = "#111";
  fitFont(ctx, `이름: ${post.petName}`, W - 160, 88);
  ctx.fillText(`이름: ${post.petName}`, W / 2, 960);
  const basic = [kindById(post.kind).name, L.breed, L.sexAge].filter(Boolean).join(" · ");
  ctx.fillStyle = "#444";
  fitFont(ctx, basic, W - 160, 46, 500);
  ctx.fillText(basic, W / 2, 1025);

  // 4) 특징·날짜·장소
  ctx.textAlign = "left";
  const rows = [
    ["특징", L.features],
    ["날짜", formatLostWhen(L.date, L.time)],
    ["장소", L.place],
  ].filter(([, v]) => v);
  let y = 1090;
  const labelX = 100, textX = 240, textW = W - textX - 90, LH = 50;
  for (const [label, value] of rows) {
    ctx.font = `700 38px ${BODY}`;
    ctx.fillStyle = RED;
    ctx.fillText(label, labelX, y);
    ctx.font = `500 38px ${BODY}`;
    ctx.fillStyle = "#111";
    const lines = wrap(ctx, value, textW, label === "날짜" ? 1 : 2);
    lines.forEach((line, i) => ctx.fillText(line, textX, y + i * LH));
    y += lines.length * LH + 20;
  }

  // 5) 사례금
  const bandTop = H - 240;
  if (L.reward) {
    ctx.textAlign = "center";
    const text = `사례금 ${L.reward}`;
    ctx.font = `700 46px ${BODY}`;
    const w = Math.min(W - 160, ctx.measureText(text).width + 80);
    ctx.fillStyle = "#ffd54f";
    roundRect(ctx, (W - w) / 2, bandTop - 94, w, 70, 35);
    ctx.fill();
    ctx.fillStyle = "#3b2a00";
    ctx.fillText(text, W / 2, bandTop - 59);
  }

  // 6) 연락처 띠
  ctx.textAlign = "center";
  ctx.fillStyle = DARK;
  ctx.fillRect(0, bandTop, W, 240);
  ctx.fillStyle = "#fff";
  ctx.font = `500 44px ${BODY}`;
  ctx.fillText("보신 분은 꼭 연락 주세요", W / 2, bandTop + 60);
  fitFont(ctx, L.contact, W - 120, 110);
  ctx.fillText(L.contact, W / 2, bandTop + 155);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
