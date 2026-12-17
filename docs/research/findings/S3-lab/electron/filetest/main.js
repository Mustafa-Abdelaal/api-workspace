// Same webPreferences as Postboy's production main window, loading a file:// page.
const { app, BrowserWindow } = require('electron'); const path = require('path')
app.whenReady().then(() => {
  const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, webSecurity: true } })
  w.loadFile(path.join(__dirname, 'index.html'))
  setTimeout(() => app.exit(0), 6000)
})
