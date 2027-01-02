const CONF={url:'https://nkbncnrrsllrvdhjpuvp.supabase.co',cle:'sb_publishable_O-RdOxrgo022QMBYCU2jAQ_dgX1ZvSR'};
"use strict";
const $=s=>document.querySelector(s),view=$('#view');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const items=new Map(),open=new Set(),pending=new Map(),timers=new Map();
let adding=null,undo=null,toastT,stale=false,route='accueil',sel=null;
const say=(t,bad)=>{$('#note').textContent=t;$('#note').classList.toggle('bad',!!bad);document.body.classList.toggle('attente',/Enregistrement|Chargement/.test(t))};
const list=k=>[...items].filter(([,v])=>v.kind===k).map(([id,v])=>({id,...v}));
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const jour=(d,o={weekday:'long',day:'numeric',month:'long'})=>new Date(d+'T12:00').toLocaleDateString('fr-FR',o);
/* Données : base privée Supabase. Table docs (une ligne par élément), photos dans le dossier privé « photos ».
   Les règles de la base n'ouvrent chaque ligne et chaque photo qu'au compte connecté qui l'a créée. */
/* Arrivée par le lien d'un mail d'invitation ou de mot de passe oublié : on le repère avant que l'adresse soit nettoyée */
const ARRIVEE=/type=(invite|recovery)/.exec(location.hash)?.[1]||null;
const sb=supabase.createClient(CONF.url,CONF.cle,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let moi=null;const SIG={};
/* Espace commun : les éléments « cm-… » vivent dans la table commun, lisible par les seuls membres de l'espace.
   Tout le reste (docs) n'est visible que par son propriétaire. */
let ESP=null;const estCm=id=>String(id).startsWith('cm-');
const vide=()=>![...items.keys()].some(k=>!estCm(k));
async function lireCommun(){const {data,error}=await sb.from('commun').select('id,data').eq('espace',ESP.id).limit(5000);if(error)throw error;return Object.fromEntries(data.map(r=>[r.id,r.data]))}
const photo=s=>typeof s==='string'&&s.startsWith('sb:')?(SIG[s]||''):s;
async function signer(L){const P=[...new Set(L.filter(s=>typeof s==='string'&&s.startsWith('sb:')&&!SIG[s]))];if(!P.length)return;const {data}=await sb.storage.from('photos').createSignedUrls(P.map(s=>s.slice(3)),604800);(data||[]).forEach((d,i)=>{if(d?.signedUrl)SIG[P[i]]=d.signedUrl})}
async function reduire(f){const b=await createImageBitmap(f),k=Math.min(1,1600/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);c.getContext('2d').drawImage(b,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,'image/jpeg',.84))}
async function envoyerPhoto(blob,dossier){const p=`${dossier||moi.id}/${uid()}.jpg`,{error}=await sb.storage.from('photos').upload(p,blob,{contentType:'image/jpeg'});if(error)throw error;await signer(['sb:'+p]);return 'sb:'+p}
async function api(m,u,b,dossier){
  if(!moi)throw Error('déconnectée');
  if(u==='/api/tout'){const [{data,error},M]=await Promise.all([sb.from('docs').select('id,data').limit(10000),sb.from('membres').select('espace,user_id,prenom,rang').order('rang')]);if(error||M.error)throw error||M.error;const o=Object.fromEntries(data.map(r=>[r.id,r.data]));
    ESP=M.data.length?{id:M.data[0].espace,gens:M.data.filter(m=>m.espace===M.data[0].espace)}:null;if(ESP)Object.assign(o,await lireCommun());
    await signer(JSON.stringify(o).match(/sb:[\w./-]+/g)||[]);return o}
  if(u==='/api/image')return {src:await envoyerPhoto(await reduire(b),typeof dossier==='string'?dossier:'')};
  const id=u.slice(9);
  if(estCm(id)){if(!ESP)throw Error('espace fermé');const {error}=m==='DELETE'?await sb.from('commun').delete().eq('espace',ESP.id).eq('id',id):await sb.from('commun').upsert({espace:ESP.id,id,data:JSON.parse(b),par:moi.id,maj:new Date().toISOString()});if(error)throw error;return {ok:true}}
  const {error}=m==='DELETE'?await sb.from('docs').delete().eq('id',id):await sb.from('docs').upsert({user_id:moi.id,id,data:JSON.parse(b),maj:new Date().toISOString()});
  if(error)throw error;return {ok:true};
}
/* Pont avec le Mac : l'outil local (localhost:8766) donne l'« à venir ». Absent sur le téléphone : on garde le dernier chiffre enregistré. */
const MAC='http://localhost:8766';
async function duMac(p){const c=new AbortController(),t=setTimeout(()=>c.abort(),1500);try{const r=await fetch(MAC+p,{signal:c.signal});if(!r.ok)throw 0;return r}finally{clearTimeout(t)}}
/* Enregistrement : une écriture à la fois par élément, la dernière version gagne. */
async function flush(id,leaving){
  clearTimeout(timers.get(id));timers.delete(id);const p=pending.get(id);if(!p||(p.busy&&!leaving))return;
  p.busy=true;const rev=p.rev,v=items.get(id),body=v&&JSON.stringify(v);
  try{
    await api(v?'PUT':'DELETE','/api/doc/'+id,body,{keepalive:!!leaving&&(!body||body.length<60000)});
    p.busy=false;if(p.rev!==rev)return flush(id);
    pending.delete(id);if(!pending.size)say('Tout est enregistré.');
  }catch(e){p.busy=false;say("Pas encore enregistré. Garde la page ouverte, je réessaie.",true);timers.set(id,setTimeout(()=>flush(id),4000))}
}
function save(id,wait=0){const p=pending.get(id)||{rev:0,busy:false};p.rev++;pending.set(id,p);clearTimeout(timers.get(id));timers.set(id,setTimeout(()=>flush(id),wait))}
function put(id,v){items.set(id,v);save(id)}
function drop(id,msg,after){const old=items.get(id);items.delete(id);save(id);after();toast(msg,()=>{put(id,old);after()})}
function toast(msg,fn){$('#toast span').textContent=msg;undo=fn;$('#undo').hidden=!fn;$('#toast').hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$('#toast').hidden=true,7000)}
$('#undo').addEventListener('click',()=>{undo?.();undo=null;$('#toast').hidden=true});


/* ---------- Référentiel ---------- */
const DOM=[
['pro','Professionnel',[['ca',"Chiffre d'affaires"],['clients','Clients et prospection'],['metier','Qualité et process'],['reseau','Visibilité et réseau'],['former','Compétences'],['cap','Stratégie']]],
['perso','Personnel',[['sante','Santé'],['sport','Sport'],['proches','Relations'],['loisirs','Loisirs'],['voyages','Voyages'],['moi','Développement']]],
['orga','Organisation de vie',[['argent','Argent et patrimoine'],['maison','Logement'],['admin','Administratif'],['routines','Rythme et sommeil'],['equilibre','Temps de travail'],['numerique','Numérique']]]];
const IDEES={ca:[["Chiffre d'affaires annuel",'€'],['Trésorerie de sécurité','mois']],clients:[['Nouveaux clients signés','clients'],['RDV prospects','RDV']],metier:[['Process documentés','process']],reseau:[['Posts LinkedIn publiés','posts'],['Événements professionnels','événements']],former:[['Formations terminées','formations']],cap:[['Plan à 3 ans rédigé','']],
sante:[['Bilans médicaux faits','bilans']],sport:[['Séances de sport','séances']],proches:[['Week-ends avec mes proches','week-ends']],loisirs:[['Livres lus','livres']],voyages:[['Voyages réalisés','voyages']],moi:[['Niveau de langue certifié','']],
argent:[['Épargne de sécurité','€'],['Montant investi','€'],['Abonnements résiliés','']],maison:[['Logement : décision prise','']],admin:[['Documents classés et numérisés','%'],['Assurances et mutuelle renégociées','contrats']],routines:[['Nuits de 7 h ou plus','nuits']],equilibre:[['Semaines de vacances posées','semaines']],numerique:[["Temps d'écran par jour",'h']]};
const STAT=['À étudier','En cours','En attente','Terminé'];
const MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const today=()=>iso(new Date());
const reste=d=>Math.round((new Date(d+'T12:00')-new Date(today()+'T12:00'))/864e5);
const lundi=(n=0)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7+n*7);return iso(d)};
const plus=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return iso(d)};
const nb=n=>(+n||0).toLocaleString('fr-FR',{maximumFractionDigits:1});
const eur=n=>nb(Math.round(+n||0))+' €';
const pct=(a,b)=>b>0?Math.max(0,Math.min(100,Math.round((+a||0)/b*100))):0;
const court=d=>jour(d,{day:'numeric',month:'short',...(d.slice(0,4)!==today().slice(0,4)?{year:'numeric'}:{})});
const by=k=>(a,b)=>(a[k]||'9999')<(b[k]||'9999')?-1:(a[k]||'9999')>(b[k]||'9999')?1:(a.at||0)-(b.at||0);

/* ---------- Données ---------- */
const rang=(a,b)=>(a.o??1e9)-(b.o??1e9);
const goals=()=>list('goal').sort((a,b)=>!!a.done-!!b.done||rang(a,b)||!!b.star-!!a.star||by('due')(a,b));
const projets=()=>list('projet').sort((a,b)=>rang(a,b)||by('due')(a,b));
const avance=g=>g.done?100:+g.cible>0?pct(g.val,g.cible):pct(g.steps.filter(s=>s.d).length,g.steps.filter(s=>s.t.trim()).length);
const tard=x=>!x.done&&x.due&&x.due<today();
function actions(){ // actions libres, actions de projet et étapes d'objectif, au même endroit
  const A=list('action').map(a=>({doc:a.id,t:'title',d:'done',u:'due',title:a.title,done:a.done,due:a.due,at:a.at,o:a.o,proj:a.proj,ref:items.get(a.proj)?.title||'',off:items.get(a.proj)?.stat===3}));
  for(const g of goals())g.steps.forEach((s,i)=>A.push({doc:g.id,i,t:`steps.${i}.t`,d:`steps.${i}.d`,u:`steps.${i}.due`,title:s.t,done:s.d,due:s.due,at:g.at+i,goal:g.id,ref:g.title,off:g.done}));
  return A.sort(by('due'));
}
const ouvertes=()=>actions().filter(a=>!a.done&&!a.off&&a.title.trim());
function defaut(id){return id==='cm-notes'?{kind:'infos',text:''}:id==='covers'?{kind:'covers'}:id==='e-secu'?{kind:'pot',title:'Mon épargne',val:0,at:1}:id[0]==='s'?{kind:'semaine',prio:[0,1,2].map(()=>({t:'',d:false}))}:{kind:'fin'}}
function poser(id,path,v,wait){const o=items.get(id)||defaut(id);items.set(id,o);const k=path.split('.'),f=k.pop();k.reduce((a,x)=>a[x],o)[f]=v;save(id,wait)}
const lire=(id,path)=>path.split('.').reduce((a,x)=>a?.[x],items.get(id)||defaut(id));

/* ---------- Composants ---------- */
const att=(id,path)=>`id="${esc(id+'_'+path.replace(/\./g,'-'))}" data-d="${esc(id)}" data-p="${path}"`;
const txt=(id,path,ph,c='')=>`<textarea rows="1" class="tx ${c}" ${att(id,path)} placeholder="${ph}" aria-label="${ph}">${esc(lire(id,path))}</textarea>`;
const num=(id,path,l)=>`<input type="number" step="any" class="in num" ${att(id,path)} aria-label="${esc(l)}" placeholder="0" value="${lire(id,path)??''}">`;
// Lignes calculées depuis une autre (ex. caution = 5 % du loyer) : b.lie = {de: id de la ligne de base, pct, txt}
const numL=(b,l)=>b.lie?num(b.id,'prevu',l).replace('class="in num"','class="in num lie" readonly tabindex="-1"')+`<span class="lien" title="Calculé : ${esc(b.lie.txt||b.lie.pct+' %')}" aria-label="Calculé : ${esc(b.lie.txt||b.lie.pct+' %')}">*</span>`:num(b.id,'prevu',l);
const lier=(id,v)=>list('poste').filter(b=>b.lie?.de===id).forEach(b=>{const a=v==null||v===''?null:Math.round(+v*b.lie.pct/100);poser(b.id,'prevu',a,500);const y=document.getElementById(b.id+'_prevu');if(y)y.value=a??'';const m=view.querySelector(`[data-mois="${CSS.escape(b.id)}"]`);if(m)m.value=a==null?'':Math.round(a/12*100)/100});
const dat=(id,path,fini)=>{const v=lire(id,path)||'';return `<input type="date" class="in dt ${v&&!fini&&v<today()?'ko':''} ${v?'':'nil'}" ${att(id,path)} aria-label="Échéance" value="${esc(v)}">`};
const chk=(id,path,l)=>`<input type="checkbox" class="ck" ${att(id,path)} aria-label="${esc(l)}" ${lire(id,path)?'checked':''}>`;
const bar=p=>`<div class="bar"><i style="width:${p}%"></i></div>`;
const lig=(n,p,s='')=>`<div class="lav"><span>${n}${s?` <small>${s}</small>`:''}</span><b>${p} %</b>${bar(p)}</div>`;
/* Réglages propres à un compte (document « prive ») : ils restent dans la base, jamais dans le code */
const prive=()=>items.get('prive')||{},animalK=()=>prive().animal?.id||'animal',animalP=()=>'j-'+animalK(),animalNom=()=>prive().animal?.nom||'Animal';
const VOY={includes:id=>['j-dubai','cm-dubai',animalP()].includes(id)};
const x=(a,id,i='')=>`<button class="ib" data-act="${a}" data-id="${esc(id)}" data-i="${i}" aria-label="Supprimer">×</button>`;
const qui=id=>ESP?`<select class="in qui" ${att(id,'qui')} aria-label="Qui s'en occupe"><option value="">À deux</option>${ESP.gens.map(g=>`<option value="${esc(g.user_id)}" ${lire(id,'qui')===g.user_id?'selected':''}>${esc(g.prenom)}</option>`).join('')}</select>`:'';
const FLECHES=false; // boutons ⇄ (mettre en commun) masqués, remettre true pour les revoir
const echange=id=>FLECHES&&ESP?`<button class="ib ech" data-act="passer" data-id="${esc(id)}" aria-label="${estCm(id)?'Passer dans ma partie':'Mettre en commun'}" title="${estCm(id)?'Passer dans ma partie':'Mettre en commun'}">⇄</button>`:'';
/* Titres de séparation dans la to do (kind sep) : déplaçables et renommables, jamais comptés comme des étapes */
const sepL=k=>`<div class="al sepl" data-sid="${esc(k.id)}">${hd(k.title)}<div class="at">${txt(k.id,'title','Titre')}</div></div>`;
const PAYS={fr:['🇫🇷','France'],ae:['🇦🇪','Émirats']};
const pays=id=>{const p=PAYS[lire(id,'pays')];return `<button class="pays ${p?'':'nil'}" data-act="pays" data-id="${esc(id)}" aria-label="${p?`Concerne : ${p[1]}. Changer de pays`:'Choisir le pays concerné'}" title="${p?p[1]:'France ou Émirats ?'}">${p?p[0]:'+'}</button>`};
const ligne=(a,ref=1,dep=0)=>`<div class="al ${a.done?'done':''}" ${dep?`data-sid="${esc(a.doc)}"`:''}>${dep?hd(a.title):''}${dep&&a.proj==='j-dubai'?pays(a.doc):''}${chk(a.doc,a.d,'Fait')}<div class="at">${txt(a.doc,a.t,'Action')}${ref&&a.ref?`<a class="rf" href="#${a.goal?'objectifs':VOY.includes(a.proj)?'dubai':'projets'}">${esc(a.ref)}${a.hint?', '+a.hint:''}</a>`:''}</div>${a.hint&&!ref?`<span class="hint">${a.hint}</span>`:''}${dep&&estCm(a.doc)?qui(a.doc):''}${dat(a.doc,a.u,a.done)}${dep&&['j-dubai','cm-dubai'].includes(a.proj)?echange(a.doc):''}${x(a.goal?'sdel':'adel',a.doc,a.i??'')}</div>`;
const kpi=(l,v,s,c='',h='')=>`<a class="kpi ${c}" ${h?`href="#${h}"`:''}><span>${l}</span><b>${v}</b><small>${s}</small></a>`;
const tete=(t,d='')=>`<div class="ph"><h1>${ti('page:'+route,t)}</h1>${d}</div>`;
const ajout=()=>`<form class="qa" data-form="action"><input class="in" id="qa-t" placeholder="Nouvelle action" aria-label="Nouvelle action" autocomplete="off"><input type="date" class="in dt" id="qa-d" aria-label="Échéance"><select class="in" id="qa-r" aria-label="Rattacher à"><option value="">Sans rattachement</option>${projets().filter(p=>p.stat!==3).map(p=>`<option value="${esc(p.id)}">Projet : ${esc(p.title)}</option>`).join('')}${goals().filter(g=>!g.done).map(g=>`<option value="${esc(g.id)}">Objectif : ${esc(g.title)}</option>`).join('')}</select><button class="btn">Ajouter</button></form>`;

/* ---------- Mode modification ---------- */
/* Tout ce que chacun arrange à sa façon est dans un seul document « mise » : t = titres, b = blocs par page, c = colonnes, obj = colonnes et catégories des objectifs, nav = menu. */
let edit=false;
const mise=()=>items.get('mise')||{kind:'mise'};
function maj(f,wait=0){const o=structuredClone(mise());f(o);items.set('mise',o);save('mise',wait)}
function annulable(msg,f){const av=items.get('mise');maj(f);frais();toast(msg,()=>{if(av)put('mise',av);else{items.delete('mise');save('mise')}show()})}
const nomT=(id,d)=>mise().t?.[id]||d;
const ti=(id,d)=>edit?`<input class="ti" id="${esc('tt_'+id)}" data-tt="${esc(id)}" aria-label="Titre" placeholder="${esc(d)}" value="${esc(nomT(id,d))}">`:esc(nomT(id,d));
const hd=n=>`<button type="button" class="hd" data-hd aria-label="Déplacer ${esc(n||'')}" title="Glisser pour déplacer"><svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true"><circle cx="2" cy="3" r="1.4"/><circle cx="8" cy="3" r="1.4"/><circle cx="2" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="2" cy="13" r="1.4"/><circle cx="8" cy="13" r="1.4"/></svg></button>`;
const zone=(g,k,h,tag='div',c='')=>`<${tag} class="zn2 ${c}" data-sg="${esc(g)}" data-sk="${esc(k)}">${h}</${tag}>`;

/* Colonnes libres */
const COL0={dubai:()=>items.get('cm-dubai')?.cols||PH.map(([t,s],i)=>({id:String(i),t,s})),'cm-dubai':()=>PH.map(([t,s],i)=>({id:String(i),t,s})),animal:()=>GR.map((t,i)=>({id:String(i),t})),projets:()=>STAT.map((t,i)=>({id:String(i),t})),obj:()=>DOM.map(([id,t,cats])=>({id,t,cats:[...cats.map(([id,t])=>({id,t})),...list('cat').filter(k=>k.col===id).sort((a,b)=>a.at-b.at).map(k=>({id:k.id,t:k.title}))]}))};
const cols=k=>(estCm(k)?items.get(k)?.cols:mise().c?.[k])||(k===animalK()?COL0.animal():COL0[k]?COL0[k]():['À faire','En cours','Fait'].map((t,i)=>({id:String(i),t})));
const majCols=(k,f,w)=>estCm(k)?poser(k,'cols',f(structuredClone(cols(k)))||cols(k),w):maj(o=>{o.c??={};const C=structuredClone(cols(k));o.c[k]=f(C)||C},w);
const dans=(k,v)=>{const C=cols(k),s=String(v??0);return C.some(c=>c.id===s)?s:C[0].id};
const nomCol=(k,c)=>edit?`<input class="ti" id="${esc(`ct_${k}_${c.id}`)}" data-ct="${esc(k)}" data-ci="${esc(c.id)}" aria-label="Nom de la colonne" placeholder="Nom de la colonne" value="${esc(c.t)}">`:esc(c.t);
const outCol=(k,c)=>edit?`<div class="oc">${hd(c.t)}<span>Colonne</span>${cols(k).length>1?`<button class="ib" data-ed="coldel" data-k="${esc(k)}" data-id="${esc(c.id)}" aria-label="Supprimer la colonne ${esc(c.t)}">×</button>`:''}</div>`:'';
const plusCol=k=>edit?`<button class="pc" data-ed="coladd" data-k="${esc(k)}">+ Colonne</button>`:'';
const kan=(k,f,c='')=>{const C=cols(k);return `<div class="kw">${zone('col:'+k,k,C.map(c=>`<section class="col ${f(c).c||''}" data-sid="${esc(c.id)}">${outCol(k,c)}${f(c).h}</section>`).join(''),'div','kan '+c).replace('data-sg=',`style="--n:${C.length}" data-sg=`)}${plusCol(k)}</div>`};

/* Blocs */
const TYPES={note:['Note','Du texte libre'],liste:['Liste à cocher','Des lignes à cocher'],colonnes:['Colonnes','Un tableau avec tes propres colonnes'],photo:['Photo','Une image en grand'],chiffre:['Objectif chiffré','Un montant, un but, une barre'],rebours:['Compte à rebours','Une date, les jours qui restent'],titre:['Grand titre','Pour séparer deux parties']};
function bloc(b){
  const id=b.id,t=txt(id,'title',TYPES[b.type][0],'t2');
  if(b.type==='titre')return `<div class="gti">${txt(id,'title','Grand titre','t1')}</div>`;
  if(b.type==='note')return `<section class="pan">${t}<textarea class="tx nt" ${att(id,'text')} placeholder="Écris ici" aria-label="Note">${esc(b.text)}</textarea></section>`;
  if(b.type==='photo')return b.src?`<section class="php"><img src="${esc(photo(b.src))}" alt=""><button class="chg" data-ed="bph" data-id="${esc(id)}">Changer la photo</button></section>`:`<button class="depot" data-ed="bph" data-id="${esc(id)}">Choisir une photo</button>`;
  if(b.type==='chiffre')return `<section class="pan">${t}<div class="gros pt"><b>${nb(b.val)} ${esc(b.unit)}</b>${+b.cible?`<span>sur ${nb(b.cible)} ${esc(b.unit)}</span>`:''}</div>${bar(pct(b.val,b.cible))}<div class="tri" style="margin-top:12px"><label>J'en suis à${num(id,'val',"J'en suis à")}</label><label>Je vise${num(id,'cible','Je vise')}</label><label>Unité<input class="in" ${att(id,'unit')} value="${esc(b.unit)}"></label></div></section>`;
  if(b.type==='rebours'){const n=b.date?reste(b.date):null;return `<section class="pan">${t}<div class="gros pt"><b>${n===null?'–':n>0?`J-${n}`:n===0?"Aujourd'hui":'Passé'}</b></div>${dat(id,'date',1)}</section>`}
  if(b.type==='colonnes'){const C=list('carte').filter(c=>c.bloc===id).sort((a,b)=>rang(a,b)||a.at-b.at);return `<section class="pan">${t}${kan(id,c=>({h:`<h2>${nomCol(id,c)}</h2>${zone('carte:'+id,c.id,C.filter(k=>dans(id,k.col)===c.id).map(k=>`<div class="al ${k.done?'done':''}" data-sid="${esc(k.id)}">${hd(k.title)}${chk(k.id,'done','Fait')}<div class="at">${txt(k.id,'title','À écrire')}</div>${x('kadel',k.id)}</div>`).join(''))}<button class="lk" data-ed="carte" data-k="${esc(id)}" data-id="${esc(c.id)}">+ Ligne</button>`}))}</section>`}
  return `<section class="pan">${t}${b.items.map((s,i)=>`<div class="al ${s.d?'done':''}">${chk(id,`items.${i}.d`,'Fait')}<div class="at">${txt(id,`items.${i}.t`,'À écrire')}</div><button class="ib" data-ed="lidel" data-id="${esc(id)}" data-i="${i}" aria-label="Supprimer la ligne">×</button></div>`).join('')}<button class="lk" data-ed="liadd" data-id="${esc(id)}">+ Ligne</button></section>`;
}
const borne=w=>Math.max(3,Math.min(12,+w||6));
let derniers=[]; // blocs de la page affichée, pour garder l'ordre complet en sauvant
let pageB='accueil'; // page de blocs affichée (Dubaï en a deux : ensemble et ma partie)
const REPLI=['dubai','dubai-nous'];
const repli=(p,b)=>{if(edit||!REPLI.includes(p)||['hero',animalK()].includes(b.id))return b.h;const k='replie:'+p+':'+b.id,m=b.h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/),t=(m?m[1].replace(/<[^>]+>/g,'').trim():'')||b.n;
  return `<details class="gd rp" data-rp="${esc(k)}" ${localStorage.getItem(k)==='1'?'':'open'}><summary class="gsum"><b class="gti">${esc(t)}</b><span class="gin"></span><span class="gch" aria-hidden="true">⌄</span></summary>${b.h}</details>`};
function blocs(p,L){
  pageB=p;
  const conf=mise().b?.[p]||[],pos=id=>{const i=conf.findIndex(c=>c.id===id);return i>=0?i:id==='horo'?conf.findIndex(c=>c.id==='hero')+.5:id==='cycle'?pos('horo')+.2:999};
  const A=[...L.filter(b=>b&&b.h),...list('bloc').filter(b=>b.page===p).sort((a,b)=>a.at-b.at).map(b=>({id:b.id,n:b.title||TYPES[b.type][0],w:['colonnes','titre'].includes(b.type)?12:6,h:bloc(b),perso:1}))].map(b=>{const c=conf.find(c=>c.id===b.id);return {...b,w:borne(c?.w||b.w),off:!!c?.off}}).map((b,i)=>[b,i]).sort((a,b)=>pos(a[0].id)-pos(b[0].id)||a[1]-b[1]).map(a=>a[0]);
  derniers=A.map(b=>({id:b.id,w:b.w,off:b.off}));const V=A.filter(b=>!b.off),H=A.filter(b=>b.off);
  return (edit?`<div class="eb"><b>Mode modification</b><span>Glisse par les points, renomme en cliquant sur les titres.</span><button class="btn lt" data-ed="menu">+ Ajouter un bloc</button>${conf.length?'<button class="btn lt" data-ed="raz">Remettre comme au début</button>':''}<button class="btn lt" data-ed="style">Mon style</button><button class="btn lt" data-ed="anniv">Anniversaire et horoscope</button>${prive().proprio?'<button class="btn lt" data-ed="demandes">Demandes d\'accès</button>':''}<button class="btn lt" data-ed="tel">Sur mon téléphone</button><button class="btn lt" data-ed="sortir">Se déconnecter</button><button class="btn" data-ed="fin">Terminé</button>${H.length?`<div class="mq">Masqués : ${H.map(b=>`<button data-ed="montrer" data-id="${esc(b.id)}">${esc(b.n)} +</button>`).join('')}</div>`:''}</div>`:'')+
  `<div class="grille${mise().egal?.includes(p)?' egal':''}" data-sg="bloc" data-sk="${esc(p)}">${V.map(b=>`<div class="bl ${b.w<=4?'pt4':''}" data-sid="${esc(b.id)}" style="--w:${b.w}"><div class="bi">${edit?`<div class="bt">${hd(b.n)}<span>${esc(b.n)}</span><button class="ib" data-ed="moins" data-id="${esc(b.id)}" ${b.w<=3?'disabled':''} aria-label="Rétrécir ${esc(b.n)}" title="Rétrécir">−</button><button class="ib" data-ed="plus" data-id="${esc(b.id)}" ${b.w>=12?'disabled':''} aria-label="Élargir ${esc(b.n)}" title="Élargir">+</button><button class="ib" data-ed="${b.perso?'suppr':'cacher'}" data-id="${esc(b.id)}" aria-label="${b.perso?'Supprimer':'Masquer'} ${esc(b.n)}" title="${b.perso?'Supprimer':'Masquer'}">×</button></div>`:''}${repli(p,b)}</div></div>`).join('')}</div>`;
}
const majBlocs=f=>o=>{o.b??={};o.b[pageB]=f(structuredClone(derniers))};
const caler=b=>{const h=b.firstElementChild.getBoundingClientRect().height;b.style.gridRowEnd='span '+Math.max(1,Math.ceil((h+12)/4))};
const roB=new ResizeObserver(L=>{for(const e of L)if(e.target.isConnected)caler(e.target.parentElement)});
function ranger2(){roB.disconnect();for(const b of view.querySelectorAll('.bl')){caler(b);roB.observe(b.firstElementChild)}}

/* Glisser-déposer : un seul moteur pour blocs, colonnes, catégories, objectifs, tâches et menu */
let dep=null;
const puce=document.createElement('div');puce.id='puce';puce.hidden=true;document.body.append(puce);
const ids=z=>[...z.children].filter(c=>c.dataset.sid).map(c=>c.dataset.sid);
addEventListener('pointerdown',e=>{
  const h=e.target.closest?.('[data-hd]');if(!h||e.button)return;const el=h.closest('[data-sid]'),z=el?.parentElement;if(!z?.dataset.sg)return;
  e.preventDefault();h.focus({preventScroll:true});dep={el,z,g:z.dataset.sg,id:el.dataset.sid,x:e.clientX,y:e.clientY,n:h.getAttribute('aria-label').replace('Déplacer ','')};
});
function viser(x,y){
  let n=document.elementFromPoint(x,y);const g=dep.g;
  for(;n&&n!==document.body;n=n.parentElement){
    if(n===dep.el)return null;
    if(n.dataset.sid&&n.parentElement?.dataset.sg===g)return {t:n,z:n.parentElement};
    if(n.dataset.sg===g)return {z:n};
    if(n.matches('.col,.cat')){const z=n.querySelector(`[data-sg="${CSS.escape(g)}"]`);if(z&&!dep.el.contains(z))return {z}}
  }
  return null;
}
const net0=()=>document.querySelectorAll('.avx,.apx,.avy,.apy,.vise').forEach(n=>n.classList.remove('avx','apx','avy','apy','vise'));
addEventListener('pointermove',e=>{
  if(!dep)return;const d=dep;if(!d.on){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;d.on=1;document.body.classList.add('glisse');d.el.classList.add('part');puce.textContent=d.n||'Élément';puce.hidden=false;d.def=setInterval(()=>{const v=d.cy<70?-12:d.cy>innerHeight-70?12:0;if(v)scrollBy(0,v)},16)}
  d.cy=e.clientY;puce.style.transform=`translate(${e.clientX+14}px,${e.clientY+10}px)`;net0();const v=viser(e.clientX,e.clientY);d.but=null;if(!v)return;
  if(!v.t){v.z.classList.add('vise');d.but={z:v.z};return}
  const q=v.t.getBoundingClientRect(),hor=d.g.startsWith('col:')||(d.g==='bloc'&&q.width<v.z.getBoundingClientRect().width*.85),ap=hor?e.clientX>q.x+q.width/2:e.clientY>q.y+q.height/2;
  v.t.classList.add((ap?'ap':'av')+(hor?'x':'y'));d.but={z:v.z,t:v.t.dataset.sid,ap};
});
function finir(ok){
  const d=dep;dep=null;if(!d)return;clearInterval(d.def);net0();document.body.classList.remove('glisse');d.el.classList.remove('part');puce.hidden=true;if(!ok||!d.on||!d.but)return;
  const L=ids(d.but.z).filter(i=>i!==d.id),i=d.but.t===undefined?L.length:L.indexOf(d.but.t)+(d.but.ap?1:0);L.splice(i,0,d.id);
  deposer(d.g,d.but.z.dataset.sk,L,d.id);
}
addEventListener('pointerup',()=>finir(true));addEventListener('pointercancel',()=>finir(false));
addEventListener('keydown',e=>{
  if(e.key==='Escape'&&dep)return finir(false);const h=e.target.closest?.('[data-hd]');if(!h||!e.key.startsWith('Arrow'))return;e.preventDefault();
  const el=h.closest('[data-sid]'),z=el.parentElement,L=ids(z),i=L.indexOf(el.dataset.sid),n=i+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1);if(n<0||n>=L.length)return;
  L.splice(n,0,L.splice(i,1)[0]);deposer(z.dataset.sg,z.dataset.sk,L,el.dataset.sid);document.querySelector(`[data-sg="${CSS.escape(z.dataset.sg)}"]>[data-sid="${CSS.escape(el.dataset.sid)}"] [data-hd]`)?.focus();
});
const trier=(L,C)=>L.map(i=>C.find(c=>c.id===i)).filter(Boolean);
function deposer(g,k,L,id){
  const champ=(f,v)=>L.forEach((i,n)=>{const d=items.get(i);if(!d)return;const ch=d.o!==n||(i===id&&f&&Object.entries(v).some(([a,b])=>d[a]!==b));d.o=n;if(i===id&&f)Object.assign(d,v);if(ch)save(i)});
  if(g==='bloc')maj(majBlocs(B=>[...trier(L,B),...B.filter(b=>!L.includes(b.id))]));
  else if(g==='nav')maj(o=>{o.nav=L});
  else if(g==='col:obj')maj(o=>{o.obj=trier(L,structuredClone(OBJ()))});
  else if(g.startsWith('col:'))majCols(k,C=>trier(L,C));
  else if(g==='cat')maj(o=>{const O=structuredClone(OBJ()),de=O.find(c=>c.cats.some(a=>a.id===id)),cat=de.cats.find(a=>a.id===id);if(de.id!==k)for(const b of list('goal'))if(b.col===de.id&&b.cat===id){items.get(b.id).col=k;save(b.id)}de.cats=de.cats.filter(a=>a!==cat);const C=O.find(c=>c.id===k);C.cats=trier(L,[...C.cats,cat]);o.obj=O});
  else if(g==='goal'){const [col,cat]=k.split('/');champ(1,{col,cat})}
  else if(g==='proj')champ(1,{stat:isNaN(+k)?k:+k});
  else if(g.startsWith('act:'))champ(1,{ph:isNaN(+k)?k:+k});
  else if(g.startsWith('carte:'))champ(1,{col:k});
  else if(g==='poste'){const [f,c]=k.split('|');champ(1,{freq:f==='an'?'an':'',...(c!=='autre'?{cat:c}:{})})}
  else if(g==='prio'){const s=items.get(k);if(s&&L.length===s.prio.length){s.prio=L.map(i=>s.prio[+i]);save(k)}}
  else if(g==='achat')champ(1,{cat:k});
  else champ(0);
  bas=false;frais();
}
/* Boutons du mode modification */
const roue=$('#roue');
function modifier(v){edit=v;document.body.classList.toggle('edit',v);roue.setAttribute('aria-pressed',v);roue.title=v?'Terminer les modifications':'Modifier la page';adding=null;show()}
roue.addEventListener('click',()=>modifier(!edit));
document.addEventListener('click',e=>{if(edit&&e.target.closest('.grille a,#nav a'))e.preventDefault()},true);
document.addEventListener('input',e=>{
  const d=e.target.dataset,v=e.target.value;
  if(d.tt)maj(o=>{o.t??={};if(v.trim())o.t[d.tt]=v;else delete o.t[d.tt]},500);
  else if(d.np){items.get(d.np).title=v;save(d.np,500)}
  else if(d.ct==='obj')maj(o=>{o.obj=structuredClone(OBJ());o.obj.find(c=>c.id===d.ci).t=v},500);
  else if(d.ct)majCols(d.ct,C=>{C.find(c=>c.id===d.ci).t=v},500);
  else if(d.kt)maj(o=>{o.obj=structuredClone(OBJ());for(const c of o.obj)for(const a of c.cats)if(a.id===d.kt&&c.id===d.ci)a.t=v},500);
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList?.contains('ti'))e.target.blur()});
/* Un montant ne change que si on le tape : ni la molette, ni les flèches du clavier ne le touchent */
const chiffre=e=>e?.type==='number';
document.addEventListener('wheel',()=>{const a=document.activeElement;if(chiffre(a))a.blur()},{capture:true,passive:true});
document.addEventListener('keydown',e=>{if(chiffre(e.target)&&(e.key==='ArrowUp'||e.key==='ArrowDown'))e.preventDefault()},true);
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ed]');if(!b)return;const {ed,id,k,i}=b.dataset,B=items.get(id);
  if(ed==='fin')return modifier(false);
  if(ed==='style')return monStyle();
  if(ed==='anniv')return demanderAnniv();
  if(ed==='tel')return installer();
  if(ed==='demandes')return demandes();
  if(ed==='invitee'){sb.from('demandes').update({invitee:b.checked}).eq('id',+id).then(r=>{if(r.error)toast('Pas enregistré, réessaie.');else alerteDemandes(true)});return}
  if(ed==='menu'){$('#dlg').innerHTML=`<h2>Ajouter un bloc</h2><div class="mods">${Object.entries(TYPES).map(([t,[n,s]])=>`<button data-ed="bloc" data-id="${t}">${n}<small>${s}</small></button>`).join('')}</div><button class="lk" data-fermer>Annuler</button>`;return $('#dlg').showModal()}
  if(ed==='bloc'){const n='k-'+uid();$('#dlg').close();put(n,{kind:'bloc',page:pageB,type:id,title:'',at:Date.now(),...(id==='liste'?{items:[{t:'',d:false}]}:id==='chiffre'?{unit:'€'}:{})});maj(majBlocs(L=>[...L,{id:n,w:['colonnes','titre'].includes(id)?12:6,off:false}]));frais();const el=view.querySelector(`[data-sid="${n}"]`);el?.scrollIntoView({block:'center'});return el?.querySelector('textarea')?.focus()}
  if(ed==='moins'||ed==='plus'){maj(majBlocs(L=>L.map(c=>c.id===id?{...c,w:borne(c.w+(ed==='plus'?1:-1))}:c)));frais();return view.querySelector(`[data-ed="${ed}"][data-id="${id}"]`)?.focus()}
  if(ed==='cacher')return annulable('Bloc masqué.',majBlocs(L=>L.map(c=>c.id===id?{...c,off:true}:c)));
  if(ed==='montrer'){maj(majBlocs(L=>L.map(c=>c.id===id?{...c,off:false}:c)));return frais()}
  if(ed==='raz')return annulable('Page remise comme au début.',o=>{delete o.b[pageB]});
  if(ed==='suppr')return drop(id,'Bloc supprimé.',show);
  if(ed==='coladd'){const n='d'+uid(),C={id:n,t:'Nouvelle colonne'};if(k==='obj')maj(o=>{o.obj=[...structuredClone(OBJ()),{...C,cats:[]}]});else majCols(k,L=>[...L,C]);frais();const f=document.getElementById(`ct_${k}_${n}`);f?.focus();return f?.select()}
  if(ed==='coldel'&&estCm(k)){const av=structuredClone(cols(k));majCols(k,C=>C.filter(c=>c.id!==id));frais();return toast('Colonne supprimée pour vous deux.',()=>{poser(k,'cols',av);show()})}
  if(ed==='coldel')return annulable('Colonne supprimée. Son contenu est passé dans la première.',o=>{if(k==='obj')o.obj=OBJ().filter(c=>c.id!==id);else{o.c??={};o.c[k]=cols(k).filter(c=>c.id!==id)}});
  if(ed==='catdel')return annulable('Catégorie supprimée. Ses objectifs sont gardés.',o=>{o.obj=structuredClone(OBJ());const c=o.obj.find(c=>c.id===k);c.cats=c.cats.filter(a=>a.id!==id)});
  if(ed==='cacherp')return annulable('Page retirée du menu.',o=>{o.navoff=[...(o.navoff||[]),id]});
  if(ed==='montrerp'){maj(o=>{o.navoff=(o.navoff||[]).filter(a=>a!==id)});return frais()}
  if(ed==='carte'){const n='q-'+uid();put(n,{kind:'carte',bloc:k,col:id,title:'',done:false,at:Date.now()});return frais(n+'_title')}
  if(ed==='bph'){vers='bloc:'+id;return $('#file').click()}
  if(ed==='liadd'){B.items.push({t:'',d:false});save(id);return frais(`${id}_items-${B.items.length-1}-t`)}
  if(ed==='lidel'){B.items.splice(+i,1);save(id);return frais()}
});

/* ---------- Photos ---------- */
const U=(id,w=1400)=>`https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format`;
const COV={accueil:U('1653554604030-995729757eb0'),pro:U('1648795181234-3d7d6e53840f',800),perso:U('1720118509152-2df877673bee',800),orga:U('1700226034367-2fb120f48dfa',800),dubai:U('1511530163412-158137b5d7a3')};
/* Accueil : une de ses photos par jour (choix « auto »), sauf si elle en a fixé une */
const PHOTOS=()=>{const C=items.get('covers')||{},A=(items.get('album')?.srcs||[]).filter(x=>/^https:/.test(x)),s=JSON.stringify([items.get('album')?.srcs,Object.values(C),list('photo').map(f=>f.src),list('bloc').map(b=>b.src)]);return [...new Set([...A,...(s.match(/sb:[\w./-]+/g)||[])])]};
const duJour=()=>{const P=PHOTOS();return P.length?P[Math.floor(Date.parse(today())/864e5)%P.length]:''};
const couv=k=>{const c=items.get('covers')?.[k];return k==='accueil'&&(!c||c==='auto')?duJour():c};
const cov=k=>`<img src="${esc(photo(couv(k)||COV[k]||U(CHOIX[k.charCodeAt(k.length-1)%6],800)))}" alt=""><button class="chg" data-act="cov" data-id="${k}">Changer la photo</button>`;
const CHOIX=['1792121041373-48bc4cb213ca','1678630208878-b74754fb3c4d','1767713421795-ca09a9d05c38','1637730826933-54287f79e1c3','1740120424442-ccd013ec9581','1482881497185-d4a9ddbe4151','1511530163412-158137b5d7a3','1671618802338-682e248b48e8'];
function choisir(k){
  const L=[...(items.get('album')?.srcs||[]),...CHOIX.map(i=>U(i,1400)),...(COV[k]?[COV[k]]:[])];
  $('#dlg').innerHTML=`<h2>Choisir une photo</h2><div class="rgl"><button class="btn" data-mac="${k}">Prendre une photo sur cet appareil</button>${k==='accueil'?`<button class="btn lt" data-src="auto" data-k="accueil">Une photo différente chaque jour</button>`:''}</div><div class="chx">${[...new Set(L)].map(s=>`<button data-src="${esc(s)}" data-k="${k}" aria-label="Choisir cette photo"><img src="${esc(photo(s.replace('w=1400','w=400')))}" alt=""></button>`).join('')}</div><button class="lk" data-fermer>Annuler</button>`;$('#dlg').showModal();
}
let vers=null; // où ranger la photo choisie : une couverture ou la galerie Dubaï
async function ranger(files,ou){
  for(const f of files){
    const cm=ou==='galerie'&&ESP&&volet==='nous';
    try{say('Ajout de la photo…');const {src}=await api('POST','/api/image',f,cm?'commun/'+ESP.id:'');
      if(ou==='galerie')put((cm?'cm-f-':'f-')+uid(),{kind:'photo',proj:cm?'cm-dubai':'j-dubai',src,at:Date.now()});else if(ou.startsWith('bloc:'))poser(ou.slice(5),'src',src);else poser('covers',ou,src);
      frais()}catch(e){say('Photo non ajoutée. Essaie en JPG ou PNG.',true);toast('Photo non ajoutée. Essaie en JPG ou PNG.')}
    if(ou!=='galerie')break;
  }
}

/* ---------- Styles : quiz ville, tenue, salon ; le thème ne touche que le compte connecté ---------- */
const STYLES={
 feutre:{n:'Feutré',d:'Chocolat, caramel, lampes tamisées',f:"'Cormorant Garamond'",sa:"'Instrument Sans'",w:500,r:18,bg:'#120d0a',fg:'#f5eadb',c:['#2a1f18','#d9ae7c','#efe2d0'],p:['1770970389629-86cac3ef3e12','1777448067392-235aec6a10e4','1606425288528-4cebbfc69de7']},
 corporate:{n:'Corporate',d:'Net, structuré, bleu marine',f:"'Inter'",sa:"'Inter'",w:700,ls:'-.03em',r:6,bg:'#f3f5f8',fg:'#0b1f3a',c:['#0b1f3a','#1f5fd6','#ffffff'],p:['1463096351051-3cf0a64d4079','1693625700727-b548ca8f5679','1563253746-350a0a877afa']},
 editorial:{n:'Éditorial',d:'Façon magazine, noir et rouge',f:"'Playfair Display'",sa:"'Libre Franklin'",w:700,st:'italic',r:0,bg:'#ffffff',fg:'#0a0a0a',c:['#0a0a0a','#d0021b','#f2efe9'],p:['1504019853082-9a4cb128c1ef','1603189343302-e603f7add05a','1567016376408-0226e4d0c1ea']},
 minimal:{n:'Minimal',d:'Lignes, béton, zéro superflu',f:"'Space Grotesk'",sa:"'Space Grotesk'",w:500,tt:'uppercase',ls:'.08em',r:0,bg:'#f1efea',fg:'#111111',c:['#111111','#e5e2db','#77736b'],p:['1520529890308-f503006340b4','1483366774565-c783b9f70e2c','1682418460503-fe7ee0513023']},
 studio:{n:'Studio',d:'Graphite et orange, énergie',f:"'Archivo'",sa:"'Archivo'",w:800,ls:'-.04em',r:11,bg:'#141414',fg:'#f2f2f2',c:['#262626','#ff6a1a','#f2f2f2'],p:['1617761141732-d481912af1a9','1600068485133-e0ef65324a22','1504270856906-58da8a7e7102']},
 parisienne:{n:'Parisienne',d:'Ivoire, noir, trench beige',f:"'Italiana'",sa:"'Jost'",w:400,tt:'uppercase',ls:'.12em',r:5,bg:'#f4efe6',fg:'#1a1a1a',c:['#1a1a1a','#9c7b55','#e8dcc8'],p:['1581262177533-1b1760b87952','1592327877233-90b9bfd92e48','1725034474154-b4108c93bd3b']},
 riviera:{n:'Riviera',d:'Villa rose, bleu méditerranée',f:"'DM Serif Display'",sa:"'Karla'",w:400,r:26,bg:'#f7f3ec',fg:'#16324f',c:['#16324f','#2f6fa3','#f3d9d3'],p:['1763226950354-b04f6101acd1','1625158244856-e5e20f733c1f','1562955867-2dd0bbe7a35c']},
 vanille:{n:'Vanille',d:'Crème, latte, tout en douceur',f:"'Fraunces'",sa:"'Nunito Sans'",w:400,st:'italic',r:30,bg:'#f5efe6',fg:'#4a3b2e',c:['#4a3b2e','#b08a5e','#ead9c0'],p:['1676487861497-621848f548a6','1629580626780-7fe7fb0523e9','1631679706909-1844bbd07221']},
 oldmoney:{n:'Old money',d:'Vert anglais, cuir et or',f:"'EB Garamond'",sa:"'EB Garamond'",w:500,r:3,bg:'#0f1a15',fg:'#f1ead8',c:['#1f3028','#c6a15b','#f1ead8'],p:['1740596261028-29a7ad308157','1784130625975-d2c81b9a8277','1713891896907-b1ce4ee8c341']},
 cerise:{n:'Cerise',d:'Bordeaux, velours, soirées',f:"'Bodoni Moda'",sa:"'Manrope'",w:500,tt:'uppercase',ls:'.04em',r:12,bg:'#160a0c',fg:'#f6e9e4',c:['#2e1517','#d4566a','#f3e4df'],p:['1552076170-3b3f5c8fe1c6','1562349486-3355f0c8cefa','1629470937909-ee84ace7b885']}};
const theme=()=>STYLES[mise().theme]?mise().theme:'feutre';
const habiller=t=>{if(t&&t!=='feutre')document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme};
let apercu=null;const appliquerTheme=()=>habiller(apercu||mise().theme);
/* Mettre l'appli sur son téléphone : guide pas à pas selon l'appareil */
let invitInstall=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();invitInstall=e});
const PARTAGE='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
const PLUS='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const POINTS='<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
const installee=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function installer(apres){
  const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1),android=/Android/.test(ua),
    dansAppli=/Instagram|FBAN|FBAV|TikTok|Snapchat|LinkedInApp/.test(ua),safari=ios&&/Safari/.test(ua)&&!/CriOS|FxiOS|EdgiOS/.test(ua),lien=location.origin+location.pathname;
  const pas=L=>`<ol class="etapes">${L.map(([ic,t])=>`<li><span class="ic">${ic}</span><span>${t}</span></li>`).join('')}</ol>`;
  let corps;
  if(installee())corps=`<p>C'est déjà fait : tu es dans l'appli. 🎉</p>`;
  else if(dansAppli)corps=`<p>Tu es dans le navigateur d'Instagram (ou d'une autre appli). Il faut d'abord ouvrir la page dans ${ios?'Safari':'Chrome'} :</p>${pas([[POINTS,`Touche les <b>trois petits points</b> en haut à droite`],['↗',`Choisis <b>« Ouvrir dans ${ios?'Safari':'le navigateur'} »</b>`],['✓','Connecte-toi, puis reviens ici avec la petite roue : « Sur mon téléphone »']])}`;
  else if(ios)corps=(safari?'':`<p>Sur iPhone, ça marche mieux depuis <b>Safari</b>. Copie le lien et ouvre-le dans Safari :</p><p class="lien">${esc(lien)}</p>`)+pas([[PARTAGE,`Touche le bouton <b>Partager</b> (le carré avec la flèche), en bas de l'écran${safari?'':' de Safari'}`],[PLUS,`Fais défiler et choisis <b>« Sur l'écran d'accueil »</b>`],['✓','Touche <b>« Ajouter »</b> en haut à droite']])+`<p>L'icône <b>Ma vie</b> apparaît à côté de tes applis. Ouvre-la depuis là : plein écran, et tu restes connectée.</p>`;
  else if(android)corps=(invitInstall?`<p>Un seul geste :</p><button class="btn" data-inst>Installer Ma vie</button>`:pas([[POINTS,'Touche les <b>trois petits points</b> en haut à droite de Chrome'],[PLUS,'Choisis <b>« Ajouter à l\'écran d\'accueil »</b> ou <b>« Installer l\'application »</b>'],['✓','Confirme avec <b>« Installer »</b>']]))+`<p>L'icône <b>Ma vie</b> apparaît avec tes applis. Ouvre-la depuis là.</p>`;
  else corps=`<p>Tu es sur un ordinateur. Pour l'avoir dans ta poche, ouvre ce lien sur ton téléphone et connecte-toi avec le même e-mail et le même mot de passe :</p><p class="lien">${esc(lien)}</p><p>Puis touche la petite roue, <b>« Sur mon téléphone »</b>, et suis les étapes. Tout ce que tu notes ici apparaît aussi là-bas.</p>`;
  const Q=document.createElement('div');Q.id='quiz';Q.className='inst';document.body.append(Q);
  Q.innerHTML=`<p class="pas">Dernière étape</p><h1>Mets Ma vie sur ton téléphone</h1>${corps}<div class="qbar"><button class="btn" data-fin>${apres?'C\'est bon, on y va':'Fermer'}</button></div>`;
  Q.querySelector('[data-inst]')?.addEventListener('click',async()=>{invitInstall.prompt();await invitInstall.userChoice;invitInstall=null;Q.remove();apres?.()});
  Q.querySelector('[data-fin]').onclick=()=>{Q.remove();apres?.()};
}

/* Demandes d'accès (page acces.html) : visibles par la propriétaire seule (règle de la base) */
async function alerteDemandes(muet){if(!prive().proprio)return;const {count}=await sb.from('demandes').select('id',{count:'exact',head:true}).eq('invitee',false);
  document.body.classList.toggle('demandes',!!count);if(count&&!muet)toast(count===1?'1 nouvelle demande d\'accès : petite roue, « Demandes d\'accès ».':`${count} nouvelles demandes d'accès : petite roue, « Demandes d'accès ».`)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)alerteDemandes()});
async function demandes(){
  const {data,error}=await sb.from('demandes').select('id,prenom,email,le,invitee').order('le',{ascending:false});
  const L=error?[]:data;
  $('#dlg').innerHTML=`<h2>Demandes d'accès</h2><p class="nul">Pour inviter : Supabase, Authentication, Add user, Send invitation, avec l'e-mail. Puis coche « invitée ».</p>${L.length?`<div class="dem">${L.map(d=>`<label><input type="checkbox" data-ed="invitee" data-id="${d.id}" ${d.invitee?'checked':''}><span><b>${esc(d.prenom)}</b> ${esc(d.email)}<small>${new Date(d.le).toLocaleDateString('fr-FR')}</small></span></label>`).join('')}</div>`:'<p>Aucune demande pour l\'instant.</p>'}<p><a class="lk" href="https://supabase.com/dashboard/project/nkbncnrrsllrvdhjpuvp/auth/users" target="_blank" rel="noopener">Ouvrir Supabase</a></p><button class="lk" data-fermer>Fermer</button>`;
  $('#dlg').showModal();
}
/* Choisir son style : 10 cartes, l'appli se met au style choisi en direct */
function choixStyle(fin,depuis){
  const Q=document.createElement('div');Q.id='quiz';document.body.append(Q);let t=depuis?theme():null;
  const carte=([k,s])=>`<button class="sty" data-t="${k}" aria-pressed="${k===t}" style="--s-bg:${s.bg};--s-n:${s.fg};--s-r:${s.r}px;--s-f:${s.f},serif;--s-sans:${s.sa},sans-serif;--s-tw:${s.w};--s-tt:${s.tt||'none'};--s-ls:${s.ls||'normal'};--s-st:${s.st||'normal'}"><img src="${U(s.p[0],500)}" alt=""><div><b>${s.n}</b><small>${s.d}</small><i>${s.c.map(x=>`<u style="background:${x}"></u>`).join('')}</i></div></button>`;
  Q.innerHTML=`<p class="pas">${depuis?'Mon style':'Bienvenue'}</p><h1>Choisis ton style</h1><p>Couleurs, typo, formes et photos. Touche une carte pour voir ton appli à ce style, tu pourras en changer quand tu veux dans la petite roue.</p><div class="styles">${Object.entries(STYLES).map(carte).join('')}</div><div class="qbar">${depuis?'<button class="btn lt" data-x>Annuler</button>':''}<button class="btn" data-ok ${t?'':'disabled'}>Je prends ce style</button></div>`;
  Q.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{t=b.dataset.t;apercu=t;habiller(t);Q.querySelectorAll('[data-t]').forEach(x=>x.setAttribute('aria-pressed',x===b));Q.querySelector('[data-ok]').disabled=false});
  Q.querySelector('[data-x]')?.addEventListener('click',()=>{apercu=null;Q.remove();appliquerTheme()});
  Q.querySelector('[data-ok]').onclick=async()=>{Q.remove();await fin(t);apercu=null;appliquerTheme()};
}
function monStyle(){choixStyle(async t=>{maj(o=>{o.theme=t});const S=STYLES[t];const o=structuredClone(items.get('covers')||{kind:'covers'});['pro','perso','orga'].forEach((k,i)=>{if(!o[k]||/unsplash/.test(o[k]))o[k]=U(S.p[i])});items.set('covers',o);save('covers');appliquerTheme();show()},true)}

/* ---------- Épargne ---------- */
const EP='e-secu',ep=()=>items.get(EP)||{val:0}; // une seule épargne
// Remet les lignes liées d'accord avec leur ligne de base (loyer vidé = caution, commission et taxe vides)
const synchroLies=()=>list('poste').forEach(b=>{if(!b.lie)return;const v=items.get(b.lie.de)?.prevu,a=v==null||v===''?null:Math.round(+v*b.lie.pct/100);if((b.prevu??null)!==a)poser(b.id,'prevu',a,300)});
const postes=()=>{synchroLies();return list('poste').filter(b=>!estCm(b.id)).sort((a,b)=>rang(a,b)||a.at-b.at)};
const envies=()=>list('envie').sort((a,b)=>!!a.done-!!b.done||rang(a,b)||a.at-b.at);
const somme=(L,k)=>L.reduce((s,x)=>s+(+x[k]||0),0);
const epargne=()=>({total:+ep().val||0,cible:+ep().cible||0,coussin:+ep().coussin||0});
let regle=false; // petite roue : modifier l'objectif
let epMod=''; // montant en cours de modification : 'val' (épargne) ou 'avenir' (vide = calcul automatique)
const CRAY='<span class="cray" aria-hidden="true">✎</span>';
let AV=null; // recettes à encaisser, lues dans l'outil du Mac
const lireAv=async()=>{
  AV=items.get('avenir')||null;if(!AV)return; // seulement sur le Mac
  try{const a=await (await duMac('/api/avenir')).json();if(!a.ok)return;const v={kind:'avenir',ok:true,taux:a.taux,frais:a.frais,recettes:a.recettes.map(x=>({montant:x.montant,facture:x.facture})),maj:today()};
    if(JSON.stringify({...v,maj:0})!==JSON.stringify({...AV,maj:0})||AV?.maj!==v.maj)put('avenir',v);AV=v}catch(e){}
};
const net=m=>m*(1-(AV?.taux||0)/100),pocheAuto=()=>AV?.ok?Math.max(0,net(brutAv())-(AV.frais||0)):0,avMain=()=>ep().avenir!=null&&ep().avenir!=='',poche=()=>avMain()?+ep().avenir||0:pocheAuto(),brutAv=()=>somme(AV?.recettes||[],'montant');
const gros=()=>{const e=epargne();return `<div class="gros">${epMod==='val'?num(EP,'val','Mon épargne'):`<button class="epm" data-act="epmod" data-k="val" title="Modifier"><b>${eur(e.total)}</b>${CRAY}</button>`}${e.cible?`<span>sur ${eur(e.cible)}</span>`:''}</div>${e.cible?bar(pct(e.total,e.cible)):''}`};
function listeEnvies(){
  const E=envies(),V=E.filter(e=>!e.done),D=+items.get('j-dubai')?.mis||0,tot=somme(V,'prix'),mis=somme(V,'mis'),libre=epargne().total-mis-D,n=poche();
  return `<section class="pan"><h2>${ti('b:envies',"Ma liste d'envies")}</h2><div class="mois"><div><span>Il me faut en tout</span><b>${eur(tot)}</b></div><div><span>Déjà réparti</span><b>${eur(mis)}</b></div><div><span>Reste à répartir${D?`, ${eur(D)} gardés pour Dubaï`:''}</span><b class="${libre<0?'ko':''}">${eur(libre)}</b></div>${n?`<div><span>Avec l'argent à venir</span><b>${eur(libre+n)}</b></div>`:''}</div>${tot?lig('Toute ma liste',pct(mis,tot),`il manque ${eur(Math.max(0,tot-mis))}`):''}
${E.length?zone('ordre','envie',E.map(e=>{const p=e.done?100:pct(e.mis,e.prix);return `<article class="env ${e.done?'done':''}" data-sid="${esc(e.id)}">${hd(e.title)}${chk(e.id,'done','Acheté')}<div class="at">${txt(e.id,'title','Envie','t2')}</div><label>Prix (€)${num(e.id,'prix','Prix')}</label><label>J'y mets (€)${num(e.id,'mis',"J'y mets")}</label><div class="lav"><span>${e.done?'Acheté':+e.prix?(+e.mis||0)>=e.prix?'Financé':`Il manque ${eur(e.prix-(+e.mis||0))}`:'Prix à fixer'}</span><b>${p} %</b>${bar(p)}</div>${x('vdel',e.id)}</article>`}).join(''),'div','envs'):''}
<form class="qa" data-form="envie"><input class="in" id="qv" placeholder="Nouvelle envie : sac, voyage, canapé…" aria-label="Nouvelle envie" autocomplete="off"><input type="number" step="any" min="0" class="in num" id="qv-p" placeholder="Prix" aria-label="Prix" style="width:120px"><button class="btn">Ajouter</button></form></section>`;
}
/* L'épargne remplit d'abord le coussin de sécurité, puis le projet */
function parts(){
  const e=epargne();if(!e.coussin)return '';
  const c=Math.min(e.total,e.coussin),v=Math.max(0,e.cible-e.coussin),r=Math.max(0,e.total-e.coussin);
  const t=(nom,a,b,s)=>`<button class="epcase" data-act="regle" title="Modifier"><span>${nom}</span><b>${eur(a)}</b><small>${b?`sur ${eur(b)}`:''}${s}</small>${b?bar(pct(a,b)):''}</button>`;
  return `<div class="epcases">${t('Coussin de sécurité',c,e.coussin,c>=e.coussin?' · bloqué':` · manque ${eur(e.coussin-c)}`)}${t(items.has('j-dubai')?'Objectif Dubaï':'Le reste',r,v,'')}</div>`;
}
function finances(){
  const f=items.get('fin')||{},reste=(+f.rev||0)-(+f.charges||0);
  return tete('Épargne')+blocs('epargne',[{id:'ep',n:'Mon épargne',w:12,h:`<section class="pan creme ro"><div class="ph" style="margin:0;min-height:0"><h2>${ti('b:ep','Mon épargne')}</h2><span class="rg">${regle?`<label>Objectif global (€)${num(EP,'cible','Objectif global')}</label><label>Coussin (€)${num(EP,'coussin','Coussin de sécurité')}</label>`:''}<button class="ib" data-act="regle" aria-expanded="${regle}" aria-label="Modifier mon objectif" title="Modifier mon objectif"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/><circle cx="12" cy="12" r="6.6"/></svg></button></span></div><div class="epd"><div>${gros()}${epMod==='avenir'?`<p class="avm"><label>À venir : ${num(EP,'avenir','À venir').replace('placeholder="0"',`placeholder="${Math.round(pocheAuto())}"`)}</label>${pocheAuto()?`<small>Laisse vide pour le calcul automatique (${eur(pocheAuto())})</small>`:''}</p>`:pocheAuto()||avMain()?`<p><button class="epm" data-act="epmod" data-k="avenir" title="Modifier">À venir : <b>${eur(poche())}</b>${CRAY}</button>${!avMain()&&AV?.maj&&AV.maj!==today()?` <small>au ${court(AV.maj)}</small>`:''}</p>`:''}</div>${parts()}</div><form class="vers" data-form="verser" data-id="${EP}"><input type="number" step="any" class="in num" id="v-${EP}" placeholder="Montant" aria-label="Montant"><button class="btn">Ajouter</button><button class="btn lt" name="moins" value="1">Retirer</button></form></section>`},{id:'envies',n:"Liste d'envies",w:12,h:listeEnvies()},{id:'mois',n:'Mois type',w:12,h:`<section class="pan"><h2>${ti('b:mois','Mon mois type')}</h2><div class="mois"><label>Je gagne (€)${num('fin','rev','Je gagne')}</label><label>Charges fixes (€)${num('fin','charges','Charges fixes')}</label><div><span>Il me reste</span><b class="${reste<0?'ko':''}">${+f.rev?eur(reste):'–'}</b></div></div></section>`}]);
}

/* ---------- Routines ---------- */
let decal=0;
const hab=()=>list('habit').sort((a,b)=>rang(a,b)||a.at-b.at);
const score=(h,l)=>[...Array(7)].filter((_,i)=>h.days?.[plus(l,i)]).length;
const taux=l=>{const H=hab();return H.length?pct(H.reduce((s,h)=>s+Math.min(score(h,l),+h.but||7),0),H.reduce((s,h)=>s+(+h.but||7),0)):null};
function habitudes(){
  const l=lundi(decal),J=[...Array(7)].map((_,i)=>plus(l,i)),t=today(),H=hab(),r=taux(l);
  return tete('Routines',`<div class="nv"><button class="btn lt" data-act="sem" data-i="-1" aria-label="Semaine précédente">‹</button><strong>Semaine du ${court(l)}${r===null?'':` : ${r} %`}</strong><button class="btn lt" data-act="sem" data-i="1" aria-label="Semaine suivante" ${decal>=0?'disabled':''}>›</button></div>`)+blocs('routines',[{id:'routines',n:'Routines',w:12,h:
  (H.length?`<section class="pan sc"><table class="tb hb"><thead><tr><th>Routine</th>${J.map(j=>`<th class="${j===t?'now':''}">${jour(j,{weekday:'short'})} ${+j.slice(8)}</th>`).join('')}<th>Fait</th><th>Cible / sem.</th><th></th></tr></thead><tbody class="zn2" data-sg="ordre" data-sk="habit">${H.map(h=>{const s=score(h,l),b=+h.but||7;return `<tr data-sid="${esc(h.id)}"><td><div class="ch0">${hd(h.title)}${txt(h.id,'title','Routine')}</div></td>${J.map(j=>`<td><input type="checkbox" class="ck" id="${esc(h.id)}_${j}" data-hj="${j}" data-h="${esc(h.id)}" aria-label="${esc(h.title)}, ${jour(j)}" ${h.days?.[j]?'checked':''} ${j>t?'disabled':''}></td>`).join('')}<td class="${s>=b?'ok':''}"><b>${s}</b></td><td><input type="number" min="1" max="7" class="in num" ${att(h.id,'but')} aria-label="Cible par semaine" value="${b}"></td><td>${x('hdel',h.id)}</td></tr>`}).join('')}</tbody></table></section>`:'')+
  `<form class="qa" data-form="habit"><input class="in" id="qh" placeholder="Nouvelle routine, par exemple Sport" aria-label="Nouvelle routine" autocomplete="off"><label class="il">Fois par semaine <input type="number" min="1" max="7" class="in num" id="qb" value="3"></label><button class="btn">Ajouter</button></form>`}]);
}

/* ---------- Objectifs ---------- */
function objectif(g){
  const o=open.has(g.id),id=g.id,n=g.steps.filter(s=>s.t.trim()).length,d=g.steps.filter(s=>s.t.trim()&&s.d).length,ch=+g.cible>0,nu=!o&&!ch&&!n&&!g.due; // rien à résumer : juste « ⋯ »
  return `<article class="goal ${g.done?'done':''}" data-sid="${esc(id)}"><div class="row">${hd(g.title)}${chk(id,'done','Atteint')}${txt(id,'title','Objectif','t')}<button class="ib" data-act="star" data-id="${esc(id)}" aria-pressed="${!!g.star}" aria-label="Prioritaire" title="Prioritaire">${g.star?'★':'☆'}</button>${nu?`<button class="ib" data-act="open" data-id="${esc(id)}" aria-expanded="false" aria-label="Détails : ${esc(g.title)}" title="Détails">⋯</button>`:''}</div>
${nu?'':`<button class="res" data-act="open" data-id="${esc(id)}" aria-expanded="${o}">${ch||n?bar(avance(g)):''}<span class="rl"><b>${ch?`${nb(g.val)} / ${nb(g.cible)} ${esc(g.unit)}`:n?`${d} / ${n} étapes`:''}</b><span class="${tard(g)?'ko':''}">${[ch||n?avance(g)+' %':'',o?'Fermer':g.due?court(g.due):''].filter(Boolean).join(', ')}</span></span></button>`}
${o?`<div class="plan"><div>${g.steps.map((s,i)=>ligne({doc:id,i,t:`steps.${i}.t`,d:`steps.${i}.d`,u:`steps.${i}.due`,done:s.d,goal:id},0)).join('')}<button class="lk" data-act="sadd" data-id="${esc(id)}">+ Étape</button></div><label>Pour quand${dat(id,'due',g.done)}</label><div class="tri"><label>J'en suis à${num(id,'val','Actuel')}</label><label>Je vise${num(id,'cible','Cible')}</label><label>Unité<input class="in" ${att(id,'unit')} value="${esc(g.unit)}" placeholder="€, séances"></label></div><button class="lk" data-act="gdel" data-id="${esc(id)}">Supprimer l'objectif</button></div>`:''}</article>`;
}
const OBJ=()=>mise().obj||COL0.obj();
function objectifs(){
  const G=goals(),O=OBJ(),ou=g=>O.some(c=>c.id===g.col)?g.col:O[0].id;
  const formG=(k,id)=>adding===k?`<form class="qg" data-form="goal" data-id="${esc(k)}"><input class="in" id="qg" placeholder="Écris ton objectif" aria-label="Objectif" autocomplete="off"><div class="sug">${(IDEES[id]||[]).map(([t,u])=>`<button type="button" data-act="idee" data-id="${esc(t)}" data-i="${esc(u)}">${esc(t)}</button>`).join('')}</div><input type="hidden" id="qg-u"><button class="btn">Ajouter</button></form>`:'';
  const colo=({id:c,t,cats})=>{
    const M=G.filter(g=>ou(g)===c),f=M.filter(g=>g.done).length,seuls=M.filter(g=>!cats.some(a=>a.id===g.cat)),k0=c+'/';
    return `<section class="col" data-sid="${esc(c)}">${edit?`<div class="oc">${hd(t)}<span>Colonne</span>${O.length>1?`<button class="ib" data-ed="coldel" data-k="obj" data-id="${esc(c)}" aria-label="Supprimer la colonne ${esc(t)}">×</button>`:''}</div>`:''}<div class="cov">${cov(c)}<h2>${edit?`<input class="ti" id="${esc('ct_obj_'+c)}" data-ct="obj" data-ci="${esc(c)}" aria-label="Nom de la colonne" value="${esc(t)}">`:esc(t)}</h2>${M.length?`<span>${f?`${f} atteint${f>1?'s':''} sur ${M.length}`:`${M.length} objectif${M.length>1?'s':''}`}</span>`:''}</div><div class="in2">${zone('goal',k0,seuls.map(objectif).join(''),'div',seuls.length?'':'vd')}${formG(k0,'')}${zone('cat',c,cats.map(({id,t})=>{const l=M.filter(g=>g.cat===id),k=c+'/'+id;
      return `<div class="cat ${l.length?'':'vide'}" data-sid="${esc(id)}"><div class="ch">${edit?hd(t):''}<h3>${edit?`<input class="ti" id="${esc('kt_'+c+id)}" data-kt="${esc(id)}" data-ci="${esc(c)}" aria-label="Nom de la catégorie" value="${esc(t)}">`:esc(t)}</h3><span>${edit?`<button class="ib" data-ed="catdel" data-k="${esc(c)}" data-id="${esc(id)}" aria-label="Supprimer ${esc(t)}">×</button>`:`<button class="ib" data-act="add" data-id="${esc(k)}" aria-expanded="${adding===k}" aria-label="Ajouter un objectif : ${esc(t)}">${adding===k?'−':'+'}</button>`}</span></div>${zone('goal',k,l.map(objectif).join(''),'div',l.length?'':'vd')}${formG(k,id)}</div>`}).join(''))}${adding===c+'/new'?`<form class="qa" data-form="cat" data-id="${esc(c)}"><input class="in" id="qg" placeholder="Nom de la catégorie" aria-label="Nom de la catégorie" autocomplete="off"><button class="btn">Créer</button></form>`:`<div class="bas">${cats.length?'':`<button class="lk" data-act="add" data-id="${esc(k0)}">+ Objectif</button>`}${cats.length||edit?`<button class="lk" data-act="add" data-id="${esc(c)}/new">+ Catégorie</button>`:''}</div>`}</div></section>`};
  return tete('Mes objectifs 2027')+blocs('objectifs',[{id:'ep',n:'Épargne',w:12,h:`<a class="pan creme ep" href="#epargne"><h2>${ti('b:ep','Mon épargne')}</h2>${gros()}</a>`},{id:'cols',n:'Objectifs',w:12,h:`<div class="kw"><div class="cols" style="--n:${O.length}" data-sg="col:obj" data-sk="obj">${O.map(colo).join('')}</div>${plusCol('obj')}</div>`}]);
}

/* ---------- Dubaï ---------- */
const depart=()=>(ESP&&items.get('cm-dubai')?.due)||items.get('j-dubai')?.due||'';
/* Dubaï à deux : « Ensemble » est partagé (éléments cm-…), « Ma partie » reste dans les docs privés de chacune */
let volet='moi';
const autres=()=>ESP.gens.filter(g=>g.user_id!==moi.id).map(g=>g.prenom).join(' et ');
const communs=()=>list('poste').filter(b=>estCm(b.id)).sort((a,b)=>rang(a,b)||a.at-b.at);
const payePar=(L,u)=>L.reduce((s,b)=>s+(+b.paye?.[u]||0),0);
/* Première ouverture : chacune démarre avec sa propre partie */
function amorcer(){
  if(!ESP||!items.has('cm-dubai')||items.has('j-dubai')||vide())return;
  put('j-dubai',{kind:'projet',title:'Dubaï',stat:0,due:'',at:1});
  [['Visa et conditions de résidence','0'],['Statut de mon activité et impôts','0'],['Assurance santé','2']].forEach(([title,ph],i)=>put('a-d'+i,{kind:'action',title,done:false,due:'',proj:'j-dubai',ph:+ph,at:i}));
  ['Visa et démarches','Vols et déménagement','Assurance santé','Réserve pour les premiers mois'].forEach((title,i)=>put('b-d'+i,{kind:'poste',title,at:i}));
}
/* Faire passer une étape ou un poste de sa partie au commun, et inversement */
function passer(id){
  const v=items.get(id),c=estCm(id);if(!v)return;const n=structuredClone(v),act=v.kind==='action',neuf=(c?'':'cm-')+(act?'a-':'b-')+uid();delete n.o;
  if(act){n.proj=c?'j-dubai':'cm-dubai';if(c)delete n.qui;else n.qui=''}
  else if(c){if(ESP.gens.some(g=>g.user_id!==moi.id&&+v.paye?.[g.user_id]))return toast(`${autres()} a déjà payé sur ce poste : il reste en commun.`);n.paye=+v.paye?.[moi.id]||null}
  else n.paye=+v.paye?{[moi.id]:+v.paye}:{};
  put(neuf,n);items.delete(id);save(id,1500);frais();
  toast(c?'Passé dans ta partie, en privé.':`Mis en commun avec ${autres()}.`,()=>{put(id,v);items.delete(neuf);save(neuf,1500);show()});
}
function comptes(B){
  const P=ESP.gens.map(g=>({...g,p:payePar(B,g.user_id)})),t=P.reduce((s,g)=>s+g.p,0),m=t/P.length,doit=P.filter(g=>g.p<m-.5),recoit=P.filter(g=>g.p>m+.5);
  return `<section class="pan"><h2>${ti('cm:comptes','Nos comptes')}</h2><div class="mois">${P.map(g=>`<div><span>${esc(g.prenom)} a payé</span><b>${eur(g.p)}</b></div>`).join('')}</div><p class="bil">${!t?'Rien de payé pour le moment.':!doit.length?'Vous êtes à égalité.':doit.map(g=>`<b>${esc(g.prenom)}</b> doit <b>${eur(m-g.p)}</b> à <b>${esc(recoit.map(r=>r.prenom).join(' et '))}</b>`).join('<br>')}</p><p class="nul">Tout ce qui est commun est compté moitié-moitié.</p></section>`;
}
function ensemble(A,B,fait){
  const tot=somme(B,'prevu'),paye=ESP.gens.reduce((s,g)=>s+payePar(B,g.user_id),0),F=list('photo').filter(f=>estCm(f.id)).sort((a,b)=>a.at-b.at),G=ESP.gens;
  return blocs('dubai-nous',[
{id:'date',n:'Date de départ',w:12,h:`<section class="pan barre b3"><label>Date de départ visée${dat('cm-dubai','due')}</label>${lig('Étapes communes',pct(fait,A.length),`${fait} sur ${A.length}`)}${lig('Budget commun payé',pct(paye,tot),tot?`${eur(paye)} sur ${eur(tot)}`:'à chiffrer')}</section>`},
{id:'route',n:'Étapes communes',w:12,h:`<h2 class="st">${ti('cm:route','À faire ensemble')}</h2>${kan('cm-dubai',c=>{const l=A.filter(a=>dans('cm-dubai',items.get(a.doc).ph)===c.id).sort(rang),f=l.filter(a=>a.done).length;return {c:'phs '+(l.length&&f===l.length?'fini':''),h:`<h2>${nomCol('cm-dubai',c)}</h2>${c.s?`<small>${esc(c.s)}</small>`:''}${lig(`${f} sur ${l.length}`,pct(f,l.length))}${zone('act:cm-dubai',c.id,l.map(a=>ligne(a,0,1)).join(''))}<button class="lk" data-act="ndadd" data-i="${esc(c.id)}">+ Étape</button>`}})}`},
{id:'budget',n:'Budget commun',w:7,h:`<section class="pan sc"><h2>${ti('cm:budget','Budget commun')}</h2><table class="tb duo2"><thead><tr><th>Poste</th><th>Prévu (€)</th>${G.map(g=>`<th>${esc(g.prenom)} a payé</th>`).join('')}<th></th></tr></thead><tbody class="zn2" data-sg="ordre" data-sk="cm-poste">${B.map(b=>`<tr data-sid="${esc(b.id)}"><td><div class="ch0">${hd(b.title)}${txt(b.id,'title','Poste')}</div></td><td>${num(b.id,'prevu','Prévu')}</td>${G.map(g=>`<td>${num(b.id,'paye.'+g.user_id,`${g.prenom} a payé`)}</td>`).join('')}<td>${x('bdel',b.id)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td>${eur(tot)}</td>${G.map(g=>`<td>${eur(payePar(B,g.user_id))}</td>`).join('')}<td></td></tr><tr><td>Par personne</td><td>${eur(tot/G.length)}</td><td colspan="${G.length+1}"></td></tr></tfoot></table><button class="lk" data-act="nbadd">+ Poste commun</button></section>`},
{id:'comptes',n:'Nos comptes',w:5,h:comptes(B)},
{id:'notes',n:'Infos et contacts',w:5,h:`<section class="pan"><h2>${ti('cm:notes','Infos et contacts')}</h2><textarea class="in zn" ${att('cm-notes','text')} placeholder="Liens, adresses, contacts, idées à partager" aria-label="Infos et contacts partagés">${esc(items.get('cm-notes')?.text)}</textarea></section>`},
{id:'photos',n:'Photos',w:12,h:`<div class="ph" style="margin:10px 0"><h2 class="st" style="margin:0">${ti('cm:photos','Nos photos')}</h2><button class="btn" data-act="gal">Ajouter des photos</button></div>${F.length?`<div class="gal">${F.map(f=>`<figure><img src="${esc(photo(f.src))}" alt="">${x('fdel',f.id)}</figure>`).join('')}</div>`:'<button class="depot" data-act="gal">Vos photos à deux : quartiers, appartements, adresses</button>'}`}]);
}
function dubaiAdeux(){
  const A=actions().filter(a=>a.proj==='cm-dubai'),B=communs(),tot=somme(B,'prevu'),fait=A.filter(a=>a.done).length,d=depart(),carte=carteOk()&&volet!=='moi',nous=!carte&&volet==='nous',m=nous||carte?null:dubaiMoi({part:tot/ESP.gens.length,paye:payePar(B,moi.id)}),corps=carte?carteVue():nous?ensemble(A,B,fait):m.html;
  const ong=(v,t)=>`<button role="tab" data-act="volet" data-id="${v}" aria-selected="${volet===v}">${t}</button>`;
  if(carte)return `<div class="volets" role="tablist">${ong('moi','Ma partie')}${ong('carte','Carte de Dubaï')}</div>${corps}`;
  const S=[['Départ visé',d?(reste(d)>0?`J-${reste(d)}`:court(d)):'À fixer'],...(nous?[['Budget commun',tot?eur(tot):'À chiffrer'],['Par personne',tot?eur(tot/ESP.gens.length):'À chiffrer'],['Étapes communes',`${fait} sur ${A.length}`]]:[['Ma 1re année, tout compris',m.tot?eur(m.tot):'À chiffrer'],['Gardé pour Dubaï',eur(m.mis)],['Mon avancement',m.glob+' %']])];
  return `<section class="hero">${cov('dubai')}<div><h1>${ti('page:dubai','Dubaï')}</h1><dl>${S.map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div></section><div class="volets" role="tablist">${ong('moi','Ma partie')}${carteOk()?ong('carte','Carte de Dubaï'):ong('nous','Ensemble')}</div><p class="nul vis">${nous?`Partagé avec ${esc(autres())} : vous voyez et modifiez la même chose.`:`Rien que pour toi : ${esc(autres())} ne voit pas cette partie.${FLECHES?' Le bouton ⇄ met une ligne en commun.':''}`}</p>${corps}`;
}
/* Ce que l'autre change arrive tout seul, sans recharger */
const canon=o=>JSON.stringify(o,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1)):v);
async function suivre(){
  const libreM=()=>ESP&&moi&&!document.hidden&&!pending.size&&!drag&&!dep&&!$('#dlg').open;
  if(route!=='dubai'||!libreM())return;
  try{const t=tick,N=await lireCommun();if(t!==tick||!libreM())return;await signer(JSON.stringify(N).match(/sb:[\w./-]+/g)||[]);let ch=false;
    for(const k of [...items.keys()])if(estCm(k)&&!(k in N)){items.delete(k);ch=true}
    for(const k in N)if(canon(N[k])!==canon(items.get(k))){items.set(k,N[k]);ch=true}
    if(ch){if(typing())stale=true;else frais()}}catch(e){}
}
setInterval(suivre,8000);addEventListener('hashchange',()=>setTimeout(suivre,50));

const repere=a=>{const k=items.get(a.doc),d=depart();return d&&!a.done&&!a.due&&k?.av!=null?(k.des?`entre le ${court(plus(d,-k.des))} et le ${court(plus(d,-k.av))}`:`${k.av<0?'vers':'avant'} le ${court(plus(d,-k.av))}`):''};
const limite=a=>a.due||(repere(a)?plus(depart(),-items.get(a.doc).av):'');
const GR=['Papiers','Santé','Voyage','Sur place'];
function animal(p,A){
  const K=animalK(),J=animalP(),N=esc(animalNom()),g=items.get(J);if(!g)return '';const ph=a=>dans(K,items.get(a.doc).ph),f=A.filter(a=>a.done).length;
  const suite=A.filter(a=>!a.done).sort((a,b)=>(items.get(b.doc).av??-999)-(items.get(a.doc).av??-999))[0];
  const hint=repere;
  const ouvert=edit||localStorage.getItem('animalOuvert')==='1',P=pct(f,A.length);
  return `<details class="gd" data-gd ${ouvert?'open':''}><summary class="gsum">${items.get('covers')?.[K]?`<img src="${esc(photo(items.get('covers')?.[K]))}" alt="">`:'<span class="ansp">🐾</span>'}<b class="gti">${ti('b:'+K,animalNom())}</b><span class="gin">${P} % prêt à partir${suite?` · prochaine étape : ${esc(suite.title)}`:' · tout est prêt'}</span><span class="gch" aria-hidden="true">⌄</span></summary><section class="pan anim"><div class="gp">${items.get('covers')?.[K]?`<img src="${esc(photo(items.get('covers')[K]))}" alt="${N}"><button class="chg" data-act="cov" data-id="${esc(K)}">Changer la photo</button>`:`<button class="depot" data-act="cov" data-id="${esc(K)}">Ajouter sa photo</button>`}</div><div><div class="gros pt"><b>${pct(f,A.length)} %</b><span>prêt à partir, ${f} étapes sur ${A.length}</span></div>${bar(pct(f,A.length))}<p>${suite?`Prochaine étape : <b>${esc(suite.title)}</b>${hint(suite)?', '+hint(suite):''}`:'Tout est prêt.'}</p><div class="tri"><label>Race<input class="in" ${att(J,'race')} value="${esc(g.race)}"></label><label>Poids (kg)${num(J,'poids','Poids')}</label><label>Numéro de puce<input class="in" ${att(J,'puce')} value="${esc(g.puce)}"></label><label>Dernier vaccin rage<input type="date" class="in dt" ${att(J,'rage')} value="${esc(g.rage)}"></label></div></div></section>
${kan(K,c=>{const l=A.filter(a=>ph(a)===c.id).sort(rang),d=l.filter(a=>a.done).length;return {c:'phs '+(l.length&&d===l.length?'fini':''),h:`<h2>${nomCol(K,c)}</h2>${lig(`${d} sur ${l.length}`,pct(d,l.length))}${zone('act:'+K,c.id,l.map(a=>ligne({...a,hint:hint(a)},0,1)).join(''))}<button class="lk" data-act="gadd" data-i="${esc(c.id)}">+ Étape</button>`}})}
<p class="nul">Règles relevées le 8 décembre 2026, à faire confirmer par ton vétérinaire avant de réserver : <a href="https://www.moccae.gov.ae/" target="_blank" rel="noopener">ministère émirien</a>, <a href="https://anivetvoyage.com/?p=952" target="_blank" rel="noopener">Anivetvoyage</a>.${p.due?'':' Fixe une date de départ plus haut : chaque étape affichera sa date limite.'}</p></details>`;
}
const nbtn=b=>`<button class="nb ${b.note?'a':''}" data-act="bnote" data-id="${esc(b.id)}" title="${b.note?'Voir mes notes':'Ajouter une note'}" aria-label="Notes sur ${esc(b.title||'ce poste')}">${b.note?'●':'✎'}</button>`;
function noteB(id){const o=items.get(id);if(!o)return;const d=$('#dlg');d.innerHTML=`<h2>${esc(o.title||'Notes')}</h2><textarea class="in" id="ntb" data-nid="${esc(id)}" rows="8" placeholder="Devis, contacts, liens, ce que tu veux" aria-label="Notes">${esc(o.note||'')}</textarea><div style="text-align:right;margin-top:12px"><button class="btn" data-fermer>Fermer</button></div>`;d.dataset.nb='1';d.showModal();$('#ntb').focus()}
const CATS=()=>[['papiers','Papiers et visa','🛂','visa, Emirates ID, banque, traductions','renouvellement du visa'],['voyage','Voyage','✈️','billets, bagages, déménagement','allers-retours en France'],['logement','Logement','🏠','caution, agence, premier loyer, meubles','loyer, eau et électricité, internet'],['sante','Santé et assurance','🩺','assurance, visite médicale','assurance santé, mutuelle'],['activite','Activité','💼','licence, création de la société, comptable','licence, comptable, impôts'],[animalK(),animalNom(),'🐾','vétérinaire, vol, cage','vaccins, vétérinaire, licence'],['courant','Vie courante','☕','','téléphone, abonnements, sorties'],['reserve','Réserve','🪙','premiers mois sur place, imprévus','imprévus']];
const catDe=b=>CATS().some(c=>c[0]===b.cat)?b.cat:'autre';
const mois=b=>{const v=+lire(b.id,'prevu');return v?Math.round(v/12*100)/100:''};
const tabD=(U,an,extra,foot)=>{const pm=an===2;const G=[...CATS().filter(c=>(!pm&&(an?c[4]:c[3])&&!(!an&&c[0]==='sante'))||U.some(b=>b.cat===c[0])),...(U.some(b=>catDe(b)==='autre')?[['autre','À classer','✦','','']]:[])];
  return `<table class="tb tbb tbd ${an?'tba':''}"><thead><tr><th>Poste</th>${an?`<th>${pm?'Par mois':'Par an'} (€)</th>`:'<th>Prix (€)</th>'}<th></th></tr></thead>${G.map(([k,n,em,ex1,ex2])=>{const L=U.filter(b=>catDe(b)===k),t=somme(L,'prevu'),ex=an?ex2:ex1;return `<tbody class="zn2 cat" data-sg="poste" data-sk="${an?'an':'un'}|${k}"><tr class="gc"><td><span class="em" aria-hidden="true">${em}</span>${esc(n)}${!L.length&&ex?`<small>${esc(ex)}</small>`:''}</td><td>${t?eur(pm?t/12:t):''}</td><td>${k!=='autre'?`<button class="ib gp2" data-act="badd" data-c="${k}" ${an?'data-f="an"':''} title="Ajouter dans ${esc(n)}" aria-label="Ajouter dans ${esc(n)}">+</button>`:''}</td></tr>${L.map(b=>`<tr data-sid="${esc(b.id)}"><td><div class="ch0">${hd(b.title)}${txt(b.id,'title','Poste')}${nbtn(b)}${an===1?`<button class="pchip ${b.paie==='an'?'a':''}" data-act="bpaie" data-id="${esc(b.id)}" title="Changer : payé chaque mois ou une fois par an">${b.paie==='an'?'1×/an':'par mois'}</button>`:''}</div></td><td>${pm?`<input type="number" step="any" class="in num${b.lie?' lie':''}" data-mois="${esc(b.id)}" aria-label="Par mois" placeholder="0" value="${mois(b)}"${b.lie?' readonly tabindex="-1"':''}>`:numL(b,an?'Par an':'Prix')}</td><td>${x('bdel',b.id)}</td></tr>`).join('')}</tbody>`}).join('')}${extra?`<tbody>${extra}</tbody>`:''}<tfoot><tr>${foot}<td></td></tr></tfoot></table>`};
const tabB=(L,vers,extra,foot)=>`<table class="tb tbb"><thead><tr><th>Poste</th><th>Prix (€)</th><th></th></tr></thead><tbody class="zn2" data-sg="ordre" data-sk="poste">${L.map(b=>`<tr data-sid="${esc(b.id)}"><td><div class="ch0">${hd(b.title)}${txt(b.id,'title','Poste')}${nbtn(b)}</div></td><td>${num(b.id,'prevu','Prix')}</td><td>${x('bdel',b.id)}</td></tr>`).join('')}${extra||''}</tbody><tfoot><tr>${foot}<td></td></tr></tfoot></table>`;
const PH=[['Étudier','Les règles, les coûts, la faisabilité'],['Tester','Un séjour sur place en conditions réelles'],['Préparer','Papiers, activité, logement'],['Partir','Installation et premiers mois']];
/* Contacts Dubaï (kind contact) : cabinets, assurances… rangés par décision, le détail s'ouvre au clic */
const CTS=[['oui','Retenu'],['doute','En hésitation'],['non','Non retenu']],ctOuverts=new Set();
const ctStat=k=>CTS.some(c=>c[0]===k.stat)?k.stat:'doute';
const contact=k=>{const f=(n,p,ph)=>`<div class="ctf"><span>${n}</span>${txt(k.id,p,ph)}</div>`;return `<details class="ctc" data-ctc="${esc(k.id)}" ${ctOuverts.has(k.id)?'open':''}><summary><b>${esc(k.title||'Sans nom')}</b><span>${esc(k.quoi||'')}</span><button class="ib" data-act="ctmod" data-id="${esc(k.id)}" aria-label="Modifier" title="Modifier">✎</button>${x('ctdel',k.id)}</summary><div class="ctd">${f('Nom','title','Entreprise')}${f('Pour quoi','quoi','Visa, assurance, comptable…')}${f('Interlocuteurs','qui','Qui tu as eu')}${f('Coordonnées','tel','Téléphone, mail')}${f('Prix','prix','Tarifs annoncés')}${f('Prochaine étape','suite','Rendez-vous, devis attendu…')}${f('Pourquoi','pourquoi','Ce qui te plaît ou te freine')}${f('Notes','note','Questions posées, infos utiles')}<div class="ctf"><span>Décision</span><select class="in" ${att(k.id,'stat')} aria-label="Décision">${CTS.map(([v,n])=>`<option value="${v}" ${ctStat(k)===v?'selected':''}>${n}</option>`).join('')}</select></div></div></details>`};
const contacts=()=>{const L=list('contact').sort((a,b)=>(a.at||0)-(b.at||0));return `<div class="cts">${CTS.map(([v,n])=>{const G=L.filter(k=>ctStat(k)===v);return G.length?`<h3 class="ctg ${v}">${ti('ct:'+v,n)} <small>${G.length}</small></h3>${G.map(contact).join('')}`:''}).join('')}<button class="lk" data-act="ctadd">+ Contact</button></div>`};
function dubai(){
  if(ESP&&items.has('cm-dubai')&&items.has('j-dubai'))return dubaiAdeux();
  return dubaiMoi();
}
function dubaiMoi(duo=null){
  const id='j-dubai',p0=items.get(id),p=p0&&{...p0,due:depart()};if(!p)return tete('Dubaï')+'<button class="btn" data-act="dnew">Recréer le projet</button>';
  const A=actions().filter(a=>a.proj===id),B=postes(),BU=B.filter(b=>b.freq!=='an'),an1=somme(B.filter(b=>b.freq==='an'),'prevu'),ach=achB(),tot=somme(B,'prevu')+(duo?.part||0)+ach.plus,paye=somme(B,'paye')+(duo?.paye||0)+ach.paye,e={val:p.mis},F=list('photo').filter(f=>!estCm(f.id)).sort((a,b)=>a.at-b.at),C=list('cond').sort((a,b)=>rang(a,b)||a.at-b.at),ph=a=>dans('dubai',items.get(a.doc).ph),fait=A.filter(a=>a.done).length,ok=C.filter(c=>c.done).length,GA=actions().filter(a=>a.proj===animalP()),gf=GA.filter(a=>a.done).length,LI=[['Étapes',pct(fait,A.length),`${fait} sur ${A.length}`],['1re année',pct((+e?.val||0)+paye,tot),tot?`${eur((+e?.val||0)+paye)} sur ${eur(tot)}`:'à chiffrer'],...(items.has(animalP())?[[esc(animalNom()),pct(gf,GA.length),`${gf} sur ${GA.length}`]]:[])],glob=Math.round(LI.reduce((s,l)=>s+l[1],0)/LI.length),manque=tot-paye-(+e?.val||0);
  const L=blocs('dubai',[!duo&&{id:'hero',n:'Bandeau',w:12,h:`<section class="hero">${cov('dubai')}<div><h1>${ti('page:dubai','Dubaï')}</h1><dl><div><dt>Départ visé</dt><dd>${p.due?(reste(p.due)>0?`J-${reste(p.due)}`:court(p.due)):'À fixer'}</dd></div><div><dt>Ma 1re année, tout compris</dt><dd>${tot?eur(tot):'À chiffrer'}</dd></div><div><dt>Gardé pour Dubaï</dt><dd>${eur(e?.val)}</dd></div><div><dt>Avancement</dt><dd>${glob} %</dd></div></dl></div></section>`},{id:'av',n:'Avancement',w:12,h:`<section class="pan quatre">${LI.map(l=>lig(...l)).join('')}</section>`},{id:'date',n:'Date et décision',w:12,h:`<section class="pan barre ${duo&&!carteOk()?'b3':''}">${duo&&!carteOk()?'':`<label>Date de départ visée${dat(duo?'cm-dubai':id,'due')}</label>`}<label>${duo?'Ma décision':'Décision'}<select class="in" ${att(id,'go')}>${['En réflexion','Go','No go'].map((n,i)=>`<option value="${i}" ${(+p.go||0)===i?'selected':''}>${n}</option>`).join('')}</select></label><div class="fi"><span>${!tot?'Remplis le budget pour voir où tu en es':manque<=0?'Ta 1re année est mise de côté':`1re année mise de côté à ${pct((+e?.val||0)+paye,tot)} %, il manque ${eur(manque)}${p.due&&reste(p.due)>0?`, soit ${eur(Math.ceil(manque/Math.max(1,Math.floor(reste(p.due)/30.4))))} par mois d'ici le départ`:''}`}</span>${bar(pct((+e?.val||0)+paye,tot))}</div><label>Part de mon épargne (€)${num(id,'mis','Part de mon épargne')}</label></section>`},{id:'route',n:'Feuille de route',w:12,h:`<h2 class="st">${ti('b:route','Feuille de route')}</h2>${kan('dubai',c=>{const l=A.filter(a=>ph(a)===c.id).sort(rang),f=l.filter(a=>a.done).length;return {c:'phs '+(l.length&&f===l.length?'fini':''),h:`<h2>${nomCol('dubai',c)}</h2>${c.s?`<small>${esc(c.s)}</small>`:''}${lig(`${f} sur ${l.length}`,pct(f,l.length))}${zone('act:dubai',c.id,[...l,...list('sep').filter(k=>dans('dubai',k.ph)===c.id)].sort(rang).map(a=>a.kind==='sep'?sepL(a):ligne(a,0,1)).join(''))}<button class="lk" data-act="dadd" data-i="${esc(c.id)}">+ Étape</button>`}})}`},{id:'budget',n:'Pour partir',w:6,h:(()=>{const U=B.filter(b=>b.freq!=='an'),pu=somme(U,'prevu')+(duo?.part||0)+ach.plus,yu=somme(U,'paye')+(duo?.paye||0);return `<section class="pan"><h2>${ti('b:depart','Pour partir')}</h2>${lig('Ma 1re année mise de côté',LI[1][1],LI[1][2])}<p class="nul bsub">Ce qui se paye une fois, au départ</p>${tabD(U,0,(carteOk()?`<tr class="achr"><td><a class="acl" href="#achats">${SAC(16)} ${esc(titreP('achats'))}</a>${ach.env.length?`<small class="ace">${envA(ach.env)}</small>`:''}</td><td>${eur(ach.plus)}</td><td></td></tr>`:'')+(duo?`<tr class="part"><td>Ma moitié du budget commun</td><td>${eur(duo.part)}</td><td></td></tr>`:''),`<td>Total pour partir</td><td>${eur(pu)}</td>`)}</section>`})()},{id:'budan',n:'Chaque année',w:6,h:(()=>{const N=B.filter(b=>b.freq==='an'),an=somme(N,'prevu'),NM=N.filter(b=>b.paie!=='an'),am=somme(NM,'prevu'),aa=an-am,pm=localStorage.getItem('budVue')==='mois',vb=(v,t)=>`<button role="tab" data-act="budvue" data-id="${v}" aria-selected="${pm===(v==='mois')}">${t}</button>`;return `<section class="pan"><h2>${ti('b:budan','Chaque année')}</h2><div class="volets vbud" role="tablist" aria-label="Vue du budget">${vb('mois','Par mois')}${vb('an','Par an')}</div><p class="nul bsub">${pm?`Ce que tu paies chaque mois${aa?`. En plus, ${eur(aa)} se paient une fois par an (vue Par an)`:''}`:`Ce qui revient tous les ans. Touche « par mois » ou « 1×/an » pour dire comment tu le paies`}</p>${tabD(pm?NM:N,pm?2:1,'',`<td>${pm?'Total par mois':'Total par an'}</td><td>${eur(pm?am/12:an)}</td>`)}</section>`})()},{id:'notes',n:'Infos et contacts',w:5,h:`<section class="pan"><h2>${ti('b:notes','Infos et contacts')}</h2>${contacts()}<textarea class="in zn" ${att(id,'notes')} placeholder="Devis, contacts, liens, décisions" aria-label="Infos et contacts">${esc(p.notes)}</textarea></section>`},(!duo||F.length)&&{id:'photos',n:'Photos',w:12,h:`<div class="ph" style="margin:10px 0"><h2 class="st" style="margin:0">${ti('b:photos','Photos')}</h2><button class="btn" data-act="gal">Ajouter des photos</button></div>${F.length?`<div class="gal">${F.map(f=>`<figure><img src="${esc(photo(f.src))}" alt="">${x('fdel',f.id)}</figure>`).join('')}</div>`:'<button class="depot" data-act="gal">Glisse tes photos ici : quartiers, appartements, adresses</button>'}`},items.has(animalP())&&{id:animalK(),n:animalNom(),w:12,h:animal(p,GA)}]);
  return duo?{html:L,tot,an1,glob,mis:e?.val}:L;
}

/* ---------- Projets ---------- */
function projetsVue(){
  const P=projets().filter(p=>!VOY.includes(p.id)),A=actions();
  return tete('Projets','<form class="qa" data-form="projet" style="margin:0"><input class="in" id="qp" placeholder="Nouveau projet" aria-label="Nouveau projet" autocomplete="off"><button class="btn">Ajouter</button></form>')+blocs('projets',[{id:'kan',n:'Projets',w:12,h:kan('projets',c=>{const L=P.filter(p=>dans('projets',p.stat)===c.id);return {h:`<h2>${nomCol('projets',c)} <small>${L.length}</small></h2>${zone('proj',c.id,L.map(p=>{const a=A.filter(a=>a.proj===p.id),b=+p.budget||0,d=+p.depense||0;
    return `<article class="goal" data-sid="${esc(p.id)}"><div class="row">${hd(p.title)}${txt(p.id,'title','Projet','t')}</div><div class="duo"><label>Statut<select class="in" ${att(p.id,'stat')}>${cols('projets').map(k=>`<option value="${esc(k.id)}" ${k.id===c.id?'selected':''}>${esc(k.t)}</option>`).join('')}</select></label><label>Échéance${dat(p.id,'due',c.id==='3')}</label><label>Budget (€)${num(p.id,'budget','Budget')}</label><label>Dépensé (€)${num(p.id,'depense','Dépensé')}</label></div>${b?`<div class="prog">${bar(pct(d,b))}<b class="${d>b?'ko':''}">${d>b?`+${eur(d-b)}`:`Reste ${eur(b-d)}`}</b></div>`:''}${a.length?lig('Avancement',pct(a.filter(k=>k.done).length,a.length),`${a.filter(k=>k.done).length} sur ${a.length}`):'<h4>Actions</h4>'}${zone('ordre',p.id,a.sort(rang).map(k=>ligne(k,0,1)).join(''))}<div class="bas"><button class="lk" data-act="padd" data-id="${esc(p.id)}">+ Action</button><button class="lk" data-act="pdel" data-id="${esc(p.id)}">Supprimer</button></div></article>`}).join(''))}${L.length?'':'<p class="nul">Aucun projet</p>'}`}})}]);
}

/* ---------- Actions ---------- */
function actionsVue(){
  const t=today(),fin=plus(lundi(),6),O=ouvertes(),F=actions().filter(a=>a.done&&a.title.trim()).reverse().slice(0,30);
  const G=[['En retard',O.filter(a=>a.due&&a.due<t)],["Aujourd'hui",O.filter(a=>a.due===t)],['Cette semaine',O.filter(a=>a.due>t&&a.due<=fin)],['Plus tard',O.filter(a=>a.due>fin)],['Sans échéance',O.filter(a=>!a.due)]];
  return tete('Actions')+ajout()+(G.filter(g=>g[1].length).map(([n,l])=>`<section class="pan"><h2 class="${n==='En retard'?'ko':''}">${n} <small>${l.length}</small></h2>${l.map(a=>ligne(a)).join('')}</section>`).join('')||'<p class="nul">Aucune action en cours</p>')+(F.length?`<details class="pan"><summary>Terminées (${F.length})</summary>${F.map(a=>ligne(a)).join('')}</details>`:'');
}

/* ---------- Anniversaire et horoscope (document « profil », propre à chaque compte) ---------- */
const MOIS1=MOIS.map(m=>m.toLowerCase()),profil=()=>items.get('profil')||{};
function horo(){
  const p=profil();if(!p.mois||!p.horo)return '';const s=signeDe(p.mois,p.jour),h=horoscope(s[0],today());
  return `<section class="pan horo" data-voir="cyhoro" ${edit?'':'tabindex="0" role="button" aria-label="Mon horoscope, voir le détail"'}><div class="lun">${luneSvg(h.i)}<small>${h.nom}</small></div><div><h2>${ti('b:horo','Mon horoscope')} <small>${s[1]}</small></h2><dl>${h.lignes.map(([t,x])=>`<dt>${t}</dt><dd>${esc(x)}</dd>`).join('')}</dl></div></section>`;
}
function demanderAnniv(){
  const p=profil(),d=$('#dlg');
  d.innerHTML=`<form id="fan"><h2>C'est quand ton anniversaire ?</h2><p class="nul">Pour te le souhaiter le jour J. Aucun autre compte ne voit cette date.</p><label>Ton prénom<input class="in" id="an-p" autocomplete="given-name" maxlength="40" value="${esc(p.prenom||ESP?.gens.find(g=>g.user_id===moi.id)?.prenom||'')}"></label><div class="duo"><label>Jour<select class="in" id="an-j" required><option value="">Jour</option>${[...Array(31)].map((_,i)=>`<option ${p.jour===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><label>Mois<select class="in" id="an-m" required><option value="">Mois</option>${MOIS1.map((m,i)=>`<option value="${i+1}" ${p.mois===i+1?'selected':''}>${m}</option>`).join('')}</select></label></div><label class="opt"><input type="checkbox" class="ck" id="an-h" ${p.horo===false?'':'checked'}><span>Mon petit horoscope du jour sur l'accueil</span></label><p class="ko" id="an-e" role="alert"></p><div class="qb2"><button type="button" class="btn lt" id="an-x">Plus tard</button><button class="btn">C'est noté</button></div></form>`;
  $('#an-x').onclick=()=>{d.close();if(!profil().mois)put('profil',{kind:'profil',...profil(),rappel:plus(today(),7)})};
  $('#fan').onsubmit=e=>{e.preventDefault();const j=+$('#an-j').value,m=+$('#an-m').value;
    if(j>new Date(2024,m,0).getDate())return $('#an-e').textContent="Cette date n'existe pas, vérifie le jour.";
    const {rappel,...a}=profil(),meme=a.jour===j&&a.mois===m;put('profil',{...a,kind:'profil',prenom:$('#an-p').value.trim(),jour:j,mois:m,horo:$('#an-h').checked,...(meme?{}:{fete:0})});d.close();show();if(!feter())toast(`C'est noté : ${j===1?'1er':j} ${MOIS1[m-1]}, ${signeDe(m,j)[1]}.`)};
  if(!d.open)d.showModal();
}
/* Le jour J, une fois par an. Né(e) un 29 février : fêté le 28 les autres années. */
function feter(){
  const p=profil(),t=new Date(),a=t.getFullYear();if(!p.mois||p.fete===a)return false;
  const j=p.mois===2&&p.jour===29&&new Date(a,2,0).getDate()<29?28:p.jour;if(t.getMonth()+1!==p.mois||t.getDate()!==j)return false;
  const d=$('#dlg');d.innerHTML=`<div class="fete"><div class="conf" aria-hidden="true">${[...Array(36)].map((_,i)=>`<i style="left:${(i*37)%100}%;animation-delay:${(i%12)*.18}s;--k:${i%3}"></i>`).join('')}</div><p class="gat" aria-hidden="true">🎂</p><h2>Joyeux anniversaire${p.prenom?' '+esc(p.prenom):''} !</h2><p>Aujourd'hui, c'est ta journée. Fais un vœu, mange du gâteau et laisse la liste des tâches tranquille.</p><button class="btn" data-fermer>Merci !</button></div>`;
  if(!d.open)d.showModal();put('profil',{...p,fete:a});return true;
}
function duJourPerso(){
  if(!moi||vide()||$('#dlg').open||$('#quiz'))return;if(feter())return;
  const p=profil();if(!p.mois&&!(p.rappel>today()))demanderAnniv();
}

/* ---------- Mon cycle (document « cycle » : r = [{d: premier jour, f: dernier jour, s: 1 si simples saignements, hors calcul}]) ----------
   Le bloc n'apparaît que si le compte a ce document. Estimation d'après les dates passées, rien de plus. */
const ecartJ=(a,b)=>Math.round((new Date(b+'T12:00')-new Date(a+'T12:00'))/864e5);
function calculCycle(R,t){
  const L=[...R].filter(x=>x.d&&!x.s&&x.d<=t).sort((a,b)=>a.d<b.d?-1:1),C=[];
  /* Des saignements moins de 18 jours après le début précédent ne comptent pas comme un nouveau cycle */
  for(const x of L)if(!C.length||ecartJ(C[C.length-1].d,x.d)>=18)C.push(x);
  if(!C.length)return null;
  const E=C.slice(1).map((x,i)=>ecartJ(C[i].d,x.d)).filter(n=>n<=60).slice(-12),moy=E.length?Math.round(E.reduce((s,n)=>s+n,0)/E.length):28,der=L[L.length-1],deb=C[C.length-1].d;
  const fin=der.f||(ecartJ(der.d,t)<10?'':plus(der.d,4)),encours=t>=der.d&&(!fin||t<=fin);
  const j=ecartJ(deb,t)+1,proch=plus(deb,moy),ovu=plus(proch,-14),min=E.length?Math.min(...E):0,max=E.length?Math.max(...E):0;
  const ph=encours?'regles':t>=proch?'retard':Math.abs(ecartJ(ovu,t))<=1?'ovu':t<ovu?'apres':'avant';
  /* Vert : dans les habitudes. Orange : plus long que le plus long cycle noté, ou règles de plus de 7 jours. Rouge : en plus, plus de 7 jours de retard. */
  const haut=max||moy+4,retard=ecartJ(proch,t),feu=encours?(ecartJ(der.d,t)>=7?'o':'v'):j-1<=haut?'v':retard>7?'r':'o';
  return {feu,haut,j,moy,min,max,proch,ovu,ph,encours,ouvert:encours&&!der.f,retard,n:E.length};
}
/* Dessins au trait, dans la couleur du thème */
const TRAIT={goutte:'<path d="M12 3.5c3.2 4 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.3-6 5.5-10z"/>',pousse:'<path d="M12 20.5v-9M12 14c0-3.6-2.4-5.6-6.5-5.6 0 3.8 2.4 5.6 6.5 5.6zM12 11.2c0-3.8 2.4-6 6.5-6 0 4-2.4 6-6.5 6z"/>',fleur:[0,72,144,216,288].map(d=>`<ellipse cx="12" cy="6.7" rx="2.6" ry="3.3" transform="rotate(${d} 12 12)"/>`).join('')+'<circle cx="12" cy="12" r="1.7"/>',feuille:'<path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8.5-8.5"/>',coeur:'<path d="M12 19.5s-7-4.3-7-9.3A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.2c0 5-7 9.3-7 9.3z"/>',eclair:'<path d="M13 3.5 6.5 13.5h5L11 20.5l6.5-10h-5z"/>',lune:'<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.4 6.4 0 0 0 10 10z"/>',bol:'<path d="M4 11.5h16a8 8 0 0 1-16 0zM9.3 8.5c0-1.5 1.2-1.5 1.2-3M13.5 8.5c0-1.5 1.2-1.5 1.2-3"/>',agenda:'<path d="M6 6h12a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V7.5A1.5 1.5 0 0 1 6 6zM4.5 10.5h15M9 4v3.5M15 4v3.5"/>'};
const trait=k=>`<svg class="tr" viewBox="0 0 24 24" aria-hidden="true">${TRAIT[k]}</svg>`;
/* La Lune du jour : i = 0 (nouvelle) à 7, 4 = pleine */
const luneSvg=i=>{const c=Math.cos(i*Math.PI/4),x=Math.abs(c)*20,m=i<4;return `<svg class="lu" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20"/>${i===4?'<circle class="cl" cx="24" cy="24" r="20"/>':i?`<path class="cl" d="M24 4A20 20 0 0 ${m?1:0} 24 44A${x.toFixed(2)} 20 0 0 ${(m?c>0.01:c<-0.01)?0:1} 24 4z"/>`:''}</svg>`};
/* Les quatre phases : symbole, nom, ce que ça veut dire en court, puis en détail */
const PHASE={regles:['goutte','Menstruelle','Ton corps repart à zéro, vas-y doucement.',"L'utérus élimine sa muqueuse. Fatigue et crampes sont courantes."],apres:['pousse','Folliculaire','Ton énergie remonte souvent.',"Un nouvel ovule se prépare. L'énergie et l'humeur remontent souvent."],ovu:['fleur','Ovulatoire',"Un ovule est libéré, c'est là que tu es la plus fertile.","Un ovule est libéré. C'est le moment le plus fertile, avec les 5 jours d'avant."],avant:['feuille','Lutéale',"Ton corps se prépare aux règles, l'humeur peut bouger.",'Le corps se prépare aux règles. Fatigue, fringales, peau et humeur sensibles sont possibles.']};
const jm=d=>jour(d,{day:'numeric',month:'long'}).replace(/^1 /,'1er ');
function cycle(page){
  const doc=items.get('cycle');if(!doc)return '';const c=calculCycle(doc.r||[],today()),T=ti('b:cycle','Mon cycle'),B=c?.ouvert?['cyfin','Elles sont finies']:['cydeb','Mes règles ont commencé'];
  const bas=`<div class="cyb">${c?.encours&&!c.ouvert?'':`<button class="btn lt" data-act="${B[0]}">${B[1]}</button>`}${page?'<button class="lk" data-act="cydates">Mes dates</button>':''}</div>`;
  if(!c)return `<section class="pan cyc" ${page?'':'data-voir="cyvoir"'+(edit?'':' tabindex="0" aria-label="Mon cycle, voir le détail"')}><h2>${T}</h2><p class="nul">Ajoute le premier jour de tes dernières règles.</p>${bas}</section>`;
  const P=c.ph==='retard'?'avant':c.ph,N={regles:'Phase menstruelle',apres:'Phase folliculaire',ovu:'Phase ovulatoire',avant:'Phase lutéale',retard:'Phase lutéale'}[c.ph],o=c.moy-13,js={regles:'jours 1 à 5',apres:`jours 6 à ${o-2}`,ovu:`jours ${o-1} à ${o+1}`,avant:`à partir du jour ${o+2}`};
  const bande=`<ol class="cyp">${Object.entries(PHASE).map(([k,x])=>`<li ${k===P?'aria-current="step"':''}><span>${trait(x[0])}</span>${x[1]}</li>`).join('')}</ol>`;
  const quoi=page?`<div class="cyq">${Object.entries(PHASE).map(([k,x])=>`<p ${k===P?'class="ici"':''}><span>${trait(x[0])}</span><span><b>${{regles:'Phase menstruelle',apres:'Phase folliculaire',ovu:'Phase ovulatoire',avant:'Phase lutéale'}[k]}</b> <small>${js[k]}${k===P?', tu es là':''}</small><br>${x[3]}</span></p>`).join('')}</div>`:'';
  const F={v:'Normal pour toi',o:c.encours?'Règles plus longues que la normale':"Plus tard que d'habitude",r:'Gros retard, à vérifier'}[c.feu];
  if(page==='plus')return `<details><summary>Les 4 phases expliquées</summary>${quoi}</details><details><summary>Les couleurs du cercle</summary>${`<div class="cyg"><p><i class="fv"></i>Vert : normal, jusqu'à ${c.haut} jours${c.n?', comme tes cycles notés':''}</p><p><i class="fo"></i>Orange : plus long que d'habitude, ou règles de plus de 7 jours</p><p><i class="fr"></i>Rouge : plus de 7 jours de retard. Un test de grossesse si c'est possible, sinon un avis médical</p></div>`}</details>`;
  const s=c.ph==='retard'?c.retard?`Règles prévues ${page?`le ${jm(c.proch)}, `:''}il y a ${c.retard} jour${c.retard>1?'s':''}`:"Règles prévues aujourd'hui":`Prochaines règles vers le ${jm(c.proch)}`;
  return `<section class="pan cyc" ${page?'':'data-voir="cyvoir"'+(edit?'':' tabindex="0" aria-label="Mon cycle, voir le détail"')}><div class="cyt"><div class="cyj f${c.feu}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="fd" cx="60" cy="60" r="54"/><circle class="av" cx="60" cy="60" r="54" pathLength="100" stroke-dasharray="${Math.min(100,Math.round(c.j/c.haut*100))} 100" transform="rotate(-90 60 60)"/></svg><small>Jour</small><b>${c.j}</b></div><div><h2>${T}</h2><p class="cyph">${N}</p>${page||c.feu!=='v'?`<p class="cyf f${c.feu}"><b>${F}</b></p>`:''}<p class="nul">${s}</p></div></div>${page?bande:''}${bas}</section>`;
}
/* La journée à noter : un doc « cyj », j = {date: {h,e,s,p,g}}, chaque note va de 1 à 3 */
const NOTES=[['h','Humeur',['Basse','Moyenne','Bonne']],['e','Énergie',['Basse','Moyenne','Bonne']],['s','Sommeil',['Mauvais','Moyen','Bon']],['p','Peau',['Boutons','Moyenne','Nette']],['g','Sport',['Non','Un peu','Oui']]];
const PHN={regles:'Phase menstruelle',apres:'Phase folliculaire',ovu:'Phase ovulatoire',avant:'Phase lutéale'};
let cyS='',cyM=0;
const notesJ=()=>items.get('cyj')?.j||{};
/* Phase d'un jour passé, d'après le vrai début du cycle suivant quand il est connu */
function phaseJ(R,d){
  R=R.filter(x=>!x.s);const suiv=R.map(x=>x.d).filter(x=>x>d).sort()[0],c=calculCycle(R,d);if(!c)return '';
  if(c.encours)return 'regles';const fin=suiv||c.proch,o=plus(fin,-14);return d>=fin?'':Math.abs(ecartJ(o,d))<=1?'ovu':d<o?'apres':'avant';
}
/* Ce que Lou ou un autre compte a déjà noté au même moment des cycles passés (à 2 jours près) */
function rappelNotes(R){
  const t=today(),V=R.filter(x=>!x.s),c=calculCycle(R,t);if(!c)return '';
  const pos=(d,k)=>{const ph=phaseJ(R,d);if(!ph)return null;if(ph==='regles'||ph==='apres')return ['j',k.j];const s=V.map(x=>x.d).filter(x=>x>d).sort()[0]||k.proch;return ['r',ecartJ(d,s)]};
  const ici=c.ph==='retard'?['r',1]:pos(t,c),deb=plus(t,1-c.j),L=Object.entries(notesJ()).filter(([d])=>d<deb).filter(([d])=>{const k=calculCycle(R,d),p=k&&pos(d,k);return p&&ici&&p[0]===ici[0]&&Math.abs(p[1]-ici[1])<=2}).map(x=>x[1]);
  if(L.length<2)return '';
  const o=NOTES.slice(0,4).map(([k,n,N])=>{const W=L.map(v=>v[k]).filter(Boolean);return W.length>=2?`${n.toLowerCase()} ${N[Math.round(W.reduce((s,x)=>s+x,0)/W.length)-1].toLowerCase()}`:''}).filter(Boolean),q=SIGNESJ.filter(([k])=>L.filter(v=>v.t?.includes(k)).length>=2).map(x=>x[1].toLowerCase());
  return o.length||q.length?`<p class="ici"><b>D'après tes notes</b> à ce moment du cycle : ${esc([...o,...q].join(', '))}.</p>`:'';
}
function conseilJour(R){
  const t=today(),c=calculCycle(R,t);if(!c)return '';const k=momentC(c),x=CONSEILS[k],n=Math.floor(Date.parse(t)/864e5),doc=items.get('cycle'),su=(k==='avant'&&-c.retard<=4)&&doc.su;
  return `<section class="cyc2"><h3>Ta journée : ${x.t}</h3>${su?`<p class="ici">${esc(su)}</p>`:''}${rappelNotes(R)}${[['coeur','Moral',x.moral],['eclair','Énergie',x.energie],['lune','Sommeil',x.sommeil],['bol','À manger',x.manger+' <b>Idée du jour :</b> '+x.plats[n%4]+'.'],['agenda','Organisation',x.orga]].map(([e,a,b])=>`<div><span>${trait(e)}</span><p><b>${a}</b><br>${b}</p></div>`).join('')}${k==='avant'?`<details><summary>Si c'est très dur à chaque fois</summary><p>Quand le moral s'effondre avant chaque cycle au point de gêner ta vie, ça a un nom et ça se soigne. Note tes journées pendant 2 cycles et montre-les à un médecin ou une sage-femme.</p><p>Si tu as des idées noires, n'attends pas que ça passe : en France, le 3114 répond gratuitement jour et nuit. En danger immédiat, appelle les urgences là où tu es.</p></details>`:''}</section>`;
}
function tendances(R){
  const P={};for(const [d,v] of Object.entries(notesJ())){const p=phaseJ(R,d);if(p&&Object.keys(v).length)(P[p]??=[]).push(v)}
  const L=Object.keys(PHN).filter(p=>P[p]?.length>=3);if(L.length<2)return '<p class="nul">Note tes journées : dès que deux phases ont 3 jours notés, tu verras ici ce qui change.</p>';
  return `<dl class="cyo">${L.map(p=>`<dt>${PHN[p]} <small>${P[p].length} jours</small></dt><dd>${NOTES.slice(0,4).map(([k,n,N])=>{const V=P[p].map(v=>v[k]).filter(Boolean);return V.length>=3?`${n.toLowerCase()} ${N[Math.round(V.reduce((s,x)=>s+x,0)/V.length)-1].toLowerCase()}`:''}).filter(Boolean).join(', ')||'Pas encore assez de notes'}</dd>`).join('')}</dl>`;
}
function calendrier(R){
  const t=today(),b=new Date(t.slice(0,7)+'-01T12:00');b.setMonth(b.getMonth()+cyM);const y=b.getFullYear(),m=b.getMonth(),n=new Date(y,m+1,0).getDate(),vide=(b.getDay()+6)%7,c=calculCycle(R,t),J=notesJ();
  const V=R.filter(x=>!x.s),saig=d=>R.some(x=>x.s&&d>=x.d&&d<=(x.f||x.d)),rouge=d=>V.some(x=>d>=x.d&&d<=(x.f||(x.d===V.map(z=>z.d).sort().pop()&&ecartJ(x.d,t)<10?t:plus(x.d,4)))),prevu=d=>c&&c.proch>t&&d>=c.proch&&d<=plus(c.proch,4);
  return `<div class="nv"><button class="btn lt" data-act="cymois" data-i="-1" aria-label="Mois précédent">‹</button><strong>${MOIS[m]} ${y}</strong><button class="btn lt" data-act="cymois" data-i="1" aria-label="Mois suivant" ${cyM>=2?'disabled':''}>›</button></div><div class="cal">${['L','M','M','J','V','S','D'].map(x=>`<span>${x}</span>`).join('')}${'<i></i>'.repeat(vide)}${[...Array(n)].map((_,i)=>{const d=iso(new Date(y,m,i+1,12)),k=rouge(d)?'re':saig(d)?'sa':prevu(d)?'pr':'',q=J[d]&&Object.keys(J[d]).length;return `<button data-act="cyjour" data-id="${d}" class="${k}${d===t?' auj':''}${q?' not':''}" ${d>t?'disabled':''} aria-pressed="${d===(cyS||t)}" aria-label="${jm(d)}${k==='re'?', règles':k==='sa'?', saignements':k==='pr'?', règles prévues':''}${q?', noté':''}">${i+1}</button>`}).join('')}</div><p class="nul leg"><span class="re"></span>Règles <span class="pr"></span>Prévues ${R.some(x=>x.s)?'<span class="sa"></span>Saignements ':''}<span class="not"></span>Jour noté</p>`;
}
function detailCycle(){
  const R=items.get('cycle')?.r||[],d=cyS||today(),v=notesJ()[d]||{},D=$('#dlg'),y=D.scrollTop,ouvert=D.open&&D.querySelector('.cyd'),f=ouvert&&document.activeElement?.dataset,foc=f?.act&&[f.act,f.id,f.i];
  D.innerHTML=`<div class="cyd">${cycle(1)}${conseilJour(R)}<section><h3>${d===today()?"Ma journée":(x=>x[0].toUpperCase()+x.slice(1))(jour(d))}</h3>${NOTES.map(([k,n,N])=>`<div class="cyn" role="group" aria-label="${n}"><b>${n}</b>${N.map((x,i)=>`<button data-act="cynote" data-id="${k}" data-i="${i+1}" aria-pressed="${v[k]===i+1}">${x}</button>`).join('')}</div>`).join('')}<div class="cys" role="group" aria-label="Ce que je ressens">${SIGNESJ.map(([k,n])=>`<button data-act="cysig" data-id="${k}" aria-pressed="${!!v.t?.includes(k)}">${n}</button>`).join('')}</div><textarea class="in" id="cy-mot" rows="2" maxlength="500" placeholder="Un mot sur ma journée" aria-label="Un mot sur ma journée">${esc(v.n||'')}</textarea></section><section>${calendrier(R)}</section><section><h3>Ce qui change selon le moment</h3>${tendances(R)}</section><section class="cyx">${cycle('plus')}<details><summary>D'où viennent ces conseils</summary><p>L'effet du cycle change beaucoup d'une femme à l'autre, et les études sont encore limitées, surtout sur la forme et les repas. Prends-les comme des pistes : tes notes comptent plus. L'organisation et les idées de plats, c'est du bon sens, pas de la science.</p>${SOURCES.map(([n,u])=>`<p><a href="${u}" target="_blank" rel="noopener">${n}</a></p>`).join('')}</details></section><button class="btn" data-fermer>Fermer</button></div>`;
  if(!D.open)D.showModal();D.scrollTop=ouvert?y:0;
  if(foc)[...D.querySelectorAll('[data-act]')].find(b=>b.dataset.act===foc[0]&&b.dataset.id===foc[1]&&b.dataset.i===foc[2])?.focus({preventScroll:true});
}
function detailHoro(){
  const s=signeDe(profil().mois,profil().jour),h=horoscope(s[0],today()),D=$('#dlg');
  D.innerHTML=`<div class="cyd"><h2>Mon horoscope <small>${s[1]}</small></h2><section><h3>${h.nom}</h3><p>${esc(h.sens)}</p></section>${h.lignes.map(([t,x,p])=>`<section><h3>${t}</h3><p><b>${esc(x)}</b></p>${p.map(y=>`<p>${esc(y)}</p>`).join('')}</section>`).join('')}<button class="btn" data-fermer>Fermer</button></div>`;
  if(!D.open)D.showModal();D.scrollTop=0;
}
/* Cliquer n'importe où sur la carte ouvre le détail (sauf en mode modification) */
view.addEventListener('click',e=>{const c=e.target.closest('[data-voir]');if(!c||edit||e.target.closest('button,a,input'))return;agirCycle(c.dataset.voir)});
$('#dlg').addEventListener('input',e=>{if(e.target.id!=='cy-mot')return;const d=cyS||today(),o=structuredClone(items.get('cyj')||{kind:'cyj',j:{}}),v=o.j[d]??={};if(e.target.value.trim())v.n=e.target.value;else delete v.n;if(!Object.keys(v).length)delete o.j[d];items.set('cyj',o);save('cyj',600)});
view.addEventListener('keydown',e=>{if(!edit&&e.target.matches('[data-voir]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();agirCycle(e.target.dataset.voir)}});
$('#dlg').addEventListener('click',e=>{const b=e.target.closest('[data-act^=cy]');if(b)agirCycle(b.dataset.act,b.dataset.id,b.dataset.i)});
function datesCycle(){
  const d=$('#dlg'),L=(v={})=>`<div class="cyl"><input type="date" class="in" data-c="d" aria-label="Premier jour" max="${today()}" value="${esc(v.d||'')}"><span>au</span><input type="date" class="in" data-c="f" aria-label="Dernier jour" max="${today()}" value="${esc(v.f||'')}"><button type="button" class="ib" data-cyx aria-label="Retirer ces dates">×</button><label><input type="checkbox" class="ck" data-c="s" ${v.s?'checked':''}> Saignements, pas des règles</label></div>`;
  d.innerHTML=`<form id="fcy"><h2>Mes dates de règles</h2><button type="button" class="lk" id="cy-p">+ Ajouter</button><div id="cy-l">${[...(items.get('cycle')?.r||[])].sort((a,b)=>a.d<b.d?1:-1).map(L).join('')}</div><p class="nul">C'est une estimation, pas un moyen de contraception.</p><p class="ko" id="cy-e" role="alert"></p><div class="cyb"><button class="btn">Enregistrer</button><button type="button" class="btn lt" id="cy-x">Annuler</button></div></form>`;
  $('#cy-p').onclick=()=>{$('#cy-l').insertAdjacentHTML('afterbegin',L());$('#cy-l input').focus()};$('#cy-x').onclick=()=>d.close();
  $('#cy-l').onclick=e=>e.target.closest('[data-cyx]')?.parentElement.remove();
  $('#fcy').onsubmit=e=>{e.preventDefault();const R=[...d.querySelectorAll('.cyl')].map(l=>({d:l.querySelector('[data-c=d]').value,f:l.querySelector('[data-c=f]').value,s:l.querySelector('[data-c=s]').checked})).filter(x=>x.d||x.f);
    if(R.some(x=>!x.d))return $('#cy-e').textContent='Il manque un premier jour.';if(R.some(x=>x.f&&x.f<x.d))return $('#cy-e').textContent='Le dernier jour est avant le premier, vérifie.';
    majCycle(R,'Dates enregistrées.');d.close()};
  if(!d.open)d.showModal();
}
function majCycle(R,msg){const old=items.get('cycle');put('cycle',{...old,kind:'cycle',r:R.map(x=>({d:x.d,...(x.f?{f:x.f}:{}),...(x.s?{s:1}:{})})).sort((a,b)=>a.d<b.d?-1:1)});show();toast(msg,()=>{put('cycle',old);show()})}
function agirCycle(act,id,i){
  const R=structuredClone(items.get('cycle')?.r||[]),t=today();
  if(act==='cyhoro')return detailHoro();if(act==='cyvoir'){cyS='';cyM=0;return detailCycle()}
  if(act==='cymois'){cyM+=+i;return detailCycle()}if(act==='cyjour'){cyS=id===t?'':id;return detailCycle()}
  if(act==='cysig'){const d=cyS||t,o=structuredClone(items.get('cyj')||{kind:'cyj',j:{}}),v=o.j[d]??={},T=v.t||[];v.t=T.includes(id)?T.filter(x=>x!==id):[...T,id];if(!v.t.length)delete v.t;if(!Object.keys(v).length)delete o.j[d];put('cyj',o);return detailCycle()}
  if(act==='cynote'){const d=cyS||t,o=structuredClone(items.get('cyj')||{kind:'cyj',j:{}}),v=o.j[d]??={};if(v[id]===+i)delete v[id];else v[id]=+i;if(!Object.keys(v).length)delete o.j[d];put('cyj',o);return detailCycle()}
  if(act==='cydates')return datesCycle();
  $('#dlg').close();
  if(act==='cydeb'){if(!R.some(x=>x.d===t&&!x.s))R.push({d:t});return majCycle(R,"C'est noté, jour 1.")}
  const x=R.sort((a,b)=>a.d<b.d?-1:1).filter(x=>!x.s&&x.d<=t).pop();if(x)x.f=t;majCycle(R,"C'est noté.");
}

/* ---------- Accueil ---------- */
function aFaire(){
  const t=today(),s=plus(t,7),Q=actions().filter(a=>!a.goal&&!a.proj&&a.title.trim()),F=Q.filter(a=>a.done).sort((a,b)=>b.at-a.at).slice(0,20),O=Q.filter(a=>!a.done).map(a=>({...a,lim:a.due})).sort((a,b)=>(a.lim||'9999')<(b.lim||'9999')?-1:(a.lim||'9999')>(b.lim||'9999')?1:(b.at||0)-(a.at||0));
  const G=[['En retard',O.filter(a=>a.lim&&a.lim<t)],['Maintenant',O.filter(a=>!a.lim||a.lim===t).sort((a,b)=>(a.o??-1)-(b.o??-1))],['Dans les 7 jours',O.filter(a=>a.lim>t&&a.lim<=s)],['Plus tard',O.filter(a=>a.lim>s)]].filter(g=>g[1].length);
  return (G.map(([n,l])=>`<h3 class="gt ${n==='En retard'?'ko':''}">${n} <small>${l.length}</small></h3>${n==='Maintenant'?zone('ordre','jour',l.map(a=>ligne(a,1,1)).join('')):l.map(a=>ligne(a)).join('')}`).join('')||'<p class="nul">Rien à faire pour le moment</p>')+(F.length?`<details><summary>Fait (${F.length})</summary>${F.map(a=>ligne(a)).join('')}</details>`:'');
}
// To-do list permanente (doc s-liste) : jamais remise à vide. Sans ce doc, l'appli garde une liste par semaine.
const prios=l=>{const fixe=items.has('s-liste'),id=fixe?'s-liste':'s-'+l,P=lire(id,'prio')||[];return `<div class="lst${fixe?' rang':''}" data-sg="prio" data-sk="${esc(id)}">${P.map((p,i)=>`<div class="al ${p.d?'done':''}" data-sid="${i}">${hd(p.t||'la ligne')}${chk(id,`prio.${i}.d`,'Priorité faite')}<div class="at">${txt(id,`prio.${i}.t`,fixe?'À noter':`Priorité ${i+1}`)}</div><button class="ib" data-act="priodel" data-id="${esc(id)}" data-i="${i}" aria-label="Retirer la priorité ${i+1}">×</button></div>`).join('')}</div><button class="lk" data-act="prioadd" data-id="${esc(id)}">+ ${fixe?'Ajouter':'Priorité'}</button>`};
function accueil(){
  const t=today(),G=goals(),O=ouvertes(),r=taux(lundi()),dj=jour(t),P=projets().filter(p=>!VOY.includes(p.id)&&!['0','3'].includes(dans('projets',p.stat))),D=items.get('j-dubai'),f=G.filter(g=>g.done).length,S=G.filter(g=>g.star&&!g.done);
  return blocs('accueil',[{id:'hero',n:'Bandeau',w:12,h:`<section class="hero bas2">${cov('accueil')}<div><h1>${dj[0].toUpperCase()+dj.slice(1)}</h1>${mantra()?`<p class="mant">${esc(mantra())}</p>`:''}</div></section>`},
horo()&&{id:'horo',n:'Horoscope',w:12,h:horo()},
cycle()&&{id:'cycle',n:'Mon cycle',w:12,h:cycle()},
{id:'ep',n:'Épargne',w:7,h:`<a class="pan creme" href="#epargne">${epargne().cible?(({total:a,cible:c})=>`<h2>${ti('b:epobj','Mon objectif')}</h2><div class="gros"><b>${eur(a)}</b><span>sur ${eur(c)}</span></div>${bar(pct(a,c))}<p class="epman">${a<c?`Il manque <b>${eur(c-a)}</b>`:'<b>Objectif atteint</b>'}</p>`)(epargne()):`<h2>${ti('b:ep','Mon épargne')}</h2><div class="gros" style="margin-bottom:0"><b>${eur(epargne().total)}</b></div>`}</a>`},
{id:'prios',n:'Priorités',w:5,h:`<section class="pan"><h2>${ti('b:prios','Priorités de la semaine')}</h2>${prios(lundi())}</section>`},
{id:'afaire',n:'À faire',w:7,h:`<section class="pan"><h2>${ti('b:afaire','À faire')}</h2><form class="qa vite" data-form="action"><input class="in" id="qa-t" placeholder="Ajouter une tâche, puis Entrée" aria-label="Ajouter une tâche" autocomplete="off"><input type="date" class="in dt" id="qa-d" aria-label="Date, facultative"><button class="btn">Ajouter</button></form>${aFaire()}</section>`},
D&&{id:'dubai',n:'Dubaï',w:5,h:`<a class="tuile" href="#dubai"><img src="${esc(photo(items.get('covers')?.dubai||COV.dubai))}" alt=""><div><h2>${esc(nomT('page:dubai','Dubaï'))}${depart()&&reste(depart())>0?`, J-${reste(depart())}`:''}</h2>${ESP&&!carteOk()?`<p class="avec">avec ${esc(autres())}</p>`:''}</div></a>`},
{id:'obj',n:'Objectifs',w:7,h:`<section class="pan"><h2>${ti('b:obj','Objectifs 2027')}</h2>${S.map(g=>`<a class="pj" href="#objectifs"><b>${esc(g.title)}</b><span class="${tard(g)?'ko':''}">${+g.cible>0?`${nb(g.val)} / ${nb(g.cible)} ${esc(g.unit)}`:g.due?court(g.due):''}</span></a>`).join('')}<p class="nul">${G.length?`${f} atteint${f>1?'s':''} sur ${G.length}. `:''}<a href="#objectifs">${G.length?'Voir tous mes objectifs':'Écrire mes objectifs'}</a></p></section>`},
P.length&&{id:'projets',n:'Projets en cours',w:5,h:`<section class="pan"><h2>${ti('b:projets','Projets en cours')}</h2>${P.map(p=>{const n=O.find(a=>a.proj===p.id);return `<a class="pj" href="#projets"><b>${esc(p.title)}</b><span class="${p.due&&p.due<t?'ko':''}">${p.due?court(p.due):''}</span><small>${n?esc(n.title):'Aucune action prévue'}</small></a>`}).join('')}</section>`},
r!==null&&{id:'routines',n:'Routines',w:5,h:`<a class="pan lien" href="#routines"><h2>${ti('b:routines','Routines de la semaine')}</h2><b>${r} %</b></a>`}]);
}

/* ---------- Mes papiers ---------- */
/* Un papier = un document kind 'papier' (id pp-…) : titre, catégorie, date de fin de validité, fichier privé.
   Le fichier est dans le dossier privé « photos », sous <compte>/papiers/ : seul le compte connecté peut l'ouvrir.
   Préfixe sf: (et non sb:) pour ne pas signer tous les papiers au chargement : le lien est créé au moment d'ouvrir. */
const PAP=[['identite','Identité','🪪','carte d\'identité, passeport, permis'],['sante','Santé','🩺','carte Vitale, mutuelle, ordonnances'],['social','Droits sociaux','📑','attestation de droits, CAF, France Travail'],['logement','Logement','🏠','bail, assurance habitation, quittances'],['impots','Impôts','🧾','avis d\'impôt, déclarations'],['vehicule','Véhicule','🚗','carte grise, assurance auto'],['travail','Pro','💼','Kbis, Urssaf, contrats, fiches de paie'],['autres','Autres','📎','tout le reste']];
let papVers=null;
const papiersL=()=>list('papier').sort((a,b)=>(a.o??1e9)-(b.o??1e9)||a.at-b.at);
function finP(p){if(!p.exp)return '';const n=reste(p.exp);return n<0?`<span class="ko">Expiré depuis le ${court(p.exp)}</span>`:n<=60?`<span class="pbient">Expire le ${court(p.exp)}</span>`:`<span>Valable jusqu'au ${court(p.exp)}</span>`}
const ligneP=p=>`<div class="pap" data-sid="${esc(p.id)}"><button class="pic" data-act="pouv" data-id="${esc(p.id)}" aria-label="Ouvrir ${esc(p.title||'le document')}" title="Ouvrir">${/pdf/.test(p.type)?'PDF':'🖼'}</button><div class="at">${txt(p.id,'title','Nom du document')}<div class="pfin">${finP(p)}<label>Fin de validité ${dat(p.id,'exp',1)}</label></div></div>${x('pdel',p.id)}</div>`;

/* Verrou Face ID (ou Touch ID) de Mes papiers, réglé appareil par appareil : une clé d'accès créée sur l'appareil, demandée à chaque ouverture de la page.
   Il protège d'un téléphone laissé ouvert ; les fichiers restent de toute façon réservés au compte connecté. Secours : le mot de passe du compte. */
const B64=b=>btoa(String.fromCharCode(...new Uint8Array(b))),DE64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let papLibre=0,bioOk=null;
const papCle=()=>localStorage.getItem('papVerrou:'+(moi?.id||''));
const papFerme=()=>!!papCle()&&!papLibre;
if(window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable)PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(v=>{bioOk=v;if(route==='papiers')frais()}).catch(()=>bioOk=false);else bioOk=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&papLibre){papLibre=0;if(route==='papiers'){$('#dlg').open&&$('#dlg').close();show()}}});
addEventListener('hashchange',()=>{if(location.hash!=='#papiers')papLibre=0});
function papVerrouVue(){return tete('Mes papiers')+`<section class="pan pverr"><div class="pcad" aria-hidden="true">🔒</div><h2>Page verrouillée</h2><p class="nul">Tes papiers s'ouvrent avec Face ID.</p><button class="btn" data-act="pdev">Déverrouiller</button><button class="lk" data-act="pmdp">Utiliser mon mot de passe</button></section>`}
async function papActiver(){
  try{const c=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:'Ma vie'},user:{id:new TextEncoder().encode(moi.id),name:moi.email||'moi',displayName:'Mes papiers'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},timeout:60000}});
    localStorage.setItem('papVerrou:'+moi.id,B64(c.rawId));papLibre=1;toast('Face ID activé sur cet appareil.');frais()}
  catch(e){toast("Face ID n'a pas pu être activé.")}
}
async function papDeverrouiller(){
  try{await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),allowCredentials:[{type:'public-key',id:DE64(papCle()),transports:['internal']}],userVerification:'required',timeout:60000}});papLibre=1;show()}
  catch(e){toast("Pas reconnue. Réessaie, ou utilise ton mot de passe.")}
}
function papMdp(){const d=$('#dlg');d.innerHTML=`<h2>Mon mot de passe</h2><form id="pmf"><input class="in" id="pmp" type="password" autocomplete="current-password" aria-label="Mot de passe" placeholder="Mot de passe"><p class="ko" id="pme" role="alert"></p><div class="pbt"><button type="button" class="btn lt" data-fermer>Annuler</button><button class="btn">Ouvrir</button></div></form>`;d.showModal();$('#pmp').focus();
  $('#pmf').onsubmit=async e=>{e.preventDefault();const {error}=await sb.auth.signInWithPassword({email:moi.email,password:$('#pmp').value});if(error){$('#pme').textContent='Mot de passe incorrect.';return}d.close();papLibre=1;show()}}
function papDesactiver(){localStorage.removeItem('papVerrou:'+moi.id);toast('Face ID retiré de cet appareil.');frais()}
const papReglage=()=>bioOk?(papCle()?`<button class="lk pfid" data-act="poff">Retirer Face ID sur cet appareil</button>`:`<button class="lk pfid" data-act="pon">🔒 Protéger cette page avec Face ID</button>`):'';
function papiers(){
  if(papFerme())return papVerrouVue();
  const L=papiersL(),bient=L.filter(p=>p.exp&&reste(p.exp)<=60);
  return tete('Mes papiers',`<button class="btn" data-act="padd" data-id="">+ Ajouter un papier</button>`)+(bient.length?`<p class="pal">${bient.length} papier${bient.length>1?'s':''} à renouveler : ${bient.map(p=>esc(p.title||'sans nom')).join(', ')}.</p>`:'')+blocs('papiers',PAP.map(([c,t,e,ex])=>{const l=L.filter(p=>(PAP.some(k=>k[0]===p.cat)?p.cat:'autres')===c);return {id:'pap-'+c,n:t,w:6,h:`<section class="pan"><h2>${e} ${ti('b:pap-'+c,t)}</h2>${l.length?l.map(ligneP).join(''):`<p class="nul">${esc(ex)}</p>`}<button class="lk" data-act="padd" data-id="${c}">+ Ajouter</button></section>`}}))+`<p class="pfp">${papReglage()}</p>`;
}
function papChoisir(cat){if(cat){papVers=cat;return $('#fpap').click()}$('#dlg').innerHTML=`<h2>Quel genre de papier ?</h2><div class="mods">${PAP.map(([c,t,e,ex])=>`<button data-pc="${c}">${e} ${t}<small>${esc(ex)}</small></button>`).join('')}</div><button class="lk" data-fermer>Annuler</button>`;$('#dlg').showModal()}
$('#dlg').addEventListener('click',e=>{const b=e.target.closest('[data-pc]');if(!b)return;$('#dlg').close();papVers=b.dataset.pc;$('#fpap').click()});
async function papEnvoyer(F,cat0){
  for(const f of F){
    const pdf=f.type==='application/pdf'||/\.pdf$/i.test(f.name);if(!pdf&&!/^image\//.test(f.type)){toast('Seulement des photos ou des PDF.');continue}
    if(f.size>25e6){toast(`${f.name} est trop lourd (25 Mo maximum).`);continue}
    say('Enregistrement du document…');
    try{
      const blob=pdf?f:await reduire2(f),id='pp-'+uid(),p=`${moi.id}/papiers/${id}.${pdf?'pdf':'jpg'}`,type=pdf?'application/pdf':'image/jpeg';
      const {error}=await sb.storage.from('photos').upload(p,blob,{contentType:type});if(error)throw error;
      const cat=cat0||'autres',nom=f.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/^(IMG|image|Photo|Scan)\s?\d*$/i,'').trim();
      put(id,{kind:'papier',title:nom,cat,exp:'',f:'sf:'+p,type,at:Date.now()});say('Tout est enregistré.');frais(id+'_title');
    }catch(e){say("Le document n'est pas passé. Réessaie.",true)}
  }
}
/* Les papiers restent lisibles : on garde plus de détails que pour les photos */
async function reduire2(f){const b=await createImageBitmap(f),k=Math.min(1,2400/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);c.getContext('2d').drawImage(b,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,'image/jpeg',.9))}
async function papOuvrir(id){
  const p=items.get(id);if(!p?.f)return;const d=$('#dlg');d.innerHTML=`<h2>${esc(p.title||'Document')}</h2><p class="nul">Ouverture…</p>`;d.showModal();
  const {data,error}=await sb.storage.from('photos').createSignedUrl(p.f.slice(3),600);
  if(error||!data?.signedUrl){d.innerHTML=`<h2>${esc(p.title||'Document')}</h2><p class="ko">Impossible de l'ouvrir pour l'instant.</p><button class="btn" data-fermer>Fermer</button>`;return}
  const u=data.signedUrl,pdf=/pdf/.test(p.type);
  d.innerHTML=`<h2>${esc(p.title||'Document')}</h2>${pdf?'':`<img class="pvue" src="${esc(u)}" alt="${esc(p.title||'Document')}">`}<div class="pbt"><a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${pdf?'Ouvrir le PDF':'Ouvrir en grand'}</a><select class="in" data-pcat="${esc(id)}" aria-label="Catégorie">${PAP.map(([c,t])=>`<option value="${c}" ${p.cat===c?'selected':''}>${t}</option>`).join('')}</select><button class="btn lt" data-fermer>Fermer</button></div>`;
}
function papSuppr(id){const old=items.get(id);items.delete(id);save(id);frais();let garde=false;toast('Document supprimé.',()=>{garde=true;put(id,old);frais()});setTimeout(()=>{if(!garde&&!items.has(id)&&old?.f)sb.storage.from('photos').remove([old.f.slice(3)])},9000)}
$('#fpap').addEventListener('change',e=>{const c=papVers;papVers=null;papEnvoyer([...e.target.files],c);e.target.value=''});
$('#dlg').addEventListener('change',e=>{const c=e.target.dataset.pcat;if(c){poser(c,'cat',e.target.value);show()}});

/* ---------- Vision board 2027 et mantra ---------- */
/* Une image = un document kind 'vision' (id vb-…) : src (photo privée sb:), mot (phrase posée dessus), th (thème), o (ordre).
   Le mantra est le document 'mantra' (text) : affiché en tête du vision board et sur le bandeau de l'accueil. Phrases neutres en genre. */
const VTH=[['moi','Moi','✨','Comment je veux me sentir fin 2027 ?',['Confiance','Je suis fière de moi','Rayonner']],['pro','Pro','💼','Où en est mon activité ?',['Mon entreprise grandit','Des clients qui me ressemblent','Indépendance']],['argent','Argent','💶',"Combien j'ai de côté, qu'est-ce que je m'offre ?",['Liberté financière','Objectif épargne atteint','Investir en moi']],['voyage','Voyages','✈️','Où je pars cette année ?',['Partir','Voir le monde','Le grand départ']],['maison','Chez moi','🏠','À quoi ressemble mon chez-moi ?',['Mon cocon','La lumière du matin','Chez moi, enfin']],['corps','Santé et corps','🌿','Comment je prends soin de moi ?',['Énergie','Bouger chaque jour','Dormir, respirer']],['amour','Amour et amitiés','💛','Avec qui je partage tout ça ?',['Bien entourée','Les gens qui comptent','Rire fort']],['fun','Plaisirs','🎉','Qu\'est-ce qui me fait vibrer ?',['Oser','Dire oui','Profiter']]];
const MANTRAS=["Je construis la vie que je veux, un pas après l'autre.","Oser, c'est déjà avancer.","Moins de doute, plus d'action.","Calme, focus, confiance.","Fais-le avec peur s'il le faut, mais fais-le.","Ce que je sème en 2027, je le récolte longtemps.","Une année pour moi.","Chaque jour compte.","Je vais plus loin que ce que j'imaginais.","Doucement, mais sûrement."];
let visCtx=null,visPlein=false;
const visL=()=>list('vision').sort((a,b)=>(a.o??1e9)-(b.o??1e9)||a.at-b.at);
const mantra=()=>(items.get('mantra')?.text||'').trim();
function vision(){
  const L=visL(),n=t=>L.filter(v=>v.th===t).length;
  if(visPlein)return `<div class="vbplein"><button class="btn lt vbx" data-act="vplein">Fermer</button>${mantra()?`<p class="mant gr">${esc(mantra())}</p>`:''}<div class="vb">${L.map(v=>tuileV(v,1)).join('')}</div></div>`;
  return tete('Vision board 2027',`<span class="vbh">${L.length?'<button class="btn lt" data-act="vplein">Plein écran</button>':''}<button class="btn" data-act="vadd" data-id="">+ Ajouter des images</button></span>`)+blocs('vision',[
    {id:'mantra',n:'Mon mantra',w:12,h:`<section class="pan mantp"><h2>${ti('b:mantra','Mon mantra 2027')}</h2><textarea rows="1" class="tx mant" ${att('mantra','text')} placeholder="Une phrase qui te porte toute l'année" aria-label="Mon mantra">${esc(items.get('mantra')?.text||'')}</textarea><p class="nul">Il s'affiche aussi sur ton accueil. <button class="lk" data-act="vmant">Des idées ?</button></p></section>`},
    {id:'aide',n:'Pour m\'aider',w:12,h:`<section class="pan"><h2>${ti('b:aide','Un thème après l\'autre')}</h2><div class="vth">${VTH.map(([k,t,e,q])=>`<button data-act="vadd" data-id="${k}" class="${n(k)?'ok2':''}"><b>${e} ${t}</b><small>${esc(q)}</small><i>${n(k)?`${n(k)} image${n(k)>1?'s':''}`:'+ Ajouter'}</i></button>`).join('')}</div></section>`},
    {id:'board',n:'Mon tableau',w:12,h:L.length?`<div class="vb">${L.map(v=>tuileV(v)).join('')}</div>`:`<button class="depot vbvide" data-act="vadd" data-id="">Ajoute tes premières images : photos de ton téléphone, captures Pinterest, lieux, objets, tenues…</button>`}]);
}
const tuileV=(v,ro)=>`<figure class="vbt" ${ro?'':`data-act2="vedit" data-id="${esc(v.id)}" tabindex="0" role="button" aria-label="Modifier cette image"`}><img src="${esc(photo(v.src))}" alt="${esc(v.mot||'')}" loading="lazy">${v.mot?`<figcaption>${esc(v.mot)}</figcaption>`:''}</figure>`;
function visAjouter(th){
  const T=VTH.find(t=>t[0]===th),d=$('#dlg');
  d.innerHTML=`<h2>${T?`${T[2]} ${T[1]}`:'Ajouter des images'}</h2>${T?`<p class="nul">${esc(T[3])}</p>`:`<label class="vlab">Thème<select class="in" id="vth"><option value="">Sans thème</option>${VTH.map(([k,t,e])=>`<option value="${k}">${e} ${t}</option>`).join('')}</select></label>`}<label class="vlab">Une phrase sur l'image (facultatif)<input class="in" id="vmot" autocomplete="off" placeholder="Un mot, une phrase"></label>${T?`<div class="sug">${T[4].map(m=>`<button type="button" data-vm="${esc(m)}">${esc(m)}</button>`).join('')}</div>`:''}<div class="pbt"><button class="btn lt" data-fermer>Annuler</button><button class="btn" data-vgo="${esc(th||'')}">Choisir des photos</button></div>`;
  d.showModal();
}
function visModifier(id){
  const v=items.get(id);if(!v)return;const d=$('#dlg');
  d.innerHTML=`<img class="pvue" src="${esc(photo(v.src))}" alt=""><label class="vlab">Phrase sur l'image<input class="in" id="vmot" autocomplete="off" value="${esc(v.mot||'')}"></label><label class="vlab">Thème<select class="in" id="vth"><option value="">Sans thème</option>${VTH.map(([k,t,e])=>`<option value="${k}" ${v.th===k?'selected':''}>${e} ${t}</option>`).join('')}</select></label><div class="pbt"><button class="btn lt" data-vdel="${esc(id)}">Retirer</button><button class="btn lt" data-vmov="${esc(id)}" data-i="-1" aria-label="Avancer">←</button><button class="btn lt" data-vmov="${esc(id)}" data-i="1" aria-label="Reculer">→</button><button class="btn" data-vok="${esc(id)}">Enregistrer</button></div>`;
  d.showModal();
}
function visMantras(){const d=$('#dlg');d.innerHTML=`<h2>Des idées de mantra</h2><p class="nul">Touche celle qui te parle, tu pourras la changer ensuite.</p><div class="mods">${MANTRAS.map(m=>`<button data-vman="${esc(m)}">${esc(m)}</button>`).join('')}</div><button class="lk" data-fermer>Fermer</button>`;d.showModal()}
async function visEnvoyer(F){
  const c=visCtx||{};visCtx=null;let premier=true;
  for(const f of F){if(!/^image\//.test(f.type)){toast('Seulement des images.');continue}
    try{say('Ajout de la photo…');const {src}=await api('POST','/api/image',f,'');put('vb-'+uid(),{kind:'vision',src,mot:premier?c.mot||'':'',th:c.th||'',at:Date.now()});premier=false;frais()}
    catch(e){say('Photo non ajoutée. Essaie en JPG ou PNG.',true)}}
  if(!premier)say('Tout est enregistré.');
}
addEventListener('hashchange',()=>{if(visPlein){visPlein=false;document.body.classList.remove('vbfull')}});
$('#fvis').addEventListener('change',e=>{visEnvoyer([...e.target.files]);e.target.value=''});
$('#dlg').addEventListener('click',e=>{
  const t=e.target.closest('[data-vm],[data-vgo],[data-vok],[data-vdel],[data-vmov],[data-vman]');if(!t)return;const d=t.dataset,dlg=$('#dlg');
  if(d.vm!==undefined){$('#vmot').value=d.vm;return}
  if(d.vgo!==undefined){visCtx={th:d.vgo||$('#vth')?.value||'',mot:$('#vmot').value.trim()};dlg.close();return $('#fvis').click()}
  if(d.vok){const v=items.get(d.vok);put(d.vok,{...v,mot:$('#vmot').value.trim(),th:$('#vth').value});dlg.close();return frais()}
  if(d.vdel){const id=d.vdel,old=items.get(id);dlg.close();items.delete(id);save(id);frais();return toast('Image retirée.',()=>{put(id,old);frais()})}
  if(d.vmov){const L=visL(),i=L.findIndex(v=>v.id===d.vmov),j=i+(+d.i);if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]];L.forEach((v,n)=>{if(v.o!==n){items.get(v.id).o=n;save(v.id)}});return frais()}
  if(d.vman){const m=items.get('mantra')||{kind:'mantra',text:''};put('mantra',{...m,kind:'mantra',text:d.vman});dlg.close();return frais()}
});
view.addEventListener('click',e=>{const f=e.target.closest('[data-act2="vedit"]');if(f&&!edit)visModifier(f.dataset.id)});
view.addEventListener('keydown',e=>{const f=e.target.closest?.('[data-act2="vedit"]');if(f&&(e.key==='Enter'||e.key===' ')){e.preventDefault();visModifier(f.dataset.id)}});

/* ---------- Mes achats ---------- */
/* Un article = doc « achat » : title, lien, prix, qte, cat, done. Chaque ligne garde le lien direct de la boutique. */
const SAC=(t=18)=>`<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 8.5h13.6l1.1 10.2a2 2 0 0 1-2 2.3H6.1a2 2 0 0 1-2-2.3z"/><path d="M8.6 11V7.2a3.4 3.4 0 0 1 6.8 0V11"/></svg>`;
const ACATS=()=>[['moi','👜','Pour moi'],['animal','🐾',prive().animal?'Pour '+animalNom():'Pour mon animal'],['maison','🏠',"Pour l'appartement"],['autre','🛍️','Le reste']];
const achats=()=>list('achat').sort((a,b)=>rang(a,b)||a.at-b.at),catA=a=>ACATS().some(c=>c[0]===a.cat)?a.cat:'autre';
const coutA=a=>(+a.prix||0)*(a.qte==null||a.qte===''?1:+a.qte||0),totA=L=>L.reduce((s,a)=>s+coutA(a),0);
const urlA=v=>{v=String(v||'').trim();if(!v)return '';try{const u=new URL(/^[a-z][a-z\d+.-]*:/i.test(v)?v:'https://'+v);return /^https?:$/.test(u.protocol)&&u.hostname.includes('.')?u.href:''}catch{return ''}};
const siteA=u=>new URL(u).hostname.replace(/^www\./,'');
/* Part des achats à ajouter au budget de départ. prive().enveloppes = {catégorie: id d'un poste} : ce poste couvre déjà la catégorie, seul le dépassement s'ajoute. */
function achB(){
  if(!carteOk())return {plus:0,paye:0,env:[]};const A=achats(),env=[];let plus=0;
  for(const [k,,n] of ACATS()){const t=totA(A.filter(a=>catA(a)===k)),b=items.get(prive().enveloppes?.[k]),c=b&&b.freq!=='an'?+b.prevu||0:0;plus+=Math.max(0,t-c);if(c&&t)env.push([nomT('ach:'+k,n),t,c,(b.title||'').trim()])}
  return {plus,paye:totA(A.filter(a=>a.done)),env};
}
const envA=e=>e.map(([n,t,c,b])=>`${esc(n)} : ${eur(t)} sur les ${eur(c)} déjà prévus dans « ${esc(b)} »${t>c?`, ${eur(t-c)} en plus`:''}`).join('<br>');
const lienMod=new Set();let catDer='moi';
const ligneA=a=>{const u=urlA(a.lien),m=lienMod.has(a.id)||(!u&&!!String(a.lien||'').trim());return `<div class="al ach ${a.done?'done':''}" data-sid="${esc(a.id)}">${hd(a.title)}${chk(a.id,'done','Acheté')}<div class="at">${txt(a.id,'title','Article')}<button class="achs" data-act="alien" data-id="${esc(a.id)}" title="${u?'Changer le lien':'Ajouter le lien'}" aria-label="${u?'Changer le lien':'Ajouter le lien'}">✎</button>${m?`<input class="in achl" type="text" inputmode="url" ${att(a.id,'lien')} placeholder="Lien" aria-label="Lien de l'article" autocomplete="off" value="${esc(a.lien||'')}">`:''}</div><label class="achq">×<input type="number" min="1" step="1" class="in num" ${att(a.id,'qte')} aria-label="Quantité" value="${a.qte??1}"></label><label class="achp">${num(a.id,'prix','Prix en euros')}€</label>${a.done?'<span class="achb ok">Acheté</span>':u?`<a class="btn achb" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Acheter</a>`:'<span class="achb"></span>'}${x('achdel',a.id)}</div>`};
function achatsVue(){
  const A=achats(),tot=totA(A),ok=totA(A.filter(a=>a.done)),sans=A.filter(a=>!a.done&&!+a.prix).length,C=ACATS(),bud=achB();
  return tete('Mes achats','<a class="lk" href="#dubai">‹ Dubaï</a>')+blocs('achats',[{id:'total',n:'Total',w:12,h:`<section class="pan"><div class="mois"><div><span>Reste à payer</span><b>${eur(tot-ok)}</b></div><div><span>Déjà acheté</span><b>${eur(ok)}</b></div><div><span>En tout</span><b>${eur(tot)}</b></div></div>${sans?`<p class="nul">${sans} article${sans>1?'s':''} sans prix, pas encore compté${sans>1?'s':''}.</p>`:''}${tot?`<p class="nul">Ajouté à mon budget Dubaï : ${eur(bud.plus)}${bud.env.length?`<br>${envA(bud.env)}`:''}</p>`:''}
<form class="qa" data-form="achat"><input class="in" id="qac" placeholder="Article, par exemple canapé" aria-label="Article" autocomplete="off"><input class="in" id="qac-l" type="text" inputmode="url" placeholder="Lien" aria-label="Lien" autocomplete="off"><input type="number" step="any" min="0" class="in num" id="qac-p" placeholder="Prix (€)" aria-label="Prix en euros"><select class="in" id="qac-c" aria-label="Pour qui ou pour quoi">${C.map(([k,,n])=>`<option value="${k}" ${k===catDer?'selected':''}>${esc(nomT('ach:'+k,n))}</option>`).join('')}</select><button class="btn">Ajouter</button></form></section>`},
  ...C.map(([k,em,n])=>{const L=A.filter(a=>catA(a)===k);return {id:'a-'+k,n,w:6,h:`<section class="pan"><div class="acht"><h2><span aria-hidden="true">${em}</span> ${ti('ach:'+k,n)}</h2><b>${eur(totA(L))}</b></div>${zone('achat',k,L.map(ligneA).join(''))}<button class="lk" data-act="achadd" data-id="${k}">+ Article</button></section>`}})]);
}

/* ---------- Navigation ---------- */
const VUES={accueil:['Accueil',accueil],objectifs:['Objectifs 2027',objectifs],dubai:['Dubaï',dubai],achats:['Mes achats',achatsVue],projets:['Projets',projetsVue],epargne:['Épargne',finances],routines:['Routines',habitudes],vision:['Vision board 2027',vision],papiers:['Mes papiers',papiers],actions:['Actions',actionsVue]};
const pages=()=>list('page').sort((a,b)=>a.at-b.at);
const titreP=id=>VUES[id]?nomT('page:'+id,VUES[id][0]):items.get(id)?.title||'Sans titre';
function nav(){
  const n=ouvertes().filter(a=>!a.goal&&!a.proj&&a.due&&a.due<today()).length,N=mise().nav||[],off=mise().navoff||[],pos=i=>{const k=N.indexOf(i);return k<0?999:k};
  const T=[...Object.keys(VUES).filter(k=>k!=='actions'&&k!=='achats'&&(k!=='dubai'||items.has('j-dubai'))),...pages().map(p=>p.id)].map((i,k)=>[i,k]).sort((a,b)=>pos(a[0])-pos(b[0])||a[1]-b[1]).map(a=>a[0]),V=T.filter(i=>!off.includes(i));
  $('#nav').dataset.sg='nav';$('#nav').dataset.sk='nav';
  $('#nav').innerHTML=edit?V.map(i=>`<div class="ne" data-sid="${esc(i)}">${hd(titreP(i))}<input class="ti" id="${esc('nv_'+i)}" ${VUES[i]?`data-tt="page:${i}"`:`data-np="${esc(i)}"`} aria-label="Nom dans le menu" value="${esc(titreP(i))}">${i==='accueil'?'':`<button class="ib" data-ed="cacherp" data-id="${esc(i)}" aria-label="Retirer ${esc(titreP(i))} du menu" title="Retirer du menu">×</button>`}</div>`).join('')+(off.length?`<div class="mq">${off.filter(i=>T.includes(i)).map(i=>`<button data-ed="montrerp" data-id="${esc(i)}">${esc(titreP(i))} +</button>`).join('')}</div>`:''):V.map(i=>{const a=`<a href="#${esc(i)}" ${route===i?'aria-current="page"':''}>${esc(titreP(i))}${i==='accueil'&&n?`<i>${n}</i>`:''}</a>`;return i==='dubai'&&carteOk()?`<div class="nd ${['dubai','achats'].includes(route)?'ouv':''}">${a}<div class="ns"><div><a href="#achats" ${route==='achats'?'aria-current="page"':''}>${SAC()}<span>${esc(titreP('achats'))}</span></a></div></div></div>`:a}).join('');
}
function show(){
  appliquerTheme();stale=false;const p=items.get(route);if(!VUES[route]&&p?.kind!=='page')route='accueil';nav();
  if(VUES[route]){view.innerHTML=`<div class="pg">${VUES[route][1]()}</div>`;hauteur();ranger2();monterCarte()}else tableau(route,p);
}
const hauteur=()=>{if(!CSS.supports('field-sizing','content'))for(const t of view.querySelectorAll('textarea.tx')){t.style.height='auto';t.style.height=t.scrollHeight+'px'}};
function go(){regle=false;epMod='';if(edit&&!VUES[location.hash.slice(1)||'accueil']){edit=false;document.body.classList.remove('edit');roue.setAttribute('aria-pressed',false)}route=location.hash.slice(1)||'accueil';sel=null;adding=null;show();scrollTo(0,0)}
addEventListener('hashchange',go);
/* Rafraîchir sans perdre le curseur ni avaler un clic en cours */
let bas=false,att2=false;
addEventListener('pointerdown',()=>bas=true,true);
for(const e of ['pointerup','pointercancel'])addEventListener(e,()=>setTimeout(()=>{bas=false;if(att2)frais()},0),true);
function frais(f){
  if(bas&&!f){att2=true;return}att2=false;const a=document.activeElement,id=f||a?.id,y=scrollY;let s=null;try{s=[a.selectionStart,a.selectionEnd]}catch(e){}
  show();scrollTo(0,y);const n=id&&document.getElementById(id);if(n){n.focus({preventScroll:!f});if(!f&&s&&s[0]!=null)try{n.setSelectionRange(...s)}catch(e){}}
}
/* Mur des pages libres */
const place0=()=>(view.clientWidth||innerWidth-220)-2*Math.max(16,innerWidth*.03),nbCol=()=>Math.max(place0()>330?2:1,Math.min(5,Math.floor(place0()/250)));
const largeur=()=>place0()/nbCol();
function colonnes(L){const C=[...Array(nbCol())].map(()=>({h:0,t:''}));for(const [h,t] of L){const c=C.reduce((a,b)=>b.h<a.h-1?b:a);c.h+=h+14;c.t+=t}return C.map(c=>`<div>${c.t}</div>`).join('')}
let rzT,lastW=innerWidth;addEventListener('resize',()=>{clearTimeout(rzT);rzT=setTimeout(()=>{if(innerWidth!==lastW){lastW=innerWidth;if(typing())stale=true;else show()}},200)});

/* ---------- Tableaux libres ---------- */
const G20=20,snap=n=>Math.round(n/G20)*G20;
const OUT=[['image','Photo'],['note','Note'],['titre','Grand titre'],['liste','Liste à cocher'],['jauge','Budget'],['rebours','Compte à rebours']];
const TAILLE={image:[300,220],note:[260,180],titre:[460,80],liste:[300,260],jauge:[260,200],rebours:[260,180]};
const pastilles=(c,a,n)=>`<span class="sw">${[...Array(n)].map((_,i)=>`<button class="c${i}" data-${a}="${i}" aria-pressed="${c===i}" aria-label="Couleur ${i+1}"></button>`).join('')}</span>`;
const mine=p=>list('card').filter(c=>c.page===p);
function jaugeTxt(k){const p=k.cible>0?Math.min(100,Math.max(0,Math.round(k.val/k.cible*100))):0;return [k.cible>0?p+' %':'À remplir',p]}
function corps(k){
  const t=`<textarea class="ttl" rows="1" data-k="title" aria-label="Titre" placeholder="Titre">${esc(k.title)}</textarea>`;
  if(k.type==='titre')return `<textarea data-k="text" aria-label="Grand titre" placeholder="Ton titre">${esc(k.text)}</textarea>`;
  if(k.type==='note')return t+`<textarea class="txa" data-k="text" aria-label="Note" placeholder="Écris ici">${esc(k.text)}</textarea>`;
  if(k.type==='image')return k.src?`<img src="${esc(photo(k.src))}" alt="" draggable="false" ${libre()?'':`style="aspect-ratio:${+k.w}/${+k.h}"`}>`:`<button class="pick" data-pick>Choisir une photo<br>ou la glisser ici</button>`;
  if(k.type==='liste')return t+k.items.map((s,i)=>`<div class="row step ${s.d?'done':''}" data-i="${i}"><input type="checkbox" class="ck" data-kd aria-label="Fait" ${s.d?'checked':''}><textarea rows="1" data-ki aria-label="Élément" placeholder="À écrire">${esc(s.t)}</textarea><button class="ib" data-kx aria-label="Supprimer la ligne">×</button></div>`).join('')+`<button class="txt" data-kadd style="padding-left:0">+ Ajouter une ligne</button>`;
  if(k.type==='jauge'){const [x,p]=jaugeTxt(k);return t+`<div class="big" data-big>${x}</div><div class="bar"><i style="width:${p}%"></i></div><div class="nums"><label>J'ai (${esc(k.unit||'€')})<input class="num" type="number" min="0" step="any" data-k="val" value="${+k.val||''}"></label><label>Je vise (${esc(k.unit||'€')})<input class="num" type="number" min="0" step="any" data-k="cible" value="${+k.cible||''}"></label></div>`}
  return t+`<div class="big" data-big>${rebTxt(k)}</div><input type="date" data-k="date" aria-label="Date" value="${esc(k.date)}">`;
}
const rebTxt=k=>{if(!k.date)return 'Un jour';const n=reste(k.date);return n>1?n+' jours':n===1?'Demain':n===0?"C'est là !":'Passé'};
const carte=k=>`<article class="card ${k.type} ${k.src?'full':''} c${+k.color||0} ${sel===k.id?'sel':''} ${k.y<60?'low':''}" data-card="${esc(k.id)}" style="left:${+k.x}px;top:${+k.y}px;width:${+k.w}px;height:${+k.h}px;z-index:${(+k.z||0)+1}"><div class="grip" title="Déplacer"></div><div class="bd">${corps(k)}</div><div class="ed">${k.type==='titre'||k.src?'':pastilles(k.color||0,'kc',7)}${k.type==='image'&&k.src?'<button class="x" data-pick>Changer</button>':''}<button class="x" data-kdel>Supprimer</button></div><div class="rz" title="Agrandir"></div></article>`;
function tableau(id,p,focus){
  const K=mine(id).sort((a,b)=>(a.z||0)-(b.z||0)),w=$('.wrap'),sx=w?.scrollLeft||0;
  view.innerHTML=`<div class="pg c${+p.color||0}" style="padding-top:20px"><div class="ph"><input class="name" id="pt" aria-label="Nom de la page" placeholder="Nom de la page" value="${esc(p.title)}"><button class="txt" id="pmode">${p.libre?'Ranger en mur':'Placer librement'}</button><button class="txt" id="pdel">Supprimer la page</button></div><div class="tools">${OUT.map(([t,n])=>`<button class="btn ${t==='image'?'':'lt'}" data-new="${t}">+ ${n}</button>`).join('')}</div>${p.libre?`<div class="wrap"><div class="canvas" id="cv">${K.map(carte).join('')}</div></div>`:`<div class="mur" id="cv">${colonnes(K.map(k=>[haute(k),carte(k)]))}</div>`}</div>`;
  if(p.libre){etendre();$('.wrap').scrollLeft=sx}else fitMur();if(focus)$(focus)?.focus();
}
const libre=()=>!!items.get(route)?.libre;
const haute=k=>k.type==='image'?largeur()*(k.src?k.h/k.w:.8):k.type==='liste'?120+k.items.length*46:k.type==='titre'?130:200;
const fitMur=()=>{if(!CSS.supports('field-sizing','content'))for(const t of view.querySelectorAll('.mur textarea')){t.style.height='auto';t.style.height=t.scrollHeight+'px'}};
function etendre(){if(!libre())return;const K=mine(route),c=$('#cv');if(!c)return;c.style.height=Math.max(640,innerHeight-190,...K.map(k=>k.y+k.h+80))+'px';c.style.width=Math.max(0,...K.map(k=>k.x+k.w+20))+'px'}
const redo=f=>tableau(route,items.get(route),f);
const haut=()=>Math.max(0,...mine(route).map(k=>k.z||0))+1;
function place(w,h){ // première place libre visible
  const K=mine(route),W=Math.max(w+40,$('.wrap')?.clientWidth||960);
  for(let y=20;;y+=20)for(let x=20;x+w<=W-10;x+=20)if(!K.some(k=>x<k.x+k.w+20&&x+w+20>k.x&&y<k.y+k.h+20&&y+h+20>k.y))return[x,y];
}
function nouvelle(type,extra={},at){
  const [w,h]=extra.w?[extra.w,extra.h]:TAILLE[type],[x,y]=at||place(w,h),id='k-'+uid();
  put(id,{kind:'card',page:route,type,x,y,w,h,z:haut(),color:0,...(type==='liste'?{title:'',items:[{t:'',d:false}]}:type==='jauge'?{title:'',val:0,cible:0,unit:'€'}:type==='rebours'?{title:'',date:''}:{title:'',text:''}),...extra});sel=id;return id;
}
let cible=null;
async function photos(files,at,into){
  for(const f of files){
    try{
      say('Ajout de la photo…');const pg=route,{src}=await api('POST','/api/image',f);
      const r=await new Promise(ok=>{const i=new Image();i.onload=()=>ok(i.naturalHeight/i.naturalWidth);i.onerror=()=>ok(.75);i.src=src});
      if(route!==pg)return;
      const k=into&&items.get(into);
      if(k){k.src=src;if(!libre())k.h=Math.max(80,snap(k.w*r));save(into);into=null}else{const w=r>1?240:320;nouvelle('image',{src,w,h:Math.max(80,snap(w*r))},libre()?at:null);if(at)at=[at[0]+40,at[1]+40]}
      redo();
    }catch(e){say("Cette photo n'a pas pu être ajoutée. Essaie en JPG ou PNG.",true);toast("Photo non ajoutée. Essaie en JPG ou PNG.")}
  }
}
$('#file').addEventListener('change',e=>{if(vers){const o=vers;vers=null;ranger([...e.target.files],o);e.target.value='';return}photos([...e.target.files],null,cible);e.target.value='';cible=null});
/* Déplacer et agrandir */
let drag=null;
view.addEventListener('pointerdown',e=>{
  const el=e.target.closest('[data-card]');
  if(!el){if(e.target.id==='cv'&&sel){sel=null;view.querySelector('.sel')?.classList.remove('sel')}return}
  const id=el.dataset.card,k=items.get(id);
  if(sel!==id){view.querySelector('.sel')?.classList.remove('sel');sel=id;el.classList.add('sel')}
  const rz=e.target.closest('.rz');if(!rz&&!e.target.closest('.grip')&&e.target.tagName!=='IMG')return;
  e.preventDefault();document.activeElement?.blur();
  if(!libre()){drag={mur:1,el,id,px:e.clientX,py:e.clientY};el.setPointerCapture(e.pointerId);return}
  el.setPointerCapture(e.pointerId);k.z=haut();el.style.zIndex=k.z+1;el.classList.add('move');
  const w=$('.wrap');drag={el,k,id,rz,px:e.clientX,py:e.clientY+scrollY,sl:w.scrollLeft,x:k.x,y:k.y,w:k.w,h:k.h};
});
view.addEventListener('pointermove',e=>{
  if(!drag)return;
  if(drag.mur){const d=drag,x=e.clientX-d.px,y=e.clientY-d.py;if(!d.on&&Math.hypot(x,y)<8)return;d.on=1;d.el.classList.add('move');d.el.style.transform=`translate(${x}px,${y}px)`;
    const c=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-card]');if(d.c!==c){d.c?.classList.remove('cible');d.c=c!==d.el?c:null;d.c?.classList.add('cible')}return}
  const d=drag,dx=e.clientX-d.px+$('.wrap').scrollLeft-d.sl,dy=e.clientY+scrollY-d.py;
  if(d.rz){d.k.w=Math.max(140,snap(d.w+dx));d.k.h=Math.max(80,snap(d.h+dy))}else{d.k.x=Math.max(0,snap(d.x+dx));d.k.y=Math.max(0,snap(d.y+dy))}
  Object.assign(d.el.style,{left:d.k.x+'px',top:d.k.y+'px',width:d.k.w+'px',height:d.k.h+'px'});d.el.classList.toggle('low',d.k.y<60);
});
const lache=()=>{if(!drag)return;
  if(drag.mur){const d=drag;drag=null;if(!d.on)return;if(d.c){const L=mine(route).sort((a,b)=>(a.z||0)-(b.z||0)).map(k=>k.id),de=L.indexOf(d.id),vers=L.indexOf(d.c.dataset.card);L.splice(vers,0,L.splice(de,1)[0]);L.forEach((id,i)=>{const k=items.get(id);if(k.z!==i){k.z=i;save(id)}})}return redo()}
  drag.el.classList.remove('move');save(drag.id);drag=null;etendre()};
view.addEventListener('pointerup',lache);view.addEventListener('pointercancel',lache);
const surCv=e=>e.target.closest?.('#cv');
addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();$('#cv')?.classList.toggle('drop',!!surCv(e))}});
addEventListener('dragleave',e=>{if(!e.relatedTarget)$('#cv')?.classList.remove('drop')});
addEventListener('drop',e=>{
  if(!e.dataTransfer.files.length)return;e.preventDefault();$('#cv')?.classList.remove('drop');if(route==='dubai')return ranger([...e.dataTransfer.files].filter(f=>f.type.startsWith('image/')||/\.hei[cf]$/i.test(f.name)),'galerie');const c=surCv(e);if(!c)return;
  const r=c.getBoundingClientRect(),id=e.target.closest('[data-card]')?.dataset.card,k=items.get(id);
  photos([...e.dataTransfer.files].filter(f=>f.type.startsWith('image/')||/\.hei[cf]$/i.test(f.name)),[Math.max(0,snap(e.clientX-r.left-100)),Math.max(0,snap(e.clientY-r.top-60))],k?.type==='image'&&!k.src?id:null);
});
addEventListener('paste',e=>{const f=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(f.length&&$('#cv')){e.preventDefault();photos(f)}});
view.addEventListener('dblclick',e=>{const r=e.target.closest('.tbb tr[data-sid]');if(r&&!e.target.closest('input,textarea'))return noteB(r.dataset.sid)});
view.addEventListener('dblclick',e=>{if(e.target.id!=='cv'||!libre())return;const r=e.target.getBoundingClientRect(),id=nouvelle('note',{},[Math.max(0,snap(e.clientX-r.left)),Math.max(0,snap(e.clientY-r.top))]);redo(`[data-card="${id}"] .ttl`)});

/* ---------- Saisie ---------- */
const act0=(t,due,proj)=>{const id='a-'+uid();put(id,{kind:'action',title:t,done:false,due:due||'',proj:proj||'',at:Date.now()});return id};
view.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target.dataset.form,id=e.target.dataset.id,v=i=>$('#'+i)?.value.trim()||'';
  if(f==='action'){const t=v('qa-t'),r=v('qa-r'),g=items.get(r);if(!t)return;if(g?.kind==='goal'){g.steps.push({t,d:false,due:v('qa-d')});save(r)}else act0(t,v('qa-d'),r);return frais('qa-t')}
  if(f==='habit'&&v('qh')){put('h-'+uid(),{kind:'habit',title:v('qh'),but:Math.min(7,Math.max(1,+v('qb')||3)),days:{},at:Date.now()});return frais('qh')}
  if(f==='verser'){const s=Math.abs(+v('v-'+id)||0)*(e.submitter?.name==='moins'?-1:1),p=items.get(id)||defaut(id),av=+p.val||0;if(!s)return;items.set(id,p);p.val=Math.round((av+s)*100)/100;save(id);frais('v-'+id);return toast(`${s>0?'Ajouté':'Retiré'} : ${eur(Math.abs(s))}`,()=>{p.val=av;save(id);show()})}
  if(f==='envie'&&v('qv')){put('v-'+uid(),{kind:'envie',title:v('qv'),prix:+v('qv-p')||null,mis:null,done:false,at:Date.now()});return frais('qv')}
  if(f==='achat'){let t=v('qac'),l=v('qac-l');if(!l&&/^(https?:\/\/|www\.)\S+$/i.test(t)){l=t;t=''}if(!t&&!l)return;const u=urlA(l);catDer=$('#qac-c').value;put('ac-'+uid(),{kind:'achat',title:t||(u?siteA(u):l),lien:l,prix:+v('qac-p')||null,qte:1,cat:catDer,done:false,at:Date.now()});return frais('qac')}
  if(f==='projet'&&v('qp')){put('j-'+uid(),{kind:'projet',title:v('qp'),stat:0,due:'',at:Date.now()});return frais('qp')}
  if(f==='cat'&&v('qg')){const n='c-'+uid(),t=v('qg');maj(o=>{o.obj=structuredClone(OBJ());o.obj.find(c=>c.id===id).cats.push({id:n,t})});adding=id+'/'+n;return frais('qg')}
  if(f==='goal'&&v('qg')){const [col,cat]=id.split('/');put('g'+uid(),{kind:'goal',col,cat,title:v('qg'),cible:0,val:0,unit:v('qg-u'),due:'',done:false,star:false,steps:[],at:Date.now()});return frais('qg')}
});
view.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const {act,id,i}=b.dataset,g=items.get(id);
  if(act){
    if(act.startsWith('cy'))return agirCycle(act,id,i);
    if(act==='sem')decal+=+i;
    else if(act==='prioadd'){const s=items.get(id)||defaut(id);items.set(id,s);s.prio=[...(s.prio||[]),{t:'',d:false}];save(id);return frais(`${id}_prio-${s.prio.length-1}-t`)}
    else if(act==='priodel'){const s=items.get(id),old=s.prio[+i];s.prio.splice(+i,1);save(id);frais();return toast(id==='s-liste'?'Retiré de ta liste.':'Priorité retirée.',()=>{s.prio.splice(+i,0,old);save(id);show()})}
    else if(act==='epmod'){epMod=b.dataset.k;frais(EP+'_'+epMod);const c=document.getElementById(EP+'_'+epMod);c?.focus();c?.select?.();return}
    else if(act==='regle'){regle=!regle;return frais(regle?EP+'_cible':undefined)}
    else if(act==='cov'&&id!==animalK())return choisir(id);
    else if(act==='cov'||act==='gal'){vers=act==='gal'?'galerie':id;return $('#file').click()}
    else if(act==='dadd'){const n=act0('','','j-dubai');items.get(n).ph=isNaN(+i)?i:+i;return frais(n+'_title')}
    else if(act==='budvue'){localStorage.setItem('budVue',id);show();return document.querySelector(`[data-act="budvue"][data-id="${id}"]`)?.focus({preventScroll:true})}
    else if(act==='volet'){volet=id;adding=null;show();return document.querySelector(`[data-act="volet"][data-id="${id}"]`)?.focus({preventScroll:true})}
    else if(act==='passer')return passer(id);
    else if(act==='pays'){const o=items.get(id);if(o){const n={...o};if(o.pays==='fr')n.pays='ae';else if(o.pays==='ae')delete n.pays;else n.pays='fr';put(id,n);return frais()}}
    else if(act==='ndadd'){const n='cm-a-'+uid();put(n,{kind:'action',title:'',done:false,due:'',proj:'cm-dubai',qui:'',ph:isNaN(+i)?i:+i,at:Date.now()});return frais(n+'_title')}
    else if(act==='nbadd'){const n='cm-b-'+uid();put(n,{kind:'poste',title:'',paye:{},at:Date.now()});return frais(n+'_title')}
    else if(act==='gadd'){const n=act0('','',animalP());items.get(n).ph=isNaN(+i)?i:+i;return frais(n+'_title')}
    else if(act==='badd'){const n='b-'+uid(),f=b.dataset.f,c=b.dataset.c;put(n,{kind:'poste',title:'',at:Date.now(),...(f?{freq:f}:{}),...(c?{cat:c}:{})});return frais(n+'_title')}
else if(act==='bnote')return noteB(id);
    else if(act==='padd')return papChoisir(id);
    else if(act==='pouv')return papOuvrir(id);
    else if(act==='pdel')return papSuppr(id);
    else if(act==='pon')return papActiver();
    else if(act==='poff')return papDesactiver();
    else if(act==='pdev')return papDeverrouiller();
    else if(act==='pmdp')return papMdp();
    else if(act==='vadd')return visAjouter(id);
    else if(act==='vmant')return visMantras();
    else if(act==='vplein'){visPlein=!visPlein;document.body.classList.toggle('vbfull',visPlein);show();return scrollTo(0,0)}
        else if(act==='bpaie'){const o=items.get(id);if(o){const n={...o};if(o.paie==='an')delete n.paie;else n.paie='an';put(id,n);return frais()}}
        else if(act==='bfreq'){const o=items.get(id);if(o){put(id,{...o,freq:b.dataset.f||''});return frais()}}
    else if(act==='achadd'){const n='ac-'+uid();catDer=id;put(n,{kind:'achat',title:'',lien:'',prix:null,qte:1,cat:id,done:false,at:Date.now()});return frais(n+'_title')}
    else if(act==='alien'){lienMod.add(id);return frais(id+'_lien')}
    else if(act==='ctmod'){ctOuverts.add(id);return frais(id+'_title')}
    else if(act==='ctadd'){const n='ct-'+uid();put(n,{kind:'contact',title:'',stat:'doute',at:Date.now()});ctOuverts.add(n);return frais(n+'_title')}
    else if(act==='cadd'){const n='o-'+uid();put(n,{kind:'cond',title:'',done:false,at:Date.now()});return frais(n+'_title')}
    else if(act==='dnew')put('j-dubai',{kind:'projet',title:'Dubaï',stat:0,due:'',at:1});
    else if(act==='add'){adding=adding===id?null:id;return frais(adding?'qg':undefined)}
    else if(act==='idee'){$('#qg').value=id;$('#qg-u').value=i;return $('#qg').focus()}
    else if(act==='star'){g.star=!g.star;save(id)}
    else if(act==='open')open.has(id)?open.delete(id):open.add(id);
    else if(act==='sadd'){g.steps.push({t:'',d:false,due:''});save(id);return frais(`${id}_steps-${g.steps.length-1}-t`)}
    else if(act==='padd')return frais(act0('','',id)+'_title');
    else if(act==='sdel'){const s=g.steps.splice(+i,1)[0];save(id);frais();return toast('Action supprimée.',()=>{g.steps.splice(+i,0,s);save(id);show()})}
    else if(act==='pdel'){const L=list('action').filter(a=>a.proj===id).map(a=>[a.id,items.get(a.id)]),old=g;for(const [k] of [[id],...L]){items.delete(k);save(k)}show();return toast('Projet supprimé.',()=>{put(id,old);L.forEach(([k,v])=>put(k,v));show()})}
    else return drop(id,{adel:'Action supprimée.',gdel:'Objectif supprimé.',hdel:'Routine supprimée.',cdel:'Catégorie supprimée.',vdel:'Envie supprimée.',bdel:'Poste supprimé.',kdl:'Condition supprimée.',fdel:'Photo supprimée.',kadel:'Ligne supprimée.',ctdel:'Contact supprimé.',achdel:'Article supprimé.'}[act],show);
    return frais();
  }
  const d=b.dataset;
  if(b.id==='pdel'){const r=route;return drop(r,'Page supprimée.',()=>{if(items.has(r)){location.hash=r;route=r;show()}else location.hash='accueil'})}
  if(b.id==='pmode'){const p=items.get(route);p.libre=!p.libre;save(route);sel=null;return redo()}
  if(d.new){if(d.new==='image'){cible=null;vers=null;return $('#file').click()}const n=nouvelle(d.new);redo(`[data-card="${n}"] .bd textarea`);return view.querySelector(`[data-card="${n}"]`).scrollIntoView({block:'nearest'})}
  const c=b.closest('[data-card]')?.dataset.card,k=items.get(c);if(!k)return;const n=+b.closest('[data-i]')?.dataset.i;
  if('pick' in d){cible=c;vers=null;return $('#file').click()}
  if(d.kc)k.color=+d.kc;else if('kdel' in d){sel=null;return drop(c,'Élément supprimé.',show)}
  else if('kx' in d)k.items.splice(n,1);
  else if('kadd' in d){k.items.push({t:'',d:false});save(c);return redo(`[data-card="${c}"] [data-i="${k.items.length-1}"] textarea`)}else return;
  save(c);redo();
});
view.addEventListener('input',e=>{
  const t=e.target,d=t.dataset,v=t.value;
  if(d.mois){const a=v===''?null:Math.round(+v*12*100)/100;poser(d.mois,'prevu',a,500);lier(d.mois,a);const y=document.getElementById(d.mois+'_prevu');if(y)y.value=a??'';return}
  if(d.d&&d.p&&!['checkbox','date'].includes(t.type)&&t.tagName!=='SELECT'){poser(d.d,d.p,t.type==='number'?(v===''?null:+v):v,500);if(d.p==='prevu')lier(d.d,v===''?null:+v);const m=d.p==='prevu'&&view.querySelector(`[data-mois="${CSS.escape(d.d)}"]`);if(m)m.value=v===''?'':Math.round(+v/12*100)/100;return hauteur()}
  if(t.id==='pt'){items.get(route).title=v;save(route,500);return nav()}
  const el=t.closest('[data-card]'),id=el?.dataset.card,k=items.get(id);if(!k||t.type==='checkbox')return;
  if('ki' in d)k.items[+t.closest('[data-i]').dataset.i].t=v;
  else if(d.k){k[d.k]=t.type==='number'?+v||0:v;const g=el.querySelector('[data-big]');if(g&&k.type==='jauge'){const [s,p]=jaugeTxt(k);g.textContent=s;el.querySelector('.bar i').style.width=p+'%'}else if(g)g.textContent=rebTxt(k)}
  else return;save(id,500);
});
view.addEventListener('change',e=>{
  const t=e.target,d=t.dataset;
  if('kd' in d){const c=t.closest('[data-card]').dataset.card;items.get(c).items[+t.closest('[data-i]').dataset.i].d=t.checked;save(c);return redo()}
  if(d.hj){const h=items.get(d.h);h.days={...h.days};if(t.checked)h.days[d.hj]=1;else delete h.days[d.hj];save(d.h);return setTimeout(frais,0)}
  if(d.mois)return setTimeout(frais,0);
  if(!d.d)return;
  if(t.type==='checkbox'){poser(d.d,d.p,t.checked);const e=items.get(d.d);if(e.kind==='envie'&&e.done&&+e.prix)toast(`Acheté. Retire ${eur(e.prix)} de ton épargne si tu l'as payé avec.`)}else if(t.type==='date')poser(d.d,d.p,t.value,300);else if(t.tagName==='SELECT')poser(d.d,d.p,isNaN(+t.value)?t.value:+t.value);
  if(t.type==='date')return; // la date se rafraîchit en quittant le champ, pour ne pas couper la frappe
  if(d.d===EP&&(d.p==='cible'||d.p==='coussin'))regle=false;
  if(d.d===EP&&(d.p==='val'||d.p==='avenir')){if(d.p==='val'&&t.value==='')poser(EP,'val',0);epMod=''}
  setTimeout(frais,0);
});
view.addEventListener('toggle',e=>{if(e.target.matches?.('[data-gd]')&&!edit)localStorage.setItem('animalOuvert',e.target.open?'1':'0')},true);
view.addEventListener('toggle',e=>{const k=e.target.dataset?.rp;if(k&&!edit)localStorage.setItem(k,e.target.open?'0':'1')},true);
view.addEventListener('toggle',e=>{const k=e.target.dataset?.ctc;if(k)e.target.open?ctOuverts.add(k):ctOuverts.delete(k);if(k&&e.target.open)hauteur()},true);
view.addEventListener('input',e=>{const c=e.target.closest('.ctc'),p=e.target.dataset.p;if(c&&(p==='title'||p==='quoi'))c.querySelector(p==='title'?'summary b':'summary span').textContent=e.target.value||(p==='title'?'Sans nom':'')});
view.addEventListener('focusout',e=>{const d=e.target.dataset;if(epMod&&d.d===EP&&d.p===epMod){epMod='';setTimeout(frais,0)}});
view.addEventListener('focusout',e=>{const d=e.target.dataset;if(d.p==='lien'&&lienMod.delete(d.d))setTimeout(frais,0)});
view.addEventListener('focusout',e=>{if(e.target.type==='date'&&e.target.dataset.d)setTimeout(frais,0)});
view.addEventListener('keydown',e=>{
  const t=e.target,d=t.dataset;if(e.key==='Escape'&&adding){adding=null;return frais()}
  if(e.key!=='Enter'||e.shiftKey||e.isComposing)return;
  if('ki' in d){e.preventDefault();t.closest('.bd').querySelector('[data-kadd]').click()}
  else if(d.k==='title'||t.classList.contains('tx')||t.classList.contains('achl')){e.preventDefault();t.blur()}
});

/* ---------- Nouvelle page ---------- */
const L0=a=>a.map(t=>({t,d:false}));
const MODELES=[['Page vide','Notes, listes, budgets, photos, échéances.',[]],
['Décision','Options, critères, coût, date limite.',[['rebours',{title:'À trancher avant',date:''}],['note',{title:'Option A'}],['note',{title:'Option B'}],['liste',{title:'Infos à obtenir',items:L0([''])}],['jauge',{title:'Budget disponible',val:0,cible:0,unit:'€'}],['note',{title:'Décision'}]]],
['Voyage','Départ, budget, réservations.',[['rebours',{title:'Départ',date:''}],['jauge',{title:'Budget',val:0,cible:0,unit:'€'}],['liste',{title:'À réserver',items:L0(['Transport','Logement','Assurance'])}],['note',{title:'Adresses'}]]],
['Documents','Contrats, échéances, numéros utiles.',[['liste',{title:'Contrats à renouveler',items:L0([''])}],['liste',{title:'Documents à jour',items:L0(["Pièce d'identité",'Passeport','Permis'])}],['note',{title:'Contacts utiles'}]]]];
$('#newpage').addEventListener('click',()=>{$('#dlg').innerHTML=`<h2>Nouvelle page</h2><input class="in" id="np" placeholder="Nom" aria-label="Nom de la page" autocomplete="off"><div class="mods">${MODELES.map(([n,d],i)=>`<button data-m="${i}">${n}<small>${d}</small></button>`).join('')}</div><button class="lk" data-fermer>Annuler</button>`;$('#dlg').showModal()});
$('#dlg').addEventListener('input',e=>{const t=e.target;if(t.id==='ntb'){const v=t.value;poser(t.dataset.nid,'note',v.trim()?v:'',500)}});
$('#dlg').addEventListener('close',()=>{if($('#dlg').dataset.nb){delete $('#dlg').dataset.nb;frais()}});
$('#dlg').addEventListener('click',e=>{
  const s=e.target.closest('[data-src]'),mc=e.target.closest('[data-mac]');
  if(s){poser('covers',s.dataset.k,s.dataset.src);$('#dlg').close();return show()}
  if(mc){vers=mc.dataset.mac;$('#dlg').close();return $('#file').click()}
  if(e.target.closest('[data-fermer]')||e.target===$('#dlg'))return $('#dlg').close();const b=e.target.closest('[data-m]');if(!b)return;
  const [n,,K]=MODELES[+b.dataset.m],id='p-'+uid();put(id,{kind:'page',title:$('#np').value.trim()||(+b.dataset.m?n:'Nouvelle page'),color:0,at:Date.now()});
  K.forEach(([type,o],i)=>put('k-'+uid(),{kind:'card',page:id,type,x:20+(i%3)*300,y:20+Math.floor(i/3)*280,w:280,h:260,z:i,color:0,title:'',text:'',...structuredClone(o)}));
  $('#dlg').close();location.hash=id;
});

/* ---------- Démarrage ---------- */
const typing=()=>document.activeElement?.matches?.('textarea,input:not([type=checkbox]),select');
async function charge(){
  try{
    const avant=new Set(pending.keys()),revs=tick,all=await api('GET','/api/tout');if(revs!==tick)return;
    for(const id of [...items.keys()])if(!(id in all)&&!pending.has(id)&&!avant.has(id))items.delete(id);
    for(const id in all)if(!pending.has(id)&&!avant.has(id))items.set(id,all[id]);
    amorcer();if(!pending.size)say('Tout est enregistré.');return true;
  }catch(e){say("Connexion perdue. Recharge dans un instant.",true)}
}
let tick=0;const save0=save;save=function(id,w){tick++;save0(id,w)};
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden){for(const id of [...pending.keys()])flush(id,true)}
  else if(!drag&&!dep&&!pending.size&&!$('#dlg').open&&!$('#quiz')&&await charge()){if(vide())return;await lireAv();if(typing())stale=true;else show();duJourPerso()}
});
document.addEventListener('focusout',()=>setTimeout(()=>{if(stale&&!typing()&&!drag&&!dep)show()},150));
addEventListener('pagehide',()=>{for(const id of [...pending.keys()])flush(id,true)});
async function demarrer(){
  const {data:{session}}=await sb.auth.getSession();moi=session?.user||null;
  if(ARRIVEE&&moi){history.replaceState(null,'',location.pathname+'#accueil');$('#porte').hidden=true;$('#mdp').hidden=false;$('#mdp1').focus();return}
  $('#porte').hidden=!!moi;if(!moi)return say('');
  say('Chargement…');while(!await charge())await new Promise(r=>setTimeout(r,3000));
  if(vide())return bienvenue();
  await lireAv();go();alerteDemandes();duJourPerso();
}
$('#mdp').addEventListener('submit',async e=>{
  e.preventDefault();const a=$('#mdp1').value,b=$('#mdp2').value,m=$('#merr');
  if(a.length<8)return m.textContent='8 caractères minimum.';if(a!==b)return m.textContent='Les deux mots de passe ne sont pas pareils.';
  e.target.querySelector('button').disabled=true;const {error}=await sb.auth.updateUser({password:a});
  if(error){e.target.querySelector('button').disabled=false;return m.textContent="Ça n'a pas marché, réessaie dans un instant."}
  $('#mdp').hidden=true;demarrer2();
});
$('#oubli').addEventListener('click',async()=>{
  const e=$('#pmail').value.trim();if(!e)return $('#perr').textContent="Écris d'abord ton e-mail.";
  await sb.auth.resetPasswordForEmail(e,{redirectTo:location.origin+location.pathname});$('#perr').textContent='Si ce compte existe, un mail vient de partir pour choisir un nouveau mot de passe.';
});
async function demarrer2(){$('#porte').hidden=true;say('Chargement…');while(!await charge())await new Promise(r=>setTimeout(r,3000));if(vide())return bienvenue();await lireAv();go();duJourPerso()}
$('#porte').addEventListener('submit',async e=>{
  e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;$('#perr').textContent='';
  const {error}=await sb.auth.signInWithPassword({email:$('#pmail').value.trim(),password:$('#pmdp').value});
  b.disabled=false;if(error)return $('#perr').textContent='E-mail ou mot de passe incorrect.';$('#pmdp').value='';demarrer();
});
document.addEventListener('click',async e=>{if(e.target.closest?.('[data-ed="sortir"]')){await sb.auth.signOut();location.reload()}});
/* Première fois : une appli vierge à son nom, ou la copie de l'outil du Mac */
async function bienvenue(){
  let mac=false;try{await duMac('/api/tout');mac=true}catch(e){}
  if(mac)return importer();
  view.innerHTML=`<div class="pg bienv"><h1>Bienvenue</h1><p>Ton appli est prête à être remplie : tes objectifs, ton épargne, tes tâches, tes priorités de la semaine. Ton espace est privé : aucun autre compte de l'appli ne peut le voir. D'abord, choisis ton style. Ensuite, la petite roue en haut du menu te permet de tout arranger à ta façon.</p><button class="btn" id="go1">Choisir mon style</button></div>`;
  $('#go1').onclick=()=>choixStyle(async t=>{const S=STYLES[t];const D={'e-secu':{kind:'pot',title:'Mon épargne',val:0,at:1},covers:{kind:'covers',accueil:'auto',pro:U(S.p[0]),perso:U(S.p[1]),orga:U(S.p[2])},album:{kind:'album',srcs:S.p.map(x=>U(x))},annee:{kind:'meta',mot:''},mise:{kind:'mise',navoff:['projets'],theme:t}};
    const {error}=await sb.from('docs').upsert(Object.entries(D).map(([id,data])=>({user_id:moi.id,id,data})));if(error){habiller(null);return toast('Connexion difficile, réessaie.')}
    await charge();go();if(!installee())installer(duJourPerso);else duJourPerso();});
}
async function importer(){
  view.innerHTML=`<div class="pg"><h1>Bienvenue</h1><p>Ta base est vide. Ouvre cette page sur ton Mac, avec l'outil Ma vie allumé, pour y copier tes données et tes photos.</p><button class="btn" id="imp">Copier depuis mon Mac</button><p class="nul" id="impm"></p></div>`;
  $('#imp').onclick=async()=>{
    const m=$('#impm'),b=$('#imp');b.disabled=true;
    try{
      m.textContent='Lecture de ton outil…';const D=await (await duMac('/api/tout')).json(),txt=JSON.stringify(D),L=[...new Set(txt.match(/\/images\/[0-9a-f]{32}\.\w+/g)||[])],V={};
      for(const [i,s] of L.entries()){m.textContent=`Photos : ${i+1} sur ${L.length}…`;V[s]=await envoyerPhoto(await reduire(await (await duMac(s)).blob()))}
      const D2=JSON.parse(txt.replace(/\/images\/[0-9a-f]{32}\.\w+/g,s=>V[s]));
      const cov=D2.covers||{kind:'covers'};if(!cov.accueil&&V['/images/4ee6d6ff0cae41c487075323527f6264.jpg'])cov.accueil=V['/images/4ee6d6ff0cae41c487075323527f6264.jpg'];D2.covers=cov;
      const R=Object.entries(D2).filter(([,v])=>v?.kind&&v.kind!=='card').map(([id,data])=>({user_id:moi.id,id,data}));
      m.textContent=`Données : ${R.length} éléments…`;const {error}=await sb.from('docs').upsert(R);if(error)throw error;
      m.textContent='Terminé.';await charge();await lireAv();go();toast('Tout est copié.');
    }catch(e){b.disabled=false;m.textContent="Copie impossible : l'outil du Mac doit être allumé, et cette page ouverte dans Chrome sur ce Mac."}
  };
}
sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')location.reload()});
demarrer();
