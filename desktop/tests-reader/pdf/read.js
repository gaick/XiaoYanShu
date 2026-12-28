const bridge = window.chrome.webview;
const waiting = new Map();
let counter=0;
bridge.addEventListener("message",({data:m})=>waiting.get(m.id)?.(m));
function ask(type,args={}){
  const id=String(++counter);
  return new Promise(resolve=>{
    waiting.set(id, resolve);
    bridge.postMessage({type,id,...args});
  });
}
const results={};
async function run(){
  const layout = ask("layout");
  const title = ask("translate",{texts:["Deep learning approaches to groundwater recharge estimation.", "A model of water storage."]});
  const {name,hash,size}=await (await fetch("/document.json")).json();
  const bytes=await (await fetch("/document.pdf")).arrayBuffer();
  results.name=name;
  results.hash=hash;
  results.matches=size===bytes.byteLength&&hash===Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  const db=await new Promise((yes,no)=>{
    const open=indexedDB.open("pdf-test",1);
    open.onupgradeneeded=()=>open.result.createObjectStore('run');
    open.onsuccess=()=>yes(open.result);
    open.onerror=()=>no(open.error);
  });
  await new Promise((yes,no)=>{
    const t=db.transaction('run','readwrite');
    const s=t.objectStore('run');
    const r=s.get(hash);
    r.onsuccess=()=>{results.runs=(r.result||0)+1;s.put(results.runs,hash)};
    t.oncomplete=yes;
    t.onabort=no;
  });
  db.close();
  const pdfjs=await import("./pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.mjs";
  const doc=await pdfjs.getDocument({url:"/document.pdf",isEvalSupported:false,cMapUrl:location.origin+"/cmaps/",standardFontDataUrl:location.origin+"/standard_fonts/",wasmUrl:location.origin+"/wasm/"}).promise;
  const page=await doc.getPage(1);
  results.pages=doc.numPages;
  const canvas=document.querySelector("canvas");
  const viewport=page.getViewport({scale:1.3});
  canvas.width=viewport.width;
  canvas.height=viewport.height;
  await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
  const meta=await layout;
  results.layout=meta.pages?.length;
  results.layoutError=meta.error;
  const t=await title;
  results.translation=t.texts;
  results.translationError=t.error;
  document.querySelector("article").textContent=name+"\n"+doc.numPages+" 页\n\n"+t.texts.join("\n")+"\n\n"+JSON.stringify(meta.pages?.[0]).slice(0,250);
  await new Promise(r=>setTimeout(r,200));
  results.snapshot=(await ask("snapshot")).ok;
  results.original=(await ask("original")).ok;
  const ok=results.matches&&t.ok&&meta.ok&&results.pages===results.layout&&results.original&&results.snapshot;
  bridge.postMessage({type:"readerTest",ok,...results});
}
run().catch(e=>bridge.postMessage({type:"readerTest",ok:false,error:String(e),...results}));
