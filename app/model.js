// Only the desktop host can store or restore credentials. Never fill the password field.
(() => {
'use strict'
const host=window.chrome?.webview
// Fixed destinations are checked again by the shared native Python client.
const presets={
 deepseek:{label:'DeepSeek',endpoint:'https://api.deepseek.com',model:'deepseek-flash',protocol:'DeepSeek · Chat Completions'},
 openai:{label:'GPT',endpoint:'https://api.openai.com/v1',model:'gpt-6-luna',protocol:'OpenAI · Responses'},
 anthropic:{label:'Claude',endpoint:'https://api.anthropic.com/v1',model:'claude-haiku-5-5',protocol:'Anthropic · Messages'},
 gemini:{label:'Gemini',endpoint:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-3.5-flash-lite',protocol:'Google AI Studio · generateContent'},
 custom:{label:'自定义',endpoint:'',model:'',protocol:'OpenAI 兼容 · Chat Completions'}
}
const defaults={provider:'deepseek',baseUrl:presets.deepseek.endpoint,model:presets.deepseek.model,configured:false}
const pending=new Map()
let serial=0, revision=0, target=null, picker=null
function rpc(type,props={},ms=12000){
 return new Promise((resolve,reject)=>{
  if(!host?.postMessage)return reject(Error('模型连接需要 Windows 或 Linux 桌面版。'))
  const id='model-'+Date.now()+'-'+ ++serial
  const timer=setTimeout(()=>{
   pending.delete(id)
   reject(Error('请求超时，请检查网络或模型服务。'))
  },ms)
  pending.set(id,m=>{
   clearTimeout(timer)
   pending.delete(id)
   if(m.ok)resolve(m)
   else reject(Error(String(m.error||'模型服务暂时不可用。').slice(0,240)))
  })
  try{host.postMessage({type,id,...props})}
  catch(err){clearTimeout(timer);pending.delete(id);reject(err)}
 })
}
host?.addEventListener('message',e=>pending.get(e.data?.id)?.(e.data))
function notify(data){
 const {baseUrl,model,configured}=data
 const provider=Object.hasOwn(presets,data.provider)?data.provider:
  (baseUrl&&baseUrl!==defaults.baseUrl?'custom':'deepseek')
 target=Object.freeze({provider,baseUrl:baseUrl||defaults.baseUrl,model:model||defaults.model,configured:!!configured,
  remembered:!!data.remembered,hasSaved:!!(data.hasSaved||data.remembered),vaultWarning:typeof data.vaultWarning==='string'?data.vaultWarning:''})
 for(const button of document.querySelectorAll('[data-model-button]')){
  button.dataset.ready=String(target.configured)
  const status=button.querySelector('[data-model-state]')
  if(status)status.textContent=target.configured?target.model:target.vaultWarning?'检查密钥':'待配置'
  button.dataset.remembered=String(target.remembered)
  button.title=target.configured?'模型连接 · '+presets[provider].label+' · '+target.model:'设置模型连接'
 }
 const detail=document.getElementById('pref-key-state')
 if(detail)detail.textContent=target.vaultWarning||(target.remembered?'已在本机记住密钥。可在「模型连接」中移除。':target.configured?'当前连接仅本次有效。可在「模型连接」中勾选「记住密钥」。':'在「模型连接」中勾选「记住密钥」，重启和更新后可继续使用。')
 window.dispatchEvent(new CustomEvent('xys-model-update',{detail:target}))
 return target
}
async function refresh(type='modelStatus',props={}){
 const seq=++revision
 const result=await rpc(type,props,type==='modelSave'?90000:35000)
 return seq===revision?notify(result):target
}
function paint(){
 if(target)notify(target)
 refresh().catch(()=>{})
}
const glyphs={
 model:'<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h8m-8 4h5"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/>',
 translate:'<path d="M2 5h12M8 2v3m3 0c-1 6-4 9-9 11m2-8c1 3 3 5 6 7m2 6 5-12 5 12m-8-4h6"/>',
 send:'<path d="m3 3 18 9-18 9 3-9-3-9Zm3 9h15"/>',
 link:'<path d="M7 6v5a5 5 0 0 0 10 0V6M5 6h14M9 6V2m6 4V2m-3 14v6"/>'
}
const icon=name=>'<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">'+glyphs[name]+'</svg>'
async function open(){
 if(picker?.open)return
 const box=picker=document.createElement('dialog')
 box.id='xys-model'
 box.className='xai'
 box.setAttribute('data-xys-tool','')
 box.setAttribute('aria-labelledby','xys-model-title')
 box.innerHTML=`
 <div class="xai-head">
  <span class="xai-logo">${icon('link')}</span>
  <h2 id="xys-model-title">模型连接</h2><span class="xai-tag" id="xys-state">读取中</span>
  <button type="button" class="xai-icon" id="xys-done" aria-label="关闭">${icon('close')}</button>
 </div>
 <div class="xai-fields">
  <p>用于 PDF 选句提问、重译和追问。本机翻译无需配置。</p>
  <div class="xai-providers" role="group" aria-label="模型服务商">
   ${Object.entries(presets).map(([id,p])=>`<button data-provider="${id}" aria-pressed="false" title="${p.protocol}">${p.label}</button>`).join('')}
  </div>
  <p class="xai-sub" id="xys-protocol"></p>
  <div id="xys-custom" hidden>
   <label>API 地址
    <input id="xys-base" type="url" autocomplete="off" maxlength="512" spellcheck="false" placeholder="https://api.example.com/v1">
   </label>
   <p class="xai-sub">仅接受可信的公网 HTTPS 地址。自动补全 /chat/completions。</p>
  </div>
  <label>模型名称 <small>可改为账号支持的模型 ID</small><input id="xys-model-name" spellcheck="false" autocomplete="off" maxlength="160"></label>
  <label>API Key<input id="xys-key" type="password" spellcheck="false" autocomplete="new-password" maxlength="4096" placeholder="粘贴 API Key"></label>
  <div class="xai-host" id="xys-dest"></div>
  <label class="xai-remember">
   <input id="xys-remember" type="checkbox" autocomplete="off" aria-describedby="xys-vault-note">
   <span>记住密钥<small id="xys-vault-note"></small></span>
  </label>
  <p class="xai-sub">「测试连接」会应用当前设置并发送一条不含论文的请求，可能计费。</p>
  <div role="status" class="xai-msg" id="xys-config-note"></div>
 </div>
 <div class="xai-foot">
  <button id="xys-remove" class="xai-danger" hidden>移除密钥</button>
  <button id="xys-test">测试连接</button><button id="xys-save" class="xai-primary">本次使用</button>
 </div>`
 document.body.append(box)
 const get=id=>box.querySelector('#xys-'+id)
 const base=get('base'),name=get('model-name'),key=get('key'),save=get('save'),test=get('test'),remove=get('remove'),note=get('config-note')
 const selectors=[...box.querySelectorAll('[data-provider]')]
 const remember=get('remember')
 const protection=window.XYS_WINDOWS?'使用 Windows 当前账户加密，保存在本机。':'加密保存到当前用户的系统钥匙串。'
 let current=null, busy=false, provider=defaults.provider
 function message(s,bad=false){note.textContent=s;note.classList.toggle('xai-error',bad)}
 function select(id){
  provider=id
  const preset=presets[id]
  const previous=current?.provider===id?current:null
  for(const b of selectors)b.setAttribute('aria-pressed',String(b.dataset.provider===id))
  get('protocol').textContent=preset.protocol
  get('custom').hidden=id!=='custom'
  base.value=preset.endpoint||previous?.baseUrl||''
  name.value=previous?.model||preset.model
  name.placeholder=preset.model||'填写服务商提供的模型名称'
  key.value=''
  remember.checked=!!previous?.remembered
 }
 function sync(){
  const endpoint=presets[provider].endpoint||base.value.trim()
  let valid=false
  try{
   const u=new URL(endpoint)
   valid=u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&
    /^[a-z\d.-]+\.[a-z][a-z\d-]*$/i.test(u.hostname)&&!/\.(local|localhost|internal|lan|home\.arpa)$/i.test(u.hostname)
   get('dest').textContent=valid?'密钥将发送至 '+u.host:'请填写可信的 HTTPS 接口地址'
  }catch{get('dest').textContent=endpoint?'请检查接口地址':'填写地址后可核对密钥的接收方'}
  const same=!!current?.configured&&current.provider===provider&&current.baseUrl===endpoint&&current.model===name.value.trim()
  const changed=same&&remember.checked!==!!current.remembered
  const dirty=!!key.value.trim()||changed||current?.configured&&!same
  const saved=!!current?.hasSaved
  get('state').textContent=busy?'处理中':dirty?'未保存':same?(current.remembered?'已记住':'仅本次'):'待配置'
  get('state').dataset.ready=String(same&&!dirty)
  for(const field of [base,name,key,remember,remove,...selectors])field.disabled=busy
  get('vault-note').textContent=remember.checked?
   protection+(saved&&(!same||key.value.trim())?'保存后将替换原来的连接。':'重启或更新后自动恢复。'):
   saved?'应用后会移除已保存的密钥，当前连接仅本次有效。':'勾选后在本机加密保存，重启或更新后自动恢复。'
  save.textContent=remember.checked?(same&&current.remembered&&!key.value.trim()?'已记住':'保存并使用'):saved?'改为仅本次':'本次使用'
  save.disabled=busy||!valid||!name.value.trim()||(!key.value.trim()&&!changed)
  test.disabled=busy||!valid||!name.value.trim()||(!same&&!key.value.trim())
  key.placeholder=same?'密钥已设置，输入新密钥可更换':'粘贴 '+(provider==='custom'?'服务商':presets[provider].label)+' 的 API Key'
  remove.hidden=!(same||(!current?.configured&&saved))
  remove.title=saved?'断开当前连接，并移除本机保存的密钥':'断开当前连接并清除本次密钥'
  test.title='按当前设置保存连接，然后测试。'
 }
 function fill(info){
  current=info
  select(info.provider)
  if(info.vaultWarning)message(info.vaultWarning,true)
 }
 async function run(action){
  if(busy)return
  busy=true; sync();message('')
  try{
   if(action==='load')fill(await refresh()||defaults)
   else if(action==='clear'){fill(await refresh('modelClear'));message('已移除密钥。')}
   else{
    if(key.value.trim()||remember.checked!==!!current?.remembered){
     const optIn=remember.checked
     const props={provider,baseUrl:presets[provider].endpoint||base.value.trim(),model:name.value.trim(),remember:optIn}
     if(key.value.trim())props.apiKey=key.value.trim()
     const result=await refresh('modelSave',props)
     fill(result)
     if(result.vaultWarning||result.remembered!==optIn){
      message(result.vaultWarning||'未能应用密钥保存设置，请检查后重试。',true)
      return
     }
    }
    if(!box.open)return
    if(action==='test'){
     message('正在测试连接…')
     await rpc('modelTest',{provider,baseUrl:current.baseUrl,model:current.model},50000)
     message(current.remembered?'测试成功，密钥已在本机加密保存。':'测试成功，当前连接仅本次有效。')
    }else box.close()
   }
  }catch(e){if(!current)fill(defaults);message(e.message,true)}
  finally{busy=false;sync()}
 }
 for(const b of selectors)b.onclick=()=>{
  if(busy||provider===b.dataset.provider)return
  select(b.dataset.provider)
  message('')
  sync()
 }
 base.addEventListener('input',()=>{key.value='';remember.checked=false})
 get('done').onclick=()=>box.close()
 box.onclose=()=>{key.value='';box.remove();if(picker===box)picker=null}
 box.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&e.target===key){e.preventDefault();if(!save.disabled)save.click()}})
 box.oninput=()=>{message('');sync()}
 save.onclick=()=>run('save')
 remove.onclick=()=>run('clear')
 test.onclick=()=>run('test')
 box.showModal()
 await run('load')
 if(box.open&&!current?.configured)key.focus({preventScroll:true})
}
document.addEventListener('click',e=>{
 if(e.target.closest('[data-model-button]'))open()
})
window.addEventListener('focus',()=>{if(document.querySelector('[data-model-button]')&&!picker?.open)paint()})
window.XysModel=Object.freeze({
 paint,open,icon,refresh:()=>refresh(),get current(){return target},
 chat:({provider,baseUrl,model},system,prompt)=>rpc('modelChat',{provider,baseUrl,model,system,prompt},145000)
})
})()
