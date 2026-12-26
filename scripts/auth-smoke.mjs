import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/)
  .filter(line => line && !line.startsWith('#') && line.includes('='))
  .map(line => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)]; }));

const response = await fetch('http://localhost:8080/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })
});
if (!response.ok) throw new Error(`Admin login failed (${response.status})`);
const account = await response.json();
if (account.user?.role !== 'admin' || !account.token) throw new Error('Admin role or token missing');

const denied = await fetch('http://localhost:8080/api/matches/demo/simulate', { method: 'POST' });
if (denied.status !== 401) throw new Error(`Anonymous simulation was not denied (${denied.status})`);
console.log('Rotated admin login works; anonymous simulation is denied.');
