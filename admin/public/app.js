// Speed Tour admin page. Talks only to this Worker's /api; every value from the server is set with
// textContent, never as HTML.
'use strict';

const $ = id => document.getElementById(id);
const actionLabel = {
  login: '로그인', invite_created: '초대 코드 발급', invite_revoked: '초대 취소', device_code_created: '기기 교체 코드 발급',
  member_updated: '회원 변경', member_deleted: '회원 삭제', settings_updated: '한도 변경',
  board_hide: '게시글 숨김', board_show: '게시글 다시 보임', board_delete: '게시글 삭제',
};
const stateLabel = { pending: '대기', used: '사용됨', revoked: '취소됨', expired: '만료' };
const reasonLabel = { spam: '스팸', danger: '위험', privacy: '개인정보', other: '기타' };
const emptyBoard = { reported: '처리할 신고가 없어요.', hidden: '숨긴 글이 없어요.', all: '아직 글이 없어요.' };
let boardFilter = 'reported';
let messageTimer;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function when(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function say(text) {
  const box = $('message');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { box.hidden = true; }, 8000);
}

async function api(path, method = 'GET', body) {
  const headers = { 'X-Requested-With': 'speed-tour-admin' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    say('서버에 연결하지 못했어요. 네트워크를 확인해 주세요.');
    return { status: 0, data: null };
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401 && path !== '/api/session') {
    showLogin();
    say('로그인이 끝났어요. 다시 로그인해 주세요.');
  } else if (response.status >= 500) {
    say('서버가 요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
  }
  return { status: response.status, data };
}

// Signed out: nothing from the console stays in the page, not even hidden.
function showLogin() {
  $('console').hidden = true;
  $('logout').hidden = true;
  $('issued').hidden = true;
  $('issued-code').textContent = '';
  for (const id of ['invite-rows', 'member-rows', 'board-rows', 'events']) $(id).replaceChildren();
  $('login').hidden = false;
  $('admin-key').focus();
}

async function showConsole() {
  $('login').hidden = true;
  $('console').hidden = false;
  $('logout').hidden = false;
  await refresh();
}

async function refresh() {
  await Promise.all([loadOverview(), loadInvites(), loadMembers(), loadBoard()]);
}

async function loadOverview() {
  const { status, data } = await api('/api/overview');
  if (status !== 200) return;
  $('its-used').textContent = `${data.its.used} / ${data.its.limit}회`;
  const ratio = data.its.limit ? Math.min(1, data.its.used / data.its.limit) : 1;
  $('its-bar').style.width = `${Math.round(ratio * 100)}%`;
  $('its-meter').classList.toggle('full', ratio >= 1);
  $('its-meter').setAttribute('aria-label', `ITS 호출 ${data.its.used}회, 한도 ${data.its.limit}회 (${data.month})`);
  $('member-count').textContent = `활성 ${data.members.active} · 정지 ${data.members.suspended}`;
  $('pending-count').textContent = `${data.pendingInvites}개`;
  $('cache-count').textContent = `${data.liveCacheEntries}개`;
  $('board-count').textContent = `글 ${data.boardPosts} · 신고 ${data.boardReported}`;
  $('its-limit').value = data.its.limit;
  $('member-limit').value = data.memberDefaultLimit;
  const list = $('events');
  list.replaceChildren(...data.events.map(event => el('li', [when(event.at), actionLabel[event.action] ?? event.action,
    event.target, event.detail].filter(Boolean).join(' · '))));
  if (!data.events.length) list.replaceChildren(el('li', '아직 기록이 없어요.'));
}

function showIssued(title, issued) {
  $('issued-title').textContent = title;
  $('issued-code').textContent = issued.code;
  $('issued-note').textContent = `만료 ${when(issued.expiresAt)}. 앱의 설정 → 회원에서 이 코드를 넣어요. 이 화면을 벗어나면 다시 볼 수 없어요.`;
  $('issued').hidden = false;
  $('issued').scrollIntoView({ block: 'center' });
}

async function loadInvites() {
  const { status, data } = await api('/api/invites');
  if (status !== 200) return;
  const rows = data.invites.map(invite => {
    const row = document.createElement('tr');
    const state = invite.state === 'used' && invite.usedBy ? `사용됨 · ${invite.usedBy}` : stateLabel[invite.state];
    const label = invite.kind === 'device' ? invite.target ?? '삭제된 회원' : invite.memo || '—';
    row.append(el('td', invite.kind === 'device' ? '기기 교체' : '가입'), el('td', label),
      el('td', when(invite.createdAt)), el('td', when(invite.expiresAt)), el('td', state, `state-${invite.state}`));
    const cell = el('td');
    if (invite.state === 'pending') {
      const revoke = el('button', '취소', 'quiet');
      revoke.type = 'button';
      revoke.setAttribute('aria-label', `${invite.memo || invite.target || '초대'} 코드 취소`);
      revoke.addEventListener('click', async () => {
        revoke.disabled = true;
        const result = await api(`/api/invites/${invite.id}`, 'DELETE');
        if (result.status === 200) await Promise.all([loadInvites(), loadOverview()]);
        else revoke.disabled = false;
      });
      cell.append(revoke);
    }
    row.append(cell);
    return row;
  });
  $('invite-rows').replaceChildren(...rows);
  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = el('td', '아직 만든 초대 코드가 없어요.');
    cell.colSpan = 6;
    row.append(cell);
    $('invite-rows').replaceChildren(row);
  }
}

function confirmButton(label, confirmLabel, onConfirm) {
  const button = el('button', label, 'danger');
  button.type = 'button';
  let armed = false;
  let timer;
  button.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      button.textContent = confirmLabel;
      timer = setTimeout(() => { armed = false; button.textContent = label; }, 5000);
      return;
    }
    clearTimeout(timer);
    button.disabled = true;
    await onConfirm();
    button.disabled = false;
    armed = false;
    button.textContent = label;
  });
  return button;
}

function memberRow(member) {
  const row = document.createElement('tr');
  const limitNote = member.monthlyLimit === null ? ' (기본)' : '';
  row.append(el('th', member.nickname), el('td', member.status === 'active' ? '활성' : '정지', `state-${member.status}`),
    el('td', `${member.used} / ${member.effectiveLimit}${limitNote}`), el('td', when(member.joinedAt)),
    el('td', member.hasDevice ? when(member.lastSeenAt) : '기기 없음'));
  row.firstChild.scope = 'row';
  const actions = el('div', null, 'actions');
  const patch = async body => {
    const result = await api(`/api/members/${member.id}`, 'PATCH', body);
    if (result.status === 200) await Promise.all([loadMembers(), loadOverview()]);
    else if (result.status === 400) say('값을 확인해 주세요. 한도는 0~1000이에요.');
  };

  const toggle = el('button', member.status === 'active' ? '정지' : '재개', 'quiet');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', `${member.nickname} ${toggle.textContent}`);
  toggle.addEventListener('click', () => patch({ status: member.status === 'active' ? 'suspended' : 'active' }));

  const limit = el('input');
  limit.type = 'number';
  limit.min = '0';
  limit.max = '1000';
  limit.placeholder = '기본';
  limit.value = member.monthlyLimit ?? '';
  limit.setAttribute('aria-label', `${member.nickname} 월 한도, 비우면 기본`);
  const saveLimit = el('button', '한도 저장', 'quiet');
  saveLimit.type = 'button';
  saveLimit.addEventListener('click', () => patch({ monthlyLimit: limit.value === '' ? null : Number(limit.value) }));

  const device = el('button', '기기 교체 코드', 'quiet');
  device.type = 'button';
  device.setAttribute('aria-label', `${member.nickname} 기기 교체 코드 만들기`);
  device.addEventListener('click', async () => {
    const result = await api(`/api/members/${member.id}/device-code`, 'POST', { days: 7 });
    if (result.status === 201) {
      location.hash = '#invites';
      showIssued(`${member.nickname} 기기 교체 코드`, result.data);
      await loadInvites();
    }
  });

  const remove = confirmButton('삭제', '정말 삭제', async () => {
    const result = await api(`/api/members/${member.id}`, 'DELETE');
    if (result.status === 200) await refresh();
  });
  remove.setAttribute('aria-label', `${member.nickname} 회원 삭제`);
  actions.append(toggle, limit, saveLimit, device, remove);
  const cell = el('td');
  cell.append(actions);
  row.append(cell);
  return row;
}

async function loadMembers() {
  const { status, data } = await api('/api/members');
  if (status !== 200) return;
  const rows = data.members.map(memberRow);
  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = el('td', '아직 회원이 없어요. 초대 코드를 만들어 보내세요.');
    cell.colSpan = 6;
    row.append(cell);
    rows.push(row);
  }
  $('member-rows').replaceChildren(...rows);
}

function excerpt(text, length) {
  const chars = Array.from(text);
  return chars.length > length ? `${chars.slice(0, length).join('')}…` : text;
}

function postRow(post) {
  const row = document.createElement('tr');
  const reasons = Object.entries(post.reasons).map(([reason, count]) => `${reasonLabel[reason] ?? reason} ${count}`).join(', ');
  row.append(el('td', post.city), el('th', post.title), el('td', excerpt(post.note, 40) || '—'), el('td', `${post.pointCount}개`),
    el('td', `${(post.distanceM / 1000).toFixed(1)}km`), el('td', post.nickname || '—'),
    el('td', post.reports ? `${post.reports}건 · ${reasons}` : '없음', post.reports ? 'state-reported' : null),
    el('td', when(post.createdAt)));
  row.children[1].scope = 'row';
  const reload = () => Promise.all([loadBoard(), loadOverview()]);

  const toggle = el('button', post.hidden ? '보이기' : '숨기기', 'quiet');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', `${post.title} ${toggle.textContent}`);
  toggle.addEventListener('click', async () => {
    toggle.disabled = true;
    const result = await api(`/api/board/${post.id}`, 'PATCH', { hidden: !post.hidden });
    if (result.status === 200 || result.status === 404) await reload();
    else toggle.disabled = false;
  });
  const remove = confirmButton('삭제', '한 번 더 누르면 삭제', async () => {
    const result = await api(`/api/board/${post.id}`, 'DELETE');
    if (result.status === 200 || result.status === 404) await reload();
  });
  remove.setAttribute('aria-label', `${post.title} 삭제`);
  const actions = el('div', null, 'actions');
  actions.append(toggle, remove);
  const cell = el('td');
  cell.append(actions);
  row.append(cell);
  return row;
}

async function loadBoard() {
  const { status, data } = await api(`/api/board?filter=${boardFilter}`);
  if (status !== 200) return;
  const rows = data.posts.map(postRow);
  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = el('td', emptyBoard[boardFilter]);
    cell.colSpan = 9;
    row.append(cell);
    rows.push(row);
  }
  $('board-rows').replaceChildren(...rows);
}

document.addEventListener('DOMContentLoaded', async () => {
  $('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const key = $('admin-key').value;
    const { status } = await api('/api/session', 'POST', { key });
    if (status === 200) {
      $('admin-key').value = '';
      $('message').hidden = true;
      await showConsole();
    } else if (status === 429) say('시도가 너무 많아요. 10분 뒤에 다시 해 주세요.');
    else if (status === 401) say('관리자 키가 맞지 않아요.');
  });
  $('logout').addEventListener('click', async () => {
    const { status } = await api('/api/session', 'DELETE');
    if (status === 200) showLogin();
    else say('로그아웃하지 못했어요. 연결을 확인하고 다시 눌러 주세요.');
  });
  $('invite-form').addEventListener('submit', async event => {
    event.preventDefault();
    const memo = $('invite-memo').value;
    const result = await api('/api/invites', 'POST', { memo, days: Number($('invite-days').value) });
    if (result.status === 201) {
      $('invite-memo').value = '';
      showIssued(memo ? `${memo} 초대 코드` : '새 초대 코드', result.data);
      await Promise.all([loadInvites(), loadOverview()]);
    } else if (result.status === 400) say('메모는 40자까지, 기호 없이 적어 주세요.');
  });
  $('copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('issued-code').textContent);
      say('코드를 복사했어요.');
    } catch {
      getSelection().selectAllChildren($('issued-code'));
      say('복사하지 못했어요. 선택된 코드를 직접 복사해 주세요.');
    }
  });
  const chips = document.querySelectorAll('[data-filter]');
  for (const chip of chips) {
    chip.addEventListener('click', async () => {
      boardFilter = chip.dataset.filter;
      for (const other of chips) other.setAttribute('aria-pressed', String(other === chip));
      await loadBoard();
    });
  }
  $('settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const result = await api('/api/settings', 'PUT', {
      itsMonthlyLimit: Number($('its-limit').value), memberMonthlyLimit: Number($('member-limit').value),
    });
    if (result.status === 200) {
      say('한도를 저장했어요.');
      await Promise.all([loadOverview(), loadMembers()]);
    } else if (result.status === 400) say('한도를 확인해 주세요. ITS는 0~100000, 회원 기본은 0~1000이에요.');
  });

  const { status, data } = await api('/api/session');
  if (status === 200 && data.signedIn) await showConsole();
  else showLogin();
});
