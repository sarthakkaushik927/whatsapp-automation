const $ = (id) => document.getElementById(id);
let cfg = null; // editable copy of settings
let saved = null; // last saved settings (JSON string)
let state = null;
let groups = [];
let timer = null;

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.add('hidden'), 3000);
}

async function api(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && path !== '/api/login') {
    showLogin();
    throw new Error('Not logged in');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids) e.append(k);
  return e;
}

// ---------- Login ----------
function showLogin() {
  clearInterval(timer);
  $('appView').classList.add('hidden');
  $('loginView').classList.remove('hidden');
  $('pw').focus();
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginErr').textContent = '';
  try {
    await api('/api/login', { password: $('pw').value });
    $('pw').value = '';
    start();
  } catch (err) {
    $('loginErr').textContent = err.message;
  }
});

$('logoutAdmin').onclick = async () => {
  await api('/api/logout', {}).catch(() => {});
  showLogin();
};

// ---------- Instant save for one setting (lists, switches, modes) ----------
async function saveNow(key, message = 'Saved ✓') {
  try {
    const res = await api('/api/settings', { [key]: cfg[key] });
    cfg[key] = structuredClone(res.settings[key]);
    const snapshot = JSON.parse(saved);
    snapshot[key] = res.settings[key];
    saved = JSON.stringify(snapshot); // other unsaved edits (e.g. prompt) stay pending
    renderSettings();
    toast(message);
  } catch (err) {
    toast(`Not saved: ${err.message}`);
  }
}

// ---------- Dirty tracking ----------
function markDirty() {
  const dirty = JSON.stringify(cfg) !== saved;
  $('saveBar').classList.toggle('hidden', !dirty);
  document.body.classList.toggle('has-savebar', dirty);
}

// ---------- Rendering: settings ----------
function renderNumbers(listId, key) {
  const ul = $(listId);
  ul.replaceChildren(
    ...cfg[key].map((n, i) =>
      el('li', {},
        el('span', { class: 'grow', textContent: n.label ? `${n.label} — +${n.number}` : `+${n.number}` }),
        el('button', { class: 'btn danger small', textContent: 'Remove', onclick: () => { cfg[key].splice(i, 1); saveNow(key, 'Removed ✓'); } })
      )
    )
  );
}

function renderGroups() {
  const ul = $('groupList');
  const byId = new Map(groups.map((g) => [g.id, g]));
  for (const g of cfg.allowedGroups) if (!byId.has(g.id)) byId.set(g.id, { ...g, members: 0 });
  ul.replaceChildren(
    ...[...byId.values()].map((g) => {
      const checked = cfg.allowedGroups.some((x) => x.id === g.id);
      const cb = el('input', {
        type: 'checkbox',
        checked,
        onchange: () => {
          if (cb.checked) cfg.allowedGroups.push({ id: g.id, name: g.name });
          else cfg.allowedGroups = cfg.allowedGroups.filter((x) => x.id !== g.id);
          saveNow('allowedGroups');
        },
      });
      return el('li', {}, cb, el('span', { class: 'grow', textContent: g.name }), el('span', { class: 'muted', textContent: g.members ? `${g.members} members` : '' }));
    })
  );
}

function renderModels() {
  const auto = cfg.models.length === 0;
  $('modelsAuto').checked = auto;
  const available = state?.models.available || [];
  const all = [...new Set([...available, ...cfg.models])];
  const cooling = new Set(state?.models.cooling || []);
  $('modelList').replaceChildren(
    ...all.map((m) => {
      const cb = el('input', {
        type: 'checkbox',
        checked: auto || cfg.models.includes(m),
        disabled: auto,
        onchange: () => {
          if (cb.checked) cfg.models.push(m);
          else cfg.models = cfg.models.filter((x) => x !== m);
          if (!cfg.models.length) {
            toast('Pick at least one model, or turn Auto on');
            cfg.models = [m];
          }
          renderModels();
          markDirty();
        },
      });
      return el('li', {}, cb, el('span', { class: 'grow', textContent: m }), el('span', { class: 'muted', textContent: cooling.has(m) ? 'rate-limited' : '' }));
    })
  );
}

function renderSettings() {
  $('enabled').checked = cfg.enabled;
  $('selfChat').checked = cfg.selfChat !== false;
  document.querySelector(`input[name=replyMode][value=${cfg.replyMode}]`).checked = true;
  document.querySelector(`input[name=groupMode][value=${cfg.groupMode}]`).checked = true;
  document.querySelector(`input[name=groupTrigger][value=${cfg.groupTrigger}]`).checked = true;
  $('allowBox').classList.toggle('hidden', cfg.replyMode !== 'allowlist');
  $('blockBox').classList.toggle('hidden', cfg.replyMode !== 'everyone');
  $('groupBox').classList.toggle('hidden', cfg.groupMode !== 'selected');
  renderNumbers('allowList', 'allowedNumbers');
  renderNumbers('blockList', 'blockedNumbers');
  renderGroups();
  renderModels();
  if (document.activeElement !== $('prompt')) $('prompt').value = cfg.systemPrompt || (state?.prompt.source !== 'dashboard' ? state?.prompt.text || '' : '');
  $('promptSrc').textContent = cfg.systemPrompt ? '(saved in dashboard)' : `(currently from ${state?.prompt.source || 'prompt.txt'})`;
  $('historyLength').value = cfg.historyLength;
  $('temperature').value = cfg.temperature;
  $('maxTokens').value = cfg.maxTokens;
  markDirty();
}

// ---------- Rendering: live status ----------
const STATUS = {
  ready: ['ok', 'Connected'],
  qr: ['wait', 'Scan QR'],
  starting: ['wait', 'Starting…'],
  authenticated: ['wait', 'Logging in…'],
  logging_out: ['wait', 'Logging out…'],
  disconnected: ['bad', 'Disconnected'],
  auth_failure: ['bad', 'Login failed'],
  error: ['bad', 'Error'],
  disabled: ['bad', 'Disabled (local test)'],
};

function renderStatus() {
  const wa = state.whatsapp;
  const [cls, label] = STATUS[wa.status] || ['', wa.status];
  $('waPill').className = `pill ${cls}`;
  $('waPill').textContent = label;
  $('waDot').className = `dot ${cls}`;
  $('waInfo').textContent =
    wa.status === 'ready' && wa.me
      ? `Logged in as ${wa.me.name || 'WhatsApp'} (+${wa.me.number})`
      : wa.status === 'qr'
        ? 'Not linked. Scan the QR code below.'
        : `Status: ${label}`;
  $('qrWrap').classList.toggle('hidden', !wa.qr);
  if (wa.qr && $('qrImg').src !== wa.qr) $('qrImg').src = wa.qr;
  $('btnRelink').disabled = wa.busy || wa.status === 'disabled';
  $('btnRestart').disabled = wa.busy || ['disabled', 'starting', 'authenticated'].includes(wa.status);
  $('btnRestart').title = wa.status === 'starting' ? 'Wait — WhatsApp is still loading' : '';

  const s = state.stats;
  $('stReplies').textContent = s.replies;
  $('stSkipped').textContent = s.skipped;
  $('stErrors').textContent = s.errors;
  const h = Math.floor(s.uptimeSec / 3600);
  const m = Math.floor((s.uptimeSec % 3600) / 60);
  $('stMore').textContent = `Up ${h}h ${m}m · ${s.chatsInMemory} chats in AI memory`;
  $('modelActive').textContent = `In rotation: ${state.models.active.join(', ')}`;

  const TAGS = { reply: 'Reply', skip: 'Skipped', error: 'Error', system: 'System' };
  $('log').replaceChildren(
    ...state.activity.map((a) => {
      const time = new Date(a.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const who = a.name || a.from || '';
      const body = el('div', {}, el('span', { class: 'log-tag', textContent: TAGS[a.type] || a.type }));
      if (a.type === 'reply') {
        body.append(el('b', { textContent: who }), ` · ${a.model}`);
        body.append(el('div', { class: 'log-msg', textContent: `“${a.text}”` }));
        body.append(el('div', { class: 'log-msg', textContent: `↳ ${a.reply}` }));
      } else {
        body.append(`${who ? who + ' — ' : ''}${a.text}`);
      }
      return el('div', { class: `log-item ${a.type}` }, el('span', { class: 'log-time', textContent: time }), body);
    })
  );
  if (!state.activity.length) $('log').replaceChildren(el('div', { class: 'log-empty', textContent: 'No activity yet.' }));
}

async function refresh() {
  try {
    state = await api('/api/state');
    if (!cfg) {
      cfg = structuredClone(state.settings);
      saved = JSON.stringify(cfg);
      renderSettings();
    } else {
      renderModels();
    }
    renderStatus();
  } catch (err) {
    if (err.message !== 'Not logged in') console.warn(err);
  }
}

function start() {
  $('loginView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  cfg = null;
  refresh();
  clearInterval(timer);
  timer = setInterval(refresh, 3000);
}

// ---------- Tabs ----------
function showTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === name));
  try { localStorage.setItem('tab', name); } catch {}
}
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
try { const t = localStorage.getItem('tab'); if (t) showTab(t); } catch {}

// ---------- Inputs ----------
$('enabled').onchange = (e) => { cfg.enabled = e.target.checked; saveNow('enabled', cfg.enabled ? 'Auto-reply ON ✓' : 'Auto-reply OFF ✓'); };
$('selfChat').onchange = (e) => { cfg.selfChat = e.target.checked; saveNow('selfChat'); };
for (const name of ['replyMode', 'groupMode', 'groupTrigger']) {
  document.querySelectorAll(`input[name=${name}]`).forEach((r) => (r.onchange = () => { cfg[name] = r.value; saveNow(name); }));
}

function addNumber(numId, labelId, key) {
  const number = $(numId).value.replace(/\D/g, '');
  if (number.length < 7) return toast('Enter a valid number with country code');
  if (cfg[key].some((n) => n.number === number)) return toast('Already in the list');
  cfg[key].push({ number, label: $(labelId).value.trim() });
  $(numId).value = $(labelId).value = '';
  saveNow(key, 'Added and saved ✓');
}
for (const [inputs, btn] of [[['allowNum', 'allowLabel'], 'allowAdd'], [['blockNum', 'blockLabel'], 'blockAdd']]) {
  for (const id of inputs) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $(btn).click(); });
}
$('allowAdd').onclick = () => addNumber('allowNum', 'allowLabel', 'allowedNumbers');
$('blockAdd').onclick = () => addNumber('blockNum', 'blockLabel', 'blockedNumbers');

$('prompt').oninput = (e) => {
  const v = e.target.value;
  cfg.systemPrompt = v.trim() === (state?.prompt.source === 'prompt.txt' ? state.prompt.text : '').trim() ? '' : v;
  markDirty();
};
$('usePromptFile').onclick = () => {
  cfg.systemPrompt = '';
  $('prompt').value = state?.prompt.source === 'dashboard' ? '' : state?.prompt.text || '';
  renderSettings();
  toast('Save to switch back to prompt.txt');
};

$('modelsAuto').onchange = (e) => {
  cfg.models = e.target.checked ? [] : [...(state?.models.available || [])];
  renderModels();
  markDirty();
};
$('refreshModels').onclick = async () => {
  try {
    await api('/api/models/refresh', {});
    await refresh();
    toast('Model list refreshed');
  } catch (err) { toast(err.message); }
};

for (const id of ['historyLength', 'temperature', 'maxTokens']) {
  $(id).oninput = (e) => { cfg[id] = Number(e.target.value); markDirty(); };
}

$('saveBtn').onclick = async () => {
  try {
    const res = await api('/api/settings', cfg);
    cfg = structuredClone(res.settings);
    saved = JSON.stringify(cfg);
    await refresh();
    renderSettings();
    toast('Saved ✓');
  } catch (err) { toast(err.message); }
};
$('discardBtn').onclick = () => {
  cfg = JSON.parse(saved);
  renderSettings();
};

$('loadGroups').onclick = async () => {
  $('groupMsg').textContent = 'Loading…';
  try {
    groups = (await api('/api/groups')).groups;
    $('groupMsg').textContent = `${groups.length} groups`;
    renderGroups();
  } catch (err) { $('groupMsg').textContent = err.message; }
};

$('btnRestart').onclick = async () => {
  await api('/api/whatsapp/restart', {}).catch((e) => toast(e.message));
  toast('Restarting WhatsApp…');
};
$('btnRelink').onclick = async () => {
  if (!confirm('Log out this WhatsApp number? You will need to scan a new QR code.')) return;
  await api('/api/whatsapp/logout', {}).catch((e) => toast(e.message));
  toast('Logging out… a new QR code will appear');
};
$('btnClearMem').onclick = async () => {
  await api('/api/memory/clear', {}).catch((e) => toast(e.message));
  toast('AI memory cleared');
};

$('testBtn').onclick = async () => {
  const text = $('testText').value.trim();
  if (!text) {
    $('testText').focus();
    return toast('Type your message in the “Message” box');
  }
  $('testBtn').disabled = true;
  $('testModel').textContent = 'Thinking…';
  try {
    const r = await api('/api/test-ai', { text, context: $('testCtx').value });
    $('testOut').textContent = r.reply;
    $('testOut').classList.remove('hidden');
    $('testModel').textContent = `via ${r.model}`;
  } catch (err) {
    $('testModel').textContent = err.message;
  } finally {
    $('testBtn').disabled = false;
  }
};
for (const id of ['testText', 'testCtx']) {
  $(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('testBtn').click();
  });
}

window.addEventListener('beforeunload', (e) => {
  if (cfg && JSON.stringify(cfg) !== saved) e.preventDefault();
});

// Boot: try the session cookie; if it fails, show login.
api('/api/state').then(start).catch(() => showLogin());
