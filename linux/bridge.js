/* 小研书 — WebView-compatible transport for the Linux desktop browser. */
(() => {
  'use strict'
  const reader = location.pathname.startsWith('/pdf/')
  const auth = location.hash.slice(1).split('.')
  // The launch capability never travels in an HTTP URL or Referer header.
  if (location.hash) history.replaceState(null, '', location.pathname)
  const tab = {
    get(key) { try { return sessionStorage.getItem('xys.' + key) || '' } catch { return '' } },
    set(key, value) { try { sessionStorage.setItem('xys.' + key, value) } catch {} }
  }
  const token = auth[0] || tab.get('token')
  const doc = reader ? (auth[1] || tab.get('doc')) : ''
  const events = new EventTarget()
  let ended = false, heartbeat, name = '论文.pdf'
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('XysLinux') : null
  const active = new Map()
  let busy = false

  function priority() {
    if (!reader || !channel) return
    const translating = !ended && document.getElementById('progress')?.textContent.startsWith('翻译中')
    channel.postMessage({doc, translating})
  }
  function notify() {
    for (const [key, last] of active) if (Date.now() - last > 95000) active.delete(key)
    if (busy !== !!active.size) {
      busy = !!active.size
      window.dispatchEvent(new CustomEvent('pdf-priority', {detail: {busy}}))
    }
  }
  if (!reader && channel) channel.onmessage = ({data}) => {
    if (!data?.doc) return
    if (data.translating) active.set(data.doc, Date.now())
    else active.delete(data.doc)
    notify()
  }

  function showClosed(message) {
    ended = true
    clearInterval(heartbeat)
    priority()
    document.title = '小研书'
    const notice = document.createElement('section')
    notice.style.cssText = 'margin:15vh auto;max-width:420px;padding:28px;line-height:1.8;font:16px/1.8 sans-serif;color:#21514e'
    const title = document.createElement('h2')
    title.textContent = '小研书'
    notice.append(title, message)
    // Previous work may still finish in the page. Keep its DOM intact but
    // inaccessible, including any reader dialog in the top layer.
    for (const d of document.querySelectorAll('dialog[open]')) d.close()
    for (const child of document.body.children) child.style.display = 'none'
    document.body.append(notice)
  }

  async function request(path, data, file) {
    const headers = {'X-XYS-Token': token, 'Content-Type': file ? 'application/pdf' : 'application/json'}
    if (file) {
      headers['X-XYS-Name'] = encodeURIComponent(file.name.slice(0, 180))
      if (data.paper) headers['X-XYS-Paper'] = encodeURIComponent(JSON.stringify(data.paper))
    }
    return fetch(path, {
      method: 'POST', mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
      headers, body: file || JSON.stringify(data)
    })
  }
  async function rpc(message, file) {
    const response = await request(file ? '/upload' : '/rpc', message, file)
    const result = await response.json()
    if (!result.ok) throw Object.assign(Error(result.error || '本机服务不可用。'), {status: result.status})
    return result
  }

  function choose() {
    return new Promise(resolve => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'application/pdf,.pdf'
      input.onchange = () => resolve(input.files[0])
      input.oncancel = () => resolve(null)
      input.click()
    })
  }
  function fallback(url) {
    // The user can fetch an unsupported URL in a normal browser tab. Never
    // forward the local session key, authorization headers or source document.
    let source
    try { source = new URL(url) } catch { return }
    if (source.protocol !== 'https:' || source.username || source.password) return
    const d = document.createElement('dialog')
    d.style.cssText = 'max-width:min(440px,90vw);padding:24px;line-height:1.8;border-radius:16px'
    const p = document.createElement('p')
    p.textContent = '无法直接载入 PDF。可在 ' + source.hostname + ' 下载有权阅读的文件，再从侧栏选择「打开 PDF」。'
    const link = document.createElement('a')
    link.href = source.href
    link.textContent = '访问论文来源'
    link.rel = 'noreferrer noopener'
    link.target = '_blank'
    link.className = 'primary'
    const close = document.createElement('button')
    close.textContent = '关闭'
    close.className = 'soft'
    close.style.margin = '16px 0 0 10px'
    close.onclick = () => d.close()
    d.onclose = () => d.remove()
    d.append(p, link, close)
    document.body.append(d)
    d.showModal()
  }
  function blank() {
    const w = window.open('about:blank', '_blank')
    if (w) {
      w.opener = null
      w.document.title = '小研书 · 正在打开 PDF'
      w.document.body.textContent = '正在打开 PDF…'
    }
    return w
  }
  // Reserve one tab while the click still carries user activation. Keep it
  // through all legal OA alternatives instead of opening one tab per failure.
  function pdfSession(paper) {
    const {title, doi, startPage, expectedHash} = paper || {}
    const target = blank()
    let loaded = false
    return {
      async read(url) {
        if (ended || target?.closed) return {ok: true, cancelled: true}
        if (target) target.document.body.textContent = '正在打开公开版本 · ' + new URL(url).hostname
        const {doc: key} = await rpc({type: 'pdf', url, paper: {title, doi, startPage, expectedHash}})
        if (ended || target?.closed) return {ok: true, cancelled: true}
        const path = '/pdf/#' + token + '.' + key
        if (target) target.location.replace(path)
        else location.assign(path)
        loaded = true
        return {ok: true}
      },
      finish() { if (!loaded) target?.close() }
    }
  }
  async function openPDF(message) {
    const file = message.url ? null : await choose()
    if (!file && !message.url) return {ok: true, cancelled: true}
    if (file && (!file.size || file.size > 128 * 1024 * 1024)) throw Error('请选择 128 MB 以内的 PDF。')
    const target = blank()
    try {
      const {doc: key} = await rpc(message, file)
      const path = '/pdf/#' + token + '.' + key
      if (target) target.location.replace(path)
      else location.assign(path)
      return {ok: true}
    } catch (e) {
      target?.close()
      if (message.url) fallback(message.url)
      throw e
    }
  }
  // PDF.js receives the two private assets as authenticated POST responses.
  // All of its worker, font, CMap and Wasm URLs remain relative to /pdf/.
  if (reader) window.XysDocument = async kind => {
    const response = await request('/document', {doc, kind})
    if (kind === 'json' && response.ok) name = (await response.clone().json()).name
    return response
  }
  async function original() {
    const target = blank()
    try {
      const response = await window.XysDocument('pdf')
      if (!response.ok) throw Error('原文件已过期，请重新打开。')
      const url = URL.createObjectURL(await response.blob())
      if (target) target.location.replace(url)
      else {
        const a = document.createElement('a')
        a.href = url
        a.download = name
        a.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      return {ok: true}
    } catch (error) { target?.close(); throw error }
  }

  async function dispatch(message) {
    if (ended) throw Error('小研书已退出。')
    switch (message.type) {
      case 'storageStatus': case 'storageClear':
      case 'updateStatus': case 'updateCheck': case 'updateDownload': case 'updateInstall': case 'updateCancel':
        if (!reader) return rpc(message)
        break
      case 'modelStatus': case 'modelSave': case 'modelClear': case 'modelTest': case 'modelChat':
      case 'fetch': case 'translate': return rpc(message)
      case 'pdf': if (!reader) return openPDF(message); break
      case 'layout': if (reader) return rpc({...message, doc}); break
      case 'original': if (reader) return original(); break
    }
    throw Error('无效操作。')
  }
  function postMessage(message) {
    const {id, type} = message
    dispatch(message).catch(e => ({ok: false, status: e.status, error: e.message})).then(result => {
      if (ended) return
      events.dispatchEvent(new MessageEvent('message', {data: {...result, id, type}}))
    })
  }
  function quitButton() {
    const button = document.createElement('button')
    button.className = 'railitem'
    button.id = 'xys-exit'
    button.title = '退出小研书并停止本机服务'
    button.setAttribute('aria-label', button.title)
    button.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v10M6 5a9 9 0 1 0 12 0"/></svg><span>退出小研书</span>'
    button.onclick = async () => {
      if (!confirm('退出小研书并停止所有阅读窗口的本机翻译？已缓存的译文会保留。')) return
      try {
        await rpc({type: 'quit'})
        tab.set('token', '')
        showClosed('已停止本机服务，可以关闭此标签页。')
      } catch { showClosed('无法连接本机服务，请重新启动小研书。') }
    }
    document.getElementById('rail').append(button)
  }

  async function start() {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token) || (reader && !/^[A-Za-z0-9_-]{32}$/.test(doc))) {
      return showClosed('此页面缺少启动凭据。请通过小研书启动程序打开。')
    }
    const info = await rpc({type: 'hello', doc})
    tab.set('token', token)
    if (reader) tab.set('doc', doc)
    window.XYS_FULL = !!info.full
    if (!reader) {
      window.XysPdfSession = pdfSession
      if (Array.isArray(info.pdfHosts)) window.XysPdfHosts = new Set(info.pdfHosts)
    }
    window.chrome ||= {}
    window.chrome.webview = Object.freeze({
      postMessage, addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events)
    })
    for (const src of document.querySelectorAll('script[type="text/x-xys"]')) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script')
        if (src.dataset.module) script.type = 'module'
        script.src = src.src
        script.onload = resolve
        script.onerror = () => reject(Error('阅读器资源载入失败，请检查软件包完整性。'))
        src.replaceWith(script)
      })
    }
    if (reader) {
      new MutationObserver(priority).observe(document.getElementById('progress'), {childList: true})
      window.addEventListener('pagehide', () => channel?.postMessage({doc, translating: false}))
    } else quitButton()
    let failures = 0
    heartbeat = setInterval(async () => {
      priority()
      notify()
      try { await rpc({type: 'ping', doc}); failures = 0 }
      catch { if (++failures >= 2) showClosed('本机服务已结束，请重新启动小研书。') }
    }, 20000)
  }
  document.addEventListener('DOMContentLoaded', () => {
    start().catch(e => showClosed(e.message || '请重新启动小研书。'))
  }, {once: true})
})()
