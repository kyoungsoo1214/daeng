// 체중 그래프 (라이브러리 없이 SVG로 그려요)
import { escapeHTML } from "../util.js";

export function weightChartSVG(points, { width = 600, height = 220 } = {}) {
  if (points.length < 2) {
    return `<p class="muted small chart-empty">체중을 두 번 이상 기록하면 그래프가 나와요.${points.length ? ` (지금 ${points[0].kg}kg)` : ""}</p>`;
  }
  const pad = { l: 44, r: 16, t: 16, b: 30 };
  const times = points.map((p) => new Date(p.date).getTime());
  const kgs = points.map((p) => p.kg);
  let min = Math.min(...kgs);
  let max = Math.max(...kgs);
  const span = Math.max(max - min, max * 0.05, 0.2);
  min = Math.max(0, min - span * 0.25);
  max = max + span * 0.25;
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const x = (t) => pad.l + ((t - t0) / Math.max(t1 - t0, 1)) * (width - pad.l - pad.r);
  const yy = (kg) => pad.t + (1 - (kg - min) / (max - min)) * (height - pad.t - pad.b);

  const path = points.map((p, i) => `${i ? "L" : "M"}${x(times[i]).toFixed(1)},${yy(p.kg).toFixed(1)}`).join(" ");
  const ticks = [0, 0.5, 1].map((f) => min + (max - min) * f);
  const fmt = (ds) => {
    const [, m, d] = ds.split("-");
    return `${Number(m)}/${Number(d)}`;
  };
  const last = points.at(-1);
  const first = points[0];
  const diff = last.kg - first.kg;

  return `
    <figure class="chart">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="체중 변화 그래프: ${escapeHTML(fmt(first.date))} ${first.kg}kg에서 ${escapeHTML(fmt(last.date))} ${last.kg}kg">
        ${ticks
          .map(
            (v) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${yy(v)}" y2="${yy(v)}" class="grid"/>
                    <text x="${pad.l - 6}" y="${yy(v) + 4}" text-anchor="end" class="axis">${v.toFixed(1)}</text>`
          )
          .join("")}
        <path d="${path}" class="line"/>
        ${points
          .map((p, i) => `<circle cx="${x(times[i])}" cy="${yy(p.kg)}" r="${i === points.length - 1 ? 5 : 3.5}" class="pt${i === points.length - 1 ? " last" : ""}"><title>${fmt(p.date)} ${p.kg}kg</title></circle>`)
          .join("")}
        <text x="${pad.l}" y="${height - 8}" class="axis">${fmt(first.date)}</text>
        <text x="${width - pad.r}" y="${height - 8}" text-anchor="end" class="axis">${fmt(last.date)}</text>
      </svg>
      <figcaption class="small">
        최근 <strong>${last.kg}kg</strong> · 처음 기록보다 <strong class="${diff > 0 ? "up" : diff < 0 ? "down" : ""}">${diff > 0 ? "+" : ""}${diff.toFixed(2)}kg</strong>
      </figcaption>
    </figure>`;
}
