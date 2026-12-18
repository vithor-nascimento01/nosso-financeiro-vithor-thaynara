(() => {
"use strict";
// Operates only on the existing local database. No network requests.
const STORAGE = "nosso-financeiro-vt-public-demo-v1";
const FORMAT = "nosso-financeiro-vt-encrypted-backup-v1";
const ITERATIONS = 600000;
const MAX_FILE = 20 * 1024 * 1024;
const ids = ["casamento","casa","viagens","seguranca","emergencia","reserva_v","reserva_t","invest_v","invest_t"];
const people = ["v","t","shared"];
const kinds = ["income","expense","transfer","goal","withdraw"];
const plain = x => x !== null && typeof x === "object" && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
const validMoney = x => typeof x === "number" && Number.isFinite(x) && x >= 0;
function validateSnapshot(s) {
  if (!plain(s) || !["v","t"].includes(s.person) || !["all",...people].includes(s.filter)
      || !Array.isArray(s.entries) || !Array.isArray(s.chat)
      || !plain(s.salaries) || !plain(s.targets)
      || !["v","t"].every(k => validMoney(s.salaries[k]))
      || !ids.every(k => validMoney(s.targets[k]))) return false;
  const seen = new Set();
  for (const e of s.entries) {
    if (!plain(e) || typeof e.id !== "string" || !e.id || seen.has(e.id)
        || !kinds.includes(e.kind) || !validMoney(e.amount) || e.amount === 0
        || !["v","t"].includes(e.person) || !people.includes(e.from) || !people.includes(e.to)
        || !ids.includes(e.goal) || typeof e.category !== "string"
        || typeof e.description !== "string" || typeof e.date !== "string"
        || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)
        || (e.kind === "transfer" && e.from === e.to)) return false;
    seen.add(e.id);
  }
  return s.chat.every(m => plain(m) && ["v","t","ia"].includes(m.who) && typeof m.text === "string");
}
function encode(bytes) {
  let value = "";
  for (let offset=0; offset<bytes.length; offset+=16384) {
    value += String.fromCharCode(...bytes.subarray(offset,offset+16384));
  }
  return btoa(value);
}
function decode(value) {
  if (typeof value !== "string" || value.length > MAX_FILE) throw new Error("Formato inválido.");
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
function requireCrypto() {
  if (!window.isSecureContext || !window.crypto || !window.crypto.subtle) {
    throw new Error("Abra em HTTPS, em um navegador compatível.");
  }
}
async function keyFor(password,salt,usage) {
  const material = await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:ITERATIONS,hash:"SHA-256"},material,
    {name:"AES-GCM",length:256},false,[usage]);
}
async function encryptSnapshot(raw,password) {
  requireCrypto();
  if (!validateSnapshot(JSON.parse(raw))) throw new Error("Os registros locais não estão em um formato compatível.");
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await keyFor(password,salt,"encrypt");
  const authenticated=new TextEncoder().encode(FORMAT);
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:authenticated,tagLength:128},key,new TextEncoder().encode(raw));
  const result=JSON.stringify({format:FORMAT,salt:encode(salt),iv:encode(iv),ciphertext:encode(new Uint8Array(encrypted))});
  if (new Blob([result]).size > MAX_FILE) throw new Error("O arquivo ultrapassa o tamanho máximo de recuperação.");
  return result;
}
async function decryptSnapshot(text,password) {
  requireCrypto();
  const box=JSON.parse(text);
  if (!plain(box) || box.format!==FORMAT) throw new Error("Formato de backup incompatível.");
  const salt=decode(box.salt),iv=decode(box.iv),ciphertext=decode(box.ciphertext);
  if(salt.length!==16 || iv.length!==12 || ciphertext.length<16) throw new Error("Arquivo inválido.");
  const key=await keyFor(password,salt,"decrypt");
  const restored=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(FORMAT),tagLength:128},key,ciphertext);
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(restored);
  if(!validateSnapshot(JSON.parse(raw))) throw new Error("Os registros recuperados não são compatíveis.");
  return raw;
}
const $ = id => document.getElementById(id);
const status = text => {$("backupStatus").textContent=text;};
const exportForm=$("exportBackupForm"),importForm=$("importBackupForm");
let busy=false;
function setBusy(value) {
  busy=value;
  $("createBackup").disabled=value;
  $("restoreBackup").disabled=value;
}
exportForm.addEventListener("submit",async event=>{
  event.preventDefault();if(busy)return;
  const password=$("backupPassword").value,confirm=$("backupPasswordConfirm").value;
  if(password.length<12 || password!==confirm){status("Use uma frase-senha de pelo menos 12 caracteres e confirme a mesma senha.");return;}
  setBusy(true);status("Protegendo a cópia neste dispositivo…");
  try {
    const raw=localStorage.getItem(STORAGE);
    if(raw===null){status("Ainda não existem registros salvos neste navegador.");return;}
    const encrypted=await encryptSnapshot(raw,password);
    const url=URL.createObjectURL(new Blob([encrypted],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="Nosso_Financeiro_Backup_"+new Date().toISOString().slice(0,10)+".vtbackup";
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    status("Cópia criptografada preparada para download. Confira se salvou o arquivo e guarde a frase-senha separadamente.");
  } catch(e) {status("Não foi possível exportar. Nenhum registro foi alterado. "+(e.message||""));}
  finally {exportForm.reset();setBusy(false);}
});
importForm.addEventListener("submit",async event=>{
  event.preventDefault();if(busy)return;
  const file=$("backupFile").files[0], password=$("restorePassword").value;
  if(!file || file.size>MAX_FILE || !password){status("Selecione um arquivo de até 20 MB e informe a frase-senha.");return;}
  setBusy(true);status("Verificando a cópia…");
  try {
    // Never erase or merge existing local records. Fail before writing when a record exists.
    if(localStorage.getItem(STORAGE)!==null){status("Este navegador já tem registros salvos. Para preservar tudo, use a restauração em um navegador/perfil novo, sem dados. Nenhum dado foi modificado.");return;}
    const raw=await decryptSnapshot(await file.text(),password);
    if(localStorage.getItem(STORAGE)!==null){status("Foram detectados registros locais durante a operação. Restauração cancelada.");return;}
    if(!window.confirm("Restaurar a cópia neste navegador vazio? Nenhum dado será enviado para a internet.")) {status("Restauração cancelada.");return;}
    if(localStorage.getItem(STORAGE)!==null){status("Foi detectada uma alteração local. Restauração cancelada.");return;}
    localStorage.setItem(STORAGE,raw);
    if(localStorage.getItem(STORAGE)!==raw) throw new Error("A gravação não pôde ser confirmada.");
    status("Cópia restaurada. Atualizando o painel…");
    window.location.reload();
  } catch(e) {status("Não foi possível restaurar. Confira o arquivo, a frase-senha e o armazenamento disponível.");}
  finally {importForm.reset();setBusy(false);}
});
})();