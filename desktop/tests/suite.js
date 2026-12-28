const bridge=window.chrome.webview;
const events={};
const results=[];
bridge.addEventListener("message",({data:m})=>events[m.id]?.(m));
async function ask(type,id,args) {
  const answer = await new Promise(resolve=>{
    events[id]=resolve;
    bridge.postMessage({type,id,...args});
  });
  results.push(answer);
  return answer;
}
async function tests(){
  const rejectsHTML=await ask('pdf','invalid',{url:'https://arxiv.org/abs/1706.03762'});
  const rejectsPlain=await ask('pdf','scheme',{url:'http://arxiv.org/pdf/1706.03762'});
  const remote=await ask('pdf','arxiv',{url:'https://arxiv.org/pdf/1706.03762'});
  const a=ask('translate','t1',{texts:['Groundwater recharge is controlled by rainfall and soil moisture.', 'Water chemistry']});
  const b=ask('translate','t2',{texts:['How can satellite data reveal changes in groundwater storage?']});
  const [first,second]=await Promise.all([a,b]);
  const ok=remote.ok&&!rejectsHTML.ok&&!rejectsPlain.ok&&first.ok&&second.ok&&first.texts.length===2&&second.texts.length===1;
  bridge.postMessage({type:'test',ok,results});
}
tests().catch(e=>bridge.postMessage({type:'test',ok:false,error:String(e),results}));
