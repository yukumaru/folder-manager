const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  getDesktopFolders:    ()           => ipcRenderer.invoke('get-desktop-folders'),
  getHubFolders:        ()           => ipcRenderer.invoke('get-hub-folders'),
  getMeta:              ()           => ipcRenderer.invoke('get-meta'),
  showConfirm:          (t, m)       => ipcRenderer.invoke('show-confirm', t, m),
  collectDesktop:       ()           => ipcRenderer.invoke('collect-desktop-folders'),
  openFolder:           (p)          => ipcRenderer.invoke('open-folder', p),
  openHub:              ()           => ipcRenderer.invoke('open-hub'),
  renameFolder:         (p, n)       => ipcRenderer.invoke('rename-folder', p, n),
  deleteFolder:         (p)          => ipcRenderer.invoke('delete-folder', p),
  saveMeta:             (m)          => ipcRenderer.invoke('save-meta', m),
  pickAndAddFolder:     ()           => ipcRenderer.invoke('pick-and-add-folder'),
  showContextMenu:      (name, path) => ipcRenderer.invoke('show-context-menu', name, path),
  minimize:             ()           => ipcRenderer.send('window-minimize'),
  maximize:             ()           => ipcRenderer.send('window-maximize'),
  close:                ()           => ipcRenderer.send('window-close'),
})
