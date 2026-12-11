/**
 * AI 비서실 대시보드
 * - Google 로그인(GIS) → 릴레이 세션 토큰(sessionStorage)
 * - 탭 1: 비서실 지시 (대상 선택 → 1회 질문, 25초 폴링, 화면에 띄우면 즉시 ack)
 * - 탭 2: 에이전트 채팅방 (28초 피드 동기화, 말풍선, 정리·되돌리기는 화면에서만)
 * 비밀값은 이 파일에 없습니다. config.js 의 두 값만 씁니다.
 */
(() => {
  'use strict';

  // ── 설정 ───────────────────────────────────────────────
  const cfg = window.AI_OFFICE_CONFIG || {};
  const CLIENT_ID = String(cfg.GOOGLE_CLIENT_ID || '').trim();
  const RELAY = String(cfg.RELAY_BASE_URL || '').trim().replace(/\/+$/, '');
  const GIS_SRC = 'https://accounts.google.com/gsi/client';

  const K = {
    session: 'ai-office.session',
    mode: 'ai-office.mode',
    turns: 'ai-office.turns',
    target: 'ai-office.target',
    hidden: 'ai-office.hidden',
    tab: 'ai-office.tab',
  };

  const SPEAKERS = {
    me: { name: '나', emoji: '🙂' },
    pickle: { name: '피클 AI', emoji: '🥒' },
    muse: { name: '메타 뮤즈', emoji: '✨' },
  };

  const POLL = { desk: 25000, room: 28000 };

  const state = {
    session: null,
    tab: 'desk',
    mode: 'single',
    turns: 4,
    target: 'muse',
    hidden: new Set(),
    items: [],
    lastSync: null,
    deskTimer: null,
    roomTimer: null,
    inFlight: 0,
    gisReady: false,
    sending: false,
  };

  const ackedInFlight = new Set();

  // ── 작은 도우미 ────────────────────────────────────────
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const prefs = {
    get(key, fallback) {
      try {
        const value = sessionStorage.getItem(key);
        return value === null ? fallback : value;
      } catch (error) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        sessionStorage.setItem(key, String(value));
      } catch (error) {
        /* 사생활 보호 모드 등에서 실패해도 동작에는 지장 없음 */
      }
    },
    remove(key) {
      try {
        sessionStorage.removeItem(key);
      } catch (error) {
        /* 무시 */
      }
    },
  };

  function fmtTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  function fmtDay(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }).format(date);
  }

  function dayKey(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  function topicOf(item) {
    if (item.topic) return item.topic;
    const match = /^\[자동 회의 \d+\/\d+\]\s*주제:\s*(.*)$/m.exec(item.message || '');
    if (match) return match[1].trim();
    return item.message || '';
  }

  function speakerOf(item) {
    return item.source === 'pickle' ? 'pickle' : 'muse';
  }

  function speakerName(item) {
    return SPEAKERS[speakerOf(item)].name;
  }

  let toastTimer = null;
  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.hidden = false;
    requestAnimationFrame(() => node.classList.add('is-on'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.classList.remove('is-on');
      setTimeout(() => {
        node.hidden = true;
      }, 220);
    }, 2600);
  }

  function isConfigured() {
    const clientOk = CLIENT_ID && !/^YOUR_GOOGLE_CLIENT_ID/i.test(CLIENT_ID);
    const relayOk = /^https?:\/\//i.test(RELAY) && !/YOUR-RELAY/i.test(RELAY);
    return Boolean(clientOk && relayOk);
  }

  // ── 세션 ───────────────────────────────────────────────
  function loadSession() {
    try {
      const raw = sessionStorage.getItem(K.session);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.expires_at && parsed.expires_at * 1000 - 30000 < Date.now()) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function saveSession(session) {
    state.session = session;
    prefs.set(K.session, JSON.stringify(session));
  }

  function clearSession() {
    state.session = null;
    prefs.remove(K.session);
  }

  // ── API ────────────────────────────────────────────────
  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.name = 'ApiError';
      this.status = status || 0;
    }
  }

  async function api(path, options = {}) {
    const { method = 'GET', body = null, auth = true, timeout = 20000 } = options;
    const headers = { Accept: 'application/json' };
    if (body != null) headers['Content-Type'] = 'application/json';
    if (auth) {
      if (!state.session || !state.session.token) throw new ApiError('로그인이 필요해요.', 401);
      headers.Authorization = `Bearer ${state.session.token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    state.inFlight += 1;
    setSync('wait');
    let response;
    try {
      response = await fetch(RELAY + path, {
        method,
        headers,
        body: body == null ? undefined : JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (error) {
      const aborted = error && error.name === 'AbortError';
      throw new ApiError(
        aborted
          ? '서버가 응답하지 않아요. 무료 플랜은 잠들었다 깨어나는 데 30~60초 걸릴 수 있어요.'
          : '네트워크에 연결하지 못했어요.',
        0,
      );
    } finally {
      clearTimeout(timer);
      state.inFlight = Math.max(0, state.inFlight - 1);
      if (state.inFlight === 0) setSync('idle');
    }

    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (response.status === 401) {
      handleExpired();
      throw new ApiError('세션이 만료됐어요. 다시 로그인해 주세요.', 401);
    }
    if (!response.ok) {
      let detail = data && data.detail;
      if (Array.isArray(detail)) detail = detail.map((entry) => entry.msg || '').join(', ');
      if (detail && typeof detail !== 'string') detail = JSON.stringify(detail);
      if (response.status === 429) {
        const retry = response.headers.get('Retry-After');
        detail = retry ? `요청이 너무 잦아요. ${retry}초 뒤에 다시 시도해 주세요.` : '요청이 너무 잦아요.';
      }
      throw new ApiError(detail || `요청이 실패했어요. (${response.status})`, response.status);
    }
    return data;
  }

  function setSync(kind) {
    const dot = $('#sync-dot');
    if (!dot) return;
    dot.classList.remove('is-live', 'is-wait', 'is-error');
    if (kind === 'wait') dot.classList.add('is-wait');
    else if (kind === 'live') dot.classList.add('is-live');
    else if (kind === 'error') dot.classList.add('is-error');
  }

  // ── 로그인 화면 ────────────────────────────────────────
  function setGateMessage(text, kind) {
    const node = $('#gate-message');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('is-info', kind === 'info');
  }

  function showGate(mode) {
    stopPolling();
    $('#app').hidden = true;
    const gate = $('#gate');
    gate.hidden = false;
    const isSetup = mode === 'setup';
    $('#gate-setup').hidden = !isSetup;
    $('#gate-login').hidden = isSetup;
    if (!isSetup) initGis();
  }

  function handleExpired() {
    clearSession();
    setGateMessage('세션이 만료됐어요. 다시 로그인해 주세요.');
    showGate('login');
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve());
        if (window.google && window.google.accounts) resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('gis-load-failed'));
      document.head.appendChild(script);
    });
  }

  async function initGis() {
    if (state.gisReady) return;
    const slot = $('#gsi-button');
    try {
      await loadScript(GIS_SRC);
      if (!window.google || !window.google.accounts || !window.google.accounts.id) {
        throw new Error('gis-missing');
      }
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: onCredential,
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: 'popup',
        locale: 'ko',
      });
      slot.innerHTML = '';
      window.google.accounts.id.renderButton(slot, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: 300,
        locale: 'ko',
      });
      state.gisReady = true;
      setGateMessage('', 'info');
    } catch (error) {
      slot.innerHTML = '';
      const retry = el('button', 'gsi-fallback', '구글 로그인 다시 불러오기');
      retry.type = 'button';
      retry.addEventListener('click', () => {
        state.gisReady = false;
        initGis();
      });
      slot.appendChild(retry);
      setGateMessage('구글 로그인 도구를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    }
  }

  async function onCredential(response) {
    if (!response || !response.credential) {
      setGateMessage('구글 로그인이 취소됐어요.');
      return;
    }
    setGateMessage('계정을 확인하는 중이에요…', 'info');
    try {
      const data = await api('/api/auth/google', {
        method: 'POST',
        body: { id_token: response.credential },
        auth: false,
        timeout: 45000,
      });
      saveSession({ token: data.token, email: data.email, expires_at: data.expires_at });
      setGateMessage('', 'info');
      startApp();
    } catch (error) {
      setGateMessage(error.message || '로그인하지 못했어요.');
    }
  }

  // ── 앱 시작 ────────────────────────────────────────────
  function startApp() {
    $('#gate').hidden = true;
    $('#app').hidden = false;
    $('#who').textContent = state.session && state.session.email ? state.session.email : '';

    const savedMode = prefs.get(K.mode, 'single');
    state.mode = savedMode === 'meeting' ? 'meeting' : 'single';
    const savedTurns = Number(prefs.get(K.turns, '4'));
    state.turns = [4, 6, 8].includes(savedTurns) ? savedTurns : 4;
    const savedTarget = prefs.get(K.target, 'muse');
    state.target = savedTarget === 'pickle' ? 'pickle' : 'muse';
    const savedTab = prefs.get(K.tab, 'desk');
    state.tab = savedTab === 'room' ? 'room' : 'desk';

    try {
      const hidden = JSON.parse(prefs.get(K.hidden, '[]'));
      state.hidden = new Set(Array.isArray(hidden) ? hidden : []);
    } catch (error) {
      state.hidden = new Set();
    }

    renderComposer();
    switchTab(state.tab, { skipRefresh: true });
    refreshFeed({ quiet: true });
    startPolling();
  }

  // ── 탭 ────────────────────────────────────────────────
  function switchTab(tab, options = {}) {
    state.tab = tab === 'room' ? 'room' : 'desk';
    prefs.set(K.tab, state.tab);
    $$('.tab').forEach((button) => {
      const active = button.dataset.tab === state.tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('#tab-desk').classList.toggle('is-hidden', state.tab !== 'desk');
    $('#tab-room').classList.toggle('is-hidden', state.tab !== 'room');
    render();
    if (!options.skipRefresh) refreshFeed({ quiet: true });
  }

  // ── 데이터 ────────────────────────────────────────────
  async function refreshFeed(options = {}) {
    if (!state.session) return;
    try {
      const data = await api('/api/agent-chat/feed?limit=200');
      const incoming = Array.isArray(data.items) ? data.items.slice() : [];
      incoming.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
      state.items = incoming;
      state.lastSync = new Date();
      setSync('live');
      render();
      if (!options.quiet && !state.items.length) {
        // 첫 동기화 안내는 화면이 알아서 표시하므로 따로 알리지 않습니다.
      }
    } catch (error) {
      setSync('error');
      if (!options.quiet) toast(error.message);
      if (error.status !== 401) updateRoomStatus(error.message);
    }
  }

  function startPolling() {
    stopPolling();
    state.deskTimer = setInterval(() => {
      if (state.tab === 'desk' && !document.hidden) refreshFeed({ quiet: true });
    }, POLL.desk);
    state.roomTimer = setInterval(() => {
      if (state.tab === 'room' && !document.hidden) refreshFeed({ quiet: true });
    }, POLL.room);
  }

  function stopPolling() {
    clearInterval(state.deskTimer);
    clearInterval(state.roomTimer);
    state.deskTimer = null;
    state.roomTimer = null;
  }

  function persistHidden() {
    prefs.set(K.hidden, JSON.stringify(Array.from(state.hidden).slice(-300)));
  }

  function ackShown(items) {
    items
      .filter((item) => item.status === 'done' && !item.acked && !ackedInFlight.has(item.id))
      .forEach((item) => {
        ackedInFlight.add(item.id);
        item.acked = true;
        api('/api/muse-chat/ack', { method: 'POST', body: { id: item.id } })
          .catch(() => {
            ackedInFlight.delete(item.id);
            item.acked = false;
          })
          .finally(() => ackedInFlight.delete(item.id));
      });
  }

  // ── 렌더: 공통 ─────────────────────────────────────────
  function visibleItems() {
    return state.items.filter((item) => !state.hidden.has(item.id));
  }

  function bubbleNode({ who, text, badge, time, typing }) {
    const wrap = el('div', `message ${who}`);
    const avatar = el('div', 'avatar', SPEAKERS[who].emoji);
    avatar.setAttribute('aria-hidden', 'true');
    const body = el('div', 'bubble-wrap');
    const head = el('div', 'name-row');
    head.append(el('span', 'name', SPEAKERS[who].name));
    if (badge) head.append(el('span', 'turn-badge', badge));
    if (time) head.append(el('span', 'time', time));
    body.append(head);
    if (typing) {
      const dots = el('div', 'bubble typing');
      dots.append(el('i'), el('i'), el('i'));
      dots.setAttribute('aria-label', '답변을 작성하는 중');
      body.append(dots);
    } else {
      const bubble = el('div', 'bubble');
      bubble.textContent = text;
      body.append(bubble);
    }
    wrap.append(avatar, body);
    return wrap;
  }

  function relayNode(item) {
    const done = item.status === 'done';
    const who = speakerName(item);
    const text = done
      ? `🤝 회의 ${item.turn_index}/${item.max_turns} · ${who} 답변 도착`
      : `🤝 회의 ${item.turn_index}/${item.max_turns} · ${who}에게 전달 중`;
    return el('div', `relay-badge${done ? ' is-done' : ''}`, text);
  }

  function render() {
    renderRoom();
    renderDesk({ ack: state.tab === 'desk' });
    if (state.tab === 'room') ackShown(visibleItems());
  }

  // ── 렌더: 채팅방 ───────────────────────────────────────
  function renderRoom() {
    const list = $('#room-messages');
    if (!list) return;
    const items = visibleItems();
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
    list.innerHTML = '';

    if (!items.length) {
      const empty = el('div', 'empty');
      empty.append(
        el('div', '', '아직 대화가 없어요.'),
        el('div', '', '아래에서 1회 질문을 보내거나 🤝 자동 회의를 켜 보세요.'),
      );
      list.append(empty);
      updateRoomStatus();
      return;
    }

    let lastDay = '';
    items.forEach((item) => {
      const day = dayKey(item.created_at);
      if (day && day !== lastDay) {
        lastDay = day;
        list.append(el('div', 'day-sep', fmtDay(item.created_at)));
      }
      const isMeeting = Number(item.max_turns) > 1;

      if (isMeeting) {
        if (Number(item.turn_index) === 1) {
          list.append(
            bubbleNode({
              who: 'me',
              text: topicOf(item),
              badge: `회의 1/${item.max_turns}`,
              time: fmtTime(item.created_at),
            }),
          );
        } else {
          list.append(relayNode(item));
        }
      } else {
        list.append(
          bubbleNode({ who: 'me', text: item.message, time: fmtTime(item.created_at) }),
        );
      }

      const who = speakerOf(item);
      const badge = isMeeting ? `회의 ${item.turn_index}/${item.max_turns}` : null;
      if (item.reply) {
        list.append(
          bubbleNode({ who, text: item.reply, badge, time: fmtTime(item.replied_at) }),
        );
      } else if (item.status === 'pending') {
        list.append(bubbleNode({ who, typing: true, badge }));
      }
    });

    if (nearBottom) {
      list.scrollTop = list.scrollHeight;
    }
    updateRoomStatus();
    $('#undo').hidden = state.hidden.size === 0;
  }

  function updateRoomStatus(errorText) {
    const node = $('#room-status');
    if (!node) return;
    if (errorText) {
      node.textContent = `⚠️ ${errorText}`;
      return;
    }
    const pending = state.items.filter((item) => item.status === 'pending');
    if (pending.length) {
      const latest = pending[pending.length - 1];
      const who = SPEAKERS[speakerOf(latest)].name;
      const meeting = Number(latest.max_turns) > 1 ? ` (회의 ${latest.turn_index}/${latest.max_turns})` : '';
      node.textContent = `⏳ 다음 답변을 기다려요 · ${who}${meeting}`;
      return;
    }
    if (state.lastSync) {
      node.textContent = `✅ 최근 동기화 ${fmtTime(state.lastSync.toISOString())}`;
    } else {
      node.textContent = '동기화 준비 중…';
    }
  }

  // ── 렌더: 비서실 지시 ──────────────────────────────────
  function renderDesk(options = {}) {
    const list = $('#desk-list');
    if (!list) return;
    const items = state.items
      .filter((item) => Number(item.max_turns) <= 1)
      .filter((item) => !state.hidden.has(item.id))
      .slice()
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .slice(0, 30);

    list.innerHTML = '';
    if (!items.length) {
      list.append(el('div', 'empty', '아직 지시가 없어요. 위에서 한 번만 물어보세요.'));
      $('#desk-synced').textContent = '';
      return;
    }

    items.forEach((item) => {
      const card = el('div', `desk-card${item.status === 'pending' ? ' is-pending' : ''}`);
      const head = el('div', 'desk-card-head');
      const who = speakerOf(item);
      head.append(
        el('span', `desk-target ${who}`, `${SPEAKERS[who].emoji} ${SPEAKERS[who].name}`),
        el('span', '', fmtTime(item.created_at)),
      );
      card.append(head, el('p', 'desk-question', item.message));
      if (item.reply) {
        card.append(el('p', 'desk-answer', item.reply));
      } else if (item.status === 'pending') {
        card.append(el('p', 'desk-waiting', '⏳ 답변을 기다려요'));
      }
      list.append(card);
    });

    ackShown(options.ack ? items : []);
    $('#desk-synced').textContent = state.lastSync
      ? `최근 동기화 ${fmtTime(state.lastSync.toISOString())}`
      : '';
  }

  // ── 입력 UI ───────────────────────────────────────────
  function meetingSequence(turns) {
    return Array.from({ length: turns }, (_, index) => (index % 2 === 0 ? '메타 뮤즈' : '피클 AI')).join(
      ' → ',
    );
  }

  function renderComposer() {
    $$('.mode').forEach((button) => {
      const active = button.dataset.mode === state.mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const pills = $('#mode-pills');
    pills.innerHTML = '';
    if (state.mode === 'meeting') {
      [4, 6, 8].forEach((turns) => {
        const button = el('button', `pill${state.turns === turns ? ' is-active' : ''}`, `${turns}턴`);
        button.type = 'button';
        button.dataset.turns = String(turns);
        button.setAttribute('aria-pressed', state.turns === turns ? 'true' : 'false');
        pills.append(button);
      });
      $('#composer-hint').textContent = `🤝 자동 회의 · ${state.turns}턴: ${meetingSequence(state.turns)}`;
      $('#room-input').placeholder = `${state.turns}턴 회의 주제를 적어 주세요. 뮤즈와 피클이 ${Math.ceil(
        state.turns / 2,
      )}번씩 주고받아요.`;
    } else {
      [
        { key: 'muse', label: '✨ 메타 뮤즈' },
        { key: 'pickle', label: '🥒 피클 AI' },
      ].forEach((entry) => {
        const button = el(
          'button',
          `pill${state.target === entry.key ? ' is-active' : ''}`,
          entry.label,
        );
        button.type = 'button';
        button.dataset.target = entry.key;
        button.setAttribute('aria-pressed', state.target === entry.key ? 'true' : 'false');
        pills.append(button);
      });
      $('#composer-hint').textContent = '💬 1회 질문 · 한 번 묻고 한 번 답해요.';
      $('#room-input').placeholder =
        state.target === 'pickle'
          ? '피클 AI에게 한 가지를 물어보세요.'
          : '메타 뮤즈에게 한 가지를 물어보세요.';
    }

    $$('#desk-target .seg').forEach((button) => {
      const active = button.dataset.target === state.target;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  function updateDeskCounter() {
    const input = $('#desk-input');
    const counter = $('#desk-count');
    if (!input || !counter) return;
    counter.textContent = `${input.value.length} / 4000`;
  }

  // ── 보내기 ────────────────────────────────────────────
  async function sendMessage(payload) {
    state.sending = true;
    $$('.primary-button, .send-button').forEach((button) => {
      button.disabled = true;
    });
    try {
      await api('/api/muse-chat/send', { method: 'POST', body: payload });
      await refreshFeed({ quiet: true });
      return true;
    } catch (error) {
      toast(error.message || '보내지 못했어요.');
      return false;
    } finally {
      state.sending = false;
      $$('.primary-button, .send-button').forEach((button) => {
        button.disabled = false;
      });
    }
  }

  async function onDeskSubmit(event) {
    event.preventDefault();
    const input = $('#desk-input');
    const message = input.value.trim();
    if (!message) {
      input.focus();
      return;
    }
    const ok = await sendMessage({
      message,
      source: state.target === 'pickle' ? 'pickle' : 'web',
      meeting_turns: 1,
    });
    if (ok) {
      input.value = '';
      updateDeskCounter();
      toast('지시를 보냈어요.');
    }
  }

  async function onRoomSubmit(event) {
    event.preventDefault();
    const input = $('#room-input');
    const message = input.value.trim();
    if (!message) {
      input.focus();
      return;
    }
    const payload =
      state.mode === 'meeting'
        ? { message, meeting_turns: state.turns }
        : { message, source: state.target === 'pickle' ? 'pickle' : 'web', meeting_turns: 1 };
    const ok = await sendMessage(payload);
    if (ok) {
      input.value = '';
      state.hidden.clear();
      persistHidden();
      render();
      const list = $('#room-messages');
      list.scrollTop = list.scrollHeight;
      toast(state.mode === 'meeting' ? `🤝 ${state.turns}턴 회의를 시작했어요.` : '메시지를 보냈어요.');
    }
  }

  // ── 이벤트 ────────────────────────────────────────────
  function bindEvents() {
    $$('.tab').forEach((button) => {
      button.addEventListener('click', () => switchTab(button.dataset.tab));
    });

    $$('.mode').forEach((button) => {
      button.addEventListener('click', () => {
        state.mode = button.dataset.mode === 'meeting' ? 'meeting' : 'single';
        prefs.set(K.mode, state.mode);
        renderComposer();
      });
    });

    $('#mode-pills').addEventListener('click', (event) => {
      const button = event.target.closest('.pill');
      if (!button) return;
      if (button.dataset.turns) {
        state.turns = Number(button.dataset.turns);
        prefs.set(K.turns, state.turns);
      }
      if (button.dataset.target) {
        state.target = button.dataset.target;
        prefs.set(K.target, state.target);
      }
      renderComposer();
    });

    $$('#desk-target .seg').forEach((button) => {
      button.addEventListener('click', () => {
        state.target = button.dataset.target === 'pickle' ? 'pickle' : 'muse';
        prefs.set(K.target, state.target);
        renderComposer();
      });
    });

    $('#desk-form').addEventListener('submit', onDeskSubmit);
    $('#room-form').addEventListener('submit', onRoomSubmit);

    $('#desk-input').addEventListener('input', updateDeskCounter);

    $('#room-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        $('#room-form').requestSubmit();
      }
    });

    $('#clear').addEventListener('click', () => {
      state.items.forEach((item) => state.hidden.add(item.id));
      persistHidden();
      render();
      toast('화면에서만 정리했어요. 서버 기록은 그대로예요.');
    });

    $('#undo').addEventListener('click', () => {
      state.hidden.clear();
      persistHidden();
      render();
      toast('되돌렸어요.');
    });

    $('#logout').addEventListener('click', () => {
      clearSession();
      stopPolling();
      location.reload();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.session) refreshFeed({ quiet: true });
    });

    window.addEventListener('online', () => {
      if (state.session) refreshFeed({ quiet: true });
    });
  }

  // ── 시작 ──────────────────────────────────────────────
  function boot() {
    bindEvents();
    updateDeskCounter();
    if (!isConfigured()) {
      showGate('setup');
      return;
    }
    const session = loadSession();
    if (!session) {
      showGate('login');
      return;
    }
    state.session = session;
    startApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
