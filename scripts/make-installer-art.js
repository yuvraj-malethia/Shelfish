// Draws the Windows installer's pictures from build/icon.svg (3.5.0: the
// installer looked blurry):
//   build/installer-sidebar.bmp  the picture on the installer's first and last
//                                page, drawn twice the usual size (328x628) so it
//                                stays sharp on a 150% or 200% screen
//   build/icon.ico               the icon at every size Windows asks for (16-256),
//                                so the title bar, taskbar and Start menu are sharp
// Run after changing the icon: npm run installer-art
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'build');
const svg = fs.readFileSync(path.join(BUILD, 'icon.svg'), 'utf8');
const icon = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const font = path.join(__dirname, '..', 'src', 'renderer', 'fonts', 'archivo.woff2').replace(/\\/g, '/');

const W = 328;
const H = 628;
const SIDEBAR = `<html><head><style>
  @font-face { font-family: Archivo; src: url("file:///${font}") format("woff2"); font-stretch: 62% 125%; font-weight: 100 900; }
  body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #1d1d21;
    display: flex; flex-direction: column; align-items: center; padding-top: 120px; box-sizing: border-box; gap: 34px; }
  img { width: 200px; height: 200px; border-radius: 44px; }
  b { color: #f4f1ea; font: 900 62px Archivo; font-stretch: 75%; letter-spacing: 1px; }
  i { width: 84px; height: 9px; border-radius: 5px; background: #ff6436; }
</style></head><body><img src="${icon}"><b>SHELFISH</b><i></i></body></html>`;
// Every icon size side by side on one page (a window can't be 16px wide), each
// drawn at its own size, which is sharper than shrinking a big one.
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const SPOTS = SIZES.map((size, i) => ({ size, x: SIZES.slice(0, i).reduce((n, s) => n + s + 4, 0) }));
const STRIP_W = SPOTS[SPOTS.length - 1].x + 256;
const ICONS = `<html><body style="margin:0;background:transparent;overflow:hidden;width:${STRIP_W}px;height:256px">
  ${SPOTS.map(({ size, x }) => `<img src="${icon}" style="position:absolute;left:${x}px;top:0;width:${size}px;height:${size}px">`).join('')}</body></html>`;

// One frame of a page, drawn offscreen at its own size.
function draw(html, width, height, transparent) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({ width, height, show: false, frame: false, transparent, useContentSize: true,
      webPreferences: { offscreen: true, webSecurity: false } });
    let loaded = false;
    win.webContents.once('did-finish-load', () => setTimeout(() => { loaded = true; win.webContents.invalidate(); }, 400));
    win.webContents.on('paint', (_e, _dirty, image) => {
      if (!loaded) return;
      loaded = false;
      const out = image.resize({ width, height, quality: 'best' });
      win.destroy();
      resolve(out);
    });
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });
}

// A 24-bit BMP (what the installer reads), rows bottom first, from BGRA pixels.
function bmp(image) {
  const { width, height } = image.getSize();
  const px = image.toBitmap(); // BGRA on Windows
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write('BM', 0);
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y += 1) {
    const at = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      out[at + x * 3] = px[i];
      out[at + x * 3 + 1] = px[i + 1];
      out[at + x * 3 + 2] = px[i + 2];
    }
  }
  return out;
}

// One small icon size as Windows' own picture format (a DIB): older parts of
// Windows (and the installer maker) can't read PNG at small sizes.
function dib(image) {
  const { width: n } = image.getSize();
  const px = image.toBitmap(); // BGRA
  const mask = Math.ceil(n / 32) * 4; // bytes per row of the (empty) AND mask
  const out = Buffer.alloc(40 + n * n * 4 + mask * n);
  out.writeUInt32LE(40, 0);
  out.writeInt32LE(n, 4);
  out.writeInt32LE(n * 2, 8); // colour rows + mask rows
  out.writeUInt16LE(1, 12);
  out.writeUInt16LE(32, 14);
  out.writeUInt32LE(n * n * 4 + mask * n, 20);
  for (let y = 0; y < n; y += 1) px.copy(out, 40 + (n - 1 - y) * n * 4, y * n * 4, (y + 1) * n * 4);
  return out;
}

// An .ico with every size: DIBs up to 128, a PNG for 256 (as Windows' own icons do).
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head[at] = size >= 256 ? 0 : size;
    head[at + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.png)]);
}

// Each picture's window closes after it is drawn; the script decides when to stop.
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const side = await draw(SIDEBAR, W, H, false);
  fs.writeFileSync(path.join(BUILD, 'installer-sidebar.bmp'), bmp(side));
  console.log('Wrote build/installer-sidebar.bmp');
  const strip = await draw(ICONS, STRIP_W, 256, true);
  const pngs = SPOTS.map(({ size, x }) => {
    const one = strip.crop({ x, y: 0, width: size, height: size });
    return { size, png: size >= 256 ? one.toPNG() : dib(one) };
  });
  fs.writeFileSync(path.join(BUILD, 'icon.ico'), ico(pngs));
  console.log('Wrote build/icon.ico');
  app.exit(0);
});
