import { build } from 'esbuild';
import path from 'node:path';

const outfile = path.resolve(process.cwd(), 'api/index.js');

await build({
  entryPoints: [path.resolve(process.cwd(), 'server/vercelHandler.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
  outfile,
});
