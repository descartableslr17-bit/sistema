// LR Descartables — tablero semanal de Envíos (v169)
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).
//
// Arriba de Envíos: una columna por día (lunes a viernes) de la semana elegida.
//  • Los envíos aparecen solos según su fecha de envío (venta.fechaEnvio), con su estado.
//  • Tareas a mano (proveedores, cobranzas, etc.) en la colección propia "tareasSemana" de la nube.
//    Va aparte a propósito: las versiones anteriores (v167 del local) no la conocen y no se ven afectadas.
//  • Arrastrando una tarjeta a otro día se cambia su fecha. En un envío se usa la misma operación
//    segura que al editar la fecha de un remito (editarRemitoAtomico), que cambia remito y venta.

const FS_TAREAS_SEMANA = firestore.collection('tareasSemana');
const TS_COLORES = ['', '#c99af0', '#7fc8f8', '#f6c453', '#f28b82', '#81c995'];
const TS_DIAS = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
let tsSemanaOffset = 0;              // 0 = esta semana, -1 la anterior, +1 la siguiente
let tsTareas = new Map();            // id → tarea
let _tsUnsub = null;
let _tsAgregandoEn = null;           // fecha ISO de la columna donde se está escribiendo una tarea
let _tsArrastre = null;              // {tipo:'envio'|'tarea', id}

function _tsISO(d){ return toISODateLocal(d); }
function _tsLunes(offset){
  const d=new Date(); d.setHours(12,0,0,0);
  const dia=(d.getDay()+6)%7;           // 0 = lunes
  d.setDate(d.getDate()-dia+7*(offset||0));
  return d;
}
function _tsDiasDeSemana(offset){
  const l=_tsLunes(offset); const out=[];
  for(let i=0;i<7;i++){ const d=new Date(l); d.setDate(l.getDate()+i); out.push({iso:_tsISO(d), nombre:TS_DIAS[i], d}); }
  return out;
}
function _tsEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function iniciarTareasSemana(){
  if(_tsUnsub) return;
  // solo las de los últimos 120 días en adelante (las viejas no se leen: ahorra cupo de la nube)
  const desde=new Date(); desde.setDate(desde.getDate()-120);
  try{
    _tsUnsub = FS_TAREAS_SEMANA.where('fecha','>=',_tsISO(desde)).onSnapshot(function(snap){
      snap.docChanges().forEach(function(ch){
        const t=ch.doc.data();
        if(ch.type==='removed') tsTareas.delete(ch.doc.id); else tsTareas.set(ch.doc.id, Object.assign({id:ch.doc.id}, t));
      });
      renderTableroSemanal();
    }, function(e){ console.warn('Tareas de la semana: no se pudieron leer', e); });
  }catch(e){ console.warn('Tareas de la semana:', e); }
}

function _tsEnviosPorDia(){
  const m=new Map();
  (db.ventas||[]).forEach(v=>{
    if(v.canal!=='envios' || v.estado==='anulada' || !v.fechaEnvio) return;
    if(!m.has(v.fechaEnvio)) m.set(v.fechaEnvio, []);
    m.get(v.fechaEnvio).push(v);
  });
  return m;
}
function _tsTarjetaEnvio(v){
  const cli=(db.clientes||[]).find(c=>c.id===v.clienteId);
  const rem=(db.remitos||[]).find(r=>r.ventaId===v.id);
  const est=estadoEnvioNormalizado(v);
  const chip=est==='entregado'?'<span class="ts-chip ts-entr">Entregado</span>':est==='preparado'?'<span class="ts-chip ts-prep">Preparado</span>':'<span class="ts-chip ts-pend">Pendiente</span>';
  return `<div class="ts-card" draggable="true" ondragstart="tsEmpezarArrastre(event,'envio',${v.id})" ondragend="tsTerminarArrastre()" onclick="abrirMenuEnvio(event,${v.id})" title="Tocá para ver acciones · Arrastrá para cambiar el día">
    <div class="ts-t">${est==='entregado'?'<span class="ts-ok">✓</span>':''}${_tsEsc(cli?cli.nombre:'Consumidor final')}</div>
    <div class="ts-s">${chip}${rem?`<span class="ts-rem">REM-${String(rem.id).padStart(4,'0')}</span>`:''}<span class="ts-monto">${fmt(v.total||0)}</span></div>
  </div>`;
}
function _tsTarjetaTarea(t){
  return `<div class="ts-card ts-tarea${t.hecha?' ts-hecha':''}" draggable="true" ondragstart="tsEmpezarArrastre(event,'tarea','${t.id}')" ondragend="tsTerminarArrastre()">
    ${t.color?`<div class="ts-etq" style="background:${t.color}"></div>`:''}
    <div class="ts-t">
      <input type="checkbox" ${t.hecha?'checked':''} onclick="event.stopPropagation()" onchange="tsMarcarTarea('${t.id}',this.checked)" title="Marcar como hecha">
      <span class="ts-texto">${_tsEsc(t.texto)}</span>
    </div>
    <div class="ts-acc">
      <button onclick="event.stopPropagation();tsElegirDia('tarea','${t.id}')" title="Cambiar día">📅</button>
      <button onclick="tsColorTarea('${t.id}')" title="Cambiar color">🎨</button>
      <button onclick="tsEditarTarea('${t.id}')" title="Editar">✏️</button>
      <button onclick="tsBorrarTarea('${t.id}')" title="Borrar">🗑</button>
    </div>
  </div>`;
}

function renderTableroSemanal(){
  const cont=document.getElementById('tablero-semanal');
  if(!cont) return;
  iniciarTareasSemana();
  const dias=_tsDiasDeSemana(tsSemanaOffset);
  const hoy=isoHoy();
  const envios=_tsEnviosPorDia();
  const tareasPorDia=new Map();
  tsTareas.forEach(t=>{ if(!tareasPorDia.has(t.fecha)) tareasPorDia.set(t.fecha,[]); tareasPorDia.get(t.fecha).push(t); });
  // sábado y domingo solo aparecen si esa semana tienen algo
  const finde=dias.slice(5).filter(d=>(envios.get(d.iso)||[]).length || (tareasPorDia.get(d.iso)||[]).length);
  const visibles=dias.slice(0,5).concat(finde);
  const fmtCorto=d=>String(d.d.getDate()).padStart(2,'0')+'/'+String(d.d.getMonth()+1).padStart(2,'0');
  const meses=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const l=dias[0].d, v=dias[4].d;
  const titulo = l.getMonth()===v.getMonth() ? `Semana del ${l.getDate()} al ${v.getDate()} de ${meses[v.getMonth()]}` : `Semana del ${l.getDate()} de ${meses[l.getMonth()]} al ${v.getDate()} de ${meses[v.getMonth()]}`;
  const cols=visibles.map(d=>{
    const ev=(envios.get(d.iso)||[]).slice().sort((a,b)=>(a.hora||'').localeCompare(b.hora||''));
    const ta=(tareasPorDia.get(d.iso)||[]).slice().sort((a,b)=>(a.orden||0)-(b.orden||0) || (a.creada||0)-(b.creada||0));
    const agregando=_tsAgregandoEn===d.iso;
    return `<div class="ts-col${d.iso===hoy?' ts-hoy':''}" ondragover="tsSobreColumna(event)" ondragleave="this.classList.remove('ts-sobre')" ondrop="tsSoltar(event,'${d.iso}')">
      <h4><span>${d.nombre} <span class="ts-fecha">${fmtCorto(d)}${d.iso===hoy?' · hoy':''}</span></span><span class="ts-n">${ev.length+ta.length}</span></h4>
      ${ta.filter(t=>!t.hecha).map(_tsTarjetaTarea).join('')}
      ${ev.map(_tsTarjetaEnvio).join('')}
      ${ta.filter(t=>t.hecha).map(_tsTarjetaTarea).join('')}
      ${agregando
        ? `<div class="ts-nueva"><input type="text" id="ts-input-nueva" placeholder="Ej: PROVEEDOR GUELL" onkeydown="if(event.key==='Enter')tsGuardarNueva('${d.iso}');if(event.key==='Escape')tsCancelarNueva()"><div style="display:flex;gap:6px;margin-top:6px"><button class="btn btn-primary" style="padding:4px 10px;font-size:12px" onclick="tsGuardarNueva('${d.iso}')">Agregar</button><button class="btn" style="padding:4px 10px;font-size:12px" onclick="tsCancelarNueva()">Cancelar</button></div></div>`
        : `<div class="ts-add" onclick="tsAgregarEn('${d.iso}')">＋ Añadir tarea</div>`}
    </div>`;
  }).join('');
  cont.innerHTML=`<div class="ts-barra">
      <button class="btn" onclick="tsCambiarSemana(-1)" title="Semana anterior">◀</button>
      <b>${titulo}</b>
      <button class="btn" onclick="tsCambiarSemana(1)" title="Semana siguiente">▶</button>
      ${tsSemanaOffset!==0?'<button class="btn" onclick="tsCambiarSemana(0)">Hoy</button>':''}
      <span class="ts-ayuda">Arrastrá una tarjeta a otro día para cambiarle la fecha</span>
    </div>
    <div class="ts-tablero" style="grid-template-columns:repeat(${visibles.length},minmax(170px,1fr))">${cols}</div>`;
  if(_tsAgregandoEn){ const i=document.getElementById('ts-input-nueva'); if(i) i.focus(); }
}

function tsCambiarSemana(delta){ tsSemanaOffset = delta===0 ? 0 : tsSemanaOffset+delta; _tsAgregandoEn=null; renderTableroSemanal(); }

// ── Tareas a mano ──
function tsAgregarEn(fecha){ _tsAgregandoEn=fecha; renderTableroSemanal(); }
function tsCancelarNueva(){ _tsAgregandoEn=null; renderTableroSemanal(); }
async function tsGuardarNueva(fecha){
  const inp=document.getElementById('ts-input-nueva');
  const texto=(inp&&inp.value||'').trim();
  if(!texto){ tsCancelarNueva(); return; }
  const id='t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const tarea={fecha, texto, hecha:false, color:'', creada:Date.now(), orden:Date.now()};
  _tsAgregandoEn=null;
  tsTareas.set(id, Object.assign({id}, tarea)); renderTableroSemanal();   // se ve al instante
  try{ await FS_TAREAS_SEMANA.doc(id).set(tarea); }
  catch(e){ tsTareas.delete(id); renderTableroSemanal(); alert('No se pudo guardar la tarea (revisá internet).'); }
}
async function _tsActualizar(id, cambios){
  const antes=tsTareas.get(id); if(!antes) return;
  tsTareas.set(id, Object.assign({}, antes, cambios)); renderTableroSemanal();
  try{ await FS_TAREAS_SEMANA.doc(id).update(cambios); }
  catch(e){ tsTareas.set(id, antes); renderTableroSemanal(); alert('No se pudo guardar el cambio (revisá internet).'); }
}
function tsMarcarTarea(id, hecha){ _tsActualizar(id, {hecha:!!hecha}); }
function tsColorTarea(id){ const t=tsTareas.get(id); if(!t) return; const i=TS_COLORES.indexOf(t.color||''); _tsActualizar(id, {color:TS_COLORES[(i+1)%TS_COLORES.length]}); }
function tsEditarTarea(id){ const t=tsTareas.get(id); if(!t) return; const nuevo=prompt('Tarea:', t.texto); if(nuevo===null) return; const x=nuevo.trim(); if(x && x!==t.texto) _tsActualizar(id, {texto:x}); }
async function tsBorrarTarea(id){
  const t=tsTareas.get(id); if(!t) return;
  if(!confirm('¿Borrar la tarea "'+t.texto+'"?')) return;
  tsTareas.delete(id); renderTableroSemanal();
  try{ await FS_TAREAS_SEMANA.doc(id).delete(); }
  catch(e){ tsTareas.set(id,t); renderTableroSemanal(); alert('No se pudo borrar (revisá internet).'); }
}

// ── Arrastrar y soltar ──
function tsEmpezarArrastre(ev, tipo, id){
  _tsArrastre={tipo, id};
  try{ ev.dataTransfer.effectAllowed='move'; ev.dataTransfer.setData('text/plain', tipo+':'+id); }catch(e){}
  setTimeout(()=>{ if(ev.target && ev.target.classList) ev.target.classList.add('ts-arrastrando'); },0);
}
function tsTerminarArrastre(){ _tsArrastre=null; document.querySelectorAll('.ts-arrastrando,.ts-sobre').forEach(e=>e.classList.remove('ts-arrastrando','ts-sobre')); }
function tsSobreColumna(ev){ if(!_tsArrastre) return; ev.preventDefault(); ev.currentTarget.classList.add('ts-sobre'); }
async function tsSoltar(ev, fecha){
  ev.preventDefault();
  const a=_tsArrastre; tsTerminarArrastre();
  if(!a) return;
  if(a.tipo==='tarea'){ const t=tsTareas.get(a.id); if(t && t.fecha!==fecha) _tsActualizar(a.id, {fecha, orden:Date.now()}); return; }
  await tsMoverEnvio(a.id, fecha);
}
async function tsMoverEnvio(ventaId, fecha){
  const v=(db.ventas||[]).find(x=>x.id===ventaId);
  if(!v || v.fechaEnvio===fecha) return;
  const rem=(db.remitos||[]).find(r=>r.ventaId===ventaId);
  try{
    if(rem){
      // misma operación segura que al editar la fecha de un remito: cambia remito y venta juntos
      const base={id:rem.id, dir:rem.dir||'', fechaEnvio:v.fechaEnvio||rem.fechaEnvio||'', obs:rem.obs||''};
      const nuevos={dir:base.dir, fechaEnvio:fecha, obs:base.obs};
      const r=await editarRemitoAtomico(rem.id, nuevos, base, Date.now());
      reflejarEdicionRemitoLocal(r);
    } else if(esVentaEnColeccionNueva(v)){
      await FS_VENTAS_NUEVAS.doc(String(ventaId)).update({fechaEnvio:fecha});
      const vn=ventasNuevasPorId.get(ventaId); if(vn) vn.fechaEnvio=fecha;
      reconstruirVentasUnificadas();
    } else {
      v.fechaEnvio=fecha; guardarDB();
    }
    renderEnvios();
    const d=new Date(fecha+'T12:00:00');
    toast('📅 Envío pasado al '+TS_DIAS[(d.getDay()+6)%7].toLowerCase()+' '+isoFecha(fecha));
  }catch(e){
    console.error('No se pudo mover el envío:', e);
    if(e && e.code==='remito-conflicto') alert('Otra computadora cambió este envío recién. Se actualizó la pantalla; probá de nuevo.');
    else alert('No se pudo cambiar el día del envío (revisá internet). No se cambió nada.');
    renderEnvios();
  }
}

// v170 — Cambiar de día sin arrastrar (en el celular no se puede arrastrar)
function tsElegirDia(tipo, id){
  const ant=document.getElementById('ts-elegir-dia'); if(ant) ant.remove();
  const actual = tipo==='envio' ? (((db.ventas||[]).find(v=>v.id===id)||{}).fechaEnvio||'') : ((tsTareas.get(id)||{}).fecha||'');
  const dias=_tsDiasDeSemana(tsSemanaOffset).concat(_tsDiasDeSemana(tsSemanaOffset+1).slice(0,5));
  const fmtCorto=d=>String(d.d.getDate()).padStart(2,'0')+'/'+String(d.d.getMonth()+1).padStart(2,'0');
  const caja=document.createElement('div'); caja.id='ts-elegir-dia'; caja.className='modal-overlay open';
  caja.innerHTML='<div class="modal" style="width:340px"><h3>📅 ¿Para qué día?</h3>'
    + dias.map((d,i)=>(i===7?'<div style="font-size:11px;color:var(--text3);margin:10px 0 4px">Semana siguiente</div>':'')
      + `<button class="btn" style="width:100%;justify-content:space-between;margin-bottom:6px;${d.iso===actual?'border-color:var(--envios);font-weight:600':''}" onclick="tsElegido('${tipo}','${id}','${d.iso}')"><span>${d.nombre}</span><span style="color:var(--text3)">${fmtCorto(d)}${d.iso===actual?' · ahora':''}</span></button>`).join('')
    + '<div style="display:flex;gap:6px;margin-top:10px"><input type="date" id="ts-otra-fecha" style="flex:1"><button class="btn" onclick="const f=document.getElementById(\'ts-otra-fecha\').value; if(f) tsElegido(\''+tipo+'\',\''+id+'\',f)">Otra fecha</button></div>'
    + '<div class="modal-footer"><button class="btn" onclick="document.getElementById(\'ts-elegir-dia\').remove()">Cancelar</button></div></div>';
  caja.addEventListener('click', e=>{ if(e.target===caja) caja.remove(); });
  document.body.appendChild(caja);
}
function tsElegido(tipo, id, fecha){
  const c=document.getElementById('ts-elegir-dia'); if(c) c.remove();
  if(tipo==='envio') tsMoverEnvio(+id, fecha);
  else { const t=tsTareas.get(id); if(t && t.fecha!==fecha) _tsActualizar(id, {fecha, orden:Date.now()}); }
}
