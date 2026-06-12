// ── 定数 ──────────────────────────────────────────────
const COLORS = [
  '#6c63ff','#f06292','#ff7043','#ffb300','#66bb6a',
  '#26c6da','#5c6bc0','#ab47bc','#26a69a','#ec407a',
]

// ── 状態 ──────────────────────────────────────────────
let folders  = []   // { name, path, files, folders, total, mtime }
let meta     = {}   // { folderName: { color, note, pinned } }
let sortKey  = 'name'
let searchQ  = ''
let pinOnly  = false

// ── 初期化 ────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  try {
    meta = await api.getMeta()
    await checkAndCollect()
    await refresh()
    bindEvents()
  } catch(e) {
    console.error('Init error:', e)
    toast('起動エラー: ' + e.message)
  }
})

async function checkAndCollect() {
  try {
    const desktopFolders = await api.getDesktopFolders()
    console.log('desktop folders found:', desktopFolders)
    if (!desktopFolders.length) return

    const names = desktopFolders.slice(0, 6).map(n => `• ${n}`).join('\n')
    const extra = desktopFolders.length > 6 ? `…他 ${desktopFolders.length - 6} 個` : ''
    const ok = await api.showConfirm(
      'フォルダを収集',
      `デスクトップに ${desktopFolders.length} 個のフォルダが見つかりました。\n\n${names}${extra}\n\n「フォルダ一覧」に移動して一元管理しますか？`
    )
    console.log('user chose:', ok)
    if (!ok) return
    const { moved, errors } = await api.collectDesktop()
    console.log('moved:', moved, 'errors:', errors)
    toast(`${moved.length} 個のフォルダを収集しました ✨`)
  } catch(e) {
    console.error('checkAndCollect error:', e)
    toast('収集エラー: ' + e.message)
  }
}

async function refresh() {
  try {
    folders = await api.getHubFolders()
    meta    = await api.getMeta()
    console.log('folders:', folders.length, folders.map(f => f.name))
    render()
  } catch(e) {
    console.error('refresh error:', e)
    toast('更新エラー: ' + e.message)
  }
}

// ── レンダリング ───────────────────────────────────────
function render() {
  const grid  = document.getElementById('grid')
  const empty = document.getElementById('empty')

  let list = [...folders]

  // フィルター
  if (pinOnly) list = list.filter(f => meta[f.name]?.pinned)
  if (searchQ) list = list.filter(f => f.name.toLowerCase().includes(searchQ))

  // 並び替え
  list.sort((a, b) => {
    if (sortKey === 'name')  return a.name.localeCompare(b.name, 'ja')
    if (sortKey === 'mtime') return b.mtime - a.mtime
    if (sortKey === 'total') return b.total - a.total
  })

  // ピン留めを先頭に
  list.sort((a, b) => (meta[b.name]?.pinned ? 1 : 0) - (meta[a.name]?.pinned ? 1 : 0))

  document.getElementById('folder-count').textContent = `${list.length} フォルダ`

  if (!list.length) {
    grid.style.display  = 'none'
    empty.hidden = false
    return
  }
  grid.style.display = ''
  empty.hidden = true

  grid.innerHTML = ''
  list.forEach((f, i) => {
    const card = buildCard(f, i)
    grid.appendChild(card)
  })
}

function buildCard(folder, index) {
  const m     = meta[folder.name] || {}
  const color = m.color || COLORS[index % COLORS.length]
  const pinned = m.pinned || false
  const note  = m.note || ''

  const card = document.createElement('div')
  card.className = 'card'
  card.style.animationDelay = `${index * 0.03}s`
  card.dataset.path = folder.path
  card.dataset.name = folder.name

  card.innerHTML = `
    <div class="card-color-bar" style="background:${color}"></div>
    ${pinned ? '<div class="card-pin">📌</div>' : ''}
    <div class="card-body">
      <div class="card-icon">📁</div>
      <div class="card-name" title="${escHtml(folder.name)}">${escHtml(folder.name)}</div>
      <div class="card-info">
        <span>📄 ${folder.files}</span>
        <span>📁 ${folder.folders}</span>
      </div>
      ${note ? `<div class="card-note" title="${escHtml(note)}">💬 ${escHtml(truncate(note, 20))}</div>` : ''}
    </div>
  `

  card.addEventListener('dblclick', () => api.openFolder(folder.path))
  card.addEventListener('click',    () => highlightCard(card))
  card.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtxMenu(folder, card) })

  return card
}

function highlightCard(card) {
  document.querySelectorAll('.card.selected').forEach(c => c.classList.remove('selected'))
  card.classList.add('selected')
}

// ── コンテキストメニュー ───────────────────────────────
async function showCtxMenu(folder, card) {
  const action = await api.showContextMenu(folder.name, folder.path)
  if (!action) return
  switch (action) {
    case 'open':   api.openFolder(folder.path); break
    case 'rename': doRename(folder); break
    case 'pin':    doPin(folder); break
    case 'color':  doColor(folder, card); break
    case 'note':   doNote(folder); break
    case 'delete': doDelete(folder); break
  }
}

// ── 操作 ──────────────────────────────────────────────
async function doRename(folder) {
  const newName = await showModal('名前を変更', folder.name)
  if (!newName || newName === folder.name) return
  try {
    await api.renameFolder(folder.path, newName)
    toast(`「${newName}」に名前を変更しました`)
    await refresh()
  } catch (e) { await api.showConfirm('エラー', e.message) }
}

function doPin(folder) {
  if (!meta[folder.name]) meta[folder.name] = {}
  meta[folder.name].pinned = !meta[folder.name].pinned
  api.saveMeta(meta)
  toast(meta[folder.name].pinned ? '📌 ピン留めしました' : 'ピン留めを解除しました')
  render()
}

function doColor(folder, card) {
  const popup  = document.getElementById('color-popup')
  const swatches = document.getElementById('color-swatches')
  swatches.innerHTML = ''
  COLORS.forEach(c => {
    const sw = document.createElement('div')
    sw.className = 'swatch'
    sw.style.background = c
    sw.addEventListener('click', () => {
      if (!meta[folder.name]) meta[folder.name] = {}
      meta[folder.name].color = c
      api.saveMeta(meta)
      popup.hidden = true
      render()
    })
    swatches.appendChild(sw)
  })
  const rect = card.getBoundingClientRect()
  popup.style.left = `${Math.min(rect.left, window.innerWidth - 230)}px`
  popup.style.top  = `${rect.bottom + 6}px`
  popup.hidden = false
}

async function doNote(folder) {
  const current = meta[folder.name]?.note || ''
  const note = await showModal('メモを編集', current, 'メモを入力…')
  if (note === null) return
  if (!meta[folder.name]) meta[folder.name] = {}
  meta[folder.name].note = note
  api.saveMeta(meta)
  render()
}

async function doDelete(folder) {
  const ok = await api.showConfirm('確認', `「${folder.name}」をゴミ箱に移動しますか？`)
  if (!ok) return
  await api.deleteFolder(folder.path)
  toast(`「${folder.name}」をゴミ箱に移動しました`)
  await refresh()
}

// ── イベントバインド ───────────────────────────────────
function bindEvents() {
  // 検索
  const input = document.getElementById('search-input')
  const clear = document.getElementById('search-clear')
  input.addEventListener('input', () => { searchQ = input.value.toLowerCase(); render() })
  clear.addEventListener('click', () => { input.value = ''; searchQ = ''; render() })

  // 並び替え
  document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      sortKey = btn.dataset.sort
      render()
    })
  })

  // フィルター
  document.getElementById('chk-pinned').addEventListener('change', e => {
    pinOnly = e.target.checked; render()
  })

  // サイドバーボタン
  document.getElementById('btn-add').addEventListener('click', async () => {
    const name = await api.pickAndAddFolder()
    if (name) { toast(`「${name}」を追加しました`); await refresh() }
  })
  document.getElementById('btn-open-hub').addEventListener('click', () => api.openHub())
  document.getElementById('btn-refresh').addEventListener('click', async () => { await refresh(); toast('更新しました') })

  // カラーポップアップ外クリックで閉じる
  document.addEventListener('click', e => {
    const popup = document.getElementById('color-popup')
    if (!popup.hidden && !popup.contains(e.target)) popup.hidden = true
  })

  // モーダルキャンセル
  document.getElementById('modal-cancel').addEventListener('click', () => closeModal(null))
  document.getElementById('modal-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') closeModal(document.getElementById('modal-input').value)
    if (e.key === 'Escape') closeModal(null)
  })
}

// ── モーダル ──────────────────────────────────────────
let _modalResolve = null
function showModal(title, value = '', placeholder = '') {
  return new Promise(resolve => {
    _modalResolve = resolve
    document.getElementById('modal-title').textContent = title
    const inp = document.getElementById('modal-input')
    inp.value = value
    inp.placeholder = placeholder
    document.getElementById('modal-overlay').hidden = false
    document.getElementById('modal-ok').onclick = () => closeModal(inp.value)
    setTimeout(() => { inp.focus(); inp.select() }, 50)
  })
}
function closeModal(val) {
  document.getElementById('modal-overlay').hidden = true
  if (_modalResolve) { _modalResolve(val); _modalResolve = null }
}

// ── トースト ──────────────────────────────────────────
let _toastTimer = null
function toast(msg) {
  const el = document.getElementById('toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(_toastTimer)
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2600)
}

// ── ユーティリティ ────────────────────────────────────
function truncate(str, n) { return str.length > n ? str.slice(0, n - 1) + '…' : str }
function escHtml(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) }
