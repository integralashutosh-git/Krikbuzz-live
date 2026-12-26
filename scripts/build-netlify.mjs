import { writeFileSync } from 'node:fs';
import { build } from 'esbuild';

if (process.env.API_BASE_URL?.trim()) {
  // An external Java backend is configured: point the client at it.
  await import('./configure-web.mjs');
} else {
  // Otherwise the client uses this site's own functions and Netlify Identity.
  await build({
    stdin: { contents: "export { getUser, handleAuthCallback, login, logout, signup } from '@netlify/identity';", resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, outfile: 'web/identity.js',
  });
  writeFileSync('web/config.js', "window.KRIKBUZZ_API_BASE = '';\nwindow.KRIKBUZZ_NETLIFY = true;\n");
}
