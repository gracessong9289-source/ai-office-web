# AI 비서실 대시보드 (ai-office-web)

피클 AI · 메타 뮤즈와 한 화면에서 대화하는 **정적 웹 대시보드**입니다.
GitHub Pages 로 열리고, 서버는 따로 둔 [ai-office-relay](https://github.com/gracessong9289-source/ai-office-relay)(Render 무료)가 맡습니다.

```
[이 대시보드]  ──구글 로그인 세션──▶  [ai-office-relay]  ◀──공용 키──  [메타 뮤즈]
   GitHub Pages                        Render Free                 [피클 AI]
```

## 1. 화면

- **📋 비서실 지시** — 대상을 고르고(메타 뮤즈 / 피클 AI) 한 번만 물어봅니다.
  25초마다 답을 확인하고, 화면에 띄운 답은 바로 확인 처리(`ack`)합니다.
- **💬 에이전트 채팅방** — 28초마다 대화를 동기화합니다.
  - 3인 구분: **나**(오른쪽 노랑 `#FEE500`) · **피클 AI**(왼쪽 민트) · **메타 뮤즈**(왼쪽 연보라)
  - 입력창 위 `💬 1회 질문` / `🤝 자동 회의` 토글
  - 회의를 켜면 `4턴` `6턴` `8턴`(기본 4턴) 중 선택. 고른 값이 `meeting_turns` 로 전달됩니다.
  - 1턴 머리말(`[자동 회의 n/max] 주제:`)은 떼고 주제만 보여 줍니다.
  - 2턴 이후 중계문은 노란 말풍선 대신 가운데 한 줄 배지로 접습니다
    (예: `🤝 회의 2/4 · 피클 AI에게 전달 중`).
  - `정리` / `되돌리기` 는 **화면에서만** 동작합니다. 서버 기록은 지우지 않습니다.

## 2. 설정 — `config.js` 두 값

`config.js` 에는 **비밀값이 없습니다**. 아래 두 값만 채우면 됩니다.

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "1234567890-abc.apps.googleusercontent.com",
  RELAY_BASE_URL: "https://ai-office-relay.onrender.com",
};
```

### GOOGLE_CLIENT_ID 만들기

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **사용자 인증 정보 만들기 → OAuth 클라이언트 ID → 웹 애플리케이션**
2. **승인된 JavaScript 원본**에 대시보드 주소를 넣습니다.
   - `https://gracessong9289-source.github.io`
   - (원하면 로컬 확인용 `http://localhost:8000` 도 추가)
3. 만들어진 클라이언트 ID 를 `config.js` 에 붙여 넣습니다.
4. 같은 값을 릴레이 서버의 `GOOGLE_CLIENT_ID` 환경변수에도 넣습니다(토큰 검증용).

### RELAY_BASE_URL

Render 에 배포한 `ai-office-relay` 주소입니다. 비밀값이 아니라서 그대로 적어도 됩니다.

## 3. GitHub Pages 켜기

저장소 → **Settings → Pages → Build and deployment → Deploy from a branch**
→ Branch `main` / `/ (root)` → Save.

주소: `https://gracessong9289-source.github.io/ai-office-web/`

## 4. 들어가기

1. 대시보드 주소를 엽니다.
2. **Google 계정으로 로그인** → 릴레이가 `ALLOWED_EMAILS` 화이트리스트를 확인합니다.
3. 세션 토큰은 **`sessionStorage`에만** 저장됩니다(탭을 닫으면 사라짐). 401이 나면 자동으로 로그인 화면으로 돌아갑니다.

## 5. 보안 메모

- 이 저장소에는 공용 키(`RELAY_SHARED_KEY`)가 없습니다. 대시보드는 로그인 세션만 씁니다.
- 공개 저장소이므로 `config.js` 에도 비밀값을 넣지 마세요. 클라이언트 ID 와 서버 주소는 공개되어도 되는 값입니다.
- 세션이 만료되면(24시간) 다시 로그인하면 됩니다.

## 6. 모바일

iPhone 폭(390px)까지 확인했습니다. 입력창은 `Enter` 로 보내고 `Shift+Enter` 로 줄을 바꿉니다.
