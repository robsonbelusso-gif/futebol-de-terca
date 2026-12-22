// Minimal browser surface for old VM-only fixtures. No layout, network or event dispatch.
// The UI's real rendering, navigation, focus, sizing and events are covered by Chromium.
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const optionsFor=html=>Array.from(html.matchAll(/<option\b[^>]*\bvalue=["']([^"']+)["'][^>]*>/g),m=>({value:m[1]}));
const yearMarkup=source.match(/<select\b[^>]*id=["']year["'][^>]*>[\s\S]*?<\/select>/)?.[0]||'';
function browserSurface(ctx){
 const listeners=new Map();
 ctx.window={addEventListener(name,fn){(listeners.get(name)||listeners.set(name,[]).get(name)).push(fn)},setTimeout,clearTimeout};
 const lookup=ctx.document.getElementById;
 ctx.document.getElementById=function(id){
  const node=lookup(id);
  if(!node)return node;
  if(!node.setAttribute)node.setAttribute=function(key,value){(this.attributes??={})[key]=String(value)};
  if(!node.getAttribute)node.getAttribute=function(key){return this.attributes?.[key]??null};
  if(!node.classList){const classes=new Set();node.classList={contains:key=>classes.has(key),toggle(key,force){const value=force===undefined?!classes.has(key):Boolean(force);if(value)classes.add(key);else classes.delete(key);return value;}};}
  if(!node.validity)node.validity={badInput:false};
  if(!('defaultValue' in node))node.defaultValue=node.value??'';
  if(id==='year'&&!node.options)node.options=optionsFor(yearMarkup);
  if(id==='nav'){
   if(!('children' in node))Object.defineProperty(node,'children',{get(){return Array.from((this.innerHTML||'').matchAll(/<button\b/gi))}});
   node.clientWidth=0;node.scrollWidth=0; // No layout in VM, just as an unmounted DOM.
   node.contains??=function(target){return target===this};
   node.querySelector??=function(selector){
    if(selector!=='button[aria-current="page"]')throw new Error('Unsupported fixture selector: '+selector);
    const match=(this.innerHTML||'').match(/<button\b[^>]*aria-current="page"[^>]*>/);
    if(!match)return null;
    return {outerHTML:match[0],focus(){ctx.document.activeElement=this}};
   };
  }
  return node;
 };
}
module.exports={browserSurface};
