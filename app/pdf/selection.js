// The English page is a canvas. PDFium supplies each line's actual glyph
// origins; on the right we measure the fitted DOM text after justification.
// The selections below use Unicode code points in reading order throughout.
;(() => {
 'use strict'
 let active
 const clamp=(n,max)=>Math.max(0,Math.min(n,max))
 const dist=(v,lo,hi)=>Math.max(lo-v,0,v-hi)

 function englishRows(b,chars){
  // Large layouts can omit the optional geometry to stay below the IPC limit.
  let measure
  const allWidth=b.lines.reduce((sum,r)=>sum+r[2],0)
  let width=0,previous=0
  const starts=b.lineStarts||b.lines.map(([, ,w])=>{
   const i=previous
   width+=w
   previous=Math.round(chars.length*width/allWidth)
   return i
  })
  return b.lines.map(([left,y,w,h],i)=>{
   const start=starts[i]
   let end=starts[i+1]??chars.length
   while(end>start&&chars[end-1]===' ')end--
   const xs=[]
   const packed=b.glyphs?.[i]&&atob(b.glyphs[i])
   if(packed&&packed.length===(end-start)*2){
    for(let j=0;j<packed.length;j+=2){
     const x=(packed.charCodeAt(j)+256*packed.charCodeAt(j+1))*w/65535
     xs.push(Math.max(left+x,xs.at(-1)??left))
    }
   }else{
    measure??=document.createElement('canvas').getContext('2d')
    measure.font=(b.bold?'bold ':'')+b.size+'px "Times New Roman",serif'
    let total=0
    for(let j=start;j<end;j++){
     xs.push(total)
     total+=measure.measureText(chars[j]).width
    }
    for(let j=0;j<xs.length;j++)xs[j]=left+w*xs[j]/Math.max(total,.01)
   }
   xs.push(left+w)
   return {start,end,y,h,xs}
  })
 }

 function chineseRows(b,chars,paper,z){
  const node=b.para?.firstElementChild?.firstChild
  if(!node)return []
  const range=document.createRange(),rows=[]
  let row,offset=0
  for(let i=0;i<chars.length;i++){
   range.setStart(node,offset)
   offset+=chars[i].length
   range.setEnd(node,offset)
   const rect=range.getBoundingClientRect()
   const x=(rect.left-paper.left)/z,y=(rect.top-paper.top)/z
   if(!row||Math.abs(y-row.y)>row.h*.55){
    row={start:i,end:i,y,h:rect.height/z,xs:[x]}
    rows.push(row)
   }
   row.end=i+1
   row.xs.push(Math.max(row.xs.at(-1),(rect.right-paper.left)/z))
  }
  return rows
 }

 function geometry(s,i){
  if(s.cache.has(i))return s.cache.get(i)
  const b=s.p.blocks[i], zh=s.side==='zh'
  const chars=Array.from(zh?b.zh||'':b.text)
  const rows=zh?chineseRows(b,chars,s.paperRect,s.z):englishRows(b,chars)
  const value={chars,rows:rows.filter(r=>r.end>r.start)}
  s.cache.set(i,value)
  return value
 }

 // Choose the nearest paragraph first. In a two-column paper its line might
 // share exactly the same baseline with text from the other column.
 function locate(s,event,first){
  const x=(event.clientX-s.paperRect.left)/s.z
  const y=(event.clientY-s.paperRect.top)/s.z
  let block=-1,best=Infinity
  for(const [i,b] of s.p.blocks.entries()){
   if(s.side==='zh'&&!b.para)continue
   const d=dist(x,b.x,b.x+b.w)**2+dist(y,b.y,b.y+b.h)**2
   if(d<best){best=d;block=i}
  }
  if(block<0||first&&best>64)return null
  const {rows}=geometry(s,block)
  let row
  best=Infinity
  for(const r of rows){
   const d=Math.abs(y-r.y-r.h*.5)
   if(d<best){best=d;row=r}
  }
  if(!row||first&&(best>row.h||dist(x,row.xs[0],row.xs.at(-1))>12))return null
  let i=0
  while(i+1<row.xs.length&&x>(row.xs[i]+row.xs[i+1])/2)i++
  return {block,offset:row.start+i}
 }

 function update(s,e){
  const end=locate(s,e,false)
  if(!end||end.block===s.last?.block&&end.offset===s.last.offset)return
  s.last=end
  const reverse=end.block<s.start.block||end.block===s.start.block&&end.offset<s.start.offset
  const [a,b]=reverse?[end,s.start]:[s.start,end]
  const runs=[],segments=[]
  for(let i=a.block;i<=b.block;i++){
   const {chars,rows}=geometry(s,i)
   const begin=i===a.block?a.offset:0,stop=i===b.block?b.offset:chars.length
   const text=chars.slice(begin,stop).join('').trim()
   if(!text)continue
   segments.push({block:i,text})
   for(const row of rows){
    const l=clamp(begin-row.start,row.end-row.start)
    const r=clamp(stop-row.start,row.end-row.start)
    if(r<=l)continue
    const mark=document.createElement('div')
    mark.className='highlight'
    Object.assign(mark.style,{left:row.xs[l]+'px',top:row.y+'px',
     width:(row.xs[r]-row.xs[l])+'px',height:row.h+'px'})
    runs.push(mark)
   }
  }
  s.layer.replaceChildren(...runs)
  s.focus=reverse?runs[0]:runs.at(-1)
  s.segments=segments
 }

 function clear(){
  const s=active
  if(!s)return
  active=null
  if(s.range){
   const sel=getSelection()
   if(sel.rangeCount&&sel.getRangeAt(0)===s.range)sel.removeAllRanges()
   window.XysAssistant?.dismiss?.()
   return
  }
  if(s.paper.hasPointerCapture(s.pointer))s.paper.releasePointerCapture(s.pointer)
  s.layer.remove()
  s.p.row.classList.remove('picking')
  s.paper.classList.remove('selecting')
  window.XysAssistant?.dismiss?.()
 }

 // The enlarged paragraph is real DOM text. Keep left-drag selection and
 // Ctrl+C intact. Only selections wholly within one language are actionable.
 function pairSelection(pair,pages){
  const sel=getSelection()
  if(!pair.open||sel.isCollapsed||!sel.rangeCount)return
  const range=sel.getRangeAt(0)
  const side=['en','zh'].find(id=>document.getElementById(id).contains(range.commonAncestorContainer))
  const page=Number(pair.dataset.page),block=Number(pair.dataset.block)
  const item=pages[page-1]?.blocks[block]
  if(!side||!item||side==='zh'&&!item.zh)return
  const text=range.toString().trim()
  if(!text)return
  const rects=range.getClientRects()
  const rect=rects[sel.focusNode===range.startContainer&&sel.focusOffset===range.startOffset?0:rects.length-1]
  if(!rect)return
  active={range,done:true}
  window.XysAssistant?.select?.({pair:true,text,page,block,endBlock:block,side,rect,segments:[{block,text}]})
 }

 function install({pages,scroll,bar}){
  const pair=document.getElementById('pair')
  pair.addEventListener('mouseup',e=>{
   if(e.button===0&&!e.target.closest('button,[data-xys-tool]'))pairSelection(pair,pages)
  })
  pair.addEventListener('close',clear)
  pair.addEventListener('scroll',()=>{if(active?.range)clear()},{passive:true})
  scroll.addEventListener('contextmenu',e=>{if(e.target.closest('.paper'))e.preventDefault()})
  document.addEventListener('pointerdown',e=>{
   if(e.target.closest('[data-xys-tool]'))return
   clear()
   if(e.button!==2)return
   const paper=e.target.closest('.paper')
   if(!paper)return
   const p=pages[Number(paper.closest('.row').dataset.page)-1]
   if(!p?.rendered)return
   const side=paper===p.zh?'zh':'en'
   const paperRect=paper.getBoundingClientRect()
   const s={p,paper,paperRect,z:paperRect.width/p.w,side,cache:new Map(),pointer:e.pointerId}
   s.start=locate(s,e,true)
   if(!s.start)return
   e.preventDefault()
   s.layer=document.createElement('div')
   s.layer.className='selection'
   s.layer.setAttribute('aria-hidden','true')
   paper.append(s.layer)
   p.row.classList.add('picking')
   paper.classList.add('selecting')
   paper.setPointerCapture(e.pointerId)
   active=s
  },true)
  window.addEventListener('pointermove',e=>{
   if(active?.pointer!==e.pointerId||active.done)return
   if(!(e.buttons&2)){clear();return}
   update(active,e)
  },true)
  window.addEventListener('pointerup',e=>{
   const s=active
   if(!s||s.pointer!==e.pointerId||s.done)return
   update(s,e)
   if(!s.focus||!s.segments.length){clear();return}
   s.done=true
   s.cache.clear()
   s.paper.classList.remove('selecting')
   const {segments}=s
   window.XysAssistant?.select?.({
    text:segments.map(v=>v.text).join('\n'),segments,page:s.p.i+1,
    block:segments[0].block,endBlock:segments.at(-1).block,
    side:s.side,rect:s.focus.getBoundingClientRect()
   })
  },true)
  window.addEventListener('pointercancel',clear)
  window.addEventListener('blur',()=>{if(active&&!active.done)clear()})
  window.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!document.querySelector('dialog[open]'))clear()
  })
  for(const el of [scroll,bar])el.addEventListener('scroll',clear,{passive:true})
  window.addEventListener('resize',clear)
 }
 window.XysSelection={install,clear,unmount(p){if(active?.p===p)clear()}}
})()
