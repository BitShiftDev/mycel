// Ein Fenster nur für `film.html`; Electron ist ohnehin da, ein eigener Browser wäre es nicht.
const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 480,
    height: 270,
    webPreferences: { backgroundThrottling: false },
  });
  win.loadURL(process.env.FILM_URL);
});
