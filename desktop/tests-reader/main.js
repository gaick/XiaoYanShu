const bridge=window.chrome.webview;
const priority=[];
window.addEventListener("pdf-priority",e=>priority.push(e.detail.busy));
const end=(ok,more)=>bridge.postMessage({type:"test",ok,priority,...more});
const timer=setTimeout(()=>end(false,{timeout:true}),175000);
bridge.addEventListener("message",({data:m})=>{
  if(m.type==="pdf"&&(!m.ok||m.cancelled)) end(false,{result:m});
  if(m.type==="readerTest"){
    clearTimeout(timer);
    setTimeout(()=>end(m.ok&&priority[0]===true&&priority.at(-1)===false,{result:m}),1300);
  }
});
bridge.postMessage({type:"pdf",id:"test-pdf",url:""});
