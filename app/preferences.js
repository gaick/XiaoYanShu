// Settings are a library page. Child tools (model setup, storage, glossary)
// retain their own dialogs, so closing a tool keeps the page underneath.
(() => {
 'use strict'
 function mount({root,st,db,L,profile,transState,btn,I,esc,link,languageBar,photos,notices,importData,persist,invalidate,daily}){
  const heading=(icon,title)=>`<h2>${I(icon,20)}${title}</h2>`
  const toggle=(key,title,on,note='')=>`<label class="pref-row pref-switch">
   <span>${title}${note?`<span class="hint">${note}</span>`:''}</span>
   <input type="checkbox" name="${key}" aria-label="${title}" ${on?'checked':''}>
  </label>`
  const topics=()=>!st.personalize?'已关闭个性化推荐。':profile.length?'近期偏好　'+profile.map(x=>x.tag).join('、'):'阅读、喜欢和收藏会影响推荐顺序。'
  const edition=L.native?(window.XYS_FULL?'全量版':'轻量版'):'网页版'
  const engine=window.XYS_FULL?'标题用 OPUS-MT，摘要和 PDF 正文优先用混元 MT2。':'标题、摘要和 PDF 正文均使用 OPUS-MT。'
  const fallback=window.XYS_FULL?(window.XYS_WINDOWS?'可用 GPU 加速，必要时切换到 CPU 或 OPUS-MT。':'本机 CPU 推理，必要时切换到 OPUS-MT。'):'翻译在本机 CPU 上运行。'
  root.innerHTML=`<div class="prefs">
   <section class="pref-read">
    ${heading('book-open-text','阅读与翻译')}
    <div class="pref-row summaryRow"><span>阅读模式</span>${languageBar()}</div>
    ${L.native?toggle('translate','自动翻译英文标题和摘要',st.translate,engine):'<p class="hint">桌面版支持本地翻译。网页版可离线查词。</p>'}
    ${transState.failure?`<div class="pref-row"><span class="hint">${esc(transState.failure)}</span>${btn('retryTranslate','refresh-cw','重试翻译','','soft')}</div>`:''}
    <div class="pref-row"><span>专业术语<span class="hint">按中文或英文查看词源和候选译法。</span></span><button type="button" class="soft" data-lex>${I('search',16)}查询术语</button></div>
    ${toggle('dark','深色模式',st.theme==='dark')}
   </section>
   <section class="pref-ai">
    ${heading('sparkles','AI 助手')}
    ${L.native&&window.XysModel?`<button type="button" id="xys-entry" data-model-button>${XysModel.icon('link')}<b>模型连接</b><span data-model-state>待配置</span>${I('chevron-right',16)}</button>
    <p class="hint">在 PDF 中按住右键拖选文字，可以提问或重译。发送前能预览原文片段。</p>
    <p class="hint" id="pref-key-state">在「模型连接」中勾选「记住密钥」，重启和更新后可继续使用。</p>`:'<p class="hint">在桌面版连接模型，就能选中 PDF 里的句子提问或重译。</p>'}
    ${toggle('chatHistory','保存 AI 对话到本机',st.chatHistory!==false,'在左侧「AI 对话」按论文查看或删除记录。关闭后不再保存新对话，已有记录会保留。')}
    <p class="hint pref-error" role="status" hidden></p>
    <p class="hint">对话不随文库备份导出。清理临时缓存会保留对话。</p>
   </section>
   <section class="pref-discovery">
    ${heading('compass','发现与推荐')}
    ${toggle('personalize','根据我的阅读和反馈推荐',st.personalize,'<span id="pref-topics">'+esc(topics())+'</span>')}
    ${toggle('endless','滚动到底部时自动加载下一批',st.endless)}
    ${toggle('auto','每天自动更新论文',st.auto,'使用期间每天联网一次，向 OpenAlex 或 Crossref 提交所选主题的检索词。')}
    <div class="pref-row row">${btn('topics','settings-2','管理主题','','soft')}${btn('hidden','eye-off','已隐藏 '+st.hidden.length,'','soft')}</div>
   </section>
   <section class="pref-files">
    ${heading('layers-3','存储与备份')}
    <button type="button" class="storage-entry" data-act="storage">${I('inbox',17)}<b>存储管理</b><span>查看占用与清理缓存</span>${I('chevron-right',16)}</button>
    <p class="hint">本机文库 ${db.size} 篇${st.sync?' · 上次更新 '+esc(st.sync):''}</p>
    ${toggle('record','在本机保留阅读记录',st.record)}
    <div class="pref-row row">${btn('backup','download','导出备份','','soft')}${btn('import','file-down','合并备份','','soft')}<input id="fileImport" type="file" accept=".json" hidden></div>
    <p class="hint">导入会合并收藏、喜欢、期刊与新记录。备份不含 PDF 原件、逐页译文或完整的摘要译文。</p>
   </section>
   <section class="pref-about">
    <div class="info"><img src="logo.svg" width="31" height="31" alt=""><h2>小研书 0.11.1 · ${edition}</h2></div>
    ${L.native&&window.XysUpdates?'<section id="xys-version"></section>':''}
   </section>
   <section class="pref-help">
    ${heading('circle-help','帮助与说明')}
    <details><summary>快捷键和阅读说明</summary>
     <p>按 / 搜索，按 Esc 关闭弹窗。论文详情中按 ← → 切换论文，按 S 收藏。</p>
     <p>中文导读依据公开摘要或题名整理。封面是主题配图或示意图，来源见「来源与引文」。被引次数为收录时的快照，开放入口与版本可能变化。</p>
    </details>
    <details><summary>本地数据与联网范围</summary>
     <p>收藏、阅读记录、期刊指标和推荐偏好按设备保存。自动续页会用当前主题查找下一批论文。新主题只保存后，需要点「更新」获取论文。</p>
     <p>更新和检索会向 OpenAlex 或 Crossref 发送检索词，包括自定义主题。查找开放 PDF 可能向 OpenAlex 和 Europe PMC 提交 DOI，并访问原文网站。</p>
     <p>本地翻译不上传文件。使用「问 AI」或「按原文重译」时，选句、问题和预览中的原文片段会发送到已配置的模型服务。</p>
     ${L.native?`<p>${window.XYS_WINDOWS?'翻译模型和组件已内置，首次使用在本机解压。':''}${fallback}两版分别保留译文，可离线翻译本地 PDF。</p>`:''}
    </details>
    <details><summary>组件来源与许可</summary>
     <p class="hint">本地翻译基于小 Git 书的 CTranslate2 与 SentencePiece 实现。Argos 英中包 1.9 使用 OPUS-MT 模型（Jörg Tiedemann、Santhosh Thottingal，2020），${link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0')}。相似论文匹配采用 implicit 的 BM25 算法，结合 LinUCB 和 MMR 做个性化推荐。推荐排序改编自 ${link('https://github.com/duanju9/XiaoGitPlus','小 Git 书')}，模型连接也参考了它的设置方式。图标来自 Lucide。内含 ${Object.keys(photos).length} 张署名图片和 88 款原创示意图，来源和许可见各论文详情。</p>
     <pre>${esc(notices)}</pre>
    </details>
   </section>
  </div>`
  if(L.native){window.XysModel?.paint();window.XysUpdates?.mount()}
  root.querySelector('#fileImport').onchange=importData
  const warning=root.querySelector('.pref-error')
  for(const input of root.querySelectorAll('.pref-switch input'))input.onchange=async()=>{
   const key=input.name,on=input.checked
   if(key==='dark'){
    st.theme=on?'dark':'light'
    document.documentElement.dataset.theme=st.theme
   }else st[key]=on
   persist()
   if(key==='chatHistory'){
    input.disabled=true
    warning.hidden=true
    try{await window.XysChats.setEnabled(on)}
    catch{
     input.checked=st.chatHistory=!on
     persist()
     warning.textContent='未能更新对话设置，请重试。'
     warning.hidden=false
    }finally{input.disabled=false}
   }
   if(key==='translate')L.setEnabled(on)
   if(key==='personalize'||key==='endless')invalidate()
   if(key==='personalize')root.querySelector('#pref-topics').textContent=topics()
   if(key==='auto'&&on)setTimeout(daily,200)
  }
 }
 window.XysPreferences=Object.freeze({mount})
})()
