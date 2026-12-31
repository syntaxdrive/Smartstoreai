import { build } from 'esbuild';
import path from 'node:path';

const outfile = path.resolve(process.cwd(), 'api/index.cjs');

await build({
  entryPoints: [path.resolve(process.cwd(), 'server/vercelHandler.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
  outfile,
  footer: {
    js: [
      '',
      'if (module.exports && typeof module.exports.default === "function") {',
      '  const __sabiHandler = module.exports.default;',
      '  __sabiHandler.default = __sabiHandler;',
      '  module.exports = __sabiHandler;',
      '}',
      '',
    ].join('\n'),
  },
});
