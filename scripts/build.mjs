import { copyFile, mkdir } from 'node:fs/promises';

const personal = process.argv.includes('--personal');
const output = personal ? '../dist/personal/' : '../dist/demo/';
await mkdir(new URL(output, import.meta.url), { recursive: true });
const assets = ['index.html', 'styles.css', 'favicon.svg', 'app.js', 'episode-data.js'];
for (const file of assets) {
  await copyFile(new URL('../src/' + file, import.meta.url), new URL(output + file, import.meta.url));
}
const provider = personal ? 'catalog-personal.js' : 'catalog-demo.js';
await copyFile(new URL('../src/' + provider, import.meta.url), new URL(output + 'catalog.js', import.meta.url));
console.log('Built ' + (personal ? 'personal' : 'demo') + ' app in ' + output.slice(3));
