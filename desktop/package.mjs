import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = join(root, '.desktop-cache');
const { name, version, description } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const productName = 'Beware The Red Ones';
// Electron uses the embedded product name for the existing desktop save profile.
const profileName = 'The Living Realm';

await mkdir(cache, { recursive: true });
const stage = await mkdtemp(join(cache, 'app-'));
try {
  await cp(join(root, 'dist'), join(stage, 'dist'), { recursive: true, filter: path => !path.endsWith('.map') });
  await copyFile(join(root, 'desktop', 'main.cjs'), join(stage, 'main.cjs'));
  await writeFile(join(stage, 'package.json'), JSON.stringify({
    name, version, description, productName: profileName, main: 'main.cjs', private: true,
  }));
  const bundles = await packager({
    dir: stage,
    name: productName,
    platform: 'win32',
    arch: 'x64',
    electronVersion: '43.9.1',
    asar: true,
    overwrite: true,
    out: join(root, 'out'),
    tmpdir: cache,
    download: {
      cacheRoot: join(cache, 'electron'),
      checksums: {
        'electron-v43.9.1-win32-x64.zip': '81253a891db450cf0cee7da813605ad69e093f3a27a7b54d6ba9ca771db950dc',
      },
    },
  });
  console.log(bundles.map(bundle => join(bundle, `${productName}.exe`)).join('\n'));
} finally {
  await rm(stage, { recursive: true, force: true });
}
