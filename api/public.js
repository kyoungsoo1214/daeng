// 배포용 서버 함수 (Vercel): 공공데이터 API 키를 숨겨주는 '대리 호출' 서버
//
// 브라우저 → /api/public?svc=kma&op=getVilageFcst&nx=60&ny=127...
//         → 이 서버가 키(serviceKey)를 붙여서 공공데이터포털에 대신 요청 → 결과만 돌려줘요.
// 키는 Vercel 프로젝트의 Environment Variables(KMA_SERVICE_KEY, AIRKOREA_SERVICE_KEY)에만 있어요.
// 아무 주소나 대신 부르지 못하게, 정해진 서비스·기능·변수만 허용해요.
// ※ dev_server.py(내 컴퓨터용)에도 같은 규칙이 있어요. 한쪽을 고치면 다른 쪽도 같이 고쳐 주세요.

const SERVICES = {
  kma: {
    base: "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0",
    envKey: "KMA_SERVICE_KEY",
    keyParam: "serviceKey",
    ops: ["getUltraSrtNcst", "getUltraSrtFcst", "getVilageFcst"],
    params: ["pageNo", "numOfRows", "dataType", "base_date", "base_time", "nx", "ny"],
  },
  air: {
    base: "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc",
    envKey: "AIRKOREA_SERVICE_KEY",
    keyParam: "serviceKey",
    ops: ["getCtprvnRltmMesureDnsty", "getMsrstnAcctoRltmMesureDnsty"],
    params: ["pageNo", "numOfRows", "returnType", "sidoName", "stationName", "dataTerm", "ver"],
  },
};

// 'Encoding' 키를 넣었어도 동작하게, 이미 %로 인코딩된 키는 한 번 풀어요.
function cleanKey(raw) {
  const k = (raw || "").trim();
  if (!k) return "";
  try {
    return k.includes("%") ? decodeURIComponent(k) : k;
  } catch {
    return k;
  }
}

module.exports = async function handler(req, res) {
  const q = req.query || {};

  // 키가 설정됐는지만 알려줘요. (키 값은 절대 내보내지 않아요)
  if (q.svc === "status") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      kma: !!cleanKey(process.env.KMA_SERVICE_KEY),
      air: !!cleanKey(process.env.AIRKOREA_SERVICE_KEY),
    });
  }

  const svc = SERVICES[q.svc];
  if (!svc || !svc.ops.includes(q.op)) return res.status(400).json({ error: "허용되지 않은 요청이에요." });

  const key = cleanKey(process.env[svc.envKey]);
  if (!key) return res.status(503).json({ error: `${svc.envKey}가 설정되지 않았어요.` });

  const url = new URL(`${svc.base}/${q.op}`);
  url.searchParams.set(svc.keyParam, key);
  for (const p of svc.params) {
    if (q[p] != null && String(q[p]).length <= 40) url.searchParams.set(p, String(q[p]));
  }

  try {
    // 공공데이터 서버가 가끔 연결을 끊어서 한 번 더 시도해요.
    const get = () => fetch(url, { headers: { Accept: "application/json" } });
    const upstream = await get().catch(get);
    const body = await upstream.text();
    // 같은 요청은 10분 동안 Vercel이 저장해 두고 다시 써요. (하루 호출 한도 아끼기)
    res.setHeader("Cache-Control", upstream.ok ? "public, s-maxage=600, stale-while-revalidate=300" : "no-store");
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json; charset=utf-8");
    return res.status(upstream.status).send(body);
  } catch (e) {
    return res.status(502).json({ error: "공공데이터 서버에 연결하지 못했어요." });
  }
};
