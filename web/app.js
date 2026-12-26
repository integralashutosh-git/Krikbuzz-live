const $ = id => document.getElementById(id);
const backend = (window.KRIKBUZZ_API_BASE || '').replace(/\/$/, '');
// Set by the Netlify build: live updates are polled and accounts use Netlify Identity.
const onNetlify = window.KRIKBUZZ_NETLIFY === true;
let identityModule;
const identity = () => identityModule ??= import('/identity.js');
const state = { chatId: 0, seq: 0, balls: [], score: null, socket: null, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'), bucket: null, authMode: 'signup', reconnect: 1000, wicketAlerts: localStorage.getItem('kb_wicket_alerts') === 'on', recognition: null };
const api = async (path, options = {}) => {
  const response = await fetch(`${backend}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) } });
  let data = null;
  try { data = await response.json(); } catch { /* Gateway errors may have no JSON body. */ }
  if (!response.ok) throw new Error(data?.detail || data?.message || data?.error || `Request failed (${response.status})`);
  return data;
};
const time = value => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
function setConnection(online) {
  const connected = online && navigator.onLine;
  $('connection').classList.toggle('offline', !connected);
  $('connection').lastChild.textContent = connected ? ' Live connection' : navigator.onLine ? ' Reconnecting' : ' Offline · saved score';
}
function updateWicketButton() {
  const button = $('notificationButton');
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  button.hidden = !supported;
  const enabled = supported && state.wicketAlerts && Notification.permission === 'granted';
  button.textContent = enabled ? 'Wicket alerts on' : 'Enable wicket alerts';
  button.setAttribute('aria-pressed', String(enabled));
}
async function notifyWicket(ball) {
  if (!state.wicketAlerts || !('Notification' in window) || Notification.permission !== 'granted') return;
  const title = 'Wicket!';
  const body = `${ball.batter || 'A batter'} is out · ${ball.commentary || 'A wicket has fallen.'}`;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, { body, icon: '/icon.svg', badge: '/icon.svg', tag: `wicket-${ball.seq}`, data: { url: '/' } });
  } catch { /* Notifications are optional; the live feed remains available. */ }
}
function updateAccount() { $('accountButton').firstChild.textContent = state.user ? `Hi, ${state.user.name}` : 'Join the match '; }
function setMessage(id, text, error = false) { const el = $(id); el.textContent = text; el.classList.toggle('error', error); }

function renderScore(score) {
  if (!score) return;
  state.score = score;
  $('scoreValue').innerHTML = `${Number(score.runs)}<span>/${Number(score.wickets)}</span>`;
  $('oversValue').textContent = `${score.overs} overs`;
  $('runRate').textContent = Number(score.runRate).toFixed(2);
  const indiaBatting = score.innings % 2 === 1;
  $('inningsValue').textContent = score.innings === 1 ? '1st innings' : score.innings === 2 ? '2nd innings' : `Round ${Math.ceil(score.innings / 2)}, innings ${indiaBatting ? 1 : 2}`;
  $('battingFlag').textContent = indiaBatting ? '🇮🇳' : '🇦🇺';
  $('battingCode').textContent = indiaBatting ? 'IND' : 'AUS';
  $('battingName').textContent = indiaBatting ? 'India' : 'Australia';
  $('bowlingFlag').textContent = indiaBatting ? '🇦🇺' : '🇮🇳';
  $('bowlingCode').textContent = indiaBatting ? 'AUS' : 'IND';
  $('bowlingName').textContent = indiaBatting ? 'Australia' : 'India';
  $('bowlingText').textContent = `${indiaBatting ? 'Australia' : 'India'} bowling`;
  $('ballCount').textContent = `${score.balls} deliveries bowled`;
  const openOver = score.over + (score.ball > 0 ? 1 : 0);
  $('predictOver').textContent = `Over ${openOver + 1}`;
  $('predictLock').textContent = score.ball > 0 ? 'Next over open' : 'Picks open';
}
function renderProviderMatches(payload) {
  const list = $('providerMatches'); list.replaceChildren();
  if (!payload?.configured) {
    const empty = document.createElement('div'); empty.className = 'provider-empty';
    empty.textContent = payload?.message || 'CricketData is not configured yet.'; list.append(empty); return;
  }
  const matches = payload.matches || [];
  $('providerUpdated').textContent = payload.updatedAt ? `Provider checked ${time(payload.updatedAt)}${payload.stale ? ' · cached' : ''}` : 'Waiting for provider';
  if (!matches.length) { const empty = document.createElement('div'); empty.className = 'provider-empty'; empty.textContent = 'No current matches were returned.'; list.append(empty); return; }
  matches.forEach(match => {
    const card = document.createElement('article'); card.className = 'provider-card';
    const top = document.createElement('div'); top.className = 'provider-card-top';
    const type = document.createElement('span'); type.textContent = (match.matchType || 'CRICKET').toUpperCase();
    const status = document.createElement('span'); status.textContent = match.status || 'Scheduled';
    top.append(type, status);
    const title = document.createElement('h3'); title.textContent = match.name || (match.teams || []).join(' vs ') || 'Cricket match';
    const scores = document.createElement('div'); scores.className = 'provider-scores';
    if (match.scores?.length) match.scores.forEach(inning => {
      const row = document.createElement('p'); row.textContent = `${inning.inning || 'Innings'}: ${inning.runs}/${inning.wickets} (${inning.overs} ov)`; scores.append(row);
    }); else { const row = document.createElement('p'); row.textContent = match.venue || match.date || 'Score not available yet'; scores.append(row); }
    card.append(top, title, scores); list.append(card);
  });
}
async function loadProviderMatches() {
  try { renderProviderMatches(await api('/api/matches/live')); }
  catch (error) { $('providerUpdated').textContent = 'Provider unavailable'; const list = $('providerMatches'); list.replaceChildren(); const empty = document.createElement('div'); empty.className = 'provider-empty'; empty.textContent = error.message; list.append(empty); }
}
function deliveryNode(ball) {
  const item = document.createElement('article'); item.className = 'delivery'; item.dataset.seq = ball.seq;
  const marker = document.createElement('div'); marker.className = 'delivery-marker' + (ball.wicket ? ' wicket' : ball.runs >= 4 ? ' boundary' : '');
  marker.textContent = ball.wicket ? 'W' : ball.legal === false ? 'WD' : ball.runs; item.append(marker);
  const body = document.createElement('div'); body.className = 'delivery-body';
  const top = document.createElement('div'); top.className = 'delivery-top';
  const title = document.createElement('strong'); title.textContent = `Over ${ball.over}.${ball.ball} · ${ball.batter || 'Batter'}`;
  const stamp = document.createElement('time'); stamp.textContent = time(ball.time); top.append(title, stamp);
  const desc = document.createElement('p'); desc.textContent = ball.commentary || 'Delivery recorded.';
  body.append(top, desc); item.append(body); return item;
}
function addBall(ball, live = false, refresh = true) {
  if (!ball || !Number.isInteger(Number(ball.seq)) || ball.seq <= state.seq) return;
  state.seq = Number(ball.seq); state.balls.unshift(ball); state.balls = state.balls.slice(0, 60);
  const feed = $('feed'); if (feed.querySelector('.empty')) feed.replaceChildren();
  feed.prepend(deliveryNode(ball)); while (feed.children.length > 60) feed.lastChild.remove();
  $('lastUpdated').textContent = `Updated ${time(ball.time)}`;
  if (ball.score) renderScore(ball.score);
  else if (refresh) api('/api/matches/demo/score').then(renderScore).catch(() => {});
  if (live && ball.wicket) notifyWicket(ball);
  if (live && ball.legal && ball.ball === 6) loadLeaderboard();
}
function showOfflineNotice() {
  $('lastUpdated').textContent = navigator.onLine ? $('lastUpdated').textContent : 'Offline · showing saved score and ball feed';
}
function updateCommentary(event) {
  const ball = state.balls.find(b => b.seq === event.seq); if (ball) ball.commentary = event.commentary;
  const element = [...$('feed').querySelectorAll('.delivery')].find(el => Number(el.dataset.seq) === event.seq);
  if (element) element.querySelector('p').textContent = event.commentary;
}
function chatNode(message) {
  const p = document.createElement('p'); p.className = 'chat-entry'; p.dataset.id = message.id;
  const name = document.createElement('strong'); name.textContent = message.name;
  const stamp = document.createElement('time'); stamp.textContent = time(message.time);
  p.append(name, stamp, document.createTextNode(message.text)); return p;
}
function addChat(message) {
  state.chatId = Math.max(state.chatId, Number(message.id) || 0);
  const area = $('chatMessages'); if (area.querySelector(`[data-id="${message.id}"]`)) return;
  if (area.querySelector('.small-empty')) area.replaceChildren();
  area.append(chatNode(message)); while (area.children.length > 50) area.firstChild.remove(); area.scrollTop = area.scrollHeight;
}
async function poll() {
  let delay = 5000;
  // A hidden tab only keeps polling, slowly, when it has wicket alerts to deliver.
  if (document.hidden) delay = 30000;
  if (!document.hidden || state.wicketAlerts) {
    try {
      const update = await api(`/api/matches/demo/updates?since=${state.seq}&chatSince=${state.chatId}`);
      setConnection(true);
      update.balls.forEach(ball => addBall(ball, true, false));
      renderScore(update.score);
      update.chat.forEach(addChat);
      state.reconnect = 1000;
    } catch { setConnection(false); delay = Math.max(delay, state.reconnect = Math.min(state.reconnect * 1.7, 30000)); }
  }
  clearTimeout(state.pollTimer);
  state.pollTimer = setTimeout(poll, delay);
}
function connect() {
  const endpoint = new URL(backend || location.origin);
  endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
  endpoint.pathname = '/ws';
  endpoint.search = `?matchId=demo&since=${state.seq}`;
  const socket = new WebSocket(endpoint);
  state.socket = socket;
  socket.onopen = () => { state.reconnect = 1000; setConnection(true); };
  socket.onmessage = event => { try { const msg = JSON.parse(event.data); if (msg.type === 'ball') addBall(msg, true); else if (msg.type === 'commentary') updateCommentary(msg); else if (msg.type === 'chat') addChat(msg); } catch { /* Ignore malformed events. */ } };
  socket.onclose = () => { setConnection(false); setTimeout(connect, state.reconnect); state.reconnect = Math.min(state.reconnect * 1.7, 10000); };
  socket.onerror = () => socket.close();
}
async function loadLeaderboard() {
  try { const rows = await api('/api/matches/demo/leaderboard'); const list = $('leaderboard'); list.replaceChildren();
    if (!rows.length) { const empty = document.createElement('div'); empty.className = 'small-empty'; empty.textContent = 'Be the first to make a prediction.'; list.append(empty); }
    rows.slice(0, 5).forEach((row, index) => { const el = document.createElement('div'); el.className = 'leader-row';
      const rank = document.createElement('span'); rank.className = 'leader-rank'; rank.textContent = `#${index + 1}`;
      const name = document.createElement('span'); name.className = 'leader-name'; name.textContent = row.name;
      const points = document.createElement('span'); points.className = 'leader-points'; points.textContent = `${row.points} pts`;
      el.append(rank, name, points); list.append(el); });
  } catch { /* Keep the board available during a brief service restart. */ }
}
async function bootstrap() {
  updateAccount();
  const [score, feed, chat] = await Promise.allSettled([api('/api/matches/demo/score'), api('/api/matches/demo/balls?since=0'), api('/api/matches/demo/chat')]);
  if (score.status === 'fulfilled') renderScore(score.value); else showOfflineNotice();
  if (feed.status === 'fulfilled') feed.value.balls.slice(-60).forEach(ball => addBall(ball, false, false));
  if (chat.status === 'fulfilled') chat.value.forEach(addChat);
  if (score.status === 'rejected') { setConnection(false); setMessage('predictionMessage', 'The match is loading. Live updates will reconnect.', true); }
  loadLeaderboard();
  loadProviderMatches();
  if (onNetlify) {
    setConnection(score.status === 'fulfilled');
    state.pollTimer = setTimeout(poll, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearTimeout(state.pollTimer); poll(); } });
    setInterval(() => { if (!document.hidden) loadLeaderboard(); }, 60000);
    setInterval(() => { if (!document.hidden) loadProviderMatches(); }, 300000);
  } else {
    connect();
    setInterval(() => api('/api/matches/demo/score').then(renderScore).catch(() => {}), 12000);
    setInterval(loadLeaderboard, 15000);
    setInterval(loadProviderMatches, 300000);
  }
  updateWicketButton();
}

document.querySelectorAll('.bucket').forEach(button => button.addEventListener('click', () => {
  state.bucket = button.dataset.bucket;
  document.querySelectorAll('.bucket').forEach(b => { b.classList.toggle('selected', b === button); b.setAttribute('aria-pressed', String(b === button)); });
  setMessage('predictionMessage', '');
}));
$('predictSubmit').addEventListener('click', async () => {
  if (!state.user) { $('authDialog').showModal(); return; }
  if (!state.bucket) { setMessage('predictionMessage', 'Choose a runs bucket first.', true); return; }
  const score = state.score; if (!score) return;
  const button = $('predictSubmit'); button.disabled = true;
  try { await api('/api/matches/demo/predictions', { method: 'POST', body: JSON.stringify({ innings: score.innings, over: score.over + (score.ball > 0 ? 1 : 0), bucket: state.bucket }) }); setMessage('predictionMessage', 'Prediction locked. Good luck!'); loadLeaderboard(); }
  catch (error) { setMessage('predictionMessage', error.message, true); }
  finally { button.disabled = false; }
});
$('chatForm').addEventListener('submit', async event => {
  event.preventDefault(); if (!state.user) { $('authDialog').showModal(); return; }
  const input = $('chatInput'); if (!input.value.trim()) return;
  try { const message = await api('/api/matches/demo/chat', { method: 'POST', body: JSON.stringify({ text: input.value.trim() }) }); addChat(message); input.value = ''; setMessage('chatMessage', ''); }
  catch (error) { setMessage('chatMessage', error.message, true); }
});
$('askForm').addEventListener('submit', async event => {
  event.preventDefault(); const question = $('askInput').value.trim(); if (!question) return;
  $('answer').textContent = 'Checking the match data…';
  try { const data = await api('/api/matches/demo/ask', { method: 'POST', body: JSON.stringify({ question }) }); $('answer').textContent = data.answer; }
  catch (error) { $('answer').textContent = error.message; }
});
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  state.recognition = new SpeechRecognition();
  state.recognition.lang = 'en-IN'; state.recognition.continuous = false; state.recognition.interimResults = false;
  state.recognition.maxAlternatives = 1;
  $('voiceAsk').addEventListener('click', async () => {
    const button = $('voiceAsk'); button.disabled = true;
    try {
      if (typeof SpeechRecognition.available === 'function' && typeof SpeechRecognition.install === 'function') {
        state.recognition.processLocally = true;
        let availability = await SpeechRecognition.available({ langs: ['en-IN'], processLocally: true, quality: 'dictation' });
        if (availability === 'downloadable' || availability === 'downloading') {
          setMessage('voiceStatus', 'Preparing offline English voice recognition. This one-time download needs internet.');
          const installed = await SpeechRecognition.install({ langs: ['en-IN'], processLocally: true, quality: 'dictation' });
          if (!installed) throw new Error('Offline English voice pack could not be installed. Check your connection and try again.');
          availability = await SpeechRecognition.available({ langs: ['en-IN'], processLocally: true, quality: 'dictation' });
        }
        if (availability !== 'available') {
          state.recognition.processLocally = false;
          setMessage('voiceStatus', 'Offline voice recognition is unavailable here. Trying the browser speech service…');
        }
      }
      button.classList.add('listening');
      setMessage('voiceStatus', state.recognition.processLocally ? 'Listening on this device… speak your question.' : 'Listening… speak your question now.');
      state.recognition.start();
    } catch (error) {
      button.classList.remove('listening');
      setMessage('voiceStatus', error.message || (error.name === 'InvalidStateError' ? 'Already listening. Finish your question or wait a moment.' : 'Could not start the microphone. Check browser microphone permission and try again.'), true);
    } finally { button.disabled = false; }
  });
  state.recognition.onresult = event => { $('askInput').value = event.results[0][0].transcript; setMessage('voiceStatus', ''); $('askForm').requestSubmit(); };
  state.recognition.onerror = event => {
    const messages = { 'not-allowed': 'Allow microphone access for this site in your browser settings.', 'service-not-allowed': 'This browser blocked speech recognition. Try Chrome or Edge with offline English voice recognition enabled.', 'no-speech': 'No speech heard. Tap the microphone and try again.', 'network': 'The browser speech service could not connect. Try a supported Chrome or Edge browser; if available, it will prepare offline English recognition on the next tap.', 'audio-capture': 'No microphone was found. Connect or enable one and try again.' };
    setMessage('voiceStatus', messages[event.error] || `Voice recognition error: ${event.error}. Check microphone permission and network access, then try again.`, true);
  };
  state.recognition.onend = () => $('voiceAsk').classList.remove('listening');
} else {
  $('voiceAsk').title = 'Voice recognition is not supported in this browser.';
  $('voiceAsk').setAttribute('aria-label', 'Voice input is not supported in this browser');
  $('voiceAsk').addEventListener('click', () => setMessage('voiceStatus', 'Voice input needs Chrome or Edge with speech recognition enabled. You can type your question here.', true));
}
updateWicketButton();
$('notificationButton').addEventListener('click', async () => {
  if (!('Notification' in window)) return;
  try {
    if (state.wicketAlerts && Notification.permission === 'granted') {
      state.wicketAlerts = false; localStorage.setItem('kb_wicket_alerts', 'off'); updateWicketButton(); return;
    }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    state.wicketAlerts = permission === 'granted';
    localStorage.setItem('kb_wicket_alerts', state.wicketAlerts ? 'on' : 'off');
    updateWicketButton();
    if (!state.wicketAlerts) setMessage('voiceStatus', 'Enable notifications in browser settings to get wicket alerts.', true);
  } catch { setMessage('voiceStatus', 'Browser notifications are unavailable.', true); }
});
window.addEventListener('offline', () => { setConnection(false); showOfflineNotice(); });
window.addEventListener('online', () => { setConnection(onNetlify || state.socket?.readyState === WebSocket.OPEN); api('/api/matches/demo/score').then(renderScore).catch(() => {}); loadProviderMatches(); });
document.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click', () => { $('askInput').value = button.dataset.question; $('askForm').requestSubmit(); }));
$('accountButton').addEventListener('click', () => { if (state.user) { if (onNetlify) identity().then(({ logout }) => logout()).catch(() => {}); state.user = null; state.token = null; localStorage.removeItem('kb_user'); localStorage.removeItem('kb_token'); updateAccount(); } else $('authDialog').showModal(); });
$('closeDialog').addEventListener('click', () => $('authDialog').close());
$('authToggle').addEventListener('click', () => { state.authMode = state.authMode === 'signup' ? 'login' : 'signup'; const signup = state.authMode === 'signup'; $('authTitle').textContent = signup ? 'Create your fan account' : 'Welcome back'; $('authSubmit').firstChild.textContent = signup ? 'Create account ' : 'Log in '; $('authToggle').textContent = signup ? 'Already have an account? Log in' : 'New here? Create an account'; $('nameLabel').hidden = !signup; $('authName').required = signup; setMessage('authMessage', ''); });
function setIdentityUser(user) {
  state.user = user ? { id: user.id, email: user.email, name: user.name || user.email } : null;
  updateAccount();
}
async function restoreIdentity() {
  try {
    const { getUser, handleAuthCallback } = await identity();
    // Completes sign-in when the visitor arrives from the confirmation email.
    const callback = await handleAuthCallback();
    setIdentityUser(callback?.user || await getUser());
  } catch (error) {
    setIdentityUser(null);
    setMessage('authMessage', error.message || 'That link could not be used. Please log in.', true);
    $('authDialog').showModal();
  }
}
async function submitIdentity(isSignup) {
  const { signup, login } = await identity();
  const email = $('authEmail').value.trim(), password = $('authPassword').value;
  try {
    const user = isSignup ? await signup(email, password, { full_name: $('authName').value.trim() }) : await login(email, password);
    if (isSignup && !user.emailVerified) { setMessage('authMessage', 'Check your email and open the confirmation link to finish joining.'); return; }
    setIdentityUser(user); $('authDialog').close(); $('authForm').reset(); setMessage('authMessage', '');
  } catch (error) {
    throw error.status === 401 ? new Error('Invalid email or password.') : error;
  }
}
$('authForm').addEventListener('submit', async event => {
  event.preventDefault(); const signup = state.authMode === 'signup';
  if (onNetlify) {
    setMessage('authMessage', ''); $('authSubmit').disabled = true;
    try { await submitIdentity(signup); }
    catch (error) { setMessage('authMessage', error.message, true); }
    finally { $('authSubmit').disabled = false; }
    return;
  }
  const payload = { email: $('authEmail').value, password: $('authPassword').value };
  if (signup) payload.name = $('authName').value;
  try { const data = await api(`/api/auth/${signup ? 'signup' : 'login'}`, { method: 'POST', body: JSON.stringify(payload) }); state.token = data.token; state.user = data.user; localStorage.setItem('kb_token', data.token); localStorage.setItem('kb_user', JSON.stringify(data.user)); updateAccount(); $('authDialog').close(); $('authForm').reset(); }
  catch (error) { setMessage('authMessage', error.message, true); }
});
if (onNetlify) { state.token = null; state.user = null; restoreIdentity(); }
bootstrap();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
