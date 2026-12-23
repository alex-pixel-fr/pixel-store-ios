/* Smoke test : ouvre les 106 mini-apps avec un DOM factice minimal,
   vérifie qu'aucune ne plante au premier rendu. node tests/smoke_minis.js */
const fs=require('fs'), path=require('path');
const root=path.join(__dirname,'..');
function fakeEl(){
  const el={style:{},dataset:{},value:'',textContent:'',innerHTML:'',className:'',
    width:640,height:640,videoWidth:640,videoHeight:480,files:[],children:[],
    classList:{add(){},remove(){},toggle(){},contains(){return false}},
    addEventListener(){},removeEventListener(){},appendChild(c){return c},after(){},
    focus(){},click(){},setAttribute(){},getAttribute(){return ''},remove(){},
    querySelector(){return fakeEl()},querySelectorAll(){return []},
    getBoundingClientRect(){return{left:0,top:0,width:320,height:320}},
    getContext(){return new Proxy({canvas:el,measureText:()=>({width:10}),
      createLinearGradient:()=>({addColorStop(){}}),
      createRadialGradient:()=>({addColorStop(){}})},
      {get:(t,p)=>p in t?t[p]:(()=>{}),set:()=>true})},
    toDataURL(){return 'data:image/png;base64,x'},
    setPointerCapture(){},play(){return Promise.resolve()},pause(){},
    closest(){return null},isConnected:true};
  return el;
}
global.window=global; global.self=global;
global.document={createElement:()=>fakeEl(),querySelector:()=>fakeEl(),
  querySelectorAll:()=>[],execCommand:()=>true,body:fakeEl(),
  documentElement:fakeEl(),getElementById:()=>fakeEl()};
const store={};
global.localStorage={getItem:k=>k in store?store[k]:null,
  setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]},
  key:i=>Object.keys(store)[i]||null,get length(){return Object.keys(store).length}};
global.navigator={};
global.location={href:''};
global.matchMedia=()=>({matches:false,addEventListener(){}});
global.requestAnimationFrame=()=>0; global.cancelAnimationFrame=()=>{};
global.fetch=()=>new Promise(()=>{}); // jamais résolu : pas d'effet de bord
global.Image=class{constructor(){this.naturalWidth=100;this.naturalHeight=100}};
global.PixelLogic=require(path.join(root,'PixelStore/Web/logic.js'));
eval(fs.readFileSync(path.join(root,'PixelStore/Web/config.js'),'utf8'));
eval(fs.readFileSync(path.join(root,'PixelStore/Web/catalog.js'),'utf8'));
eval(fs.readFileSync(path.join(root,'PixelStore/Web/mini.js'),'utf8'));
let ok=0; const fails=[];
for(const app of window.CATALOG.apps){
  const container=fakeEl();
  container.querySelector=()=>fakeEl();
  container.querySelectorAll=()=>[];
  try{
    const cleanup=window.PixelMini.open(app.mini,app,container,{
      toast(){},catalog:window.CATALOG,openPackage(){}});
    if(!cleanup) throw new Error('pas de cleanup');
    cleanup(); ok++;
  }catch(e){ fails.push(app.name+' ('+app.mini+'): '+e.message); }
}
console.log('mini-apps ouvertes sans erreur:',ok,'/',window.CATALOG.apps.length);
fails.forEach(f=>console.log('ECHEC',f));
process.exit(fails.length?1:0);
