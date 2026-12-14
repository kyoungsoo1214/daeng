// 앱 전체 설정

// 플러스(유료) 기능을 잠글지 정해요.
// 결제 기능을 붙이기 전까지는 true로 두고 모두 열어둬요. (화면에는 PLUS 표시만 나와요)
export const PLUS_UNLOCKED = true;

// 날씨·미세먼지 API
// Open-Meteo 무료 버전은 키가 필요 없지만 "비상업용"만 허용돼요.
// 구독·광고로 수익을 내기 시작하면 아래 둘 중 하나로 바꿔야 해요.
//  1) Open-Meteo 유료 플랜: 받은 키를 OPEN_METEO_KEY에 넣으면 customer-api 주소로 자동 전환돼요.
//  2) 기상청·에어코리아(공공데이터포털, 무료): 키 노출을 막으려면 서버(프록시)를 거쳐야 해요.
export const OPEN_METEO_KEY = "";

// 가족 실시간 공유용 Supabase (아직 연결 안 됨)
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
