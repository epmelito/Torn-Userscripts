'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const names = ['diagnostics', 'diagnostic-store', 'diagnostic-persistence', 'training-settlement', 'native-training-result', 'nice-targets', 'nice-solver', 'nice-screen', 'nice-training',
  'nice-allocation', 'nice-recommendation', 'nice-long-term', 'nice-orchestration', 'nice-protection', 'nice-session'];
const begin = '  // BEGIN GENERATED NICE ENGINE';
const end = '  // END GENERATED NICE ENGINE';
const read = file => fs.readFileSync(file, 'utf8');
const lf = text => text.replace(/\r\n/g, '\n');
const factories = names.map(name => {
  const source = lf(read(path.join(root, 'src', name + '.js'))).trimEnd();
  return `      './${name}': (module, require) => {\n${source.split('\n').map(line => line && '        ' + line).join('\n')}\n      }`;
}).join(',\n');
const block = `${begin}
  function createNiceRuntime() {
    const factories = {
${factories}
    };
    const cache = Object.create(null);
    function load(name) {
      if (cache[name]) return cache[name].exports;
      if (!Object.hasOwn(factories, name)) throw Error('Unknown Nice module');
      const module = { exports: {} };
      cache[name] = module;
      factories[name](module, load);
      return module.exports;
    }
    return { ...load('./nice-session'), ...load('./diagnostics'), ...load('./diagnostic-store'), ...load('./diagnostic-persistence'), ...load('./training-settlement'), ...load('./native-training-result') };
  }
${end}`;
const mode = process.argv[2];
if (!['--check', '--write'].includes(mode)) throw Error('Use --check or --write');
for (const edition of ['web', 'pda']) {
  const file = path.join(root, edition, `gym_advisor_${edition}.js`);
  const original = read(file);
  const source = lf(original);
  const start = source.indexOf(begin), finish = source.indexOf(end);
  if (start < 0 || finish <= start || source.indexOf(begin, start + begin.length) >= 0 ||
      source.indexOf(end, finish + end.length) >= 0) throw Error(`Invalid generated markers in ${edition}`);
  const next = source.slice(0, start) + block + source.slice(finish + end.length);
  if (source !== next) {
    if (mode === '--check') throw Error(`Stale Nice engine in ${edition}`);
    fs.writeFileSync(file, original.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);
  }
}
