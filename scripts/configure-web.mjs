import { writeFileSync } from 'node:fs';

const value = process.env.API_BASE_URL?.trim();
if (!value) {
  throw new Error('Set API_BASE_URL to the HTTPS URL of the deployed backend gateway.');
}
const url = new URL(value);
if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
  throw new Error('API_BASE_URL must be an HTTPS origin, for example https://api.example.com');
}
writeFileSync('web/config.js', `window.KRIKBUZZ_API_BASE = ${JSON.stringify(url.origin)};\n`);
