// 앱 전체 설정

// 플러스(유료) 기능
// - PLUS_UNLOCKED: true로 바꾸면 구독하지 않아도 모든 플러스 기능이 열려요. (개발·시연용 스위치)
//   false면 플러스 화면(#plus)에서 구독해야 열려요. 지금 결제는 테스트 결제라 실제로 돈이 나가지 않아요.
// - PLUS_PRICE: 한 달 요금(원, 부가세 포함)
export const PLUS_UNLOCKED = false;
export const PLUS_PRICE = 6900;

// 날씨·미세먼지 API
// Open-Meteo 무료 버전은 키가 필요 없지만 "비상업용"만 허용돼요.
// 구독·광고로 수익을 내기 시작하면 아래 둘 중 하나로 바꿔야 해요.
//  1) Open-Meteo 유료 플랜: 받은 키를 OPEN_METEO_KEY에 넣으면 customer-api 주소로 자동 전환돼요.
//  2) 기상청·에어코리아(공공데이터포털, 무료): 키 노출을 막으려면 서버(프록시)를 거쳐야 해요.
export const OPEN_METEO_KEY = "";

// 가족 실시간 공유용 Supabase (아직 연결 안 됨)
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
