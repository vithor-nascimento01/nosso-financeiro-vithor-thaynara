import vm from 'node:vm';
import fs from 'node:fs';
import {webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../backup.js',import.meta.url),'utf8');
const storageKey="nosso-financeiro-vt-public-demo-v1";
const ids=["casamento","casa","viagens","seguranca","emergencia","reserva_v","reserva_t","invest_v","invest_t"];
const snapshot=JSON.stringify({person:"v",filter:"all",entries:[{id:"test1",kind:"income",amount:123.45,person:"v",from:"v",to:"v",goal:"casamento",category:"Outros",description:"Registro sintético",date:"2026-12-18"}],salaries:{v:100,t:200},targets:Object.fromEntries(ids.map(k=>[k,100])),chat:[{who:"ia",text:"Teste"}]});
const funcs=src.slice(0,src.indexOf("const $ = id"))+"\nglobalThis.testFns={validateSnapshot,encryptSnapshot,decryptSnapshot};\n})();";
const context={crypto:webcrypto,window:{isSecureContext:true,crypto:webcrypto},TextEncoder,TextDecoder,Blob,btoa,atob};
vm.createContext(context);vm.runInContext(funcs,context);
const {encryptSnapshot,decryptSnapshot}=context.testFns;const pass='frase sintética forte 123';
const encrypted=await encryptSnapshot(snapshot,pass);assert(!encrypted.includes('Registro sintético'));assert.equal(await decryptSnapshot(encrypted,pass),snapshot);
await assert.rejects(()=>decryptSnapshot(encrypted,'senha incorreta'));
let corrupt=JSON.parse(encrypted);corrupt.ciphertext=(corrupt.ciphertext[0]==='A'?'B':'A')+corrupt.ciphertext.slice(1);
await assert.rejects(()=>decryptSnapshot(JSON.stringify(corrupt),pass));
await assert.rejects(()=>encryptSnapshot(JSON.stringify({entries:[]}),pass));
assert.notEqual(encrypted,await encryptSnapshot(snapshot,pass));
console.log('PASS encryption roundtrip / wrong password / tamper / invalid state / randomized output');
function mockApp(existing,confirm=true){
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{value:'',files:[],textContent:'',disabled:false,addEventListener(k,cb){this.handler=cb;},reset(){}});return elements.get(id)};
 const store=new Map(existing===null?[]:[[storageKey,existing]]);
 let reloaded=false;let download;
 const ctx={...context,document:{getElementById:el,createElement(){return{click(){},remove(){}}},body:{appendChild(){}}},
 window:{...context.window,confirm:()=>confirm,location:{reload(){reloaded=true;}}},
 localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
 URL:{createObjectURL(blob){download=blob;return 'blob:synthetic';},revokeObjectURL(){}},setTimeout(){}};
 vm.createContext(ctx);vm.runInContext(src,ctx);
 return {el,store,get reloaded(){return reloaded},get download(){return download}};
}
const event={preventDefault(){}};
const srcApp=mockApp(snapshot);srcApp.el('backupPassword').value=pass;srcApp.el('backupPasswordConfirm').value=pass;
await srcApp.el('exportBackupForm').handler(event);assert(srcApp.download);assert.equal(srcApp.store.get(storageKey),snapshot);const exported=await srcApp.download.text();
const testRestore=async (existing,password,confirm=true)=>{const x=mockApp(existing,confirm);x.el('backupFile').files=[new Blob([exported])];x.el('restorePassword').value=password;await x.el('importBackupForm').handler(event);return x};
let x=await testRestore(null,pass);assert.equal(x.store.get(storageKey),snapshot);assert.equal(x.reloaded,true);
x=await testRestore("original saved records",pass);assert.equal(x.store.get(storageKey),"original saved records");assert.equal(x.reloaded,false);
x=await testRestore(null,"wrong password");assert.equal(x.store.has(storageKey),false);
x=await testRestore(null,pass,false);assert.equal(x.store.has(storageKey),false);
console.log('PASS export flow / restore in empty storage / no-overwrite guard / invalid password / cancelled restore');

