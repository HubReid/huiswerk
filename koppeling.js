/* Koppeling: stuurt oefenresultaten naar het eigen Google-script van de ouder.
   In dit bestand staan geen geheimen. De koppelcode staat alleen op het apparaat zelf. */
(function(){
'use strict';
const LS={
  get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
};
const VAKKEN={nl:'wl_sessions',en:'en_sessions',cd:'cd_sessions'};
const URL_OK=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const PER_KEER=50;
let bezig=false, nogEens=false;

// ---- foute antwoorden van de lopende oefening ----
let fouten=[];
function fout(w){fouten.push([Date.now(),String(w)]);}
function haalFout(vanaf){const r=[...new Set(fouten.filter(f=>f[0]>=vanaf).map(f=>f[1]))];fouten=[];return r;}

// ---- koppelcode ----
function leesCode(tekst){
  try{
    const o=JSON.parse(atob(String(tekst).replace(/\s+/g,'')));
    if(URL_OK.test(o.u)&&typeof o.c==='string'&&o.c.length>=16) return {u:o.u,c:o.c};
  }catch(e){}
  return null;
}
function cfg(){return LS.get('hw_koppeling',null);}

// ---- versturen ----
function wachtrij(){
  const gehad=new Set(LS.get('hw_verzonden',[])), uit=[];
  for(const vak in VAKKEN) for(const s of LS.get(VAKKEN[vak],[])){
    if(!s||!s.ts) continue;
    const id=vak+'-'+s.ts;
    if(!gehad.has(id)) uit.push({id,ts:s.ts,vak:s.mode==='rekenen'?'rekenen':vak,oefening:String(s.mode||''),thema:s.mode==='rekenen'?'Breuken':String(s.thema||''),
      score:+s.score||0,totaal:+s.total||0,sec:+s.duration||0,fout:Array.isArray(s.fout)?s.fout.slice(0,60).map(String):[]});
  }
  return uit.sort((a,b)=>a.ts-b.ts);
}
function status(ok,tekst){LS.set('hw_status',{ok,tekst,ts:Date.now()});toonStatus();}
async function sync(){
  const k=cfg(); if(!k||!URL_OK.test(k.u)) return false;
  if(bezig){nogEens=true;return false;}
  bezig=true; let goed=true;
  try{
    do{
      nogEens=false;
      let rij=wachtrij();
      while(rij.length){
        const deel=rij.slice(0,PER_KEER);
        const ctl=new AbortController(), t=setTimeout(()=>ctl.abort(),30000);
        let a;
        try{
          const r=await fetch(k.u,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},credentials:'omit',referrerPolicy:'no-referrer',
            body:JSON.stringify({v:1,code:k.c,kind:k.kind,sessies:deel}),signal:ctl.signal});
          a=await r.json();
        } finally{clearTimeout(t);}
        if(!a||a.ok!==true){status(false,a&&a.fout==='code'?'De koppelcode klopt niet meer.':'Google gaf een foutmelding.');goed=false;break;}
        const oud=LS.get('hw_verzonden',[]);
        if(!LS.set('hw_verzonden',oud.concat(deel.map(s=>s.id)).slice(-1500))){status(false,'De opslag op dit apparaat is vol of geblokkeerd.');goed=false;break;}
        rij=wachtrij();
      }
    }while(goed&&nogEens);
    if(goed) status(true,'Alles is verstuurd.');
  }catch(e){goed=false;status(false,'Geen verbinding. De app probeert het later vanzelf opnieuw.');}
  bezig=false;
  return goed;
}

// ---- voortgang overnemen uit de oude app ----
const SLEUTEL=/^(wl_|en_|cd_|codeD\.|balkan\.|geloof\.)[\w.]+$/;
function leesVoortgang(tekst){
  try{
    const o=JSON.parse(tekst);
    if(o.app!=='huiswerk'||!o.data) return null;
    const uit={};
    for(const k in o.data) if(SLEUTEL.test(k)&&typeof o.data[k]==='string'){
      if(!/^codeD\.|_groep$/.test(k)) JSON.parse(o.data[k]);
      uit[k]=o.data[k];
    }
    return Object.keys(uit).length?uit:null;
  }catch(e){return null;}
}

// ---- instelscherm (instellen.html) ----
function el(id){return document.getElementById(id);}
function toonStatus(){
  const s=el('hw-status'); if(!s) return;
  const k=cfg(), st=LS.get('hw_status',null), n=wachtrij().length;
  s.textContent=!k?'Nog niet gekoppeld. Resultaten blijven alleen op dit apparaat.'
    :`Gekoppeld als kind ${k.kind}. ${st?st.tekst+' ('+new Date(st.ts).toLocaleString('nl-NL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+')':''} ${n?`Nog te versturen: ${n}.`:''}`;
}
function paneel(doel){
  const k=cfg();
  doel.innerHTML=`<section>
    <h2>Resultaten naar je Google Sheet</h2>
    <p id="hw-status" role="status"></p>
    <label for="hw-kind">Wie gebruikt dit apparaat?</label>
    <select id="hw-kind"><option value="A">Kind A</option><option value="B">Kind B</option></select>
    <label for="hw-code">Koppelcode uit je Sheet</label>
    <textarea id="hw-code" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${k?'Al ingevuld. Plak alleen iets als je de code wilt vervangen.':'Plak hier de koppelcode'}"></textarea>
    <div class="hw-knoppen">
      <button type="button" id="hw-opslaan">Opslaan en versturen</button>
      ${k?'<button class="licht" type="button" id="hw-los">Ontkoppelen</button>':''}
    </div>
    </section><section><h2>Voortgang uit de oude app</h2>
    <p>Kopieer in de oude app de voortgang en plak die hier. Dit vervangt de voortgang op dit apparaat.</p>
    <label for="hw-oud">Gekopieerde voortgang</label>
    <textarea id="hw-oud" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <div class="hw-knoppen"><button type="button" id="hw-neem">Overnemen</button></div>
    <p id="hw-meld" role="status"></p>
  </section>`;
  if(k) el('hw-kind').value=k.kind;
  toonStatus();
  el('hw-opslaan').onclick=async()=>{
    const t=el('hw-code').value.trim(), nieuw=t?leesCode(t):cfg();
    if(!nieuw){el('hw-status').textContent=t?'Deze koppelcode klopt niet. Kopieer hem opnieuw, helemaal van begin tot eind.':'Plak eerst de koppelcode.';return;}
    LS.set('hw_koppeling',{u:nieuw.u,c:nieuw.c,kind:el('hw-kind').value});
    el('hw-code').value=''; el('hw-status').textContent='Bezig met versturen…';
    await sync(); paneel(doel);
  };
  let losZeker=false;
  if(el('hw-los')) el('hw-los').onclick=()=>{if(!losZeker){losZeker=true;el('hw-los').textContent='Tik nog eens om te ontkoppelen';return;}try{localStorage.removeItem('hw_koppeling');localStorage.removeItem('hw_status')}catch(e){}paneel(doel);};
  let zeker=false;
  el('hw-neem').onclick=()=>{
    const d=leesVoortgang(el('hw-oud').value.trim());
    if(!d){el('hw-meld').textContent='Dit is geen geldige voortgang. Kopieer hem opnieuw in de oude app.';return;}
    if(!zeker&&wachtrijLeeg()===false){zeker=true;el('hw-neem').textContent='Tik nog eens om te vervangen';return;}
    try{for(const x in d) localStorage.setItem(x,d[x]);}catch(e){el('hw-meld').textContent='Opslaan lukt niet op dit apparaat.';return;}
    el('hw-meld').textContent='Gelukt! De app start opnieuw.';
    setTimeout(()=>location.reload(),900);
  };
}
function wachtrijLeeg(){return Object.values(VAKKEN).every(k=>LS.get(k,[]).length===0);}

window.HW={sync,fout,haalFout,paneel,leesCode,leesVoortgang};
addEventListener('online',sync);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync();});
addEventListener('load',()=>setTimeout(sync,800));
})();
