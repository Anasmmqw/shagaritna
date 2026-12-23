// Stamp a cache-busting version onto the page's module imports.
import { readFileSync, writeFileSync } from 'node:fs';
const v = process.argv[2] || String(Date.now());
const files = ['app.js', 'views.js', 'store.js', 'tree.js', 'crypto.js', 'config.js'];
for (const f of files) {
  let s = readFileSync(f, 'utf8');
  s = s.replace(/\.js\?v=[0-9]+/g, '.js').replace(/from '\.\/([a-z]+)\.js'/g, `from './$1.js?v=${v}'`);
  writeFileSync(f, s);
}
let h = readFileSync('index.html', 'utf8');
h = h.replace(/app\.js(\?v=[0-9]+)?/g, `app.js?v=${v}`);
h = h.replace(/styles\.css(\?v=[0-9]+)?/g, `styles.css?v=${v}`);
writeFileSync('index.html', h);
console.log('stamped', v);
