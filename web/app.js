const $ = id => document.getElementById(id);
const backend = (window.KRIKBUZZ_API_BASE || '').replace(/\/$/, '');
const state = { seq: 0, balls: [], score: null, socket: null, token: localStorage.getItem('kb_token'), user: JSON.parse(localStorage.getItem('kb_user') || 'null'), bucket: null, authMode: 'signup', reconnect: 1000 };
const api = async (path, options = {}) => {
  const response = await fetch(`${backend}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) } });
  let data = null;
  try { data = await response.json(); } catch { /* Gateway errors may have no JSON body. */ }
  if (!response.ok) throw new Error(data?.detail || data?.message || data?.error || `Request failed (${response.status})`);
  return data;
};
const time = value => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
function setConnection(online) {
  $('connection').classList.toggle('offline', !online);
  $('connection').lastChild.textContent = online ? ' Live connection' : ' Reconnecting';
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
function addBall(ball) {
  if (!ball || !Number.isInteger(Number(ball.seq)) || ball.seq <= state.seq) return;
  state.seq = Number(ball.seq); state.balls.unshift(ball); state.balls = state.balls.slice(0, 60);
  const feed = $('feed'); if (feed.querySelector('.empty')) feed.replaceChildren();
  feed.prepend(deliveryNode(ball)); while (feed.children.length > 60) feed.lastChild.remove();
  $('lastUpdated').textContent = `Updated ${time(ball.time)}`;
  if (ball.score) renderScore(ball.score);
  else api('/api/matches/demo/score').then(renderScore).catch(() => {});
  if (ball.legal && ball.ball === 6) loadLeaderboard();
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
  const area = $('chatMessages'); if (area.querySelector(`[data-id="${message.id}"]`)) return;
  if (area.querySelector('.small-empty')) area.replaceChildren();
  area.append(chatNode(message)); while (area.children.length > 50) area.firstChild.remove(); area.scrollTop = area.scrollHeight;
}
function connect() {
  const endpoint = new URL(backend || location.origin);
  endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
  endpoint.pathname = '/ws';
  endpoint.search = `?matchId=demo&since=${state.seq}`;
  const socket = new WebSocket(endpoint);
  state.socket = socket;
  socket.onopen = () => { state.reconnect = 1000; setConnection(true); };
  socket.onmessage = event => { try { const msg = JSON.parse(event.data); if (msg.type === 'ball') addBall(msg); else if (msg.type === 'commentary') updateCommentary(msg); else if (msg.type === 'chat') addChat(msg); } catch { /* Ignore malformed events. */ } };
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
  if (score.status === 'fulfilled') renderScore(score.value);
  if (feed.status === 'fulfilled') feed.value.balls.slice(-60).forEach(addBall);
  if (chat.status === 'fulfilled') chat.value.forEach(addChat);
  if (score.status === 'rejected') { setConnection(false); setMessage('predictionMessage', 'The match is loading. Live updates will reconnect.', true); }
  connect(); loadLeaderboard();
  setInterval(() => api('/api/matches/demo/score').then(renderScore).catch(() => {}), 12000);
  setInterval(loadLeaderboard, 15000);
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
document.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click', () => { $('askInput').value = button.dataset.question; $('askForm').requestSubmit(); }));
$('accountButton').addEventListener('click', () => { if (state.user) { state.user = null; state.token = null; localStorage.removeItem('kb_user'); localStorage.removeItem('kb_token'); updateAccount(); } else $('authDialog').showModal(); });
$('closeDialog').addEventListener('click', () => $('authDialog').close());
$('authToggle').addEventListener('click', () => { state.authMode = state.authMode === 'signup' ? 'login' : 'signup'; const signup = state.authMode === 'signup'; $('authTitle').textContent = signup ? 'Create your fan account' : 'Welcome back'; $('authSubmit').firstChild.textContent = signup ? 'Create account ' : 'Log in '; $('authToggle').textContent = signup ? 'Already have an account? Log in' : 'New here? Create an account'; $('nameLabel').hidden = !signup; $('authName').required = signup; setMessage('authMessage', ''); });
$('authForm').addEventListener('submit', async event => {
  event.preventDefault(); const signup = state.authMode === 'signup'; const payload = { email: $('authEmail').value, password: $('authPassword').value };
  if (signup) payload.name = $('authName').value;
  try { const data = await api(`/api/auth/${signup ? 'signup' : 'login'}`, { method: 'POST', body: JSON.stringify(payload) }); state.token = data.token; state.user = data.user; localStorage.setItem('kb_token', data.token); localStorage.setItem('kb_user', JSON.stringify(data.user)); updateAccount(); $('authDialog').close(); $('authForm').reset(); }
  catch (error) { setMessage('authMessage', error.message, true); }
});
bootstrap();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
