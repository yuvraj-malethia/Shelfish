// Draws the app icon (build/icon.png, 512x512) from build/icon.svg: you on
// your own shelf (shelf + selfish). Edit the SVG, then run: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const svg = fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.svg'), 'utf8');
const HTML = `<html><body style="margin:0;background:transparent;overflow:hidden">
  <img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" style="width:512px;height:512px;display:block">
</body></html>`;

app.whenReady().then(() => {
  // An offscreen window hands over each frame it draws; the first one after
  // the page has loaded is the icon.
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
