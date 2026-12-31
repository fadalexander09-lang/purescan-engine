import { cpSync } from 'node:fs';

// Next leaves static assets out of standalone output for deployments with a CDN.
const app = '.next/standalone/templates/pwa-nextjs';
for (const path of ['public', '.next/static']) {
  cpSync(path, app + '/' + path, { recursive: true });
}
