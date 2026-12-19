import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Reads only the public VITE_* lines (contact email for the legal pages) from the repo-root .env,
 * with real environment variables taking priority. Nothing else in that file is read, on purpose:
 * Vite's own env loader would also pick up NODE_ENV=development from it and silently turn
 * production builds into slow development builds. Secrets there stay on the server.
 */
function publicEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = fileURLToPath(new URL('../.env', import.meta.url));
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(VITE_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m?.[1] && m[2] !== undefined) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  for (const key of Object.keys(out)) if (process.env[key] !== undefined) out[key] = process.env[key];
  return out;
}

const env = publicEnv();

// In dev the browser talks only to :5273; /api is forwarded to the API. That keeps one origin,
// so the session cookie and the server's Origin check work exactly as they do in production.
export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_CONTACT_EMAIL': JSON.stringify(env.VITE_CONTACT_EMAIL ?? process.env.VITE_CONTACT_EMAIL ?? ''),
    'import.meta.env.VITE_OPERATOR_NAME': JSON.stringify(env.VITE_OPERATOR_NAME ?? process.env.VITE_OPERATOR_NAME ?? ''),
  },
  // Never inline fonts or images as data: URLs. The server's Content-Security-Policy only allows
  // fonts from the same origin, so every asset must be a real file.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5273,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
