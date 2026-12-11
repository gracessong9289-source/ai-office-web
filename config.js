/**
 * AI 비서실 대시보드 설정
 *
 * 이 파일에는 비밀값을 넣지 않습니다. 아래 두 값만 채우면 됩니다.
 * (공용 키 RELAY_SHARED_KEY 는 여기 들어가지 않습니다 — 대시보드는 구글 로그인 세션만 씁니다.)
 *
 * 1) GOOGLE_CLIENT_ID  : Google Cloud > API 및 서비스 > 사용자 인증 정보 > OAuth 웹 클라이언트 ID
 *                        (승인된 JavaScript 원본에 이 대시보드 주소를 등록해야 합니다)
 * 2) RELAY_BASE_URL    : Render 에 올린 릴레이 서버 주소. 예) https://ai-office-relay.onrender.com
 */
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com",
  RELAY_BASE_URL: "https://YOUR-RELAY-SERVICE.onrender.com",
};
