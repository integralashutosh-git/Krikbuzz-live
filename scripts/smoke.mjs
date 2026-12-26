const base = process.env.KRIKBUZZ_URL || 'http://localhost:8080';
const health = await fetch(`${base}/api/health`).then(response => response.json());
if (health.status !== 'ok') throw new Error('Health check failed');

const score = await fetch(`${base}/api/matches/demo/score`).then(response => response.json());
const socketUrl = `${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${score.seq}`;
const clients = Number(process.env.KRIKBUZZ_CLIENTS || '1');

const results = await Promise.all(Array.from({ length: clients }, () => new Promise((resolve, reject) => {
  const socket = new WebSocket(socketUrl);
  const timer = setTimeout(() => { socket.close(); reject(new Error('No live ball received within 7 seconds')); }, 7000);
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type !== 'ball' || message.seq <= score.seq) return;
    clearTimeout(timer);
    socket.close();
    resolve({ seq: message.seq, latencyMs: Date.now() - Date.parse(message.time) });
  });
  socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebSocket connection failed')); });
})));
const maxLatencyMs = Math.max(...results.map(result => result.latencyMs));
console.log(`Healthy gateway; ${clients} WebSocket client${clients === 1 ? '' : 's'} received a live ball; maximum latency ${maxLatencyMs} ms.`);
if (maxLatencyMs > 1000) process.exitCode = 1;
