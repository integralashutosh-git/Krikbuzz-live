const base = process.env.KRIKBUZZ_URL || 'http://localhost:8080';
const score = await fetch(`${base}/api/matches/demo/score`).then(response => response.json());
const since = Math.max(0, score.seq - 3);
const stored = await fetch(`${base}/api/matches/demo/balls?since=${since}`).then(response => response.json());
const expected = stored.balls.filter(ball => ball.seq <= score.seq).map(ball => ball.seq);
if (!expected.length) throw new Error('No stored balls available for replay test');

const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
const seen = [];
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => { socket.close(); reject(new Error('Timed out waiting for replay')); }, 7000);
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type !== 'ball') return;
    seen.push(message.seq);
    if (seen.length < expected.length) return;
    clearTimeout(timer); socket.close();
    if (expected.some((seq, index) => seen[index] !== seq)) reject(new Error(`Replay order mismatch: ${seen}`));
    else resolve();
  });
  socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebSocket replay failed')); });
});
console.log(`Replay verified in order for ${seen.length} stored balls.`);
