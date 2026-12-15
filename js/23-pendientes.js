// LR Descartables — Pendientes del local (v175)
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).
//
// Tres listas simples para anotar al paso: Comprar / ideas · Para separar · Para charlar.
//  • Cada renglón es un documento propio en la colección "pendientesLocal" de la nube,
//    APARTE de sistema/datos: anotar, tachar o borrar acá nunca toca ventas ni cuentas.
//  • Lo tachado se borra solo al día siguiente (no se guarda historial).
//  • Lo ven los dos perfiles (Local y Administrativo) al mismo tiempo.

const FS_PENDIENTES = firestore.collection('pendientesLocal');
const PEND_LISTAS = {
  comprar: {titulo:'🛒 Comprar / ideas', color:'#2e7d32', ayuda:'Cosas que faltan en el local (fibrones, lavandina…) o ideas. La cantidad es opcional.'},
  separar: {titulo:'📦 Para separar',    color:'#1565c0', ayuda:'Productos para armar paquetes (x10, x50, x100…) y vender en el local.'},
  charlar: {titulo:'💬 Para charlar',    color:'#6a3fb5', ayuda:'Temas para hablar. "Con quién" es opcional.'}
};
let pendItems = new Map();     // id → item
let _pendUnsub = null;
let _pendLimpiado = false;
let _pendProdSel = null;       // producto elegido en "Para separar"

function _pendEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function _pendHoy(){ return toISODateLocal(new Date()); }

function iniciarPendientes(){
  if(_pendUnsub) return;
  try{
    _pendUnsub = FS_PENDIENTES.onSnapshot(function(snap){
      snap.docChanges().forEach(function(ch){
        if(ch.type==='removed') pendItems.delete(ch.doc.id);
        else pendItems.set(ch.doc.id, Object.assign({id:ch.doc.id}, ch.doc.data()));
      });
      if(!_pendLimpiado){ _pendLimpiado=true; _pendBorrarViejos(); }
      _pendRefrescar();
    }, function(e){ console.warn('Pendientes: no se pudieron leer', e); });
  }catch(e){ console.warn('Pendientes:', e); }
}

// Lo tachado un día anterior se borra solo (lo hace la primera compu que abre el sistema).
function _pendBorrarViejos(){
  const hoy=_pendHoy();
  pendItems.forEach(function(it, id){
    if(it.hecho && it.hechoDia && it.hechoDia < hoy){
      FS_PENDIENTES.doc(id).delete().catch(function(){});
    }
  });
}

function _pendRefrescar(){
  actualizarBadgePendientes();
  const sec=document.getElementById('s-pendientes');
  if(sec && sec.classList.contains('active')) renderPendientes();
  const ini=document.getElementById('il-pendientes');
  if(ini) ini.innerHTML=htmlResumenPendientes();
}

function _pendContar(){
  const c={comprar:0, separar:0, charlar:0, total:0};
  pendItems.forEach(function(it){ if(!it.hecho && c[it.lista]!==undefined){ c[it.lista]++; c.total++; } });
  return c;
}

function actualizarBadgePendientes(){
  const b=document.getElementById('badge-pendientes'); if(!b) return;
  const n=_pendContar().total;
  b.textContent=n; b.style.display = n>0 ? 'inline' : 'none';
}

function htmlResumenPendientes(){
  const c=_pendContar();
  const fila=(txt,n)=>`<div class="stat-row"><span>${txt}</span><span style="font-weight:600">${n}</span></div>`;
  return `<div style="cursor:pointer" onclick="nav('pendientes')" title="Ver pendientes">`
    + fila('🛒 Para comprar', c.comprar) + fila('📦 Para separar', c.separar) + fila('💬 Para charlar', c.charlar)
    + '</div>';
}

function _pendCuando(ts){
  if(!ts) return '';
  const d=new Date(ts); const iso=toISODateLocal(d);
  const ayer=new Date(); ayer.setDate(ayer.getDate()-1);
  const hh=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  if(iso===_pendHoy()) return 'hoy '+hh;
  if(iso===toISODateLocal(ayer)) return 'ayer '+hh;
  return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+' '+hh;
}

function _pendRenglon(it){
  let extra='';
  if(it.lista==='comprar' && it.cant) extra=`<span class="pend-pill" style="background:var(--green-bg);color:var(--green-text)">×${_pendEsc(it.cant)}</span>`;
  if(it.lista==='separar'){
    if(it.como) extra+=`<span class="pend-pill" style="background:var(--blue-bg);color:var(--blue-text)">${_pendEsc(it.como)}</span>`;
    if(it.paquetes) extra+=`<span class="pend-pill" style="background:var(--bg3);color:var(--text)">${_pendEsc(it.paquetes)} paquete${+it.paquetes===1?'':'s'}</span>`;
  }
  if(it.lista==='charlar' && it.conQuien) extra=`<span class="pend-pill" style="background:var(--purple-bg);color:var(--purple-text)">con ${_pendEsc(it.conQuien)}</span>`;
  return `<div class="pend-it${it.hecho?' hecho':''}">
    <button class="pend-chk${it.hecho?' on':''}" onclick="pendMarcar('${it.id}')" title="${it.hecho?'Destachar':'Marcar como hecho'}">${it.hecho?'✓':''}</button>
    <div class="pend-cuerpo"><div><span class="pend-txt">${_pendEsc(it.texto)}</span> ${extra}</div>
      <div class="pend-meta">${_pendEsc(it.quien||'')}${it.quien?' · ':''}${_pendCuando(it.creada)}${it.hecho?' · se borra mañana':''}</div></div>
    <button class="pend-x" onclick="pendBorrar('${it.id}')" title="Borrar">✕</button>
  </div>`;
}

function _pendFormulario(lista){
  const enter=`onkeydown="if(event.key==='Enter'){event.preventDefault();pendAgregar('${lista}')}"`;
  if(lista==='comprar') return `
    <input type="text" id="pend-in-comprar" placeholder="¿Qué falta? (o una idea)" style="flex:1;min-width:0" ${enter}>
    <input type="text" id="pend-in-comprar-cant" placeholder="Cant." style="width:70px" ${enter}>`;
  if(lista==='separar') return `
    <div style="position:relative;flex:1;min-width:0">
      <input type="text" id="pend-in-separar" placeholder="🔍 Buscar producto…" autocomplete="off" style="width:100%"
        oninput="_pendProdSel=null;pendBuscarProducto()" onfocus="pendBuscarProducto()" onblur="setTimeout(function(){var d=document.getElementById('pend-dd');if(d)d.style.display='none'},150)"
        onkeydown="pendTeclaProducto(event)">
      <div class="prod-dropdown" id="pend-dd"></div>
    </div>
    <input type="text" id="pend-in-separar-como" list="pend-dl-como" placeholder="x10" style="width:66px" ${enter}>
    <input type="number" id="pend-in-separar-paq" placeholder="Paq." min="1" style="width:64px" ${enter}>`;
  return `
    <input type="text" id="pend-in-charlar" placeholder="Tema" style="flex:1;min-width:0" ${enter}>
    <input type="text" id="pend-in-charlar-con" list="pend-dl-con" placeholder="¿Con quién?" style="width:110px" ${enter}>`;
}

function renderPendientes(){
  const cont=document.getElementById('pend-grid'); if(!cont) return;
  // Guardar lo que se está escribiendo para no perderlo si llega un cambio de la otra compu
  const foco=document.activeElement && document.activeElement.id;
  const valores={};
  cont.querySelectorAll('input').forEach(function(i){ valores[i.id]=i.value; });
  const c=_pendContar();
  const conocidos=new Set(['Todos']);
  pendItems.forEach(function(it){ if(it.conQuien) conocidos.add(it.conQuien); });
  let html='';
  Object.keys(PEND_LISTAS).forEach(function(lista){
    const L=PEND_LISTAS[lista];
    const items=[...pendItems.values()].filter(it=>it.lista===lista)
      .sort((a,b)=> (a.hecho?1:0)-(b.hecho?1:0) || (a.creada||0)-(b.creada||0));
    html+=`<div class="pend-col">
      <div class="pend-head" style="background:${L.color}"><span>${L.titulo}</span><span class="pend-cnt">${c[lista]} pendiente${c[lista]===1?'':'s'}</span></div>
      <div class="pend-form">${_pendFormulario(lista)}<button class="btn btn-primary pend-add" onclick="pendAgregar('${lista}')" title="Agregar">+</button></div>
      <div class="pend-lista">${items.length ? items.map(_pendRenglon).join('') : '<div class="pend-vacio">Nada por ahora</div>'}</div>
      <div class="pend-ayuda">${L.ayuda}</div>
    </div>`;
  });
  html+=`<datalist id="pend-dl-como"><option value="x10"><option value="x25"><option value="x50"><option value="x100"></datalist>
    <datalist id="pend-dl-con">${[...conocidos].map(n=>`<option value="${_pendEsc(n)}">`).join('')}</datalist>`;
  cont.innerHTML=html;
  Object.keys(valores).forEach(function(id){ const i=document.getElementById(id); if(i) i.value=valores[id]; });
  if(foco){ const f=document.getElementById(foco); if(f){ f.focus(); try{ const n=f.value.length; f.setSelectionRange(n,n); }catch(e){} } }
}

// ── Buscar producto (lista "Para separar") ──
function pendBuscarProducto(){
  const inp=document.getElementById('pend-in-separar'), dd=document.getElementById('pend-dd');
  if(!inp||!dd) return;
  const q=(inp.value||'').toLowerCase().trim();
  if(!q){ dd.style.display='none'; return; }
  const m=(db.productos||[]).filter(p=>p.nombre && p.nombre.toLowerCase().includes(q)).slice(0,10);
  if(!m.length){ dd.style.display='none'; return; }
  dd.innerHTML=m.map(p=>`<div class="prod-dropdown-item" onmousedown="pendElegirProducto(event,${p.id})"><span class="prod-nombre">${_pendEsc(p.nombre)}</span><span class="prod-cat">${_pendEsc(p.cat||'')}</span></div>`).join('');
  dd.style.display='block';
}
function pendElegirProducto(e, pid){
  if(e) e.preventDefault();
  const p=(db.productos||[]).find(x=>x.id===pid); if(!p) return;
  _pendProdSel=p.id;
  document.getElementById('pend-in-separar').value=p.nombre;
  document.getElementById('pend-dd').style.display='none';
  const como=document.getElementById('pend-in-separar-como'); if(como) como.focus();
}
function pendTeclaProducto(ev){
  if(ev.key!=='Enter') return;
  ev.preventDefault();
  const dd=document.getElementById('pend-dd');
  // Enter con la lista abierta elige el primero; si no, agrega lo escrito
  if(dd && dd.style.display==='block' && !_pendProdSel){
    const primero=dd.querySelector('.prod-dropdown-item');
    if(primero){ primero.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true})); return; }
  }
  pendAgregar('separar');
}

// ── Agregar / marcar / borrar ──
function _pendQuien(){
  return (typeof PERFILES!=='undefined' && usuarioActual && PERFILES[usuarioActual]) ? PERFILES[usuarioActual].nombre : '';
}
async function pendAgregar(lista){
  const v=id=>{ const el=document.getElementById(id); return el ? el.value.trim() : ''; };
  const it={lista, texto:'', hecho:false, hechoDia:'', creada:Date.now(), quien:_pendQuien()};
  if(lista==='comprar'){ it.texto=v('pend-in-comprar'); it.cant=v('pend-in-comprar-cant'); }
  if(lista==='separar'){ it.texto=v('pend-in-separar'); it.como=v('pend-in-separar-como'); it.paquetes=v('pend-in-separar-paq'); if(_pendProdSel) it.prodId=_pendProdSel; }
  if(lista==='charlar'){ it.texto=v('pend-in-charlar'); it.conQuien=v('pend-in-charlar-con'); }
  if(!it.texto){ const f=document.getElementById('pend-in-'+lista); if(f) f.focus(); return; }
  const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  // limpiar el formulario y dejar el cursor listo para anotar otra cosa
  document.querySelectorAll('#pend-grid input[id^="pend-in-'+lista+'"]').forEach(function(i){ i.value=''; });
  _pendProdSel=null;
  pendItems.set(id, Object.assign({id}, it)); _pendRefrescar();
  const f=document.getElementById('pend-in-'+lista); if(f) f.focus();
  try{ await FS_PENDIENTES.doc(id).set(it); }
  catch(e){ pendItems.delete(id); _pendRefrescar(); alert('No se pudo guardar (revisá internet).'); }
}
async function pendMarcar(id){
  const antes=pendItems.get(id); if(!antes) return;
  const cambios = antes.hecho ? {hecho:false, hechoDia:''} : {hecho:true, hechoDia:_pendHoy()};
  pendItems.set(id, Object.assign({}, antes, cambios)); _pendRefrescar();
  try{ await FS_PENDIENTES.doc(id).update(cambios); }
  catch(e){ pendItems.set(id, antes); _pendRefrescar(); alert('No se pudo guardar el cambio (revisá internet).'); }
}
async function pendBorrar(id){
  const antes=pendItems.get(id); if(!antes) return;
  pendItems.delete(id); _pendRefrescar();
  try{ await FS_PENDIENTES.doc(id).delete(); }
  catch(e){ pendItems.set(id, antes); _pendRefrescar(); alert('No se pudo borrar (revisá internet).'); }
}
