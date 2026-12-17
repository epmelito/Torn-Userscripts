const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),esbuild=require('esbuild');
const source=esbuild.buildSync({entryPoints:['src/main.ts'],bundle:true,format:'iife',platform:'browser',write:false}).outputFiles[0].text;
test('route changes and visibility discard a pending initialization; unrelated mutations do not restart',async()=>{
 let opens=0,request,closed=0,observe,visibility='visible';const listeners={};const location={pathname:'/page.php',search:'?sid=stocks'};
 class Element { constructor(){this.children=[];this.parentElement=null;this.textContent='';this.hidden=false;this.id='';this.dataset={}} setAttribute(){} addEventListener(){} append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node)}} replaceChildren(...nodes){this.children=[];this.append(...nodes)} remove(){this.parentElement=null} matches(){return false} querySelector(){return null} insertBefore(node){node.parentElement=this} }
 const parent=new Element(),root=new Element();root.parentElement=parent;
 const doc={documentElement:{},createElement(){return new Element()},get visibilityState(){return visibility},querySelector(){return location.search==='?sid=stocks'?root:null},addEventListener(n,f){listeners[n]=f},removeEventListener(n){delete listeners[n]}};
 const history={pushState(_s,_t,url){location.search=url},replaceState(_s,_t,url){location.search=url}};
 class MutationObserver{constructor(f){observe=f}observe(){}disconnect(){}};
 const c={document:doc,window:{addEventListener(n,f){listeners[n]=f},removeEventListener(n){delete listeners[n]}},location,history,Element,MutationObserver,URLSearchParams,indexedDB:{open(){opens++;request={};return request}},navigator:{},setTimeout,clearTimeout};vm.createContext(c);vm.runInContext(source,c);assert.equal(opens,1);
 observe([{addedNodes:[new Element()],removedNodes:[]}]);assert.equal(opens,1);
 history.pushState(null,'','?sid=other');request.result={close(){closed++}};request.onsuccess();await new Promise(r=>setImmediate(r));assert.equal(closed,1);assert.equal(c.__likidyStockMarketRuntime.runtime,undefined);
 visibility='hidden';history.pushState(null,'','?sid=stocks');assert.equal(opens,1);visibility='visible';listeners.visibilitychange();assert.equal(opens,2);
 c.__likidyStockMarketRuntime.dispose();request.result={close(){closed++}};request.onsuccess();await new Promise(r=>setImmediate(r));assert.equal(closed,2);assert.equal(c.__likidyStockMarketRuntime,undefined);
});
