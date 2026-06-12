const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')

const DESKTOP = path.join(os.homedir(), 'Desktop')
const HUB = path.join(DESKTOP, '📦 フォルダ一覧')
const META_PATH = path.join(HUB, '.meta.json')

let win

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 750,
    minWidth: 700,
    minHeight: 500,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0f1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'app.ico'),
  })
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'))
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => app.quit())

// ── ユーティリティ ──────────────────────────────────────

function ensureHub() {
  if (!fs.existsSync(HUB)) fs.mkdirSync(HUB, { recursive: true })
}

function loadMeta() {
  try {
    if (fs.existsSync(META_PATH)) return JSON.parse(fs.readFileSync(META_PATH, 'utf8'))
  } catch (_) {}
  return {}
}

function saveMeta(meta) {
  ensureHub()
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2), 'utf8')
}

function getFolderInfo(folderPath) {
  try {
    const items = fs.readdirSync(folderPath, { withFileTypes: true })
    const files = items.filter(i => i.isFile()).length
    const folders = items.filter(i => i.isDirectory()).length
    const stat = fs.statSync(folderPath)
    return { files, folders, total: items.length, mtime: stat.mtimeMs }
  } catch (_) {
    return { files: 0, folders: 0, total: 0, mtime: 0 }
  }
}

function getDesktopFolders() {
  try {
    return fs.readdirSync(DESKTOP, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name !== '📦 フォルダ一覧' && d.name !== 'desktop.ini')
      .map(d => d.name)
  } catch (_) { return [] }
}

function getHubFolders() {
  ensureHub()
  try {
    return fs.readdirSync(HUB, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(d => {
        const fullPath = path.join(HUB, d.name)
        const info = getFolderInfo(fullPath)
        return { name: d.name, path: fullPath, ...info }
      })
  } catch (_) { return [] }
}

function moveFolder(src, destDir) {
  let dest = path.join(destDir, path.basename(src))
  let i = 1
  while (fs.existsSync(dest)) dest = path.join(destDir, `${path.basename(src)}_${i++}`)
  fs.renameSync(src, dest)
  return dest
}

// ── IPC ──────────────────────────────────────────────────

ipcMain.handle('get-desktop-folders', () => getDesktopFolders())
ipcMain.handle('get-hub-folders', () => {
  try { return getHubFolders() }
  catch(e) { console.error('get-hub-folders error:', e); return [] }
})
ipcMain.handle('get-meta', () => loadMeta())

ipcMain.handle('collect-desktop-folders', () => {
  ensureHub()
  const folders = getDesktopFolders()
  const moved = [], errors = []
  for (const name of folders) {
    try {
      moveFolder(path.join(DESKTOP, name), HUB)
      moved.push(name)
    } catch (e) { errors.push({ name, error: e.message }) }
  }
  return { moved, errors }
})

ipcMain.handle('show-confirm', async (_, title, message) => {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['はい', 'キャンセル'],
    defaultId: 0,
    cancelId: 1,
    title,
    message,
  })
  return response === 0
})

ipcMain.handle('open-folder', (_, folderPath) => shell.openPath(folderPath))
ipcMain.handle('open-hub', () => shell.openPath(HUB))

ipcMain.handle('rename-folder', (_, folderPath, newName) => {
  const newPath = path.join(path.dirname(folderPath), newName)
  if (fs.existsSync(newPath)) throw new Error('同名のフォルダが既に存在します')
  fs.renameSync(folderPath, newPath)
  // メタデータ引き継ぎ
  const meta = loadMeta()
  const oldName = path.basename(folderPath)
  if (meta[oldName]) { meta[newName] = meta[oldName]; delete meta[oldName]; saveMeta(meta) }
  return newPath
})

ipcMain.handle('delete-folder', async (_, folderPath) => {
  await shell.trashItem(folderPath)
  const meta = loadMeta()
  delete meta[path.basename(folderPath)]
  saveMeta(meta)
})

ipcMain.handle('save-meta', (_, meta) => { saveMeta(meta); return true })

ipcMain.handle('pick-and-add-folder', async () => {
  const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
  if (result.canceled || !result.filePaths.length) return null
  ensureHub()
  const dest = moveFolder(result.filePaths[0], HUB)
  return path.basename(dest)
})

ipcMain.handle('show-context-menu', (_, name, folderPath) => {
  return new Promise(resolve => {
    const menu = Menu.buildFromTemplate([
      { label: '📂  開く',         click: () => resolve('open') },
      { type: 'separator' },
      { label: '✏️  名前を変更',    click: () => resolve('rename') },
      { label: '📌  ピン留め',      click: () => resolve('pin') },
      { label: '🎨  色を変更',      click: () => resolve('color') },
      { label: '💬  メモを編集',    click: () => resolve('note') },
      { type: 'separator' },
      { label: '🗑️  ゴミ箱に移動',  click: () => resolve('delete') },
    ])
    menu.popup({ window: win, callback: () => resolve(null) })
  })
})

// ウィンドウ操作
ipcMain.on('window-minimize', () => win.minimize())
ipcMain.on('window-maximize', () => win.isMaximized() ? win.unmaximize() : win.maximize())
ipcMain.on('window-close',    () => win.close())
