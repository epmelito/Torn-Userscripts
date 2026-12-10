const fs = require('node:fs');
const esbuild = require('esbuild');

const metadata = fs.readFileSync('web/metadata.txt', 'utf8').trimEnd();
esbuild.buildSync({
  entryPoints: ['src/main.ts'],
  outfile: 'web/stock-market.user.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  charset: 'utf8',
  banner: { js: metadata },
  legalComments: 'inline',
});
