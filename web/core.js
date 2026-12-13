export const WEB_VERSION='1.3.0';
export const normalize = s => s.trim().toUpperCase().replace(/\s+/g,' ');
export function compareNames(masked,owner){
 const a=normalize(masked),b=normalize(owner),words=a.split(' '),target=b.split(' ');
 if(!a||!b)return 'empty';
 if(/\b(PTE|LTD|LLP|SERVICES)\b/.test(a+' '+b))return 'manual';
 if(!/^[A-Z X]+$/.test(a)||!/^[A-Z ]+$/.test(b))return 'manual';
 if(a.replace(/[X ]/g,'').length<3)return 'few';
 if(words.length!==target.length)return 'mismatch';
 const match=words.every((word,i)=>{
  const tail=word.endsWith('XX'); const prefix=tail?word.slice(0,-2):word;
  const rx='^'+prefix.replace(/X/g,'[A-Z]')+(tail?'[A-Z]{1,3}':'')+'$';
  return new RegExp(rx).test(target[i]);
 });return match?'match':'mismatch';
}
export function daysBetween(a,b){return Math.ceil((new Date(b+'T12:00:00Z')-new Date(a+'T12:00:00Z'))/86400000)}
export function addDays(date,days){let d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Number(days));return d.toISOString().slice(0,10)}
export function leaseMonths(start,end){const s=new Date(start+'T00:00:00Z'),e=new Date(addDays(end,1)+'T00:00:00Z');let m=(e.getUTCFullYear()-s.getUTCFullYear())*12+e.getUTCMonth()-s.getUTCMonth();if(e.getUTCDate()>s.getUTCDate())m++;return Math.max(0,m)}
export function validLink(v){try{return ['http:','https:'].includes(new URL(v).protocol)}catch{return false}}
export function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
export const defaultState=()=>({lang:'en',demo:false,name:'',email:'',school:'',lease:null,rooms:[{name:'Bedroom',zh:'卧室',required:6},{name:'Bathroom',zh:'浴室',required:5},{name:'Kitchen',zh:'厨房',required:5},{name:'Living room',zh:'客厅',required:7}],record:{status:'draft',started:null,confirmed:null},checks:[],reminders:true,notificationsRead:false,renewal:0,refundReceived:false,template:0,letters:{},reviewDrafts:[]});

// Share the in-flight open as well as the live database across concurrent saves.
let connection;
export function database() {
  if (connection) return connection;
  const pending = new Promise((resolve, reject) => {
    const request = indexedDB.open('safelease-photos', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos', {keyPath: 'id'});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
  });
  function forget() {
    if (connection === pending) connection = undefined;
  }
  connection = pending;
  pending.catch(forget);
  return pending;
}

export async function photoStore(action, value) {
  if (!['getAll', 'clear', 'put'].includes(action)) throw new TypeError('Unknown photo operation');
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', action === 'getAll' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('photos');
    const request = action === 'put' ? store.put(value) : store[action]();
    // A request can succeed and still be rolled back when the transaction commits.
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error('Photo transaction aborted'));
    tx.onerror = event => reject(event.target.error || tx.error);
  });
}

export const DEDUCTION_QUESTIONS=['clause','required','breach','loss'];
export function inventoryStatus(photos){const items=photos.filter(p=>!p.moveout),missing=items.filter(p=>!String(p.note||'').trim()).length;return {total:items.length,missing,ready:items.length>0&&missing===0}}
export function deductionGaps(d){return DEDUCTION_QUESTIONS.filter(q=>!String(d?.[q]??'').trim())}
// The form uses S$0.01 increments. Sum and compare the same cents we display.
function cents(value) {
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}

export function deductionSummary(list, deposit = 0) {
  let total = 0;
  const items = (list || []).map(d => {
    const amount = cents(d.amount);
    total += amount;
    return {...d, amount: amount / 100, missing: deductionGaps(d)};
  });
  const limit = cents(deposit);
  return {
    items,
    kept: total / 100,
    open: items.reduce((n, d) => n + d.missing.length, 0),
    recorded: items.filter(d => d.inventory).length,
    overDeposit: limit > 0 && total > limit,
  };
}
