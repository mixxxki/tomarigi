// とまり木 デスクトップアプリ（Electron）
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
process.env.TOMARIGI_DATA = app.getPath('userData'); // 写真のキャッシュ・マイ景色はここに保存
const server = require('./server.js');
server.openFolder = dir => shell.openPath(dir);

let win;
async function createWindow() {
  const port = await server.start(Number(process.env.PORT) || 3000);
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600,
    backgroundColor: '#0b0f14', title: 'とまり木', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.openDevTools({ mode: 'detach' });
  });
  // タイマーの区切りでタスクバーを点滅させる（ページ側の通知が来たら）
  win.webContents.on('page-title-updated', (e, title) => { if (title.startsWith('⏰') && !win.isFocused()) win.flashFrame(true); });
  win.on('focus', () => win.flashFrame(false));
  win.loadURL(`http://localhost:${port}/`);
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => { await createWindow(); checkUpdate(); }).catch(e => { dialog.showErrorBox('とまり木', '起動できませんでした: ' + e.message); app.quit(); });

// 自動アップデート：起動時に GitHub Releases を確認し、新しい版があれば裏でダウンロードする。
// ダウンロードが終わったら再起動して更新するか聞く（「あとで」なら次に閉じたときに更新される）。
function checkUpdate() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', async info => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['今すぐ再起動', 'あとで'], defaultId: 0, cancelId: 1, title: 'とまり木',
      message: `新しいバージョン ${info.version} の準備ができました`, detail: '「あとで」を選ぶと、次にアプリを閉じたときに更新されます。',
    });
    if (response === 0) autoUpdater.quitAndInstall(true, true);
  });
  autoUpdater.on('error', e => console.log('[update]', e && e.message));
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 3 * 60 * 60 * 1000); // 開きっぱなしでも3時間ごとに確認
}
app.on('window-all-closed', () => app.quit());
