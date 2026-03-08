// ========== STATE ==========
let vehicules = JSON.parse(localStorage.getItem('siebn-v') || '[]');
let clients   = JSON.parse(localStorage.getItem('siebn-c') || '[]');
let prospects = JSON.parse(localStorage.getItem('siebn-p') || '[]');
let contrats  = JSON.parse(localStorage.getItem('siebn-ct') || '[]');
let devis     = JSON.parse(localStorage.getItem('siebn-dv') || '[]');
let settings  = JSON.parse(localStorage.getItem('siebn-s') || '{"prefix":"","nextNum":148}');
let editingId = null;
let etatEntree = {}, etatSortie = {};
let ctOptions = [];

const ETAT_PARTS = [
  {key:'carrosserie', icon:'🚗', label:'Carrosserie'},
  {key:'parebrise',   icon:'🪟', label:'Pare-brise'},
  {key:'interieur',   icon:'💺', label:'Intérieur'},
  {key:'pneus',       icon:'⚙️', label:'Pneus'},
  {key:'eclairage',   icon:'💡', label:'Éclairage'},
  {key:'mecanique',   icon:'🔧', label:'Mécanique'},
];
const ETAT_CYCLE = ['','ok','warn','bad'];
let etatSortieNotes = {};
let etatEntreeNotes = {};
const ETAT_LABELS = {'':'Normal', ok:'Normal', warn:'Dégradé', bad:'Endommagé'};
const ETAT_COLORS = {'':'var(--muted)', ok:'var(--success)', warn:'var(--warn)', bad:'var(--danger)'};

function save() {
  localStorage.setItem('siebn-v',  JSON.stringify(vehicules));
  localStorage.setItem('siebn-c',  JSON.stringify(clients));
  localStorage.setItem('siebn-p',  JSON.stringify(prospects));
  localStorage.setItem('siebn-ct', JSON.stringify(contrats));
  localStorage.setItem('siebn-dv', JSON.stringify(devis));
  localStorage.setItem('siebn-s',  JSON.stringify(settings));
}
function uid() { return Date.now().toString(36)+Math.random().toString(36).slice(2); }
function fmtNum(n) { return n ? parseFloat(n).toLocaleString('fr-FR') : '—'; }
function fmtEur(n) { return n ? parseFloat(n).toLocaleString('fr-FR')+'  €' : '—'; }

// TOAST
function toast(msg, type='success') {
  const t=document.getElementById('toast');
  t.textContent=msg; t.className=`toast show ${type}`;
  const duration = type==='error' ? 6000 : 2800;
  setTimeout(()=>t.className='toast', duration);
}

// NAV
function showSection(name) {
  ['vehicules','contrats','clients','prospects','tableau','settings','prelevements','analyses','devis','vente'].forEach(s=>{
    document.getElementById('section-'+s).classList.add('hidden');
    document.getElementById('nav-'+s).classList.remove('active');
  });
  document.getElementById('section-'+name).classList.remove('hidden');
  document.getElementById('nav-'+name).classList.add('active');
  if(name==='tableau') renderTableau();
  if(name==='analyses') renderAnalyses();
  if(name==='devis') renderDevis();
  if(name==='settings') loadSettings();
  if(name==='vente') renderVente();
  if(name==='prelevements') initPrelevements();
}

// MODALS
function openModal(id){ document.getElementById(id).classList.remove('hidden'); }
function closeModal(id){
  if(id==='modal-devis' && editingId && window._devisModified) {
    if(!confirm('Des modifications non enregistrées seront perdues. Quitter quand même ?')) return;
  }
  document.getElementById(id).classList.add('hidden');
  if(id!=='modal-detail') editingId=null;
  if(id==='modal-devis') window._devisModified=false;
}
// Overlay click disabled to prevent accidental data loss (point 8)

// TABS CONTRAT
function switchTab(idx) {
  document.querySelectorAll('#modal-contrat .modal-tab').forEach((t,i)=>t.classList.toggle('active',i===idx));
  document.querySelectorAll('#modal-contrat .tab-panel').forEach((p,i)=>{ p.classList.toggle('active',i===idx); p.classList.toggle('hidden',i!==idx); });
  const total=6;
  const prev=document.getElementById('ct-btn-prev');
  const next=document.getElementById('ct-btn-next');
  const save=document.getElementById('ct-btn-save');
  if(prev) prev.style.display=idx>0?'':'none';
  if(next) next.style.display=idx<total-1?'':'none';
  if(save) save.style.display=idx===total-1?'':'none';
  window._currentTab=idx;
}
function tabNav(dir){
  const next=Math.max(0,Math.min(5,(window._currentTab||0)+dir));
  switchTab(next);
}
function toggleSortieNeuf(cb) {
  const block = document.getElementById('sortie-etat-block');
  const label = document.getElementById('sortie-neuf-label');
  if (!block || !label) return;
  if (cb.checked) {
    block.style.opacity = '0.3';
    block.style.pointerEvents = 'none';
    label.style.borderColor = 'var(--success)';
    label.style.background = 'rgba(22,163,74,0.08)';
  } else {
    block.style.opacity = '';
    block.style.pointerEvents = '';
    label.style.borderColor = 'var(--border)';
    label.style.background = 'var(--surface2)';
  }
}

// ETAT GRIDS
function buildEtatGrid(containerId, stateObj) {
  const el = document.getElementById(containerId);
  el.innerHTML = ETAT_PARTS.map(p => {
    const val = stateObj[p.key] || '';
    return `<div class="etat-item ${val}" onclick="cycleEtat('${containerId}','${p.key}')" data-key="${p.key}">
      <div class="etat-icon">${p.icon}</div>
      ${p.label}<br><span style="font-size:8px;opacity:0.8">${ETAT_LABELS[val]}</span>
    </div>`;
  }).join('');
}
function cycleEtat(gridId, key) {
  const stateObj = gridId.includes('entree') ? etatEntree : etatSortie;
  const cur = stateObj[key] || '';
  const next = ETAT_CYCLE[(ETAT_CYCLE.indexOf(cur)+1) % ETAT_CYCLE.length];
  stateObj[key] = next;
  buildEtatGrid(gridId, stateObj);
  renderEtatNotes(gridId);
}
function renderEtatNotes(gridId) {
  const isEntree = gridId.includes('entree');
  const stateObj = isEntree ? etatEntree : etatSortie;
  const notesObj = isEntree ? etatEntreeNotes : etatSortieNotes;
  const containerId = isEntree ? 'etat-entree-notes' : 'etat-sortie-notes';
  const container = document.getElementById(containerId);
  if(!container) return;
  // Éléments avec état non normal
  const actifs = ETAT_PARTS.filter(p => stateObj[p.key] && stateObj[p.key] !== 'ok' && stateObj[p.key] !== '');
  if(actifs.length === 0) { container.innerHTML = ''; container.style.display='none'; return; }
  container.style.display = 'block';
  container.innerHTML = actifs.map(p => {
    const val = notesObj[p.key] || '';
    const color = stateObj[p.key] === 'warn' ? 'var(--warn)' : 'var(--danger)';
    return `<div style="margin-bottom:8px;">
      <label style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.5px;">${p.icon} Dégâts ${p.label}</label>
      <textarea style="width:100%;background:var(--surface2);border:1px solid ${color};border-radius:6px;padding:8px 10px;color:var(--text);font-family:var(--sans);font-size:12px;outline:none;resize:vertical;min-height:55px;"
        placeholder="Décrire les dégâts sur ${p.label.toLowerCase()}..."
        onchange="(function(el){const nb=document.getElementById('${containerId}');const isE=${isEntree};const no=isE?etatEntreeNotes:etatSortieNotes;no['${p.key}']=el.value;})(this)"
        oninput="(function(el){const isE=${isEntree};const no=isE?etatEntreeNotes:etatSortieNotes;no['${p.key}']=el.value;})(this)"
      >${val}</textarea>
    </div>`;
  }).join('');
}

// OPTIONS
function addOption(val='') {
  ctOptions.push({id:uid(), val});
  renderOptions();
}
function renderOptions() {
  document.getElementById('ct-options-list').innerHTML = ctOptions.map(o=>`
    <div style="display:flex;gap:7px;margin-bottom:7px;align-items:center;">
      <input value="${o.val}" oninput="ctOptions.find(x=>x.id==='${o.id}').val=this.value" placeholder="GPS, Siège bébé, Badge télépéage..." style="flex:1;">
      <button onclick="ctOptions=ctOptions.filter(x=>x.id!=='${o.id}');renderOptions()" style="background:var(--surface2);border:1px solid var(--border);color:var(--danger);border-radius:5px;padding:6px 9px;cursor:pointer;">✕</button>
    </div>`).join('');
}

// CALC TTC
function calcTTC() {
  const ht=parseFloat(document.getElementById('ct-loyer').value)||0;
  const tva=parseFloat(document.getElementById('ct-tva').value)||20;
  document.getElementById('ct-ttc').value = ht>0 ? (ht*(1+tva/100)).toFixed(2)+' €' : '';
  calcKmSupp();
}

function syncLivraisonProrata() {
  const liv = document.getElementById('ct-livraison').value;
  const pd  = document.getElementById('ct-proratadate');
  if(pd && !pd.value) pd.value = liv;
  calcProrata();
}
function calcProrata() {
  const livraison = document.getElementById('ct-livraison').value;
  const loyer = parseFloat(document.getElementById('ct-loyer').value)||0;
  if(!livraison || !loyer) return;
  const d = new Date(livraison);
  const jourLiv = d.getDate();
  // Jours restants dans le mois (jour livraison inclus jusqu'à fin de mois)
  const finMois = new Date(d.getFullYear(), d.getMonth()+1, 0).getDate();
  const joursRestants = finMois - jourLiv + 1;
  const joursTotal = finMois;
  const prorata = Math.round(loyer / joursTotal * joursRestants * 100) / 100;
  document.getElementById('ct-prorata').value = prorata.toFixed(2);
  // Date prorata = date de livraison
  document.getElementById('ct-proratadate').value = livraison;
  // Détail
  const detail = document.getElementById('ct-prorata-detail');
  if(detail) detail.textContent = `${joursRestants} jours / ${joursTotal} jours × ${loyer.toLocaleString('fr-FR',{minimumFractionDigits:2})} € = ${prorata.toLocaleString('fr-FR',{minimumFractionDigits:2})} € HT`;
}

function calcProrataManuel() {
  // Si l'utilisateur modifie le prorata manuellement, on vide le détail auto
  const detail = document.getElementById('ct-prorata-detail');
  if(detail) detail.textContent = 'Prorata saisi manuellement.';
}


function calcGeoloc() {
  const ht     = parseFloat(document.getElementById('ct-geoloc').value)||0;
  const remise = parseFloat(document.getElementById('ct-geoloc-remise')?.value)||0;
  const net    = Math.round(ht*(1-remise/100)*100)/100;
  const netEl  = document.getElementById('ct-geoloc-net');
  if(netEl) netEl.value = ht>0 ? net.toFixed(2)+' €' : '';
}

function calcOption(key) {
  const tva      = parseFloat(document.getElementById('ct-tva').value)||20;
  const ht       = parseFloat(document.getElementById('ct-opt-'+key+'-ht').value)||0;
  const offert   = document.getElementById('ct-opt-'+key+'-offert')?.checked||false;
  const remise   = parseFloat(document.getElementById('ct-opt-'+key+'-remise')?.value)||0;
  const netEl    = document.getElementById('ct-opt-'+key+'-net');
  const ttcEl    = document.getElementById('ct-opt-'+key+'-ttc');
  if(!ht) { if(netEl) netEl.value=''; if(ttcEl) ttcEl.value=''; return; }
  const net = offert ? 0 : Math.round(ht*(1-remise/100)*100)/100;
  const ttc = Math.round(net*(1+tva/100)*100)/100;
  if(netEl) netEl.value = offert ? '0,00 € (Offert)' : (remise>0 ? net.toFixed(2)+' €' : '');
  if(ttcEl) ttcEl.value = offert ? '0,00 € (Offert)' : (net>0 ? ttc.toFixed(2)+' €' : '');
}
function calcAllOptions() {
  calcGeoloc();
  ['achat','entretien','pneus','assur','atr'].forEach(k=>calcOption(k));
}


function calcKmSupp() {
  const ht=parseFloat(document.getElementById('ct-kmsupp').value)||0;
  const tva=parseFloat(document.getElementById('ct-tva').value)||20;
  const el=document.getElementById('ct-kmsupp-ttc');
  if(el) el.value = ht>0 ? (ht*(1+tva/100)).toFixed(3)+' €/km' : '';
}

function calcLivraison() {
  const tarif  = parseFloat(document.getElementById('ct-livraison-tarif').value)||0;
  const offert = document.getElementById('ct-livraison-offert')?.checked||false;
  const tva    = parseFloat(document.getElementById('ct-tva').value)||20;
  const net    = offert ? 0 : tarif;
  const ttc    = Math.round(net*(1+tva/100)*100)/100;
  const netEl  = document.getElementById('ct-livraison-net');
  const ttcEl  = document.getElementById('ct-livraison-ttc');
  if(netEl) netEl.value = offert ? '0,00 € (Offert)' : (tarif>0 ? net.toFixed(2)+' €' : '');
  if(ttcEl) ttcEl.value = offert ? '0,00 € (Offert)' : (net>0 ? ttc.toFixed(2)+' €' : '');
}

// ===== GESTION APPORT VERSEMENTS =====
let ctVersements = [];

function calcApport() {
  const apport = parseFloat(document.getElementById('ct-apport').value)||0;
  const tva = parseFloat(document.getElementById('ct-tva').value)||20;
  const ttcEl = document.getElementById('ct-apport-ttc');
  if(ttcEl) ttcEl.value = apport>0 ? (apport*(1+tva/100)).toFixed(2)+' €' : '';
  refreshApportTotaux();
}

function addApportVersement() {
  ctVersements.push({id:uid(), montant:'', date:'', note:''});
  renderVersements();
}

function removeVersement(id) {
  ctVersements = ctVersements.filter(v=>v.id!==id);
  renderVersements();
}

function renderVersements() {
  const container = document.getElementById('ct-versements-list');
  if(!container) return;
  if(!ctVersements.length) { container.innerHTML='<div style="font-size:11px;color:var(--muted);padding:4px 0;">Aucun versement enregistré.</div>'; refreshApportTotaux(); return; }
  container.innerHTML = ctVersements.map((v,i)=>`
    <div style="display:grid;grid-template-columns:1fr 130px 1fr 28px;gap:6px;align-items:center;margin-bottom:5px;">
      <input type="number" placeholder="Montant HT (€)" value="${v.montant||''}"
        style="padding:6px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;"
        oninput="ctVersements[${i}].montant=this.value;refreshApportTotaux()">
      <input type="date" value="${v.date||''}"
        style="padding:6px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;"
        oninput="ctVersements[${i}].date=this.value">
      <input type="text" placeholder="Note (virement, chèque...)" value="${v.note||''}"
        style="padding:6px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;"
        oninput="ctVersements[${i}].note=this.value">
      <button onclick="removeVersement('${v.id}')" style="background:var(--danger);color:#fff;border:none;border-radius:5px;width:28px;height:28px;cursor:pointer;font-size:14px;">✕</button>
    </div>`).join('');
  refreshApportTotaux();
}

function refreshApportTotaux() {
  const apportTotal = parseFloat(document.getElementById('ct-apport')?.value)||0;
  const tva = parseFloat(document.getElementById('ct-tva')?.value)||20;
  const recu = ctVersements.reduce((s,v)=>s+(parseFloat(v.montant)||0),0);
  const solde = apportTotal - recu;
  const recuEl = document.getElementById('ct-apport-recu');
  const soldeEl = document.getElementById('ct-apport-solde');
  if(recuEl) recuEl.textContent = recu.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €';
  if(soldeEl) {
    soldeEl.textContent = solde.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €';
    soldeEl.style.color = solde<=0 ? 'var(--success)' : 'var(--danger)';
  }
  // Update apport-ttc
  const ttcEl = document.getElementById('ct-apport-ttc');
  if(ttcEl && apportTotal>0) ttcEl.value = (apportTotal*(1+tva/100)).toFixed(2)+' €';
}

// Calcule durée depuis dates, puis km total depuis km annuel

// ===== RELEVÉS KILOMÉTRIQUES =====
let ctReleves = [];

function addReleveKm(km='', date='') {
  ctReleves.push({id: uid(), km, date});
  renderReleves();
}

function removeReleveKm(id) {
  ctReleves = ctReleves.filter(r => r.id !== id);
  renderReleves();
}

function renderReleves() {
  const el = document.getElementById('ct-releves-list');
  if(!el) return;
  if(!ctReleves.length) {
    el.innerHTML = '<div style="color:var(--muted);font-size:12px;margin-bottom:4px;">Aucun relevé enregistré.</div>';
    return;
  }
  el.innerHTML = ctReleves.map(r => `
    <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;margin-bottom:6px;">
      <input type="number" placeholder="Km compteur" value="${r.km}" oninput="ctReleves.find(x=>x.id==='${r.id}').km=this.value" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;font-size:13px;background:var(--surface);color:var(--text);">
      <input type="date" value="${r.date}" oninput="ctReleves.find(x=>x.id==='${r.id}').date=this.value" style="padding:6px 10px;border:1px solid var(--border);border-radius:6px;font-size:13px;background:var(--surface);color:var(--text);">
      <button type="button" onclick="removeReleveKm('${r.id}')" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:16px;padding:0 4px;">×</button>
    </div>`).join('');
}
function syncKm(from) {
  const duree = parseFloat(document.getElementById('ct-duree').value)||0;
  const mois  = parseFloat(document.getElementById('ct-kmmois').value)||0;
  const an    = parseFloat(document.getElementById('ct-kman').value)||0;
  const total = parseFloat(document.getElementById('ct-kmtotal').value)||0;

  if(from==='mois' && mois) {
    document.getElementById('ct-kman').value   = Math.round(mois*12);
    if(duree) document.getElementById('ct-kmtotal').value = Math.round(mois*duree);
  } else if(from==='an' && an) {
    document.getElementById('ct-kmmois').value  = Math.round(an/12);
    if(duree) document.getElementById('ct-kmtotal').value = Math.round(an*duree/12);
  } else if(from==='total' && total && duree) {
    document.getElementById('ct-kmmois').value = Math.round(total/duree);
    document.getElementById('ct-kman').value   = Math.round(total/duree*12);
  }
}
function calcDureeKm() {
  const debut=document.getElementById('ct-debut').value;
  const fin=document.getElementById('ct-fin').value;
  let duree=parseFloat(document.getElementById('ct-duree').value)||0;
  // Si dates renseignées, calcule durée auto
  if(debut && fin) {
    const d1=new Date(debut), d2=new Date(fin);
    duree=Math.round((d2-d1)/(1000*60*60*24*30.4375));
    document.getElementById('ct-duree').value=duree;
  }
  const kmAn=parseFloat(document.getElementById('ct-kman').value)||0;
  if(kmAn && duree) {
    document.getElementById('ct-kmtotal').value=Math.round(kmAn*duree/12);
    document.getElementById('ct-kmmois').value=Math.round(kmAn/12);
  } else if(document.getElementById('ct-kmtotal').value && duree) {
    const tot=parseFloat(document.getElementById('ct-kmtotal').value)||0;
    if(tot) document.getElementById('ct-kmmois').value=Math.round(tot/duree);
  }
}

// Calcule km annuel depuis km total
function calcDureeKm2() {
  const duree=parseFloat(document.getElementById('ct-duree').value)||0;
  const tot=parseFloat(document.getElementById('ct-kmtotal').value)||0;
  if(tot && duree) {
    document.getElementById('ct-kman').value=Math.round(tot/duree*12);
    document.getElementById('ct-kmmois').value=Math.round(tot/duree);
  }
}

// NEXT CONTRAT NUM
function nextContratNum() {
  return (settings.prefix||'') + (settings.nextNum||148);
}

// SETTINGS
function loadSettings() {
  const s = document.getElementById('set-crm-seuil');
  if(s) s.value = getCrmAlertSeuil();
  document.getElementById('set-prefix').value = settings.prefix||'';
  document.getElementById('set-next-num').value = settings.nextNum||148;
  updatePreview();
  document.getElementById('set-prefix').oninput = updatePreview;
  document.getElementById('set-next-num').oninput = updatePreview;
}
function updatePreview() {
  const p=document.getElementById('set-prefix').value;
  const n=document.getElementById('set-next-num').value||'148';
  document.getElementById('set-preview').textContent = p+n;
}
function saveSettings() {
  settings.prefix = document.getElementById('set-prefix').value;
  settings.nextNum = parseInt(document.getElementById('set-next-num').value)||148;
  save(); toast('✅ Paramètres enregistrés');
}

// ========== VEHICULES ==========
function openVehiculeForm(id=null) {
  editingId=id;
  document.getElementById('mv-title').textContent = id?'Modifier le véhicule':'Nouveau véhicule';
  const F=['marque','modele','finition','immat','annee','carburant','couleur','vin','statut','cout','vr','assurance','credit','charges','entretien','notes','dateEntreeParc','dateSortieParc','fournisseur','dateRachat','nouveauLoyer','dateDebEcheancier','dateFinEcheancier','dateIncident'];
  if(id){ const v=vehicules.find(x=>x.id===id); if(v) F.forEach(f=>{const e=document.getElementById('v-'+f);if(e)e.value=v[f]||''}); }
  else { F.forEach(f=>{const e=document.getElementById('v-'+f);if(e)e.value=''}); document.getElementById('v-statut').value='libre'; }
  toggleDateIncident();
  openModal('modal-vehicule');
}
function saveVehicule() {
  const g=f=>document.getElementById('v-'+f)?.value.trim()||'';
  const v={id:editingId||uid(),marque:g('marque'),modele:g('modele'),finition:g('finition'),immat:g('immat'),annee:g('annee'),carburant:g('carburant'),couleur:g('couleur'),vin:g('vin'),statut:g('statut'),cout:g('cout'),vr:g('vr'),assurance:g('assurance'),credit:g('credit'),charges:g('charges'),entretien:g('entretien'),notes:g('notes'),dateEntreeParc:g('dateEntreeParc'),dateSortieParc:g('dateSortieParc'),fournisseur:g('fournisseur'),dateRachat:g('dateRachat'),nouveauLoyer:g('nouveauLoyer'),dateDebEcheancier:g('dateDebEcheancier'),dateFinEcheancier:g('dateFinEcheancier'),dateIncident:g('dateIncident')};
  if(!v.marque){toast('Marque requise','error');return;}
  if(editingId) vehicules[vehicules.findIndex(x=>x.id===editingId)]=v; else vehicules.push(v);
  save(); renderVehicules(); updateStats(); closeModal('modal-vehicule'); toast('✅ Véhicule enregistré');
}
function toggleDateIncident() {
  const s = document.getElementById('v-statut')?.value;
  const grp = document.getElementById('grp-dateIncident');
  if(grp) grp.style.display = s==='incident' ? '' : 'none';
}

function chargesVeh(v) { return (parseFloat(v.assurance)||0)+(parseFloat(v.credit)||0)+(parseFloat(v.charges)||0)+(parseFloat(v.entretien)||0); }
function loyerActif(v) { const ct=contrats.find(c=>c.vehicule===v.id&&c.statut==='actif'); if(!ct) return 0; const ht=parseFloat(ct.loyer)||0; const tva=parseFloat(ct.tva)||20; return Math.round(ht*(1+tva/100)*100)/100; }
function loyerActifHT(v) { const ct=contrats.find(c=>c.vehicule===v.id&&c.statut==='actif'); return ct?parseFloat(ct.loyer)||0:0; }
function renderVehicules(list=vehicules, sortMode='') {
  const g=document.getElementById('vehicules-grid');
  if(!list.length){g.innerHTML='<div class="empty"><div class="empty-icon">🚗</div><div class="empty-text">Aucun véhicule.</div></div>';return;}
  
  const currentSort = sortMode || document.getElementById('veh-sort')?.value || '';
  
  if(currentSort === 'marque') {
    // Group by brand with section headers
    const groups = {};
    list.forEach(v => {
      const m = v.marque || '—';
      if(!groups[m]) groups[m] = [];
      groups[m].push(v);
    });
    let html = '';
    Object.keys(groups).sort((a,b)=>a.localeCompare(b)).forEach(marque => {
      const count = groups[marque].length;
      html += `<div style="grid-column:1/-1;display:flex;align-items:center;gap:12px;margin-top:6px;margin-bottom:2px;">
        <span style="font-size:15px;font-weight:800;color:var(--text);">${marque}</span>
        <span style="font-size:11px;color:var(--muted);background:var(--surface2);border-radius:10px;padding:2px 8px;">${count} véhicule${count>1?'s':''}</span>
        <div style="flex:1;height:1px;background:var(--border);"></div>
      </div>`;
      html += groups[marque].map(v => renderVehCard(v)).join('');
    });
    g.innerHTML = html;
  } else {
    g.innerHTML = list.map(v => renderVehCard(v)).join('');
  }
}

function renderVehCard(v) {
  const ch=chargesVeh(v), l=loyerActif(v), lht=loyerActifHT(v), m=lht-ch, pct=lht>0?Math.round(m/lht*100):0;
  const bc={loue:'badge-ok',libre:'badge-libre',entretien:'badge-warn',incident:'badge-danger'}[v.statut]||'badge-libre';
  const bl={loue:'EN LOCATION',libre:'LIBRE',entretien:'ENTRETIEN',incident:'INCIDENT'}[v.statut]||v.statut;
  const ct=contrats.find(c=>c.vehicule===v.id&&c.statut==='actif');
  const cli=ct?clients.find(c=>c.id===ct.client):null;
  const mc=pct>25?'var(--success)':pct>10?'var(--warn)':'var(--danger)';
  return `<div class="card" onclick="showDetVeh('${v.id}')">
    <div class="card-header"><div><div class="card-title">${v.marque} ${v.modele}${v.finition?' · '+v.finition:''}</div><div class="card-sub">${v.immat||'—'} · ${v.annee||'—'} · ${v.carburant||'—'}${(()=>{
      if(!v.dateSortieParc) return '';
      const today = new Date(); today.setHours(0,0,0,0);
      const sortie = new Date(v.dateSortieParc);
      const jours = Math.round((sortie-today)/(1000*60*60*24));
      if(jours < 0) return ` · <span style="background:var(--danger);color:#fff;border-radius:4px;padding:1px 6px;font-size:10px;font-weight:700;">⚠️ SORTI ${Math.abs(jours)}j</span>`;
      if(jours <= 30) return ` · <span style="background:var(--danger);color:#fff;border-radius:4px;padding:1px 6px;font-size:10px;font-weight:700;">🔴 Retour J-${jours}</span>`;
      if(jours <= 60) return ` · <span style="background:var(--warn);color:#fff;border-radius:4px;padding:1px 6px;font-size:10px;font-weight:700;">🟠 Retour J-${jours}</span>`;
      return ` · <span style="color:var(--muted);font-size:11px;">Sortie: ${v.dateSortieParc}</span>`;
    })()}</div></div><span class="badge ${bc}">${bl}</span></div>
    <div class="card-metrics">
      <div class="metric"><div class="metric-label">LOYER CLIENT TTC</div><div class="metric-value">${l?pb(l,'€'):'—'}</div></div>
      <div class="metric"><div class="metric-label">COÛT FOURNISSEUR</div><div class="metric-value" style="color:var(--warn)">${ch?pb(ch,'€'):'—'}</div></div>
      <div class="metric"><div class="metric-label">MARGE NETTE HT</div><div class="metric-value" style="color:${lht?mc:'var(--muted)'}">${lht?pb(m,'€'):'—'}</div></div>
      <div class="metric"><div class="metric-label">MARGE % HT</div><div class="metric-value" style="color:${lht?mc:'var(--muted)'}">${lht?pb(pct,'%'):'—'}</div></div>
    </div>
    ${l?`<div class="km-track" style="margin-top:8px;"><div class="km-fill" style="width:${Math.max(0,Math.min(100,pct))}%;background:${mc}"></div></div>`:''}
    ${cli?`<div class="card-footer"><div class="avatar">${(cli.prenom||'?')[0]}${(cli.nom||'?')[0]}</div><span>${cli.prenom} ${cli.nom}</span>${ct?`<span style="margin-left:auto;font-size:10px;color:var(--accent)">N°${ct.numero}</span>`:''}</div>`:''}
  </div>`;
}
function filterVehicules(q){
  let list = vehicules.filter(v=>`${v.marque} ${v.modele} ${v.immat} ${v.fournisseur||''}`.toLowerCase().includes(q.toLowerCase()));
  const sort = document.getElementById('veh-sort')?.value||'';
  renderVehicules(applySortVeh(list, sort));
}
function sortVehicules(s){
  const q = document.getElementById('veh-search')?.value||'';
  const statut = document.getElementById('veh-statut-filter')?.value||'';
  let list = statut ? vehicules.filter(v=>v.statut===statut) : vehicules;
  if(q) list = list.filter(v=>`${v.marque} ${v.modele} ${v.immat}`.toLowerCase().includes(q.toLowerCase()));
  renderVehicules(applySortVeh(list,s));
}
function applySortVeh(list, s){
  if(s==='marque') return [...list].sort((a,b)=>(a.marque+a.modele).localeCompare(b.marque+b.modele));
  if(s==='dateEntree') return [...list].sort((a,b)=>(a.dateEntreeParc||'').localeCompare(b.dateEntreeParc||''));
  if(s==='statut') return [...list].sort((a,b)=>(a.statut||'').localeCompare(b.statut||''));
  return list;
}
function filterStatutVeh(s){const sort=document.getElementById('veh-sort')?.value||'';renderVehicules(applySortVeh(s?vehicules.filter(v=>v.statut===s):vehicules,sort));}

// ========== CONTRATS ==========
function openContratForm(id=null) {
  editingId=id;
  document.getElementById('mc-title').textContent=id?'Modifier le contrat':'Nouveau contrat';
  // populate selects
  document.getElementById('ct-veh').innerHTML='<option value="">— Véhicule —</option>'+vehicules.map(v=>`<option value="${v.id}">${v.marque} ${v.modele} · ${v.immat||'—'}</option>`).join('');
  document.getElementById('ct-cli').innerHTML='<option value="">— Client —</option>'+clients.map(c=>`<option value="${c.id}">${c.prenom} ${c.nom}${c.societe?' · '+c.societe:''}</option>`).join('');
  // Auto-fill conductor when client selected
  document.getElementById('ct-cli').onchange = function() {
    const cli = clients.find(x=>x.id===this.value);
    if(cli && !document.getElementById('ct-cnom').value) {
      document.getElementById('ct-cnom').value = cli.nom||'';
      document.getElementById('ct-cprenom').value = cli.prenom||'';
      document.getElementById('ct-ctel').value = cli.tel||'';
      document.getElementById('ct-cemail').value = cli.email||'';
      document.getElementById('ct-cadresse').value = cli.adresse||'';
      document.getElementById('ct-csoc').value = cli.societe||'';
      document.getElementById('ct-csiret').value = cli.siret||'';
      document.getElementById('ct-csocactivite').value = cli.activite||'';
    }
  };
  // reset
  etatEntree={}; etatSortie={}; etatSortieNotes={}; etatEntreeNotes={}; ctOptions=[]; ctVersements=[]; ctReleves=[];
  buildEtatGrid('etat-entree',etatEntree); buildEtatGrid('etat-sortie',etatSortie);
  renderOptions(); renderReleves(); switchTab(0);
  if(id) {
    const ct=contrats.find(x=>x.id===id);
    if(ct) {
      document.getElementById('ct-num').value=ct.numero||'';
      document.getElementById('ct-type').value=ct.type||'LLD';
      document.getElementById('ct-statut').value=ct.statut||'actif';
      document.getElementById('ct-veh').value=ct.vehicule||'';
      document.getElementById('ct-cli').value=ct.client||'';
      document.getElementById('ct-debut').value=ct.debut||'';
      document.getElementById('ct-fin').value=ct.fin||'';
      document.getElementById('ct-duree').value=ct.duree||'';
      document.getElementById('ct-loyer').value=ct.loyer||'';
      document.getElementById('ct-tva').value=ct.tva||'20';
      document.getElementById('ct-apport').value=ct.apport||'';
      document.getElementById('ct-apportdate').value=ct.apportDate||'';
      ctVersements = ct.versements ? ct.versements.map(v=>({...v})) : [];
      renderVersements(); calcApport();
      document.getElementById('ct-fraisgreffe').value=ct.fraisGreffe||'';
      const offertEl=document.getElementById('ct-fraisgreffe-offert'); if(offertEl) offertEl.checked=ct.fraisGreffeOffert||false;
      document.getElementById('ct-livraison').value=ct.livraison||'';
      document.getElementById('ct-prorata').value=ct.prorata||'';
      document.getElementById('ct-proratadate').value=ct.prorataDate||'';
      document.getElementById('ct-geoloc').value=ct.geoloc||'';
      if(document.getElementById('ct-geoloc-remise')) document.getElementById('ct-geoloc-remise').value=ct.geolocRemise||'';
      const _saf=(sel,val,prop='value')=>{const e=document.getElementById(sel);if(e)e[prop]=val;};
      _saf('ct-opt-achat-ht',ct.optAchatHT||'');
      _saf('ct-opt-achat-offert',ct.optAchatOffert||false,'checked');
      _saf('ct-opt-achat-remise',ct.optAchatRemise||'');
      _saf('ct-opt-entretien-ht',ct.optEntretienHT||'');
      _saf('ct-opt-entretien-offert',ct.optEntretienOffert||false,'checked');
      _saf('ct-opt-entretien-remise',ct.optEntretienRemise||'');
      _saf('ct-opt-pneus-ht',ct.optPneusHT||'');
      _saf('ct-opt-pneus-offert',ct.optPneusOffert||false,'checked');
      _saf('ct-opt-pneus-remise',ct.optPneusRemise||'');
      _saf('ct-opt-assur-ht',ct.optAssurHT||'');
      _saf('ct-opt-assur-offert',ct.optAssurOffert||false,'checked');
      _saf('ct-opt-assur-remise',ct.optAssurRemise||'');
      _saf('ct-opt-atr-ht',ct.optAtrHT||'');
      _saf('ct-opt-atr-offert',ct.optAtrOffert||false,'checked');
      _saf('ct-opt-atr-remise',ct.optAtrRemise||'');
      calcAllOptions(); calcKmSupp();
      _saf('ct-compte',ct.compte||'ca');
      _saf('ct-iban-loc',ct.ibanLoc||'');
      _saf('ct-bic-loc',ct.bicLoc||'');
      _saf('ct-titulaire-loc',ct.titulaireLoc||'');
      _saf('ct-banque-loc',ct.banqueLoc||'');
      document.getElementById('ct-kman').value=ct.kmAnnuel||'';
      document.getElementById('ct-kmtotal').value=ct.kmTotal||'';
      calcTTC(); calcDureeKm();
      // conducteur
      const cFields=['cnom','cprenom','cnaissance','clieunaissance','ctel','cemail','cadresse','ccp','cville','permisnum','permisdate','permiscat','permislieu','csoc','csiret','csocadresse','csocactivite'];
      cFields.forEach(f=>{const e=document.getElementById('ct-'+f);if(e)e.value=ct[f]||'';});
      // km
      const kmF=['kmmois','kman','kmtotal','kmdepart','kmrestitution','kmpenalite','kmremb'];
      kmF.forEach(f=>{const e=document.getElementById('ct-'+f);if(e)e.value=ct[f]||'';});
      ctReleves = ct.releves ? ct.releves.map(r=>({...r})) : [];
      renderReleves();
      const t2ks = document.getElementById('ct-kmsupp-tab2'); if(t2ks) t2ks.value = ct.kmsupp||'';
      // entrée/sortie
      document.getElementById('ct-entreedate').value=ct.entreedate||'';
      document.getElementById('ct-entreekm').value=ct.entreekm||'';
      document.getElementById('ct-entreecarbur').value=ct.entreecarbur||'';
      document.getElementById('ct-entreenotes').value=ct.entreenotes||'';
      
      document.getElementById('ct-sortiedate').value=ct.sortiedate||'';
      document.getElementById('ct-sortiekm').value=ct.sortiekm||'';
      document.getElementById('ct-sortiecarbur').value=ct.sortiecarbur||'';
      document.getElementById('ct-sortienotes').value=ct.sortienotes||'';
      
      const _neuf=document.getElementById('ct-sortie-neuf'); if(_neuf){ _neuf.checked=ct.sortieNeuf||false; toggleSortieNeuf(_neuf); }
      if(ct.etatEntree){etatEntree={...ct.etatEntree};buildEtatGrid('etat-entree',etatEntree);}
      if(ct.etatEntreeNotes){etatEntreeNotes={...ct.etatEntreeNotes};renderEtatNotes('etat-entree');}
      if(ct.etatSortie){etatSortie={...ct.etatSortie};buildEtatGrid('etat-sortie',etatSortie);}
      if(ct.etatSortieNotes){etatSortieNotes={...ct.etatSortieNotes};renderEtatNotes('etat-sortie');}
      // options
      _saf('ct-optachat',ct.optachat||'non');
      _saf('ct-optachatprix',ct.optachatprix||'');
      _saf('ct-notes',ct.notes||'');
      const lvkm=document.getElementById('ct-livraison-km'); if(lvkm) lvkm.value=ct.livraisonKm||'';
      const lvtf=document.getElementById('ct-livraison-tarif'); if(lvtf) lvtf.value=ct.livraisonTarif||'';
      const lvof=document.getElementById('ct-livraison-offert'); if(lvof) lvof.checked=ct.livraisonOffert||false;
      calcLivraison();
      if(ct.options) ctOptions=ct.options.map(v=>({id:uid(),val:v}));
      renderOptions();
    }
  } else {
    // auto num
    document.getElementById('ct-num').value=nextContratNum();
    ['ct-statut'].forEach(f=>{});
    document.getElementById('ct-statut').value='actif';
    document.getElementById('ct-tva').value='20';
    document.getElementById('ct-ttc').value='';
    // clear all
    ['ct-veh','ct-cli','ct-debut','ct-fin','ct-loyer','ct-apport','ct-frais','ct-premier'].forEach(f=>{ const e=document.getElementById(f); if(e)e.value=''; });
    ['ct-cnom','ct-cprenom','ct-cnaissance','ct-clieunaissance','ct-ctel','ct-cemail','ct-cadresse','ct-ccp','ct-cville','ct-permisnum','ct-permisdate','ct-permiscat','ct-permislieu','ct-csoc','ct-csiret','ct-csocadresse','ct-csocactivite'].forEach(f=>{const e=document.getElementById(f);if(e)e.value='';});
    ['ct-kmmois','ct-kman','ct-kmtotal','ct-kmdepart','ct-kmactuel','ct-kmreleve','ct-kmrestitution','ct-kmpenalite','ct-kmremb'].forEach(f=>{const e=document.getElementById(f);if(e)e.value='';});
    ['ct-entreedate','ct-entreekm','ct-entreecarbur','ct-entreenotes','ct-sortiedate','ct-sortiekm','ct-sortiecarbur','ct-sortienotes',].forEach(f=>{const e=document.getElementById(f);if(e)e.value='';})
    const _sn=document.getElementById('ct-sortie-neuf'); if(_sn){_sn.checked=false;toggleSortieNeuf(_sn);};
    document.getElementById('ct-optachat').value='non'; document.getElementById('ct-optachatprix').value=''; document.getElementById('ct-notes').value=''; const _ks=document.getElementById('ct-kmsupp-tab2'); if(_ks) _ks.value='';
    const _lvkm=document.getElementById('ct-livraison-km'); if(_lvkm) _lvkm.value='';
    const _lvtf=document.getElementById('ct-livraison-tarif'); if(_lvtf) _lvtf.value='';
    const _lvof=document.getElementById('ct-livraison-offert'); if(_lvof) _lvof.checked=false;
    calcLivraison();
  }
  openModal('modal-contrat');
}
function saveContrat() {
  const g=f=>document.getElementById('ct-'+f)?.value||'';
  if(!g('veh')||!g('cli')){toast('Véhicule et client requis','error');return;}
  const isNew=!editingId;
  const ct={
    id:editingId||uid(),
    numero:g('num'), type:g('type'), statut:g('statut'), vehicule:g('veh'), client:g('cli'),
    debut:g('debut'), fin:g('fin'), duree:g('duree'),
    loyer:g('loyer'), tva:g('tva'),
    apport:g('apport'), apportDate:g('apportdate'), versements:[...ctVersements], fraisGreffe:g('fraisgreffe'), fraisGreffeOffert:document.getElementById('ct-fraisgreffe-offert')?.checked||false, livraison:g('livraison'), prorata:g('prorata'), prorataDate:g('proratadate'),
    geoloc:g('geoloc'), geolocRemise:g('geoloc-remise'),
    optAchatHT:g('opt-achat-ht'), optAchatOffert:document.getElementById('ct-opt-achat-offert')?.checked||false, optAchatRemise:g('opt-achat-remise'),
    optEntretienHT:g('opt-entretien-ht'), optEntretienOffert:document.getElementById('ct-opt-entretien-offert')?.checked||false, optEntretienRemise:g('opt-entretien-remise'),
    optPneusHT:g('opt-pneus-ht'), optPneusOffert:document.getElementById('ct-opt-pneus-offert')?.checked||false, optPneusRemise:g('opt-pneus-remise'),
    optAssurHT:g('opt-assur-ht'), optAssurOffert:document.getElementById('ct-opt-assur-offert')?.checked||false, optAssurRemise:g('opt-assur-remise'),
    optAtrHT:g('opt-atr-ht'), optAtrOffert:document.getElementById('ct-opt-atr-offert')?.checked||false, optAtrRemise:g('opt-atr-remise'),
    compte:g('compte'), ibanLoc:g('iban-loc'), bicLoc:g('bic-loc'), titulaireLoc:g('titulaire-loc'), banqueLoc:g('banque-loc'),
    kmAnnuel:g('kman'), kmTotal:g('kmtotal'), kmTotal:g('kmtotal'), kmdepart:g('kmdepart'), releves:ctReleves.map(r=>({...r})),
    cnom:g('cnom'), cprenom:g('cprenom'), cnaissance:g('cnaissance'), clieunaissance:g('clieunaissance'),
    ctel:g('ctel'), cemail:g('cemail'), cadresse:g('cadresse'), ccp:g('ccp'), cville:g('cville'),
    permisnum:g('permisnum'), permisdate:g('permisdate'), permiscat:g('permiscat'), permislieu:g('permislieu'),
    csoc:g('csoc'), csiret:g('csiret'), csocadresse:g('csocadresse'), csocactivite:g('csocactivite'),
    kmmois:g('kmmois'), kman:g('kman'), kmtotal:g('kmtotal'), kmactuel:g('kmactuel'),
    kmreleve:g('kmreleve'), kmrestitution:g('kmrestitution'), kmpenalite:g('kmpenalite'), kmremb:g('kmremb'),
    entreedate:g('entreedate'), entreekm:g('entreekm'), entreecarbur:g('entreecarbur'),
    entreenotes:g('entreenotes'), etatEntreeNotes:{...etatEntreeNotes},
    etatEntree:{...etatEntree},
    sortieNeuf:document.getElementById('ct-sortie-neuf')?.checked||false,
    sortiedate:g('sortiedate'), sortiekm:g('sortiekm'), sortiecarbur:g('sortiecarbur'),
    sortienotes:g('sortienotes'), etatSortieNotes:{...etatSortieNotes},
    etatSortie:{...etatSortie},
    optachat:g('optachat'), optachatprix:g('optachatprix'),
    livraisonKm:g('livraison-km'), livraisonTarif:g('livraison-tarif'), livraisonOffert:document.getElementById('ct-livraison-offert')?.checked||false,
    options:ctOptions.map(o=>o.val).filter(Boolean),
    notes:g('notes'),
  };
  // update vehicle status automatically
  const veh=vehicules.find(v=>v.id===ct.vehicule);
  if(veh){
    if(ct.statut==='actif') veh.statut='loue';
    else if(ct.statut==='termine'||ct.statut==='resilie') veh.statut='libre';
    else if(ct.statut==='incident') veh.statut='incident';
  }
  // increment counter only for new contrats
  if(isNew) { settings.nextNum=(settings.nextNum||148)+1; }
  if(editingId) contrats[contrats.findIndex(x=>x.id===editingId)]=ct; else contrats.push(ct);
  save(); renderContrats(); renderVehicules(); updateStats(); closeModal('modal-contrat');
  toast('✅ Contrat '+ct.numero+' enregistré');
}
function renderContrats(list=contrats) {
  const g=document.getElementById('contrats-grid');
  if(!list.length){g.innerHTML='<div class="empty"><div class="empty-icon">📋</div><div class="empty-text">Aucun contrat.</div></div>';return;}
  const BC={attente:'badge-info',actif:'badge-ok',termine:'badge-libre',resilie:'badge-danger',incident:'badge-danger'};
  const BL={attente:'EN ATTENTE',actif:'ACTIF',termine:'TERMINÉ',resilie:'RÉSILIÉ',incident:'INCIDENT'};
  g.innerHTML=list.map(ct=>{
    const v=vehicules.find(x=>x.id===ct.vehicule);
    const c=clients.find(x=>x.id===ct.client);
    const l=parseFloat(ct.loyer)||0;
    let kmBar='';
    if(ct.kmdepart&&ct.kmactuel&&ct.kmtotal){
      const done=parseInt(ct.kmactuel)-parseInt(ct.kmdepart);
      const max=parseInt(ct.kmtotal);
      const pct=Math.min(100,Math.round(done/max*100));
      const col=pct>90?'var(--danger)':pct>70?'var(--warn)':'var(--success)';
      kmBar=`<div style="font-size:9px;color:var(--muted);margin-top:7px;font-family:var(--sans);">${done.toLocaleString('fr-FR')} / ${max.toLocaleString('fr-FR')} km (${pct}%)</div><div class="km-track"><div class="km-fill" style="width:${pct}%;background:${col}"></div></div>`;
    }
    const veh2=vehicules.find(x=>x.id===ct.vehicule);
    const ch2=veh2?chargesVeh(veh2):0;
    const mHT=l-ch2;
    const mPct=l>0?Math.round(mHT/l*100):0;
    const mCol=mPct>25?'var(--success)':mPct>10?'var(--warn)':'var(--danger)';
    return `<div class="card" onclick="showDetCt('${ct.id}')">
      <div class="card-header">
        <div><div class="card-title" style="font-family:var(--sans);color:var(--accent)">N° ${ct.numero||'—'} <span style="color:var(--text);font-size:13px;font-weight:600;">${c?(c.societe||c.prenom+' '+c.nom):''}</span></div><div class="card-sub">${v?v.marque+' '+v.modele+' · '+(v.immat||'—'):'—'}</div></div>
        <span class="badge ${BC[ct.statut]||'badge-libre'}">${BL[ct.statut]||ct.statut}</span>
      </div>
      <div class="card-metrics">
        <div class="metric"><div class="metric-label">LOYER HT / MOIS</div><div class="metric-value">${l?l+' €':'—'}</div></div>
        <div class="metric"><div class="metric-label">MARGE NETTE HT</div><div class="metric-value" style="color:${l&&ch2?mCol:'var(--muted)'}">${l&&ch2?pb(mHT)+' € ('+pb(mPct)+'%)':'—'}</div></div>
      </div>
      ${kmBar}
      ${c?`<div class="card-footer"><div class="avatar">${(c.prenom||'?')[0]}${(c.nom||'?')[0]}</div><span>${c.prenom} ${c.nom}</span><span style="margin-left:auto;font-size:10px;">${ct.debut||''}${ct.fin?' → '+ct.fin:''}</span></div>`:''}
    </div>`;
  }).join('');
}
function filterContrats(q){
  const ql=q.toLowerCase();
  renderContrats(contrats.filter(ct=>{
    const v=vehicules.find(x=>x.id===ct.vehicule);
    const c=clients.find(x=>x.id===ct.client);
    return `${ct.numero} ${v?v.marque+' '+v.modele+' '+v.immat:''} ${c?c.nom+' '+c.prenom:''} ${ct.cnom} ${ct.cprenom}`.toLowerCase().includes(ql);
  }));
}
function filterStatutCt(s){renderContrats(s?contrats.filter(ct=>ct.statut===s):contrats);}

// ========== CLIENTS ==========
function openClientForm(id=null) {
  editingId=id;
  document.getElementById('mli-title').textContent=id?'Modifier le client':'Nouveau client';
  const F=['nom','prenom','tel','email','adresse','societe','siret','activite','risque','statut','retard','notes','origine','apporteur','vehiculeAttente'];
  if(id){
    const c=clients.find(x=>x.id===id);
    if(c){
      F.forEach(f=>{const e=document.getElementById('li-'+f);if(e)e.value=c[f]||''});
      document.getElementById('li-paiement').value=c.paiement||'';
      document.getElementById('li-origine').value=c.origine||'';
      document.getElementById('li-apporteur').value=c.apporteur||'';
      document.getElementById('li-vehiculeAttente').value=c.vehiculeAttente||'';
      document.getElementById('li-iban').value=c.iban||'';
      document.getElementById('li-bic').value=c.bic||'';
      document.getElementById('li-banque').value=c.banque||'';
      document.getElementById('li-titulaire').value=c.titulaire||'';
      refreshRetardAuto(id);
    }
  } else {
    F.forEach(f=>{const e=document.getElementById('li-'+f);if(e)e.value=''});
    ['statut','risque','paiement','origine','apporteur','vehiculeAttente','iban','bic','banque','titulaire'].forEach(f=>{
      const e=document.getElementById('li-'+f); if(e) e.value = f==='statut'?'actif':f==='risque'?'faible':'';
    });
    refreshRetardAuto(null);
  }
  openModal('modal-client');
}

// Champs tracés pour audit litige
const AUDIT_FIELDS = {
  tel:       '📞 Téléphone',
  email:     '📧 Email',
  adresse:   '📍 Adresse',
  iban:      '🏦 IBAN',
  bic:       '🏦 BIC',
  banque:    '🏦 Banque',
  titulaire: '🏦 Titulaire compte',
};

function getAuditLog(clientId) {
  return JSON.parse(localStorage.getItem('siebn-audit-'+clientId)||'[]');
}
function saveAuditLog(clientId, log) {
  localStorage.setItem('siebn-audit-'+clientId, JSON.stringify(log));
}
function addAuditEntry(clientId, field, oldVal, newVal) {
  if(!oldVal && !newVal) return;
  if(oldVal===newVal) return;
  const log = getAuditLog(clientId);
  log.unshift({
    id: uid(),
    date: new Date().toISOString(),
    field,
    label: AUDIT_FIELDS[field]||field,
    oldVal: oldVal||'—',
    newVal: newVal||'—'
  });
  saveAuditLog(clientId, log);
}

function saveClient() {
  const g=f=>document.getElementById('li-'+f)?.value.trim()||'';
  const existing = editingId ? clients.find(x=>x.id===editingId) : null;

  // Detect changes on tracked fields for audit
  if(existing && editingId) {
    Object.keys(AUDIT_FIELDS).forEach(f => {
      const oldVal = existing[f]||'';
      const newVal = g(f);
      addAuditEntry(editingId, f, oldVal, newVal);
    });
  }

  const c={
    id:editingId||uid(),
    nom:g('nom'),prenom:g('prenom'),tel:g('tel'),email:g('email'),adresse:g('adresse'),
    societe:g('societe'),siret:g('siret'),activite:g('activite'),risque:g('risque'),
    statut:g('statut'),paiement:document.getElementById('li-paiement').value,
    retard:g('retard'),notes:g('notes'),origine:g('origine'),apporteur:g('apporteur'),
    vehiculeAttente:g('vehiculeAttente'),
    iban:g('iban'),bic:g('bic'),banque:g('banque'),titulaire:g('titulaire')
  };
  if(!c.nom){toast('Nom requis','error');return;}
  if(editingId) clients[clients.findIndex(x=>x.id===editingId)]=c; else clients.push(c);
  save(); renderClients(); updateStats(); closeModal('modal-client'); toast('✅ Client enregistré');
}

function renderAuditLog(clientId) {
  const log = getAuditLog(clientId);
  if(!log.length) return '<div style="color:var(--muted);font-size:12px;padding:8px 0;">Aucune modification enregistrée.</div>';
  return log.map(e=>{
    const d = new Date(e.date);
    const dateStr = d.toLocaleDateString('fr-FR')+' à '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
    return `<div style="border-left:3px solid var(--warn);padding:8px 12px;margin-bottom:6px;background:var(--surface);border-radius:0 6px 6px 0;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
        <span style="font-size:11px;font-weight:800;color:var(--warn);">${e.label}</span>
        <span style="font-size:10px;color:var(--muted);">${dateStr}</span>
      </div>
      <div style="font-size:11px;color:var(--muted);text-decoration:line-through;">${e.oldVal}</div>
      <div style="font-size:12px;font-weight:700;color:var(--text);">→ ${e.newVal}</div>
    </div>`;
  }).join('');
}

function renderClients(list=clients) {
  const g=document.getElementById('clients-grid');
  if(!list.length){g.innerHTML='<div class="empty"><div class="empty-icon">👤</div><div class="empty-text">Aucun client.</div></div>';return;}
  const BC={attente:'badge-purple',actif:'badge-ok',retard:'badge-warn',incident:'badge-danger',termine:'badge-libre'};
  const BL={attente:'EN ATTENTE',actif:'ACTIF',retard:'EN RETARD',incident:'INCIDENT',termine:'TERMINÉ'};
  g.innerHTML=list.map(c=>{
    const ctsActifs=contrats.filter(ct=>ct.client===c.id&&ct.statut==='actif');
    const retard=parseFloat(c.retard)||0;
    const ri=c.risque==='eleve'?'🔴':c.risque==='moyen'?'🟡':'🟢';
    const sc=calcScoreClient(c.id);
    const scorePart = sc.total>0 ? `<span style="font-size:10px;color:var(--muted);">Score:</span>${scoreBadge(sc.score)}` : '';
    const last = getLastContact(c.id);
    const days = getDaysSinceContact(c.id);
    const seuil = getCrmAlertSeuil();
    const lastType = last ? (CRM_TYPES[last.type]||CRM_TYPES.note) : null;
    const daysLabel = days===null ? '<span style="color:var(--muted);font-size:10px;">Jamais contacté</span>'
      : days===0 ? '<span style="color:var(--success);font-size:10px;font-weight:700;">Contacté aujourd\'hui</span>'
      : days<=seuil ? `<span style="color:var(--success);font-size:10px;">Il y a ${days}j</span>`
      : `<span class="crm-no-contact">⚠️ ${days}j sans contact</span>`;
    return `<div class="card" onclick="showDetCli('${c.id}')">
      <div class="card-header">
        <div style="display:flex;align-items:center;gap:9px;">
          <div class="avatar" style="width:32px;height:32px;font-size:11px;">${(c.prenom||'?')[0]}${(c.nom||'?')[0]}</div>
          <div><div class="card-title">${c.prenom} ${c.nom}</div><div class="card-sub">${c.societe||c.activite||'—'}</div></div>
        </div>
        <span class="badge ${BC[c.statut]||'badge-libre'}">${BL[c.statut]||c.statut}</span>
      </div>
      <div class="card-metrics">
        <div class="metric"><div class="metric-label">CONTRATS ACTIFS</div><div class="metric-value">${ctsActifs.length}</div></div>
        <div class="metric"><div class="metric-label">RETARD</div><div class="metric-value" style="color:${retard>0?'var(--danger)':'var(--success)'}">${retard>0?retard+' €':'✓ OK'}</div></div>
      </div>
      <div class="card-footer">
        <span>${ri} ${c.risque||'faible'}</span>
        <span style="margin-left:auto;display:flex;align-items:center;gap:8px;">
          ${scorePart}
          ${c.tel?`<span style="color:var(--accent2);font-size:10px;">${c.tel}</span>`:''}
        </span>
      </div>
    </div>`;
  }).join('');
}
function filterClients(q){renderClients(clients.filter(c=>`${c.nom} ${c.prenom} ${c.societe}`.toLowerCase().includes(q.toLowerCase())));}
function filterStatutCli(s){renderClients(s?clients.filter(c=>c.statut===s):clients);}

// ========== PROSPECTS ==========
function openProspectForm(id=null) {
  editingId=id;
  const F=['nom','prenom','tel','email','societe','vehicule','budget','statut','date','rappel','notes'];
  if(id){const p=prospects.find(x=>x.id===id);if(p){F.forEach(f=>{const e=document.getElementById('pr-'+f);if(e)e.value=p[f]||''});document.getElementById('pr-origine').value=p.origine||'Recommandation';}}
  else{F.forEach(f=>{const e=document.getElementById('pr-'+f);if(e)e.value=''});document.getElementById('pr-statut').value='nouveau';document.getElementById('pr-date').value=new Date().toISOString().split('T')[0];}
  openModal('modal-prospect');
}
function saveProspect() {
  const g=f=>document.getElementById('pr-'+f)?.value||'';
  const p={id:editingId||uid(),nom:g('nom').trim(),prenom:g('prenom').trim(),tel:g('tel'),email:g('email'),societe:g('societe'),origine:g('origine'),vehicule:g('vehicule'),budget:g('budget'),statut:g('statut'),date:g('date'),rappel:g('rappel'),notes:g('notes')};
  if(editingId) prospects[prospects.findIndex(x=>x.id===editingId)]=p; else prospects.push(p);
  save(); renderProspects(); updateStats(); closeModal('modal-prospect'); toast('✅ Prospect enregistré');
}
function renderProspects(list=prospects) {
  const g=document.getElementById('prospects-grid');
  if(!list.length){g.innerHTML='<div class="empty"><div class="empty-icon">🎯</div><div class="empty-text">Aucun prospect.</div></div>';return;}
  const BC={nouveau:'badge-libre',contact:'badge-info',devis:'badge-warn',chaud:'badge-ok',perdu:'badge-danger'};
  const BL={nouveau:'NOUVEAU',contact:'CONTACTÉ',devis:'DEVIS',chaud:'🔥 CHAUD',perdu:'PERDU'};
  g.innerHTML=list.map(p=>`<div class="card" onclick="showDetPro('${p.id}')">
    <div class="card-header"><div><div class="card-title">${p.prenom||''} ${p.nom||''}</div><div class="card-sub">${p.societe||'—'} · ${p.origine||'—'}</div></div><span class="badge ${BC[p.statut]||'badge-libre'}">${BL[p.statut]||p.statut}</span></div>
    <div class="card-metrics">
      <div class="metric"><div class="metric-label">VÉHICULE</div><div class="metric-value" style="font-size:10px;font-family:var(--sans)">${p.vehicule||'—'}</div></div>
      <div class="metric"><div class="metric-label">BUDGET</div><div class="metric-value">${p.budget?p.budget+' €':'—'}</div></div>
    </div>
    ${p.rappel?`<div class="card-footer">📅 Rappel : ${p.rappel}</div>`:''}
  </div>`).join('');
}
function filterProspects(q){renderProspects(prospects.filter(p=>`${p.nom} ${p.prenom} ${p.societe}`.toLowerCase().includes(q.toLowerCase())));}
function filterStatutPro(s){renderProspects(s?prospects.filter(p=>p.statut===s):prospects);}

// ========== DETAIL VIEWS ==========
function etatSummaryHTML(etatObj) {
  if(!etatObj||!Object.keys(etatObj).length) return '<div style="color:var(--muted);font-size:11px;">Non renseigné</div>';
  return ETAT_PARTS.map(p=>{
    const val=etatObj[p.key]||'';
    return `<div class="info-row"><span class="info-row-label">${p.icon} ${p.label}</span><span class="info-row-value" style="color:${ETAT_COLORS[val]}">${ETAT_LABELS[val]}</span></div>`;
  }).join('');
}
function showDetVeh(id) {
  const v=vehicules.find(x=>x.id===id); if(!v)return;
  const ch=chargesVeh(v), l=loyerActif(v), lht=loyerActifHT(v), m=lht-ch, pct=lht>0?Math.round(m/lht*100):0;
  const mc=pct>25?'var(--success)':pct>10?'var(--warn)':'var(--danger)';
  const ctActif=contrats.find(ct=>ct.vehicule===id&&ct.statut==='actif');
  const cli=ctActif?clients.find(c=>c.id===ctActif.client):null;
  document.getElementById('det-title').textContent=`${v.marque} ${v.modele}`;
  document.getElementById('det-body').innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
      <div class="detail-metric"><div class="detail-metric-label">LOYER / MOIS</div><div class="detail-metric-value" style="color:var(--accent)">${l?l+' €':'—'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">CHARGES / MOIS</div><div class="detail-metric-value" style="color:var(--warn)">${ch?ch+' €':'—'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">MARGE NETTE</div><div class="detail-metric-value" style="color:${l?mc:'var(--muted)'}">${l?m+' € ('+pct+'%)':'—'}</div></div>
    </div>
    <div class="info-block"><div class="info-block-title">Identification</div>
      <div class="info-row"><span class="info-row-label">Immat.</span><span class="info-row-value">${v.immat||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Année / Carburant</span><span class="info-row-value">${v.annee||'—'} · ${v.carburant||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Couleur</span><span class="info-row-value">${v.couleur||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">VIN</span><span class="info-row-value">${v.vin||'—'}</span></div>
    </div>
    <div class="info-block"><div class="info-block-title">Financier</div>
      <div class="info-row"><span class="info-row-label">Acquisition</span><span class="info-row-value">${fmtEur(v.cout)}</span></div>
      <div class="info-row"><span class="info-row-label">Valeur résiduelle</span><span class="info-row-value">${fmtEur(v.vr)}</span></div>
      <div class="info-row"><span class="info-row-label">Assurance</span><span class="info-row-value">${v.assurance?v.assurance+' €/mois':'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Crédit</span><span class="info-row-value">${v.credit?v.credit+' €/mois':'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Charges fixes</span><span class="info-row-value">${v.charges?v.charges+' €/mois':'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Entretien</span><span class="info-row-value">${v.entretien?v.entretien+' €/mois':'—'}</span></div>
    </div>
    ${ctActif?`<div class="info-block"><div class="info-block-title">Contrat actif</div>
      <div class="info-row"><span class="info-row-label">N° contrat</span><span class="info-row-value" style="color:var(--accent)">${ctActif.numero}</span></div>
      <div class="info-row"><span class="info-row-label">Client</span><span class="info-row-value">${cli?cli.prenom+' '+cli.nom:'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Période</span><span class="info-row-value">${ctActif.debut||'—'} → ${ctActif.fin||'—'}</span></div>
    </div>`:''}
    ${v.notes?`<div class="info-block"><div class="info-block-title">Notes</div><div style="font-size:12px;line-height:1.6;white-space:pre-wrap;">${v.notes}</div></div>`:''}`;
  // Vehicle history from contracts
  const historique = contrats.filter(ct=>ct.vehicule===id);
  if(historique.length){
    document.getElementById('det-body').innerHTML += `<div class="info-block"><div class="info-block-title">📋 Historique de location (${historique.length} contrat(s))</div>
      ${historique.map(ct=>{
        const cli2=clients.find(x=>x.id===ct.client);
        const km=ct.sortiekm&&ct.entreekm?parseInt(ct.sortiekm)-parseInt(ct.entreekm):null;
        const stCol={actif:'var(--success)',termine:'var(--muted)',resilie:'var(--danger)',incident:'var(--danger)',attente:'var(--accent2)'}[ct.statut]||'var(--muted)';
        return `<div class="info-row">
          <span class="info-row-label" style="color:var(--accent);">N°${ct.numero}</span>
          <span style="font-size:11px;color:var(--muted);flex:1;padding:0 8px;">${cli2?cli2.prenom+' '+cli2.nom:'—'} · ${ct.debut||'?'} → ${ct.fin||'?'}</span>
          <span style="display:flex;gap:8px;align-items:center;">
            ${ct.loyer?`<span style="font-family:var(--sans);font-weight:700;">${ct.loyer} €/mois</span>`:''}
            ${km?`<span style="font-size:10px;color:var(--muted);">${km.toLocaleString('fr-FR')} km</span>`:''}
            <span style="font-size:9px;color:${stCol};font-weight:700;">${(ct.statut||'').toUpperCase()}</span>
          </span>
        </div>`;
      }).join('')}
    </div>`;
  }
  // Parc info
  if(v.dateEntreeParc||v.fournisseur){
    document.getElementById('det-body').innerHTML += `<div class="info-block"><div class="info-block-title">🏢 Parc & fournisseur</div>
      <div class="info-row"><span class="info-row-label">Fournisseur</span><span class="info-row-value">${v.fournisseur||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Entrée parc</span><span class="info-row-value">${v.dateEntreeParc||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Sortie parc</span><span class="info-row-value">${v.dateSortieParc||'—'}</span></div>
      ${v.dateRachat?`<div class="info-row"><span class="info-row-label">Rachat fournisseur</span><span class="info-row-value">${v.dateRachat}</span></div>`:''}
      ${v.nouveauLoyer?`<div class="info-row"><span class="info-row-label">Nouveau loyer</span><span class="info-row-value">${v.nouveauLoyer} €/mois</span></div>`:''}
      ${v.dateDebEcheancier?`<div class="info-row"><span class="info-row-label">Échéancier</span><span class="info-row-value">${v.dateDebEcheancier} → ${v.dateFinEcheancier||'?'}</span></div>`:''}
    </div>`;
  }
  document.getElementById('btn-edit').onclick=()=>{closeModal('modal-detail');openVehiculeForm(id);};
  document.getElementById('btn-pdf-ct').classList.add('hidden');
  document.getElementById('btn-pv-livraison').classList.add('hidden');
  const _bd=document.getElementById('btn-dossier-complet'); if(_bd) _bd.classList.add('hidden');
  openModal('modal-detail');
}
function showDetCt(id) {
  const ct=contrats.find(x=>x.id===id); if(!ct)return;
  const v=vehicules.find(x=>x.id===ct.vehicule);
  const c=clients.find(x=>x.id===ct.client);
  const l=parseFloat(ct.loyer)||0, tva=parseFloat(ct.tva)||20;
  const ttc=(l*(1+tva/100)).toFixed(2);
  let kmHtml='';
  if(ct.kmdepart&&ct.kmactuel&&ct.kmtotal){
    const done=parseInt(ct.kmactuel)-parseInt(ct.kmdepart);
    const max=parseInt(ct.kmtotal);
    const pct=Math.min(100,Math.round(done/max*100));
    const col=pct>90?'var(--danger)':pct>70?'var(--warn)':'var(--success)';
    kmHtml=`<div class="info-row"><span class="info-row-label">Km parcourus</span><span class="info-row-value" style="color:${col}">${done.toLocaleString('fr-FR')} / ${max.toLocaleString('fr-FR')} km (${pct}%)</span></div><div class="km-track" style="margin:5px 0 8px;"><div class="km-fill" style="width:${pct}%;background:${col}"></div></div>`;
  }
  document.getElementById('det-title').textContent=`Contrat N° ${ct.numero||id}`;
  document.getElementById('det-body').innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px;">
      <div class="detail-metric"><div class="detail-metric-label">LOYER HT</div><div class="detail-metric-value" style="color:var(--accent)">${l?l+' €':'—'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">LOYER TTC</div><div class="detail-metric-value">${l?ttc+' €':'—'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">APPORT INITIAL</div><div class="detail-metric-value">${ct.apport?ct.apport+' €':'—'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">KM / MOIS</div><div class="detail-metric-value">${ct.kmmois?parseInt(ct.kmmois).toLocaleString('fr-FR'):'—'}</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="info-block"><div class="info-block-title">Véhicule & client</div>
        <div class="info-row"><span class="info-row-label">Véhicule</span><span class="info-row-value">${v?v.marque+' '+v.modele+' · '+v.immat:'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Client</span><span class="info-row-value">${c?c.prenom+' '+c.nom:'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Période</span><span class="info-row-value">${ct.debut||'—'} → ${ct.fin||'—'}</span></div>
      </div>
      <div class="info-block"><div class="info-block-title">Conducteur</div>
        <div class="info-row"><span class="info-row-label">Identité</span><span class="info-row-value">${ct.cprenom||''} ${ct.cnom||''}</span></div>
        <div class="info-row"><span class="info-row-label">Né le</span><span class="info-row-value">${ct.cnaissance||'—'} ${ct.clieunaissance?'à '+ct.clieunaissance:''}</span></div>
        <div class="info-row"><span class="info-row-label">Permis</span><span class="info-row-value">${ct.permisnum||'—'} · Cat. ${ct.permiscat||'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Société</span><span class="info-row-value">${ct.csoc||'—'}</span></div>
      </div>
    </div>
    <div class="info-block"><div class="info-block-title">Kilométrage</div>
      ${kmHtml}
      <div class="info-row"><span class="info-row-label">Forfait</span><span class="info-row-value">${ct.kmmois?ct.kmmois+' km/mois':'—'} ${ct.kman?'· '+ct.kman+' km/an':''} ${ct.kmtotal?'· '+ct.kmtotal+' km total':''}</span></div>
      <div class="info-row"><span class="info-row-label">Pénalité dépassement</span><span class="info-row-value">${ct.kmpenalite?ct.kmpenalite+' €/km':'—'}</span></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="info-block"><div class="info-block-title">🔍 Entrée · ${ct.entreedate||'—'}</div>
        <div class="info-row"><span class="info-row-label">Kilométrage</span><span class="info-row-value">${ct.entreekm?parseInt(ct.entreekm).toLocaleString('fr-FR')+' km':'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Carburant</span><span class="info-row-value">${ct.entreecarbur||'—'}</span></div>
        ${etatSummaryHTML(ct.etatEntree)}
        ${ct.entreenotes?`<div style="font-size:11px;color:var(--muted);margin-top:7px;font-style:italic;">${ct.entreenotes}</div>`:''}
      </div>
      <div class="info-block"><div class="info-block-title">🔍 Sortie · ${ct.sortiedate||'—'}</div>
        <div class="info-row"><span class="info-row-label">Kilométrage</span><span class="info-row-value">${ct.sortiekm?parseInt(ct.sortiekm).toLocaleString('fr-FR')+' km':'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Carburant</span><span class="info-row-value">${ct.sortiecarbur||'—'}</span></div>
        ${etatSummaryHTML(ct.etatSortie)}
        ${ct.sortienotes?`<div style="font-size:11px;color:var(--muted);margin-top:7px;font-style:italic;">${ct.sortienotes}</div>`:''}
      </div>
    </div>
    ${ct.optachat==='oui'||ct.options?.length?`<div class="info-block"><div class="info-block-title">Options</div>
      ${ct.optachat==='oui'?`<div class="info-row"><span class="info-row-label">Option d'achat</span><span class="info-row-value" style="color:var(--accent)">${ct.optachatprix?ct.optachatprix+' €':'Oui'}</span></div>`:''}
      ${ct.options?.length?`<div style="margin-top:7px;">${ct.options.map(o=>`<span class="option-tag">✓ ${o}</span>`).join('')}</div>`:''}</div>`:''}
    ${ct.notes?`<div class="info-block"><div class="info-block-title">Conditions particulières</div><div style="font-size:12px;line-height:1.6;white-space:pre-wrap;">${ct.notes}</div></div>`:''}`;
  document.getElementById('btn-edit').onclick=()=>{closeModal('modal-detail');openContratForm(id);};
  // Bouton PDF — visible uniquement sur les contrats
  const btnPdf = document.getElementById('btn-pdf-ct');
  btnPdf.classList.remove('hidden');
  btnPdf.onclick = () => { closeModal('modal-detail'); genererContratPDF(id); };
  // Bouton PV Livraison
  const btnPv = document.getElementById('btn-pv-livraison');
  btnPv.classList.remove('hidden');
  btnPv.onclick = () => { closeModal('modal-detail'); genererPVLivraison(id); };
  const btnDossier = document.getElementById('btn-dossier-complet');
  if (btnDossier) { btnDossier.classList.remove('hidden'); document.getElementById('panel-dossier').classList.add('hidden'); initDossierComplet(id); }
  openModal('modal-detail');
}
function showDetCli(id) {
  const c=clients.find(x=>x.id===id); if(!c)return;
  const ctsActifs=contrats.filter(ct=>ct.client===id&&ct.statut==='actif');
  const retard=parseFloat(c.retard)||0;
  document.getElementById('det-title').textContent=`${c.prenom} ${c.nom}`;
  document.getElementById('det-body').innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
      <div class="detail-metric"><div class="detail-metric-label">CONTRATS ACTIFS</div><div class="detail-metric-value">${ctsActifs.length}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">RETARD</div><div class="detail-metric-value" style="color:${retard>0?'var(--danger)':'var(--success)'}">${retard>0?retard+' €':'✓ OK'}</div></div>
      <div class="detail-metric"><div class="detail-metric-label">RISQUE</div><div class="detail-metric-value" style="font-size:13px;">${c.risque==='eleve'?'🔴 Élevé':c.risque==='moyen'?'🟡 Moyen':'🟢 Faible'}</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="info-block"><div class="info-block-title">Contact</div>
        <div class="info-row"><span class="info-row-label">Tél.</span><span class="info-row-value">${c.tel||'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Email</span><span class="info-row-value">${c.email||'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Adresse</span><span class="info-row-value">${c.adresse||'—'}</span></div>
      </div>
      <div class="info-block"><div class="info-block-title">Société</div>
        <div class="info-row"><span class="info-row-label">Raison sociale</span><span class="info-row-value">${c.societe||'—'}</span></div>
        <div class="info-row"><span class="info-row-label">SIRET</span><span class="info-row-value">${c.siret||'—'}</span></div>
        <div class="info-row"><span class="info-row-label">Activité</span><span class="info-row-value">${c.activite||'—'}</span></div>
      </div>
    </div>
    <div class="info-block"><div class="info-block-title">Paiements</div>
      <div class="info-row"><span class="info-row-label">Dernier paiement</span><span class="info-row-value">${c.paiement||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Retard saisi</span><span class="info-row-value" style="color:${retard>0?'var(--danger)':'var(--success)'}">${retard>0?retard+' €':'Néant'}</span></div>
      ${(()=>{const ra=calcRetardClient(id);return`<div class="info-row"><span class="info-row-label">Retard prélèvements</span><span class="info-row-value" style="color:${ra>0?'var(--danger)':'var(--success)'}"><strong>${ra>0?ra.toLocaleString('fr-FR')+' €':'✓ Aucun impayé'}</strong></span></div>`})()}
    </div>
    ${ctsActifs.length?`<div class="info-block"><div class="info-block-title">Contrats actifs</div>${ctsActifs.map(ct=>{const v=vehicules.find(x=>x.id===ct.vehicule);return`<div class="info-row"><span class="info-row-label" style="color:var(--accent);font-family:var(--sans)">N° ${ct.numero}</span><span class="info-row-value">${v?v.marque+' '+v.modele+' · '+(v.immat||''):''} ${ct.loyer?'· '+ct.loyer+' €/mois':''}</span></div>`;}).join('')}</div>`:''}
    ${c.notes?`<div class="info-block"><div class="info-block-title">Notes CRM</div><div style="font-size:12px;line-height:1.6;white-space:pre-wrap;">${c.notes}</div></div>`:''}`;
  // Add score block and impayés button
  const sc = calcScoreClient(id);
  const impayes_btn = `<button class="btn btn-danger" onclick="exportImpayes('${id}')" style="margin-top:12px;width:100%;">📄 Éditer relevé d'impayés</button>`;
  if(sc.total>0){
    document.getElementById('det-body').innerHTML += `<div class="info-block"><div class="info-block-title">📊 Score paiement</div>
      <div style="display:flex;align-items:center;gap:16px;padding:8px 0;">
        <div style="font-size:40px;font-weight:800;color:${scoreColor(sc.score)}">${sc.score}/20</div>
        <div style="font-size:12px;color:var(--muted);">${sc.total} prélèvements · ${sc.rejets} rejet(s) · ${sc.virOk} réglés<br>${sc.rejets>0?impayes_btn:''}</div>
      </div></div>`;
  }
  if(c.origine||c.apporteur){
    document.getElementById('det-body').innerHTML += `<div class="info-block"><div class="info-block-title">📣 Origine</div>
      <div class="info-row"><span class="info-row-label">Source</span><span class="info-row-value">${c.origine||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Apporté par</span><span class="info-row-value">${c.apporteur||'—'}</span></div>
      ${c.vehiculeAttente?`<div class="info-row"><span class="info-row-label">Véhicule en commande</span><span class="info-row-value">${c.vehiculeAttente}</span></div>`:''}
    </div>`;
  }
  // CRM Journal block
  document.getElementById('det-body').innerHTML += `
    <div class="info-block" id="crm-block">
      <div class="info-block-title" style="display:flex;align-items:center;justify-content:space-between;">
        <span>📞 Journal de contact</span>
        <button class="btn btn-ghost" style="font-size:11px;padding:4px 10px;" onclick="document.getElementById('crm-form-wrap').classList.toggle('hidden')">+ Ajouter</button>
      </div>
      <div id="crm-form-wrap" class="hidden" style="background:var(--surface2);border-radius:8px;padding:12px;margin-bottom:12px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <select id="crm-type" style="padding:7px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;">
            <option value="appel">📞 Appel</option>
            <option value="email">📧 Email</option>
            <option value="rdv">🤝 Rendez-vous</option>
            <option value="whatsapp">💬 WhatsApp</option>
            <option value="note">📝 Note interne</option>
          </select>
          <input id="crm-duree" type="number" placeholder="Durée (min)" style="padding:7px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;">
        </div>
        <textarea id="crm-texte" placeholder="Résumé de l'échange..." rows="3" style="width:100%;padding:8px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;resize:vertical;box-sizing:border-box;margin-bottom:8px;"></textarea>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <input id="crm-action" placeholder="Action à suivre..." style="padding:7px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;">
          <input id="crm-rappel" type="date" style="padding:7px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;">
        </div>
        <button class="btn btn-primary" style="width:100%;" onclick="addCrmEntry('${id}')">💾 Enregistrer le contact</button>
      </div>
      <div id="crm-journal"></div>
    </div>
    <div class="info-block">
      <div class="info-block-title" style="display:flex;align-items:center;justify-content:space-between;">
        <span>🏦 Coordonnées bancaires actuelles</span>
      </div>
      <div class="info-row"><span class="info-row-label">Titulaire</span><span class="info-row-value">${c.titulaire||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">IBAN</span><span class="info-row-value" style="font-family:monospace;font-size:12px;">${c.iban||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">BIC</span><span class="info-row-value" style="font-family:monospace;">${c.bic||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Banque</span><span class="info-row-value">${c.banque||'—'}</span></div>
    </div>
    <div class="info-block">
      <div class="info-block-title">📋 Historique des modifications</div>
      <div style="font-size:11px;color:var(--muted);margin-bottom:8px;">Toutes les modifications de coordonnées sont tracées horodatées pour usage en cas de litige.</div>
      <div id="audit-log">${renderAuditLog(id)}</div>
    </div>`;
  renderCrmJournal(id);
  document.getElementById('btn-edit').onclick=()=>{closeModal('modal-detail');openClientForm(id);};
  document.getElementById('btn-pdf-ct').classList.add('hidden');
  document.getElementById('btn-pv-livraison').classList.add('hidden');
  const _bd=document.getElementById('btn-dossier-complet'); if(_bd) _bd.classList.add('hidden');
  openModal('modal-detail');
}
function showDetPro(id) {
  const p=prospects.find(x=>x.id===id); if(!p)return;
  const BL={nouveau:'Nouveau',contact:'Contacté',devis:'Devis envoyé',chaud:'🔥 Chaud',perdu:'Perdu'};
  document.getElementById('det-title').textContent=`${p.prenom||''} ${p.nom||''}`;
  document.getElementById('det-body').innerHTML=`
    <div class="info-block"><div class="info-block-title">Contact</div>
      <div class="info-row"><span class="info-row-label">Tél.</span><span class="info-row-value">${p.tel||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Email</span><span class="info-row-value">${p.email||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Société</span><span class="info-row-value">${p.societe||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Origine</span><span class="info-row-value">${p.origine||'—'}</span></div>
    </div>
    <div class="info-block"><div class="info-block-title">Besoin & suivi</div>
      <div class="info-row"><span class="info-row-label">Véhicule souhaité</span><span class="info-row-value">${p.vehicule||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Budget</span><span class="info-row-value">${p.budget?p.budget+' €/mois':'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Statut</span><span class="info-row-value">${BL[p.statut]||p.statut}</span></div>
      <div class="info-row"><span class="info-row-label">Date contact</span><span class="info-row-value">${p.date||'—'}</span></div>
      <div class="info-row"><span class="info-row-label">Prochain rappel</span><span class="info-row-value" style="color:var(--warn)">${p.rappel||'—'}</span></div>
    </div>
    ${p.notes?`<div class="info-block"><div class="info-block-title">Notes</div><div style="font-size:12px;line-height:1.6;white-space:pre-wrap;">${p.notes}</div></div>`:''}`;
  document.getElementById('btn-edit').onclick=()=>{closeModal('modal-detail');openProspectForm(id);};
  document.getElementById('btn-pdf-ct').classList.add('hidden');
  document.getElementById('btn-pv-livraison').classList.add('hidden');
  const _bd=document.getElementById('btn-dossier-complet'); if(_bd) _bd.classList.add('hidden');
  openModal('modal-detail');
}

// ========== TABLEAU ==========
function renderTableau() {
  const today = new Date(); today.setHours(0,0,0,0);

  // Parc stats
  const total     = vehicules.length;
  const libres    = vehicules.filter(v=>v.statut==='libre').length;
  const incidents = vehicules.filter(v=>v.statut==='incident').length;
  const loues     = vehicules.filter(v=>v.statut==='loue').length;
  const taux      = total>0 ? Math.round(loues/total*100) : 0;

  document.getElementById('tb-total').textContent = total;
  document.getElementById('tb-libres').textContent = libres;
  document.getElementById('tb-incidents').textContent = incidents;
  document.getElementById('tb-taux').textContent = taux+'%';
  document.getElementById('tb-contrats-actifs').textContent = contrats.filter(ct=>ct.statut==='actif').length;

  // CA & marge
  let ca=0, marge=0;
  contrats.filter(ct=>ct.statut==='actif').forEach(ct=>{
    const l=parseFloat(ct.loyer)||0;
    const v=vehicules.find(x=>x.id===ct.vehicule);
    const ch=v?chargesVeh(v):0;
    ca+=l; marge+=l-ch;
  });
  document.getElementById('tb-ca').textContent = Math.round(ca).toLocaleString('fr-FR')+' €';
  document.getElementById('tb-marge').textContent = Math.round(marge).toLocaleString('fr-FR')+' €';

  // Incidents — décompte jours + CA perdu
  const vehs_incident = vehicules.filter(v=>v.statut==='incident');
  let totalCaPerdu = 0;
  const incidentRows = vehs_incident.map(v=>{
    const loyer = parseFloat(v.cout)||0; // coût d'achat = tarif de référence loyer journalier
    // Cherche le dernier contrat lié pour connaître le loyer réel
    const lastCt = contrats.filter(ct=>ct.vehicule===v.id).sort((a,b)=>((b.debut||'')>(a.debut||''))?1:-1)[0];
    const loyerRef = lastCt ? (parseFloat(lastCt.loyer)||0) : 0;
    const loyerJour = loyerRef > 0 ? Math.round(loyerRef/30*100)/100 : 0;

    let jours = 0;
    let caPerdu = 0;
    let dateLabel = '';
    if(v.dateIncident) {
      const d = new Date(v.dateIncident); d.setHours(0,0,0,0);
      jours = Math.floor((today - d)/(1000*60*60*24));
      caPerdu = Math.round(loyerJour * jours * 100)/100;
      totalCaPerdu += caPerdu;
      dateLabel = new Date(v.dateIncident).toLocaleDateString('fr-FR');
    }

    const joursColor = jours > 30 ? 'var(--danger)' : jours > 7 ? 'var(--warn)' : 'var(--text)';

    return `<div style="border:1px solid var(--border);border-left:3px solid var(--danger);border-radius:6px;padding:7px 10px;margin-bottom:6px;background:var(--surface2);display:grid;grid-template-columns:2fr 1fr 1fr;gap:8px;align-items:center;">
      <div style="font-weight:700;font-size:13px;">${v.marque} ${v.modele} <span style="color:var(--muted);font-weight:400;font-size:12px;">· ${v.immat||'—'}</span></div>
      <div style="text-align:center;"><div style="font-size:10px;color:var(--muted);margin-bottom:2px;">Durée</div><div style="font-weight:800;font-size:14px;color:${joursColor};">${v.dateIncident ? jours+' j' : '— date manquante'}</div></div>
      <div style="text-align:right;"><div style="font-size:10px;color:var(--muted);margin-bottom:2px;">CA perdu</div><div style="font-weight:800;font-size:14px;color:var(--danger);">${v.dateIncident && loyerRef ? caPerdu.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €' : loyerRef===0 ? 'loyer inconnu' : '—'}</div></div>
    </div>`;
  });

  document.getElementById('tb-ca-perdu').textContent = totalCaPerdu > 0
    ? totalCaPerdu.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €'
    : '0 €';

  const incBlock = document.getElementById('tb-bloc-incidents');
  if(incBlock) incBlock.style.borderLeftColor = incidents>0 ? 'var(--danger)' : 'var(--border)';
  document.getElementById('tb-incidents-detail').innerHTML = incidentRows.length
    ? incidentRows.join('')
    : '<div style="color:var(--muted);font-size:12px;">Aucun incident ✓</div>';

  // Alertes (retards clients, contrats expirant)
  const alerts=[
    ...clients.filter(c=>c.statut==='retard'||c.statut==='incident').map(c=>`<div class="info-row"><span class="info-row-label">👤 ${c.prenom||''} ${c.nom||''}</span><span class="info-row-value" >${c.statut==='incident'?'Incident':'Retard paiement'}</span></div>`),
    ...contrats.filter(ct=>{
      if(!ct.fin||ct.statut!=='actif') return false;
      const diff=Math.round((new Date(ct.fin)-today)/(1000*60*60*24));
      return diff>=0 && diff<=30;
    }).map(ct=>{
      const diff=Math.round((new Date(ct.fin)-today)/(1000*60*60*24));
      const v=vehicules.find(x=>x.id===ct.vehicule);
      return `<div class="info-row"><span class="info-row-label">📋 Contrat N°${ct.numero}</span><span class="info-row-value" style="color:var(--danger)">Expire dans ${diff}j${v?' · '+v.marque+' '+v.modele:''}</span></div>`;
    }),
  ];
  document.getElementById('tb-alertes').innerHTML=alerts.length?alerts.join(''):'<div style="color:var(--muted);font-size:12px;">Aucune alerte ✓</div>';

  // Prospects chauds
  const ch=prospects.filter(p=>p.statut==='chaud');
  document.getElementById('tb-chauds').innerHTML=ch.length?ch.map(p=>`<div class="info-row"><span class="info-row-label">${p.prenom||''} ${p.nom||''}</span><span class="info-row-value">${p.budget?p.budget+' €/mois':'—'}</span></div>`).join(''):'<div style="color:var(--muted);font-size:12px;">Aucun</div>';

  // Rappels CRM
  const rappels = getUpcomingRappels();
  const tbRappels = document.getElementById('tb-rappels');
  if(tbRappels) tbRappels.innerHTML = rappels.length
    ? rappels.map(r=>`<div class="info-row"><span class="info-row-label">${r.diff===0?'<span style="color:var(--danger);font-weight:800;">Aujourd\'hui</span>':`<span>Dans ${r.diff}j</span>`} · ${r.client.prenom} ${r.client.nom}</span><span class="info-row-value">${r.entry.action}</span></div>`).join('')
    : '<div style="color:var(--muted);font-size:12px;">Aucun rappel à venir ✓</div>';

  // Rentabilité — synthèse uniquement
  const totVeh = vehicules.length;
  const rentables = vehicules.filter(v=>{ const l=loyerActifHT(v),ch=chargesVeh(v); return l>0&&(l-ch)>0; }).length;
  const enPerte   = vehicules.filter(v=>{ const l=loyerActifHT(v),ch=chargesVeh(v); return l>0&&(l-ch)<=0; }).length;
  document.getElementById('tb-rent').innerHTML = totVeh ? `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;">
      <div style="text-align:center;padding:8px;background:var(--surface2);border-radius:6px;">
        <div style="font-size:11px;color:var(--muted);">Rentables</div>
        <div style="font-size:18px;font-weight:800;">${rentables}</div>
      </div>
      <div style="text-align:center;padding:8px;background:var(--surface2);border-radius:6px;">
        <div style="font-size:11px;color:var(--muted);">En perte / sans contrat</div>
        <div style="font-size:18px;font-weight:800;">${totVeh-rentables}</div>
      </div>
      <div style="text-align:center;padding:8px;background:var(--surface2);border-radius:6px;">
        <div style="font-size:11px;color:var(--muted);">Marge moy. HT</div>
        <div style="font-size:18px;font-weight:800;">${rentables>0?Math.round(marge/rentables):0} €</div>
      </div>
    </div>` : '<div style="color:var(--muted);font-size:12px;">Aucun véhicule</div>';

  // Suivi km
  const actifs=contrats.filter(ct=>ct.statut==='actif'&&ct.kmdepart&&ct.kmactuel&&ct.kmtotal);
  document.getElementById('tb-km').innerHTML=actifs.length?actifs.map(ct=>{
    const v=vehicules.find(x=>x.id===ct.vehicule);
    const done=parseInt(ct.kmactuel)-parseInt(ct.kmdepart);
    const max=parseInt(ct.kmtotal);
    const pct=Math.min(100,Math.round(done/max*100));
    const col=pct>90?'var(--danger)':'var(--text)';
    return `<div style="margin-bottom:9px;"><div class="info-row" style="margin-bottom:3px;"><span class="info-row-label" style="font-family:var(--sans);color:var(--accent)">N° ${ct.numero}</span><span class="info-row-label">${v?v.marque+' '+v.modele:'—'}</span><span class="info-row-value" style="color:${col}">${done.toLocaleString('fr-FR')} / ${max.toLocaleString('fr-FR')} km (${pct}%)</span></div><div class="km-track"><div class="km-fill" style="width:${pct}%;background:${col}"></div></div></div>`;
  }).join(''):'<div style="color:var(--muted);font-size:12px;">Aucun contrat avec suivi km</div>';
}

// ========== STATS ==========
function updateStats() {
  document.getElementById('stat-veh').textContent=vehicules.length;
  // Nav counts
  // Title counters
  const tc_v = document.getElementById('title-count-vehicules');
  const tc_c = document.getElementById('title-count-clients');
  const tc_p = document.getElementById('title-count-prospects');
  const nct = document.getElementById('nav-count-contrats');
  if(tc_v) tc_v.textContent = vehicules.length ? vehicules.length + ' véhicule' + (vehicules.length>1?'s':'') : '';
  if(tc_c) tc_c.textContent = clients.length ? clients.length + ' client' + (clients.length>1?'s':'') : '';
  if(tc_p) tc_p.textContent = prospects.length ? prospects.length + ' prospect' + (prospects.length>1?'s':'') : '';
  if(nct) nct.textContent = contrats.filter(ct=>ct.statut==='actif').length || '';
  document.getElementById('stat-ct').textContent=contrats.filter(ct=>ct.statut==='actif').length;
  const ca=contrats.filter(ct=>ct.statut==='actif').reduce((s,ct)=>s+(parseFloat(ct.loyer)||0),0);
  document.getElementById('stat-ca').textContent=ca.toLocaleString('fr-FR')+' €';
  if(document.getElementById('section-tableau') && !document.getElementById('section-tableau').classList.contains('hidden')) renderTableau();
}

// ========== EXPORT / IMPORT ==========

// ============================================================
// MODULE DEVIS / BON DE COMMANDE
// ============================================================
function nextDevisNum() {
  const today = new Date();
  const dd = String(today.getDate()).padStart(2,'0');
  const mm = String(today.getMonth()+1).padStart(2,'0');
  const yy = today.getFullYear();
  return `BDC-${dd}${mm}${yy}-`;
}

function openDevisForm(id=null) {
  editingId = id;
  window._devisModified = false;
  document.getElementById('mdv-title').textContent = id ? 'Modifier le devis' : 'Nouveau devis';
  // Populate selects
  document.getElementById('dv-cli').innerHTML = '<option value="">— Client existant (optionnel) —</option>' +
    clients.map(c=>`<option value="${c.id}">${c.prenom||''} ${c.nom||''}${c.societe?' · '+c.societe:''}</option>`).join('');
  document.getElementById('dv-veh').innerHTML = '<option value="">— Véhicule parc (optionnel) —</option>' +
    vehicules.map(v=>`<option value="${v.id}">${v.marque||''} ${v.modele||''} ${v.immat?'· '+v.immat:''}</option>`).join('');

  if(id) {
    const dv = devis.find(x=>x.id===id);
    if(dv) {
      const g = f => { const e=document.getElementById('dv-'+f); if(e) e.value=dv[f]||''; };
      ['num','date','validite','societe','contact','adresse','ville','siren','tel','email',
       'veh-desc','duree','km-annuel','loyer','tva','kmsupp','ref-virement','notes'].forEach(g);
      document.getElementById('dv-statut').value = dv.statut||'brouillon';
      document.getElementById('dv-type').value = dv.type||'LLD';
      document.getElementById('dv-cli').value = dv.clientId||'';
      document.getElementById('dv-veh').value = dv.vehId||'';
      document.getElementById('dv-apport').value = dv.apport||'';
      document.getElementById('dv-fraisgreffe').value = dv.fraisgreffe||'';
      document.getElementById('dv-fraisgreffe-offert').checked = dv.fraisgreffeOffert||false;
      const instEl=document.getElementById('dv-inst-geoloc'); if(instEl) instEl.value=dv.instGeoloc||'';
      const instOEl=document.getElementById('dv-inst-geoloc-offert'); if(instOEl) instOEl.checked=dv.instGeolocOffert||false;
      ['geoloc','assur','atr','entretien','pneus','assistance','livraison','achat'].forEach(k=>{
        const el=document.getElementById('dv-opt-'+k); if(el) el.value=dv['opt_'+k]||'';
        const elo=document.getElementById('dv-opt-'+k+'-offert'); if(elo) elo.checked=dv['opt_'+k+'_offert']||false;
      });
      calcDevisKm(); calcDevisTarif();
    }
  } else {
    // Reset
    ['num','societe','contact','adresse','ville','siren','tel','email','veh-desc',
     'duree','km-annuel','km-total','loyer','notes','ref-virement'].forEach(f=>{
       const e=document.getElementById('dv-'+f); if(e) e.value='';
     });
    document.getElementById('dv-num').value = nextDevisNum();
    document.getElementById('dv-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('dv-validite').value = '2';
    document.getElementById('dv-tva').value = '20';
    document.getElementById('dv-kmsupp').value = '0.28';
    document.getElementById('dv-statut').value = 'brouillon';
    document.getElementById('dv-type').value = 'LLD';
    document.getElementById('dv-apport').value = '';
    document.getElementById('dv-fraisgreffe').value = '124.17';
    document.getElementById('dv-fraisgreffe-offert').checked = false;
    const instResetEl=document.getElementById('dv-inst-geoloc'); if(instResetEl) instResetEl.value='20';
    const instResetOEl=document.getElementById('dv-inst-geoloc-offert'); if(instResetOEl) instResetOEl.checked=false;
    document.getElementById('dv-cli').value = '';
    document.getElementById('dv-veh').value = '';
    ['geoloc','assur','atr','entretien','pneus','assistance','livraison','achat'].forEach(k=>{
      const el=document.getElementById('dv-opt-'+k); if(el) el.value=k==='geoloc'?'20':'';
      const elo=document.getElementById('dv-opt-'+k+'-offert'); if(elo) elo.checked=false;
    });
    calcDevisTarif();
  }
  openModal('modal-devis');
  // Tracker modifications après chargement
  setTimeout(()=>{
    window._devisModified = false;
    document.querySelectorAll('#modal-devis input,#modal-devis select,#modal-devis textarea').forEach(el=>{
      el.addEventListener('change', ()=>{ window._devisModified = true; }, {once:false});
      el.addEventListener('input', ()=>{ window._devisModified = true; }, {once:false});
    });
  }, 100);
}

function autoFillDevisCli() {
  const id = document.getElementById('dv-cli').value;
  if(!id) return;
  const c = clients.find(x=>x.id===id);
  if(!c) return;
  if(c.societe) document.getElementById('dv-societe').value = c.societe;
  const contact = [c.prenom,c.nom].filter(Boolean).join(' ');
  if(contact) document.getElementById('dv-contact').value = contact;
  if(c.adresse) document.getElementById('dv-adresse').value = c.adresse;
  const ville = [c.cp,c.ville].filter(Boolean).join(' ');
  if(ville) document.getElementById('dv-ville').value = ville;
  if(c.tel) document.getElementById('dv-tel').value = c.tel;
  if(c.email) document.getElementById('dv-email').value = c.email;
  if(c.siret) document.getElementById('dv-siren').value = c.siret;
}

function autoFillDevisVeh() {
  const id = document.getElementById('dv-veh').value;
  if(!id) return;
  const v = vehicules.find(x=>x.id===id);
  if(!v) return;
  const parts = [v.marque, v.modele, v.finition, v.annee?'('+v.annee+')':null, v.carburant, v.couleur?'Teinte '+v.couleur:null, v.immat?'· '+v.immat:null].filter(Boolean);
  document.getElementById('dv-veh-desc').value = parts.join(' ');
  if(v.loyer) { document.getElementById('dv-loyer').value = v.loyer; calcDevisTarif(); }
}

function calcDevisLivraison() {
  // just keeps km field — tarif is in dv-opt-livraison (HT global)
  // No auto-calc needed, user enters both independently
}

function calcDevisKm() {
  const duree = parseInt(document.getElementById('dv-duree').value)||0;
  const kmAn  = parseInt(document.getElementById('dv-km-annuel').value)||0;
  const el    = document.getElementById('dv-km-total');
  if(el) el.value = (duree&&kmAn) ? Math.round(kmAn*duree/12)+' km' : '';
}

function calcDevisTarif() {
  const tva = parseFloat(document.getElementById('dv-tva').value)||20;
  const t = x => Math.round(x*tva/100*100)/100;
  const tc = x => Math.round(x*(1+tva/100)*100)/100;
  const g = f => parseFloat(document.getElementById('dv-'+f)?.value)||0;
  const set = (f,v) => { const e=document.getElementById('dv-'+f); if(e) e.value=v>0?v.toFixed(2):''; };

  // Apport
  const apportHT = g('apport');
  set('apport-tva', t(apportHT)); set('apport-ttc', tc(apportHT));

  // Frais greffe
  const greffeHT = g('fraisgreffe');
  const greffeOffert = document.getElementById('dv-fraisgreffe-offert')?.checked||false;
  const greffeNet = greffeOffert ? 0 : greffeHT;
  set('fraisgreffe-tva', t(greffeNet)); set('fraisgreffe-ttc', tc(greffeNet));

  // Installation géoloc
  const instGHT = g('inst-geoloc');
  const instGOffert = document.getElementById('dv-inst-geoloc-offert')?.checked||false;
  const instGNet = instGOffert ? 0 : instGHT;
  set('inst-geoloc-tva', t(instGNet)); set('inst-geoloc-ttc', tc(instGNet));

  // Total apport
  const totApportHT = apportHT + greffeNet + instGNet;
  set('total-apport-ht', totApportHT); set('total-apport-tva', t(totApportHT)); set('total-apport-ttc', tc(totApportHT));

  // Loyer
  const loyerHT = g('loyer');
  set('loyer-tva', t(loyerHT)); set('loyer-ttc', tc(loyerHT));

  // Options mensuelles
  const optKeys = ['geoloc','assur','atr','entretien','pneus','assistance'];
  let totOptHT = 0;
  optKeys.forEach(k=>{
    const raw = parseFloat(document.getElementById('dv-opt-'+k)?.value)||0;
    const offert = document.getElementById('dv-opt-'+k+'-offert')?.checked||false;
    // geoloc is HT input
    let ht, net;
    if(k==='geoloc') { ht=raw; net=offert?0:raw; }
    else { ht=raw; net=offert?0:raw; }
    totOptHT += net;
    const tvav = Math.round(net*tva/100*100)/100;
    const ttcv = Math.round(net*(1+tva/100)*100)/100;
    const elTva=document.getElementById('dv-opt-'+k+'-tva');
    const elTtc=document.getElementById('dv-opt-'+k+'-ttc');
    if(elTva) elTva.value = net>0 ? tvav.toFixed(2) : (offert?'Offert':'');
    if(elTtc) elTtc.value = net>0 ? ttcv.toFixed(2) : (offert?'Offert':'');
  });

  // Total mensualité
  const totMoisHT = loyerHT + totOptHT;
  set('total-mois-ht', totMoisHT); set('total-mois-tva', t(totMoisHT)); set('total-mois-ttc', tc(totMoisHT));

  // Livraison — ponctuelle, hors mensualité
  const lvHT = parseFloat(document.getElementById('dv-opt-livraison')?.value)||0;
  const lvOff = document.getElementById('dv-opt-livraison-offert')?.checked||false;
  const lvNet = lvOff ? 0 : lvHT;
  const elLvTva = document.getElementById('dv-opt-livraison-tva');
  const elLvTtc = document.getElementById('dv-opt-livraison-ttc');
  if(elLvTva) elLvTva.value = lvNet>0 ? t(lvNet).toFixed(2) : (lvOff?'Offert':'');
  if(elLvTtc) elLvTtc.value = lvNet>0 ? tc(lvNet).toFixed(2) : (lvOff?'Offert':'');

  // Option achat VR — séparée, hors mensualité
  const achatHT = parseFloat(document.getElementById('dv-opt-achat')?.value)||0;
  const achatOffert = document.getElementById('dv-opt-achat-offert')?.checked||false;
  const achatNet = achatOffert ? 0 : achatHT;
  const elAchatTva = document.getElementById('dv-opt-achat-tva');
  const elAchatTtc = document.getElementById('dv-opt-achat-ttc');
  if(elAchatTva) elAchatTva.value = achatNet>0 ? t(achatNet).toFixed(2) : (achatOffert?'Offert':'');
  if(elAchatTtc) elAchatTtc.value = achatNet>0 ? tc(achatNet).toFixed(2) : (achatOffert?'Offert':'');
}

function saveDevisSilent() {
  const g = f => document.getElementById('dv-'+f)?.value||'';
  const dv = {
    id: editingId||uid(),
    num:g('num'), date:g('date'), validite:g('validite'), statut:g('statut'), type:g('type'),
    clientId:g('cli'), vehId:g('veh'),
    societe:g('societe'), contact:g('contact'), adresse:g('adresse'), ville:g('ville'),
    siren:g('siren'), tel:g('tel'), email:g('email'),
    vehDesc:g('veh-desc'), duree:g('duree'), kmAnnuel:g('kman'),
    loyer:g('loyer'), tva:g('tva'), kmsupp:g('kmsupp'),
    apport:g('apport'), fraisgreffe:g('fraisgreffe'),
    fraisgreffeOffert:document.getElementById('dv-fraisgreffe-offert')?.checked||false,
    instGeoloc:g('inst-geoloc'), instGeolocOffert:document.getElementById('dv-inst-geoloc-offert')?.checked||false,
    refVirement:g('ref-virement'), notes:g('notes'),
  };
  ['geoloc','assur','atr','entretien','pneus','assistance','livraison','achat'].forEach(k=>{
    dv['opt_'+k] = document.getElementById('dv-opt-'+k)?.value||'';
    dv['opt_'+k+'_offert'] = document.getElementById('dv-opt-'+k+'-offert')?.checked||false;
  });
  if(editingId) { devis[devis.findIndex(x=>x.id===editingId)] = dv; }
  else { editingId = dv.id; devis.push(dv); }
  save(); renderDevis();
}

function saveDevis() {
  const g = f => document.getElementById('dv-'+f)?.value||'';
  const dv = {
    id: editingId||uid(),
    num:g('num'), date:g('date'), validite:g('validite'), statut:g('statut'), type:g('type'),
    clientId:g('cli'), vehId:g('veh'),
    societe:g('societe'), contact:g('contact'), adresse:g('adresse'), ville:g('ville'),
    siren:g('siren'), tel:g('tel'), email:g('email'),
    vehDesc:g('veh-desc'), duree:g('duree'), kmAnnuel:g('kman'),
    loyer:g('loyer'), tva:g('tva'), kmsupp:g('kmsupp'),
    apport:g('apport'), fraisgreffe:g('fraisgreffe'),
    fraisgreffeOffert:document.getElementById('dv-fraisgreffe-offert')?.checked||false,
    instGeoloc:g('inst-geoloc'), instGeolocOffert:document.getElementById('dv-inst-geoloc-offert')?.checked||false,
    refVirement:g('ref-virement'), notes:g('notes'),
  };
  ['geoloc','assur','atr','entretien','pneus','assistance','livraison','achat'].forEach(k=>{
    dv['opt_'+k] = document.getElementById('dv-opt-'+k)?.value||'';
    dv['opt_'+k+'_offert'] = document.getElementById('dv-opt-'+k+'-offert')?.checked||false;
  });
  if(editingId) devis[devis.findIndex(x=>x.id===editingId)] = dv;
  else devis.push(dv);
  save(); renderDevis();
  closeModal('modal-devis');
  toast('✅ Devis sauvegardé');
}

function devisStatutBadge(s) {
  const map = {brouillon:'#888',envoye:'#3498db',accepte:'#27ae60',refuse:'#e74c3c',expire:'#e67e22'};
  const labels = {brouillon:'Brouillon',envoye:'Envoyé',accepte:'Accepté',refuse:'Refusé',expire:'Expiré'};
  return `<span style="background:${map[s]||'#888'};color:#fff;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:700;">${labels[s]||s}</span>`;
}

function renderDevis() {
  const search = (document.getElementById('devis-search')?.value||'').toLowerCase();
  const statut = document.getElementById('devis-statut-filter')?.value||'';
  const filtered = devis.filter(dv=>{
    if(statut && dv.statut!==statut) return false;
    const txt = [dv.num,dv.societe,dv.contact,dv.vehDesc].join(' ').toLowerCase();
    return !search || txt.includes(search);
  });
  const grid = document.getElementById('devis-grid');
  const countEl = document.getElementById('title-count-devis');
  const navEl = document.getElementById('nav-count-devis');
  if(countEl) countEl.textContent = devis.length+' devis';
  if(navEl) navEl.textContent = devis.length||'';
  if(!grid) return;
  if(!filtered.length) { grid.innerHTML='<div style="color:var(--muted);padding:20px;font-size:13px;">Aucun devis</div>'; return; }
  grid.innerHTML = filtered.map(dv=>{
    const tva = parseFloat(dv.tva)||20;
    const loyerHT = parseFloat(dv.loyer)||0;
    const loyerTTC = Math.round(loyerHT*(1+tva/100)*100)/100;
    return `<div class="card" style="cursor:pointer;" onclick="openDevisForm('${dv.id}')">
      <div class="card-header">
        <div>
          <div class="card-title">${dv.num||'Sans numéro'}</div>
          <div class="card-sub">${dv.societe||dv.contact||'—'}</div>
        </div>
        ${devisStatutBadge(dv.statut)}
      </div>
      <div class="card-body">
        <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">${dv.vehDesc?dv.vehDesc.substring(0,60)+'...':'Véhicule non renseigné'}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
          <span class="tag">${dv.type||'LLD'} ${dv.duree||'?'} mois</span>
          ${dv.kmAnnuel?`<span class="tag">${parseInt(dv.kmAnnuel).toLocaleString('fr-FR')} km/an</span>`:''}
          ${loyerTTC?`<span class="tag" style="color:var(--accent);font-weight:700;">${loyerTTC.toLocaleString('fr-FR',{minimumFractionDigits:2})} € TTC/mois</span>`:''}
        </div>
        <div style="font-size:11px;color:var(--muted);margin-top:6px;">
          ${dv.date?'📅 '+new Date(dv.date).toLocaleDateString('fr-FR'):''}
          ${dv.validite?' · Validité '+dv.validite+' jour(s)':''}
        </div>
      </div>
      <div class="card-footer" style="display:flex;gap:6px;justify-content:flex-end;">
        <button class="btn btn-sm" onclick="event.stopPropagation();genererDevisPDF('${dv.id}')">📄 PDF</button>
        <button class="btn btn-sm btn-primary" onclick="event.stopPropagation();convertirDevisEnContrat('${dv.id}')" ${dv.statut!=='accepte'?'style="opacity:0.5;"':''} title="Convertir en contrat">🔄 Contrat</button>
        <button class="btn btn-sm" style="background:var(--danger);color:#fff;" onclick="event.stopPropagation();supprimerDevis('${dv.id}')">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

function filterDevis() { renderDevis(); }

function supprimerDevis(id) {
  if(!confirm('Supprimer ce devis ?')) return;
  devis = devis.filter(x=>x.id!==id);
  save(); renderDevis(); toast('Devis supprimé');
}

function convertirDevisEnContrat(id) {
  const dv = devis.find(x=>x.id===id);
  if(!dv) return;
  if(dv.statut!=='accepte' && !confirm('Ce devis n\'est pas marqué "Accepté". Convertir quand même ?')) return;
  // Pre-fill contrat form
  openContratForm(null);
  setTimeout(()=>{
    const s = (f,v) => { const e=document.getElementById('ct-'+f); if(e&&v) e.value=v; };
    s('loyer', dv.loyer); s('tva', dv.tva||'20');
    s('apport', dv.apport); s('fraisgreffe', dv.fraisgreffe);
    const offertEl=document.getElementById('ct-fraisgreffe-offert'); if(offertEl) offertEl.checked=dv.fraisgreffeOffert||false;
    s('geoloc', dv.opt_geoloc); s('geoloc-remise','');
    s('duree', dv.duree); s('kman', dv.kmAnnuel); s('kmtotal', dv.kmTotal);
    s('kmsupp', dv.kmsupp); s('kmsupp-tab2', dv.kmsupp);
    if(dv.vehId) s('veh', dv.vehId);
    if(dv.clientId) { s('cli', dv.clientId); document.getElementById('ct-cli')?.dispatchEvent(new Event('change')); }
    // Options
    const optMap = {assur:'optAssurHT',atr:'optAtrHT',entretien:'optEntretienHT',pneus:'optPneusHT',achat:'optAchatHT'};
    ['assur','atr','entretien','pneus','achat'].forEach(k=>{
      const el=document.getElementById('ct-opt-'+k+'-ht'); if(el&&dv['opt_'+k]) el.value=dv['opt_'+k];
      const elo=document.getElementById('ct-opt-'+k+'-offert'); if(elo) elo.checked=dv['opt_'+k+'_offert']||false;
    });
    // Livraison ponctuelle
    const lvEl=document.getElementById('ct-livraison-tarif'); if(lvEl&&dv.opt_livraison) lvEl.value=dv.opt_livraison;
    const lvOff=document.getElementById('ct-livraison-offert'); if(lvOff) lvOff.checked=dv.opt_livraison_offert||false;
    calcLivraison();
    calcTTC(); calcAllOptions(); calcDureeKm();
    // Mark devis as converted
    dv.statut='accepte'; dv.convertiEnContrat=true;
    // Passer le véhicule en statut "loue"
    if(dv.vehId) {
      const vIdx = vehicules.findIndex(x=>x.id===dv.vehId);
      if(vIdx>=0) { vehicules[vIdx].statut='loue'; renderVehicules(); }
    }
    save(); renderDevis();
    toast('✅ Devis converti — complète le contrat', 'success');
  }, 300);
  closeModal('modal-devis');
  showSection('contrats');
}

function saveAndPDF() {
  if(!editingId) {
    // Nouveau devis : sauvegarde auto silencieuse
    saveDevisSilent();
    const id = devis.length>0 ? devis[devis.length-1].id : null;
    if(id) genererDevisPDF(id);
  } else {
    // Devis existant : PDF direct sans re-sauvegarder
    genererDevisPDF(editingId);
  }
}

function genererDevisPDF(id) {
  const dv = devis.find(x=>x.id===id);
  if(!dv) return;
  const tva = parseFloat(dv.tva)||20;
  const t = x => Math.round(x*tva/100*100)/100;
  const tc = x => Math.round(x*(1+tva/100)*100)/100;
  const fmt = (n,d=2) => (n||0).toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});

  const apportHT = parseFloat(dv.apport)||0;
  const greffeHT = parseFloat(dv.fraisgreffe)||0;
  const greffeNet = dv.fraisgreffeOffert ? 0 : greffeHT;
  const instGeolocHT = parseFloat(dv.instGeoloc)||0;
  const instGeolocNet = dv.instGeolocOffert ? 0 : instGeolocHT;
  const totApportHT = apportHT + greffeNet + instGeolocNet;
  const loyerHT = parseFloat(dv.loyer)||0;

  // Options
  const opts = [
    {k:'assur', l:'Assurance Perte financière', ttc:false},
    {k:'atr',   l:'Option Assurance Tout Risques', ttc:false},
    {k:'entretien',l:'Option Entretien', ttc:false},
    {k:'pneus', l:'Option pneus', ttc:false},
    {k:'assistance',l:'Option Assistance', ttc:false},
    {k:'livraison',l:'Option Livraison sur votre site', ttc:false},
    {k:'geoloc',l:'Géolocalisation (obligatoire)', ttc:true},
  ];
  let totMoisHT = loyerHT;
  const optRows = opts.map(o=>{
    const raw = parseFloat(dv['opt_'+o.k])||0;
    const offert = dv['opt_'+o.k+'_offert']||false;
    const ht = o.ttc ? Math.round(raw/(1+tva/100)*100)/100 : raw;
    const net = offert ? 0 : ht;
    if(net===0 && !offert && o.k!=='geoloc') return '';
    if(offert && ht===0 && o.k!=='geoloc') return '';
    totMoisHT += net;
    const badge = offert ? ' <span style="background:#27ae60;color:#fff;font-size:6pt;padding:1px 4px;border-radius:3px;">OFFERT</span>' : '';
    const htCell = offert ? `<span style="text-decoration:line-through;color:#aaa;">${fmt(ht)}</span> 0,00` : fmt(net);
    const lbl = o.l.charAt(0).toUpperCase()+o.l.slice(1).toLowerCase();
    return `<tr><td>${lbl}${badge}</td><td class="r">${htCell}</td><td class="r">${offert?'0,00':fmt(t(net))}</td><td class="r">${offert?'0,00':fmt(tc(net))}</td></tr>`;
  }).join('');

  const dateEdition = dv.date ? new Date(dv.date).toLocaleDateString('fr-FR') : new Date().toLocaleDateString('fr-FR');
  const dateExpire = (()=>{
    if(!dv.date||!dv.validite) return '';
    const d = new Date(dv.date);
    d.setDate(d.getDate()+parseInt(dv.validite||2));
    return d.toLocaleDateString('fr-FR');
  })();

  const SIGNATURE_SIEBN = 'data:image/png;base64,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';

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<style>
@page { margin:12mm 12mm 15mm; size:A4; }
* { margin:0;padding:0;box-sizing:border-box; }
body { font-family:Arial,sans-serif;font-size:8pt;color:#1a1a1a;background:#fff;line-height:1.4; }
.hdr { display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4mm;padding-bottom:3mm;border-bottom:2px solid #1E3A5F; }
.logo { font-size:18pt;font-weight:900;color:#1E3A5F;letter-spacing:2px; }
.hdr-info { font-size:7pt;color:#555;margin-top:1mm;line-height:1.5; }
.hdr-right { text-align:right; }
.offre-num { font-size:12pt;font-weight:900;color:#1E3A5F; }
.offre-meta { font-size:7.5pt;color:#666;margin-top:1mm;line-height:1.6; }
.badge { display:inline-block;padding:1.5mm 4mm;border-radius:3px;font-size:8pt;font-weight:800;color:#fff;margin-top:2mm; }
.parties { display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin-bottom:3mm; }
.partie { border:1px solid #dde3ed;border-radius:3px;padding:2.5mm 3mm;font-size:7.5pt;line-height:1.6; }
.partie-title { font-size:7pt;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#1E3A5F;margin-bottom:1mm;padding-bottom:1mm;border-bottom:1px solid #dde3ed; }
.veh { background:#EBF0F8;border-left:3px solid #1E3A5F;padding:2mm 3mm;margin-bottom:3mm;display:flex;align-items:center;gap:3mm;flex-wrap:wrap; }
.veh-title { font-weight:800;color:#1E3A5F;font-size:9pt;flex:1; }
.pill { background:#1E3A5F;color:#fff;padding:1mm 3mm;border-radius:3px;font-size:7.5pt;font-weight:700; }
.sec-title { background:#1E3A5F;color:#fff;font-weight:800;padding:1.5mm 3mm;font-size:7.5pt;letter-spacing:0.3px;margin-bottom:0; }
table { width:100%;border-collapse:collapse;font-size:7.5pt;margin-bottom:3mm;table-layout:fixed; }
col.lbl { width:60%; }
col.num { width:13.33%; }
th { background:#E8EEF5;padding:1.5mm 3mm;text-align:left;font-weight:700;font-size:7pt;color:#1E3A5F; }
th.r,td.r { text-align:right; }
td { padding:1.5mm 3mm;border-bottom:1px solid #f0f0f0; }
tr.tot td { font-weight:800;background:#EBF0F8;color:#1E3A5F; }
tr.loyer td { font-weight:700;background:#f8fafc; }
.ob { background:#27ae60;color:#fff;font-size:5.5pt;padding:1px 3px;border-radius:2px;vertical-align:middle; }
.italic { font-size:7pt;color:#666;font-style:italic;line-height:1.6;margin:1.5mm 0; }
.docs { border:1px solid #dde3ed;border-radius:3px;padding:2mm 3mm;font-size:7pt;line-height:1.7;margin:1.5mm 0; }
.rib { background:#EBF0F8;border-radius:3px;padding:2mm 3mm;font-size:7.5pt;font-weight:700;color:#1E3A5F;margin:1.5mm 0; }
.signs { display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-top:3mm; }
.sign { border:1px solid #dde3ed;border-radius:3px;padding:2mm 3mm; }
.sign-title { font-size:7.5pt;font-weight:800;color:#1E3A5F;margin-bottom:1mm; }
.sign-zone { height:16mm;border-bottom:1px dashed #ccc;display:flex;align-items:center; }
.sign-sub { font-size:6pt;color:#999;margin-top:1mm; }
@media print { body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} #preview-bar,#preview-spacer-dv{display:none!important;} }
</style></head><body>

<div class="hdr">
  <div>
    <div class="logo">SIEBN</div>
    <div class="hdr-info">128 Rue de la Boétie · 75008 PARIS · Tel : 09 85 40 15 15 · contact@siebn.fr<br>Siret : 912 329 448 · TVA : FR78 912 329 448 · Contact : Franck CHARLES DONATIEN · 07 49 58 53 90</div>
  </div>
  <div class="hdr-right">
    <div class="offre-num">OFFRE N° ${dv.num||'—'}</div>
    <div class="offre-meta">Date : ${dateEdition}<br>${dateExpire?'Valable jusqu\'au <strong style="color:#e67e22;">'+dateExpire+'</strong>':''}</div>
    <span class="badge" style="background:${dv.statut==='accepte'?'#27ae60':dv.statut==='refuse'?'#e74c3c':dv.statut==='envoye'?'#2980b9':'#888'};">${dv.statut==='accepte'?'ACCEPTÉ':dv.statut==='refuse'?'REFUSÉ':dv.statut==='envoye'?'ENVOYÉ':'BROUILLON'}</span>
  </div>
</div>

<div class="parties">
  <div class="partie">
    <div class="partie-title">Bailleur</div>
    <strong>SIEBN SAS</strong><br>
    128 Rue de la Boétie · 75008 PARIS<br>
    Siret : 912 329 448<br>
    Franck CHARLES DONATIEN<br>
    07 49 58 53 90 · franck@siebn.fr<br>
    Lun-Ven 9h30-18h00
  </div>
  <div class="partie">
    <div class="partie-title">Locataire / Client</div>
    <strong>${dv.societe||'—'}</strong>${dv.siren?' · Siren : '+dv.siren:''}<br>
    ${dv.adresse||''}${dv.ville?' · '+dv.ville:''}<br>
    ${dv.contact||''}${dv.tel?' · '+dv.tel:''}${dv.email?' · '+dv.email:''}
  </div>
</div>

<div class="veh">
  <div class="veh-title">${dv.vehDesc||'Véhicule à définir'}</div>
  <span class="pill">Contrat : ${dv.type||'LLD'} ${dv.duree||'?'} mois</span>
  ${dv.kmAnnuel?'<span class="pill">'+parseInt(dv.kmAnnuel).toLocaleString('fr-FR')+' km/an</span>':''}
  ${dv.kmAnnuel&&dv.duree?'<span class="pill">Total : '+Math.round(parseInt(dv.kmAnnuel)*parseInt(dv.duree)/12).toLocaleString('fr-FR')+' km</span>':''}
</div>

<div class="sec-title">CONDITIONS FINANCIÈRES - APPORT INITIAL</div>
<table><colgroup><col class="lbl"><col class="num"><col class="num"><col class="num"></colgroup>
  <thead><tr><th>Libellé</th><th class="r">HT</th><th class="r">TVA</th><th class="r">TTC</th></tr></thead>
  <tbody>
    <tr><td>Apport</td><td class="r">${fmt(apportHT)}</td><td class="r">${fmt(t(apportHT))}</td><td class="r">${fmt(tc(apportHT))}</td></tr>
    ${greffeHT>0||dv.fraisgreffeOffert?'<tr><td>Frais de montage (inscription au greffe)'+(dv.fraisgreffeOffert?' <span class="ob">OFFERT</span>':'')+'</td><td class="r">'+(dv.fraisgreffeOffert?'<s style="color:#aaa">'+fmt(greffeHT)+'</s> 0,00':fmt(greffeNet))+'</td><td class="r">'+(dv.fraisgreffeOffert?'0,00':fmt(t(greffeNet)))+'</td><td class="r">'+(dv.fraisgreffeOffert?'0,00':fmt(tc(greffeNet)))+'</td></tr>':''}
    ${instGeolocHT>0||dv.instGeolocOffert?'<tr><td>Installation géolocalisation'+(dv.instGeolocOffert?' <span class="ob">OFFERT</span>':'')+'</td><td class="r">'+(dv.instGeolocOffert?'<s style="color:#aaa">'+fmt(instGeolocHT)+'</s> 0,00':fmt(instGeolocNet))+'</td><td class="r">'+(dv.instGeolocOffert?'0,00':fmt(t(instGeolocNet)))+'</td><td class="r">'+(dv.instGeolocOffert?'0,00':fmt(tc(instGeolocNet)))+'</td></tr>':''}
    <tr class="tot"><td><strong>Total Apport par virement</strong></td><td class="r">${fmt(totApportHT)}</td><td class="r">${fmt(t(totApportHT))}</td><td class="r">${fmt(tc(totApportHT))}</td></tr>
  </tbody>
</table>

<div class="sec-title">ÉCHÉANCES PAR PRÉLÈVEMENT (hors prorata)${dv.duree?' - '+dv.duree+' mois':''}</div>
<table><colgroup><col class="lbl"><col class="num"><col class="num"><col class="num"></colgroup>
  <thead><tr><th>Libellé</th><th class="r">HT</th><th class="r">TVA</th><th class="r">TTC</th></tr></thead>
  <tbody>
    <tr class="loyer"><td><strong>Loyer mensuel</strong></td><td class="r"><strong>${fmt(loyerHT)}</strong></td><td class="r"><strong>${fmt(t(loyerHT))}</strong></td><td class="r"><strong>${fmt(tc(loyerHT))}</strong></td></tr>
    <tr><td colspan="4" style="padding:0;background:#f5f7fa;"><div style="font-size:7pt;font-weight:800;color:#1E3A5F;padding:1mm 3mm;border-top:1px solid #dde3ed;"><strong>Options et services</strong></div></td></tr>
    ${optRows}
    <tr class="tot"><td><strong>Total mensualité</strong></td><td class="r">${fmt(totMoisHT)}</td><td class="r">${fmt(t(totMoisHT))}</td><td class="r">${fmt(tc(totMoisHT))}</td></tr>
  </tbody>
</table>

<div class="italic">Contrat reconductible · ${dv.kmsupp||'0.28'}€ HT/km excédentaire · Garantie 24 mois avec assistance constructeur (hors pneus)</div>

${dv.notes?'<div class="docs"><strong>Notes :</strong> '+dv.notes.replace(/\n/g,'<br>')+'</div>':''}

<div class="italic">
  Cette offre est valable ${dv.validite||2} jour(s) à compter de sa date d'établissement et sous réserve d'acceptation de votre dossier par SIEBN.<br>
  Si cette proposition vous agrée, retournez une copie avec la mention <strong>« Bon pour commande »</strong> accompagnée des documents à fournir.
</div>

<div class="docs"><strong>Documents à fournir :</strong> CNI · Permis de conduire · Justificatif de domicile · Pour les pros : Kbis · RIB · Caution du gérant · Pour les particuliers : 3 dernières fiches de paie · Avis d'imposition</div>

${totApportHT>0?'<div class="rib">💳 Virement apport : <strong>'+fmt(tc(totApportHT))+'€ TTC</strong>'+(dv.refVirement?' · Réf. : <strong>'+dv.refVirement+'</strong>':'')+' - CA · IBAN : FR76 1670 6050 9154 0129 8475 054 · BIC : AGRIFRPP867</div>':''}

<div class="signs" style="page-break-inside:avoid;">
  <div class="sign">
    <div class="sign-title">Le Bailleur - SIEBN · ${dateEdition}</div>
    <div class="sign-zone"><img src="${SIGNATURE_SIEBN}" style="height:14mm;max-width:50mm;object-fit:contain;"></div>
    <div class="sign-sub">Signature et cachet</div>
  </div>
  <div class="sign">
    <div class="sign-title">Bon pour commande - ${dv.societe||dv.contact||'Client'}</div>
    <div class="sign-zone"></div>
    <div class="sign-sub">Cachet commercial, date et signature du locataire</div>
  </div>
</div>

<div id="preview-spacer-dv" style="height:58px;"></div>
<div id="preview-bar" style="position:fixed;bottom:0;left:0;right:0;background:#1E3A5F;padding:8px 20px;display:flex;flex-direction:column;gap:3px;z-index:9999;">
  <div style="display:flex;align-items:center;justify-content:space-between;">
    <div style="color:#fff;font-size:13px;font-weight:600;">📝 Devis N° ${dv.num||'—'} · ${dv.societe||dv.contact||'—'}</div>
    <div style="display:flex;gap:10px;">
      <button onclick="window.print()" style="background:#fff;color:#1E3A5F;border:none;padding:7px 18px;border-radius:6px;font-weight:700;cursor:pointer;">🖨️ Imprimer</button>
      <button onclick="window.close()" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,0.4);padding:7px 14px;border-radius:6px;cursor:pointer;">✕ Fermer</button>
    </div>
  </div>
  <div style="color:rgba(255,255,255,0.7);font-size:10px;">💡 Pour enregistrer en PDF : Imprimer → Destination → <strong style="color:#fff;">Enregistrer en PDF</strong></div>
</div>

</body></html>`;

  const w = window.open('', '_blank');
  w.document.write(html);
  w.document.close();
}

function exportData() {
  const prelData={};
  const crmData={};
  const auditData={};
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith('siebn-prel-')) prelData[k.replace('siebn-prel-','')]=JSON.parse(localStorage.getItem(k)||'[]');
    if(k&&k.startsWith('siebn-crm-'))  crmData[k.replace('siebn-crm-','')]=JSON.parse(localStorage.getItem(k)||'[]');
    if(k&&k.startsWith('siebn-audit-')) auditData[k.replace('siebn-audit-','')]=JSON.parse(localStorage.getItem(k)||'[]');
  }
  const d={vehicules,clients,prospects,contrats,devis,settings,prelData,crmData,auditData,exportedAt:new Date().toISOString(),version:'4.3'};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));
  a.download=`siebn-data-${new Date().toISOString().split('T')[0]}.json`;
  a.click(); toast('✅ Export réussi');
}
function importData(e) {
  const file=e.target.files[0]; if(!file)return;
  const r=new FileReader();
  r.onload=ev=>{
    try{
      const d=JSON.parse(ev.target.result);
      // Validation souple — accepte tout fichier avec au moins une clé reconnue
      if(!d || typeof d !== 'object') throw new Error('Fichier JSON invalide ou vide');
      if(!d.vehicules && !d.clients && !d.contrats) throw new Error('Aucune donnée reconnue (vehicules/clients/contrats manquants)');
      vehicules=d.vehicules||[]; clients=d.clients||[]; prospects=d.prospects||[]; contrats=d.contrats||[]; devis=d.devis||[];
      if(d.settings) settings=d.settings;
      if(d.prelData){Object.keys(d.prelData).forEach(k=>localStorage.setItem('siebn-prel-'+k,JSON.stringify(d.prelData[k])));}
      if(d.crmData){Object.keys(d.crmData).forEach(k=>localStorage.setItem('siebn-crm-'+k,JSON.stringify(d.crmData[k])));}
      if(d.auditData){Object.keys(d.auditData).forEach(k=>localStorage.setItem('siebn-audit-'+k,JSON.stringify(d.auditData[k])));}
      if(d.crm){Object.keys(d.crm).forEach(k=>localStorage.setItem('siebn-crm-'+k,JSON.stringify(d.crm[k])));}
      save(); renderVehicules(); renderClients(); renderProspects(); renderContrats(); renderDevis(); updateStats();
      toast(`✅ ${vehicules.length} véhicules · ${contrats.length} contrats · ${clients.length} clients importés`);
    }catch(err){
      const detail = err && err.message ? err.message : 'Erreur inconnue';
      toast('❌ Import échoué — '+detail,'error');
      alert('❌ Erreur lors de l\'import :\n\n' + detail + '\n\nVérifiez que le fichier est bien un export SIEBN.');
    }
  };
  r.readAsText(file); e.target.value='';
}



// ========== SCORING CLIENT /20 ==========

function calcRetardClient(clientId) {
  // Sum all unpaid amounts from prelevement history for this client
  let total = 0;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith('siebn-prel-')) continue;
    const data=JSON.parse(localStorage.getItem(k)||'[]');
    data.filter(p=>p.clientId===clientId).forEach(p=>{
      const regle=montantRegle(p);
      const diff=p.loyer-regle;
      if(diff>0) total+=diff;
    });
  }
  return total;
}
function refreshRetardAuto(clientId) {
  const el = document.getElementById('li-retard-auto');
  if(!el) return;
  if(!clientId){ el.textContent='— aucun client sélectionné'; el.style.color='var(--muted)'; return; }
  const montant = calcRetardClient(clientId);
  if(montant>0){
    el.innerHTML = `<span style="color:var(--danger);font-weight:700;">${montant.toLocaleString('fr-FR')} €</span> <span style="font-size:11px;color:var(--muted);">d'impayés détectés dans les prélèvements</span>`;
  } else {
    el.innerHTML = `<span style="color:var(--success);font-weight:700;">✓ Aucun impayé</span> <span style="font-size:11px;color:var(--muted);">dans les prélèvements</span>`;
  }
}

function calcScoreClient(clientId) {
  // Gather all prelevement months
  let total=0, rejets=0, virOk=0;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith('siebn-prel-')) continue;
    const data=JSON.parse(localStorage.getItem(k)||'[]');
    data.filter(p=>p.clientId===clientId).forEach(p=>{
      total++;
      if(p.rejet) rejets++;
      const mv=montantRegle(p);
      if(mv>=p.loyer) virOk++;
    });
  }
  if(total===0) return {score:null, total:0, rejets:0, virOk:0};
  // Score: start at 20, -3 per rejet, +0 per ok, floor 0
  const score = Math.max(0, Math.min(20, Math.round(20 - (rejets/total)*20)));
  return {score, total, rejets, virOk};
}
function scoreColor(s) {
  if(s===null) return 'var(--muted)';
  if(s>=16) return 'var(--success)';
  if(s>=10) return 'var(--warn)';
  return 'var(--danger)';
}
function scoreBadge(s) {
  if(s===null) return '<span style="color:var(--muted);font-size:11px;">— pas de données</span>';
  const col=scoreColor(s);
  return `<span style="font-family:var(--sans);font-weight:800;font-size:15px;color:${col}">${s}/20</span>`;
}


// ========== EXPORT IMPAYÉS ==========
function exportImpayes(clientId) {
  const cli = clients.find(x=>x.id===clientId);
  if(!cli) return;
  const lignes = [];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith('siebn-prel-')) continue;
    const mois = k.replace('siebn-prel-','');
    const data=JSON.parse(localStorage.getItem(k)||'[]');
    data.filter(p=>p.clientId===clientId&&p.rejet&&montantRegle(p)<p.loyer).forEach(p=>{
      const ct=contrats.find(x=>x.id===p.contratId);
      const mv=montantRegle(p);
      lignes.push({mois, contrat:ct?ct.numero:'—', loyer:p.loyer, regle:mv, impaye:p.loyer-mv, rejetDate:p.rejetDate||'—'});
    });
  }
  if(!lignes.length){toast('Aucun impayé pour ce client','info');return;}
  const total=lignes.reduce((s,l)=>s+l.impaye,0);
  const date=new Date().toLocaleDateString('fr-FR');
  let html=`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
  <style>
    body{font-family:Arial,sans-serif;padding:40px;color:#111;}
    h1{font-size:20px;margin-bottom:4px;}
    .sub{color:#666;font-size:13px;margin-bottom:30px;}
    table{width:100%;border-collapse:collapse;font-size:13px;}
    th{background:#f0f2f5;padding:8px 12px;text-align:left;border-bottom:2px solid #d4d8e0;font-weight:700;}
    td{padding:8px 12px;border-bottom:1px solid #e5e7eb;}
    .total-row td{font-weight:800;background:#fff7ed;font-size:14px;}
    .danger{color:#dc2626;font-weight:700;}
    .footer{margin-top:30px;font-size:11px;color:#999;}
  </style>
</head><body>
  <h1>Relevé d'impayés — ${cli.prenom} ${cli.nom}</h1>
  <div class="sub">${cli.societe||''} · Édité le ${date} · Document SIEBN</div>
  <table>
    <thead><tr><th>Mois</th><th>N° Contrat</th><th>Loyer TTC</th><th>Réglé</th><th>Impayé</th><th>Date rejet</th></tr></thead>
    <tbody>
      ${lignes.map(l=>`<tr>
        <td>${moisLabel(l.mois)}</td>
        <td>${l.contrat}</td>
        <td>${l.loyer.toLocaleString('fr-FR')} €</td>
        <td>${l.regle?l.regle.toLocaleString('fr-FR')+' €':'—'}</td>
        <td class="danger">${l.impaye.toLocaleString('fr-FR')} €</td>
        <td>${l.rejetDate}</td>
      </tr>`).join('')}
    </tbody>
    <tfoot><tr class="total-row"><td colspan="4">TOTAL IMPAYÉS</td><td class="danger">${total.toLocaleString('fr-FR')} €</td><td></td></tr></tfoot>
  </table>
  <div class="footer">SIEBN — Document généré automatiquement à partir du suivi des prélèvements</div>
  </body></html>`;
  const w=window.open('','_blank');
  w.document.write(html);
  w.document.close();
  setTimeout(()=>w.print(),500);
}





// ========== COMPTES BANCAIRES SIEBN ==========
const SIEBN_COMPTES = {
  ca: {
    banque: 'Crédit Agricole Nord de France — Agence de Loos',
    iban: 'FR76 1670 6050 9154 0129 8475 054',
    bic: 'AGRIFRPP867',
    titulaire: 'S.A.S. SIEBN'
  },
  cic: {
    banque: 'CIC Seclin',
    iban: 'FR76 3002 7170 1400 0211 5660 251',
    bic: 'CMCIFRPP',
    titulaire: 'SIEBN'
  }
};

function mandatSEPAHtml(ct, cl, v) {
  const compte = SIEBN_COMPTES[ct.compte||'ca'];
  const loyerTTC = Math.round(parseFloat(ct.loyer||0)*(1+(parseFloat(ct.tva||20)/100))*100)/100;
  const dateEdition = new Date().toLocaleDateString('fr-FR');
  const rum = 'RUM-' + (ct.numero||'XXX') + '-' + (cl.siret||'').replace(/\s/g,'').slice(-6);

  return `
  <!-- PAGE 3 - MANDAT SEPA -->
  <div class="page2">
  <div class="logo-area">
    <div>
      <div class="logo-text">SIEBN</div>
      <div class="logo-sub">LOCATION · VENTE · RACHAT DE VÉHICULES</div>
    </div>
    <div class="adresse-siebn">
      128 Rue de la Boétie - 75008 PARIS<br>
      Siret : 912 329 448 - TVA : FR78 912 329 448
    </div>
  </div>

  <div style="border:1.5px solid #1E3A5F;border-radius:4px;overflow:hidden;margin-top:2mm;">
    <div style="background:#1E3A5F;color:#fff;padding:2.5mm 4mm;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:11pt;font-weight:900;letter-spacing:1px;">MANDAT DE PRÉLÈVEMENT SEPA</div>
        <div style="font-size:7pt;opacity:0.8;margin-top:0.5mm;">En signant ce formulaire, vous autorisez SIEBN à envoyer des instructions à votre banque pour débiter votre compte</div>
      </div>
      <div style="text-align:right;font-size:7pt;opacity:0.8;">
        <div>Type : Récurrent</div>
        <div>RUM :</div>
        <div style="font-weight:800;font-size:9pt;color:#fff;">${rum}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0;">
      <div style="padding:2.5mm 3.5mm;border-right:1px solid #ddd;border-bottom:1px solid #ddd;">
        <div style="font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;text-transform:uppercase;">Créancier (bénéficiaire)</div>
        <table style="width:100%;font-size:7.5pt;border-collapse:collapse;">
          <tr><td style="color:#666;padding:0.5mm 0;width:42%;">Nom</td><td style="font-weight:700;">SIEBN</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">Adresse</td><td>128 Rue de la Boétie, 75008 Paris</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">ICS</td><td style="font-weight:700;font-family:monospace;">FR72ZZZ912329448</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">IBAN</td><td style="font-weight:700;font-family:monospace;font-size:7pt;">${compte.iban}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">BIC</td><td style="font-weight:700;font-family:monospace;">${compte.bic}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">Banque</td><td>${compte.banque}</td></tr>
        </table>
      </div>
      <div style="padding:2.5mm 3.5mm;border-bottom:1px solid #ddd;">
        <div style="font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;text-transform:uppercase;">Débiteur (locataire)</div>
        <table style="width:100%;font-size:7.5pt;border-collapse:collapse;">
          <tr><td style="color:#666;padding:0.5mm 0;width:42%;">Nom / Raison sociale</td><td style="font-weight:700;">${ct.titulaireLoc||cl.prenom+' '+cl.nom}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">Adresse</td><td>${cl.adresse||'-'}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">IBAN</td><td style="font-weight:700;font-family:monospace;font-size:7pt;">${ct.ibanLoc||'_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _'}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">BIC</td><td style="font-weight:700;font-family:monospace;">${ct.bicLoc||'_ _ _ _ _ _ _'}</td></tr>
          <tr><td style="color:#666;padding:0.5mm 0;">Banque</td><td>${ct.banqueLoc||'-'}</td></tr>
        </table>
      </div>
    </div>

    <div style="padding:2.5mm 3.5mm;border-bottom:1px solid #ddd;background:#f8fafc;">
      <div style="font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;text-transform:uppercase;">Détails du prélèvement</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;font-size:7.5pt;">
        <div><div style="color:#666;font-size:6.5pt;">Contrat N°</div><div style="font-weight:700;">${ct.numero||'-'}</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Véhicule</div><div style="font-weight:700;">${v.marque||''} ${v.modele||''}</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Montant mensuel TTC</div><div style="font-weight:800;color:#1E3A5F;font-size:10pt;">${loyerTTC.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Jour de prélèvement</div><div style="font-weight:700;">Le 5 de chaque mois</div></div>
        <div><div style="color:#666;font-size:6.5pt;">1ère échéance</div><div style="font-weight:700;">${ct.debut?new Date(ct.debut).toLocaleDateString('fr-FR'):'-'}</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Dernière échéance</div><div style="font-weight:700;">${ct.fin?new Date(ct.fin).toLocaleDateString('fr-FR'):'-'}</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Durée</div><div style="font-weight:700;">${ct.duree||'-'} mois</div></div>
        <div><div style="color:#666;font-size:6.5pt;">Type mandat</div><div style="font-weight:700;">Récurrent</div></div>
      </div>
    </div>

    <div style="padding:2.5mm 3.5mm;font-size:7pt;color:#555;line-height:1.5;border-bottom:1px solid #ddd;">
      En signant ce formulaire de mandat, vous autorisez <strong>SIEBN</strong> à envoyer des instructions à votre banque pour débiter votre compte, et votre banque à débiter votre compte conformément aux instructions de SIEBN. Vous bénéficiez du droit d'être remboursé par votre banque selon les conditions décrites dans la convention que vous avez passée avec elle. Une demande de remboursement doit être présentée dans les 8 semaines suivant la date de débit. Vos droits sont expliqués dans un document disponible auprès de votre banque.
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0;">
      <div style="padding:2.5mm 3.5mm;border-right:1px solid #ddd;">
        <div style="font-size:7.5pt;font-weight:700;color:#1E3A5F;margin-bottom:0.5mm;">Le Créancier - SIEBN</div>
        <div style="font-size:7pt;color:#666;">Date : ${dateEdition}</div>
        <div style="height:16mm;border-bottom:1px dashed #ccc;margin-top:1.5mm;display:flex;align-items:center;"><img src="data:image/png;base64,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" style="height:14mm;max-width:50mm;object-fit:contain;display:block;margin-top:1mm;"></div>
        <div style="font-size:6.5pt;color:#888;margin-top:1mm;">Signature et cachet</div>
      </div>
      <div style="padding:2.5mm 3.5mm;">
        <div style="font-size:7.5pt;font-weight:700;color:#1E3A5F;margin-bottom:0.5mm;">Le Débiteur - ${cl.prenom||''} ${cl.nom||''}</div>
        <div style="font-size:7pt;color:#666;">Date :</div>
        <div style="height:16mm;border-bottom:1px dashed #ccc;margin-top:1.5mm;"></div>
        <div style="font-size:6.5pt;color:#888;margin-top:1mm;">Signature précédée de la mention "Lu et approuvé"</div>
      </div>
    </div>
  </div>

  <div style="margin-top:2mm;font-size:6.5pt;color:#999;text-align:center;">
    Mandat SEPA - ICS : FR72ZZZ912329448 - RUM : ${rum}
  </div>
  </div>`;
}

// ========== GÉNÉRATION CONTRAT PDF ==========
function initDossierComplet(contratId) {
  const panel = document.getElementById('panel-dossier');
  const btn   = document.getElementById('btn-dossier-complet');
  if (!panel || !btn) return;

  btn.onclick = (e) => { e.stopPropagation(); panel.classList.toggle('hidden'); };
  document.getElementById('btn-dossier-annuler').onclick = () => panel.classList.add('hidden');

  document.getElementById('btn-dossier-imprimer').onclick = () => {
    panel.classList.add('hidden');
    const avecContrat = document.getElementById('chk-contrat').checked;
    const avecPV      = document.getElementById('chk-pv').checked;
    if (!avecContrat && !avecPV) { toast('Sélectionnez au moins un document', 'error'); return; }

    const ct = contrats.find(x => x.id === contratId) || {};
    const cl = clients.find(x => x.id === ct.client) || {};
    const v  = vehicules.find(x => x.id === ct.vehicule) || {};
    const titre = `Dossier — Contrat N° ${ct.numero||'—'} · ${(cl.prenom||'')+' '+(cl.nom||'')} · ${(v.marque||'')+' '+(v.modele||'')}`;

    let htmlContrat = avecContrat ? buildContratHTML(contratId) : null;
    let htmlPV      = avecPV      ? buildPVLivraisonHTML(contratId) : null;
    let base = htmlContrat || htmlPV;

    if (htmlContrat && htmlPV) {
      let bodyPV = (htmlPV.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [])[1] || '';
      bodyPV = bodyPV.replace(/<div[^>]*id="preview-bar"[\s\S]*?<\/div>/i, '').trim();
      base = htmlContrat.replace('</body>', '<div style="page-break-before:always;">' + bodyPV + '</div>\n</body>');
    }

    const previewBar = `<div id="preview-bar" style="position:fixed;bottom:0;left:0;right:0;background:#1E3A5F;padding:10px 20px;display:flex;flex-direction:column;align-items:flex-end;z-index:9999;box-shadow:0 -2px 12px rgba(0,0,0,0.3);"><div style="display:flex;align-items:center;justify-content:space-between;width:100%;"><div style="color:#fff;font-size:13px;font-weight:600;">📦 ${titre}</div><div style="display:flex;gap:10px;"><button onclick="window.print()" style="background:#fff;color:#1E3A5F;border:none;padding:8px 20px;border-radius:6px;font-weight:700;font-size:13px;cursor:pointer;">🖨️ Imprimer</button><button onclick="window.close()" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,0.4);padding:8px 16px;border-radius:6px;font-size:13px;cursor:pointer;">✕ Fermer</button></div></div><div style="color:rgba(255,255,255,0.7);font-size:11px;margin-top:4px;">💡 Pour enregistrer en PDF : Imprimer → Destination → <strong style="color:#fff;">Enregistrer en PDF</strong></div></div><div style="height:70px;"></div>`;

    base = base.replace(/<div id="preview-bar"[\s\S]*?<\/div>\s*(<div style="height:\d+px[^"]*"><\/div>)?/i, '');
    base = base.replace('</body>', previewBar + '\n</body>');
    base = base.replace(/<title>[^<]*<\/title>/, `<title>${titre}</title>`);

    closeModal('modal-detail');
    const win = window.open('', '_blank');
    win.document.write(base);
    win.document.close();
  };
}

function buildContratHTML(contratId) {
  const ct = contrats.find(x=>x.id===contratId);
  if(!ct){toast('Contrat introuvable','error');return;}
  const v  = vehicules.find(x=>x.id===ct.vehicule)||{};
  const cl = clients.find(x=>x.id===ct.client)||{};
  const tva = parseFloat(ct.tva)||20;
  const loyerHT = parseFloat(ct.loyer)||0;
  const geoloc  = parseFloat(ct.geoloc)||0;
  const apport  = parseFloat(ct.apport)||0;
  const apportDate = ct.apportDate || ct.debut || '';
  const versements = ct.versements||[];
  const fraisGreffe = parseFloat(ct.fraisGreffe)||0;
  const fraisGreffeOffert = ct.fraisGreffeOffert||false;
  const fraisGreffeFacture = fraisGreffeOffert ? 0 : fraisGreffe;
  const prorata = parseFloat(ct.prorata)||0;
  const prorataDate = ct.prorataDate||'';
  const livraison = ct.livraison||'';
  const kmSuppHT  = parseFloat(ct.kmsupp)||0.25;
  const kmSuppTTC = Math.round(kmSuppHT*(1+tva/100)*1000)/1000;
  const typeContrat = ct.type||'LLD';

  // Durée : depuis champ durée, ou calculée depuis dates
  const duree = (()=>{
    if(ct.duree) return parseInt(ct.duree);
    if(ct.debut&&ct.fin){
      const d1=new Date(ct.debut),d2=new Date(ct.fin);
      return Math.round((d2-d1)/(1000*60*60*24*30.4375));
    }
    return 24;
  })();

  // Km : depuis kmAnnuel ou kmTotal, calcul dans les deux sens
  const kmAnnuel = (()=>{
    if(ct.kmAnnuel) return parseInt(ct.kmAnnuel);
    if(ct.kmTotal && duree) return Math.round(parseInt(ct.kmTotal)/duree*12);
    return 0;
  })();
  const kmTotal = (()=>{
    if(ct.kmTotal) return parseInt(ct.kmTotal);
    if(kmAnnuel && duree) return Math.round(kmAnnuel*duree/12);
    return 0;
  })();
  const kmMois = kmAnnuel>0 ? Math.round(kmAnnuel/12) : (kmTotal&&duree ? Math.round(kmTotal/duree) : 0);

  const dateDepart = ct.debut?new Date(ct.debut).toLocaleDateString('fr-FR',{weekday:'long',year:'numeric',month:'long',day:'numeric'}):'';
  const dateRetour = ct.fin?new Date(ct.fin).toLocaleDateString('fr-FR',{weekday:'long',year:'numeric',month:'long',day:'numeric'}):'';
  const dateEdition = new Date().toLocaleDateString('fr-FR');

  // Build échéancier
  // Versements d'apport (hors loyers)
  const lignesApport = [];
  if(apport>0){
    if(versements.length>0){
      versements.forEach((v,i)=>{
        const mt=parseFloat(v.montant)||0;
        const autHT=i===0?fraisGreffeFacture:0;
        const tvaAmt=Math.round((mt+autHT)*tva/100*100)/100;
        const ttc=Math.round((mt+autHT+tvaAmt)*100)/100;
        lignesApport.push({num:`V${i+1}${v.note?' — '+v.note:''}`, dateFacture:v.date||apportDate, datePrel:v.date||apportDate, loyerHT:mt, autresHT:autHT, tva:tvaAmt, ttc});
      });
    } else {
      lignesApport.push({num:'Apport', dateFacture:apportDate, datePrel:apportDate, loyerHT:apport, autresHT:fraisGreffeFacture, tva:Math.round((apport+fraisGreffeFacture)*tva/100*100)/100, ttc:Math.round(( apport+fraisGreffeFacture)*(1+tva/100)*100)/100});
    }
  }
  if(prorata>0){
    const livrLabel = livraison ? ' — livraison le '+new Date(livraison).toLocaleDateString('fr-FR') : '';
    lignesApport.push({num:'Prorata'+livrLabel, dateFacture:prorataDate, datePrel:prorataDate, loyerHT:prorata, autresHT:0, tva:Math.round(prorata*tva/100*100)/100, ttc:Math.round(prorata*(1+tva/100)*100)/100});
  }

  // Loyers mensuels
  // Géoloc (saisie HT)
  const geolocHT     = parseFloat(ct.geoloc)||0;
  const geolocRemise = parseFloat(ct.geolocRemise)||0;
  const geolocNetHT  = Math.round(geolocHT*(1-geolocRemise/100)*100)/100;
  const geolocNetTTC = Math.round(geolocNetHT*(1+tva/100)*100)/100;
  const geolocTTC    = Math.round(geolocHT*(1+tva/100)*100)/100;

  // Options mensuelles
  const optNet = (ht, offert, remise) => offert ? 0 : Math.round(ht*(1-(parseFloat(remise)||0)/100)*100)/100;
  const optAchatHT     = parseFloat(ct.optAchatHT)||0;
  const optEntretienHT = parseFloat(ct.optEntretienHT)||0;
  const optPneusHT     = parseFloat(ct.optPneusHT)||0;
  const optAssurHT     = parseFloat(ct.optAssurHT)||0;
  const optAtrHT       = parseFloat(ct.optAtrHT)||0;
  const optAchatNet    = optNet(optAchatHT,    ct.optAchatOffert,    ct.optAchatRemise);
  const optEntretienNet= optNet(optEntretienHT, ct.optEntretienOffert, ct.optEntretienRemise);
  const optPneusNet    = optNet(optPneusHT,    ct.optPneusOffert,    ct.optPneusRemise);
  const optAssurNet    = optNet(optAssurHT,    ct.optAssurOffert,    ct.optAssurRemise);
  const optAtrNet      = optNet(optAtrHT,      ct.optAtrOffert,      ct.optAtrRemise);
  // Total options mensuelles HT (sans VR qui est en fin de contrat)
  const optionsTotHT   = geolocHT + optEntretienNet + optPneusNet + optAssurNet + optAtrNet;

  const echeancier = [];
  if(ct.debut){
    let d = new Date(ct.debut);
    d.setDate(1);
    for(let i=1;i<=duree;i++){
      const dateF = new Date(d);
      const dateP = new Date(d);
      dateP.setDate(5);
      const optsHT   = optionsTotHT;
      const totalHT  = loyerHT + optsHT;
      const tvaAmt   = Math.round(totalHT * tva/100 * 100) / 100;
      const ttc      = Math.round((totalHT + tvaAmt) * 100) / 100;
      echeancier.push({num:i, dateFacture:dateF.toLocaleDateString('fr-FR'), datePrel:dateP.toLocaleDateString('fr-FR'), loyerHT, optsHT, tva:tvaAmt, ttc});
      d.setMonth(d.getMonth()+1);
    }
    // Ligne VR en fin de contrat (LOA uniquement ou si renseignée)
    if(optAchatNet>0 || optAchatHT>0) {
      const vrHT  = optAchatNet;
      const vrTVA = Math.round(vrHT*tva/100*100)/100;
      const vrTTC = Math.round((vrHT+vrTVA)*100)/100;
      const lastDate = new Date(d); lastDate.setMonth(lastDate.getMonth()-1);
      echeancier.push({num:'VR', dateFacture:lastDate.toLocaleDateString('fr-FR'), datePrel:lastDate.toLocaleDateString('fr-FR'), loyerHT:vrHT, optsHT:0, tva:vrTVA, ttc:vrTTC, isVR:true});
    }
  }

  // Generate HTML for printing
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title></title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  * { box-sizing: border-box; font-family: Arial, sans-serif; }
  body { font-size: 8pt; color: #111; }
  .logo-area { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4mm; }
  .logo-text { font-size:18pt; font-weight:900; color:#1E3A5F; letter-spacing:-1px; }
  .logo-sub { font-size:6.5pt; color:#666; margin-top:1mm; }
  .adresse-siebn { text-align:right; font-size:7.5pt; line-height:1.5; color:#444; }
  .titre-contrat { background:#1E3A5F; color:#fff; font-size:9pt; font-weight:700; padding:2mm 4mm; display:flex; justify-content:space-between; margin-bottom:3mm; }
  .blocs { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:3mm; }
  .bloc { border:1px solid #ccc; padding:2mm 3mm; }
  .bloc-title { font-weight:800; font-size:7.5pt; color:#1E3A5F; border-bottom:1px solid #ddd; padding-bottom:1mm; margin-bottom:1.5mm; }
  .bloc p { margin:0.3mm 0; font-size:8pt; }
  .section-grid { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:3mm; }
  .conducteur { border:1px solid #ccc; padding:2mm 3mm; }
  .tarif { border:1px solid #ccc; padding:2mm 3mm; }
  table { width:100%; border-collapse:collapse; font-size:7.5pt; }
  th { background:#2E5B8E; color:#fff; padding:1.5mm 2.5mm; text-align:left; font-size:7.5pt; }
  td { padding:1mm 2.5mm; border-bottom:1px solid #eee; }
  .tr-header th { background:#E8EEF5; color:#1E3A5F; }
  .label { color:#666; font-weight:600; }
  .val { font-weight:700; }
  .section-title { background:#E8EEF5; color:#1E3A5F; font-weight:800; font-size:8pt; padding:1.5mm 3mm; margin:2mm 0 1.5mm; }
  .sign-row { display:grid; grid-template-columns:1fr 1fr; gap:6mm; margin-top:4mm; }
  .sign-box { border:1px solid #ccc; padding:2mm 3mm; min-height:14mm; }
  .sign-title { font-weight:700; font-size:8pt; margin-bottom:1mm; }
  .sign-sub { font-size:7pt; color:#666; }
  .tarif-table { width:100%; border-collapse:collapse; font-size:8pt; margin-bottom:2mm; }
  .tarif-table td { padding:1.5mm 2.5mm; border-bottom:1px solid #f0f0f0; }
  .tarif-table .col-label { color:#444; }
  .tarif-table .col-ht { text-align:right; font-weight:600; width:80px; }
  .tarif-table .col-ttc { text-align:right; font-weight:700; color:#1E3A5F; width:85px; }
  .tarif-table .col-header { text-align:right; font-size:7pt; color:#888; font-weight:600; }
  .tarif-table tr.section-head td { background:#f0f4f8; font-weight:800; color:#1E3A5F; font-size:7.5pt; padding:1mm 2.5mm; }
  .conditions { font-size:6.5pt; color:#666; line-height:1.5; margin-top:2mm; border-top:1px solid #eee; padding-top:1.5mm; }
  .page2 { page-break-before: always; }
  .ech-header { background:#1E3A5F; color:#fff; font-weight:700; padding:2mm 4mm; display:flex; justify-content:space-between; margin-bottom:3mm; }
  .mention { font-size:7pt; color:#555; line-height:1.6; margin-bottom:3mm; }
  .mention em { color:#1E3A5F; font-style:normal; font-weight:700; }
  .ech-table { width:100%; border-collapse:collapse; font-size:6.5pt; }
  .ech-table th { background:#2E5B8E; color:#fff; font-size:6.5pt; padding:1mm 1.5mm; text-align:left; }
  .ech-table td { font-size:6.5pt; padding:0.35mm 1.5mm; border-bottom:1px solid #f0f0f0; }
  .ech-table tr:nth-child(even) td { background:#f7f9fc; }
  .ech-table .row-apport td, .ech-table .row-prorata td { background:#FFF8E7; font-style:italic; }
  .total-col { text-align:right; }
  .bold { font-weight:700; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html { -webkit-print-color-adjust: exact; }
    #preview-bar { display: none !important; }
  }
  @page { orphans: 0; widows: 0; margin-bottom: 13mm; }
  @page { @bottom-right { content: counter(page); font-size: 8pt; color: #999; font-family: Arial, sans-serif; } }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class="logo-area">
  <div>
    <div class="logo-text">SIEBN</div>
    <div class="logo-sub">LOCATION · VENTE · RACHAT DE VÉHICULES<br>VU · VL · PL · MOTO · MINIPELLE</div>
  </div>
  <div class="adresse-siebn">
    128 Rue de la Boétie<br>75008 PARIS<br>Tel: 09 85 40 15 15<br>
    Capital : 10 000 € - Siret : 912 329 448<br>TVA : FR78 912 329 448
  </div>
</div>

<div class="titre-contrat">
  <span>CONTRAT DE ${typeContrat==='LOA'?'LOCATION AVEC OPTION D\'ACHAT':'LOCATION LONGUE DURÉE'} N° ${ct.numero||'-'}</span>
  <span>Date le ${dateEdition}</span>
</div>

<div class="blocs">
  <div class="bloc">
    <div class="bloc-title">BAILLEUR SIEBN</div>
    <p><strong>Franck CHARLES DONATIEN</strong></p>
    <p>franck@siebn.fr - 07 49 58 53 90</p>
    <p>Horaire Lun-Ven 9h30–18h00</p>
  </div>
  <div class="bloc">
    <div class="bloc-title">LOCATAIRE</div>
    <p><strong>${cl.civilite||'Monsieur/Madame'} ${cl.prenom||''} ${cl.nom||''}</strong></p>
    <p>${cl.adresse||'—'}</p>
    <p>Siret : ${cl.siret||'—'}</p>
    <p>${cl.tel||'—'} - ${cl.email||'—'}</p>
  </div>
</div>

<div class="section-grid">
  <div class="conducteur">
    <div class="section-title">CONDUCTEUR PRINCIPAL</div>
    <table>
      <tr><td class="label">Nom / Prénom</td><td class="val">${ct.cprenom||cl.prenom||''} ${ct.cnom||cl.nom||''}</td></tr>
      <tr><td class="label">Téléphone</td><td>${ct.ctel||cl.tel||'—'}</td></tr>
      <tr><td class="label">Né à</td><td>${ct.cville||'—'} le ${ct.cdatenais||'—'}</td></tr>
      <tr><td class="label">N° de permis</td><td>${ct.cpermis||'—'} - délivré le ${ct.cdatepermis||'—'}</td></tr>
    </table>
    <div style="margin-top:3mm;">
      <div class="section-title">MODALITÉS</div>
      <table>
        <tr><td class="label">Date de départ</td><td class="val">${dateDepart} à 15h30</td></tr>
        <tr><td class="label">Retour prévu</td><td>${dateRetour} à 15h30</td></tr>
        <tr><td class="label">Type</td><td>${typeContrat}</td></tr>
        <tr><td class="label">Durée</td><td class="val">${duree} mois</td></tr>
        <tr><td class="label">Km inclus</td><td class="val">${kmTotal.toLocaleString('fr-FR')} km total / ${kmAnnuel.toLocaleString('fr-FR')} km/an / ${kmMois.toLocaleString('fr-FR')} km/mois</td></tr>
        <tr><td class="label">Km supp.</td><td>${kmSuppHT.toFixed(3)} € HT/km — ${kmSuppTTC.toFixed(3)} € TTC/km</td></tr>
        <tr><td class="label">Véhicule</td><td class="val">${v.marque||''} ${v.modele||''} ${v.finition||''}</td></tr>
        <tr><td class="label">Immatriculation</td><td class="val">${v.immat||'—'}</td></tr>
        <tr><td class="label">Teinte</td><td>${v.couleur||v.teinte||'—'}</td></tr>
        <tr><td class="label">Km de départ</td><td>${ct.kmdepart||'—'}</td></tr>
      </table>
    </div>
  </div>

  <div class="tarif">
    <div class="section-title">TARIFICATION</div>
    <table class="tarif-table">
      <tr><td class="col-label"></td><td class="col-header col-ht">HT</td><td class="col-header col-ttc">TTC</td></tr>
      ${apport>0?`<tr><td class="col-label"><strong>Apport convenu${versements.length>1?' ('+versements.length+' versements)':''}</strong></td><td class="col-ht"><strong>${apport.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td><td class="col-ttc"><strong>${(Math.round(apport*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td></tr>${versements.map((v,i)=>`<tr style="font-size:7pt;color:#666;"><td style="padding-left:8mm;">Versement ${i+1}${v.date?' — '+new Date(v.date).toLocaleDateString('fr-FR'):''}${v.note?' ('+v.note+')':''}</td><td class="col-ht">${(parseFloat(v.montant)||0).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td><td class="col-ttc">${(Math.round((parseFloat(v.montant)||0)*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td></tr>`).join('')}`:''}
      <tr><td class="col-label"><strong>Forfait Mensuel</strong></td><td class="col-ht"><strong>${loyerHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td><td class="col-ttc"><strong>${(Math.round(loyerHT*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td></tr>
      ${fraisGreffe>0?`<tr><td class="col-label">Frais Insc. Greffe${fraisGreffeOffert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>':''}</td><td class="col-ht">${fraisGreffeOffert?`<span style="text-decoration:line-through;color:#aaa;">${fraisGreffe.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</span> 0,00 €`:fraisGreffe.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €'}</td><td class="col-ttc">${fraisGreffeOffert?'0,00 €':(Math.round(fraisGreffe*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})+' €'}</td></tr>`:''}
      ${prorata>0?`<tr><td class="col-label">Prorata${livraison?' — livraison le '+new Date(livraison).toLocaleDateString('fr-FR'):''}</td><td class="col-ht">${prorata.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td><td class="col-ttc">${(Math.round(prorata*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td></tr>`:''}
      <tr><td colspan="3" style="padding:1mm 3mm;font-size:7.5pt;text-align:right;color:#888;">TVA ${tva}%</td></tr>
      <tr class="section-head"><td colspan="3">Options mensuelles</td></tr>
      ${(()=>{
        // Géoloc obligatoire
        const geolocBadge = geolocRemise>0 ? ` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${geolocRemise}%</span>` : '';
        const geolocRow = geolocTTC>0 ? `<tr><td class="col-label">📡 Géoloc antivol /mois <span style="background:#c0392b;color:#fff;font-size:6pt;padding:1px 3px;border-radius:2px;">OBLIGATOIRE</span>${geolocBadge}</td><td class="col-ht">${geolocNetHT.toFixed(2)} €</td><td class="col-ttc">${geolocNetTTC.toFixed(2)} €</td></tr>` : '';
        // Options mensuelles
        const optsM=[
          {ht:optEntretienHT,net:optEntretienNet,offert:ct.optEntretienOffert,remise:ct.optEntretienRemise,label:'Entretien /mois'},
          {ht:optPneusHT,    net:optPneusNet,    offert:ct.optPneusOffert,    remise:ct.optPneusRemise,    label:'Pneus /mois'},
          {ht:optAssurHT,    net:optAssurNet,    offert:ct.optAssurOffert,    remise:ct.optAssurRemise,    label:'Assurance perte financière /mois'},
          {ht:optAtrHT,      net:optAtrNet,      offert:ct.optAtrOffert,      remise:ct.optAtrRemise,      label:'Assurance tous risques /mois'},
        ];
        const optRows = optsM.filter(o=>o.ht>0).map(o=>{
          const rem=parseFloat(o.remise)||0;
          const ttcNet=Math.round(o.net*(1+tva/100)*100)/100;
          const badge=o.offert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>'
            :rem>0?` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${rem}%</span>`:'';
          const htCell=(o.offert||rem>0)?`<span style="text-decoration:line-through;color:#aaa;">${o.ht.toFixed(2)} €</span> ${o.net.toFixed(2)} €`:`${o.ht.toFixed(2)} €`;
          return `<tr><td class="col-label">${o.label}${badge}</td><td class="col-ht">${htCell}</td><td class="col-ttc">${o.offert?'0,00 €':ttcNet.toFixed(2)+' €'}</td></tr>`;
        }).join('');
        if(!geolocRow && !optRows) return `<tr><td colspan="3" style="color:#aaa;font-style:italic;font-size:7pt;padding:2mm 3mm;">Aucune option mensuelle</td></tr>`;
        return geolocRow + optRows;
      })()}
      ${optAchatHT>0?`
      <tr class="section-head"><td colspan="3">Option d'achat — Valeur Résiduelle (fin de contrat)</td></tr>
      <tr><td class="col-label">🏁 Option d'achat VR${(()=>{const rem=parseFloat(ct.optAchatRemise)||0; return ct.optAchatOffert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>':rem>0?` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${rem}%</span>`:''})()}</td><td class="col-ht">${(()=>{const rem=parseFloat(ct.optAchatRemise)||0;return (ct.optAchatOffert||rem>0)?`<span style="text-decoration:line-through;color:#aaa;">${optAchatHT.toFixed(2)} €</span> ${optAchatNet.toFixed(2)} €`:optAchatHT.toFixed(2)+' €'})()}</td><td class="col-ttc">${ct.optAchatOffert?'0,00 €':Math.round(optAchatNet*(1+tva/100)*100/100).toFixed(2)+' €'}</td></tr>
      `:''}
      ${v.franchise?`<tr><td class="col-label">Franchise</td><td class="col-ht" colspan="2">${v.franchise}</td></tr>`:''}
    </table>
    <div style="padding:2mm;background:#E8F5E9;border-radius:3px;text-align:center;font-size:8.5pt;color:#1E3A5F;font-weight:700;">
      Prélèvement des loyers le 5 du mois
    </div>
  </div>
</div>

<div class="section-title">CONDITIONS TARIFAIRES DES ACTES DE GESTION</div>
<table>
  <thead><tr><th>Prestations</th><th style="text-align:right;width:80px;">Tarif TTC</th><th style="width:100px;">Détails</th></tr></thead>
  <tbody>
    <tr><td>Frais de Gestion des amendes (stationnement, péages et vitesse)</td><td style="text-align:right;">22,00 €</td><td>par amende</td></tr>
    <tr><td>Frais d'impayés / rejet de prélèvement</td><td style="text-align:right;">25,00 €</td><td>par impayé</td></tr>
    <tr><td>Transfert d'un contrat sur une autre entité</td><td style="text-align:right;">120,00 €</td><td>par contrat</td></tr>
    <tr><td>Changement de domiciliation bancaire</td><td style="text-align:right;">20,00 €</td><td>par contrat</td></tr>
    <tr><td>Frais de récupération suite à résiliation (sauf restitution par le loc.)</td><td style="text-align:right;">450,00 €</td><td>par matériel</td></tr>
    <tr><td>Frais de nettoyage suite à restitution (poil de chien ou odeur)</td><td style="text-align:right;">190,00 €</td><td>par matériel</td></tr>
  </tbody>
</table>
<div class="conditions">
  Ces conditions peuvent être modifiées à tout moment sans préavis. Les frais en vigueur au moment de l'intervention feront l'objet d'une facturation spécifique et seront prélevés sur votre compte bancaire.<br>
  Vous pouvez vous procurer nos tarifs par tout moyen à votre convenance auprès de notre Service Client : <strong>contact@siebn.fr</strong>
</div>

<div class="sign-row">
  <div class="sign-box">
    <div class="sign-title">Le Loueur - Date : ${dateEdition}</div>
    <div class="sign-sub">Signature</div>
    <div style="height:11mm;display:flex;align-items:center;"><img src="data:image/png;base64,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" style="height:14mm;max-width:50mm;object-fit:contain;display:block;margin-top:1mm;"></div>
  </div>
  <div class="sign-box">
    <div class="sign-title">Le Locataire - Date :</div>
    <div class="sign-sub">Cachet et Signature, précédé de la mention <em>lu et approuvé</em></div>
    <div style="height:11mm;"></div>
  </div>
</div>

<!-- PAGE 2 - ÉCHÉANCIER -->
<div class="page2">
<div class="logo-area">
  <div>
    <div class="logo-text">SIEBN</div>
    <div class="logo-sub">LOCATION · VENTE · RACHAT DE VÉHICULES</div>
  </div>
  <div class="adresse-siebn">
    128 Rue de la Boétie - 75008 PARIS - Tel: 09 85 40 15 15<br>
    Siret : 912 329 448 - TVA : FR78 912 329 448
  </div>
</div>

<div style="display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin-bottom:4mm;">
  <div>
    <div style="font-size:8.5pt;color:#666;">Date le ${dateEdition}</div>
    <div style="font-size:10pt;font-weight:700;color:#1E3A5F;">Contrat LLD N° ${ct.numero||'—'}</div>
  </div>
  <div class="bloc">
    <p><strong>${cl.civilite||''} ${cl.prenom||''} ${cl.nom||''}</strong></p>
    <p>${cl.adresse||''}</p>
    <p>Siret : ${cl.siret||'—'}</p>
    <p>${cl.tel||''} - ${cl.email||''}</p>
  </div>
</div>

<div class="mention">
  <em>Ce calendrier vaut FACTURE.</em> Il ne vous sera adressé ultérieurement aucune facture. Notre société ayant opté pour le paiement de la TVA sur les encaissements, votre droit à déduction ne prend naissance qu'au fur et à mesure du paiement des échéances. Règlement par prélèvement sur votre compte bancaire.
</div>

<div class="ech-header">
  <span>ÉCHÉANCIER CONTRAT N° ${ct.numero||'—'}</span>
  <span>Date de prélèvement : le 5 du mois</span>
</div>

${lignesApport.length>0?`
<div style="margin-bottom:3mm;">
  <div style="background:#FFF8E7;border:1px solid #e0c97a;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#7a5c00;margin-bottom:1.5mm;">
    APPORT & FRAIS INITIAUX — hors loyers
  </div>
  <table class="ech-table" style="width:100%;">
    <thead><tr>
      <th>Libellé</th>
      <th>Date</th>
      <th>Date règlement</th>
      <th class="total-col">Montant HT</th>
      <th class="total-col">Frais HT</th>
      <th class="total-col">TVA</th>
      <th class="total-col">Total TTC</th>
    </tr></thead>
    <tbody>
      ${lignesApport.map(e=>`<tr style="background:#FFF8E7;font-style:italic;">
        <td class="bold">${e.num}</td>
        <td>${e.dateFacture}</td>
        <td>${e.datePrel}</td>
        <td class="total-col">${e.loyerHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col">${e.autresHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col">${e.tva.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col bold">${e.ttc.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
      </tr>`).join('')}
    </tbody>
  </table>
</div>`:''}

<div style="background:#E8EEF5;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;">
  LOYERS MENSUELS
</div>
${(()=>{
  const loyers = echeancier.filter(e=>!e.isVR);
  const vrLine = echeancier.find(e=>e.isVR);
  const hasOpts = optionsTotHT > 0;
  const half = Math.ceil(loyers.length / 2);
  const left = loyers.slice(0, half);
  const right = loyers.slice(half);
  const fmt = (n,d=2)=>n.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
  const thead = `<thead><tr>
    <th style="width:18px;">N°</th>
    <th>Facture</th>
    <th>Prélèv.</th>
    <th class="total-col">Loyer HT</th>
    ${hasOpts?'<th class="total-col">Options HT</th>':''}
    <th class="total-col">TVA</th>
    <th class="total-col">TTC</th>
  </tr></thead>`;
  const rows = arr => arr.map(e=>`
    <tr>
      <td class="bold">${e.num}</td>
      <td>${e.dateFacture}</td>
      <td>${e.datePrel}</td>
      <td class="total-col">${fmt(e.loyerHT)}</td>
      ${hasOpts?`<td class="total-col">${fmt(e.optsHT)}</td>`:''}
      <td class="total-col">${fmt(e.tva)}</td>
      <td class="total-col bold">${fmt(e.ttc)} €</td>
    </tr>`).join('');
  const vrHtml = vrLine ? `
  <div style="margin-top:3mm;background:#EEF0FF;border:1px solid #4A5AB0;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;">
    OPTION D'ACHAT — VALEUR RÉSIDUELLE (fin de contrat)
  </div>
  <table class="ech-table" style="width:50%;">
    <thead><tr>
      <th>Libellé</th><th>Date</th><th class="total-col">HT</th><th class="total-col">TVA</th><th class="total-col">TTC</th>
    </tr></thead>
    <tbody><tr style="background:#EEF0FF;">
      <td class="bold">Valeur Résiduelle${ct.optAchatOffert?' <span style="background:#27ae60;color:#fff;font-size:6pt;padding:1px 3px;border-radius:2px;">OFFERT</span>':''}</td>
      <td>${vrLine.dateFacture}</td>
      <td class="total-col">${fmt(vrLine.loyerHT)} €</td>
      <td class="total-col">${fmt(vrLine.tva)} €</td>
      <td class="total-col bold">${fmt(vrLine.ttc)} €</td>
    </tr></tbody>
  </table>` : '';
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4mm;">
    <table class="ech-table">${thead}<tbody>${rows(left)}</tbody></table>
    <table class="ech-table">${thead}<tbody>${rows(right)}</tbody></table>
  </div>${vrHtml}`;
})()}

<div style="font-size:6.5pt;color:#666;margin-top:2mm;">* TVA au taux en vigueur soit ${tva}%. Intérêt de retard : 10% (art. 5 des CG).</div>
</div>

${mandatSEPAHtml(ct, cl, v)}

</body></html>`;

  return html;
}

function genererContratPDF(contratId) {
  const ct = contrats.find(x=>x.id===contratId);
  if(!ct){toast('Contrat introuvable','error');return;}
  const v  = vehicules.find(x=>x.id===ct.vehicule)||{};
  const cl = clients.find(x=>x.id===ct.client)||{};
  const tva = parseFloat(ct.tva)||20;
  const loyerHT = parseFloat(ct.loyer)||0;
  const geoloc  = parseFloat(ct.geoloc)||0;
  const apport  = parseFloat(ct.apport)||0;
  const apportDate = ct.apportDate || ct.debut || '';
  const versements = ct.versements||[];
  const fraisGreffe = parseFloat(ct.fraisGreffe)||0;
  const fraisGreffeOffert = ct.fraisGreffeOffert||false;
  const fraisGreffeFacture = fraisGreffeOffert ? 0 : fraisGreffe;
  const prorata = parseFloat(ct.prorata)||0;
  const prorataDate = ct.prorataDate||'';
  const livraison = ct.livraison||'';
  const kmSuppHT  = parseFloat(ct.kmsupp)||0.25;
  const kmSuppTTC = Math.round(kmSuppHT*(1+tva/100)*1000)/1000;
  const typeContrat = ct.type||'LLD';

  // Durée : depuis champ durée, ou calculée depuis dates
  const duree = (()=>{
    if(ct.duree) return parseInt(ct.duree);
    if(ct.debut&&ct.fin){
      const d1=new Date(ct.debut),d2=new Date(ct.fin);
      return Math.round((d2-d1)/(1000*60*60*24*30.4375));
    }
    return 24;
  })();

  // Km : depuis kmAnnuel ou kmTotal, calcul dans les deux sens
  const kmAnnuel = (()=>{
    if(ct.kmAnnuel) return parseInt(ct.kmAnnuel);
    if(ct.kmTotal && duree) return Math.round(parseInt(ct.kmTotal)/duree*12);
    return 0;
  })();
  const kmTotal = (()=>{
    if(ct.kmTotal) return parseInt(ct.kmTotal);
    if(kmAnnuel && duree) return Math.round(kmAnnuel*duree/12);
    return 0;
  })();
  const kmMois = kmAnnuel>0 ? Math.round(kmAnnuel/12) : (kmTotal&&duree ? Math.round(kmTotal/duree) : 0);

  const dateDepart = ct.debut?new Date(ct.debut).toLocaleDateString('fr-FR',{weekday:'long',year:'numeric',month:'long',day:'numeric'}):'';
  const dateRetour = ct.fin?new Date(ct.fin).toLocaleDateString('fr-FR',{weekday:'long',year:'numeric',month:'long',day:'numeric'}):'';
  const dateEdition = new Date().toLocaleDateString('fr-FR');

  // Build échéancier
  // Versements d'apport (hors loyers)
  const lignesApport = [];
  if(apport>0){
    if(versements.length>0){
      versements.forEach((v,i)=>{
        const mt=parseFloat(v.montant)||0;
        const autHT=i===0?fraisGreffeFacture:0;
        const tvaAmt=Math.round((mt+autHT)*tva/100*100)/100;
        const ttc=Math.round((mt+autHT+tvaAmt)*100)/100;
        lignesApport.push({num:`V${i+1}${v.note?' — '+v.note:''}`, dateFacture:v.date||apportDate, datePrel:v.date||apportDate, loyerHT:mt, autresHT:autHT, tva:tvaAmt, ttc});
      });
    } else {
      lignesApport.push({num:'Apport', dateFacture:apportDate, datePrel:apportDate, loyerHT:apport, autresHT:fraisGreffeFacture, tva:Math.round((apport+fraisGreffeFacture)*tva/100*100)/100, ttc:Math.round(( apport+fraisGreffeFacture)*(1+tva/100)*100)/100});
    }
  }
  if(prorata>0){
    const livrLabel = livraison ? ' — livraison le '+new Date(livraison).toLocaleDateString('fr-FR') : '';
    lignesApport.push({num:'Prorata'+livrLabel, dateFacture:prorataDate, datePrel:prorataDate, loyerHT:prorata, autresHT:0, tva:Math.round(prorata*tva/100*100)/100, ttc:Math.round(prorata*(1+tva/100)*100)/100});
  }

  // Loyers mensuels
  // Géoloc (saisie HT)
  const geolocHT     = parseFloat(ct.geoloc)||0;
  const geolocRemise = parseFloat(ct.geolocRemise)||0;
  const geolocNetHT  = Math.round(geolocHT*(1-geolocRemise/100)*100)/100;
  const geolocNetTTC = Math.round(geolocNetHT*(1+tva/100)*100)/100;
  const geolocTTC    = Math.round(geolocHT*(1+tva/100)*100)/100;

  // Options mensuelles
  const optNet = (ht, offert, remise) => offert ? 0 : Math.round(ht*(1-(parseFloat(remise)||0)/100)*100)/100;
  const optAchatHT     = parseFloat(ct.optAchatHT)||0;
  const optEntretienHT = parseFloat(ct.optEntretienHT)||0;
  const optPneusHT     = parseFloat(ct.optPneusHT)||0;
  const optAssurHT     = parseFloat(ct.optAssurHT)||0;
  const optAtrHT       = parseFloat(ct.optAtrHT)||0;
  const optAchatNet    = optNet(optAchatHT,    ct.optAchatOffert,    ct.optAchatRemise);
  const optEntretienNet= optNet(optEntretienHT, ct.optEntretienOffert, ct.optEntretienRemise);
  const optPneusNet    = optNet(optPneusHT,    ct.optPneusOffert,    ct.optPneusRemise);
  const optAssurNet    = optNet(optAssurHT,    ct.optAssurOffert,    ct.optAssurRemise);
  const optAtrNet      = optNet(optAtrHT,      ct.optAtrOffert,      ct.optAtrRemise);
  // Total options mensuelles HT (sans VR qui est en fin de contrat)
  const optionsTotHT   = geolocHT + optEntretienNet + optPneusNet + optAssurNet + optAtrNet;

  const echeancier = [];
  if(ct.debut){
    let d = new Date(ct.debut);
    d.setDate(1);
    for(let i=1;i<=duree;i++){
      const dateF = new Date(d);
      const dateP = new Date(d);
      dateP.setDate(5);
      const optsHT   = optionsTotHT;
      const totalHT  = loyerHT + optsHT;
      const tvaAmt   = Math.round(totalHT * tva/100 * 100) / 100;
      const ttc      = Math.round((totalHT + tvaAmt) * 100) / 100;
      echeancier.push({num:i, dateFacture:dateF.toLocaleDateString('fr-FR'), datePrel:dateP.toLocaleDateString('fr-FR'), loyerHT, optsHT, tva:tvaAmt, ttc});
      d.setMonth(d.getMonth()+1);
    }
    // Ligne VR en fin de contrat (LOA uniquement ou si renseignée)
    if(optAchatNet>0 || optAchatHT>0) {
      const vrHT  = optAchatNet;
      const vrTVA = Math.round(vrHT*tva/100*100)/100;
      const vrTTC = Math.round((vrHT+vrTVA)*100)/100;
      const lastDate = new Date(d); lastDate.setMonth(lastDate.getMonth()-1);
      echeancier.push({num:'VR', dateFacture:lastDate.toLocaleDateString('fr-FR'), datePrel:lastDate.toLocaleDateString('fr-FR'), loyerHT:vrHT, optsHT:0, tva:vrTVA, ttc:vrTTC, isVR:true});
    }
  }

  // Generate HTML for printing
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title></title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  * { box-sizing: border-box; font-family: Arial, sans-serif; }
  body { font-size: 8pt; color: #111; }
  .logo-area { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4mm; }
  .logo-text { font-size:18pt; font-weight:900; color:#1E3A5F; letter-spacing:-1px; }
  .logo-sub { font-size:6.5pt; color:#666; margin-top:1mm; }
  .adresse-siebn { text-align:right; font-size:7.5pt; line-height:1.5; color:#444; }
  .titre-contrat { background:#1E3A5F; color:#fff; font-size:9pt; font-weight:700; padding:2mm 4mm; display:flex; justify-content:space-between; margin-bottom:3mm; }
  .blocs { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:3mm; }
  .bloc { border:1px solid #ccc; padding:2mm 3mm; }
  .bloc-title { font-weight:800; font-size:7.5pt; color:#1E3A5F; border-bottom:1px solid #ddd; padding-bottom:1mm; margin-bottom:1.5mm; }
  .bloc p { margin:0.3mm 0; font-size:8pt; }
  .section-grid { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:3mm; }
  .conducteur { border:1px solid #ccc; padding:2mm 3mm; }
  .tarif { border:1px solid #ccc; padding:2mm 3mm; }
  table { width:100%; border-collapse:collapse; font-size:7.5pt; }
  th { background:#2E5B8E; color:#fff; padding:1.5mm 2.5mm; text-align:left; font-size:7.5pt; }
  td { padding:1mm 2.5mm; border-bottom:1px solid #eee; }
  .tr-header th { background:#E8EEF5; color:#1E3A5F; }
  .label { color:#666; font-weight:600; }
  .val { font-weight:700; }
  .section-title { background:#E8EEF5; color:#1E3A5F; font-weight:800; font-size:8pt; padding:1.5mm 3mm; margin:2mm 0 1.5mm; }
  .sign-row { display:grid; grid-template-columns:1fr 1fr; gap:6mm; margin-top:4mm; }
  .sign-box { border:1px solid #ccc; padding:2mm 3mm; min-height:14mm; }
  .sign-title { font-weight:700; font-size:8pt; margin-bottom:1mm; }
  .sign-sub { font-size:7pt; color:#666; }
  .tarif-table { width:100%; border-collapse:collapse; font-size:8pt; margin-bottom:2mm; }
  .tarif-table td { padding:1.5mm 2.5mm; border-bottom:1px solid #f0f0f0; }
  .tarif-table .col-label { color:#444; }
  .tarif-table .col-ht { text-align:right; font-weight:600; width:80px; }
  .tarif-table .col-ttc { text-align:right; font-weight:700; color:#1E3A5F; width:85px; }
  .tarif-table .col-header { text-align:right; font-size:7pt; color:#888; font-weight:600; }
  .tarif-table tr.section-head td { background:#f0f4f8; font-weight:800; color:#1E3A5F; font-size:7.5pt; padding:1mm 2.5mm; }
  .conditions { font-size:6.5pt; color:#666; line-height:1.5; margin-top:2mm; border-top:1px solid #eee; padding-top:1.5mm; }
  .page2 { page-break-before: always; }
  .ech-header { background:#1E3A5F; color:#fff; font-weight:700; padding:2mm 4mm; display:flex; justify-content:space-between; margin-bottom:3mm; }
  .mention { font-size:7pt; color:#555; line-height:1.6; margin-bottom:3mm; }
  .mention em { color:#1E3A5F; font-style:normal; font-weight:700; }
  .ech-table { width:100%; border-collapse:collapse; font-size:6.5pt; }
  .ech-table th { background:#2E5B8E; color:#fff; font-size:6.5pt; padding:1mm 1.5mm; text-align:left; }
  .ech-table td { font-size:6.5pt; padding:0.35mm 1.5mm; border-bottom:1px solid #f0f0f0; }
  .ech-table tr:nth-child(even) td { background:#f7f9fc; }
  .ech-table .row-apport td, .ech-table .row-prorata td { background:#FFF8E7; font-style:italic; }
  .total-col { text-align:right; }
  .bold { font-weight:700; }
  @media print { 
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html { -webkit-print-color-adjust: exact; }
    #preview-bar { display: none !important; }
  }
  /* Supprime header/footer navigateur */
  @page { orphans: 0; widows: 0; }
</style>
</head>
<body>

<!-- PAGE 1 -->
<div class="logo-area">
  <div>
    <div class="logo-text">SIEBN</div>
    <div class="logo-sub">LOCATION · VENTE · RACHAT DE VÉHICULES<br>VU · VL · PL · MOTO · MINIPELLE</div>
  </div>
  <div class="adresse-siebn">
    128 Rue de la Boétie<br>75008 PARIS<br>Tel: 09 85 40 15 15<br>
    Capital : 10 000 € - Siret : 912 329 448<br>TVA : FR78 912 329 448
  </div>
</div>

<div class="titre-contrat">
  <span>CONTRAT DE ${typeContrat==='LOA'?'LOCATION AVEC OPTION D\'ACHAT':'LOCATION LONGUE DURÉE'} N° ${ct.numero||'-'}</span>
  <span>Date le ${dateEdition}</span>
</div>

<div class="blocs">
  <div class="bloc">
    <div class="bloc-title">BAILLEUR SIEBN</div>
    <p><strong>Franck CHARLES DONATIEN</strong></p>
    <p>franck@siebn.fr - 07 49 58 53 90</p>
    <p>Horaire Lun-Ven 9h30–18h00</p>
  </div>
  <div class="bloc">
    <div class="bloc-title">LOCATAIRE</div>
    <p><strong>${cl.civilite||'Monsieur/Madame'} ${cl.prenom||''} ${cl.nom||''}</strong></p>
    <p>${cl.adresse||'—'}</p>
    <p>Siret : ${cl.siret||'—'}</p>
    <p>${cl.tel||'—'} - ${cl.email||'—'}</p>
  </div>
</div>

<div class="section-grid">
  <div class="conducteur">
    <div class="section-title">CONDUCTEUR PRINCIPAL</div>
    <table>
      <tr><td class="label">Nom / Prénom</td><td class="val">${ct.cprenom||cl.prenom||''} ${ct.cnom||cl.nom||''}</td></tr>
      <tr><td class="label">Téléphone</td><td>${ct.ctel||cl.tel||'—'}</td></tr>
      <tr><td class="label">Né à</td><td>${ct.cville||'—'} le ${ct.cdatenais||'—'}</td></tr>
      <tr><td class="label">N° de permis</td><td>${ct.cpermis||'—'} - délivré le ${ct.cdatepermis||'—'}</td></tr>
    </table>
    <div style="margin-top:3mm;">
      <div class="section-title">MODALITÉS</div>
      <table>
        <tr><td class="label">Date de départ</td><td class="val">${dateDepart} à 15h30</td></tr>
        <tr><td class="label">Retour prévu</td><td>${dateRetour} à 15h30</td></tr>
        <tr><td class="label">Type</td><td>${typeContrat}</td></tr>
        <tr><td class="label">Durée</td><td class="val">${duree} mois</td></tr>
        <tr><td class="label">Km inclus</td><td class="val">${kmTotal.toLocaleString('fr-FR')} km total / ${kmAnnuel.toLocaleString('fr-FR')} km/an / ${kmMois.toLocaleString('fr-FR')} km/mois</td></tr>
        <tr><td class="label">Km supp.</td><td>${kmSuppHT.toFixed(3)} € HT/km — ${kmSuppTTC.toFixed(3)} € TTC/km</td></tr>
        <tr><td class="label">Véhicule</td><td class="val">${v.marque||''} ${v.modele||''} ${v.finition||''}</td></tr>
        <tr><td class="label">Immatriculation</td><td class="val">${v.immat||'—'}</td></tr>
        <tr><td class="label">Teinte</td><td>${v.couleur||v.teinte||'—'}</td></tr>
        <tr><td class="label">Km de départ</td><td>${ct.kmdepart||'—'}</td></tr>
      </table>
    </div>
  </div>

  <div class="tarif">
    <div class="section-title">TARIFICATION</div>
    <table class="tarif-table">
      <tr><td class="col-label"></td><td class="col-header col-ht">HT</td><td class="col-header col-ttc">TTC</td></tr>
      ${apport>0?`<tr><td class="col-label"><strong>Apport convenu${versements.length>1?' ('+versements.length+' versements)':''}</strong></td><td class="col-ht"><strong>${apport.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td><td class="col-ttc"><strong>${(Math.round(apport*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td></tr>${versements.map((v,i)=>`<tr style="font-size:7pt;color:#666;"><td style="padding-left:8mm;">Versement ${i+1}${v.date?' — '+new Date(v.date).toLocaleDateString('fr-FR'):''}${v.note?' ('+v.note+')':''}</td><td class="col-ht">${(parseFloat(v.montant)||0).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td><td class="col-ttc">${(Math.round((parseFloat(v.montant)||0)*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td></tr>`).join('')}`:''}
      <tr><td class="col-label"><strong>Forfait Mensuel</strong></td><td class="col-ht"><strong>${loyerHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td><td class="col-ttc"><strong>${(Math.round(loyerHT*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</strong></td></tr>
      ${fraisGreffe>0?`<tr><td class="col-label">Frais Insc. Greffe${fraisGreffeOffert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>':''}</td><td class="col-ht">${fraisGreffeOffert?`<span style="text-decoration:line-through;color:#aaa;">${fraisGreffe.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</span> 0,00 €`:fraisGreffe.toLocaleString('fr-FR',{minimumFractionDigits:2})+' €'}</td><td class="col-ttc">${fraisGreffeOffert?'0,00 €':(Math.round(fraisGreffe*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})+' €'}</td></tr>`:''}
      ${prorata>0?`<tr><td class="col-label">Prorata${livraison?' — livraison le '+new Date(livraison).toLocaleDateString('fr-FR'):''}</td><td class="col-ht">${prorata.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td><td class="col-ttc">${(Math.round(prorata*(1+tva/100)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td></tr>`:''}
      <tr><td colspan="3" style="padding:1mm 3mm;font-size:7.5pt;text-align:right;color:#888;">TVA ${tva}%</td></tr>
      <tr class="section-head"><td colspan="3">Options mensuelles</td></tr>
      ${(()=>{
        // Géoloc obligatoire
        const geolocBadge = geolocRemise>0 ? ` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${geolocRemise}%</span>` : '';
        const geolocRow = geolocTTC>0 ? `<tr><td class="col-label">📡 Géoloc antivol /mois <span style="background:#c0392b;color:#fff;font-size:6pt;padding:1px 3px;border-radius:2px;">OBLIGATOIRE</span>${geolocBadge}</td><td class="col-ht">${geolocNetHT.toFixed(2)} €</td><td class="col-ttc">${geolocNetTTC.toFixed(2)} €</td></tr>` : '';
        // Options mensuelles
        const optsM=[
          {ht:optEntretienHT,net:optEntretienNet,offert:ct.optEntretienOffert,remise:ct.optEntretienRemise,label:'Entretien /mois'},
          {ht:optPneusHT,    net:optPneusNet,    offert:ct.optPneusOffert,    remise:ct.optPneusRemise,    label:'Pneus /mois'},
          {ht:optAssurHT,    net:optAssurNet,    offert:ct.optAssurOffert,    remise:ct.optAssurRemise,    label:'Assurance perte financière /mois'},
          {ht:optAtrHT,      net:optAtrNet,      offert:ct.optAtrOffert,      remise:ct.optAtrRemise,      label:'Assurance tous risques /mois'},
        ];
        const optRows = optsM.filter(o=>o.ht>0).map(o=>{
          const rem=parseFloat(o.remise)||0;
          const ttcNet=Math.round(o.net*(1+tva/100)*100)/100;
          const badge=o.offert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>'
            :rem>0?` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${rem}%</span>`:'';
          const htCell=(o.offert||rem>0)?`<span style="text-decoration:line-through;color:#aaa;">${o.ht.toFixed(2)} €</span> ${o.net.toFixed(2)} €`:`${o.ht.toFixed(2)} €`;
          return `<tr><td class="col-label">${o.label}${badge}</td><td class="col-ht">${htCell}</td><td class="col-ttc">${o.offert?'0,00 €':ttcNet.toFixed(2)+' €'}</td></tr>`;
        }).join('');
        if(!geolocRow && !optRows) return `<tr><td colspan="3" style="color:#aaa;font-style:italic;font-size:7pt;padding:2mm 3mm;">Aucune option mensuelle</td></tr>`;
        return geolocRow + optRows;
      })()}
      ${optAchatHT>0?`
      <tr class="section-head"><td colspan="3">Option d'achat — Valeur Résiduelle (fin de contrat)</td></tr>
      <tr><td class="col-label">🏁 Option d'achat VR${(()=>{const rem=parseFloat(ct.optAchatRemise)||0; return ct.optAchatOffert?' <span style="background:#27ae60;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">OFFERT</span>':rem>0?` <span style="background:#e67e22;color:#fff;font-size:6.5pt;padding:1px 4px;border-radius:3px;font-weight:700;">-${rem}%</span>`:''})()}</td><td class="col-ht">${(()=>{const rem=parseFloat(ct.optAchatRemise)||0;return (ct.optAchatOffert||rem>0)?`<span style="text-decoration:line-through;color:#aaa;">${optAchatHT.toFixed(2)} €</span> ${optAchatNet.toFixed(2)} €`:optAchatHT.toFixed(2)+' €'})()}</td><td class="col-ttc">${ct.optAchatOffert?'0,00 €':Math.round(optAchatNet*(1+tva/100)*100/100).toFixed(2)+' €'}</td></tr>
      `:''}
      ${v.franchise?`<tr><td class="col-label">Franchise</td><td class="col-ht" colspan="2">${v.franchise}</td></tr>`:''}
    </table>
    <div style="padding:2mm;background:#E8F5E9;border-radius:3px;text-align:center;font-size:8.5pt;color:#1E3A5F;font-weight:700;">
      Prélèvement des loyers le 5 du mois
    </div>
  </div>
</div>

<div class="section-title">CONDITIONS TARIFAIRES DES ACTES DE GESTION</div>
<table>
  <thead><tr><th>Prestations</th><th style="text-align:right;width:80px;">Tarif TTC</th><th style="width:100px;">Détails</th></tr></thead>
  <tbody>
    <tr><td>Frais de Gestion des amendes (stationnement, péages et vitesse)</td><td style="text-align:right;">22,00 €</td><td>par amende</td></tr>
    <tr><td>Frais d'impayés / rejet de prélèvement</td><td style="text-align:right;">25,00 €</td><td>par impayé</td></tr>
    <tr><td>Transfert d'un contrat sur une autre entité</td><td style="text-align:right;">120,00 €</td><td>par contrat</td></tr>
    <tr><td>Changement de domiciliation bancaire</td><td style="text-align:right;">20,00 €</td><td>par contrat</td></tr>
    <tr><td>Frais de récupération suite à résiliation (sauf restitution par le loc.)</td><td style="text-align:right;">450,00 €</td><td>par matériel</td></tr>
    <tr><td>Frais de nettoyage suite à restitution (poil de chien ou odeur)</td><td style="text-align:right;">190,00 €</td><td>par matériel</td></tr>
  </tbody>
</table>
<div class="conditions">
  Ces conditions peuvent être modifiées à tout moment sans préavis. Les frais en vigueur au moment de l'intervention feront l'objet d'une facturation spécifique et seront prélevés sur votre compte bancaire.<br>
  Vous pouvez vous procurer nos tarifs par tout moyen à votre convenance auprès de notre Service Client : <strong>contact@siebn.fr</strong>
</div>

<div class="sign-row">
  <div class="sign-box">
    <div class="sign-title">Le Loueur - Date : ${dateEdition}</div>
    <div class="sign-sub">Signature</div>
    <div style="height:11mm;display:flex;align-items:center;"><img src="data:image/png;base64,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" style="height:14mm;max-width:50mm;object-fit:contain;display:block;margin-top:1mm;"></div>
  </div>
  <div class="sign-box">
    <div class="sign-title">Le Locataire - Date :</div>
    <div class="sign-sub">Cachet et Signature, précédé de la mention <em>lu et approuvé</em></div>
    <div style="height:11mm;"></div>
  </div>
</div>

<!-- PAGE 2 - ÉCHÉANCIER -->
<div class="page2">
<div class="logo-area">
  <div>
    <div class="logo-text">SIEBN</div>
    <div class="logo-sub">LOCATION · VENTE · RACHAT DE VÉHICULES</div>
  </div>
  <div class="adresse-siebn">
    128 Rue de la Boétie - 75008 PARIS - Tel: 09 85 40 15 15<br>
    Siret : 912 329 448 - TVA : FR78 912 329 448
  </div>
</div>

<div style="display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin-bottom:4mm;">
  <div>
    <div style="font-size:8.5pt;color:#666;">Date le ${dateEdition}</div>
    <div style="font-size:10pt;font-weight:700;color:#1E3A5F;">Contrat LLD N° ${ct.numero||'—'}</div>
  </div>
  <div class="bloc">
    <p><strong>${cl.civilite||''} ${cl.prenom||''} ${cl.nom||''}</strong></p>
    <p>${cl.adresse||''}</p>
    <p>Siret : ${cl.siret||'—'}</p>
    <p>${cl.tel||''} - ${cl.email||''}</p>
  </div>
</div>

<div class="mention">
  <em>Ce calendrier vaut FACTURE.</em> Il ne vous sera adressé ultérieurement aucune facture. Notre société ayant opté pour le paiement de la TVA sur les encaissements, votre droit à déduction ne prend naissance qu'au fur et à mesure du paiement des échéances. Règlement par prélèvement sur votre compte bancaire.
</div>

<div class="ech-header">
  <span>ÉCHÉANCIER CONTRAT N° ${ct.numero||'—'}</span>
  <span>Date de prélèvement : le 5 du mois</span>
</div>

${lignesApport.length>0?`
<div style="margin-bottom:3mm;">
  <div style="background:#FFF8E7;border:1px solid #e0c97a;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#7a5c00;margin-bottom:1.5mm;">
    APPORT & FRAIS INITIAUX — hors loyers
  </div>
  <table class="ech-table" style="width:100%;">
    <thead><tr>
      <th>Libellé</th>
      <th>Date</th>
      <th>Date règlement</th>
      <th class="total-col">Montant HT</th>
      <th class="total-col">Frais HT</th>
      <th class="total-col">TVA</th>
      <th class="total-col">Total TTC</th>
    </tr></thead>
    <tbody>
      ${lignesApport.map(e=>`<tr style="background:#FFF8E7;font-style:italic;">
        <td class="bold">${e.num}</td>
        <td>${e.dateFacture}</td>
        <td>${e.datePrel}</td>
        <td class="total-col">${e.loyerHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col">${e.autresHT.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col">${e.tva.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
        <td class="total-col bold">${e.ttc.toLocaleString('fr-FR',{minimumFractionDigits:2})} €</td>
      </tr>`).join('')}
    </tbody>
  </table>
</div>`:''}

<div style="background:#E8EEF5;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;">
  LOYERS MENSUELS
</div>
${(()=>{
  const loyers = echeancier.filter(e=>!e.isVR);
  const vrLine = echeancier.find(e=>e.isVR);
  const hasOpts = optionsTotHT > 0;
  const half = Math.ceil(loyers.length / 2);
  const left = loyers.slice(0, half);
  const right = loyers.slice(half);
  const fmt = (n,d=2)=>n.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
  const thead = `<thead><tr>
    <th style="width:18px;">N°</th>
    <th>Facture</th>
    <th>Prélèv.</th>
    <th class="total-col">Loyer HT</th>
    ${hasOpts?'<th class="total-col">Options HT</th>':''}
    <th class="total-col">TVA</th>
    <th class="total-col">TTC</th>
  </tr></thead>`;
  const rows = arr => arr.map(e=>`
    <tr>
      <td class="bold">${e.num}</td>
      <td>${e.dateFacture}</td>
      <td>${e.datePrel}</td>
      <td class="total-col">${fmt(e.loyerHT)}</td>
      ${hasOpts?`<td class="total-col">${fmt(e.optsHT)}</td>`:''}
      <td class="total-col">${fmt(e.tva)}</td>
      <td class="total-col bold">${fmt(e.ttc)} €</td>
    </tr>`).join('');
  const vrHtml = vrLine ? `
  <div style="margin-top:3mm;background:#EEF0FF;border:1px solid #4A5AB0;border-radius:3px;padding:1.5mm 3mm;font-size:7pt;font-weight:800;color:#1E3A5F;margin-bottom:1.5mm;">
    OPTION D'ACHAT — VALEUR RÉSIDUELLE (fin de contrat)
  </div>
  <table class="ech-table" style="width:50%;">
    <thead><tr>
      <th>Libellé</th><th>Date</th><th class="total-col">HT</th><th class="total-col">TVA</th><th class="total-col">TTC</th>
    </tr></thead>
    <tbody><tr style="background:#EEF0FF;">
      <td class="bold">Valeur Résiduelle${ct.optAchatOffert?' <span style="background:#27ae60;color:#fff;font-size:6pt;padding:1px 3px;border-radius:2px;">OFFERT</span>':''}</td>
      <td>${vrLine.dateFacture}</td>
      <td class="total-col">${fmt(vrLine.loyerHT)} €</td>
      <td class="total-col">${fmt(vrLine.tva)} €</td>
      <td class="total-col bold">${fmt(vrLine.ttc)} €</td>
    </tr></tbody>
  </table>` : '';
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4mm;">
    <table class="ech-table">${thead}<tbody>${rows(left)}</tbody></table>
    <table class="ech-table">${thead}<tbody>${rows(right)}</tbody></table>
  </div>${vrHtml}`;
})()}

<div style="font-size:6.5pt;color:#666;margin-top:2mm;">* TVA au taux en vigueur soit ${tva}%. Intérêt de retard : 10% (art. 5 des CG).</div>
</div>

${mandatSEPAHtml(ct, cl, v)}

</body></html>`;

  const w = window.open('', '_blank');
  const numCt = ct.numero||'—';
  const nomClient = `${cl.prenom||''} ${cl.nom||''}`.trim();
  const titreDoc = `Contrat N° ${numCt} — ${nomClient} — SIEBN`;
  // Inject title + preview toolbar
  const htmlWithBar = html
    .replace('<title></title>', `<title>${titreDoc}</title>`)
    .replace('</body>', `
<div id="preview-bar" style="position:fixed;bottom:0;left:0;right:0;background:#1E3A5F;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;z-index:9999;box-shadow:0 -2px 12px rgba(0,0,0,0.3);">
  <div style="color:#fff;font-size:13px;font-weight:600;">📄 Prévisualisation — Contrat N° ${ct.numero||'—'} · ${cl.prenom||''} ${cl.nom||''} · ${v.marque||''} ${v.modele||''}</div>
  <div style="display:flex;gap:10px;">
    <button onclick="window.print()" style="background:#fff;color:#1E3A5F;border:none;padding:8px 20px;border-radius:6px;font-weight:700;font-size:13px;cursor:pointer;">🖨️ Imprimer</button>
    <button onclick="window.close()" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,0.4);padding:8px 16px;border-radius:6px;font-size:13px;cursor:pointer;">✕ Fermer</button>
  </div>
</div>
<div id="preview-spacer-dv" style="height:60px;"></div>
</body>`);
  w.document.write(htmlWithBar);
  w.document.close();
}

// ========== CRM JOURNAL ==========
const CRM_TYPES = {
  appel:     { label: '📞 Appel',       cls: 'crm-type-appel' },
  email:     { label: '📧 Email',       cls: 'crm-type-email' },
  rdv:       { label: '🤝 Rendez-vous', cls: 'crm-type-rdv' },
  note:      { label: '📝 Note',        cls: 'crm-type-note' },
  whatsapp:  { label: '💬 WhatsApp',    cls: 'crm-type-whatsapp' },
};

function getCrmEntries(clientId) {
  return JSON.parse(localStorage.getItem('siebn-crm-'+clientId)||'[]');
}
function saveCrmEntries(clientId, entries) {
  localStorage.setItem('siebn-crm-'+clientId, JSON.stringify(entries));
}

function addCrmEntry(clientId) {
  const type    = document.getElementById('crm-type').value;
  const texte   = (document.getElementById('crm-texte').value||'').trim();
  const action  = (document.getElementById('crm-action').value||'').trim();
  const rappel  = document.getElementById('crm-rappel').value;
  const duree   = (document.getElementById('crm-duree').value||'').trim();
  if(!texte) { toast('Saisissez un résumé','error'); return; }
  const entries = getCrmEntries(clientId);
  entries.unshift({
    id: uid(), type, texte, action, rappel, duree,
    date: new Date().toISOString()
  });
  saveCrmEntries(clientId, entries);
  // Clear form
  document.getElementById('crm-texte').value='';
  document.getElementById('crm-action').value='';
  document.getElementById('crm-rappel').value='';
  document.getElementById('crm-duree').value='';
  renderCrmJournal(clientId);
  toast('✅ Contact enregistré');
}

function deleteCrmEntry(clientId, entryId) {
  const entries = getCrmEntries(clientId).filter(e=>e.id!==entryId);
  saveCrmEntries(clientId, entries);
  renderCrmJournal(clientId);
}

function renderCrmJournal(clientId) {
  const container = document.getElementById('crm-journal');
  if(!container) return;
  const entries = getCrmEntries(clientId);
  if(!entries.length) {
    container.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:12px 0;">Aucun contact enregistré.</div>';
    return;
  }
  container.innerHTML = entries.map(e => {
    const t = CRM_TYPES[e.type]||CRM_TYPES.note;
    const d = new Date(e.date);
    const dateStr = d.toLocaleDateString('fr-FR')+' à '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
    return `<div class="crm-entry">
      <div class="crm-entry-header">
        <span class="crm-entry-type ${t.cls}">${t.label}</span>
        <span class="crm-entry-date">${dateStr}${e.duree?' · '+e.duree+' min':''}</span>
        <span class="crm-entry-del" onclick="deleteCrmEntry('${clientId}','${e.id}')">✕</span>
      </div>
      <div class="crm-entry-text">${e.texte}</div>
      ${e.action?`<div class="crm-entry-action">→ ${e.action}${e.rappel?' · Rappel: '+new Date(e.rappel).toLocaleDateString('fr-FR'):''}</div>`:''}
    </div>`;
  }).join('');
}

function getLastContact(clientId) {
  const entries = getCrmEntries(clientId);
  if(!entries.length) return null;
  return entries[0]; // already sorted newest first
}

function getDaysSinceContact(clientId) {
  const last = getLastContact(clientId);
  if(!last) return null;
  const diff = Date.now() - new Date(last.date).getTime();
  return Math.floor(diff / (1000*60*60*24));
}

function getUpcomingRappels() {
  const today = new Date(); today.setHours(0,0,0,0);
  const results = [];
  clients.forEach(c => {
    const entries = getCrmEntries(c.id);
    entries.forEach(e => {
      if(e.rappel && e.action) {
        const r = new Date(e.rappel); r.setHours(0,0,0,0);
        const diff = Math.round((r-today)/(1000*60*60*24));
        if(diff >= 0 && diff <= 7) {
          results.push({ client: c, entry: e, diff });
        }
      }
    });
  });
  return results.sort((a,b)=>a.diff-b.diff);
}

function getCrmAlertSeuil() {
  return parseInt(localStorage.getItem('siebn-crm-seuil')||'14');
}

// ========== ANALYSES ==========

let chartParcFlux = null, chartParcCumul = null;

function renderChartParc() {
  renderChartParcFlux();
  renderChartParcCumul();
}

function renderChartParcFlux() {
  const ctx = document.getElementById('chart-parc-flux');
  if(!ctx) return;
  if(chartParcFlux) { chartParcFlux.destroy(); chartParcFlux = null; }

  // Build range: from earliest entry date or 24 months ago
  const now = new Date();
  const dates = vehicules.map(v=>v.dateEntreeParc).filter(Boolean).sort();
  const earliest = dates.length ? new Date(dates[0].substring(0,7)+'-01') : new Date(now.getFullYear(), now.getMonth()-11, 1);
  const startDate = earliest < new Date(now.getFullYear(), now.getMonth()-23, 1) ? earliest : new Date(now.getFullYear(), now.getMonth()-23, 1);
  
  const months = [];
  let cur = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  while(cur <= now) {
    months.push(cur.getFullYear()+'-'+String(cur.getMonth()+1).padStart(2,'0'));
    cur = new Date(cur.getFullYear(), cur.getMonth()+1, 1);
  }

  const entrees = months.map(m => vehicules.filter(v => {
    if(!v.dateEntreeParc) return false;
    return v.dateEntreeParc.substring(0,7) === m;
  }).length);

  const sorties = months.map(m => vehicules.filter(v => {
    if(!v.dateSortieParc) return false;
    return v.dateSortieParc.substring(0,7) === m;
  }).length);

  const col = chartColors();
  chartParcFlux = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(m => { const [y,mo]=m.split('-'); return ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'][parseInt(mo)-1]+' '+y.slice(2); }),
      datasets: [
        { label: 'Entrées', data: entrees, backgroundColor: col.marge+'99', borderColor: col.marge, borderWidth: 2, borderRadius: 4 },
        { label: 'Sorties', data: sorties.map(v=>-v), backgroundColor: col.rejet+'99', borderColor: col.rejet, borderWidth: 2, borderRadius: 4 },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: col.text, font:{family:'Arial',size:12} } } },
      scales: {
        x: { stacked: true, ticks: { color: col.text, font:{family:'Arial',size:9} }, grid: { color: col.grid } },
        y: { stacked: true, ticks: { color: col.text, font:{family:'Arial',size:11}, callback: v => Math.abs(v) }, grid: { color: col.grid } }
      }
    }
  });
}

function renderChartParcCumul() {
  const ctx = document.getElementById('chart-parc-cumul');
  if(!ctx) return;
  if(chartParcCumul) { chartParcCumul.destroy(); chartParcCumul = null; }

  const now = new Date();
  const dates2 = vehicules.map(v=>v.dateEntreeParc).filter(Boolean).sort();
  const earliest2 = dates2.length ? new Date(dates2[0].substring(0,7)+'-01') : new Date(now.getFullYear(), now.getMonth()-11, 1);
  const startDate2 = earliest2 < new Date(now.getFullYear(), now.getMonth()-23, 1) ? earliest2 : new Date(now.getFullYear(), now.getMonth()-23, 1);
  
  const months = [];
  let cur2 = new Date(startDate2.getFullYear(), startDate2.getMonth(), 1);
  while(cur2 <= now) {
    months.push(cur2.getFullYear()+'-'+String(cur2.getMonth()+1).padStart(2,'0'));
    cur2 = new Date(cur2.getFullYear(), cur2.getMonth()+1, 1);
  }

  // Cumulative: count vehicles present in parc at end of each month
  const parcSize = months.map(m => {
    const endOfMonth = m+'-31'; // slightly past end
    return vehicules.filter(v => {
      const entree = v.dateEntreeParc || '';
      const sortie = v.dateSortieParc || '';
      if(!entree) return false;
      const inByEnd = entree.substring(0,7) <= m;
      const notOutYet = !sortie || sortie.substring(0,7) > m;
      return inByEnd && notOutYet;
    }).length;
  });

  const louesSize = months.map(m => {
    return vehicules.filter(v => {
      const entree = v.dateEntreeParc || '';
      const sortie = v.dateSortieParc || '';
      if(!entree) return false;
      const inByEnd = entree.substring(0,7) <= m;
      const notOutYet = !sortie || sortie.substring(0,7) > m;
      if(!(inByEnd && notOutYet)) return false;
      // Check if had active contract this month
      return contrats.some(ct => ct.vehicule===v.id && ct.statut==='actif' && (ct.debut||'').substring(0,7) <= m && (ct.fin||'9999').substring(0,7) >= m);
    }).length;
  });

  const col = chartColors();
  chartParcCumul = new Chart(ctx, {
    type: 'line',
    data: {
      labels: months.map(m => { const [y,mo]=m.split('-'); return ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'][parseInt(mo)-1]+' '+y.slice(2); }),
      datasets: [
        { label: 'Total parc', data: parcSize, borderColor: col.ca, backgroundColor: col.ca+'22', borderWidth: 2, fill: true, tension: 0.3, pointRadius: 3 },
        { label: 'En location', data: louesSize, borderColor: col.marge, backgroundColor: col.marge+'22', borderWidth: 2, fill: true, tension: 0.3, pointRadius: 3 },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: col.text, font:{family:'Arial',size:12} } } },
      scales: {
        x: { ticks: { color: col.text, font:{family:'Arial',size:9} }, grid: { color: col.grid } },
        y: { ticks: { color: col.text, font:{family:'Arial',size:11}, stepSize: 1, callback: v => Number.isInteger(v)?v:'' }, grid: { color: col.grid }, min: 0 }
      }
    }
  });
}

let chartCaMarge = null, chartTopVeh = null, chartRejets = null;

function renderAnalyses() {
  renderChartCaMarge();
  renderChartTopVeh();
  renderChartRejets();
  renderChartParc();
}

function chartColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    grid: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    text: dark ? '#9aa3b0' : '#6b7280',
    ca: dark ? '#47c8ff' : '#2563eb',
    marge: dark ? '#4dff91' : '#16a34a',
    rejet: dark ? '#ff5c5c' : '#dc2626',
    bars: [
      dark?'#e8ff47':'#2563eb', dark?'#47c8ff':'#0891b2',
      dark?'#4dff91':'#16a34a', dark?'#c084fc':'#7c3aed',
      dark?'#ffaa2e':'#d97706', dark?'#ff5c5c':'#dc2626',
    ]
  };
}

function renderChartCaMarge() {
  const ctx = document.getElementById('chart-ca-marge');
  if(!ctx) return;
  if(chartCaMarge) { chartCaMarge.destroy(); chartCaMarge = null; }

  // Build last 12 months
  const months = [];
  const now = new Date();
  for(let i=11; i>=0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    const key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    months.push(key);
  }

  // CA and marge from prelevements (actual collected)
  const caData = months.map(m => {
    const data = JSON.parse(localStorage.getItem('siebn-prel-'+m)||'[]');
    return Math.round(data.filter(p=>!p.manuel).reduce((s,p)=>s+montantRegle(p),0));
  });
  const margeData = months.map((m,i) => {
    // Marge = CA collecté - charges véhicules actifs ce mois
    const data = JSON.parse(localStorage.getItem('siebn-prel-'+m)||'[]');
    const ca = data.filter(p=>!p.manuel).reduce((s,p)=>s+montantRegle(p),0);
    // Estimate charges from active contracts
    const charges = data.filter(p=>!p.manuel).reduce((s,p)=>{
      const ct = contrats.find(x=>x.id===p.contratId);
      const v = ct ? vehicules.find(x=>x.id===ct.vehicule) : null;
      return s + (v ? chargesVeh(v) : 0);
    }, 0);
    return Math.round(ca - charges);
  });

  const col = chartColors();
  chartCaMarge = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(m => moisLabel(m).replace(' ','\n')),
      datasets: [
        { label: 'CA encaissé (€)', data: caData, backgroundColor: col.ca+'33', borderColor: col.ca, borderWidth: 2, borderRadius: 4 },
        { label: 'Marge HT (€)', data: margeData, backgroundColor: col.marge+'33', borderColor: col.marge, borderWidth: 2, borderRadius: 4, type: 'line', fill: true },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: col.text, font: { family: 'Arial', size: 12 } } } },
      scales: {
        x: { ticks: { color: col.text, font: { family: 'Arial', size: 10 } }, grid: { color: col.grid } },
        y: { ticks: { color: col.text, font: { family: 'Arial', size: 11 }, callback: v => v+'€' }, grid: { color: col.grid } }
      }
    }
  });
}

function renderChartTopVeh() {
  const ctx = document.getElementById('chart-top-veh');
  if(!ctx) return;
  if(chartTopVeh) { chartTopVeh.destroy(); chartTopVeh = null; }

  const data = vehicules
    .map(v => { const lht=loyerActifHT(v), ch=chargesVeh(v); return { label: v.marque+' '+v.modele+(v.immat?' · '+v.immat:''), marge: Math.round(lht-ch) }; })
    .filter(x => x.marge !== 0)
    .sort((a,b) => b.marge - a.marge)
    .slice(0, 10);

  const col = chartColors();
  const colors = data.map(d => d.marge > 0 ? col.marge : col.rejet);

  chartTopVeh = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: data.map(d => d.label),
      datasets: [{ label: 'Marge HT/mois (€)', data: data.map(d => d.marge), backgroundColor: colors.map(c=>c+'99'), borderColor: colors, borderWidth: 2, borderRadius: 4 }]
    },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: col.text, font: { family: 'Arial', size: 11 }, callback: v => v+'€' }, grid: { color: col.grid } },
        y: { ticks: { color: col.text, font: { family: 'Arial', size: 10 } }, grid: { color: col.grid } }
      }
    }
  });
}

function renderChartRejets() {
  const ctx = document.getElementById('chart-rejets');
  if(!ctx) return;
  if(chartRejets) { chartRejets.destroy(); chartRejets = null; }

  const months = [];
  const now = new Date();
  for(let i=11; i>=0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    months.push(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'));
  }

  const totalData = months.map(m => { const d=JSON.parse(localStorage.getItem('siebn-prel-'+m)||'[]'); return d.filter(p=>!p.manuel).length; });
  const rejetData = months.map(m => { const d=JSON.parse(localStorage.getItem('siebn-prel-'+m)||'[]'); return d.filter(p=>!p.manuel&&p.rejet).length; });
  const pctData = months.map((m,i) => totalData[i]>0 ? Math.round(rejetData[i]/totalData[i]*100) : 0);

  const col = chartColors();
  chartRejets = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(m => moisLabel(m)),
      datasets: [
        { label: 'Nb rejets', data: rejetData, backgroundColor: col.rejet+'55', borderColor: col.rejet, borderWidth: 2, borderRadius: 4, yAxisID: 'y' },
        { label: '% rejet', data: pctData, type: 'line', borderColor: col.rejet, backgroundColor: 'transparent', borderWidth: 2, pointBackgroundColor: col.rejet, yAxisID: 'y2' },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: col.text, font: { family: 'Arial', size: 12 } } } },
      scales: {
        x: { ticks: { color: col.text, font: { family: 'Arial', size: 10 } }, grid: { color: col.grid } },
        y: { position: 'left', ticks: { color: col.text, font: { family: 'Arial', size: 11 } }, grid: { color: col.grid }, title: { display: true, text: 'Nb rejets', color: col.text } },
        y2: { position: 'right', ticks: { color: col.rejet, font: { family: 'Arial', size: 11 }, callback: v => v+'%' }, grid: { display: false }, title: { display: true, text: '% rejet', color: col.rejet } }
      }
    }
  });
}

// ========== PRÉLÈVEMENTS ==========
function moisKey(y,m) { return `${y}-${String(m+1).padStart(2,'0')}`; }
function moisLabel(key) {
  const [y,m]=key.split('-');
  const mois=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  return mois[parseInt(m)-1]+' '+y;
}
function getPrelevements(key) {
  return JSON.parse(localStorage.getItem('siebn-prel-'+key)||'[]');
}
function savePrelevements(key, data) {
  localStorage.setItem('siebn-prel-'+key, JSON.stringify(data));
}
function getAllPrelKeys() {
  const keys=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith('siebn-prel-'))keys.push(k.replace('siebn-prel-',''));
  }
  return keys.sort();
}

let currentPrelMois = moisKey(new Date().getFullYear(), new Date().getMonth());

function initPrelevements() {
  // Build month selector
  const now = new Date();
  const sel = document.getElementById('prel-mois-select');
  sel.innerHTML = '';
  // Show last 12 months + current
  for(let i=11;i>=0;i--) {
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    const key = moisKey(d.getFullYear(), d.getMonth());
    const opt = document.createElement('option');
    opt.value = key; opt.textContent = moisLabel(key);
    if(key===currentPrelMois) opt.selected=true;
    sel.appendChild(opt);
  }
  renderPrelevements(currentPrelMois);
  renderHistorique();
}

function changeMoisPrel(key) {
  currentPrelMois = key;
  renderPrelevements(key);
  renderHistorique();
}

function genererMoisPrel() {
  const key = currentPrelMois;
  const existing = getPrelevements(key);
  const existIds = new Set(existing.map(p=>p.contratId));
  // Get all active contrats
  const actifs = contrats.filter(ct=>ct.statut==='actif'&&ct.vehicule&&ct.client&&ct.loyer);
  let added=0;
  actifs.forEach(ct => {
    if(!existIds.has(ct.id)) {
      const loyer=parseFloat(ct.loyer)||0;
      const tva=parseFloat(ct.tva)||20;
      const ttc=parseFloat((loyer*(1+tva/100)).toFixed(2));
      existing.push({
        id: uid(),
        contratId: ct.id,
        clientId: ct.client,
        vehiculeId: ct.vehicule,
        loyer: ttc,
        enBanque: false,
        rejet: false,
        rejetDate: '',
        virements: [],
      });
      added++;
    }
  });
  savePrelevements(key, existing);
  renderPrelevements(key);
  renderHistorique();
  if(added>0) toast(`✅ ${added} prélèvement(s) ajouté(s)`);
  else toast('Tous les contrats actifs sont déjà présents','info');
}

function renderPrelevements(key) {
  const data = getPrelevements(key);
  const table = document.getElementById('prel-table');
  
  // Compute totals
  const totalAttendu = data.reduce((s,p)=>s+p.loyer,0);
  const totalRegle = data.filter(p=>statutPrel(p)==='regle').reduce((s,p)=>s+montantRegle(p),0);
  const nbRejet = data.filter(p=>p.rejet).length;
  document.getElementById('prel-resume').innerHTML = 
    `<span style="color:var(--text);">${data.length} contrats</span> &nbsp;·&nbsp; ` +
    `<span style="color:var(--accent);">${totalAttendu.toLocaleString('fr-FR')} € attendus</span> &nbsp;·&nbsp; ` +
    `<span style="color:var(--success);">${totalRegle.toLocaleString('fr-FR')} € réglés</span>` +
    (nbRejet>0?` &nbsp;·&nbsp; <span style="color:var(--danger);">${nbRejet} rejet(s)</span>`:'');

  if(!data.length) {
    table.innerHTML=`<tr><td colspan="7" style="padding:48px;text-align:center;color:var(--muted);">
      <div style="font-size:32px;margin-bottom:10px;opacity:0.3;">🏦</div>
      Aucun prélèvement pour ce mois.<br>
      <span style="font-size:11px;">Cliquez sur "Générer le mois" pour créer les lignes depuis les contrats actifs.</span>
    </td></tr>`;
    return;
  }

  table.innerHTML = `
    <thead>
      <tr>
        <th class="prel-th">Client</th>
        <th class="prel-th">Véhicule</th>
        <th class="prel-th">Loyer TTC</th>
        <th class="prel-th" style="text-align:center;">En banque</th>
        <th class="prel-th">Rejet</th>
        <th class="prel-th">Virement(s)</th>
        <th class="prel-th">Statut</th>
      </tr>
    </thead>
    <tbody>
      ${(() => {
        const auto = data.filter(p=>!p.manuel);
        const manuel = data.filter(p=>p.manuel);
        let html = '';
        if(auto.length) html += auto.map((p,i)=>renderPrelRow(p,i,key)).join('');
        if(manuel.length) {
          html += `<tr><td colspan="7" class="prel-section-sep">📌 Prélèvements ponctuels (${manuel.length})</td></tr>`;
          html += manuel.map((p,i)=>renderPrelRow(p,i,key)).join('');
        }
        return html;
      })()}
    </tbody>
    <tfoot>
      <tr style="background:var(--surface2);">
        <td class="prel-td" colspan="2" style="font-weight:700;font-size:11px;color:var(--muted);font-family:var(--sans);">TOTAL</td>
        <td class="prel-td" style="font-weight:800;font-family:var(--sans);color:var(--accent);">${totalAttendu.toLocaleString('fr-FR')} €</td>
        <td class="prel-td"></td>
        <td class="prel-td"></td>
        <td class="prel-td" style="font-weight:800;font-family:var(--sans);color:var(--success);">${totalRegle.toLocaleString('fr-FR')} €</td>
        <td class="prel-td"></td>
      </tr>
    </tfoot>`;
}

function statutPrel(p) {
  const totalVir = p.virements ? p.virements.reduce((s,v)=>s+(parseFloat(v.montant)||0),0) : 0;
  if(totalVir>=p.loyer) return 'regle';
  if(p.rejet && totalVir===0) return 'rejet';
  if(totalVir>0 && totalVir<p.loyer) return 'partiel';
  if(p.enBanque) return 'banque';
  return 'attente';
}
function montantRegle(p) {
  return p.virements ? p.virements.reduce((s,v)=>s+(parseFloat(v.montant)||0),0) : 0;
}

function renderPrelRow(p, i, key) {
  const cli = clients.find(c=>c.id===p.clientId);
  const veh = vehicules.find(v=>v.id===p.vehiculeId);
  const st = statutPrel(p);
  const rowClass = (st==='regle'?'regle':st==='rejet'?'rejet':'') + (p.manuel?' manuel':'');
  const stBadge = {
    regle:`<span class="badge badge-ok">✓ RÉGLÉ</span>`,
    rejet:`<span class="badge badge-danger">✗ REJET</span>`,
    partiel:`<span class="badge badge-warn">~ PARTIEL</span>`,
    banque:`<span class="badge badge-info">🏦 EN BANQUE</span>`,
    attente:`<span class="badge badge-libre">— ATTENTE</span>`,
  }[st];

  const virHtml = (p.virements||[]).map((v,vi)=>`
    <div class="prel-vir-item">
      <input type="number" class="prel-input sm" value="${v.montant||''}" placeholder="Montant €" style="width:80px;"
        onchange="updateVir('${key}','${p.id}',${vi},'montant',this.value)">
      <input type="date" class="prel-input sm" value="${v.date||''}"
        onchange="updateVir('${key}','${p.id}',${vi},'date',this.value)">
      <input type="text" class="prel-input" value="${v.nom||''}" placeholder="Nom relevé bancaire" style="width:140px;"
        onchange="updateVir('${key}','${p.id}',${vi},'nom',this.value)">
      <button onclick="removeVir('${key}','${p.id}',${vi})" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:13px;padding:2px 4px;">✕</button>
    </div>`).join('');

  return `<tr class="prel-tr ${rowClass}" id="prel-row-${p.id}">
    <td class="prel-td">
      <div style="font-weight:700;font-size:12px;">${cli?cli.prenom+' '+cli.nom:'—'}</div>
      <div style="font-size:10px;color:var(--muted);font-family:var(--sans);">${cli?cli.societe||'':''}</div>
    </td>
    <td class="prel-td">
      ${p.manuel
        ? `<div style="font-weight:700;font-size:12px;">${p.catIcon||'📝'} ${p.libelle||'—'}</div><div style="font-size:9px;color:var(--accent3);font-family:var(--sans);">PONCTUEL</div>`
        : `<div style="font-weight:600;font-size:12px;">${veh?veh.marque+' '+veh.modele:'—'}</div><div style="font-size:10px;color:var(--muted);font-family:var(--sans);">${veh?veh.immat||'—':'—'}</div>`
      }
    </td>
    <td class="prel-td">
      <div style="font-weight:800;font-family:var(--sans);font-size:14px;color:var(--accent);">${p.loyer.toLocaleString('fr-FR')} €</div>
    </td>
    <td class="prel-td" style="text-align:center;">
      <input type="checkbox" class="prel-check" ${p.enBanque?'checked':''}
        onchange="updatePrel('${key}','${p.id}','enBanque',this.checked)">
    </td>
    <td class="prel-td" style="min-width:180px;">
      <div style="display:flex;align-items:center;gap:6px;">
        <input type="checkbox" class="prel-check" ${p.rejet?'checked':''}
          onchange="updatePrel('${key}','${p.id}','rejet',this.checked)">
        <label class="label-check">Rejet</label>
        ${p.rejet?`<input type="date" class="prel-input sm" value="${p.rejetDate||''}"
          onchange="updatePrel('${key}','${p.id}','rejetDate',this.value)" style="width:115px;">`:''}
      </div>
    </td>
    <td class="prel-td" style="min-width:260px;">
      <div class="prel-vir-row">
        ${virHtml}
        <button onclick="addVir('${key}','${p.id}')" style="background:var(--surface2);border:1px dashed var(--border);color:var(--muted);border-radius:5px;padding:4px 8px;cursor:pointer;font-size:10px;font-family:var(--sans);font-weight:700;text-align:left;transition:all 0.15s;" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'">
          + Ajouter un virement
        </button>
      </div>
    </td>
    <td class="prel-td">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${stBadge}
        ${p.manuel?`<button onclick="deletePrelManuel('${key}','${p.id}')" style="background:none;border:1px solid var(--border);color:var(--danger);border-radius:4px;padding:2px 6px;cursor:pointer;font-size:10px;" title="Supprimer">✕</button>`:''}
      </div>
    </td>
  </tr>`;
}

function updatePrel(key, id, field, value) {
  const data = getPrelevements(key);
  const p = data.find(x=>x.id===id);
  if(!p) return;
  p[field] = value;
  savePrelevements(key, data);
  renderPrelevements(key);
  renderHistorique();
}

function addVir(key, id) {
  const data = getPrelevements(key);
  const p = data.find(x=>x.id===id);
  if(!p) return;
  if(!p.virements) p.virements=[];
  p.virements.push({montant:'', date:'', nom:''});
  savePrelevements(key, data);
  renderPrelevements(key);
}

function removeVir(key, id, vi) {
  const data = getPrelevements(key);
  const p = data.find(x=>x.id===id);
  if(!p||!p.virements) return;
  p.virements.splice(vi,1);
  savePrelevements(key, data);
  renderPrelevements(key);
  renderHistorique();
}

function updateVir(key, id, vi, field, value) {
  const data = getPrelevements(key);
  const p = data.find(x=>x.id===id);
  if(!p||!p.virements||!p.virements[vi]) return;
  p.virements[vi][field] = value;
  savePrelevements(key, data);
  // Update status badge only
  renderHistorique();
}

function renderHistorique() {
  const keys = getAllPrelKeys();
  const el = document.getElementById('prel-historique');
  if(!keys.length) { el.innerHTML='<div style="color:var(--muted);font-size:12px;">Aucun historique</div>'; return; }
  el.innerHTML = keys.map(key => {
    const data = getPrelevements(key);
    const total = data.length;
    const regles = data.filter(p=>statutPrel(p)==='regle').length;
    const rejets = data.filter(p=>p.rejet).length;
    let cls = key===currentPrelMois?'active':'';
    if(total>0 && regles===total) cls+=' complet';
    else if(total>0 && regles>0) cls+=' partiel';
    const pct = total>0?Math.round(regles/total*100):0;
    return `<div class="prel-month-pill ${cls}" onclick="changeMoisPrelPill('${key}')">
      ${moisLabel(key)}<br>
      <span style="font-size:9px;opacity:0.8;">${regles}/${total} réglés${rejets>0?' · '+rejets+' rejet(s)':''}</span>
    </div>`;
  }).join('');
}

function changeMoisPrelPill(key) {
  currentPrelMois = key;
  document.getElementById('prel-mois-select').value = key;
  renderPrelevements(key);
  renderHistorique();
}

// Update export/import to include prelevement data



function deletePrelManuel(key, id) {
  const data = getPrelevements(key);
  const idx = data.findIndex(x=>x.id===id);
  if(idx===-1) return;
  data.splice(idx,1);
  savePrelevements(key, data);
  renderPrelevements(key);
  renderHistorique();
  toast('Ligne supprimée','info');
}

// PRELEVEMENT MANUEL
function openPrelManuel() {
  // populate selects
  document.getElementById('pm-client').innerHTML = '<option value="">— Sélectionner —</option>' +
    clients.map(c=>`<option value="${c.id}">${c.prenom} ${c.nom}${c.societe?' · '+c.societe:''}</option>`).join('');
  document.getElementById('pm-contrat').innerHTML = '<option value="">— Aucun —</option>' +
    contrats.filter(ct=>ct.statut==='actif').map(ct=>{
      const v=vehicules.find(x=>x.id===ct.vehicule);
      return `<option value="${ct.id}">N°${ct.numero} · ${v?v.marque+' '+v.modele:'—'}</option>`;
    }).join('');
  document.getElementById('pm-montant').value='';
  document.getElementById('pm-libelle').value='';
  document.getElementById('pm-categorie').value='pv';
  openModal('modal-prel-manuel');
}
function savePrelManuel() {
  const clientId = document.getElementById('pm-client').value;
  const montant = parseFloat(document.getElementById('pm-montant').value)||0;
  const libelle = document.getElementById('pm-libelle').value.trim();
  const contratId = document.getElementById('pm-contrat').value;
  const categorie = document.getElementById('pm-categorie').value;
  if(!clientId){toast('Client requis','error');return;}
  if(!montant){toast('Montant requis','error');return;}
  if(!libelle){toast('Libellé requis','error');return;}
  const key = currentPrelMois;
  const data = getPrelevements(key);
  const catIcons = {pv:'🚨',km:'📏',reparation:'🔧',prestation:'⚙️',autre:'📝'};
  data.push({
    id: uid(),
    contratId: contratId||null,
    clientId,
    vehiculeId: contratId ? (contrats.find(ct=>ct.id===contratId)||{}).vehicule||null : null,
    loyer: montant,
    libelle,
    categorie,
    catIcon: catIcons[categorie]||'📝',
    manuel: true,
    enBanque: false,
    rejet: false,
    rejetDate: '',
    virements: [],
  });
  savePrelevements(key, data);
  renderPrelevements(key);
  renderHistorique();
  closeModal('modal-prel-manuel');
  toast('✅ Ligne ajoutée');
}



// ========== PRIVACY MODE ==========
let privacyMode = localStorage.getItem('siebn-privacy') === '1';

function togglePrivacy(val) {
  privacyMode = val;
  localStorage.setItem('siebn-privacy', val ? '1' : '0');
  applyPrivacy();
  const lbl = document.getElementById('set-privacy-label');
  if(lbl) lbl.textContent = val ? '✓ Activé' : 'Désactivé';
  if(val) lbl.style.color = 'var(--danger)'; else lbl.style.color = 'var(--muted)';
  const banner = document.getElementById('privacy-banner');
  if(banner) banner.style.display = val ? 'block' : 'none';
  // Re-render all sections to apply blur
  renderVehicules(); renderContrats(); renderClients(); renderTableau();
  toast(val ? '🔒 Mode présentation activé' : '🔓 Mode présentation désactivé', val ? 'error' : 'success');
}

function applyPrivacy() {
  const cb = document.getElementById('set-privacy');
  if(cb) cb.checked = privacyMode;
  const lbl = document.getElementById('set-privacy-label');
  if(lbl) { lbl.textContent = privacyMode ? '✓ Activé' : 'Désactivé'; lbl.style.color = privacyMode ? 'var(--danger)' : 'var(--muted)'; }
}

function pb(val, unit='') {
  // Privacy blur wrapper for sensitive values
  if(!val && val !== 0) return '—';
  const str = typeof val === 'number' ? val.toLocaleString('fr-FR') + (unit ? ' '+unit : '') : val;
  return privacyMode ? `<span class="privacy-blur">${str}</span>` : str;
}


function saveCrmSeuil(val) {
  localStorage.setItem('siebn-crm-seuil', parseInt(val)||14);
  toast('✅ Seuil CRM sauvegardé');
}

// ========== THEME ==========
function toggleTheme() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const newTheme = isDark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme === 'dark' ? 'dark' : '');
  localStorage.setItem('siebn-theme', newTheme);
  const btn = document.getElementById('theme-toggle');
  btn.textContent = newTheme === 'dark' ? '☀️ Thème clair' : '🌙 Thème sombre';
}
function initTheme() {
  privacyMode = localStorage.getItem('siebn-privacy') === '1';
  applyPrivacy();
  const banner = document.getElementById('privacy-banner');
  if(banner) banner.style.display = privacyMode ? 'block' : 'none';
  const saved = localStorage.getItem('siebn-theme') || 'light';
  if(saved === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
    const btn = document.getElementById('theme-toggle');
    if(btn) btn.textContent = '☀️ Thème clair';
  }
}

// INIT
initTheme();
renderVehicules(); renderClients(); renderProspects(); renderContrats(); renderDevis(); updateStats();

// ============================================================
// SECTION VENTE DE VÉHICULES
// ============================================================
let venteData = JSON.parse(localStorage.getItem('siebn_ventes') || '[]');

function saveVenteData() {
  localStorage.setItem('siebn_ventes', JSON.stringify(venteData));
}

function renderVente() {
  filterVente();
  const el = document.getElementById('title-count-vente');
  if(el) el.textContent = venteData.length;
  const navEl = document.getElementById('nav-count-vente');
  if(navEl) navEl.textContent = venteData.length || '';
}

function filterVente() {
  const q = (document.getElementById('vente-search')?.value || '').toLowerCase();
  const statut = document.getElementById('vente-statut-filter')?.value || '';
  const filtered = venteData.filter(v => {
    const matchQ = !q || (v.client||'').toLowerCase().includes(q) || (v.marque||'').toLowerCase().includes(q) || (v.modele||'').toLowerCase().includes(q);
    const matchS = !statut || v.statut === statut;
    return matchQ && matchS;
  });
  renderVenteGrid(filtered);
}

function renderVenteGrid(list) {
  const grid = document.getElementById('vente-grid');
  if(!grid) return;
  if(!list.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:60px 0;color:var(--muted);"><div style="font-size:40px;margin-bottom:12px;">🏷️</div><div style="font-weight:600;">Aucune vente</div><div style="font-size:13px;margin-top:6px;">Cliquez sur "+ Nouvelle vente" pour commencer</div></div>';
    return;
  }
  const statutColors = {brouillon:'#6b7280',envoye:'#3b82f6',accepte:'#10b981',refuse:'#ef4444',expire:'#f59e0b'};
  grid.innerHTML = list.map(v => {
    const color = statutColors[v.statut] || '#6b7280';
    const veh = [v.marque, v.modele, v.annee].filter(Boolean).join(' ');
    const fmt = n => (parseFloat(n)||0).toLocaleString('fr-FR', {minimumFractionDigits:2,maximumFractionDigits:2});
    return `<div class="card" onclick="openVenteForm('${v.id}')">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;">
        <div>
          <div style="font-weight:700;font-size:15px;">${v.client||'—'}</div>
          <div style="font-size:12px;color:var(--muted);margin-top:2px;">${veh||'—'}</div>
        </div>
        <span style="background:${color}20;color:${color};border-radius:20px;padding:3px 10px;font-size:11px;font-weight:700;text-transform:uppercase;">${v.statut||'brouillon'}</span>
      </div>
      <div class="card-metrics">
        <div><div class="metric-label">Total TTC</div><div class="metric-value">${fmt(v.totalTTC)} €</div></div>
        <div><div class="metric-label">Date BDC</div><div class="metric-value">${v.date ? new Date(v.date).toLocaleDateString('fr-FR') : '—'}</div></div>
      </div>
      <div style="margin-top:8px;display:flex;gap:6px;">
        <button class="btn btn-sm" onclick="event.stopPropagation();genererVentePDF('${v.id}')">🖨️ BDC</button>
      </div>
    </div>`;
  }).join('');
}

function openVenteForm(id) {
  const v = id ? venteData.find(x => x.id === id) : null;
  const fill = (elId, val) => { const el=document.getElementById(elId); if(el) el.value=val||''; };
  document.getElementById('vente-form-title').textContent = v ? 'Modifier la vente' : 'Nouvelle vente';
  document.getElementById('vente-delete-btn').style.display = v ? '' : 'none';
  fill('vf-id', v?.id||'');
  fill('vf-client', v?.client||'');
  fill('vf-siret', v?.siret||'');
  fill('vf-contact', v?.contact||'');
  fill('vf-tel', v?.tel||'');
  fill('vf-adresse', v?.adresse||'');
  fill('vf-ville', v?.ville||'');
  fill('vf-email', v?.email||'');
  fill('vf-marque', v?.marque||'');
  fill('vf-modele', v?.modele||'');
  fill('vf-annee', v?.annee||'');
  fill('vf-version', v?.version||'');
  fill('vf-carburant', v?.carburant||'');
  fill('vf-boite', v?.boite||'');
  fill('vf-couleur-ext', v?.couleurExt||'');
  fill('vf-couleur-int', v?.couleurInt||'');
  fill('vf-km', v?.km||'');
  fill('vf-vin', v?.vin||'');
  fill('vf-immat', v?.immat||'');
  fill('vf-cv', v?.cv||'');
  fill('vf-description', v?.description||'');
  fill('vf-prix-veh-ht', v?.prixVehHT||'');
  fill('vf-tva', v?.tva||'20');
  fill('vf-prix-options', v?.prixOptions||'');
  fill('vf-frais-prep', v?.fraisPrep||'');
  fill('vf-frais-cg', v?.fraisCG||'');
  fill('vf-remise', v?.remise||'');
  fill('vf-reprise', v?.reprise||'');
  fill('vf-acompte', v?.acompte||'');
  fill('vf-gar-constructeur', v?.garConstructeur||'non');
  fill('vf-gar-constructeur-duree', v?.garConstructeurDuree||'');
  fill('vf-gar-commerciale', v?.garCommerciale||'non');
  fill('vf-gar-commerciale-duree', v?.garCommercialeDuree||'');
  fill('vf-date-livraison', v?.dateLivraison||'');
  fill('vf-lieu-livraison', v?.lieuLivraison||'');
  fill('vf-date', v?.date||new Date().toISOString().slice(0,10));
  fill('vf-statut', v?.statut||'brouillon');
  fill('vf-notes', v?.notes||'');
  calcVenteTarif();
  openModal('modal-vente');
}

function calcVenteTarif() {
  const get = id => parseFloat(document.getElementById(id)?.value)||0;
  const tva = get('vf-tva') / 100;
  const totalHT = get('vf-prix-veh-ht') + get('vf-prix-options') + get('vf-frais-prep') + get('vf-frais-cg') - get('vf-remise');
  const totalTTC = totalHT * (1 + tva);
  const el = document.getElementById('vf-total-ttc-display');
  if(el) el.textContent = totalTTC.toLocaleString('fr-FR', {minimumFractionDigits:2,maximumFractionDigits:2}) + ' €';
}

function getVenteFromForm() {
  const get = id => document.getElementById(id)?.value||'';
  const getN = id => parseFloat(document.getElementById(id)?.value)||0;
  const tva = getN('vf-tva') / 100;
  const totalHT = getN('vf-prix-veh-ht') + getN('vf-prix-options') + getN('vf-frais-prep') + getN('vf-frais-cg') - getN('vf-remise');
  return {
    id: get('vf-id') || 'vente_' + Date.now(),
    client: get('vf-client').trim(),
    siret: get('vf-siret').trim(),
    contact: get('vf-contact').trim(),
    tel: get('vf-tel').trim(),
    adresse: get('vf-adresse').trim(),
    ville: get('vf-ville').trim(),
    email: get('vf-email').trim(),
    marque: get('vf-marque').trim(),
    modele: get('vf-modele').trim(),
    annee: get('vf-annee').trim(),
    version: get('vf-version').trim(),
    carburant: get('vf-carburant'),
    boite: get('vf-boite'),
    couleurExt: get('vf-couleur-ext').trim(),
    couleurInt: get('vf-couleur-int').trim(),
    km: get('vf-km'),
    vin: get('vf-vin').trim(),
    immat: get('vf-immat').trim(),
    cv: get('vf-cv').trim(),
    description: get('vf-description').trim(),
    prixVehHT: getN('vf-prix-veh-ht'),
    tva: getN('vf-tva'),
    prixOptions: getN('vf-prix-options'),
    fraisPrep: getN('vf-frais-prep'),
    fraisCG: getN('vf-frais-cg'),
    remise: getN('vf-remise'),
    reprise: getN('vf-reprise'),
    acompte: getN('vf-acompte'),
    totalHT,
    totalTTC: totalHT * (1 + tva),
    garConstructeur: get('vf-gar-constructeur'),
    garConstructeurDuree: get('vf-gar-constructeur-duree').trim(),
    garCommerciale: get('vf-gar-commerciale'),
    garCommercialeDuree: get('vf-gar-commerciale-duree').trim(),
    dateLivraison: get('vf-date-livraison'),
    lieuLivraison: get('vf-lieu-livraison').trim(),
    date: get('vf-date'),
    statut: get('vf-statut'),
    notes: get('vf-notes').trim(),
    num: get('vf-id') ? (venteData.find(x=>x.id===get('vf-id'))?.num || ('BDC-' + Date.now().toString().slice(-6))) : ('BDC-' + Date.now().toString().slice(-6)),
  };
}

function saveVente() {
  const v = getVenteFromForm();
  if(!v.client) { alert('Nom du client requis'); return; }
  const idx = venteData.findIndex(x => x.id === v.id);
  if(idx >= 0) venteData[idx] = v; else venteData.unshift(v);
  saveVenteData();
  closeModal('modal-vente');
  renderVente();
  showToast('Vente enregistrée');
}

function saveAndVentePDF() {
  const id = document.getElementById('vf-id').value;
  const v = getVenteFromForm();
  if(!v.client) { alert('Nom du client requis'); return; }
  const idx = venteData.findIndex(x => x.id === v.id);
  if(idx >= 0) venteData[idx] = v; else venteData.unshift(v);
  saveVenteData();
  renderVente();
  genererVentePDF(v.id);
}

function deleteVente(id) {
  if(!id || !confirm('Supprimer cette vente ?')) return;
  venteData = venteData.filter(v => v.id !== id);
  saveVenteData();
  closeModal('modal-vente');
  renderVente();
  showToast('Vente supprimée');
}

function genererVentePDF(id) {
  const v = venteData.find(x => x.id === id);
  if(!v) return;
  const tva = (v.tva||20) / 100;
  const fmt = (n,d=2) => (parseFloat(n)||0).toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
  const fmtDate = d => d ? new Date(d).toLocaleDateString('fr-FR') : '—';

  const lignes = [
    { lbl: 'Prix du véhicule', ht: v.prixVehHT||0 },
    { lbl: 'Options / Accessoires', ht: v.prixOptions||0 },
    { lbl: 'Frais de préparation', ht: v.fraisPrep||0 },
    { lbl: 'Frais de carte grise', ht: v.fraisCG||0 },
    { lbl: 'Remise commerciale', ht: -(v.remise||0), remise: true },
  ].filter(l => l.ht !== 0);

  const rowsHTML = lignes.map(l => `
    <tr>
      <td>${l.lbl}</td>
      <td class="r">${fmt(l.ht)}</td>
      <td class="r">${fmt(l.ht * tva)}</td>
      <td class="r">${fmt(l.ht * (1+tva))}</td>
    </tr>`).join('');

  const totalHT = v.totalHT || 0;
  const totalTVA = totalHT * tva;
  const totalTTC = totalHT * (1+tva);
  const veh = [v.marque, v.modele, v.annee].filter(Boolean).join(' ');
  const dateEdition = fmtDate(v.date);
  const statutColors = {brouillon:'#888',envoye:'#2980b9',accepte:'#27ae60',refuse:'#e74c3c',expire:'#e67e22'};
  const statutLabels = {brouillon:'BROUILLON',envoye:'ENVOYÉ',accepte:'ACCEPTÉ',refuse:'REFUSÉ',expire:'EXPIRÉ'};

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>BDC ${v.num||''}</title>
<style>
@page { margin:12mm 12mm 15mm; size:A4; }
* { margin:0;padding:0;box-sizing:border-box; }
body { font-family:Arial,sans-serif;font-size:8pt;color:#1a1a1a;background:#fff;line-height:1.4; }
.hdr { display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4mm;padding-bottom:3mm;border-bottom:2px solid #1a6e2e; }
.logo { font-size:18pt;font-weight:900;color:#1a6e2e;letter-spacing:2px; }
.hdr-info { font-size:7pt;color:#555;margin-top:1mm;line-height:1.6; }
.hdr-right { text-align:right; }
.bdc-num { font-size:13pt;font-weight:900;color:#1a6e2e; }
.badge { display:inline-block;padding:1.5mm 4mm;border-radius:3px;font-size:8pt;font-weight:800;color:#fff;margin-top:2mm; }
.parties { display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin-bottom:3mm; }
.partie { border:1px solid #d4e4d4;border-radius:3px;padding:2.5mm 3mm;font-size:7.5pt;line-height:1.7; }
.partie-title { font-size:7pt;font-weight:800;text-transform:uppercase;color:#1a6e2e;margin-bottom:1mm;padding-bottom:1mm;border-bottom:1px solid #d4e4d4; }
.veh-bloc { background:#e8f5e9;border-left:3px solid #1a6e2e;padding:2.5mm 3mm;margin-bottom:3mm; }
.veh-title { font-weight:800;color:#1a6e2e;font-size:10pt;margin-bottom:1mm; }
.veh-grid { display:grid;grid-template-columns:repeat(3,1fr);gap:1mm 4mm;font-size:7.5pt; }
.veh-item label { font-weight:700;color:#555;font-size:6.5pt;display:block; }
.sec-title { background:#1a6e2e;color:#fff;font-weight:800;padding:1.5mm 3mm;font-size:7.5pt;margin-bottom:0; }
table { width:100%;border-collapse:collapse;font-size:7.5pt;margin-bottom:3mm;table-layout:fixed; }
colgroup col:first-child { width:55%; }
colgroup col { width:15%; }
th { background:#e8f5e9;padding:1.5mm 3mm;text-align:left;font-weight:700;font-size:7pt;color:#1a6e2e; }
th.r,td.r { text-align:right; }
td { padding:1.5mm 3mm;border-bottom:1px solid #f0f0f0; }
tr.tot td { font-weight:800;background:#e8f5e9;color:#1a6e2e; }
tr.alt td { background:#f9fdf9; }
.gar-bloc { display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin-bottom:3mm; }
.gar-item { border:1px solid #d4e4d4;border-radius:3px;padding:2mm 3mm;font-size:7.5pt; }
.gar-label { font-weight:800;color:#1a6e2e;font-size:7pt;margin-bottom:1mm; }
.check { display:inline-block;width:3mm;height:3mm;border:1px solid #999;margin-right:1mm;text-align:center;line-height:3mm;font-size:6pt; }
.liv-bloc { display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin-bottom:3mm; }
.liv-item { border:1px solid #d4e4d4;border-radius:3px;padding:2mm 3mm;font-size:7.5pt; }
.liv-label { font-weight:700;color:#555;font-size:6.5pt;display:block;margin-bottom:0.5mm; }
.legal { font-size:6.5pt;color:#666;line-height:1.6;margin:2mm 0;border-top:1px solid #e0e0e0;padding-top:2mm; }
.signs { display:grid;grid-template-columns:1fr 1fr 1fr;gap:3mm;margin-top:3mm; }
.sign { border:1px solid #d4e4d4;border-radius:3px;padding:2mm 3mm; }
.sign-title { font-size:7pt;font-weight:800;color:#1a6e2e;margin-bottom:1mm; }
.sign-zone { height:18mm;border-bottom:1px dashed #ccc; }
.sign-sub { font-size:6pt;color:#999;margin-top:1mm; }
.notes { border:1px solid #d4e4d4;border-radius:3px;padding:2mm 3mm;font-size:7.5pt;margin-bottom:3mm; }
@media print { #preview-bar,#preview-spacer{display:none!important;} body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} }
</style></head><body>

<div class="hdr">
  <div>
    <div class="logo">SIEBN</div>
    <div class="hdr-info">SAS SIEBN - Location & Mobilite Professionnelle<br>128 Rue La Boetie - 75008 Paris - SIRET : 912 329 448 000 19<br>franck@siebn.fr - 07 49 58 53 90</div>
  </div>
  <div class="hdr-right">
    <div style="font-size:9pt;font-weight:700;color:#555;">BON DE COMMANDE</div>
    <div class="bdc-num">${v.num||'BDC-???'}</div>
    <div style="font-size:7.5pt;color:#666;margin-top:1mm;">Date : <strong>${dateEdition}</strong>${v.dateLivraison ? '<br>Livraison prevue : <strong>'+fmtDate(v.dateLivraison)+'</strong>' : ''}</div>
    <span class="badge" style="background:${statutColors[v.statut]||'#888'};">${statutLabels[v.statut]||'BROUILLON'}</span>
  </div>
</div>

<div class="parties">
  <div class="partie">
    <div class="partie-title">Vendeur</div>
    <strong>SIEBN SAS</strong><br>
    128 Rue La Boetie - 75008 Paris<br>
    SIRET : 912 329 448 000 19<br>
    Contact : Franck CHARLES DONATIEN<br>
    07 49 58 53 90 - franck@siebn.fr
  </div>
  <div class="partie">
    <div class="partie-title">Acheteur</div>
    <strong>${v.client||'—'}</strong>${v.siret ? ' - SIRET : '+v.siret : ''}<br>
    ${v.contact ? v.contact+'<br>' : ''}
    ${v.adresse ? v.adresse+'<br>' : ''}
    ${v.ville||''}${v.tel ? '<br>'+v.tel : ''}${v.email ? ' - '+v.email : ''}
  </div>
</div>

<div class="veh-bloc">
  <div class="veh-title">${veh||'Véhicule a definir'}</div>
  <div class="veh-grid">
    ${v.version ? '<div class="veh-item"><label>Version</label>'+v.version+'</div>' : ''}
    ${v.carburant ? '<div class="veh-item"><label>Carburant</label>'+v.carburant+'</div>' : ''}
    ${v.boite ? '<div class="veh-item"><label>Boite</label>'+v.boite+'</div>' : ''}
    ${v.couleurExt ? '<div class="veh-item"><label>Couleur ext.</label>'+v.couleurExt+'</div>' : ''}
    ${v.couleurInt ? '<div class="veh-item"><label>Interieur</label>'+v.couleurInt+'</div>' : ''}
    ${v.km ? '<div class="veh-item"><label>Kilometrage</label>'+parseInt(v.km).toLocaleString('fr-FR')+' km</div>' : ''}
    ${v.cv ? '<div class="veh-item"><label>Puissance fiscale</label>'+v.cv+'</div>' : ''}
    ${v.vin ? '<div class="veh-item"><label>N° VIN</label>'+v.vin+'</div>' : ''}
    ${v.immat ? '<div class="veh-item"><label>Immatriculation</label>'+v.immat+'</div>' : ''}
  </div>
  ${v.description ? '<div style="margin-top:1.5mm;font-size:7.5pt;color:#444;">'+v.description+'</div>' : ''}
</div>

<div class="sec-title">PRIX DE VENTE</div>
<table>
  <colgroup><col><col><col><col></colgroup>
  <thead><tr><th>Designation</th><th class="r">HT (€)</th><th class="r">TVA (€)</th><th class="r">TTC (€)</th></tr></thead>
  <tbody>
    ${rowsHTML}
    <tr class="tot">
      <td><strong>TOTAL GENERAL</strong></td>
      <td class="r"><strong>${fmt(totalHT)}</strong></td>
      <td class="r"><strong>${fmt(totalTVA)}</strong></td>
      <td class="r"><strong>${fmt(totalTTC)}</strong></td>
    </tr>
    ${v.reprise ? '<tr class="alt"><td>Valeur de reprise</td><td class="r">'+fmt(v.reprise)+'</td><td class="r">'+fmt(v.reprise*tva)+'</td><td class="r">'+fmt(v.reprise*(1+tva))+'</td></tr>' : ''}
    ${v.acompte ? '<tr class="alt"><td>Acompte verse</td><td class="r" colspan="2"></td><td class="r">'+fmt(v.acompte)+'</td></tr>' : ''}
  </tbody>
</table>

<div class="gar-bloc">
  <div class="gar-item">
    <div class="gar-label">Garantie constructeur</div>
    <span class="check">${v.garConstructeur==='oui' ? '✓' : ''}</span> Oui &nbsp;&nbsp; <span class="check">${v.garConstructeur!=='oui' ? '✓' : ''}</span> Non
    ${v.garConstructeurDuree ? '<br><span style="color:#555;">Duree : <strong>'+v.garConstructeurDuree+'</strong></span>' : ''}
  </div>
  <div class="gar-item">
    <div class="gar-label">Garantie commerciale</div>
    <span class="check">${v.garCommerciale==='oui' ? '✓' : ''}</span> Oui &nbsp;&nbsp; <span class="check">${v.garCommerciale!=='oui' ? '✓' : ''}</span> Non
    ${v.garCommercialeDuree ? '<br><span style="color:#555;">Duree : <strong>'+v.garCommercialeDuree+'</strong></span>' : ''}
  </div>
</div>

${v.lieuLivraison || v.dateLivraison ? `
<div class="liv-bloc">
  ${v.dateLivraison ? '<div class="liv-item"><span class="liv-label">Date de livraison</span><strong>'+fmtDate(v.dateLivraison)+'</strong></div>' : ''}
  ${v.lieuLivraison ? '<div class="liv-item"><span class="liv-label">Lieu de livraison</span><strong>'+v.lieuLivraison+'</strong></div>' : ''}
</div>` : ''}

${v.notes ? '<div class="notes"><strong>Commentaires :</strong> '+v.notes+'</div>' : ''}

<div class="legal">
  Le vehicule reste propriete du vendeur jusqu'au paiement integral du prix. Les prix mentionnes sont fermes et definitifs a la date d'edition du present bon de commande.
  Le client declare avoir pris connaissance des conditions generales de vente applicables a la date du present bon de commande, qu'il declare avoir lues et acceptees.
</div>

<div class="signs">
  <div class="sign">
    <div class="sign-title">Pour SIEBN - ${dateEdition}</div>
    <div class="sign-zone"></div>
    <div class="sign-sub">Signature et cachet</div>
  </div>
  <div class="sign">
    <div class="sign-title">Lu et approuve - Signature client</div>
    <div class="sign-zone"></div>
    <div class="sign-sub">Mention "Bon pour commande" + date + signature</div>
  </div>
  <div class="sign">
    <div class="sign-title">Cachet acheteur (si societe)</div>
    <div class="sign-zone"></div>
    <div class="sign-sub">&nbsp;</div>
  </div>
</div>

<div id="preview-spacer" style="height:58px;"></div>
<div id="preview-bar" style="position:fixed;bottom:0;left:0;right:0;background:#1a6e2e;padding:8px 20px;display:flex;flex-direction:column;gap:3px;z-index:9999;">
  <div style="display:flex;align-items:center;justify-content:space-between;">
    <div style="color:#fff;font-size:13px;font-weight:600;">🏷️ BDC ${v.num||''} - ${v.client||'—'}</div>
    <div style="display:flex;gap:10px;">
      <button onclick="window.print()" style="background:#fff;color:#1a6e2e;border:none;padding:7px 18px;border-radius:6px;font-weight:700;cursor:pointer;">🖨️ Imprimer / PDF</button>
      <button onclick="window.close()" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,0.4);padding:7px 14px;border-radius:6px;cursor:pointer;">✕ Fermer</button>
    </div>
  </div>
  <div style="color:rgba(255,255,255,0.7);font-size:10px;">Imprimer → Destination → Enregistrer en PDF</div>
</div>

</body></html>`;

  const w = window.open('', '_blank');
  w.document.write(html);
  w.document.close();
}
showSection('tableau');

// ====== PV DE LIVRAISON ======
function buildPVLivraisonHTML(contratId) {
  const ct = contrats.find(x=>x.id===contratId);
  if(!ct){toast('Contrat introuvable','error');return;}
  const v  = vehicules.find(x=>x.id===ct.vehicule)||{};
  const cl = clients.find(x=>x.id===ct.client)||{};

  const dateEdition = new Date().toLocaleDateString('fr-FR');
  const dateSort = ct.sortiedate ? new Date(ct.sortiedate).toLocaleDateString('fr-FR') : '—';
  const tva = parseFloat(ct.tva)||20;
  const loyerTTC = Math.round((parseFloat(ct.loyer)||0)*(1+tva/100)*100)/100;

  const etatLabels = {carrosserie:'Carrosserie',parebrise:'Pare-brise',interieur:'Intérieur',pneus:'Pneus',eclairage:'Éclairage',mecanique:'Mécanique'};
  const etatIcons  = {carrosserie:'🚗',parebrise:'🪟',interieur:'💺',pneus:'⚙️',eclairage:'💡',mecanique:'🔧'};
  const etatColors = {ok:'#16a34a', warn:'#d97706', bad:'#dc2626'};
  const etatLabStr = {ok:'✅ Normal', warn:'⚠️ À noter', bad:'❌ Défaut'};

  const etatSortie = ct.etatSortie || {};
  const etatEntree = ct.etatEntree || {};

  function etatRow(key) {
    const eS = etatSortie[key]||'ok';
    const colorS = etatColors[eS];
    return `<tr>
      <td style="padding:3mm 3mm;border-bottom:1px solid #eee;font-weight:600;">${etatIcons[key]} ${etatLabels[key]}</td>
      <td style="padding:3mm 3mm;border-bottom:1px solid #eee;text-align:center;color:${colorS};font-weight:700;">${etatLabStr[eS]}</td>
    </tr>`;
  }

  const settings = JSON.parse(localStorage.getItem('siebn_settings')||'{}');
  const nomSociete = settings.nom || 'SIEBN';
  const adresse    = settings.adresse || '';
  const siret      = settings.siret || '';
  const tel        = settings.tel || '';
  const email      = settings.email || '';

  const nomClient = cl.societe ? `${cl.societe}${cl.nom?' — '+cl.nom+' '+(cl.prenom||''):''}` : `${cl.nom||''} ${cl.prenom||''}`.trim();

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>PV Livraison — ${ct.numero||contratId}</title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; font-family: Arial, sans-serif; }
  body { font-size: 8.5pt; color: #111; background: #fff; }
  .header { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:5mm; border-bottom:2px solid #1E3A5F; padding-bottom:3mm; }
  .logo-text { font-size:18pt; font-weight:900; color:#1E3A5F; letter-spacing:-1px; }
  .logo-sub  { font-size:7pt; color:#666; margin-top:1mm; line-height:1.5; }
  .doc-title { text-align:right; }
  .doc-title h1 { font-size:13pt; font-weight:900; color:#1E3A5F; margin:0; }
  .doc-title .num { font-size:9pt; color:#555; margin-top:1mm; }
  .doc-title .date { font-size:8pt; color:#888; margin-top:1mm; }
  .blocs { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:4mm; }
  .bloc { border:1px solid #ccc; border-radius:3px; padding:2.5mm 3mm; }
  .bloc-title { font-size:7.5pt; font-weight:800; color:#1E3A5F; border-bottom:1px solid #ddd; padding-bottom:1.5mm; margin-bottom:2mm; text-transform:uppercase; letter-spacing:0.5px; }
  .bloc p { margin:0.5mm 0; font-size:8pt; line-height:1.5; }
  .bloc .label { color:#666; }
  .section-title { background:#1E3A5F; color:#fff; font-weight:800; font-size:8.5pt; padding:2mm 3mm; margin:4mm 0 2mm; letter-spacing:0.5px; }
  table { width:100%; border-collapse:collapse; font-size:8.5pt; }
  th { background:#E8EEF5; color:#1E3A5F; padding:2mm 3mm; text-align:left; font-size:8pt; font-weight:700; }
  th.center { text-align:center; }
  .neuf-badge { background:#dcfce7; color:#16a34a; border:1px solid #86efac; border-radius:4px; padding:2mm 4mm; font-weight:800; font-size:9pt; display:inline-block; margin-bottom:3mm; }
  .notes-box { border:1px solid #ddd; border-radius:3px; padding:2.5mm 3mm; min-height:12mm; font-size:8pt; color:#444; margin-bottom:4mm; white-space:pre-wrap; }
  .notes-empty { color:#aaa; font-style:italic; }
  .sign-row { display:grid; grid-template-columns:1fr 1fr; gap:6mm; margin-top:5mm; }
  .sign-box { border:1px solid #ccc; border-radius:3px; padding:2.5mm 3mm; min-height:22mm; }
  .sign-title { font-weight:800; font-size:8pt; color:#1E3A5F; margin-bottom:1mm; }
  .sign-content { font-size:8pt; color:#333; margin-top:2mm; }
  .sign-zone { height:14mm; border-bottom:1px dashed #ccc; margin-top:2mm; }
  .sign-sub { font-size:7pt; color:#888; margin-top:1mm; }
  .mention { font-size:7pt; color:#666; border-top:1px solid #eee; padding-top:2mm; margin-top:4mm; line-height:1.6; font-style:italic; }
  #preview-bar { position:fixed; top:0; left:0; right:0; background:#1E3A5F; color:#fff; padding:8px 16px; display:flex; gap:12px; align-items:center; font-size:13px; z-index:999; }
  #preview-bar button { background:#fff; color:#1E3A5F; border:none; border-radius:5px; padding:5px 14px; font-weight:700; cursor:pointer; font-size:12px; }
  @media print { #preview-bar { display:none!important; } }
  @page { margin-bottom: 13mm; }
  @page { @bottom-right { content: counter(page); font-size: 8pt; color: #999; font-family: Arial, sans-serif; } }
</style>
</head>
<body>
<div id="preview-bar">
  <strong>📋 Procès-verbal de livraison</strong>
  <button onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  <button onclick="window.close()">✕ Fermer</button>
</div>

<div style="margin-top:12mm;">
  <!-- EN-TÊTE -->
  <div class="header">
    <div>
      <div class="logo-text">${nomSociete}</div>
      <div class="logo-sub">${adresse}${siret?'<br>SIRET : '+siret:''}${tel?'<br>Tél : '+tel:''}${email?'<br>'+email:''}</div>
    </div>
    <div class="doc-title">
      <h1>PROCÈS-VERBAL DE LIVRAISON</h1>
      <div class="num">Réf. contrat : ${ct.numero||contratId}</div>
      <div class="date">Édité le ${dateEdition}</div>
    </div>
  </div>

  <!-- BLOCS INFOS -->
  <div class="blocs">
    <div class="bloc">
      <div class="bloc-title">🚗 Véhicule</div>
      <p><span class="label">Marque / Modèle :</span> <strong>${v.marque||'—'} ${v.modele||''}</strong></p>
      <p><span class="label">Immatriculation :</span> <strong>${v.immat||'—'}</strong></p>
      <p><span class="label">VIN :</span> ${v.vin||'—'}</p>
      <p><span class="label">Couleur :</span> ${v.couleur||'—'}</p>
      <p><span class="label">Carburant :</span> ${v.carburant||'—'}</p>
    </div>
    <div class="bloc">
      <div class="bloc-title">👤 Locataire</div>
      <p><strong>${nomClient}</strong></p>
      ${cl.adresse?`<p>${cl.adresse}</p>`:''}
      ${cl.cp||cl.ville?`<p>${cl.cp||''} ${cl.ville||''}</p>`:''}
      ${cl.siret?`<p><span class="label">SIRET :</span> ${cl.siret}</p>`:''}
      ${cl.tel?`<p><span class="label">Tél :</span> ${cl.tel}</p>`:''}
      ${cl.email?`<p><span class="label">Email :</span> ${cl.email}</p>`:''}
    </div>
  </div>

  <div class="blocs">
    <div class="bloc">
      <div class="bloc-title">📄 Contrat</div>
      <p><span class="label">Type :</span> <strong>${ct.type||'LLD'}</strong></p>
      <p><span class="label">Durée :</span> ${ct.duree||'—'} mois</p>
      <p><span class="label">Début :</span> ${ct.debut?new Date(ct.debut).toLocaleDateString('fr-FR'):'—'}</p>
      <p><span class="label">Fin :</span> ${ct.fin?new Date(ct.fin).toLocaleDateString('fr-FR'):'—'}</p>
      <p><span class="label">Loyer TTC :</span> <strong>${loyerTTC.toLocaleString('fr-FR')} €/mois</strong></p>
    </div>
    <div class="bloc">
      <div class="bloc-title">📍 Livraison</div>
      <p><span class="label">Date de livraison :</span> <strong>${ct.livraison?new Date(ct.livraison).toLocaleDateString('fr-FR'):'—'}</strong></p>
      <p><span class="label">Date état sortie :</span> <strong>${dateSort}</strong></p>
      <p><span class="label">Kilométrage sortie :</span> ${ct.sortiekm?parseInt(ct.sortiekm).toLocaleString('fr-FR')+' km':'—'}</p>
      <p><span class="label">Niveau carburant :</span> ${ct.sortiecarbur||'—'}</p>
      <p><span class="label">Km forfait :</span> ${ct.kmTotal?parseInt(ct.kmTotal).toLocaleString('fr-FR')+' km':'—'}</p>
    </div>
  </div>

  <!-- ÉTAT DES ÉLÉMENTS -->
  <div class="section-title">🔍 ÉTAT DES ÉLÉMENTS</div>
  ${ct.sortieNeuf ? '<div class="neuf-badge">🆕 VÉHICULE NEUF — AUCUN DÉFAUT CONSTATÉ</div>' : ''}
  <table>
    <thead><tr>
      <th>Élément</th>
      <th class="center">État à la livraison</th>
    </tr></thead>
    <tbody>
      ${Object.keys(etatLabels).map(k=>etatRow(k)).join('')}
    </tbody>
  </table>

  <!-- OBSERVATIONS -->
  <div class="section-title">📝 OBSERVATIONS / DÉGÂTS CONSTATÉS</div>
  <div class="notes-box">${ct.sortienotes || '<span class="notes-empty">Aucune observation</span>'}</div>

  <!-- SIGNATURES -->
  <div class="section-title">✍️ SIGNATURES</div>
  <div class="sign-row">
    <div class="sign-box">
      <div class="sign-title">Pour ${nomSociete} (Bailleur)</div>
      <div class="sign-zone" style="display:flex;align-items:center;justify-content:center;"><img src="data:image/png;base64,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" style="height:13mm;max-width:55mm;object-fit:contain;"></div>
      
    </div>
    <div class="sign-box">
      <div class="sign-title">Le Locataire</div>
      <div class="sign-zone"></div>
      <div class="sign-sub">Signature précédée de la mention « Lu et approuvé »</div>
    </div>
  </div>

  <div class="mention">
    Ce procès-verbal de livraison est établi contradictoirement entre les parties et vaut état des lieux du véhicule au moment de la mise à disposition. 
    Il fait partie intégrante du contrat de location réf. ${ct.numero||contratId}. 
    Toute réserve doit être formulée par écrit dans les 48h suivant la livraison.
  </div>
</div>
</body>
</html>`;

  return html;
}

function genererPVLivraison(contratId) {
  const ct = contrats.find(x=>x.id===contratId);
  if(!ct){toast('Contrat introuvable','error');return;}
  const v  = vehicules.find(x=>x.id===ct.vehicule)||{};
  const cl = clients.find(x=>x.id===ct.client)||{};

  const dateEdition = new Date().toLocaleDateString('fr-FR');
  const dateSort = ct.sortiedate ? new Date(ct.sortiedate).toLocaleDateString('fr-FR') : '—';
  const tva = parseFloat(ct.tva)||20;
  const loyerTTC = Math.round((parseFloat(ct.loyer)||0)*(1+tva/100)*100)/100;

  const etatLabels = {carrosserie:'Carrosserie',parebrise:'Pare-brise',interieur:'Intérieur',pneus:'Pneus',eclairage:'Éclairage',mecanique:'Mécanique'};
  const etatIcons  = {carrosserie:'🚗',parebrise:'🪟',interieur:'💺',pneus:'⚙️',eclairage:'💡',mecanique:'🔧'};
  const etatColors = {ok:'#16a34a', warn:'#d97706', bad:'#dc2626'};
  const etatLabStr = {ok:'✅ Normal', warn:'⚠️ À noter', bad:'❌ Défaut'};

  const etatSortie = ct.etatSortie || {};
  const etatEntree = ct.etatEntree || {};

  function etatRow(key) {
    const eS = etatSortie[key]||'ok';
    const colorS = etatColors[eS];
    return `<tr>
      <td style="padding:3mm 3mm;border-bottom:1px solid #eee;font-weight:600;">${etatIcons[key]} ${etatLabels[key]}</td>
      <td style="padding:3mm 3mm;border-bottom:1px solid #eee;text-align:center;color:${colorS};font-weight:700;">${etatLabStr[eS]}</td>
    </tr>`;
  }

  const settings = JSON.parse(localStorage.getItem('siebn_settings')||'{}');
  const nomSociete = settings.nom || 'SIEBN';
  const adresse    = settings.adresse || '';
  const siret      = settings.siret || '';
  const tel        = settings.tel || '';
  const email      = settings.email || '';

  const nomClient = cl.societe ? `${cl.societe}${cl.nom?' — '+cl.nom+' '+(cl.prenom||''):''}` : `${cl.nom||''} ${cl.prenom||''}`.trim();

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>PV Livraison — ${ct.numero||contratId}</title>
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; font-family: Arial, sans-serif; }
  body { font-size: 8.5pt; color: #111; background: #fff; }
  .header { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:5mm; border-bottom:2px solid #1E3A5F; padding-bottom:3mm; }
  .logo-text { font-size:18pt; font-weight:900; color:#1E3A5F; letter-spacing:-1px; }
  .logo-sub  { font-size:7pt; color:#666; margin-top:1mm; line-height:1.5; }
  .doc-title { text-align:right; }
  .doc-title h1 { font-size:13pt; font-weight:900; color:#1E3A5F; margin:0; }
  .doc-title .num { font-size:9pt; color:#555; margin-top:1mm; }
  .doc-title .date { font-size:8pt; color:#888; margin-top:1mm; }
  .blocs { display:grid; grid-template-columns:1fr 1fr; gap:3mm; margin-bottom:4mm; }
  .bloc { border:1px solid #ccc; border-radius:3px; padding:2.5mm 3mm; }
  .bloc-title { font-size:7.5pt; font-weight:800; color:#1E3A5F; border-bottom:1px solid #ddd; padding-bottom:1.5mm; margin-bottom:2mm; text-transform:uppercase; letter-spacing:0.5px; }
  .bloc p { margin:0.5mm 0; font-size:8pt; line-height:1.5; }
  .bloc .label { color:#666; }
  .section-title { background:#1E3A5F; color:#fff; font-weight:800; font-size:8.5pt; padding:2mm 3mm; margin:4mm 0 2mm; letter-spacing:0.5px; }
  table { width:100%; border-collapse:collapse; font-size:8.5pt; }
  th { background:#E8EEF5; color:#1E3A5F; padding:2mm 3mm; text-align:left; font-size:8pt; font-weight:700; }
  th.center { text-align:center; }
  .neuf-badge { background:#dcfce7; color:#16a34a; border:1px solid #86efac; border-radius:4px; padding:2mm 4mm; font-weight:800; font-size:9pt; display:inline-block; margin-bottom:3mm; }
  .notes-box { border:1px solid #ddd; border-radius:3px; padding:2.5mm 3mm; min-height:12mm; font-size:8pt; color:#444; margin-bottom:4mm; white-space:pre-wrap; }
  .notes-empty { color:#aaa; font-style:italic; }
  .sign-row { display:grid; grid-template-columns:1fr 1fr; gap:6mm; margin-top:5mm; }
  .sign-box { border:1px solid #ccc; border-radius:3px; padding:2.5mm 3mm; min-height:22mm; }
  .sign-title { font-weight:800; font-size:8pt; color:#1E3A5F; margin-bottom:1mm; }
  .sign-content { font-size:8pt; color:#333; margin-top:2mm; }
  .sign-zone { height:14mm; border-bottom:1px dashed #ccc; margin-top:2mm; }
  .sign-sub { font-size:7pt; color:#888; margin-top:1mm; }
  .mention { font-size:7pt; color:#666; border-top:1px solid #eee; padding-top:2mm; margin-top:4mm; line-height:1.6; font-style:italic; }
  #preview-bar { position:fixed; top:0; left:0; right:0; background:#1E3A5F; color:#fff; padding:8px 16px; display:flex; gap:12px; align-items:center; font-size:13px; z-index:999; }
  #preview-bar button { background:#fff; color:#1E3A5F; border:none; border-radius:5px; padding:5px 14px; font-weight:700; cursor:pointer; font-size:12px; }
  @media print { #preview-bar { display:none!important; } }
</style>
</head>
<body>
<div id="preview-bar">
  <strong>📋 Procès-verbal de livraison</strong>
  <button onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  <button onclick="window.close()">✕ Fermer</button>
</div>

<div style="margin-top:12mm;">
  <!-- EN-TÊTE -->
  <div class="header">
    <div>
      <div class="logo-text">${nomSociete}</div>
      <div class="logo-sub">${adresse}${siret?'<br>SIRET : '+siret:''}${tel?'<br>Tél : '+tel:''}${email?'<br>'+email:''}</div>
    </div>
    <div class="doc-title">
      <h1>PROCÈS-VERBAL DE LIVRAISON</h1>
      <div class="num">Réf. contrat : ${ct.numero||contratId}</div>
      <div class="date">Édité le ${dateEdition}</div>
    </div>
  </div>

  <!-- BLOCS INFOS -->
  <div class="blocs">
    <div class="bloc">
      <div class="bloc-title">🚗 Véhicule</div>
      <p><span class="label">Marque / Modèle :</span> <strong>${v.marque||'—'} ${v.modele||''}</strong></p>
      <p><span class="label">Immatriculation :</span> <strong>${v.immat||'—'}</strong></p>
      <p><span class="label">VIN :</span> ${v.vin||'—'}</p>
      <p><span class="label">Couleur :</span> ${v.couleur||'—'}</p>
      <p><span class="label">Carburant :</span> ${v.carburant||'—'}</p>
    </div>
    <div class="bloc">
      <div class="bloc-title">👤 Locataire</div>
      <p><strong>${nomClient}</strong></p>
      ${cl.adresse?`<p>${cl.adresse}</p>`:''}
      ${cl.cp||cl.ville?`<p>${cl.cp||''} ${cl.ville||''}</p>`:''}
      ${cl.siret?`<p><span class="label">SIRET :</span> ${cl.siret}</p>`:''}
      ${cl.tel?`<p><span class="label">Tél :</span> ${cl.tel}</p>`:''}
      ${cl.email?`<p><span class="label">Email :</span> ${cl.email}</p>`:''}
    </div>
  </div>

  <div class="blocs">
    <div class="bloc">
      <div class="bloc-title">📄 Contrat</div>
      <p><span class="label">Type :</span> <strong>${ct.type||'LLD'}</strong></p>
      <p><span class="label">Durée :</span> ${ct.duree||'—'} mois</p>
      <p><span class="label">Début :</span> ${ct.debut?new Date(ct.debut).toLocaleDateString('fr-FR'):'—'}</p>
      <p><span class="label">Fin :</span> ${ct.fin?new Date(ct.fin).toLocaleDateString('fr-FR'):'—'}</p>
      <p><span class="label">Loyer TTC :</span> <strong>${loyerTTC.toLocaleString('fr-FR')} €/mois</strong></p>
    </div>
    <div class="bloc">
      <div class="bloc-title">📍 Livraison</div>
      <p><span class="label">Date de livraison :</span> <strong>${ct.livraison?new Date(ct.livraison).toLocaleDateString('fr-FR'):'—'}</strong></p>
      <p><span class="label">Date état sortie :</span> <strong>${dateSort}</strong></p>
      <p><span class="label">Kilométrage sortie :</span> ${ct.sortiekm?parseInt(ct.sortiekm).toLocaleString('fr-FR')+' km':'—'}</p>
      <p><span class="label">Niveau carburant :</span> ${ct.sortiecarbur||'—'}</p>
      <p><span class="label">Km forfait :</span> ${ct.kmTotal?parseInt(ct.kmTotal).toLocaleString('fr-FR')+' km':'—'}</p>
    </div>
  </div>

  <!-- ÉTAT DES ÉLÉMENTS -->
  <div class="section-title">🔍 ÉTAT DES ÉLÉMENTS</div>
  ${ct.sortieNeuf ? '<div class="neuf-badge">🆕 VÉHICULE NEUF — AUCUN DÉFAUT CONSTATÉ</div>' : ''}
  <table>
    <thead><tr>
      <th>Élément</th>
      <th class="center">État à la livraison</th>
    </tr></thead>
    <tbody>
      ${Object.keys(etatLabels).map(k=>etatRow(k)).join('')}
    </tbody>
  </table>

  <!-- OBSERVATIONS -->
  <div class="section-title">📝 OBSERVATIONS / DÉGÂTS CONSTATÉS</div>
  <div class="notes-box">${ct.sortienotes || '<span class="notes-empty">Aucune observation</span>'}</div>

  <!-- SIGNATURES -->
  <div class="section-title">✍️ SIGNATURES</div>
  <div class="sign-row">
    <div class="sign-box">
      <div class="sign-title">Pour ${nomSociete} (Bailleur)</div>
      <div class="sign-zone" style="display:flex;align-items:center;justify-content:center;"><img src="data:image/png;base64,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" style="height:13mm;max-width:55mm;object-fit:contain;"></div>
      
    </div>
    <div class="sign-box">
      <div class="sign-title">Le Locataire</div>
      <div class="sign-zone"></div>
      <div class="sign-sub">Signature précédée de la mention « Lu et approuvé »</div>
    </div>
  </div>

  <div class="mention">
    Ce procès-verbal de livraison est établi contradictoirement entre les parties et vaut état des lieux du véhicule au moment de la mise à disposition. 
    Il fait partie intégrante du contrat de location réf. ${ct.numero||contratId}. 
    Toute réserve doit être formulée par écrit dans les 48h suivant la livraison.
  </div>
</div>
</body>
</html>`;

  const win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
}
