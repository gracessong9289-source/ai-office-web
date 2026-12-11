/**
 * 디자인 미리보기용 mock (데모 데이터). 실제 서버에 연결하지 않습니다.
 * preview.html 에서만 로드되며, 운영 페이지(index.html)에는 포함되지 않습니다.
 */
(() => {
  const params = new URLSearchParams(location.search);
  const wantRoom = params.get('tab') === 'room';

  window.AI_OFFICE_CONFIG = {
    GOOGLE_CLIENT_ID: 'demo.apps.googleusercontent.com',
    RELAY_BASE_URL: 'https://demo.invalid',
  };

  // iframe 여러 개가 같은 sessionStorage 를 공유하면 탭 상태가 섞입니다.
  // 미리보기에서는 프레임마다 따로 사는 메모리 저장소로 바꿔 씁니다.
  const mem = {
    'ai-office.session': JSON.stringify({
      token: 'demo-token',
      email: 'gracessong9289@gmail.com',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }),
    'ai-office.tab': wantRoom ? 'room' : 'desk',
    'ai-office.mode': wantRoom ? 'meeting' : 'single',
  };
  try {
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (key) => (Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null),
        setItem: (key, value) => {
          mem[key] = String(value);
        },
        removeItem: (key) => {
          delete mem[key];
        },
        clear: () => {
          Object.keys(mem).forEach((key) => delete mem[key]);
        },
        key: (index) => Object.keys(mem)[index] ?? null,
        get length() {
          return Object.keys(mem).length;
        },
      },
    });
  } catch (error) {
    /* 정의할 수 없으면 그냥 진행 */
  }

  const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();

  const items = [
    {
      id: 'q1',
      message: '봉순이 관절 영양제 캠페인 마감일이 언제였지?',
      source: 'pickle',
      status: 'done',
      reply: '지난번에 신청한 캠페인은 12월 14일(일)까지 리뷰 마감이었어요. 이틀 남았습니다.',
      created_at: minutesAgo(95),
      replied_at: minutesAgo(92),
      acked: true,
      meeting_id: null,
      topic: null,
      turn_index: null,
      max_turns: 1,
      turns_left: 0,
    },
    {
      id: 'm1',
      message:
        '[자동 회의 1/4] 주제: 12월 삿포로 여행 원고 구성\n\n[요청] 주제에 대한 첫 제안을 기획·아이디어 중심으로 간결하게 정리해 주세요.',
      source: 'agent-room',
      status: 'done',
      reply:
        '12월 삿포로 원고는 “첫 눈과 온천”을 축으로 잡으면 좋겠습니다.\n\n· 1인 2박 3일, 예산 60만 원 안쪽\n· 12월 11~13일(금~일) 또는 18~20일\n· 사진 포인트: 오도리 공원 일루미네이션, 모이와 산 전망대\n\n다음 턴에서 피클 AI가 실행 비용을 검토해 주면 좋겠습니다.',
      created_at: minutesAgo(20),
      replied_at: minutesAgo(15),
      acked: true,
      meeting_id: 'meeting-demo',
      topic: '12월 삿포로 여행 원고 구성',
      turn_index: 1,
      max_turns: 4,
      turns_left: 3,
    },
    {
      id: 'm2',
      message:
        '[자동 회의 2/4] 주제: 12월 삿포로 여행 원고 구성\n\n[요청] 위 직전 의견을 실행 관점에서 검토하고, 구체적인 다음 행동을 보완해 주세요.',
      source: 'pickle',
      status: 'done',
      reply:
        '실행 관점에서 세 가지를 확인했습니다.\n· 12월 둘째 주 항공권이 가장 저렴합니다(왕복 28만 원대).\n· 삿포로역 근처 숙소는 2박 21만 원, 조식 포함이면 24만 원입니다.\n· 원고 마감을 12월 20일로 두면 사진 정리 시간이 이틀 남습니다.',
      created_at: minutesAgo(12),
      replied_at: minutesAgo(9),
      acked: true,
      meeting_id: 'meeting-demo',
      topic: '12월 삿포로 여행 원고 구성',
      turn_index: 2,
      max_turns: 4,
      turns_left: 2,
    },
    {
      id: 'm3',
      message:
        '[자동 회의 3/4] 주제: 12월 삿포로 여행 원고 구성\n\n[요청] 위 직전 의견을 보완하고, 기획·카피 관점에서 다음 단계를 제안해 주세요.',
      source: 'agent-room',
      status: 'done',
      reply:
        '좋아요. 제목 후보를 세 개로 좁혔습니다.\n1) “영하 5도, 그래도 삿포로”\n2) “봉순이 없이 떠나는 2박 3일”\n3) “원고료로 다녀오는 겨울 여행”\n\n도입부는 1인칭 경험담으로 열고, 마지막에 예약 링크를 붙이는 구성이 좋겠습니다.',
      created_at: minutesAgo(6),
      replied_at: minutesAgo(5),
      acked: true,
      meeting_id: 'meeting-demo',
      topic: '12월 삿포로 여행 원고 구성',
      turn_index: 3,
      max_turns: 4,
      turns_left: 1,
    },
    {
      id: 'q2',
      message: '내일 아침 브리핑에 넣을 세 줄만 정리해 줘.',
      source: 'agent-room',
      status: 'pending',
      reply: null,
      created_at: minutesAgo(2),
      replied_at: null,
      acked: false,
      meeting_id: null,
      topic: null,
      turn_index: null,
      max_turns: 1,
      turns_left: 0,
    },
    {
      id: 'm4',
      message:
        '[자동 회의 4/4] 주제: 12월 삿포로 여행 원고 구성\n\n[요청] 이번이 마지막 턴입니다. 결론과 다음 할 일만 간결하게 정리해 주세요.',
      source: 'pickle',
      status: 'pending',
      reply: null,
      created_at: minutesAgo(1),
      replied_at: null,
      acked: false,
      meeting_id: 'meeting-demo',
      topic: '12월 삿포로 여행 원고 구성',
      turn_index: 4,
      max_turns: 4,
      turns_left: 0,
    },
  ];

  const json = (data, status = 200) =>
    Promise.resolve(
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
    );

  window.fetch = (url, options = {}) => {
    const target = String(url);
    if (target.includes('/api/agent-chat/feed')) {
      return json({ ok: true, count: items.length, items, server_time: new Date().toISOString() });
    }
    if (target.includes('/api/muse-chat/ack')) {
      return json({ ok: true, item: { id: 'mock' } });
    }
    if (target.includes('/api/muse-chat/send')) {
      const body = options.body ? JSON.parse(options.body) : {};
      const created = {
        id: 'new-' + Math.random().toString(16).slice(2),
        message: body.message || '',
        source: body.source || 'web',
        status: 'pending',
        reply: null,
        created_at: new Date().toISOString(),
        replied_at: null,
        acked: false,
        meeting_id: null,
        topic: null,
        turn_index: null,
        max_turns: body.meeting_turns || 1,
        turns_left: Math.max(0, (body.meeting_turns || 1) - 1),
      };
      items.push(created);
      return json({ ok: true, item: created });
    }
    return json({ ok: false, detail: '데모 모드에서는 지원하지 않습니다.' }, 404);
  };
})();
