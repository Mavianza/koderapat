import { readFile, writeFile } from 'node:fs/promises';

const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const [html, css, codec, app] = await Promise.all([
  read('src/shell.html'), read('src/style.css'), read('src/codec.mjs'), read('src/app.mjs'),
]);
const core = codec.replace(/^export (?=(?:function|const) )/gm, '');
const script = app.replace(/^import .* from '\.\/codec\.mjs';\n/, '');
if (!html.includes('<!-- CSS -->') || !html.includes('<!-- JS -->') ||
    /<\/(script|style)/i.test(core + script + css)) throw new Error('Template build tidak valid.');
const bundled = html.replace('<!-- CSS -->', () => '<style>\n' + css + '</style>')
  .replace('<!-- JS -->', () => '<script type="module">\n' + core + '\n' + script + '</script>');
await writeFile(new URL('index.html', import.meta.url), bundled);
console.log('index.html dibuat. Buka langsung melalui browser.');
