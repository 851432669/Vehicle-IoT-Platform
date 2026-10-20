import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontend = path.join(project, 'Web', 'frontend');
const source = path.join(frontend, 'src');
const mappings = [
  ['plugins/cache', 'infrastructure/storage/cache'],
  ...['auth', 'crypto', 'jsencrypt'].map(name => [`utils/${name}`, `infrastructure/security/${name}`]),
  ['utils/request', 'infrastructure/http/request'],
  ...['sse', 'websocket'].map(name => [`utils/${name}`, `infrastructure/realtime/${name}`]),
  ...['dict', 'dynamicTitle', 'permission'].map(name => [`utils/${name}`, `application/services/${name}`]),
  ...['theme', 'scroll-to', 'createCustomNameComponent'].map(name => [`utils/${name}`, `presentation/utils/${name}`]),
  ...['main', 'App', 'permission', 'router', 'plugins'].map(name => [name, `app/${name}`]),
  ...['settings', 'animate'].map(name => [name, `shared/config/${name}`]),
  ...['views', 'components', 'layout', 'directive'].map(name => [name, `presentation/${name}`]),
  ...['store', 'hooks'].map(name => [name, `application/${name}`]),
  ['api', 'infrastructure/api'],
  ...['assets', 'types', 'enums', 'lang', 'utils'].map(name => [name, `shared/${name}`])
].sort((a, b) => b[0].length - a[0].length);
const slash = value => value.split(path.sep).join('/');
const within = (file, root) => file === root || file.startsWith(root + path.sep);
function mapRelative(relative) {
  for (const [from, to] of mappings) {
    if (relative === from || relative.startsWith(from + '/') || relative.startsWith(from + '.')) {
      return to + relative.slice(from.length);
    }
  }
  return relative;
}
function mapAbsolute(file) {
  if (!within(file, source)) return file;
  return path.join(source, mapRelative(slash(path.relative(source, file))));
}
async function walk(directory, files = [], dirs = []) {
  dirs.push(directory);
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(file, files, dirs);
    else if (entry.isFile()) files.push(file);
    else throw new Error(`Unsupported filesystem entry: ${file}`);
  }
  return { files, dirs };
}
await fs.access(path.join(source, 'main.ts'));
try { await fs.access(path.join(source, 'app')); throw new Error('Already reorganized; refusing to overwrite.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { files, dirs } = await walk(source);
const textExtensions = new Set(['.ts', '.tsx', '.js', '.vue', '.scss', '.css', '.json', '.html', '.md']);
let rewritten = 0;
for (const oldFile of files) {
  const newFile = mapAbsolute(oldFile);
  if (!within(oldFile, source) || !within(newFile, source)) throw new Error('Path outside source tree.');
  if (textExtensions.has(path.extname(oldFile))) {
    const original = await fs.readFile(oldFile, 'utf8');
    const updated = original.replace(/(['"])([^'"\r\n]+)\1/g, (literal, quote, specifier) => {
      if (specifier.startsWith('@/')) return quote + '@/' + mapRelative(specifier.slice(2)) + quote;
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        const target = path.resolve(path.dirname(oldFile), specifier);
        const mapped = mapAbsolute(target);
        if (mapped !== target || newFile !== oldFile) {
          let relative = slash(path.relative(path.dirname(newFile), mapped));
          if (!relative.startsWith('.')) relative = './' + relative;
          return quote + relative + quote;
        }
      }
      return literal;
    });
    if (updated !== original) { await fs.writeFile(oldFile, updated); rewritten++; }
  }
  if (newFile !== oldFile) {
    try { await fs.access(newFile); throw new Error(`Destination exists: ${newFile}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await fs.mkdir(path.dirname(newFile), { recursive: true });
    await fs.rename(oldFile, newFile);
  }
}
for (const directory of dirs.reverse()) {
  if (directory === source) continue;
  try { await fs.rmdir(directory); }
  catch (error) { if (!['ENOTEMPTY', 'ENOENT'].includes(error.code)) throw error; }
}
const entry = path.join(frontend, 'index.html');
await fs.writeFile(entry, (await fs.readFile(entry, 'utf8')).replace('/src/main.ts', '/src/app/main.ts'));
for (const name of ['auto-import.ts', 'components.ts']) {
  const config = path.join(frontend, 'vite', 'plugins', name);
  await fs.writeFile(config, (await fs.readFile(config, 'utf8')).replace("'types',", "'shared/types',"));
}
const svgConfig = path.join(frontend, 'vite', 'plugins', 'svg-icon.ts');
await fs.writeFile(svgConfig, (await fs.readFile(svgConfig, 'utf8')).replace('assets/icons/svg', 'shared/assets/icons/svg'));
const after = await walk(source);
if (after.files.length !== files.length) throw new Error('Source file count changed unexpectedly.');
console.log(JSON.stringify({ sourceFiles: files.length, rewrittenFiles: rewritten, layers: await fs.readdir(source) }));
