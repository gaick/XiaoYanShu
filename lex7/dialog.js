if(typeof document!=='undefined'){
(()=>{
  if(typeof document.addEventListener!=='function')return;
  let modal;
  document.addEventListener('click',event=>{
    const trigger=event.target.closest?.('[data-lex]');
    if(!trigger)return;
    event.preventDefault();
    if(!modal)modal=build();
    if(!modal.open)modal.showModal();
    const search=modal.querySelector('input');
    search.focus();
    search.select();
  });
  function build(){
    const rows=__LEX_DATA__;
    const sources=__LEX_SOURCES__;
    const lookup=new Map(sources.map(s=>[s.id,s]));
    const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[-‐‑–—\s_]+/g,' ').trim();
    const index=rows.map(r=>[r,[r[0],r[1],r[6]].map(norm)]);
    const autoCount=rows.reduce((n,r)=>n+r[4],0);
    const style=document.createElement('style');
    style.textContent=`
#lex7{--lx:var(--teal,#087f73);--lxtext:var(--secondary,#586b71);--lxfade:var(--soft,#f1f5f5);--lxline:var(--line,#dee8e7);margin:auto;padding:0;box-sizing:border-box;overflow:hidden;max-width:none;max-height:none;width:min(785px,calc(100vw - 24px));height:min(694px,88dvh);color:var(--ink,#192a30);background:var(--panel,#fff);font:14px/1.52 'Segoe UI','Microsoft YaHei UI',sans-serif;text-align:left;border:0;border-radius:18px;box-shadow:0 16px 88px #0a242e3b;user-select:text}
#lex7[open]{display:flex;flex-direction:column}
#lex7 [hidden]{display:none!important}
#lex7::backdrop{background:#0a202957;backdrop-filter:blur(3px)}
#lex7 button,#lex7 input,#lex7 select{margin:0;box-sizing:border-box;font:inherit;color:inherit;border:1px solid var(--lxline);border-radius:9px;min-width:0;background:var(--panel,#fff);outline-offset:1px}
#lex7 button{cursor:pointer;font-size:13px;display:inline-flex;align-items:center;justify-content:center;padding:0 10px;height:30px;white-space:nowrap}
#lex7 button:hover,#lex7 button[aria-pressed=true]{color:var(--lx);background:var(--active,#e1f4f0)}
#lex7 :is(button,input,select,summary):focus-visible{outline:2px solid var(--lx)}
#lex7 .lex7top,#lex7 .lex7bottom{flex-shrink:0;padding:18px 24px 12px}
#lex7 .lex7bar,#lex7 .lex7bottom{display:flex;align-items:center;justify-content:space-between;gap:10px}
#lex7 .lex7bar>strong{font-size:19px;font-weight:650}
#lex7 [data-close]{border:none;font:23px/1 Arial;width:30px;color:var(--lxtext)}
#lex7 .lex7search{margin:16px 0 10px}
#lex7 input,#lex7 select{padding:0 12px;height:40px}
#lex7 input{flex:1;background:var(--lxfade)}
#lex7 select{width:124px;cursor:pointer}
#lex7 .lex7info,#lex7 .lex7bottom{font-size:12px;color:var(--lxtext)}
#lex7 .lex7info button{font-size:12px;height:26px}
#lex7 .lex7list{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;border-block:1px solid var(--lxline);scrollbar-width:thin;overflow-wrap:anywhere}
#lex7 .lex7row{padding:13px 24px}
#lex7 .lex7row+.lex7row,#lex7 .lex7source+.lex7source{border-top:1px solid var(--lxline)}
#lex7 .lex7row:hover{background:var(--bg,#f9fbfb)}
#lex7 summary{display:grid;grid-template-columns:1.2fr 1fr 74px 60px 18px;gap:12px;align-items:center;list-style:none;cursor:pointer}
#lex7 summary strong{font-weight:600}
#lex7 summary::after{content:'›';justify-self:center;font:20px Arial;color:var(--lxtext)}
#lex7 details[open] summary::after{transform:rotate(90deg)}
#lex7 .lex7domain,#lex7 .lex7mark{justify-self:start;color:var(--lxtext);font-size:12px}
#lex7 .lex7mark{border-radius:6px;text-align:center;min-width:54px;background:var(--lxfade);padding:3px 6px}
#lex7 .lex7auto{color:var(--lx);background:var(--active,#e1f4f0);font-weight:600}
#lex7 .lex7source{padding:12px 0;font-size:13px;line-height:1.75;color:var(--lxtext)}
#lex7 .lex7source strong{display:block;color:var(--ink,#192a30)}
#lex7 .lex7source div{color:var(--lx);font-size:12px}
#lex7 .lex7row .lex7source{margin-top:10px;background:var(--lxfade);border-radius:8px;padding:10px 14px}
#lex7 .lex7credits{padding:4px 24px}
#lex7 .lex7blank{padding:34px 10px;text-align:center;color:var(--lxtext)}
#lex7 .lex7bottom{padding-block:12px}
#lex7 .lex7bottom button{color:var(--lx);border:none;padding:0 4px}
@media(max-width:650px){
#lex7 .lex7top,#lex7 .lex7row,#lex7 .lex7bottom,#lex7 .lex7credits{padding-inline:14px}
#lex7 select{width:100px;padding-inline:5px}
#lex7 summary{grid-template-columns:minmax(0,1fr) auto 18px;gap:4px 6px}
#lex7 summary>strong,#lex7 summary>span{grid-column:1}
#lex7 summary .lex7domain{grid-column:2;grid-row:1}
#lex7 summary .lex7mark{grid-column:2;grid-row:2}
#lex7 summary::after{grid-column:3;grid-row:1/3}
}
`;
    document.head.appendChild(style);
    const d=document.createElement('dialog');
    d.id='lex7';
    d.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!e.isComposing){
        e.preventDefault();
        e.stopPropagation();
        d.close();
      }
    });
    d.setAttribute('aria-labelledby','lex7title');
    d.innerHTML=`
      <div class="lex7top">
        <div class="lex7bar"><strong id="lex7title">专业术语库</strong><button type="button" data-close aria-label="关闭术语库">×</button></div>
        <div class="lex7bar lex7search"><input type="search" id="lex7q" placeholder="搜索中文或英文术语" aria-label="搜索中文或英文术语" autocomplete="off" autofocus><select id="lex7field" aria-label="学科领域"><option value="">全部领域</option></select></div>
        <div class="lex7bar lex7info"><span role="status"></span><button type="button" data-auto aria-pressed="false">仅看自动术语</button></div>
      </div>
      <div class="lex7list" aria-label="查询结果"></div>
      <div class="lex7list lex7credits" hidden></div>
      <div class="lex7bottom"><span>自动术语依上下文参与翻译，点击词条查看来源。</span><button type="button" data-credits>来源与许可</button></div>`;
    const $=sel=>d.querySelector(sel);
    const q=$('input'),field=$('select'),list=$('.lex7list'),credits=$('.lex7credits'),toggle=$('[data-auto]'),status=$('[role=status]'),show=$('[data-credits]');
    function add(parent,tag,text,css=''){
      const el=document.createElement(tag);
      el.className=css;
      el.textContent=text;
      parent.appendChild(el);
      return el;
    }
    for(const name of ['水文地质','水文学','地质学','计算机','人工智能','研究通用'])if(rows.some(r=>r[2]===name))field.add(new Option(name,name));
    function source(parent,id,other=''){
      const s=lookup.get(id);
      const box=add(parent,'div','','lex7source');
      add(box,'strong',(other?'另译「'+other+'」 · ':'')+s.title);
      if(s.url)add(box,'div',s.url);
      add(box,'span',s.note+' 许可为 '+s.license+'。');
      add(box,'div',s.licenseUrl);
    }
    sources.forEach(s=>source(credits,s.id));
    function setCredits(on){
      list.hidden=on;credits.hidden=!on;
      show.textContent=on?'返回词条':'来源与许可';
      if(on)credits.scrollTop=0;
    }
    function render(){
      setCredits(false);
      const needle=norm(q.value),only=toggle.getAttribute('aria-pressed')==='true';
      const groups=[[],[],[]];
      let matches=0;
      for(const [r,keys] of index){
        if((only&&!r[4])||(field.value&&r[2]!==field.value))continue;
        const rank=!needle||keys.includes(needle)?0:keys.some(k=>k.startsWith(needle))?1:keys.some(k=>k.includes(needle))?2:-1;
        if(rank<0)continue;
        matches++;
        if(groups[rank].length<60)groups[rank].push(r);
      }
      status.textContent=(!needle&&!field.value&&!only?'共 '+matches+' 条，自动 '+autoCount+' 条':'匹配 '+matches+' 条')+(matches>60?' · 前 60 条':'');
      const frag=document.createDocumentFragment();
      if(!matches)add(frag,'div','未找到术语，请缩短关键词或更换领域。','lex7blank');
      for(const [en,zh,domain,id,auto,also,other] of groups.flat().slice(0,60)){
        const row=add(frag,'details','','lex7row');
        const summary=add(row,'summary','');
        add(summary,'strong',en);
        add(summary,'span',zh);
        add(summary,'span',domain,'lex7domain');
        add(summary,'span',auto?'自动':'仅查询',auto?'lex7mark lex7auto':'lex7mark');
        row.addEventListener('toggle',()=>{
          if(row.open&&row.childElementCount===1){
            source(row,id);
            if(also)source(row,also,other);
          }
        });
      }
      list.replaceChildren(frag);list.scrollTop=0;
    }
    show.onclick=()=>setCredits(credits.hidden);
    toggle.onclick=()=>{toggle.setAttribute('aria-pressed',String(toggle.getAttribute('aria-pressed')!=='true'));render()};
    q.oninput=field.onchange=render;
    $('[data-close]').onclick=()=>d.close();
    d.addEventListener('keydown',e=>e.stopPropagation());
    d.addEventListener('click',e=>{
      e.stopPropagation();
      if(e.target!==d)return;
      const b=d.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close();
    });
    d.addEventListener('close',()=>setCredits(false));
    render();
    document.body.appendChild(d);
    return d;
  }
})();
}
