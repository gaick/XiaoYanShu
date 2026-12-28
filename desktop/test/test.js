const bridge = window.chrome.webview;
const results = {}, key = 'paperTest';
const count = Number(localStorage.getItem(key)) + 1;
localStorage.setItem(key,String(count));
let download = document.createElement('a');
download.href = URL.createObjectURL(new Blob(["TY  - JOUR\nER  - "],{type:'application/x-research-info-systems'}));
download.download = 'test.ris';
document.body.appendChild(download);
download.click();
bridge.addEventListener('message', ({data:m})=>{
  if(m.type !== 'fetch') return;
  let valid=false;
  try { const p = JSON.parse(m.body); valid = !!(p.results || p.message.items); } catch {}
  results[m.id] = {status:m.status, valid, bytes:m.body.length};
  if(Object.keys(results).length===3) setTimeout(()=>{
    const ok = results.a.valid && results.x.valid && results.blocked.status===403;
    bridge.postMessage({type:'test',ok,results,count});
  },800);
});
bridge.postMessage({type:'fetch',id:'a',url:'https://api.openalex.org/works?filter=primary_location.source.issn:0022-1694&per_page=1&select=title'});
bridge.postMessage({type:'fetch',id:'x',url:'https://api.crossref.org/works?query.title=groundwater&rows=1&select=title'});
bridge.postMessage({type:'fetch',id:'blocked',url:'https://example.org/works'});
