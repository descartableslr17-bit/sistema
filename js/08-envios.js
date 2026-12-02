// LR Descartables — envios
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── PASAR VENTA A ENVÍOS (v098) ──
// Cambia el canal de una venta de Local a Envíos y le crea el remito con
// la dirección que faltaba (nunca se generó porque en su momento se
// cargó como venta de local). No toca productos, precios, stock, pagos
// ni cuenta corriente — solo agrega el remito y corrige canal/fechaEnvio.
// Solo disponible para ventas que ya viven en la colección nueva
// (ventasNuevas): son las recientes, que es el caso real que motivó esto;
// una venta más vieja se corrige a mano.
let _pasarEnviosVentaId = null;
function abrirModalPasarAEnvios(id){
  const v = db.ventas.find(function(x){return x.id===id;});
  if(!v){ toast('No se encontró la venta'); return; }
  if(v.canal==='envios'){ toast('Esta venta ya es de Envíos'); return; }
  if(!esVentaEnColeccionNueva(v)){
    alert('Esta acción solo está disponible para ventas recientes. Para una venta más antigua, corregí el canal a mano desde "Editar".');
    return;
  }
  _pasarEnviosVentaId = id;
  document.getElementById('pe-dir').value='';
  document.getElementById('pe-fecha').value=isoHoy();
  document.getElementById('pe-obs').value='';
  // Bug real: si un intento anterior se colgó o falló, el botón quedaba en "Guardando..." (deshabilitado) para siempre, porque acá solo se limpiaban los c… (historial no publicado: 08-envios.md)
  const btnConf=document.getElementById('pe-btn-confirmar');
  if(btnConf){ btnConf.disabled=false; btnConf.textContent='Confirmar'; }
  document.getElementById('modal-pasar-envios').style.display='flex';
  document.getElementById('modal-pasar-envios').classList.add('open'); // v106 (ver abrirModalListasPrecios)
}
function cerrarModalPasarEnvios(){
  document.getElementById('modal-pasar-envios').style.display='none';
  document.getElementById('modal-pasar-envios').classList.remove('open'); // v106
  _pasarEnviosVentaId=null;
}
// Hace la escritura real, atómica: agrega el remito (arrayUnion) y
// actualiza la venta en ventasNuevas, todo en una sola transacción —
// mismo criterio que ya usan agregarCierreCajaSeguro/descontarStockSeguro/
// crearVentaEnColeccionSegura (v095/v096): también bumpea _lastModified,
// para que un guardado común de otra computadora no pise esto en silencio.
async function pasarVentaAEnviosSeguro(id, dir, fechaEnvio, obs){
  const v = db.ventas.find(function(x){return x.id===id;});
  if(!v) throw new Error('Venta no encontrada');
  const resultado = await firestore.runTransaction(async function(transaction){
    const docContadoresAux = await transaction.get(FS_CONTADORES_AUX);
    const docPrincipal = await transaction.get(FS_DOC);
    if(!docPrincipal.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const auxData = docContadoresAux.exists ? docContadoresAux.data() : {};
    const remId = (typeof auxData.rem==='number') ? auxData.rem
      : ((db.next && typeof db.next.rem==='number') ? db.next.rem : 1);
    const nuevoRemito = {
      id: remId, ventaId: id, canal: 'envios', fecha: isoHoy(),
      clienteId: v.clienteId||null, dir: dir, fechaEnvio: fechaEnvio, obs: obs||'',
      items: v.items||[], total: v.total||0, pago: v.pago||'', estado: 'emitido'
    };
    const nuevoLastModified = Date.now();
    transaction.set(FS_CONTADORES_AUX, Object.assign({_actualizado: Date.now()}, {rem: remId+1}), {merge:true});
    // El remito pasa a su propio documento en remitosNuevos, en vez de arrayUnion sobre sistema/datos (mismo criterio que crearVentaEnColeccionSegura)… (historial no publicado: 08-envios.md)
    transaction.update(FS_DOC, { _lastModified: nuevoLastModified });
    transaction.set(FS_REMITOS_NUEVOS.doc(String(remId)), nuevoRemito);
    const ventaActualizada = Object.assign({}, v, {canal:'envios', fechaEnvio: fechaEnvio});
    transaction.set(FS_VENTAS_NUEVAS.doc(String(id)), ventaActualizada);
    return {nuevoRemito, nuevoLastModified};
  });
  // Reflejar localmente recién con la escritura remota ya confirmada.
  v.canal='envios';
  v.fechaEnvio=fechaEnvio;
  remitosNuevosPorId.set(resultado.nuevoRemito.id, resultado.nuevoRemito);
  reconstruirRemitosUnificados();
  db._lastModified = resultado.nuevoLastModified;
  ventasNuevasPorId.set(id, Object.assign({}, ventasNuevasPorId.get(id), {canal:'envios', fechaEnvio: fechaEnvio}));
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
  return resultado;
}
async function confirmarPasarAEnviosUI(){
  const id=_pasarEnviosVentaId;
  if(!id) return;
  const dir=document.getElementById('pe-dir').value.trim();
  const fechaEnvio=document.getElementById('pe-fecha').value;
  const obs=document.getElementById('pe-obs').value.trim();
  if(!dir){ toast('Ingresá la dirección de entrega'); return; }
  const btn=document.getElementById('pe-btn-confirmar');
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  try{
    await pasarVentaAEnviosSeguro(id, dir, fechaEnvio, obs);
    cerrarModalPasarEnvios();
    toast('✅ Venta pasada a Envíos');
    if(typeof renderVentas==='function') renderVentas();
    if(typeof renderEnvios==='function') renderEnvios();
    if(typeof updateInicio==='function') updateInicio();
  }catch(e){
    console.error('No se pudo pasar la venta a Envíos:', e);
    alert('No se pudo pasar la venta a Envíos (revisá tu conexión). No se aplicó ningún cambio — probá de nuevo.');
  }finally{
    if(btn){ btn.disabled=false; btn.textContent='Confirmar'; }
  }
}

// ── ESTADO DE ENVÍO (pendiente → preparado → entregado) ──
function estadoEnvioNormalizado(v){
  if(v.estadoEnvio==='entregado') return 'entregado';
  if(v.estadoEnvio==='preparado') return 'preparado';
  return 'pendiente'; // cubre indefinido y el valor viejo 'enviado'
}
// Antes, esta función solo llamaba a guardarDB(), pero guardarDB() EXCLUYE A PROPÓSITO las ventas que ya viven en la colección nueva (ventasNuevas) de s… (historial no publicado: 08-envios.md)
const _envioEstadoEnCurso = new Set();

async function cambiarEstadoEnvioAtomico(ventaId, nuevoEstado, estadoEsperado, fechaEntregado, horaEntregado, nuevoLastModified){
  const remitoLocal = (db.remitos||[]).find(function(r){ return r.ventaId===ventaId; });
  const remEstadoDeseado = nuevoEstado==='entregado' ? 'entregado' : 'emitido';
  return await firestore.runTransaction(async function(transaction){
    // 1) LECTURAS (todas antes de cualquier escritura)
    const refVenta = FS_VENTAS_NUEVAS.doc(String(ventaId));
    const dVenta = await transaction.get(refVenta);
    let ventaServ = dVenta.exists ? dVenta.data() : null;
    const enNueva = !!ventaServ;
    const remitoIdCand = (ventaServ && ventaServ.remitoId!=null) ? ventaServ.remitoId : (remitoLocal ? remitoLocal.id : null);
    let refRem = null, remNuevo = null;
    if(remitoIdCand!=null){
      refRem = FS_REMITOS_NUEVOS.doc(String(remitoIdCand));
      const dRem = await transaction.get(refRem);
      if(dRem.exists && dRem.data().ventaId===ventaId) remNuevo = dRem.data(); else refRem = null;
    }
    let datos = null;
    if(!enNueva || !remNuevo){
      const dPrincipal = await transaction.get(FS_DOC);
      if(!dPrincipal.exists) throw new Error('No existe el documento principal (sistema/datos)');
      datos = dPrincipal.data();
    }
    if(!ventaServ) ventaServ = (datos.ventas||[]).find(function(x){ return x.id===ventaId; });
    if(!ventaServ || ventaServ.estado==='anulada'){
      const e = new Error('La venta ya no existe'); e.code = 'envio-no-existe'; throw e;
    }
    let remLegacy = null;
    if(!remNuevo && datos) remLegacy = (datos.remitos||[]).find(function(r){ return r.ventaId===ventaId; }) || null;
    const remServ = remNuevo || remLegacy;

    // 2) VERIFICACIÓN: el estado real en Firebase tiene que ser el que el usuario vio
    // (o ya ser el pedido: idempotente — un reintento tras una respuesta perdida no rompe nada).
    const estadoServ = estadoEnvioNormalizado(ventaServ);
    if(estadoServ!==nuevoEstado && estadoServ!==estadoEsperado){
      const e = new Error('El estado del envío ya fue cambiado desde otra computadora'); e.code = 'envio-estado-cambiado';
      e.servidor = {estadoEnvio: estadoServ, fechaEntregado: ventaServ.fechaEntregado||null, horaEntregado: ventaServ.horaEntregado||null,
                    remitoId: remServ ? remServ.id : null, remitoEstado: remServ ? remServ.estado : null};
      throw e;
    }
    const cambiaVenta = estadoServ!==nuevoEstado;
    const cambiaRemito = !!remServ && remServ.estado!==remEstadoDeseado;
    const fechaFinal = cambiaVenta ? (nuevoEstado==='entregado' ? fechaEntregado : null) : (ventaServ.fechaEntregado||null);
    const horaFinal  = cambiaVenta ? (nuevoEstado==='entregado' ? horaEntregado  : null) : (ventaServ.horaEntregado||null);
    const FV = firebase.firestore.FieldValue;
    let lastModifiedEscrito = null;
    const prevServidorLM = datos ? (datos._lastModified||0) : null;

    // 3) ESCRITURAS — solo los campos del estado
    if(enNueva && cambiaVenta){
      transaction.update(refVenta, {
        estadoEnvio: nuevoEstado,
        fechaEntregado: fechaFinal===null ? FV.delete() : fechaFinal,
        horaEntregado: horaFinal===null ? FV.delete() : horaFinal
      });
    }
    if(remNuevo && cambiaRemito) transaction.update(refRem, {estado: remEstadoDeseado});
    const payloadPrincipal = {};
    if(!enNueva && cambiaVenta){
      payloadPrincipal.ventas = (datos.ventas||[]).map(function(x){
        if(x.id!==ventaId) return x;
        const c = Object.assign({}, x, {estadoEnvio: nuevoEstado});
        if(fechaFinal===null){ delete c.fechaEntregado; delete c.horaEntregado; } else { c.fechaEntregado = fechaFinal; c.horaEntregado = horaFinal; }
        return c;
      });
    }
    if(remLegacy && cambiaRemito){
      payloadPrincipal.remitos = (datos.remitos||[]).map(function(r){
        return r.ventaId===ventaId ? Object.assign({}, r, {estado: remEstadoDeseado}) : r;
      });
    }
    if(Object.keys(payloadPrincipal).length){
      lastModifiedEscrito = nuevoLastModified;
      payloadPrincipal._lastModified = nuevoLastModified;
      transaction.update(FS_DOC, payloadPrincipal);
    }
    return {estadoEnvio: nuevoEstado, fechaEntregado: fechaFinal, horaEntregado: horaFinal,
            remitoId: remServ ? remServ.id : null, remitoEstado: remServ ? remEstadoDeseado : null,
            lastModifiedEscrito, servidorEstabaAlDia: prevServidorLM===null ? null : (prevServidorLM <= (db._lastModified||0))};
  });
}

// Refleja en esta computadora lo que YA está confirmado en Firebase.
function reflejarEstadoEnvioLocal(ventaId, r){
  const aplicarCampos = function(o){
    o.estadoEnvio = r.estadoEnvio;
    if(r.fechaEntregado){ o.fechaEntregado = r.fechaEntregado; o.horaEntregado = r.horaEntregado; }
    else { delete o.fechaEntregado; delete o.horaEntregado; }
  };
  if(ventasNuevasPorId.has(ventaId)){
    const c = Object.assign({}, ventasNuevasPorId.get(ventaId)); aplicarCampos(c); ventasNuevasPorId.set(ventaId, c);
  } else {
    const h = ventasHistoricas.find(function(x){ return x.id===ventaId; }); if(h) aplicarCampos(h);
  }
  if(r.remitoId!=null && r.remitoEstado){
    if(remitosNuevosPorId.has(r.remitoId)){
      remitosNuevosPorId.set(r.remitoId, Object.assign({}, remitosNuevosPorId.get(r.remitoId), {estado: r.remitoEstado}));
    } else {
      const hr = remitosHistoricos.find(function(x){ return x.id===r.remitoId; }); if(hr) hr.estado = r.remitoEstado;
    }
  }
  reconstruirVentasUnificadas();
  reconstruirRemitosUnificados();
  // Solo se adelanta el reloj local si esta computadora estaba al día: si no, se deja como está
  // para que el control de conflictos de guardarDB() siga detectando que falta traer datos.
  if(r.lastModifiedEscrito && r.servidorEstabaAlDia) db._lastModified = r.lastModifiedEscrito;
  try{ localStorage.setItem(KEY, JSON.stringify(db)); }catch(e){}
}

// Tras un error que NO prueba que no se guardó: se consulta Firebase.
// Devuelve el estado real del envío en el servidor, o null si no se pudo consultar.
async function leerEstadoEnvioEnServidor(ventaId){
  try{
    const dV = await FS_VENTAS_NUEVAS.doc(String(ventaId)).get();
    let venta = dV.exists ? dV.data() : null;
    let datos = null;
    if(!venta){
      const dP = await FS_DOC.get();
      if(!dP.exists) return null;
      datos = dP.data();
      venta = (datos.ventas||[]).find(function(x){ return x.id===ventaId; }) || null;
    }
    if(!venta) return {noExiste:true};
    const remLocal = (db.remitos||[]).find(function(r){ return r.ventaId===ventaId; });
    const remId = venta.remitoId!=null ? venta.remitoId : (remLocal ? remLocal.id : null);
    let rem = null;
    if(remId!=null){
      const dR = await FS_REMITOS_NUEVOS.doc(String(remId)).get();
      if(dR.exists && dR.data().ventaId===ventaId) rem = dR.data();
    }
    if(!rem){
      if(!datos){ const dP2 = await FS_DOC.get(); datos = dP2.exists ? dP2.data() : null; }
      if(datos) rem = (datos.remitos||[]).find(function(r){ return r.ventaId===ventaId; }) || null;
    }
    return {estadoEnvio: estadoEnvioNormalizado(venta), fechaEntregado: venta.fechaEntregado||null, horaEntregado: venta.horaEntregado||null,
            remitoId: rem ? rem.id : null, remitoEstado: rem ? rem.estado : null};
  }catch(e){ return null; }
}

function _refrescarPantallasEnvio(){
  if(typeof renderEnvios==='function') renderEnvios();
  const sv=document.getElementById('s-ventas');
  if(sv && sv.classList.contains('active')) renderVentas();
}

async function marcarEnvioEstado(ventaId, nuevoEstado){
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v) return;
  if(['pendiente','preparado','entregado'].indexOf(nuevoEstado)===-1) return;
  if(_envioEstadoEnCurso.has(ventaId)){ toast('Todavía se está guardando el cambio anterior de este envío…'); return; }
  _envioEstadoEnCurso.add(ventaId);
  const estadoEsperado = estadoEnvioNormalizado(v);
  const fecha = isoHoy();
  const hora = new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  const msg={pendiente:'Vuelto a pendiente',preparado:'Marcado como preparado',entregado:'Marcado como entregado'};
  try{
    const r = await cambiarEstadoEnvioAtomico(ventaId, nuevoEstado, estadoEsperado, fecha, hora, Date.now());
    reflejarEstadoEnvioLocal(ventaId, r);
    _refrescarPantallasEnvio();
    toast(msg[nuevoEstado]||'Actualizado');
  }catch(e){
    if(e && e.code==='envio-estado-cambiado'){
      reflejarEstadoEnvioLocal(ventaId, Object.assign({}, e.servidor, {lastModifiedEscrito:null}));
      _refrescarPantallasEnvio();
      alert('Este envío ya fue cambiado desde otra computadora (ahora figura como "'+e.servidor.estadoEnvio+'"). No se aplicó tu cambio y se actualizó la pantalla. Revisá y, si hace falta, volvé a hacerlo.');
      return;
    }
    if(e && e.code==='envio-no-existe'){
      _refrescarPantallasEnvio();
      alert('Esta venta ya no existe en la nube (puede haberse eliminado desde otra computadora). No se cambió nada.');
      return;
    }
    console.error('No se pudo cambiar el estado de envío de la venta #'+ventaId+':', e);
    const certeza = clasificarErrorBatch(e);
    if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
      alert('No se pudo cambiar el estado del envío (revisá tu conexión a internet). No se aplicó ningún cambio — volvé a intentarlo.');
      return;
    }
    // Incierto (corte de conexión, respuesta perdida): NO se asume nada — se consulta Firebase.
    const real = await leerEstadoEnvioEnServidor(ventaId);
    if(real && !real.noExiste && real.estadoEnvio===nuevoEstado){
      reflejarEstadoEnvioLocal(ventaId, Object.assign({}, real, {lastModifiedEscrito:null}));
      _refrescarPantallasEnvio();
      toast((msg[nuevoEstado]||'Actualizado')+' (confirmado en la nube)');
    } else if(real && !real.noExiste){
      alert('No se pudo cambiar el estado del envío: la conexión falló y se verificó en la nube que NO se aplicó ningún cambio. Podés volver a intentarlo.');
    } else {
      alert('No se pudo confirmar si el cambio de estado llegó a la nube (se perdió la conexión y no se pudo verificar). Esta computadora no cambió nada. Recargá la página y revisá cómo figura el envío antes de repetirlo.');
    }
  }finally{
    _envioEstadoEnCurso.delete(ventaId);
  }
}
// Se mantiene por compatibilidad con el badge clickeable de la tabla de Ventas
function toggleEstadoEnvio(ventaId){
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v) return;
  const actual=estadoEnvioNormalizado(v);
  marcarEnvioEstado(ventaId, actual==='entregado'?'pendiente':'entregado');
}

// Menú ⋮ de acciones por tarjeta de envío (reemplaza los botones sueltos) (historial no publicado: 08-envios.md)
function cerrarMenuEnvio(){
  const m=document.getElementById('menu-envio-flotante');
  if(m) m.remove();
  document.removeEventListener('mousedown', _cerrarMenuEnvioFuera, true);
  document.removeEventListener('keydown', _cerrarMenuEnvioEsc, true);
  window.removeEventListener('scroll', cerrarMenuEnvio, true);
  window.removeEventListener('resize', cerrarMenuEnvio);
}
function _cerrarMenuEnvioFuera(e){
  const m=document.getElementById('menu-envio-flotante');
  if(m && !m.contains(e.target)) cerrarMenuEnvio();
}
function _cerrarMenuEnvioEsc(e){ if(e.key==='Escape') cerrarMenuEnvio(); }
function abrirMenuEnvio(ev, ventaId){
  ev.stopPropagation();
  const yaAbierto=document.getElementById('menu-envio-flotante');
  const mismoBoton = yaAbierto && yaAbierto.dataset.ventaId===String(ventaId);
  cerrarMenuEnvio();
  if(mismoBoton) return; // segundo clic en el mismo ⋮ = cerrar
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v) return;
  const est=estadoEnvioNormalizado(v);
  const rem=(db.remitos||[]).find(r=>r.ventaId===ventaId);
  const items=[];
  if(est==='pendiente') items.push(['📦 Marcar como preparado', "marcarEnvioEstado("+ventaId+",'preparado')"]);
  if(est!=='entregado') items.push(['✅ Marcar como entregado', "marcarEnvioEstado("+ventaId+",'entregado')"]);
  if(est==='preparado') items.push(['↩ Volver a pendiente', "marcarEnvioEstado("+ventaId+",'pendiente')"]);
  if(est==='entregado'){
    items.push(['↩ Revertir a preparado', "marcarEnvioEstado("+ventaId+",'preparado')"]);
    items.push(['↩ Volver a pendiente', "marcarEnvioEstado("+ventaId+",'pendiente')"]);
  }
  if(typeof tsElegirDia==='function') items.push(['📅 Cambiar día', "tsElegirDia('envio',"+ventaId+")"]); // v170
  items.push(['✏️ Editar venta', "abrirEditarVenta("+ventaId+")"]);
  if(rem) items.push(['📄 Editar envío', "editarRemito("+rem.id+")"]);
  items.push(['🗑️ Eliminar', "anularVenta("+ventaId+")", true]);
  const menu=document.createElement('div');
  menu.id='menu-envio-flotante';
  menu.dataset.ventaId=String(ventaId);
  menu.style.cssText='position:fixed;z-index:2000;min-width:200px;background:var(--surface);border:1px solid var(--border2);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:4px';
  menu.innerHTML=items.map(function(it){
    return '<div class="menu-envio-item" style="padding:8px 12px;font-size:13px;cursor:pointer;border-radius:6px;white-space:nowrap;'+(it[2]?'color:var(--danger);':'')+'" '+
      'onmouseover="this.style.background=\'var(--bg2)\'" onmouseout="this.style.background=\'\'" '+
      'onclick="cerrarMenuEnvio();'+it[1]+'">'+it[0]+'</div>';
  }).join('');
  document.body.appendChild(menu);
  const r=ev.currentTarget.getBoundingClientRect();
  const mw=menu.offsetWidth, mh=menu.offsetHeight;
  let left=Math.min(Math.max(8, r.right-mw), window.innerWidth-mw-8);
  let top=r.bottom+4;
  if(top+mh>window.innerHeight-8) top=Math.max(8, r.top-mh-4);
  menu.style.left=left+'px'; menu.style.top=top+'px';
  document.addEventListener('mousedown', _cerrarMenuEnvioFuera, true);
  document.addEventListener('keydown', _cerrarMenuEnvioEsc, true);
  window.addEventListener('scroll', cerrarMenuEnvio, true);
  window.addEventListener('resize', cerrarMenuEnvio);
}

function envioCardHtml(v){
  const cli=db.clientes.find(c=>c.id===v.clienteId);
  const rem=(db.remitos||[]).find(r=>r.ventaId===v.id);
  const dir=rem&&rem.dir?rem.dir:'';
  const obs=(rem&&rem.obs?rem.obs:v.obs)||'';
  const tel=cli&&cli.tel?cli.tel:'';
  const fechaEntrega=v.fechaEnvio?isoFecha(v.fechaEnvio):'<span style="color:var(--text3)">Sin definir</span>';
  const est=estadoEnvioNormalizado(v);
  return `<div class="card" style="margin-bottom:10px;padding:12px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:6px">
      <div style="font-weight:600">${cli?cli.nombre:'Consumidor final'}</div>
      <div style="display:flex;align-items:center;gap:4px">
        <span class="badge ${est==='entregado'?'badge-ok':est==='preparado'?'badge-info':'badge-warn'}">${est==='entregado'?'✓ Entregado':est==='preparado'?'📦 Preparado':'⏳ Pendiente'}</span>
        <button class="btn" style="padding:2px 8px;font-size:16px;line-height:1;font-weight:700" onclick="abrirMenuEnvio(event,${v.id})" title="Acciones" aria-label="Acciones del envío">⋮</button>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text2);margin-bottom:2px">📅 ${fechaEntrega}</div>
    <div style="font-size:12px;color:var(--text2);margin-bottom:2px">📍 ${dir||'<span style="color:var(--text3)">Sin dirección</span>'}</div>
    <div style="font-size:12px;color:var(--text2);margin-bottom:2px">📞 ${tel||'<span style="color:var(--text3)">Sin teléfono</span>'}</div>
    ${obs?`<div style="font-size:12px;color:var(--text3);font-style:italic;margin-top:4px">📝 ${obs}</div>`:''}
    <div style="margin-top:10px">
      <button class="btn" style="font-size:11px;padding:4px 10px" onclick="verComprobanteVenta(${v.id})">${rem?'📄 REM-'+String(rem.id).padStart(4,'0'):'📄 Ver'}</button>
    </div>
  </div>`;
}

function renderEnvios(){
  const ftEl=document.getElementById('env-texto');
  const ffEl=document.getElementById('env-fecha');
  if(!ftEl||!ffEl) return;
  const ft=(ftEl.value||'').toLowerCase();
  const ffecha=ffEl.value;
  let lista=db.ventas.filter(v=>v.canal==='envios'&&v.estado!=='anulada');
  if(ffecha) lista=lista.filter(v=>v.fechaEnvio===ffecha);
  if(ft){
    lista=lista.filter(v=>{
      const cli=db.clientes.find(c=>c.id===v.clienteId);
      const rem=(db.remitos||[]).find(r=>r.ventaId===v.id);
      const nombre=cli?cli.nombre.toLowerCase():'';
      const dir=rem&&rem.dir?rem.dir.toLowerCase():'';
      return nombre.includes(ft)||dir.includes(ft);
    });
  }
  lista.sort((a,b)=>(a.fechaEnvio||'9999-99-99').localeCompare(b.fechaEnvio||'9999-99-99'));
  const grupos={pendiente:[],preparado:[],entregado:[]};
  const hoyEnvios=isoHoy();
  lista.forEach(v=>{
    const est=estadoEnvioNormalizado(v);
    if(est==='entregado'){
      // Solo se muestran en Envíos los pedidos entregados durante el día actual.
      // Los entregados de días anteriores (o sin fechaEntregado registrada) siguen
      // existiendo normalmente y se consultan desde la sección Ventas.
      if(v.fechaEntregado===hoyEnvios) grupos.entregado.push(v);
    } else {
      grupos[est].push(v);
    }
  });
  ['pendiente','preparado','entregado'].forEach(est=>{
    const elCount=document.getElementById('env-count-'+est);
    const elCol=document.getElementById('env-col-'+est);
    if(elCount) elCount.textContent=grupos[est].length;
    if(elCol) elCol.innerHTML=grupos[est].length?grupos[est].map(envioCardHtml).join(''):'<div class="empty" style="padding:12px">Sin pedidos</div>';
  });
  if(typeof renderTableroSemanal==='function') renderTableroSemanal(); // v169
}

// ══════════════════════════════════════════════════════════════════
// ETAPA 3 (v009) — Unificación de eliminación/anulación de ventas.
// Único punto que borra una venta y deja todo consistente: stock,
// cuentas propias, y la deuda de cta. cte. vinculada. anularVenta(),
// eliminarVentaCaja() y eliminarVentaPendiente() delegan acá — antes
// cada una reimplementaba una versión distinta e incompleta de lo
// mismo.
//
// Criterio para la deuda de cta. cte. vinculada:
// - NUNCA se marca simplemente 'pagado' sin más — sería falso, la
//   venta nunca se cobró de verdad (o si se cobró, ya se revirtió
//   antes de llegar a este punto). Se mantiene estado:'pagado' por
//   compatibilidad con todos los filtros existentes (que ya asumen
//   "!=='pagado' = pendiente"), pero se agregan campos explícitos
//   (anulada:true, motivoAnulacion, fechaAnulacion, pagado:0) que la
//   distinguen honestamente de un cobro real.
// - Cualquier cobro real vinculado a esta venta se revierte PRIMERO,
//   nunca queda dinero fantasma en db.cuentas: tanto el pago
//   "principal" (venta.pagos / legacy) como cualquier cobro de
//   cuenta corriente hecho contra su deuda — sea por ventaId (mini-
//   pago) o por deudaId (pantalla de Cuenta Corriente, incluido un
//   cobro agrupado que haya tocado otras deudas del mismo cliente:
//   esas también se recalculan para no dejarlas rotas).
// - Idempotente: si la venta ya no existe, no hace nada — llamarla
//   dos veces (o desde dos botones distintos) es seguro.
// ══════════════════════════════════════════════════════════════════
function eliminarVentaUnificado(ventaId, motivo){
  const v = db.ventas.find(x=>x.id===ventaId);
  if(!v) return false; // ya no existe — nada que revertir dos veces

  // Reponer stock
  (v.items||[]).forEach(i=>{
    const p=db.productos.find(x=>x.id===i.pid);
    if(p) p.stock=(p.stock||0)+(i.unidadesTotal||i.cant);
  });

  // Detectar de antemano si hay cobros de cta. cte. vinculados (por
  // ventaId -> mini-pago, o por deudaId -> pantalla Cta. Cte.), para
  // no revertir el pago "principal" dos veces con el fallback legacy.
  const cc = (db.cuentaCorriente||[]).find(d=>d.ventaId===ventaId);
  const pagosVinculados = (db.pagosCC||[]).filter(p=>
    p.ventaId===ventaId || (cc && p.deudaId===cc.id)
  );

  // Revertir el pago "principal" de la venta, si estaba cobrada
  if(v.estado==='cobrada'){
    if(v.pagos && v.pagos.length){
      revertirPagosVentaCompleto(v.pagos, motivo);
    } else if(v.pagoDividido && v.pagoDividido.length){
      v.pagoDividido.forEach(r=>moverSaldoCuenta(r.medio, r.monto, -1, v.canal));
    } else if(v.desglose && v.desglose.length){
      v.desglose.forEach(d=>moverSaldoCuenta(d.medio, d.monto, -1, 'local'));
    } else if(v.pago && !pagosVinculados.length){
      // Fallback legacy — solo si no hay ningún cobro de cta. cte.
      // que ya vaya a revertir el dinero real más abajo (si no, se
      // estaría revirtiendo el mismo dinero dos veces).
      moverSaldoCuenta(v.pago, v.total, -1, v.canal);
    }
  }

  // Cobros de deuda ANTERIOR cobrados junto con ESTA venta (Etapa 1, cobro combinado: aplicarDistribucionCobroVentaProvisional los marca con ventaCombinad… (historial no publicado: 08-envios.md)
  const cobrosCCCombinados = (db.cobrosCC||[]).filter(c=>(c.ventaCombinadaId===ventaId || c.ventaSaldoFavorId===ventaId) && !c.revertido);

  // Revertir cada cobro de cta. cte. vinculado, agrupado por cobroId
  // (una unidad atómica, igual que eliminarPagoCliente). Si un cobro
  // agrupado también tocó OTRAS deudas (ej: "pagar toda mi deuda"),
  // esas se recalculan para que no queden rotas.
  const idsARemover = new Set();
  const cobroIds = [...new Set([
    ...pagosVinculados.map(p=>p.cobroId).filter(Boolean),
    ...cobrosCCCombinados.map(c=>c.id)
  ])];
  cobroIds.forEach(cobroId=>{
    const filasDelCobro = (db.pagosCC||[]).filter(p=>p.cobroId===cobroId);
    filasDelCobro.forEach(p=>{
      idsARemover.add(p.id);
      const esEstaDeuda = p.ventaId===ventaId || (cc && p.deudaId===cc.id);
      if(!esEstaDeuda && p.deudaId){
        const otra=db.cuentaCorriente.find(d=>d.id===p.deudaId);
        if(otra){
          otra.pagado = Math.max(0, (otra.pagado||0) - p.monto);
          otra.estado = otra.pagado>=otra.monto ? 'pagado' : (otra.pagado>0?'parcial':'pendiente');
          // si esa deuda era de otra venta que quedó 'cobrada' cuando se cobró junto con ésta, al revertir el cobro esa venta vuelve a 'pendiente' (antes solo se… (historial no publicado: 08-envios.md)
          if(otra.ventaId && otra.estado!=='pagado'){
            const vOtra = db.ventas.find(x=>x.id===otra.ventaId);
            if(vOtra && vOtra.estado==='cobrada') vOtra.estado = 'pendiente';
          }
        }
      }
    });
    revertirCobroCC(cobroId, motivo);
  });
  pagosVinculados.filter(p=>!p.cobroId).forEach(p=>{
    idsARemover.add(p.id);
    if(p.medio) moverSaldoCuenta(p.medio, p.monto, -1, p.canal||'local');
  });
  if(idsARemover.size) db.pagosCC=(db.pagosCC||[]).filter(p=>!idsARemover.has(p.id));

  // Cancelar (NO "pagar") la deuda vinculada — ver criterio arriba
  if(cc){
    cc.estado='pagado';
    cc.pagado=0;
    cc.anulada=true;
    cc.motivoAnulacion = motivo || 'Venta eliminada';
    cc.fechaAnulacion = isoHoy();
  }

  // saldo a favor generado/usado por esta venta: se anula (queda el rastro)… (historial no publicado: 08-envios.md)
  anularMovimientosSaldoAFavorDeVenta(ventaId, motivo);

  db.remitos=(db.remitos||[]).filter(r=>r.ventaId!==ventaId);
  db.ventas=db.ventas.filter(x=>x.id!==ventaId);
  return true;
}

// Paso 1 del saneamiento de cta (historial no publicado: 08-envios.md)
const CODIGOS_FIRESTORE_SEGUROS_NO_APLICADO = ['permission-denied','invalid-argument','not-found','failed-precondition','unauthenticated','already-exists'];
function clasificarErrorBatch(e){
  const code = e && e.code;
  if(code && CODIGOS_FIRESTORE_SEGUROS_NO_APLICADO.indexOf(code)!==-1) return 'no_se_aplico';
  return 'incierto';
}
// Las funciones borrarVentaYRemitoDeColeccionesEnVivoSiCorresponde / confirmarBorradoEnColeccionesEnVivo (v113) borraban la venta en la nube ANTES de re… (historial no publicado: 08-envios.md)
async function anularVentaAtomica(ventaId, motivo){
  const nuevoLastModified = Date.now();
  const ventaLocal = (db.ventas||[]).find(function(x){ return x.id===ventaId; });
  const remitoLocal = (db.remitos||[]).find(function(r){ return r.ventaId===ventaId; });
  const res = await firestore.runTransaction(async function(transaction){
    // 1) LECTURAS
    const refVenta = FS_VENTAS_NUEVAS.doc(String(ventaId));
    const dVenta = await transaction.get(refVenta);
    const dPrincipal = await transaction.get(FS_DOC);
    if(!dPrincipal.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos = dPrincipal.data();
    const venta = dVenta.exists ? dVenta.data() : (datos.ventas||[]).find(function(x){ return x.id===ventaId; });
    if(!venta) return {yaAnulada:true};          // idempotencia: ya no existe = ya se anuló
    const enNueva = dVenta.exists;
    // Remito: id guardado en la propia venta (ventas nuevas de v125) o, para las anteriores, el que conoce esta computadora.
    const remitoIdCandidato = (venta.remitoId!=null) ? venta.remitoId : (remitoLocal ? remitoLocal.id : null);
    let remitoDocNuevo = null, refRemito = null;
    if(remitoIdCandidato!=null){
      refRemito = FS_REMITOS_NUEVOS.doc(String(remitoIdCandidato));
      const dRem = await transaction.get(refRemito);
      if(dRem.exists && dRem.data().ventaId===ventaId) remitoDocNuevo = dRem.data();
    }
    // Ventas de las deudas anteriores que se cobraron junto con ésta: al revertir el cobro, su estado también se corrige.
    const cobroIdsAfectados = (datos.cobrosCC||[]).filter(function(c){ return (c.ventaCombinadaId===ventaId || c.ventaSaldoFavorId===ventaId) && !c.revertido; }).map(function(c){ return c.id; });
    const deudaIdsAfectadas = new Set((datos.pagosCC||[]).filter(function(p){ return cobroIdsAfectados.indexOf(p.cobroId)!==-1 && p.deudaId; }).map(function(p){ return p.deudaId; }));
    const ventaIdsDeDeudas = new Set((datos.cuentaCorriente||[]).filter(function(d){ return deudaIdsAfectadas.has(d.id) && d.ventaId && d.ventaId!==ventaId; }).map(function(d){ return d.ventaId; }));
    const ventasExtraNuevas = {};
    for(const vid of ventaIdsDeDeudas){
      const dv = await transaction.get(FS_VENTAS_NUEVAS.doc(String(vid)));
      if(dv.exists) ventasExtraNuevas[vid] = dv.data();
    }
    const refG = FS_SALDOS_FAVOR_MOV.doc('saf_g_'+ventaId);
    const refU = FS_SALDOS_FAVOR_MOV.doc('saf_u_'+ventaId);
    const dG = await transaction.get(refG);
    const dU = await transaction.get(refU);
    const gen = dG.exists ? dG.data() : null;
    const uso = dU.exists ? dU.data() : null;
    const cid = gen ? gen.clienteId : (uso ? uso.clienteId : null);
    let refCli = null, saldoActual = 0;
    if(cid){
      refCli = FS_SALDOS_FAVOR_CLI.doc(String(cid));
      const dCli = await transaction.get(refCli);
      saldoActual = dCli.exists ? (dCli.data().saldo||0) : 0;
    }
    // 2) CÁLCULO (sin escribir nada)
    const comp = calcularCompensacionSaldoAnulacion(gen, uso, saldoActual);
    if(!comp.ok){ const e = new Error(comp.mensaje); e.code = 'saldo-insuficiente'; throw e; }
    const base = JSON.parse(JSON.stringify(datos));
    if(enNueva) base.ventas = (base.ventas||[]).concat([venta]);
    Object.keys(ventasExtraNuevas).forEach(function(k){ base.ventas = (base.ventas||[]).concat([JSON.parse(JSON.stringify(ventasExtraNuevas[k]))]); });
    if(remitoDocNuevo) base.remitos = (base.remitos||[]).concat([remitoDocNuevo]);
    const r = ejecutarSobreSnapshotServidor(base, function(){
      if(!eliminarVentaUnificado(ventaId, motivo)) throw new Error('No se pudo revertir la venta #'+ventaId+' sobre los datos del servidor.');
    });
    // Las ventas de la colección nueva que se tocaron (estado) se escriben en su propio documento;
    // 'ventas' de sistema/datos solo debe comparar las históricas.
    const idsNuevasTocadas = new Set(Object.keys(ventasExtraNuevas).map(Number));
    if(enNueva) idsNuevasTocadas.add(ventaId);
    const ventasDespues = r.datos.ventas || [];
    const estadosNuevos = {};
    Object.keys(ventasExtraNuevas).forEach(function(k){
      const vd = ventasDespues.find(function(x){ return x.id===Number(k); });
      if(vd && vd.estado!==ventasExtraNuevas[k].estado) estadosNuevos[k] = vd.estado;
    });
    r.datos.ventas = ventasDespues.filter(function(x){ return !idsNuevasTocadas.has(x.id); });
    const dif = calcularCamposModificados(datos, r.datos);
    // 3) ESCRITURAS — todo junto
    const payload = Object.assign({}, dif.payload, {_lastModified: nuevoLastModified});
    transaction.update(FS_DOC, payload);
    Object.keys(estadosNuevos).forEach(function(k){ transaction.update(FS_VENTAS_NUEVAS.doc(String(k)), {estado: estadosNuevos[k]}); });
    const hoyIso = isoHoy();
    comp.anularIds.forEach(function(id){
      transaction.update(FS_SALDOS_FAVOR_MOV.doc(id), {anulado:true, motivoAnulacion:motivo||('Venta #'+ventaId+' anulada'), fechaAnulacion:hoyIso});
    });
    if(refCli && comp.anularIds.length) transaction.set(refCli, {clienteId:+cid, saldo:comp.saldoNuevo, _actualizado:Date.now()});
    if(enNueva) transaction.delete(refVenta);
    if(remitoDocNuevo) transaction.delete(refRemito);
    return {ok:true, enNueva, remitoId: remitoDocNuevo ? remitoDocNuevo.id : null, anularIds: comp.anularIds, locales: dif.locales, estadosNuevos};
  });
  return {res, nuevoLastModified};
}
// Refleja localmente una anulación ya confirmada en el servidor.
function reflejarAnulacionLocal(ventaId, res, nuevoLastModified){
  aplicarCamposServidorALocal(res.locales);
  ventasNuevasPorId.delete(ventaId);
  Object.keys(res.estadosNuevos||{}).forEach(function(k){ const vn = ventasNuevasPorId.get(Number(k)); if(vn) vn.estado = res.estadosNuevos[k]; });
  if(res.remitoId!=null) remitosNuevosPorId.delete(res.remitoId);
  reconstruirVentasUnificadas();
  reconstruirRemitosUnificados();
  (res.anularIds||[]).forEach(function(id){
    const m = saldosFavorMovPorId.get(id);
    if(m){ m.anulado = true; m.motivoAnulacion = 'Venta #'+ventaId+' anulada'; m.fechaAnulacion = isoHoy(); }
  });
  if(res.anularIds && res.anularIds.length) reconstruirSaldosAFavor();
  if(nuevoLastModified) db._lastModified = nuevoLastModified;
  try{ localStorage.setItem(KEY, JSON.stringify(db)); }catch(e){}
}
// Después de un error que NO prueba que no se guardó (corte de conexión,
// respuesta perdida): se consulta el servidor ANTES de decidir nada.
// Devuelve 'aplicada' | 'no_aplicada' | 'desconocido'.
async function verificarAnulacionEnServidor(ventaId){
  try{
    const dVenta = await FS_VENTAS_NUEVAS.doc(String(ventaId)).get();
    if(dVenta.exists) return 'no_aplicada';
    const dP = await FS_DOC.get();
    if(!dP.exists) return 'desconocido';
    const enLegacy = (dP.data().ventas||[]).some(function(x){ return x.id===ventaId; });
    return enLegacy ? 'no_aplicada' : 'aplicada';
  }catch(e){ return 'desconocido'; }
}
// Trae del servidor el estado que una anulación (ya aplicada por un intento
// cuya respuesta se perdió) dejó, para no seguir trabajando con datos viejos.
async function refrescarLocalTrasAnulacionConfirmada(ventaId){
  const dP = await FS_DOC.get();
  if(dP.exists){
    const d = dP.data();
    ['productos','saldosCuentas','cuentaCorriente','pagosCC','cobrosCC','compras','gastos','next'].forEach(function(k){
      if(d[k]!==undefined) db[k] = JSON.parse(JSON.stringify(d[k]));
    });
    if(Array.isArray(d.ventas)){ ventasHistoricas = JSON.parse(JSON.stringify(d.ventas)); }
    if(Array.isArray(d.remitos)){ remitosHistoricos = JSON.parse(JSON.stringify(d.remitos)); }
    if(d._lastModified) db._lastModified = d._lastModified;
  }
  ventasNuevasPorId.delete(ventaId);
  const rem = Array.from(remitosNuevosPorId.values()).find(function(r){ return r.ventaId===ventaId; });
  if(rem) remitosNuevosPorId.delete(rem.id);
  reconstruirVentasUnificadas();
  reconstruirRemitosUnificados();
  (db.saldosAFavor||[]).forEach(function(m){ if(m.ventaId===ventaId && !m.anulado){ m.anulado = true; } });
  try{ localStorage.setItem(KEY, JSON.stringify(db)); }catch(e){}
}
// Punto de entrada único para anularVenta / eliminarVentaPendiente / eliminarVentaCaja.
// Devuelve {ok:boolean, yaAnulada?:boolean}. Nunca deja la venta borrada con efectos sin revertir.
async function anularVentaSegura(ventaId, motivo){
  try{
    const out = await anularVentaAtomica(ventaId, motivo);
    if(out.res.yaAnulada){
      await refrescarLocalTrasAnulacionConfirmada(ventaId);
      return {ok:true, yaAnulada:true};
    }
    reflejarAnulacionLocal(ventaId, out.res, out.nuevoLastModified);
    return {ok:true};
  }catch(e){
    console.error('No se pudo anular la venta #'+ventaId+':', e);
    if(e && e.code==='saldo-insuficiente'){ alert(e.message); return {ok:false}; }
    const certeza = clasificarErrorBatch(e);
    if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
      alert('No se pudo anular esta venta (revisá tu conexión a internet). No se aplicó ningún cambio — volvé a intentarlo.');
      return {ok:false};
    }
    // Incierto: NO se asume que no se guardó — se consulta el servidor.
    const estado = await verificarAnulacionEnServidor(ventaId);
    if(estado==='aplicada'){
      try{ await refrescarLocalTrasAnulacionConfirmada(ventaId); }catch(e2){ console.warn('No se pudo refrescar tras confirmar la anulación:', e2); }
      return {ok:true, yaAnulada:true, verificada:true};
    }
    if(estado==='no_aplicada'){
      alert('No se pudo anular esta venta: la conexión falló y se verificó en la nube que NO se aplicó ningún cambio. Podés volver a intentarlo.');
    } else {
      alert('No se pudo confirmar si la anulación llegó a la nube (se perdió la conexión y no se pudo verificar). No toques nada más sobre esta venta: recargá la página, revisá si sigue en la lista y, si sigue, volvé a anularla — es seguro, no se duplica nada.');
    }
    return {ok:false};
  }
}

async function anularVenta(id){
  const v=db.ventas.find(x=>x.id===id);
  if(!v){ toast('Esa venta ya no existe.'); return; }
  if(!confirm('¿Eliminar esta venta?'))return;
  if(!verificarAnulacionSaldoAFavor(id)) return; // v6: no anular si dejaría saldo a favor negativo

  // anulación atómica (ver anularVentaSegura): efectos + borrado se confirman juntos o no se aplica nada… (historial no publicado: 08-envios.md)
  const anul = await anularVentaSegura(id, 'Venta #'+id+' anulada');
  if(!anul.ok) return;
  renderVentas();updateInicio();
  // Punto 3: si la venta eliminada era de Envíos, esa pantalla tiene su propia lista (renderEnvios), separada de renderVentas() — sin este refresco la tar… (historial no publicado: 08-envios.md)
  if(typeof renderEnvios==='function' && document.getElementById('s-envios')) renderEnvios();
  if(typeof renderPanelCaja==='function') renderPanelCaja('local');
  toast('Venta eliminada');
}

