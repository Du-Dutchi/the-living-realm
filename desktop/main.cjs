const { app, BrowserWindow, Menu, net, protocol, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scheme = 'realm';
const host = 'game';
const gameUrl = `${scheme}://${host}/index.html`;
const assets = path.join(__dirname, 'dist');
const contentPolicy = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

async function serveAsset(request) {
  const url = new URL(request.url);
  if (url.host !== host || request.method !== 'GET') return new Response(null, { status: 404 });
  let filename;
  try {
    filename = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
  } catch {
    return new Response(null, { status: 400 });
  }
  if (/[\\:\0]/.test(filename)) return new Response(null, { status: 400 });
  const file = path.resolve(assets, filename);
  const relative = path.relative(assets, file);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return new Response(null, { status: 404 });
  }
  try {
    const response = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(response.headers);
    headers.set('content-security-policy', contentPolicy);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

app.whenReady().then(async () => {
  protocol.handle(scheme, serveAsset);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  Menu.setApplicationMenu(null);

  const window = new BrowserWindow({
    title: 'Beware The Red Ones',
    width: 1440,
    height: 900,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#17160f',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  await window.loadURL(gameUrl);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
