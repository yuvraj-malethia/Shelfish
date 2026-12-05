// Draws the app icon (build/icon.png, 512x512): the clay bookshelf
// illustration, zoomed in, in a rounded square. Run with: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const art = fs.readFileSync(path.join(__dirname, '..', 'build', 'art-src', 'empty.jpg')).toString('base64');
const HTML = `<html><body style="margin:0;background:transparent;overflow:hidden">
  <div style="width:480px;height:480px;margin:16px;border-radius:112px;overflow:hidden;background:#2d5bff">
    <img src="data:image/jpeg;base64,${art}" style="width:165%;margin:-32% 0 0 -32.5%;display:block">
  </div>
</body></html>`;

app.whenReady().then(() => {
  // An offscreen window hands over each frame it draws; the first one after
  // the page (and its image) has loaded is the icon.
  const win = new BrowserWindow({
    width: 512, height: 512, show: false, frame: false, transparent: true,
    webPreferences: { offscreen: true },
  });
  let loaded = false;
  win.webContents.once('did-finish-load', () => setTimeout(() => {
    loaded = true;
    win.webContents.invalidate();
  }, 300));
  win.webContents.on('paint', (_event, _dirty, image) => {
    if (!loaded) return;
    const out = path.join(__dirname, '..', 'build', 'icon.png');
    fs.writeFileSync(out, image.resize({ width: 512, height: 512 }).toPNG());
    console.log('Wrote', out);
    app.exit(0);
  });
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`);
});
