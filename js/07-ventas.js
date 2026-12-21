// LR Descartables — ventas
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── VENTAS ──
function setTabVentas(tab,btn){
  tabVentas=tab;
  document.querySelectorAll('#s-ventas .tab').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderVentas();
}
function editarCierreLocal(id){
  const v=db.ventas.find(x=>x.id===id);
  if(!v)return;
  document.getElementById('cl-titulo').textContent='✏️ Editar cierre de caja — Local';
  document.getElementById('cl-btn-guardar').textContent='Guardar cambios';
  document.getElementById('cl-edit-id').value=id;
  document.getElementById('cl-fecha').value = v.fecha;
  const metodos = ['Efectivo','Transferencia Galicia Rodri','Transferencia Nx Rodri','Transferencia MP Luli','Transferencia Santander Luli','Transferencia Guell','Tarjeta'];
  const desglose = v.desglose || (v.pago?[{medio:v.pago,monto:v.total}]:[]);
  document.getElementById('cl-metodos').innerHTML = metodos.map(m=>{
    const existente = desglose.find(d=>d.medio===m);
    return `<div class="form-group"><label>${m}</label><input type="number" min="0" class="cl-monto" data-metodo="${m}" placeholder="0" value="${existente?existente.monto:''}"></div>`;
  }).join('');
  abrirModal('modal-cierre-local');
}
function guardarCierreLocal(){
  const fecha = document.getElementById('cl-fecha').value || isoHoy();
  const editId = +document.getElementById('cl-edit-id').value || null;
  const inputs = document.querySelectorAll('#cl-metodos .cl-monto');
  const desglose = [];
  let totalDia = 0;
  inputs.forEach(inp=>{
    const monto = +inp.value || 0;
    if(monto>0){
      totalDia += monto;
      desglose.push({medio: inp.dataset.metodo, monto});
    }
  });
  if(!desglose.length){ alert('Ingresá al menos un monto.'); return; }

  if(editId){
    const v = db.ventas.find(x=>x.id===editId);
    if(!v){ alert('No se encontró el cierre a editar.'); return; }
    // Revertir saldo anterior
    (v.desglose||[]).forEach(d=>moverSaldoCuenta(d.medio, d.monto, -1, 'local'));
    // Aplicar saldo nuevo
    desglose.forEach(d=>moverSaldoCuenta(d.medio, d.monto, 1, 'local'));
    v.fecha = fecha;
    v.desglose = desglose;
    v.total = totalDia;
    v.pago = desglose.length===1?desglose[0].medio:'Cierre de caja';
    v.items = [{pid:0,cant:1,precio:totalDia,subtotal:totalDia,unidades:1,varNombre:'Cierre de caja',unidadesTotal:0,descuento:0}];
    guardarDB();
    cerrarModal('modal-cierre-local');
    renderVentas();
    updateInicio();
    if(typeof renderCajaLocalSimple==='function') renderCajaLocalSimple();
    toast('Cierre de caja actualizado — total '+fmt(totalDia));
    return;
  }

  db.ventas.push({
    id: db.next.v++,
    canal: 'local',
    fecha,
    hora: hora(),
    clienteId: null,
    pago: desglose.length===1?desglose[0].medio:'Cierre de caja',
    esCierreCaja: true,
    desglose,
    estado: 'cobrada',
    items: [{pid:0,cant:1,precio:totalDia,subtotal:totalDia,unidades:1,varNombre:'Cierre de caja',unidadesTotal:0,descuento:0}],
    total: totalDia,
    obs: 'Cierre de caja del día'
  });
  desglose.forEach(d=>moverSaldoCuenta(d.medio, d.monto, 1, 'local'));
  guardarDB();
  cerrarModal('modal-cierre-local');
  renderVentas();
  updateInicio();
  if(typeof renderCajaLocalSimple==='function') renderCajaLocalSimple();
  toast('Cierre de caja Local guardado — total '+fmt(totalDia));
}
// Se genera un identificador al azar, sin relación con los datos de la venta, cada vez que se abre el formulario de venta (historial no publicado: 07-ventas.md)
let _intentoVentaActualId=null;
function nuevoIntentoVentaId(){
  return 'iv_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
}
function abrirModalVenta(canal){
  ventaCanal=canal;
  _intentoVentaActualId=nuevoIntentoVentaId();
  // Reseteo defensivo: si se había abierto "Editar venta #N" y se canceló (o se minimizó y luego se descartó) sin guardar, ventaEditId quedaba pegado en m… (historial no publicado: 07-ventas.md)
  ventaEditId=null;
  // Mismo criterio defensivo: si "Convertir en venta" se abrió y se canceló sin guardar, este id no debe quedar pegado para la próxima venta nueva sin rel… (historial no publicado: 07-ventas.md)
  ventaDesdePresupuestoId=null;
  // Por defecto, toda apertura del modal usa la lógica nueva de cantidad (historial no publicado: 07-ventas.md)
  modalVentaLogicaNueva=true;
  document.getElementById('mv-titulo').textContent='Nueva venta — '+(canal==='local'?'Local':'Envíos');
  // Ventas minimizadas: por ahora solo Venta Local… (historial no publicado: 07-ventas.md)
  const btnMinimizar=document.getElementById('btn-minimizar-venta');
  // Minimizar disponible también en Envíos (antes solo Local)… (historial no publicado: 07-ventas.md)
  if(btnMinimizar) btnMinimizar.style.display = (canal==='local' || canal==='envios') ? 'inline-flex' : 'none';
  const btnConfirmarReset=document.getElementById('btn-confirmar-venta');
  if(btnConfirmarReset) btnConfirmarReset.textContent='Confirmar venta';
  document.getElementById('v-cliente-buscar').value='';
  document.getElementById('v-cliente').value='';
  document.getElementById('v-cliente-dropdown').style.display='none';
  document.getElementById('v-deuda-anterior-wrap').style.display='none';
  // v177: en una venta nueva tampoco puede quedar el botón "Debe $… — también cobrar" de la venta anterior
  { const _b=document.getElementById('v-reparto-deuda-toggle-btn'); if(_b) _b.style.display='none'; if(typeof toggleDeudaAnteriorVenta==='function') toggleDeudaAnteriorVenta(false); }
  toggleDeudaAnteriorVenta(false);
  document.getElementById('v-items').innerHTML='';
  // Precargar filas vacías de producto para no tener que tocar "+ Agregar producto" en cada línea (historial no publicado: 07-ventas.md)
  for(let _i=0;_i<FILAS_PRODUCTO_INICIALES;_i++) addItem();
  // .1 — El dropdown de producto es position:fixed (ver .dd-fixed) para no quedar recortado por el scroll de #v-items (historial no publicado: 07-ventas.md)
  const vItemsEl=document.getElementById('v-items');
  if(vItemsEl) vItemsEl.onscroll=function(){
    document.querySelectorAll('.prod-dropdown.dd-fixed').forEach(function(d){d.style.display='none';});
  };
  const modalVentaContenido=document.querySelector('#modal-venta .modal');
  if(modalVentaContenido) modalVentaContenido.onscroll=function(){
    document.querySelectorAll('.prod-dropdown.dd-fixed').forEach(function(d){d.style.display='none';});
  };
  limpiarSplitVenta();
  const descGenInp=document.getElementById('v-descuento-general');
  if(descGenInp)descGenInp.value='';
  const descLbl=document.getElementById('v-descuento-label');
  if(descLbl)descLbl.style.display='none';
  document.getElementById('v-total').textContent='$0';
  document.getElementById('v-estado-pago').value='cobrada';
  document.getElementById('v-pago-tipo-wrap').style.display='block';
  // Volver a mostrar el botón "Pagó esto con más de una forma": quedaba oculto si la venta anterior se había dejado en "pendiente" (onCambioEstadoPagoVent… (historial no publicado: 07-ventas.md)
  { const _sw=document.getElementById('v-pago-split-wrap'); if(_sw) _sw.style.display='flex'; }
  poblarFormaPagoTipoVenta();
  const pagoSel=document.getElementById('v-pago-tipo');
  pagoSel.value='';pagoSel.style.borderColor='var(--danger)';pagoSel.style.color='var(--text3)';pagoSel.style.fontStyle='italic';
  document.getElementById('v-pago-cuenta-wrap').style.display='none';
  // Limpiar siempre "Monto recibido" (y su aviso de vuelto/falta) al abrir una venta nueva (historial no publicado: 07-ventas.md)
  const montoRecibidoInpReset=document.getElementById('v-monto-recibido');
  if(montoRecibidoInpReset) montoRecibidoInpReset.value='';
  const avisoMontoRecibidoReset=document.getElementById('v-monto-recibido-aviso');
  if(avisoMontoRecibidoReset){ avisoMontoRecibidoReset.style.display='none'; avisoMontoRecibidoReset.textContent=''; }
  const dirWrap=document.getElementById('v-envio-dir-wrap');
  const localCheck=document.getElementById('v-local-remito-check');
  const genRemito=document.getElementById('v-generar-remito');
  const remitoInfo=document.getElementById('v-remito-info');
  if(canal==='envios'){
    dirWrap.style.display='block';
    { const _eo=document.getElementById('v-entrega-opciones'); if(_eo) _eo.style.display='flex'; }
    setEntregaVenta(false); // v179: arranca en "Para entregar"
    localCheck.style.display='none';
    remitoInfo.style.display='flex';
    remitoInfo.textContent='🚚 Se generará un remito automáticamente para este envío.';
    document.getElementById('v-envio-dir').value='';
    // La fecha de envío arranca en hoy (fecha local, no UTC) y se puede cambiar a mano… (historial no publicado: 07-ventas.md)
    const fechaEnvioInp=document.getElementById('v-fecha-envio');
    if(fechaEnvioInp) fechaEnvioInp.value=toISODateLocal(new Date());
  } else {
    dirWrap.style.display='none';
    localCheck.style.display='block';
    genRemito.checked=false;
  }
  // Llenar selector de listas de precios con las listas guardadas
  const selLista=document.getElementById('v-lista-precios');
  if(selLista){
    const listas=(db.listasPrecios||[]).filter(function(l){return l&&l.nombre;});
    selLista.innerHTML='<option value="general">Lista general</option>'+
      listas.map(function(l){return '<option value="'+l.id+'">'+l.nombre+'</option>';}).join('');
    selLista.value='general';
    selLista.disabled=false;
  }
  // Fecha de hoy por defecto, editable
  const fechaInp=document.getElementById('v-fecha-venta');
  if(fechaInp) fechaInp.value=isoHoy();
  abrirModal('modal-venta');
  // Reset de scroll al abrir (historial no publicado: 07-ventas.md)
  const modalVentaContenidoScroll=document.querySelector('#modal-venta .modal');
  if(modalVentaContenidoScroll) modalVentaContenidoScroll.scrollTop=0;
}
// v179: venta de envío que ya se entregó: se crea con el remito ya "entregado" (en la misma operación)
function setEntregaVenta(ya){
  const h=document.getElementById('v-ya-entregado'); if(!h) return;
  h.value = ya ? '1' : '';
  const op1=document.getElementById('v-entrega-op-pend'), op2=document.getElementById('v-entrega-op-ya');
  if(op1) op1.className='entrega-op'+(ya?'':' on');
  if(op2) op2.className='entrega-op'+(ya?' on2':'');
  const campos=document.getElementById('v-envio-campos'), info=document.getElementById('v-remito-info'), ok=document.getElementById('v-entregado-info');
  if(campos) campos.style.display = ya ? 'none' : '';
  if(info) info.style.display = ya ? 'none' : 'flex';
  if(ok){
    ok.style.display = ya ? 'block' : 'none';
    if(ya) ok.innerHTML='✅ Se genera el remito y queda <b>entregado hoy '+isoHoy().split('-').reverse().slice(0,2).join('/')+'</b>. No hace falta dirección ni fecha.';
  }
}
function toggleRemitoLocal(cb){
  const dirWrap=document.getElementById('v-envio-dir-wrap');
  const remitoInfo=document.getElementById('v-remito-info');
  dirWrap.style.display=cb.checked?'block':'none';
  if(cb.checked){
    { const _eo=document.getElementById('v-entrega-opciones'); if(_eo) _eo.style.display='none'; }
    setEntregaVenta(false);
    remitoInfo.style.display='none'; // no mostrar el cartel de envío automático
    document.getElementById('v-envio-dir').value='';
  }
}
// v181: un mismo producto, con la misma presentación, no se carga dos veces en la misma venta o presupuesto.
// Si se elige de nuevo, se quita la fila nueva y el cursor va a la cantidad de la fila que ya estaba.
// Si el producto tiene otra presentación sin usar, la fila nueva pasa a esa (ej. ya está X100 → queda "suelto").
// Solo actúa cuando la usuaria elige; al abrir/editar una venta vieja no toca nada.
function _filaClase(row){ return row.classList.contains('venta-item-row') ? '.venta-item-row' : '.item-row-generico'; }
function _repetidoDe(row){
  const pid=row.querySelector('.sel-producto').value; const sel=row.querySelector('.sel-variante');
  if(!pid || !sel) return null;
  const vid=sel.value;
  const otras=[...row.parentElement.querySelectorAll(_filaClase(row))].filter(r=>r!==row && r.querySelector('.sel-producto').value===pid);
  return {sel, vid, otras, igual: otras.find(r=>{ const s2=r.querySelector('.sel-variante'); return s2 && s2.value===vid; })||null};
}
function evitarRepetidoEnFila(row, origen){
  if(!row || !row.parentElement) return;
  const d=_repetidoDe(row); if(!d || !d.igual) return;
  if(origen==='producto'){
    // ¿hay otra presentación de este producto que todavía no esté cargada?
    const usadas=new Set(d.otras.map(r=>r.querySelector('.sel-variante').value));
    const libre=[...d.sel.options].find(o=>o.value && !usadas.has(o.value));
    if(libre){
      d.sel.value=libre.value;
      if(_filaClase(row)==='.venta-item-row') onCambioVariante(d.sel); else onCambioVarianteGeneric(d.sel, d.sel.dataset.recalc);
      _marcarFila(row); _marcarFila(d.igual);
      const _nom=(row.querySelector('.prod-buscar')||{}).value||'Ese producto';
      const _ya=((d.igual.querySelector('.sel-variante').selectedOptions[0]||{}).textContent||'').split(' — ')[0];
      const _nueva=(libre.textContent||'').split(' — ')[0];
      toast('⚠ '+_nom+' ya está cargado en '+_ya+': esta fila nueva quedó en '+_nueva+'. Si era otro producto, borrala.', 5000);
      return;
    }
  }
  // Misma presentación ya cargada: se quita la fila nueva y se va a la que estaba
  const destino=d.igual;
  const nombre=(destino.querySelector('.prod-buscar')||{}).value||'Ese producto';
  const esVenta=_filaClase(row)==='.venta-item-row';
  const recalc=esVenta ? null : d.sel.dataset.recalc;
  row.remove();
  if(esVenta){ recalcTotal(); if(typeof actualizarBloqueoListaVenta==='function') actualizarBloqueoListaVenta(); }
  else if(recalc && window[recalc]) window[recalc]();
  _marcarFila(destino);
  setTimeout(function(){ const c=destino.querySelector('.input-cant'); if(c){ c.focus(); try{c.select();}catch(e){} } }, 40);
  toast('⚠ '+nombre+' ya estaba cargado: cambiá la cantidad en esa fila', 4000);
}
function evitarRepetidoTrasElegir(uid){
  const dd=document.getElementById('dd-'+uid); if(!dd) return;
  const row=dd.closest('.venta-item-row, .item-row-generico');
  evitarRepetidoEnFila(row,'producto');
}
function _marcarFila(row){
  row.classList.remove('fila-repetida'); void row.offsetWidth; row.classList.add('fila-repetida');
  setTimeout(function(){ row.classList.remove('fila-repetida'); }, 2200);
}
function addItem(){
  const cont=document.getElementById('v-items');
  const uid='vi'+Date.now()+Math.random().toString(36).slice(2,5);
  const row=document.createElement('div');row.className='venta-item-row';
  row.innerHTML=`
    <div class="prod-search-wrap" style="position:relative">
      <input type="text" class="prod-buscar" data-uid="${uid}" placeholder="Buscar producto..." autocomplete="off" oninput="buscarProdVenta(this)" onfocus="buscarProdVenta(this)" onkeydown="onKeydownProdBuscarVenta(event,this)" style="width:100%;height:30px;font-size:12px">
      <div class="prod-dropdown dd-fixed" id="dd-${uid}"></div>
      <input type="hidden" class="sel-producto" value="">
    </div>
    <div class="var-wrap-col" style="display:flex;align-items:center;gap:2px;min-width:0">
      <select class="sel-variante" onchange="onCambioVariante(this);evitarRepetidoEnFila(this.closest('.venta-item-row'),'variante')" onkeydown="avanzarCampoVenta(event,this,'.input-cant',filaTieneProducto)" style="font-size:11px;height:30px;padding:0 4px;flex:1;min-width:0"><option value="">— var —</option></select>
      <button type="button" class="btn-varias-variantes" style="display:none;flex-shrink:0;width:20px;height:24px;padding:0;font-size:11px;border:1px solid var(--border2);border-radius:5px;background:var(--surface);color:var(--text2);cursor:pointer" title="Agregar varias variantes de este producto" onclick="abrirPopupVariasVariantes(this,'venta')">☑</button>
    </div>
    <input type="number" class="input-cant" value="1" min="1" oninput="recalcTotal()" onkeydown="avanzarCampoVenta(event,this,'.input-precio-unit',valorPositivo)" style="text-align:center;height:30px;font-size:12px;width:100%">
    <input type="text" inputmode="numeric" class="input-precio-unit" value="" oninput="onChangePrecioUnit(this)" onblur="restaurarPrecioUnitSiVacio(this)" onkeydown="avanzarCampoVenta(event,this,'.input-descuento-item',valorPositivo)" style="height:30px;font-size:12px;font-weight:600;padding:0 5px;border:1px solid var(--border2);border-radius:6px;background:var(--surface);color:var(--text);width:100%" title="Precio unitario — editable">
    <div style="position:relative">
      <input type="number" class="input-descuento-item" value="" min="0" max="100" oninput="recalcTotal()" onkeydown="onEnterFilaVenta(event,this)" style="height:30px;font-size:11px;padding:0 16px 0 4px;border:1px solid var(--border2);border-radius:6px;color:var(--accent);background:var(--bg2);width:100%;box-sizing:border-box" title="Porcentaje de descuento">
      <span style="position:absolute;right:5px;top:50%;transform:translateY(-50%);font-size:9px;color:var(--text3);pointer-events:none">%</span>
    </div>
    <input type="number" class="input-precio" value="" min="0" readonly tabindex="-1" style="height:30px;background:var(--bg2);font-weight:600;font-size:12px;padding:0 5px">
    <button class="btn btn-danger" tabindex="-1" style="padding:0;height:22px;width:22px;font-size:11px;min-width:0;line-height:1;display:flex;align-items:center;justify-content:center" onclick="this.closest('.venta-item-row').remove();recalcTotal();actualizarBloqueoListaVenta()">✕</button>`;
  row.dataset.modoPaq=ventaModoPaquetes()?'1':'0'; // v155: en qué modo se armó este renglón
  cont.appendChild(row);
  // Forzar recálculo luego de agregar la fila al DOM
  setTimeout(recalcTotal, 50);
  recalcTotal();
}
// Navegación de fila 100% con Enter: Producto → Variante → Cant (historial no publicado: 07-ventas.md)
function filaTieneProducto(el){
  const row=el.closest('.venta-item-row');
  return !!(row&&row.querySelector('.sel-producto').value);
}
function valorPositivo(el){
  return +(el.value||0) > 0;
}
// Avanza de un campo al siguiente dentro de la misma fila al presionar
// Enter. `validarFn` (opcional) recibe el campo actual y decide si se
// puede avanzar; si devuelve false, Enter no hace nada (el usuario sigue
// en el mismo campo hasta completarlo bien).
function avanzarCampoVenta(e,el,siguienteSelector,validarFn){
  if(e.key!=='Enter') return;
  e.preventDefault();
  if(validarFn && !validarFn(el)) return;
  const row=el.closest('.venta-item-row');
  if(!row) return;
  const siguiente=row.querySelector(siguienteSelector);
  if(siguiente){
    siguiente.focus();
    if(siguiente.select) siguiente.select();
  }
}
// Navegación por teclado genérica para dropdowns de autocompletado (escribir → ↑/↓ resalta → Enter confirma → Esc cierra SOLO el dropdown) (historial no publicado: 07-ventas.md)
function dropdownVisible(dd){
  return !!dd && dd.style.display!=='none' && dd.innerHTML.trim()!=='';
}
function dropdownResaltarIndice(dd, itemSelector, idx){
  const items=Array.from(dd.querySelectorAll(itemSelector));
  items.forEach((el,i)=>{
    el.classList.toggle('dropdown-item-resaltado', i===idx);
    // El primer ítem ya tenía su propio resaltado por CSS (:first-child)
    // para cuando todavía no se tocaron las flechas. Si el resaltado por
    // teclado se movió a otro ítem, hay que apagar puntualmente ESE
    // estilo con inline (que gana siempre) para no mostrar dos ítems
    // "elegidos" al mismo tiempo — sin tocar la regla :first-child en sí.
    if(i===0){
      if(idx>0){ el.style.background='transparent'; el.style.boxShadow='none'; }
      else { el.style.background=''; el.style.boxShadow=''; }
    }
  });
  if(items[idx]) items[idx].scrollIntoView({block:'nearest'});
}
// Devuelve true si la tecla ya se atendió acá (arriba/abajo/enter/esc con
// el dropdown abierto) — quien llama debe cortar (return) sin seguir con
// su propio comportamiento para esa tecla.
function manejarTecladoDropdown(e, dd, itemSelector, alConfirmar){
  if(!dropdownVisible(dd)) return false;
  if(e.key!=='ArrowDown' && e.key!=='ArrowUp' && e.key!=='Enter' && e.key!=='Escape') return false;
  const items=Array.from(dd.querySelectorAll(itemSelector));
  if(!items.length) return false;
  const idxActual=items.findIndex(el=>el.classList.contains('dropdown-item-resaltado'));
  if(e.key==='ArrowDown'){
    e.preventDefault();
    dropdownResaltarIndice(dd, itemSelector, idxActual<items.length-1?idxActual+1:0);
    return true;
  }
  if(e.key==='ArrowUp'){
    e.preventDefault();
    dropdownResaltarIndice(dd, itemSelector, idxActual>0?idxActual-1:items.length-1);
    return true;
  }
  if(e.key==='Enter'){
    e.preventDefault();
    // Si no se movió con las flechas (idxActual===-1), toma el primero —
    // exactamente el comportamiento que ya existía antes de este cambio.
    const elegido=idxActual>=0?items[idxActual]:items[0];
    if(elegido){
      if(elegido.onmousedown) elegido.onmousedown({preventDefault(){}});
      if(alConfirmar) alConfirmar(elegido);
    }
    return true;
  }
  if(e.key==='Escape'){
    e.preventDefault();
    e.stopPropagation(); // no debe seguir subiendo al manejador global de Esc (ese cierra ventanas)
    dd.style.display='none';
    return true;
  }
  return false;
}
// Enter en el buscador de Producto: toma el primer resultado visible del dropdown (el mismo que queda resaltado visualmente), reutiliza seleccionarProdV… (historial no publicado: 07-ventas.md)
function onKeydownProdBuscarVenta(e,input){
  const uid=input.dataset.uid;
  const dd=document.getElementById('dd-'+uid);
  const manejado=manejarTecladoDropdown(e, dd, '.prod-dropdown-item', function(){
    const row=input.closest('.venta-item-row');
    const selVar=row&&row.querySelector('.sel-variante');
    if(selVar) selVar.focus();
  });
  if(manejado) return;
  if(e.key!=='Enter') return;
  e.preventDefault();
}
// Mismo comportamiento de teclado que Producto (↑/↓/Enter/Esc), reutilizando el mismo helper genérico — el dropdown de Cliente usaba exactamente la mism… (historial no publicado: 07-ventas.md)
function onKeydownClienteBuscarVenta(e,input){
  const dd=document.getElementById('v-cliente-dropdown');
  manejarTecladoDropdown(e, dd, '.prod-dropdown-item');
}
// Etapa 1 de navegación con teclado: los tres buscadores de producto que tenían el MISMO desplegable (.prod-dropdown-item, ítems con onmousedown, visibi… (historial no publicado: 07-ventas.md)
function onKeydownProdBuscarEncargo(e,input){
  const dd=document.getElementById('enc-prod-dropdown');
  manejarTecladoDropdown(e, dd, '.prod-dropdown-item');
}
function onKeydownProdBuscarCompra(e,input){
  const dd=document.getElementById('co-dd-'+input.dataset.uid);
  manejarTecladoDropdown(e, dd, '.prod-dropdown-item');
}
function onKeydownProdBuscarGen(e,input){
  const dd=document.getElementById('dd-'+input.dataset.uid);
  manejarTecladoDropdown(e, dd, '.prod-dropdown-item');
}
// Enter al terminar de cargar una fila de producto agrega la siguiente automáticamente y pone el foco en su buscador de producto (historial no publicado: 07-ventas.md)
function onEnterFilaVenta(e,el){
  if(e.key!=='Enter') return;
  e.preventDefault();
  const row=el.closest('.venta-item-row');
  if(!row) return;
  const pid=row.querySelector('.sel-producto').value;
  const precio=+(row.querySelector('.input-precio-unit').value||0);
  if(!pid||!(precio>0)) return; // fila incompleta: Enter no hace nada
  const filas=Array.from(document.querySelectorAll('#v-items .venta-item-row'));
  const esUltima=filas[filas.length-1]===row;
  if(esUltima){
    addItem();
    const nuevasFilas=document.querySelectorAll('#v-items .venta-item-row');
    const nuevaFila=nuevasFilas[nuevasFilas.length-1];
    const inp=nuevaFila&&nuevaFila.querySelector('.prod-buscar');
    if(inp) inp.focus();
  } else {
    const idx=filas.indexOf(row);
    const siguienteFila=filas[idx+1];
    const inp=siguienteFila&&siguienteFila.querySelector('.prod-buscar');
    if(inp) inp.focus();
  }
}
function buscarClienteVenta(){
  var input=document.getElementById('v-cliente-buscar');
  var dd=document.getElementById('v-cliente-dropdown');
  var q=(input.value||'').toLowerCase().trim();
  var clientes=db.clientes.filter(function(c){return c.activo!==false;});
  // v177: si se borra o se cambia el nombre escrito, la venta deja de estar a nombre del cliente elegido antes
  var _hid=document.getElementById('v-cliente');
  if(_hid && _hid.value){
    var _sel=db.clientes.find(function(c){return c.id===+_hid.value;});
    if(!_sel || _sel.nombre.toLowerCase().trim()!==q){ _hid.value=''; chequearDeudaAnteriorVenta(); }
  }
  if(!q){
    // Mostrar todos si el campo está vacío y hay foco
    var todos=clientes.slice(0,10);
    if(!todos.length){dd.style.display='none';return;}
    dd.innerHTML=todos.map(function(c){
      return '<div class="prod-dropdown-item" onmousedown="seleccionarClienteVenta(event,'+c.id+')">'+
        '<span class="prod-nombre">'+c.nombre+'</span>'+
        (c.telefono?'<span class="prod-cat">'+c.telefono+'</span>':'')+
      '</div>';
    }).join('');
    dd.style.display='block';
    return;
  }
  var matches=clientes.filter(function(c){
    return c.nombre.toLowerCase().includes(q)||
      (c.telefono&&c.telefono.includes(q))||
      (c.email&&c.email.toLowerCase().includes(q));
  }).slice(0,10);
  // "➕ Agregar nuevo cliente" siempre visible al final cuando hay texto escrito, exista o no coincidencia (antes solo aparecía el mensaje "No se encontró… (historial no publicado: 07-ventas.md)
  var itemAgregarNuevo='<div class="prod-dropdown-item" style="color:var(--accent);font-weight:600" onmousedown="abrirNuevoClienteDesdeVenta(event)">➕ Agregar nuevo cliente: "'+escHtml(input.value.trim())+'"</div>';
  if(!matches.length){
    dd.innerHTML='<div style="padding:10px 12px;font-size:12px;color:var(--text3)">No se encontró el cliente</div>'+itemAgregarNuevo;
    dd.style.display='block';
    return;
  }
  dd.innerHTML=matches.map(function(c){
    return '<div class="prod-dropdown-item" onmousedown="seleccionarClienteVenta(event,'+c.id+')">'+
      '<span class="prod-nombre">'+c.nombre+'</span>'+
      (c.telefono?'<span class="prod-cat">'+c.telefono+'</span>':'')+
    '</div>';
  }).join('')+itemAgregarNuevo;
  dd.style.display='block';
}
// Pequeño helper de escapado, solo para mostrar el texto tipeado dentro del dropdown de "Agregar nuevo cliente" sin romper el HTML si contiene < > & etc (historial no publicado: 07-ventas.md)
function escHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(ch){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}
function seleccionarClienteVenta(e,cid){
  e.preventDefault();
  seleccionarClienteVentaPorId(cid);
}
// Lógica compartida de "aplicar cliente elegido a la venta actual", separada del manejador de click de arriba para poder llamarla también justo después… (historial no publicado: 07-ventas.md)
function seleccionarClienteVentaPorId(cid){
  var c=db.clientes.find(function(x){return x.id===cid;});
  if(!c)return;
  document.getElementById('v-cliente-buscar').value=c.nombre;
  document.getElementById('v-cliente').value=cid;
  document.getElementById('v-cliente-dropdown').style.display='none';
  // Auto-seleccionar la lista de precios asignada a este cliente (o "Lista
  // general" si no tiene ninguna). Elegir cliente es la única acción que
  // puede cambiar la lista aunque el selector ya esté bloqueado por tener
  // productos cargados (ver actualizarBloqueoListaVenta) — si la lista
  // cambia, se limpian del carrito los productos que no pertenezcan a la
  // lista nueva.
  var selLista=document.getElementById('v-lista-precios');
  if(selLista){
    var listaAnterior=selLista.value;
    var listaNueva=c.listaId?String(c.listaId):'general';
    selLista.value=listaNueva;
    if(listaNueva!==listaAnterior && listaNueva!=='general'){
      var listaObj=(db.listasPrecios||[]).find(function(l){return l.id===+listaNueva;});
      var pidsValidos=listaObj?(listaObj.items||[]).map(function(i){return i.pid;}):[];
      var filas=Array.from(document.querySelectorAll('#v-items .venta-item-row'));
      var quitadas=0;
      filas.forEach(function(row){
        var pidInp=row.querySelector('.sel-producto');
        var pid=pidInp?+pidInp.value:0;
        if(pid && pidsValidos.indexOf(pid)===-1){
          row.remove();
          quitadas++;
        }
      });
      if(quitadas>0){
        recalcTotal();
        toast('Se quitaron '+quitadas+' producto'+(quitadas>1?'s':'')+' que no están en la lista de '+c.nombre);
      }
    }
    actualizarBloqueoListaVenta();
  }
  refrescarPreciosClienteVenta();
  chequearDeudaAnteriorVenta();
}
// Se dispara cuando el vendedor cambia manualmente la lista de precios
// dentro del modal de Venta. Es un override puntual de esta venta — nunca
// modifica cliente.listaId. Solo recalcula los precios ya visibles.
// (El selector queda deshabilitado en cuanto hay un producto cargado — ver
// actualizarBloqueoListaVenta — así que este cambio manual solo es posible
// antes de agregar el primer producto.)
function onCambioListaPrecioVenta(){
  refrescarPreciosClienteVenta();
}
// Bloquea el selector de lista en cuanto hay al menos un producto cargado
// en la venta (para que no se pueda mezclar precios de distintas listas en
// la misma venta), y lo desbloquea si se borran todos los productos.
// Elegir/cambiar de cliente es la única acción que puede seguir moviendo la
// lista aunque esté bloqueado (ver seleccionarClienteVenta).
function actualizarBloqueoListaVenta(){
  var selLista=document.getElementById('v-lista-precios');
  if(!selLista) return;
  var hayProducto=Array.from(document.querySelectorAll('#v-items .venta-item-row .sel-producto'))
    .some(function(inp){return +inp.value>0;});
  selLista.disabled=hayProducto;
}
// Panel opcional "también cobrar deuda anterior" dentro del modal de Venta (historial no publicado: 07-ventas.md)
function chequearDeudaAnteriorVenta(){
  // informa el saldo a favor del cliente elegido (si tiene)… (historial no publicado: 07-ventas.md)
  const infoSF = document.getElementById('v-saldo-favor-info');
  if(infoSF){
    const sf = saldoAFavorDisponibleCliente(+document.getElementById('v-cliente').value||0);
    if(sf>0.005){ infoSF.style.display='block'; infoSF.textContent='⭐ Este cliente tiene '+fmt(sf)+' de saldo a favor (se te va a preguntar si querés usarlo al confirmar).'; }
    else { infoSF.style.display='none'; infoSF.textContent=''; }
  }
  const wrap = document.getElementById('v-deuda-anterior-wrap');
  if(!wrap) return;
  toggleDeudaAnteriorVenta(false); // colapsar y limpiar si quedó algo abierto de otro cliente
  const cid = +document.getElementById('v-cliente').value || 0;
  const avisoEl=document.getElementById('v-deuda-anterior-resumen-aviso');
  const panelBtn=document.getElementById('v-reparto-deuda-toggle-btn');
  if(!cid){ wrap.style.display='none'; if(panelBtn) panelBtn.style.display='none'; return; }
  const deudas = (db.cuentaCorriente||[]).filter(d=>d.clienteId===cid && d.estado!=='pagado');
  if(!deudas.length){ wrap.style.display='none'; if(panelBtn) panelBtn.style.display='none'; return; }
  const totalDeuda = deudas.reduce((a,d)=>a+(d.monto-d.pagado),0);
  // ETAPA 1 (PRUEBA) — este aviso de arriba (junto al cliente) ya no abre
  // el panel él mismo: solo informa. El panel para decidir cuánto pagar
  // vive al final, junto al resumen de cobro (ver v-reparto-deuda-toggle-btn).
  if(avisoEl) avisoEl.textContent = '💰 Debe '+fmt(totalDeuda)+' — podés asignarle parte del cobro de hoy más abajo, en el resumen.';
  wrap.style.display='block';
  if(panelBtn){ panelBtn.style.display='inline-block'; panelBtn.textContent='💰 Debe '+fmt(totalDeuda)+' — también cobrar'; }
}
// ETAPA 1 (PRUEBA) — rediseño del panel de deuda anterior: antes tenía
// su PROPIA forma de pago/cuenta/canal, separada de la venta (dos cobros
// independientes). Ahora la deuda anterior se cobra con las MISMAS filas
// de forma de pago que la venta (un solo "Total a cobrar hoy" = venta
// asignada + deuda asignada) — por eso el panel ya no pide forma de
// pago ni cuenta: solo "qué deuda" y "cuánto de lo que se cobra hoy se
// destina a ella". v-deuda-anterior-tipo/cuenta/canal quedaron afuera
// del HTML a propósito.
function toggleDeudaAnteriorVenta(forzarValor){
  const panel = document.getElementById('v-deuda-anterior-panel');
  if(!panel) return;
  const abrir = forzarValor!==undefined ? forzarValor : panel.style.display==='none';
  panel.style.display = abrir ? 'block' : 'none';
  if(abrir) cargarDeudasAnteriorVenta();
  else { const m=document.getElementById('v-deuda-anterior-monto'); if(m) m.value=''; }
  // Refresca el resumen de cobro tanto al abrir (para mostrar el monto de deuda ya cargado por cargarDeudasAnteriorVenta) como al cerrar (para volver a oc… (historial no publicado: 07-ventas.md)
  onCambioEstadoPagoVenta();
  recalcTotal();
}
function cargarDeudasAnteriorVenta(){
  const cid = +document.getElementById('v-cliente').value || 0;
  const deudas = (db.cuentaCorriente||[]).filter(d=>d.clienteId===cid && d.estado!=='pagado');
  const totalDeuda = deudas.reduce((a,d)=>a+(d.monto-d.pagado),0);
  const opciones = deudas.length>1
    ? `<option value="total">💰 Toda la deuda — debe ${fmt(totalDeuda)}</option>`
    : '';
  document.getElementById('v-deuda-anterior-id').innerHTML = opciones + deudas.map(d=>`<option value="${d.id}">${d.concepto} — debe ${fmt(d.monto-d.pagado)}</option>`).join('');
  actualizarMontoDeudaAnteriorVenta();
}
function actualizarMontoDeudaAnteriorVenta(){
  const cid = +document.getElementById('v-cliente').value || 0;
  const sel = document.getElementById('v-deuda-anterior-id').value;
  // El campo es siempre "Total que paga el cliente hoy" (historial no publicado: 07-ventas.md)
  const estadoPagoPreview = document.getElementById('v-estado-pago') ? document.getElementById('v-estado-pago').value : '';
  const totalVentaPreview = estadoPagoPreview==='cobrada' ? (recalcTotal()||0) : 0;
  if(sel==='total'){
    const deudas = (db.cuentaCorriente||[]).filter(d=>d.clienteId===cid && d.estado!=='pagado');
    const disp = deudas.reduce((a,d)=>a+(d.monto-d.pagado),0);
    document.getElementById('v-deuda-anterior-monto').value = Math.round((totalVentaPreview+disp)*100)/100;
  } else if(sel){
    const d=(db.cuentaCorriente||[]).find(x=>x.id===+sel);
    if(d) document.getElementById('v-deuda-anterior-monto').value = Math.round((totalVentaPreview+(d.monto-d.pagado))*100)/100;
  }
  // Refresca el resumen de cobro con el monto recién cargado (historial no publicado: 07-ventas.md)
  onCambioEstadoPagoVenta();
  recalcTotal();
}
// Devuelve cuánto de la deuda hay disponible para asignar ahora mismo
// (tope de validación — nunca se puede asignar más de lo que debe).
function deudaDisponibleSeleccionadaVenta(){
  const panel = document.getElementById('v-deuda-anterior-panel');
  if(!panel || panel.style.display==='none') return 0;
  const cid = +document.getElementById('v-cliente').value || 0;
  const sel = document.getElementById('v-deuda-anterior-id').value;
  if(sel==='total'){
    const deudas = (db.cuentaCorriente||[]).filter(d=>d.clienteId===cid && d.estado!=='pagado');
    return deudas.reduce((a,d)=>a+(d.monto-d.pagado),0);
  } else if(sel){
    const d=(db.cuentaCorriente||[]).find(x=>x.id===+sel);
    return d ? d.monto-d.pagado : 0;
  }
  return 0;
}
// v3b (PRUEBA) — Único punto de cálculo de "cuánto de lo tecleado en el
// campo de deuda anterior corresponde realmente a la deuda", reutilizado
// tanto al confirmar (leerDeudaAnteriorVenta) como en la vista previa en
// vivo (actualizarResumenCobroVenta) — así los dos SIEMPRE muestran el
// mismo número.
//
// Motivo (reporte de Luli): con venta=$2500 y deuda anterior=$39000,
// tipeaba "3000" esperando que el cliente pagara $3000 EN TOTAL hoy, y
// el sistema lo tomaba como "$3000 asignados a la deuda" además de los
// $2500 de la venta → cobraba $5500. Ahora, cuando la venta se cobra
// HOY (estadoPagoVenta==='cobrada'), el campo representa el TOTAL
// combinado (venta + deuda): la venta actual tiene prioridad absoluta
// (nunca se le resta nada) y sólo el excedente, si lo hay, se asigna a
// la deuda anterior — nunca más de lo disponible (se recorta, nunca se
// "inventa" plata) y nunca negativo (si el total tecleado no alcanza ni
// para la venta, la deuda queda en $0 — ese faltante de la venta lo
// resuelve, aparte, el aviso de Monto recibido / el modal de ajuste
// de deuda por faltante, sin tocar esta función).
//
// Cuando la venta queda pendiente/a fiar (no se cobra hoy, "fiado" desde
// el vendedor), el campo sigue significando EXACTAMENTE lo mismo que
// siempre: el monto que se cobra de la deuda anterior en sí — la venta
// no aporta nada al total de hoy (no se cobra), así que no hay nada que
// restarle. Esta rama queda sin cambios respecto de antes de este ajuste.
// ══════════════════════════════════════════════════════════════════
function calcularDistribucionCobroCombinado(totalVenta, montoRecibidoHoy, disponibleDeuda){
  const r2 = n => Math.round((n||0)*100)/100;
  totalVenta = Math.max(0, r2(totalVenta));
  montoRecibidoHoy = Math.max(0, r2(montoRecibidoHoy));
  disponibleDeuda = Math.max(0, r2(disponibleDeuda));
  const aplicadoVenta = Math.min(totalVenta, montoRecibidoHoy);
  const restanteTrasVenta = r2(montoRecibidoHoy - aplicadoVenta);
  const aplicadoDeuda = Math.min(restanteTrasVenta, disponibleDeuda);
  const excedenteSinDestino = r2(restanteTrasVenta - aplicadoDeuda);
  const saldoVentaPendiente = r2(totalVenta - aplicadoVenta);
  const saldoDeudaDespues = r2(disponibleDeuda - aplicadoDeuda);
  const estadoVentaResultante = saldoVentaPendiente<=0.005 ? 'cobrada' : (aplicadoVenta>0.005 ? 'parcial' : 'pendiente');
  return {
    aplicadoVenta: r2(aplicadoVenta), aplicadoDeuda: r2(aplicadoDeuda),
    excedenteSinDestino, saldoVentaPendiente, saldoDeudaDespues,
    estadoVentaResultante, totalAplicado: r2(aplicadoVenta+aplicadoDeuda)
  };
}

// SALDO A FAVOR DEL CLIENTE Modelo de datos: db.saldosAFavor es un libro de movimientos (nunca un número suelto) (historial no publicado: 07-ventas.md)
function saldoAFavorDisponibleCliente(clienteId){
  const cid = +clienteId || 0;
  if(!cid) return 0;
  let t = 0;
  (db.saldosAFavor||[]).forEach(function(m){
    if(m.anulado || +m.clienteId!==cid) return;
    if(m.tipo==='generado') t += m.monto;
    else if(m.tipo==='usado') t -= m.monto;
  });
  return Math.max(0, Math.round(t*100)/100);
}

// Igual que calcularDistribucionCobroVenta (que queda intacta, para los
// cobros normales) pero con un tercer destino: lo que sobra después de
// cubrir la venta y la deuda anterior seleccionada va a "saldo a favor".
function calcularDistribucionCobroVentaConSaldo(totalVenta, montoDeudaAsignado, montoSaldoFavor, filasPago){
  const r2 = n => Math.round((n||0)*100)/100;
  let restV = r2(totalVenta), restD = r2(montoDeudaAsignado), restS = r2(montoSaldoFavor);
  const filasVenta=[], filasDeuda=[], filasSaldo=[];
  (filasPago||[]).forEach(function(f){
    const monto = r2(f.monto);
    if(monto<=0) return;
    const aV = Math.max(0, Math.min(monto, restV));
    const s1 = r2(monto-aV);
    const aD = Math.max(0, Math.min(s1, restD));
    const s2 = r2(s1-aD);
    const aS = Math.max(0, Math.min(s2, restS));
    restV = r2(restV-aV); restD = r2(restD-aD); restS = r2(restS-aS);
    if(aV>0) filasVenta.push(Object.assign({}, f, {monto:aV}));
    if(aD>0) filasDeuda.push(Object.assign({}, f, {monto:aD}));
    if(aS>0) filasSaldo.push(Object.assign({}, f, {monto:aS}));
  });
  return {filasVenta, filasDeuda, filasSaldo};
}

// Registra el saldo a favor generado por un cobro. info: {clienteId, monto
// (capital a favor, sin recargo), pagosSaldo (pagos reales ya armados con
// construirPagosDesdeSeleccionVenta), ventaId, fecha, canal}.
// Mueve el dinero a las cuentas (igual que cualquier cobro) y deja un
// registro en db.cobrosCC (ventaSaldoFavorId) para que anular la venta
// pueda revertir esa plata con el mismo mecanismo de siempre.
function registrarSaldoAFavorGenerado(info){
  const monto = Math.round((info.monto||0)*100)/100;
  if(!info.clienteId) return {ok:false, mensaje:'No se puede registrar saldo a favor sin cliente.'};
  if(!info.ventaId) return {ok:false, mensaje:'Falta la venta de origen del saldo a favor.'};
  if(monto<=0) return {ok:false, mensaje:'No hay importe a favor para registrar.'};
  const id = 'saf_g_'+info.ventaId;
  if((db.saldosAFavor||[]).some(function(m){ return m.id===id; })){
    return {ok:true, yaExistia:true, movimientoId:id, mensaje:'El saldo a favor de esta venta ya estaba registrado (no se duplicó).'};
  }
  const pagos = info.pagosSaldo || [];
  const totalRecargo = Math.round(pagos.reduce(function(a,p){ return a+(p.recargo?p.recargo.montoRecargo:0); },0)*100)/100;
  const ok = ejecutarConReversionSiFalla(function(){
    aplicarPagosVenta(pagos);
    if(!db.cobrosCC) db.cobrosCC=[];
    if(!db.next.cobroCC) db.next.cobroCC=1;
    const cobroId = 'cobro_cc_'+(db.next.cobroCC++);
    db.cobrosCC.push({id:cobroId, montoTotal:monto, montoRecargoTotal:totalRecargo,
      ventaSaldoFavorId:info.ventaId, esSaldoAFavor:true,
      pago:(pagos.length===1 ? pagos[0] : {formaPagoId:'combinado', monto:monto, detalle:pagos}), revertido:false});
    if(!db.saldosAFavor) db.saldosAFavor=[];
    db.saldosAFavor.push({id:id, tipo:'generado', clienteId:+info.clienteId, monto:monto,
      fecha:info.fecha||isoHoy(), hora:hora(), canal:info.canal||'local', ventaId:info.ventaId, cobroId:cobroId,
      medios:pagos.map(function(p){ return {medio:medioLegacyDesdePago(p), monto:montoAMoverPorPago(p)}; }),
      anulado:false, obs:'Cobro superior a venta + deuda anterior — venta #'+info.ventaId});
  });
  if(!ok) return {ok:false, mensaje:'No se pudo registrar el saldo a favor (no se aplicó nada de esa porción).'};
  return {ok:true, movimientoId:id, mensaje:'saldo a favor registrado: '+fmt(monto)};
}

// Registra el uso de saldo a favor en una compra. No mueve dinero (no
// entra plata a ninguna cuenta): solo descuenta del saldo del cliente.
function registrarUsoSaldoAFavor(info){
  const monto = Math.round((info.monto||0)*100)/100;
  if(!info.clienteId || !info.ventaId) return {ok:false, mensaje:'Faltan datos para registrar el uso del saldo a favor.'};
  if(monto<=0) return {ok:false, mensaje:'No hay importe de saldo a favor para usar.'};
  const id = 'saf_u_'+info.ventaId;
  if((db.saldosAFavor||[]).some(function(m){ return m.id===id; })){
    return {ok:true, yaExistia:true, movimientoId:id, mensaje:'El uso de saldo a favor de esta venta ya estaba registrado (no se duplicó).'};
  }
  const disponible = saldoAFavorDisponibleCliente(info.clienteId);
  if(monto>disponible+0.005){
    return {ok:false, mensaje:'El saldo a favor disponible ('+fmt(disponible)+') ya no alcanza para '+fmt(monto)+'.'};
  }
  if(!db.saldosAFavor) db.saldosAFavor=[];
  db.saldosAFavor.push({id:id, tipo:'usado', clienteId:+info.clienteId, monto:monto,
    fecha:info.fecha||isoHoy(), hora:hora(), canal:info.canal||'local', ventaId:info.ventaId, anulado:false,
    obs:'Aplicado a la venta #'+info.ventaId});
  return {ok:true, movimientoId:id, mensaje:'saldo a favor usado: '+fmt(monto), disponibleDespues:saldoAFavorDisponibleCliente(info.clienteId)};
}

// Al anular una venta: marca como anulados los movimientos que ella generó
// o usó (el dinero cobrado de un saldo generado lo revierte
// eliminarVentaUnificado vía db.cobrosCC). Nunca borra movimientos: queda
// el rastro.
function anularMovimientosSaldoAFavorDeVenta(ventaId, motivo){
  (db.saldosAFavor||[]).forEach(function(m){
    if(m.ventaId===ventaId && !m.anulado){
      m.anulado = true;
      m.motivoAnulacion = motivo || 'Venta anulada';
      m.fechaAnulacion = isoHoy();
    }
  });
}

// Chequeo previo a anular/eliminar una venta (se llama ANTES de tocar
// nada, ni local ni en la nube): si esa venta generó saldo a favor y el
// cliente ya lo gastó (en todo o en parte) en otra compra, anularla dejaría
// el saldo en negativo. En ese caso se avisa y no se anula.
function verificarAnulacionSaldoAFavor(ventaId){
  const movs = (db.saldosAFavor||[]).filter(function(m){ return m.ventaId===ventaId && !m.anulado; });
  const gen = movs.find(function(m){ return m.tipo==='generado'; });
  if(!gen) return true;
  const uso = movs.find(function(m){ return m.tipo==='usado'; });
  const disponibleDespues = saldoAFavorDisponibleCliente(gen.clienteId) + (uso?uso.monto:0) - gen.monto;
  if(disponibleDespues < -0.005){
    alert('No se puede anular esta venta: generó '+fmt(gen.monto)+' de saldo a favor y el cliente ya usó parte en otra compra. Primero anulá esa compra (o devolvé el saldo) y después esta.');
    return false;
  }
  return true;
}

// Pregunta si el cliente quiere usar su saldo a favor en esta compra.
// Devuelve (promesa): el importe a usar (>0), 0 si elige "No, dejarlo
// disponible", o null si cierra/vuelve (no se confirma nada).
function preguntarUsoSaldoAFavor(disponible, maxUsar){
  return new Promise(function(resolve){
    const tope = Math.round(Math.min(disponible, maxUsar)*100)/100;
    const overlay = document.createElement('div');
    overlay.id = 'overlay-uso-saldo-favor';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:650;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(2px)';
    overlay.innerHTML = `
      <div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:420px;max-width:95vw;border:1px solid var(--border);box-shadow:0 20px 60px rgba(0,0,0,.18)">
        <div style="font-size:15px;font-weight:600;margin-bottom:12px">💰 Este cliente tiene ${fmt(disponible)} de saldo a favor. ¿Querés utilizarlo en esta compra?</div>
        <div class="form-group" style="margin-bottom:10px">
          <label style="font-size:11px">Importe a utilizar (hasta ${fmt(tope)})</label>
          <input type="number" id="saf-monto" min="0" max="${tope}" step="0.01" value="${tope}" style="height:32px">
        </div>
        <div id="saf-preview" style="font-size:12px;color:var(--text2);margin-bottom:14px;background:var(--bg2);border-radius:8px;padding:8px 10px"></div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button class="btn btn-primary" id="saf-btn-si">Sí, usar saldo a favor</button>
          <button class="btn" id="saf-btn-no">No, dejarlo disponible</button>
          <button class="btn btn-danger" id="saf-btn-volver">✕ Volver</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const inp = overlay.querySelector('#saf-monto');
    const prev = overlay.querySelector('#saf-preview');
    function cerrar(valor){ overlay.remove(); resolve(valor); }
    function actualizar(){
      const v = Math.round((+inp.value||0)*100)/100;
      const ok = v>0 && v<=tope+0.005;
      prev.textContent = ok
        ? 'Se utilizarán '+fmt(v)+' — quedarán '+fmt(Math.round((disponible-v)*100)/100)+' disponibles.'
        : 'Ingresá un importe entre $1 y '+fmt(tope)+'.';
    }
    inp.addEventListener('input', actualizar);
    actualizar();
    overlay.querySelector('#saf-btn-si').addEventListener('click', function(){
      const v = Math.round((+inp.value||0)*100)/100;
      if(!(v>0) || v>tope+0.005){ alert('El importe a utilizar debe ser mayor a 0 y no superar '+fmt(tope)+'.'); return; }
      cerrar(v);
    });
    overlay.querySelector('#saf-btn-no').addEventListener('click', function(){ cerrar(0); });
    overlay.querySelector('#saf-btn-volver').addEventListener('click', function(){ cerrar(null); });
  });
}
// Lee el panel — si no está abierto, devuelve null (comportamiento
// normal, sin deuda anterior involucrada). Si está abierto, valida SIN
// mutar nada; devuelve 'invalido' si falta algo (el llamador debe
// avisar y NO crear la venta).
//
function leerDeudaAnteriorVenta(totalVenta, estadoPagoVenta){
  const panel = document.getElementById('v-deuda-anterior-panel');
  if(!panel || panel.style.display==='none') return null;
  const didRaw = document.getElementById('v-deuda-anterior-id').value;
  const valorCampo = +document.getElementById('v-deuda-anterior-monto').value||0;
  const clienteId = +document.getElementById('v-cliente').value || 0;
  if(!didRaw){ alert('Elegí qué deuda anterior cobrar (o cancelá esa parte con el botón "Cancelar" del panel).'); return 'invalido'; }
  if(valorCampo<0){ alert('El monto no puede ser negativo.'); return 'invalido'; }
  const disponible = deudaDisponibleSeleccionadaVenta();
  if(estadoPagoVenta==='cobrada'){
    // La distribución real (cuánto va a la venta, cuánto a la deuda, si
    // sobra sin destino) se calcula en guardarVenta() con
    // calcularDistribucionCobroCombinado() — acá solo se entrega el
    // valor tal cual, ya validado como no-negativo.
    return {didRaw, clienteId, valorCampo, disponible};
  }
  if(valorCampo>disponible+0.005){ alert('El monto asignado a la deuda anterior no puede superar lo que debe ('+fmt(disponible)+').'); return 'invalido'; }
  return {didRaw, clienteId, montoIngresado:valorCampo, disponible};
}
function refrescarPreciosClienteVenta(){
  const selListaVenta=document.getElementById('v-lista-precios');
  const listaVal=selListaVenta?selListaVenta.value:'general';
  const listaActiva=(listaVal&&listaVal!=='general')?(db.listasPrecios||[]).find(l=>l.id===+listaVal):null;
  const _modoPaqAhora=ventaModoPaquetes()?'1':'0';
  document.querySelectorAll('#v-items .venta-item-row').forEach(row=>{
    const pidInp=row.querySelector('.sel-producto');
    const pid=pidInp?+pidInp.value:0;
    if(!pid)return;
    const p=db.productos.find(x=>x.id===pid);if(!p)return;
    const selVar=row.querySelector('.sel-variante');
    if(!selVar)return;
    const valActual=selVar.value;
    // si cambió el modo (de/a lista especial), el renglón se convierte: paquetes <-> unidades… (historial no publicado: 07-ventas.md)
    if(row.dataset.modoPaq!==undefined && row.dataset.modoPaq!==_modoPaqAhora){
      const _oAnt=selVar.options[selVar.selectedIndex]; const _uAnt=_oAnt?(+_oAnt.dataset.unidades||1):1;
      const _cI=row.querySelector('.input-cant'), _pI=row.querySelector('.input-precio-unit');
      if(_uAnt>1 && _cI && +_cI.value>0){
        if(_modoPaqAhora==='1'){ _cI.value=Math.round((+_cI.value/_uAnt)*10000)/10000; if(_pI&&_pI.value!=='') _pI.value=Math.round((+_pI.value*_uAnt)*100)/100; }
        else { _cI.value=Math.round((+_cI.value*_uAnt)*100)/100; if(_pI&&_pI.value!=='') _pI.value=Math.round((+_pI.value/_uAnt)*100)/100; }
      }
    }
    row.dataset.modoPaq=_modoPaqAhora;
    if(listaActiva){
      // Con lista activa, las opciones de variante se repueblan 100% desde
      // la lista (solo lo cargado ahí, con su precio) — no desde el
      // catálogo del producto. Las filas que llegan hasta acá ya pertenecen
      // a la lista (seleccionarClienteVenta se encarga de sacar las que no).
      const item=(listaActiva.items||[]).find(i=>i.pid===pid);
      const variantesLista=item?item.variantes:[];
      selVar.innerHTML=variantesLista.map(v=>`<option value="${v.vid}" data-unidades="${(p.variantes&&p.variantes.find(pv=>String(pv.id)===String(v.vid))||{}).unidades||1}" data-precio="${v.precio}">${v.nombre} — ${fmt(v.precio)}</option>`).join('');
      const opcionSigueExistiendo=Array.from(selVar.options).some(o=>o.value===valActual);
      selVar.value=opcionSigueExistiendo?valActual:(selVar.options[0]?selVar.options[0].value:'');
    } else {
      Array.from(selVar.options).forEach(opt=>{
        const v=p.variantes&&p.variantes.length?p.variantes.find(vv=>String(vv.id)===String(opt.value)):null;
        const precioLista=v?v.precio:p.precio;
        const precioFinal=getPrecioCliente(p.id,opt.value,precioLista,listaVal);
        const esp=precioFinal!==precioLista;
        opt.dataset.precio=precioFinal;
        const nombreBase=opt.text.replace(/ — .*/,'');
        opt.text=`${nombreBase} — ${fmt(precioFinal)}${esp?' ★':''}`;
      });
      selVar.value=valActual;
    }
    const opt=selVar.options[selVar.selectedIndex];
    const precioUnitInp=row.querySelector('.input-precio-unit');
    if(precioUnitInp&&opt&&precioUnitInp.dataset.fromVariant==='1'){
      // En la lógica nueva el precio unitario es precio de la variante ÷ sus unidades (igual que onCambioVariante) (historial no publicado: 07-ventas.md)
      precioUnitInp.value = precioUnitDeVariante(opt); // v155: paquete solo con lista especial
    }
  });
  recalcTotal();
}

// Jerarquía de precios (v028):
//  1. Lista de precios: la asignada al cliente (cliente.listaId), o la elegida
//     manualmente en el selector de la Venta si se pasa listaIdOverride (ese
//     override es solo para la venta actual, nunca escribe cliente.listaId).
//  2. Precio general del producto (precioLista, tal cual llega del producto/variante).
// (El precio especial individual por cliente, cliente.preciosEsp, se eliminó
// en v028 — la lista de precios asignada al cliente cumple ese rol ahora.)
// listaIdOverride: string u number con el id de una lista, o 'general' / '' / null
// para indicar explícitamente "sin lista" (no confundir con undefined, que
// significa "no se pasó override, usar la del cliente").
function getPrecioCliente(pid,varId,precioLista,listaIdOverride){
  const cidVal=document.getElementById('v-cliente')?document.getElementById('v-cliente').value:'';
  const cli=cidVal?db.clientes.find(x=>x.id===+cidVal):null;
  // Nivel 1: lista de precios (override de la venta, o la asignada al cliente).
  let listaId;
  if(listaIdOverride!==undefined){
    listaId=(listaIdOverride&&listaIdOverride!=='general')?listaIdOverride:null;
  } else {
    listaId=cli?cli.listaId:null;
  }
  if(listaId){
    const lista=(db.listasPrecios||[]).find(l=>l.id===+listaId);
    if(lista&&lista.items){
      const item=lista.items.find(i=>i.pid===pid);
      if(item&&item.variantes){
        const v=item.variantes.find(v=>String(v.vid)===String(varId));
        if(v) return v.precio;
      }
    }
  }
  // Nivel 2: precio general del producto.
  return precioLista;
}
function buscarProdVenta(input){
  const row=input.closest('.venta-item-row');
  const uid=input.dataset.uid;
  const dd=document.getElementById('dd-'+uid);
  const q=input.value.toLowerCase().trim();
  if(!q){dd.style.display='none';return;}
  // Si hay una lista de precios activa (no "Lista general"), el buscador
  // solo debe ofrecer los productos cargados en esa lista — nada del
  // catálogo general ni de otras listas (v028).
  const selListaVenta=document.getElementById('v-lista-precios');
  const listaVal=selListaVenta?selListaVenta.value:'general';
  let productosBase=db.productos;
  if(listaVal&&listaVal!=='general'){
    const listaActiva=(db.listasPrecios||[]).find(l=>l.id===+listaVal);
    const pidsValidos=listaActiva?(listaActiva.items||[]).map(i=>i.pid):[];
    productosBase=db.productos.filter(p=>pidsValidos.indexOf(p.id)!==-1);
  }
  const matches=productosBase.filter(p=>p.nombre.toLowerCase().includes(q)||p.cat.toLowerCase().includes(q)||(p.codigo&&p.codigo.toLowerCase().includes(q)));
  if(!matches.length){dd.style.display='none';return;}
  // Mostrar todos si hay búsqueda, o los primeros 15 si está en blanco
  const mostrar = q.length>=2 ? matches : matches.slice(0,15);
  dd.innerHTML=mostrar.map(p=>`<div class="prod-dropdown-item" data-pid="${p.id}" onmousedown="seleccionarProdVenta(event,'${uid}',${p.id});evitarRepetidoTrasElegir('${uid}')"><span class="prod-nombre">${p.nombre}</span><span class="prod-cat">${p.cat||''}</span></div>`).join('');
  dd.style.display='block';
  posicionarDropdownFixed(dd,input);
}
// .1 — Calcula la posición del dropdown de producto (position:fixed, ver clase .dd-fixed) en base a la posición real del input en pantalla (historial no publicado: 07-ventas.md)
function posicionarDropdownFixed(dd,input){
  const rect=input.getBoundingClientRect();
  dd.style.position='fixed';
  dd.style.top=(rect.bottom+4)+'px';
  dd.style.left=rect.left+'px';
  dd.style.width=rect.width+'px';
  dd.style.right='auto';
}
function seleccionarProdVenta(e,uid,pid){
  e.preventDefault();
  const row=document.getElementById('dd-'+uid).closest('.venta-item-row');
  const p=db.productos.find(x=>x.id===pid);if(!p)return;
  row.querySelector('.prod-buscar').value=p.nombre;
  row.querySelector('.sel-producto').value=pid;
  document.getElementById('dd-'+uid).style.display='none';
  const selListaVenta=document.getElementById('v-lista-precios');
  const listaVal=selListaVenta?selListaVenta.value:'general';
  const listaActiva=(listaVal&&listaVal!=='general')?(db.listasPrecios||[]).find(l=>l.id===+listaVal):null;
  // Poblar variantes
  const selVar=row.querySelector('.sel-variante');
  let opts='';
  if(listaActiva){
    // Con lista activa, solo se muestran las variantes cargadas en ESA lista
    // (no todo el catálogo del producto) y con el precio de la lista directo.
    const item=(listaActiva.items||[]).find(i=>i.pid===pid);
    const variantesLista=item?item.variantes:[];
    opts=variantesLista.map(v=>`<option value="${v.vid}" data-unidades="${(p.variantes&&p.variantes.find(pv=>String(pv.id)===String(v.vid))||{}).unidades||1}" data-precio="${v.precio}">${v.nombre} — ${fmt(v.precio)}</option>`).join('');
  } else if(p.variantes&&p.variantes.length){
    opts=p.variantes.map(v=>{
      const precioFinal=getPrecioCliente(p.id,v.id,v.precio);
      const esp=precioFinal!==v.precio;
      return `<option value="${v.id}" data-unidades="${v.unidades||1}" data-precio="${precioFinal}">${v.nombre} — ${fmt(precioFinal)}${esp?' ★':''}</option>`;
    }).join('');
  } else {
    const precioFinal=getPrecioCliente(p.id,'base',p.precio);
    const esp=precioFinal!==p.precio;
    opts=`<option value="base" data-unidades="1" data-precio="${precioFinal}">Unidad — ${fmt(precioFinal)}${esp?' ★':''}</option>`;
  }
  selVar.innerHTML=opts;
  // El botón "☑ Varias" solo tiene sentido si el producto realmente tiene más de una variante — se mantiene oculto (y la fila se ve exactamente igual que… (historial no publicado: 07-ventas.md)
  const btnVarias=row.querySelector('.btn-varias-variantes');
  if(btnVarias) btnVarias.style.display=(p.variantes&&p.variantes.length>1)?'flex':'none';
  const precioInp=row.querySelector('.input-precio');
  const primerOpt=selVar.options[0];
  const primerPrecio=primerOpt?+primerOpt.dataset.precio:p.precio;
  const primerUnidades=primerOpt?(+primerOpt.dataset.unidades||1):1;
  if(precioInp){precioInp.value=primerPrecio;}
  const precioUnitInp=row.querySelector('.input-precio-unit');
  const cantInpInicial=row.querySelector('.input-cant');
  if(modalVentaLogicaNueva){
    // Lógica nueva: la variante fija la ESCALA de precio, no el total del renglón (historial no publicado: 07-ventas.md)
    if(precioUnitInp){precioUnitInp.value=ventaModoPaquetes()?primerPrecio:Math.round((primerPrecio/primerUnidades)*100)/100;precioUnitInp.dataset.fromVariant='1';}
    if(cantInpInicial) cantInpInicial.value=ventaModoPaquetes()?1:primerUnidades;
  } else {
    // Lógica vieja (edición de venta anterior a v065): comportamiento
    // exactamente igual al que tenía este modal antes del cambio.
    if(precioUnitInp){precioUnitInp.value=primerPrecio;precioUnitInp.dataset.fromVariant='1';}
  }
  setTimeout(recalcTotal, 0);
  actualizarBloqueoListaVenta();
}
function onCambioVariante(sel){
  const row=sel.closest('.venta-item-row');
  const opt=sel.options[sel.selectedIndex];
  if(opt&&opt.dataset.precio){
    const precioUnitInp=row.querySelector('.input-precio-unit');
    if(modalVentaLogicaNueva){
      // Cambiar de variante fija una nueva escala de precio: la cantidad se recarga a las unidades de la variante elegida (el pedido original: "seleccioná X10… (historial no publicado: 07-ventas.md)
      const unidadesVar=+opt.dataset.unidades||1;
      // ahora el precio mostrado es el de la variante (paquete) y la cantidad arranca en 1 paquete… (historial no publicado: 07-ventas.md)
      if(precioUnitInp){
        precioUnitInp.value=precioUnitDeVariante(opt);
        precioUnitInp.dataset.fromVariant='1';
      }
      const cantInp=row.querySelector('.input-cant');
      if(cantInp) cantInp.value=ventaModoPaquetes()?1:unidadesVar;
    } else {
      // Lógica vieja — comportamiento exactamente igual al que tenía
      // este modal antes del cambio (nunca toca la cantidad).
      if(precioUnitInp&&(!precioUnitInp.value||precioUnitInp.value==='0')){
        precioUnitInp.value=opt.dataset.precio;
      }
      if(precioUnitInp&&precioUnitInp.dataset.fromVariant==='1'){
        precioUnitInp.value=opt.dataset.precio;
      }
      if(precioUnitInp) precioUnitInp.dataset.fromVariant='1';
    }
  }
  setTimeout(recalcTotal, 0);
}
// Si al salir del campo el precio quedó vacío, vuelve el precio de la variante elegida (mismo cálculo que onCambioVariante) (historial no publicado: 07-ventas.md)
function restaurarPrecioUnitSiVacio(inp){
  if(inp.value!=='') return;
  const row=inp.closest('.venta-item-row');
  const sel=row?row.querySelector('.sel-variante'):null;
  const opt=sel?sel.options[sel.selectedIndex]:null;
  if(!opt||!opt.dataset.precio) return;
  const unidades=+opt.dataset.unidades||1;
  inp.value = precioUnitDeVariante(opt); // v155: paquete solo con lista especial
  inp.dataset.fromVariant='1';
  recalcTotal();
}
function onChangePrecioUnit(inp){
  inp.dataset.fromVariant='0'; // el usuario lo tocó manualmente
  recalcTotal();
}
let vPagoSplitCount = 0;

// ── ETAPA 2: selects de Venta poblados desde db.cuentas / db.formasPago ──
// Reemplaza CUENTAS_TRANSFERENCIA/PAGO_A_CUENTA/METODOS_PAGO_GASTO como
// fuente para operaciones nuevas de Venta Local y Envíos. Esas constantes
// siguen existiendo sin cambios, pero solo para leer historial viejo
// (Gastos y Cliente/Cta.Cte. las siguen usando tal cual, sin tocar).
const FORMAS_PAGO_VENTA_RELEVANTES = ['efectivo','transferencia','tarjeta_debito','tarjeta_credito','pago_directo_tercero'];

function opcionesFormaPagoVentaHTML(valorSeleccionado){
  const activas = (db.formasPago||[]).filter(f=>f.activa && FORMAS_PAGO_VENTA_RELEVANTES.includes(f.id));
  return activas.map(f=>`<option value="${f.id}" ${f.id===valorSeleccionado?'selected':''}>${f.id==='pago_directo_tercero'?'Pagó directo a un proveedor':f.nombre}</option>`).join('');
}

// Cuentas elegibles para un pago: activas, visibles para el módulo
// correspondiente (visibleEn.ventaLocal / ventaEnvios / cuentaCorriente),
// habilitadas para el perfil Local si corresponde, favoritas primero y
// después por orden. Función genérica, reusada por Venta y Cta. Cte.
function cuentasDisponiblesPara(campoVisible, tipoDestino){
  return (db.cuentas||[])
    .filter(c=>c.activa)
    .filter(c=>c.visibleEn && c.visibleEn[campoVisible])
    .filter(c=> tipoDestino==='efectivo' ? c.tipo==='efectivo' : c.tipo!=='efectivo')
    .filter(c=> usuarioActual!=='local' || c.habilitadaLocal)
    .sort((a,b)=> (b.favorita?1:0)-(a.favorita?1:0) || (a.orden||0)-(b.orden||0));
}
function cuentasDisponiblesVenta(tipoDestino){
  const campoVisible = ventaCanal==='envios' ? 'ventaEnvios' : 'ventaLocal';
  return cuentasDisponiblesPara(campoVisible, tipoDestino);
}

// Cuenta predeterminada por forma de pago (Configuración → Cuentas y cobros) (historial no publicado: 07-ventas.md)
function cuentaDefaultParaFormaPago(formaPagoId, campoVisible){
  const cuentaId=(db.config&&db.config.cuentaDefaultPorFormaPago)?db.config.cuentaDefaultPorFormaPago[formaPagoId]:null;
  if(!cuentaId) return null;
  const cuenta=(db.cuentas||[]).find(c=>c.id===cuentaId && c.activa && (!campoVisible || (c.visibleEn&&c.visibleEn[campoVisible])));
  return cuenta ? cuenta.id : null;
}

function opcionesCuentaVentaHTML(tipo, valorSeleccionado){
  if(tipo==='pago_directo_tercero'){
    return '<option value="">— Seleccionar —</option>'+PROVEEDORES_LISTA.map(p=>`<option ${p===valorSeleccionado?'selected':''}>${p}</option>`).join('');
  }
  // Efectivo ahora también deja elegir cuenta destino (Caja Local, Caja General, o cualquier otra cuenta de tipo "efectivo" que exista), en vez de decidir… (historial no publicado: 07-ventas.md)
  if(tipo!=='transferencia' && tipo!=='tarjeta_debito' && tipo!=='tarjeta_credito' && tipo!=='efectivo') return '';
  const cuentas=cuentasDisponiblesVenta(tipo);
  if(!cuentas.length) return '<option value="">Sin cuentas configuradas</option>';
  // Si no hay ninguna cuenta preseleccionada (ni default configurado ni valor previo), agregamos una opción vacía real "— Sin predeterminada —" para que e… (historial no publicado: 07-ventas.md)
  const hayPreseleccion = cuentas.some(c=>c.id===valorSeleccionado);
  const blanco = hayPreseleccion ? '' : '<option value="" selected>— Sin predeterminada —</option>';
  return blanco+cuentas.map(c=>`<option value="${c.id}" ${c.id===valorSeleccionado?'selected':''}>${c.nombre}${c.favorita?' ⭐':''}</option>`).join('');
}

function poblarFormaPagoTipoVenta(valorPreseleccionado){
  const sel=document.getElementById('v-pago-tipo');
  if(!sel) return;
  sel.innerHTML='<option value="" disabled '+(valorPreseleccionado?'':'selected')+'>— Seleccioná —</option>'+opcionesFormaPagoVentaHTML(valorPreseleccionado);
  if(valorPreseleccionado) sel.value=valorPreseleccionado;
}

function poblarCuentaVenta(){
  const tipo=document.getElementById('v-pago-tipo').value;
  const wrap=document.getElementById('v-pago-cuenta-wrap');
  const sel=document.getElementById('v-pago-cuenta');
  const lbl=document.getElementById('v-pago-cuenta-label');
  const campoVisible = ventaCanal==='envios' ? 'ventaEnvios' : 'ventaLocal';
  // ETAPA 1 (PRUEBA) — tarjeta_credito agregada al mismo grupo que
  // transferencia/tarjeta_debito: necesita elegir cuenta destino.
  if(tipo==='transferencia'||tipo==='tarjeta_debito'||tipo==='tarjeta_credito'){
    sel.innerHTML=opcionesCuentaVentaHTML(tipo,cuentaDefaultParaFormaPago(tipo,campoVisible));
    if(lbl) lbl.textContent='Cuenta';
    wrap.style.display='block';
    actualizarVisibilidadRecargoCreditoVenta();
  } else if(tipo==='pago_directo_tercero'){
    sel.innerHTML=opcionesCuentaVentaHTML(tipo,null);
    if(lbl) lbl.textContent='¿A qué proveedor?';
    wrap.style.display='block';
  } else if(tipo==='efectivo'){
    // Default sugerido = el mismo criterio de siempre según canal (local -> Caja Local, envíos -> Caja General), pero ahora editable: si hay una cuenta conf… (historial no publicado: 07-ventas.md)
    const defaultCanal = ventaCanal==='envios' ? 'caja_general' : 'caja_local';
    const preseleccion = cuentaDefaultParaFormaPago(tipo,campoVisible) || defaultCanal;
    sel.innerHTML=opcionesCuentaVentaHTML(tipo,preseleccion);
    if(lbl) lbl.textContent='¿A qué caja va este efectivo?';
    wrap.style.display='block';
  } else {
    wrap.style.display='none';
    actualizarVisibilidadRecargoCreditoVenta();
  }
}

// ETAPA 1 (PRUEBA) — Campo de % de recargo de tarjeta de crédito, en la
// forma de pago PRINCIPAL (no combinada). Solo visible con tarjeta de
// crédito. Precarga el % configurado en Configuración → Formas de cobro
// (db.formasPago, id:'tarjeta_credito'), editable para ESTA venta puntual
// sin tocar ese default — se guarda en el input, se lee recién al armar
// los pagos (construirPagosDesdeSeleccionVenta), nunca se reescribe sola
// db.formasPago.
function porcentajeRecargoCreditoDefault(){
  const fp=(db.formasPago||[]).find(x=>x.id==='tarjeta_credito');
  return (fp && fp.comision && fp.comision.tipo==='porcentaje') ? fp.comision.valor : 5;
}
function actualizarVisibilidadRecargoCreditoVenta(){
  const wrap=document.getElementById('v-recargo-credito-wrap');
  if(!wrap) return;
  const tipo=document.getElementById('v-pago-tipo').value;
  if(tipo==='tarjeta_credito'){
    wrap.style.display='flex';
    const inp=document.getElementById('v-recargo-credito-pct');
    if(inp && (inp.value===''||inp.value===null||inp.dataset.tocado!=='1')) inp.value=porcentajeRecargoCreditoDefault();
  } else {
    wrap.style.display='none';
  }
  if(typeof recalcTotal==='function') recalcTotal();
}

// v178: "Pagó con más de una forma" rediseñado. Cada forma tiene su propio monto (también la
// primera, en v-pago-principal-monto) y abajo se ve cuánto falta asignar. Solo cambia la pantalla:
// al guardar se sigue usando leerFormasPagoVenta(), que asigna a la primera forma "el resto"; como
// no se deja confirmar hasta que las formas sumen justo el total, ese resto es lo que se escribió.
let _vSplitPrincipalAuto=false;   // al restaurar una venta/borrador: completar el monto de la 1ª forma solo
let _vObjetivoSplit=null;         // "total a cobrar hoy" que calcula el resumen de cobro
function agregarFormaPagoVenta(monto, tipoPreset, cuentaPreset){
  vPagoSplitCount++;
  const cont = document.getElementById('v-pago-split-extra');
  const restaurando = monto!==undefined && monto!==null && monto!=='';
  if(restaurando && !cont.querySelector('.v-pago-split-row')) _vSplitPrincipalAuto=true;
  const row = document.createElement('div');
  row.className = 'v-pago-split-row';
  row.style.cssText = 'display:flex;gap:6px;margin-top:6px;align-items:center';
  // La forma nueva arranca en Transferencia si la principal es Efectivo (la combinación más común)
  const principal = (document.getElementById('v-pago-tipo')||{}).value;
  const hayTransf = (db.formasPago||[]).some(f=>f.id==='transferencia' && f.activa);
  const tipoInicial = tipoPreset || (principal==='efectivo' && hayTransf ? 'transferencia' : 'efectivo');
  // Si no viene un cuentaPreset explícito (fila nueva, no una que se está restaurando desde un pago ya guardado), se resuelve la cuenta predeterminada con… (historial no publicado: 07-ventas.md)
  const campoVisible = ventaCanal==='envios' ? 'ventaEnvios' : 'ventaLocal';
  const cuentaInicial = cuentaPreset || cuentaDefaultParaFormaPago(tipoInicial, campoVisible);
  // ETAPA 1 (PRUEBA) — campo de % de recargo propio de ESTA fila, solo
  // visible cuando la fila es tarjeta de crédito. Vive en la fila para
  // que un pago combinado (ej. mitad efectivo, mitad crédito) calcule el
  // recargo ÚNICAMENTE sobre el monto de ESA fila, nunca sobre el total
  // combinado ni sobre las demás formas de pago.
  const esCreditoInicial = tipoInicial==='tarjeta_credito';
  row.innerHTML = `
    <span class="split-n v-split-n"></span>
    <select style="flex:1.1;height:34px;min-width:0" class="v-pago-split-tipo" onchange="onCambioTipoSplitVenta(this)">${opcionesFormaPagoVentaHTML(tipoInicial)}</select>
    <select style="flex:1.3;height:34px;min-width:0" class="v-pago-split-cuenta">${opcionesCuentaVentaHTML(tipoInicial, cuentaInicial)}</select>
    <input type="number" min="0" placeholder="Monto" class="v-pago-split-monto" style="flex:1;height:34px;min-width:0;font-weight:600" value="${restaurando?monto:''}" oninput="actualizarInfoSplitVenta()">
    <input type="number" min="0" max="100" step="0.01" placeholder="% recargo" class="v-pago-split-recargo-pct" style="flex:0.7;height:34px;min-width:0;display:${esCreditoInicial?'block':'none'}" value="${esCreditoInicial?porcentajeRecargoCreditoDefault():''}" oninput="actualizarInfoSplitVenta()" title="% de recargo por tarjeta de crédito, solo sobre el monto de esta fila">
    <button type="button" class="btn btn-danger" style="padding:4px 9px;font-size:11px" onclick="this.closest('.v-pago-split-row').remove();actualizarInfoSplitVenta()" title="Quitar esta forma">✕</button>`;
  cont.appendChild(row);
  actualizarInfoSplitVenta();
  if(!restaurando){
    // cursor en el primer monto vacío: primero el de la forma 1, si no, el de la fila nueva
    const pm=document.getElementById('v-pago-principal-monto');
    if(pm && pm.value==='') pm.focus(); else { const m=row.querySelector('.v-pago-split-monto'); if(m) m.focus(); }
  }
}
function onCambioTipoSplitVenta(sel){
  const row=sel.closest('.v-pago-split-row');
  const cuentaSel=row.querySelector('.v-pago-split-cuenta');
  const campoVisible = ventaCanal==='envios' ? 'ventaEnvios' : 'ventaLocal';
  cuentaSel.innerHTML=opcionesCuentaVentaHTML(sel.value, cuentaDefaultParaFormaPago(sel.value, campoVisible));
  // ETAPA 1 (PRUEBA) — mostrar/ocultar el % de recargo de ESTA fila según
  // si pasó a ser (o dejó de ser) tarjeta de crédito.
  const recargoInp=row.querySelector('.v-pago-split-recargo-pct');
  if(recargoInp){
    if(sel.value==='tarjeta_credito'){
      recargoInp.style.display='block';
      if(!recargoInp.value) recargoInp.value=porcentajeRecargoCreditoDefault();
    } else {
      recargoInp.style.display='none';
    }
  }
  actualizarInfoSplitVenta();
}
function _vSplitTotalObjetivo(){
  if(typeof _vObjetivoSplit==='number' && !isNaN(_vObjetivoSplit)) return _vObjetivoSplit;
  const totalEl = document.getElementById('v-total');
  return totalEl ? (+(totalEl.textContent.replace(/[^\d,-]/g,'').replace(',','.'))||0) : 0;
}
function _vSplitNombreForma(sel){
  if(!sel || sel.selectedIndex<0 || !sel.options[sel.selectedIndex]) return '';
  return sel.options[sel.selectedIndex].textContent.trim();
}
// Estado del pago combinado: {activo, total, asignado, falta}
function estadoSplitVenta(){
  const extraRows = [...document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row')];
  const total = Math.round(_vSplitTotalObjetivo()*100)/100;
  if(!extraRows.length) return {activo:false, total, asignado:total, falta:0};
  const pm = document.getElementById('v-pago-principal-monto');
  const principal = pm ? (+pm.value||0) : 0;
  const sumExtra = extraRows.reduce((a,row)=>a+(+row.querySelector('.v-pago-split-monto').value||0),0);
  const asignado = Math.round((principal+sumExtra)*100)/100;
  return {activo:true, total, asignado, falta:Math.round((total-asignado)*100)/100, principal, extraRows};
}
function actualizarInfoSplitVenta(){
  const info = document.getElementById('v-pago-split-info');
  if(!info) return;
  info.textContent='';
  const extraRows = [...document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row')];
  const activo = extraRows.length>0;
  const wrapPM=document.getElementById('v-pago-principal-monto-wrap');
  const panel=document.getElementById('v-pago-split-panel');
  const btn=document.getElementById('v-pago-split-btn');
  if(wrapPM) wrapPM.style.display = activo ? 'block' : 'none';
  if(panel) panel.style.display = activo ? 'block' : 'none';
  if(btn) btn.style.display = activo ? 'none' : '';
  // Fase 1 (v013): Monto recibido queda fuera de alcance en cuanto
  // hay algún pago combinado — se oculta apenas se agrega la primera
  // fila extra, y se restaura si se quitan todas. (v178: con pago
  // combinado, el "efectivo que te dio" va en el panel de abajo.)
  const wrapMR=document.getElementById('v-monto-recibido-wrap');
  if(wrapMR){
    const tipoSelPrincipalMR=document.getElementById('v-pago-tipo');
    if(activo){
      wrapMR.style.display='none';
    } else if(tipoSelPrincipalMR && tipoSelPrincipalMR.value==='efectivo'){
      wrapMR.style.display='block';
    }
  }
  if(!activo){ const pm=document.getElementById('v-pago-principal-monto'); if(pm) pm.value=''; _vSplitPrincipalAuto=false; return; }
  extraRows.forEach((row,i)=>{ const n=row.querySelector('.v-split-n'); if(n) n.textContent=i+2; });
  const pm=document.getElementById('v-pago-principal-monto');
  // Venta o borrador restaurado: la 1ª forma se completa sola con lo que corresponde
  if(_vSplitPrincipalAuto && pm && pm.value===''){
    const tot=_vSplitTotalObjetivo();
    if(tot>0){
      const sumExtra=extraRows.reduce((a,row)=>a+(+row.querySelector('.v-pago-split-monto').value||0),0);
      pm.value=Math.max(0, Math.round((tot-sumExtra)*100)/100);
      _vSplitPrincipalAuto=false;
    }
  }
  const st=estadoSplitVenta();
  const est=document.getElementById('v-split-estado');
  const comp=document.getElementById('v-split-completar');
  // Formas y montos, para el texto "Completo: $10.000 Efectivo + $8.500 Transferencia"
  const partes=[];
  const nombrePral=_vSplitNombreForma(document.getElementById('v-pago-tipo'));
  if(st.principal>0) partes.push(fmt(st.principal)+' '+nombrePral);
  extraRows.forEach(row=>{ const m=+row.querySelector('.v-pago-split-monto').value||0; if(m>0) partes.push(fmt(m)+' '+_vSplitNombreForma(row.querySelector('.v-pago-split-tipo'))); });
  if(est){
    if(Math.abs(st.falta)<0.005){
      est.className='split-estado ok'; est.innerHTML=`<span>✓ Completo: ${escHtml(partes.join(' + '))}</span><span>${fmt(st.total)}</span>`;
    } else if(st.falta>0){
      est.className='split-estado falta'; est.innerHTML=`<span>⚠ Falta asignar</span><span>${fmt(st.falta)}</span>`;
    } else {
      est.className='split-estado pasa'; est.innerHTML=`<span>⚠ Te pasaste del total (${fmt(st.total)})</span><span>${fmt(-st.falta)}</span>`;
    }
  }
  if(comp){
    // "Poner lo que falta" va en el primer monto vacío; si no hay ninguno vacío, en la última forma
    let destino=null;
    if(pm && pm.value==='') destino='forma 1';
    else { const vacias=extraRows.filter(r=>r.querySelector('.v-pago-split-monto').value===''); destino='forma '+((vacias.length? extraRows.indexOf(vacias[0]) : extraRows.length-1)+2); }
    if(st.falta>0.005){ comp.style.display=''; comp.textContent='↳ Poner lo que falta ('+fmt(st.falta)+') en la '+destino; }
    else comp.style.display='none';
  }
  // Efectivo que te dio el cliente → vuelto (solo informativo, no se guarda)
  const efvo=(document.getElementById('v-pago-tipo').value==='efectivo' ? st.principal : 0)
    + extraRows.reduce((a,row)=>a+(row.querySelector('.v-pago-split-tipo').value==='efectivo' ? (+row.querySelector('.v-pago-split-monto').value||0) : 0),0);
  const hayEfvo=document.getElementById('v-pago-tipo').value==='efectivo' || extraRows.some(r=>r.querySelector('.v-pago-split-tipo').value==='efectivo');
  const rw=document.getElementById('v-split-recibido-wrap'), vu=document.getElementById('v-split-vuelto'), rc=document.getElementById('v-split-recibido');
  if(rw) rw.style.display = hayEfvo ? 'flex' : 'none';
  if(vu && rc){
    const rec=+rc.value||0;
    if(!rec || !efvo) vu.textContent='';
    else if(rec>=efvo) vu.innerHTML='→ vuelto <b>'+fmt(Math.round((rec-efvo)*100)/100)+'</b>';
    else vu.innerHTML='<span style="color:var(--red-text)">→ faltan '+fmt(Math.round((efvo-rec)*100)/100)+' de efectivo</span>';
  }
  const btnConf=document.getElementById('btn-confirmar-venta');
  if(btnConf) btnConf.classList.toggle('split-incompleto', Math.abs(st.falta)>=0.005);
}
function completarSplitVenta(){
  const st=estadoSplitVenta(); if(!st.activo || st.falta<=0.005) return;
  const pm=document.getElementById('v-pago-principal-monto');
  let inp=null;
  if(pm && pm.value==='') inp=pm;
  else { const vac=st.extraRows.find(r=>r.querySelector('.v-pago-split-monto').value===''); inp=(vac||st.extraRows[st.extraRows.length-1]).querySelector('.v-pago-split-monto'); }
  inp.value=Math.round(((+inp.value||0)+st.falta)*100)/100;
  if(inp===pm) _vSplitPrincipalAuto=false;
  recalcTotal(); // refresca el resumen de cobro y el estado del pago combinado
}
// Al confirmar: con pago combinado, las formas tienen que sumar justo el total.
function validarSplitVenta(){
  const estadoSel=document.getElementById('v-estado-pago');
  if(estadoSel && estadoSel.value!=='cobrada') return true;
  const st=estadoSplitVenta();
  if(!st.activo || Math.abs(st.falta)<0.005) return true;
  if(st.falta>0) alert('Pagó con más de una forma, pero falta asignar '+fmt(st.falta)+'.\n\nCompletá los montos (o tocá "Poner lo que falta") hasta llegar a '+fmt(st.total)+'.');
  else alert('Las formas de pago suman '+fmt(st.asignado)+', '+fmt(-st.falta)+' más que el total ('+fmt(st.total)+'). Corregí los montos.');
  return false;
}
function limpiarSplitVenta(){
  vPagoSplitCount = 0;
  _vSplitPrincipalAuto = false;
  _vObjetivoSplit = null;
  const cont = document.getElementById('v-pago-split-extra');
  if(cont) cont.innerHTML='';
  const info = document.getElementById('v-pago-split-info');
  if(info) info.textContent='';
  ['v-pago-principal-monto','v-split-recibido'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
  const wrapPM=document.getElementById('v-pago-principal-monto-wrap'); if(wrapPM) wrapPM.style.display='none';
  const panel=document.getElementById('v-pago-split-panel'); if(panel) panel.style.display='none';
  const btn=document.getElementById('v-pago-split-btn'); if(btn) btn.style.display='';
  const btnConf=document.getElementById('btn-confirmar-venta'); if(btnConf) btnConf.classList.remove('split-incompleto');
}
// Convierte una fila de UI (tipo + cuenta/proveedor + monto) a un objeto
// de trabajo intermedio, previo a calcular comisión y armar el pago final.
// ETAPA 1 (PRUEBA) — porcentajeRecargo: solo relevante cuando
// formaPagoId==='tarjeta_credito'; viaja junto a la fila para que
// construirPagosDesdeSeleccionVenta calcule el recargo de ESTA fila con
// el % que se editó en pantalla (o el default de Configuración si no se
// tocó nada), nunca con un % global fijo.
function filaSeleccionAPago(formaPagoId, cuentaOProveedor, monto, porcentajeRecargo){
  if(formaPagoId==='pago_directo_tercero') return {formaPagoId, cuentaId:null, terceroDestino:cuentaOProveedor||'', monto};
  // Antes, para efectivo se descartaba acá cualquier cuenta elegida (quedaba en null a propósito, "se resuelve por canal" más adelante) (historial no publicado: 07-ventas.md)
  const fila={formaPagoId, cuentaId:cuentaOProveedor||null, monto};
  if(formaPagoId==='tarjeta_credito') fila.porcentajeRecargo=porcentajeRecargo;
  return fila;
}

// Lee el formulario de Venta (principal + filas combinadas) y devuelve las
// filas {formaPagoId, cuentaId|terceroDestino, monto} listas para construir
// venta.pagos. Devuelve false si la suma no cierra con el total.
function leerFormasPagoVenta(totalMonto){
  const principalTipo=document.getElementById('v-pago-tipo').value;
  const principalCuentaSel=document.getElementById('v-pago-cuenta');
  const principalCuenta=principalCuentaSel?principalCuentaSel.value:'';
  // ETAPA 1 (PRUEBA) — % de recargo de la forma de pago PRINCIPAL (solo
  // se lee si es tarjeta_credito; el campo puede ni existir en pantallas
  // viejas, de ahí el chequeo de null).
  const principalRecargoInp=document.getElementById('v-recargo-credito-pct');
  const principalRecargoPct=(principalTipo==='tarjeta_credito' && principalRecargoInp)
    ? (+principalRecargoInp.value || 0) : undefined;
  const extraRows=[...document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row')];
  if(!extraRows.length){
    return [filaSeleccionAPago(principalTipo, principalCuenta, totalMonto, principalRecargoPct)];
  }
  const filasExtra=extraRows.map(row=>{
    const tipoFila=row.querySelector('.v-pago-split-tipo').value;
    const recargoInp=row.querySelector('.v-pago-split-recargo-pct');
    const recargoPct=(tipoFila==='tarjeta_credito' && recargoInp) ? (+recargoInp.value||0) : undefined;
    return filaSeleccionAPago(
      tipoFila,
      row.querySelector('.v-pago-split-cuenta').value,
      +row.querySelector('.v-pago-split-monto').value||0,
      recargoPct
    );
  });
  const sumExtra=filasExtra.reduce((a,f)=>a+f.monto,0);
  const resto=Math.round((totalMonto-sumExtra)*100)/100;
  if(resto<0){ alert('La suma de las formas de pago supera el total de la venta.'); return false; }
  return [filaSeleccionAPago(principalTipo, principalCuenta, resto, principalRecargoPct), ...filasExtra.filter(f=>f.monto>0)];
}
function recalcTotal(){
  let tot=0;
  document.querySelectorAll('#v-items .venta-item-row').forEach(row=>{
    const selVar=row.querySelector('.sel-variante');
    const opt=selVar?selVar.options[selVar.selectedIndex]:null;
    // Fallback defensivo (el campo de precio unitario normalmente ya viene cargado por seleccionarProdVenta/onCambioVariante): en lógica nueva el valor de r… (historial no publicado: 07-ventas.md)
    const precioBase=opt&&opt.dataset.precio?+precioUnitDeVariante(opt):0; // v155
    const cantInp=row.querySelector('.input-cant');
    const cant=cantInp&&cantInp.value?+cantInp.value:1;
    const precioUnitInp=row.querySelector('.input-precio-unit');
    let precioUnit=precioBase;
    const _precioVacioEditando = !!(precioUnitInp && precioUnitInp.value==='' && precioUnitInp.dataset.fromVariant==='0');
    if(_precioVacioEditando) precioUnit=0; // v127 — campo vaciado a propósito: subtotal en 0 hasta que escriba un precio
    if(precioUnitInp){
      if(precioUnitInp.value!==''&&precioUnitInp.value!==null){
        precioUnit=+precioUnitInp.value;
      } else if(precioBase>0 && precioUnitInp.dataset.fromVariant!=='0'){
        // Solo se autocompleta si el usuario NO está editando el campo (onChangePrecioUnit marca fromVariant='0') (historial no publicado: 07-ventas.md)
        precioUnitInp.value=precioBase;
      }
    }
    const descItemInp=row.querySelector('.input-descuento-item');
    const descItem=descItemInp&&descItemInp.value?Math.min(100,Math.max(0,+descItemInp.value)):0;
    const precioConDesc=descItem>0?precioUnit*(1-descItem/100):precioUnit;
    const subtotal=Math.round(precioConDesc*cant);
    const precioInp=row.querySelector('.input-precio');
    if(precioInp&&precioUnit>0)precioInp.value=subtotal;
    else if(precioInp&&_precioVacioEditando)precioInp.value='';
    tot+=subtotal;
  });
  // Descuento general de la venta
  const descGenInp=document.getElementById('v-descuento-general');
  const descGen=descGenInp&&descGenInp.value?Math.min(100,Math.max(0,+descGenInp.value)):0;
  const totalFinal=descGen>0?Math.round(tot*(1-descGen/100)):tot;
  const el=document.getElementById('v-total');
  if(el)el.textContent=fmt(totalFinal);
  const descLbl=document.getElementById('v-descuento-label');
  if(descLbl){
    if(descGen>0){
      descLbl.textContent=`(−${descGen}% = ${fmt(tot-totalFinal)})`;
      descLbl.style.display='inline';
    } else {
      descLbl.style.display='none';
    }
  }
  actualizarInfoSplitVenta();
  // Recalcular el aviso de vuelto/falta-cobrar cada vez que cambia el total (productos, cantidades, descuentos) — no solo cuando se toca el campo "Monto r… (historial no publicado: 07-ventas.md)
  actualizarAvisoMontoRecibido(totalFinal);
  // Idem para el resumen de cobro visual (compra + deuda anterior)… (historial no publicado: 07-ventas.md)
  actualizarResumenCobroVenta(totalFinal);
  return totalFinal;
}
// ETAPA 1 (PRUEBA) — Resumen de cobro (compra actual + pago de saldo
// anterior, si lo hay, + recargo de tarjeta de crédito si corresponde).
// Es PURAMENTE VISUAL: vuelve a leer los mismos campos que ya usan
// leerFormasPagoVenta()/leerDeudaAnteriorVenta() al confirmar, pero sin
// validar ni mostrar alert() — así se puede refrescar en cada tecleo sin
// interrumpir a la usuaria. No suma, resta ni registra nada por su cuenta:
// es sólo una vista previa de lo que el guardado real va a calcular.
function actualizarResumenCobroVenta(totalVenta){
  const box=document.getElementById('v-resumen-cobro');
  if(!box) return;
  totalVenta = totalVenta||0;
  const panel=document.getElementById('v-deuda-anterior-panel');
  const deudaAbierta = !!(panel && panel.style.display!=='none');
  // Vista previa coherente con lo que guardarVenta() va a calcular de verdad al confirmar: misma lógica de distribución (calcularDistribucionCobroCombinad… (historial no publicado: 07-ventas.md)
  const estadoPagoPreview = document.getElementById('v-estado-pago') ? document.getElementById('v-estado-pago').value : '';
  const disponiblePreview = deudaAbierta && typeof deudaDisponibleSeleccionadaVenta==='function' ? deudaDisponibleSeleccionadaVenta() : 0;
  const campoMontoHoy = +document.getElementById('v-deuda-anterior-monto').value||0;

  let montoDeuda=0, saldoVentaPendiente=0, saldoDeudaDespues=disponiblePreview, excedenteSinDestino=0, saldoAFavorPreview=0;
  if(deudaAbierta){
    if(estadoPagoPreview==='pendiente'){
      // Escenario D: la venta nueva queda pendiente por elección del
      // vendedor. El dinero recibido hoy se aplica únicamente a la deuda
      // anterior; la venta sigue pendiente, nunca se le aplica nada.
      montoDeuda = Math.max(0, Math.round(Math.min(campoMontoHoy, disponiblePreview)*100)/100);
      saldoVentaPendiente = totalVenta;
      saldoDeudaDespues = Math.round((disponiblePreview-montoDeuda)*100)/100;
      excedenteSinDestino = Math.max(0, Math.round((campoMontoHoy-montoDeuda)*100)/100);
    } else {
      const dist = calcularDistribucionCobroCombinado(totalVenta, campoMontoHoy, disponiblePreview);
      montoDeuda = dist.aplicadoDeuda;
      saldoVentaPendiente = dist.saldoVentaPendiente;
      saldoDeudaDespues = dist.saldoDeudaDespues;
      // con la venta cobrándose hoy, lo que sobra ya no es un error: queda como saldo a favor del cliente (se registra al confirmar)… (historial no publicado: 07-ventas.md)
      saldoAFavorPreview = dist.excedenteSinDestino;
    }
  }
  const aplicadoVenta = deudaAbierta ? Math.round((totalVenta-saldoVentaPendiente)*100)/100 : totalVenta;

  const elVenta=document.getElementById('v-resumen-cobro-venta');
  if(elVenta) elVenta.textContent=fmt(totalVenta);

  // Deuda anterior: total adeudado (informativo) + lo asignado hoy.
  const filaDeudaTotal=document.getElementById('v-resumen-cobro-deuda-total-row');
  if(filaDeudaTotal){
    if(deudaAbierta){
      const disponible = typeof deudaDisponibleSeleccionadaVenta==='function' ? deudaDisponibleSeleccionadaVenta() : 0;
      filaDeudaTotal.style.display='flex';
      const elDT=document.getElementById('v-resumen-cobro-deuda-total');
      if(elDT) elDT.textContent=fmt(disponible);
    } else {
      filaDeudaTotal.style.display='none';
    }
  }
  const elAsignadoVenta=document.getElementById('v-resumen-cobro-asignado-venta');
  if(elAsignadoVenta) elAsignadoVenta.textContent=fmt(aplicadoVenta);
  const filaSaldoVenta=document.getElementById('v-resumen-cobro-saldo-venta-row');
  if(filaSaldoVenta){
    if(deudaAbierta && saldoVentaPendiente>0.005){
      filaSaldoVenta.style.display='flex';
      const elSV=document.getElementById('v-resumen-cobro-saldo-venta');
      if(elSV) elSV.textContent=fmt(saldoVentaPendiente);
    } else {
      filaSaldoVenta.style.display='none';
    }
  }
  const filaDeuda=document.getElementById('v-resumen-cobro-deuda-row');
  if(filaDeuda){
    if(montoDeuda>0){
      filaDeuda.style.display='flex';
      const elDeuda=document.getElementById('v-resumen-cobro-deuda');
      if(elDeuda) elDeuda.textContent=fmt(montoDeuda);
    } else {
      filaDeuda.style.display='none';
    }
  }
  const filaSaldoDeuda=document.getElementById('v-resumen-cobro-saldo-deuda-despues-row');
  if(filaSaldoDeuda){
    if(deudaAbierta){
      filaSaldoDeuda.style.display='flex';
      const elSD=document.getElementById('v-resumen-cobro-saldo-deuda-despues');
      if(elSD) elSD.textContent=fmt(saldoDeudaDespues);
    } else {
      filaSaldoDeuda.style.display='none';
    }
  }
  const filaSaldoFavor=document.getElementById('v-resumen-cobro-saldofavor-row');
  if(filaSaldoFavor){
    if(deudaAbierta && saldoAFavorPreview>0.005){
      filaSaldoFavor.style.display='flex';
      const elSF=document.getElementById('v-resumen-cobro-saldofavor');
      if(elSF) elSF.textContent=fmt(saldoAFavorPreview);
    } else {
      filaSaldoFavor.style.display='none';
    }
  }
  const filaExcedente=document.getElementById('v-resumen-cobro-excedente-row');
  if(filaExcedente){
    if(deudaAbierta && excedenteSinDestino>0.005){
      filaExcedente.style.display='flex';
      const elEx=document.getElementById('v-resumen-cobro-excedente');
      if(elEx) elEx.textContent=fmt(excedenteSinDestino);
    } else {
      filaExcedente.style.display='none';
    }
  }

  // Recargo de tarjeta de crédito: releemos las mismas filas de forma de
  // pago que usará leerFormasPagoVenta(), pero sólo para mostrar (sin
  // alert ni validación) — igual cálculo que construirPagosDesdeSeleccionVenta.
  const totalAPagarHoy = Math.round((aplicadoVenta+montoDeuda+saldoAFavorPreview)*100)/100;
  _vObjetivoSplit = totalAPagarHoy; // v178: el pago combinado tiene que sumar esto
  let filasVisual=[];
  const tipoElPral=document.getElementById('v-pago-tipo');
  if(tipoElPral){
    const principalTipo=tipoElPral.value;
    const principalCuentaSel=document.getElementById('v-pago-cuenta');
    const principalCuenta=principalCuentaSel?principalCuentaSel.value:'';
    const principalRecargoInp=document.getElementById('v-recargo-credito-pct');
    const principalRecargoPct=(principalTipo==='tarjeta_credito' && principalRecargoInp) ? (+principalRecargoInp.value||0) : undefined;
    const extraRows=[...document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row')];
    const filasExtra=extraRows.map(row=>{
      const tipoFila=row.querySelector('.v-pago-split-tipo').value;
      const recargoInp=row.querySelector('.v-pago-split-recargo-pct');
      const recargoPct=(tipoFila==='tarjeta_credito' && recargoInp) ? (+recargoInp.value||0) : undefined;
      const montoFila=+row.querySelector('.v-pago-split-monto').value||0;
      return {tipoFila, recargoPct, montoFila};
    });
    const sumExtra=filasExtra.reduce((a,f)=>a+f.montoFila,0);
    const restoPrincipal=Math.round((totalAPagarHoy-sumExtra)*100)/100;
    filasVisual=[{tipoFila:principalTipo, recargoPct:principalRecargoPct, montoFila:Math.max(0,restoPrincipal)},
      ...filasExtra.filter(f=>f.montoFila>0)];
  }
  let totalRecargo=0;
  const nombresMedios={efectivo:'Efectivo', transferencia:'Transferencia', tarjeta_debito:'Tarjeta débito', tarjeta_credito:'Tarjeta crédito', cuenta_corriente:'Cuenta corriente', pago_directo_tercero:'Pago directo a proveedor'};
  const medios = filasVisual.filter(f=>f.montoFila>0).map(f=>{
    if(f.tipoFila==='tarjeta_credito' && typeof calcularRecargoCredito==='function'){
      const pct = (typeof f.recargoPct==='number' && !isNaN(f.recargoPct)) ? f.recargoPct : porcentajeRecargoCreditoDefault();
      const r = calcularRecargoCredito(f.montoFila, pct);
      totalRecargo += r.montoRecargo;
      return `${nombresMedios[f.tipoFila]||f.tipoFila}: ${fmt(f.montoFila)} (+${fmt(r.montoRecargo)} recargo)`;
    }
    return `${nombresMedios[f.tipoFila]||f.tipoFila}: ${fmt(f.montoFila)}`;
  });
  totalRecargo = Math.round(totalRecargo*100)/100;

  const filaRecargo=document.getElementById('v-resumen-cobro-recargo-row');
  if(filaRecargo){
    if(totalRecargo>0){
      filaRecargo.style.display='flex';
      const elR=document.getElementById('v-resumen-cobro-recargo');
      if(elR) elR.textContent=fmt(totalRecargo);
    } else {
      filaRecargo.style.display='none';
    }
  }
  const elTotal=document.getElementById('v-resumen-cobro-total');
  if(elTotal) elTotal.textContent=fmt(totalAPagarHoy+totalRecargo);
  const elMedios=document.getElementById('v-resumen-cobro-medios');
  // v5b (PRUEBA) — Con un único medio de pago y sin recargo, esta línea solo
  // repetía el total que ya muestra "TOTAL A COBRAR HOY": se oculta. Con
  // varios medios o con recargo de tarjeta sigue mostrándose (aporta detalle).
  const _soloUnMedioSinRecargo = medios.length<=1 && totalRecargo<=0;
  if(elMedios) elMedios.innerHTML = (medios.length && !_soloUnMedioSinRecargo) ? medios.join('<br>') : '';
  const elSaldos=document.getElementById('v-resumen-cobro-saldos');
  if(elSaldos){
    const sumPagos = filasVisual.reduce((a,f)=>a+f.montoFila,0);
    const diferencia = Math.round((totalAPagarHoy-sumPagos)*100)/100;
    if(Math.abs(diferencia)<0.005) elSaldos.textContent='';
    else if(diferencia>0) elSaldos.textContent=`Falta cobrar ${fmt(diferencia)}`;
    else elSaldos.textContent=`Vuelto / excedente: ${fmt(Math.abs(diferencia))}`;
  }
  if(typeof actualizarInfoSplitVenta==='function') actualizarInfoSplitVenta(); // v178
}
// ══════════════════════════════════════════════════════════════════
// ETAPA 1 (v007) — Sincronización Ventas ↔ Cuenta Corriente.
// Punto ÚNICO que crea, actualiza o reactiva la deuda de cta. cte.
// vinculada a una venta (por ventaId). Se llama tanto al crear como
// al editar una venta — nunca se toca db.cuentaCorriente "a mano" en
// ningún otro lugar del alta/edición de venta.
//
// Garantiza:
// - Como máximo UNA deuda por venta (ventaId).
// - Si la venta está pendiente y tiene cliente: existe una deuda con
//   el monto y el cliente actuales de la venta.
// - Si la venta está cobrada: la deuda (si existía) queda saldada.
// - Si la venta vuelve de cobrada a pendiente: la deuda se reactiva
//   desde cero (el pago viejo ya se revirtió aparte, en
//   revertirPagosVentaCompleto — acá solo se sincroniza el lado de
//   cta. cte.).
// - Si el total baja por debajo de lo ya pagado en esa deuda, se
//   acota `pagado` al nuevo monto para no dejar un estado imposible
//   (no maneja "crédito a favor" — caso de borde deliberadamente
//   fuera de este alcance).
// - Si la venta queda pendiente SIN cliente, no crea ni toca nada acá
//   — ese estado ya no debería poder guardarse (ver validación nueva
//   en guardarVenta).
// ══════════════════════════════════════════════════════════════════
function sincronizarCuentaCorrienteVenta(venta){
  if(!db.cuentaCorriente) db.cuentaCorriente=[];
  let cc = db.cuentaCorriente.find(d=>d.ventaId===venta.id);
  // v167: si todavía no llegó acá pero ya está en la nube, se usa esa (antes se creaba otra y quedaba duplicada)
  if(!cc){
    try{
      const enNube=((_syncBase&&_syncBase.cuentaCorriente)||[]).find(d=>d.ventaId===venta.id && !d.anulada);
      if(enNube){ cc=JSON.parse(JSON.stringify(enNube)); db.cuentaCorriente.push(cc); }
    }catch(e){}
  }

  if(venta.estado==='pendiente' && venta.clienteId){
    const cli = db.clientes.find(c=>c.id===venta.clienteId);
    if(!cc){
      const hoy30 = new Date(); hoy30.setDate(hoy30.getDate()+30);
      if(!db.next.cc) db.next.cc=1;
      db.cuentaCorriente.push({
        id: db.next.cc++,
        clienteId: venta.clienteId,
        fecha: venta.fecha || isoHoy(),
        vencimiento: hoy30.toISOString().split('T')[0],
        concepto: `Venta #${venta.id}${cli?' - '+cli.nombre:''}`,
        monto: venta.total, pagado: 0, estado: 'pendiente',
        tipo: 'venta', ventaId: venta.id
      });
    } else {
      if(cc.estado==='pagado') cc.pagado = 0; // reactivación: arranca de cero
      cc.clienteId = venta.clienteId;
      cc.monto = venta.total;
      cc.pagado = Math.min(cc.pagado||0, cc.monto);
      cc.concepto = `Venta #${venta.id}${cli?' - '+cli.nombre:''}`;
      cc.estado = cc.pagado>=cc.monto ? 'pagado' : (cc.pagado>0 ? 'parcial' : 'pendiente');
    }
  } else if(venta.estado==='cobrada' && cc){
    cc.pagado = cc.monto;
    cc.estado = 'pagado';
  }
}

// Punto 1: editar una venta y cambiar el monto pagado (historial no publicado: 07-ventas.md)
function revertirEfectosDiferenciaVenta(ventaId, motivo){
  const cc = (db.cuentaCorriente||[]).find(d=>d.ventaId===ventaId);
  if(!cc) return;
  const pagosVinculados = (db.pagosCC||[]).filter(p=>p.ventaId===ventaId || p.deudaId===cc.id);
  const idsARemover = new Set();
  const cobroIds = [...new Set(pagosVinculados.map(p=>p.cobroId).filter(Boolean))];
  cobroIds.forEach(cobroId=>{
    const filasDelCobro = (db.pagosCC||[]).filter(p=>p.cobroId===cobroId);
    filasDelCobro.forEach(p=>{
      idsARemover.add(p.id);
      const esEstaDeuda = p.ventaId===ventaId || p.deudaId===cc.id;
      if(!esEstaDeuda && p.deudaId){
        const otra=db.cuentaCorriente.find(d=>d.id===p.deudaId);
        if(otra){
          otra.pagado = Math.max(0, (otra.pagado||0) - p.monto);
          otra.estado = otra.pagado>=otra.monto ? 'pagado' : (otra.pagado>0?'parcial':'pendiente');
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
  // Se elimina la fila entera (no se marca "anulada" como al borrar una
  // venta): acá la venta sigue existiendo y su estado actual es la
  // única fuente de verdad — dejar un resto "anulado" con el mismo
  // ventaId confundiría a sincronizarCuentaCorrienteVenta() en la
  // próxima edición.
  db.cuentaCorriente = db.cuentaCorriente.filter(d=>d.id!==cc.id);
}

// Toda mutación de UNA edición de venta (stock, pago viejo revertido,
// nueva resolución aplicada, sincronización a Firestore si corresponde,
// cierre de UI) vive acá — la llaman tanto el camino normal (sin
// diferencia) como las dos resoluciones nuevas (perdonar / registrar
// saldo pendiente), así ninguna duplica el cierre ni el resto del
// flujo. `resolucion` es uno de:
//   {tipo:'normal', pagosNuevos}               — comportamiento de siempre
//   {tipo:'pendiente', montoRecibido, faltante} — nuevo
//   {tipo:'perdonado', montoRecibido, faltante} — nuevo
async function aplicarEdicionVenta(v, items, total, cid, nuevoEstado, resolucion){
  // Stock: exactamente igual que siempre — se repone lo viejo y se
  // descuenta lo nuevo, sin importar qué resolución se haya elegido.
  v.items.forEach(i=>{const p=db.productos.find(x=>x.id===i.pid);if(p)p.stock+=(i.unidadesTotal||i.cant);});
  items.forEach(i=>{const p=db.productos.find(x=>x.id===i.pid);if(p)p.stock=Math.max(0,p.stock-i.unidadesTotal);});

  // Revertir el pago "principal" viejo — exactamente igual que siempre.
  if(v.estado==='cobrada'){
    if(v.pagos && v.pagos.length){
      revertirPagosVentaCompleto(v.pagos, 'Venta #'+v.id+' editada');
    } else if(v.desglose && v.desglose.length){
      v.desglose.forEach(d=>moverSaldoCuenta(d.medio, d.monto, -1, 'local'));
    } else {
      revertirPagosVentaCompleto(reconstruirPagosLegacy(v), 'Venta #'+v.id+' editada');
    }
  }

  // Si esta venta ya arrastraba una diferencia de una edición ANTERIOR (saldo pendiente o perdón), hay que revertirla antes de aplicar la nueva resolución… (historial no publicado: 07-ventas.md)
  const saltarRevertirDiferencia = (resolucion.tipo==='normal' && nuevoEstado==='pendiente');
  if(!saltarRevertirDiferencia){
    revertirEfectosDiferenciaVenta(v.id, 'Venta #'+v.id+' editada — se reemplaza la resolución anterior');
  }

  v.items=items;v.total=total;
  v.cantidadUnidadesReales=modalVentaLogicaNueva;
  { const _l=listaIdVentaActual(); if(_l) v.listaId=_l; else delete v.listaId; } // v142
  v.clienteId=cid?+cid:null;

  let msgFinal='Venta actualizada';
  if(resolucion.tipo==='pendiente'){
    v.estado='pendiente';
    delete v.diferenciaPerdonada;
    // Etapa 1 (v007): crea/actualiza la deuda por el TOTAL de la venta.
    sincronizarCuentaCorrienteVenta(v);
    delete v.pagos; delete v.pagoDividido; delete v.desglose; v.pago='';
    if(resolucion.montoRecibido>0){
      // Registrar lo realmente recibido como pago parcial contra la
      // deuda recién sincronizada — mismo patrón que confirmarMiniPago():
      // nunca se reescribe cc.pagado a mano, se recalcula sumando los
      // pagosCC reales, así que admite cualquier pago parcial posterior
      // sin perder sincronía.
      const pagoParcial = construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto:resolucion.montoRecibido}], v.canal)[0];
      aplicarPagosVenta([pagoParcial]);
      const cobroId = crearRegistroCobroCC(pagoParcial);
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.next.pcc) db.next.pcc=1;
      db.pagosCC.push({id:db.next.pcc++, cobroId, clienteId:v.clienteId, ventaId:v.id, fecha:v.fecha, hora:hora(), monto:resolucion.montoRecibido, medio:'Efectivo', canal:v.canal||'local', obs:'Pago parcial al editar la venta #'+v.id});
      const cc = db.cuentaCorriente.find(d=>d.ventaId===v.id);
      if(cc){
        const totalPagado = db.pagosCC.filter(p=>p.ventaId===v.id).reduce((a,p)=>a+p.monto,0);
        cc.pagado = Math.min(Math.round(totalPagado*100)/100, cc.monto);
        cc.estado = cc.pagado>=cc.monto ? 'pagado' : (cc.pagado>0?'parcial':'pendiente');
      }
    }
    msgFinal='Venta actualizada — cobrado '+fmt(resolucion.montoRecibido)+', quedan '+fmt(resolucion.faltante)+' en cuenta corriente';
  } else if(resolucion.tipo==='perdonado'){
    v.estado='cobrada';
    v.diferenciaPerdonada=resolucion.faltante;
    sincronizarCuentaCorrienteVenta(v); // sin deuda vinculada (ya se revirtió arriba): no hace nada, deja la venta simplemente cobrada
    const pagosNuevos=construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto:resolucion.montoRecibido}], v.canal);
    const legacy=generarCamposLegacyDesdePagos(pagosNuevos);
    v.pagos=pagosNuevos; v.pago=legacy.pago;
    if(legacy.pagoDividido) v.pagoDividido=legacy.pagoDividido; else delete v.pagoDividido;
    delete v.desglose;
    aplicarPagosVenta(pagosNuevos);
    msgFinal='Venta actualizada — cobrado '+fmt(resolucion.montoRecibido)+', se perdonaron '+fmt(resolucion.faltante);
  } else {
    v.estado=nuevoEstado;
    delete v.diferenciaPerdonada;
    // Etapa 1 (v007): único punto que sincroniza la deuda de cta. cte.
    // vinculada — cubre total cambiado, cliente cambiado, y las dos
    // transiciones pendiente↔cobrada.
    sincronizarCuentaCorrienteVenta(v);
    if(resolucion.pagosNuevos){
      const pagosNuevos=resolucion.pagosNuevos;
      const legacy=generarCamposLegacyDesdePagos(pagosNuevos);
      v.pagos=pagosNuevos;
      v.pago=legacy.pago;
      if(legacy.pagoDividido) v.pagoDividido=legacy.pagoDividido; else delete v.pagoDividido;
      delete v.desglose;
      pagosNuevos.filter(p=>p.formaPagoId==='pago_directo_tercero' && p.terceroDestino).forEach(p=>{
        const r=distribuirPagoProveedorFIFOCompras(p.terceroDestino, p.monto, v.fecha, 'Venta #'+v.id+' — pagó directo al proveedor (editada)');
        p.aplicacionesProveedor = r.aplicaciones;
        if(r.aplicado>0){
          if(!db.gastos) db.gastos=[];
          if(!db.next.gasto) db.next.gasto=1;
          db.gastos.push({
            id:db.next.gasto++,
            fecha:v.fecha, cat:'Compra a proveedor', canal:'general',
            desc:'Pago directo a '+p.terceroDestino+' (cliente) — Venta #'+v.id+' (editada)',
            monto:r.aplicado, pago:'Pago directo a proveedor', proveedor:p.terceroDestino,
            hora:hora(), desdeCaja:false, esPagoDeuda:true, compraId:r.comprasTocadas[0]||null
          });
        }
      });
      aplicarPagosVenta(pagosNuevos);
    } else {
      delete v.pagos;
      delete v.pagoDividido;
      delete v.desglose;
      v.pago = '';
    }
  }

  // guardarDB() excluye a propósito las ventas de la colección nueva de su guardado general (para no duplicarlas ahí); si esta venta vive ahí, la edición… (historial no publicado: 07-ventas.md)
  if(esVentaEnColeccionNueva(v)){
    try{
      await FS_VENTAS_NUEVAS.doc(String(v.id)).set(v);
    }catch(e){
      console.error('No se pudo sincronizar la edición de la venta #'+v.id+' con Firestore:', e);
      alert('La venta se editó en esta computadora, pero todavía no se pudo sincronizar con la nube (revisá la conexión). Si recargás antes de que se sincronice, los cambios de esta edición se pueden perder — probá guardar de nuevo en un momento.');
    }
  }
  ventaEditId=null;
  const btn=document.getElementById('btn-confirmar-venta');
  if(btn)btn.textContent='Confirmar venta';
  guardarDB();cerrarModal('modal-venta');renderVentas();updateInicio();
  if(typeof renderPanelCaja==='function') renderPanelCaja('local');
  toast(msgFinal);
}

async function guardarVenta(){
  if(typeof validarSplitVenta==='function' && !validarSplitVenta()) return; // v178
  // Si es edición, actualizar venta existente
  if(ventaEditId){
    // Editar una venta que generó o usó saldo a favor todavía no está soportado (el saldo quedaría desfasado): se frena antes de tocar nada… (historial no publicado: 07-ventas.md)
    const _ventaEdit = db.ventas.find(x=>x.id===ventaEditId);
    if((db.saldosAFavor||[]).some(m=>m.ventaId===ventaEditId && !m.anulado) || (_ventaEdit && (_ventaEdit.saldoAFavorUsado>0 || _ventaEdit.saldoAFavorGenerado>0))){
      alert('Esta venta generó o usó saldo a favor del cliente. En esta versión de prueba no se puede editar: anulala y cargala de nuevo.');
      return;
    }
    const items=[];
    document.querySelectorAll('#v-items .venta-item-row').forEach(row=>{
      const pid=+row.querySelector('.sel-producto').value||0;
      const selVar=row.querySelector('.sel-variante');
      const varOpt=selVar?selVar.options[selVar.selectedIndex]:null;
      const unidades=varOpt&&varOpt.dataset.unidades?+varOpt.dataset.unidades:1;
      const esBase=!selVar||selVar.value==='base'||!selVar.value;
      const varNombre=varOpt&&!esBase?varOpt.textContent.split('—')[0].trim():'Unidad';
      const cantInp=row.querySelector('.input-cant');
      const cant=cantInp?+cantInp.value||1:1;
      const precioBase=varOpt&&varOpt.dataset.precio?+varOpt.dataset.precio:0;
      const precioUnitInp=row.querySelector('.input-precio-unit');
      const precioUnit=precioUnitInp&&precioUnitInp.value?+precioUnitInp.value:precioBase;
      const descItemInp=row.querySelector('.input-descuento-item');
      const descItem=descItemInp&&descItemInp.value?+descItemInp.value:0;
      const precioConDesc=descItem>0?precioUnit*(1-descItem/100):precioUnit;
      const subtotal=Math.round(precioConDesc*cant);
      // unidadesTotal (lo único que se usa para stock) según la lógica con la que se está editando ESTA venta: nueva → cant ya es unidades reales; vieja → can… (historial no publicado: 07-ventas.md)
      const _cv=ventaModoPaquetes()?aUnidadesVenta(cant,precioConDesc,unidades):{cant:cant,precio:Math.round(precioConDesc)};
      const unidadesTotal=modalVentaLogicaNueva?_cv.cant:cant*unidades;
      if(pid&&precioUnit>0)items.push(Object.assign({pid,cant:_cv.cant,precio:_cv.precio,subtotal,unidades,varNombre,unidadesTotal,descuento:descItem}, descItem>0?{precioLista:(ventaModoPaquetes()?aUnidadesVenta(cant,precioUnit,unidades).precio:precioUnit)}:{})); // v168: precioLista = precio antes del descuento
    });
    if(!items.length){alert('Agregá al menos un producto con precio antes de confirmar.');return;}
    const total=items.reduce((a,i)=>a+i.subtotal,0);
    const cid=document.getElementById('v-cliente').value;
    const v=db.ventas.find(x=>x.id===ventaEditId);
    if(v){
      const nuevoEstado=document.getElementById('v-estado-pago').value;
      if(nuevoEstado==='pendiente' && !cid){alert('Para guardar una venta como pendiente (fiado) necesitás seleccionar un cliente.');return;}
      // Etapa 2: validar el pago nuevo ANTES de mutar nada (stock, saldos,
      // items). Si la validación falla, la venta queda intacta.
      let pagosNuevos=null;
      if(nuevoEstado==='cobrada'){
        // Misma detección de faltante que ya usa la venta NUEVA (efectivo simple, sin pagos combinados): si lo recibido no llega al total, se abre la misma deci… (historial no publicado: 07-ventas.md)
        const tipoPagoActual=document.getElementById('v-pago-tipo').value;
        const hayCombinado=document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row').length>0;
        if(tipoPagoActual==='efectivo' && !hayCombinado){
          const montoRecibidoInp=document.getElementById('v-monto-recibido');
          const montoRecibido=Math.round((montoRecibidoInp&&montoRecibidoInp.value!==''?+montoRecibidoInp.value:total)*100)/100;
          if(montoRecibido<total-0.005){
            const faltante=Math.round((total-montoRecibido)*100)/100;
            abrirModalDecisionSaldoVenta({modoEdicion:true, ventaEditId, items, total, cid, montoRecibido, faltante});
            return;
          }
        }
        const filas=leerFormasPagoVenta(total);
        if(filas===false) return; // error de validación, ya se avisó — nada mutado todavía
        pagosNuevos=construirPagosDesdeSeleccionVenta(filas, v.canal);
      }
      const btnEdit=document.getElementById('btn-confirmar-venta');
      if(btnEdit){btnEdit.disabled=true;btnEdit.textContent='Confirmando...';}
      try{
        await aplicarEdicionVenta(v, items, total, cid, nuevoEstado, {tipo:'normal', pagosNuevos});
      } finally {
        if(btnEdit){btnEdit.disabled=false;btnEdit.textContent='Confirmar venta';}
      }
    } else {
      // La venta ya no existe (ej. la borraron desde otra computadora
      // mientras la editabas) — mismo cierre prolijo que antes, sin
      // intentar mutar nada.
      ventaEditId=null;
      const btn=document.getElementById('btn-confirmar-venta');
      if(btn)btn.textContent='Confirmar venta';
      cerrarModal('modal-venta');renderVentas();updateInicio();
      toast('Esa venta ya no existe');
    }
    return;
  }
  const items=[];
  document.querySelectorAll('#v-items .venta-item-row').forEach(row=>{
    const pid=+row.querySelector('.sel-producto').value||0;
    const selVar=row.querySelector('.sel-variante');
    const varOpt=selVar?selVar.options[selVar.selectedIndex]:null;
    const esBase=!selVar||selVar.value==='base'||!selVar.value;
    const unidades=varOpt&&varOpt.dataset.unidades?+varOpt.dataset.unidades:1;
    const varNombre=varOpt&&!esBase?varOpt.textContent.split('—')[0].trim():'Unidad';
    const cantInp=row.querySelector('.input-cant');
    const cant=cantInp?+cantInp.value||1:1;
    const precioBase=varOpt&&varOpt.dataset.precio?+varOpt.dataset.precio:0;
    const precioUnitInp=row.querySelector('.input-precio-unit');
    const precioUnit=precioUnitInp&&precioUnitInp.value?+precioUnitInp.value:precioBase;
    const descItemInp=row.querySelector('.input-descuento-item');
    const descItem=descItemInp&&descItemInp.value?+descItemInp.value:0;
    const precioConDesc=descItem>0?precioUnit*(1-descItem/100):precioUnit;
    const subtotal=Math.round(precioConDesc*cant);
    // ver comentario equivalente en la rama de edición más arriba… (historial no publicado: 07-ventas.md)
    const _cv=ventaModoPaquetes()?aUnidadesVenta(cant,precioConDesc,unidades):{cant:cant,precio:Math.round(precioConDesc)};
    const unidadesTotal=modalVentaLogicaNueva?_cv.cant:cant*unidades;
    if(pid&&precioUnit>0)items.push(Object.assign({pid,cant:_cv.cant,precio:_cv.precio,subtotal,unidades,varNombre,unidadesTotal,descuento:descItem}, descItem>0?{precioLista:(ventaModoPaquetes()?aUnidadesVenta(cant,precioUnit,unidades).precio:precioUnit)}:{})); // v168: precioLista = precio antes del descuento
  });
  if(!items.length){alert('Agregá al menos un producto con precio antes de confirmar.');return;}
  const estadoPagoCheck=document.getElementById('v-estado-pago').value;
  const tipoPagoVenta=document.getElementById('v-pago-tipo').value;
  // ETAPA 1 (PRUEBA) — si la venta queda pendiente (a fiar) PERO se le
  // asignó un monto a la deuda anterior, esa porción sí necesita forma de
  // pago (ver onCambioEstadoPagoVenta: en ese caso el bloque queda visible
  // aunque la venta sea "pendiente").
  const panelDeudaCheck=document.getElementById('v-deuda-anterior-panel');
  const montoDeudaCheck=(panelDeudaCheck&&panelDeudaCheck.style.display!=='none')?(+document.getElementById('v-deuda-anterior-monto').value||0):0;
  const requiereFormaPago = estadoPagoCheck!=='pendiente' || montoDeudaCheck>0;
  if(!tipoPagoVenta && requiereFormaPago){document.getElementById('v-pago-tipo').focus();alert('Seleccioná la forma de pago antes de confirmar.');return;}
  if((tipoPagoVenta==='transferencia'||tipoPagoVenta==='tarjeta_debito'||tipoPagoVenta==='tarjeta_credito'||tipoPagoVenta==='pago_directo_tercero') && requiereFormaPago && !document.getElementById('v-pago-cuenta').value){alert('Elegí la cuenta / el proveedor.');return;}
  const descGenInp=document.getElementById('v-descuento-general');
  const descGen=descGenInp&&descGenInp.value?Math.min(100,Math.max(0,+descGenInp.value)):0;
  const subtotalBruto=items.reduce((a,i)=>a+i.subtotal,0);
  const total=descGen>0?Math.round(subtotalBruto*(1-descGen/100)):subtotalBruto;
  const cidRaw=document.getElementById('v-cliente').value;
  const cid=cidRaw||'';
  const estadoPago=document.getElementById('v-estado-pago').value;
  if(estadoPago==='pendiente' && !cid){alert('Para guardar una venta como pendiente (fiado) necesitás seleccionar un cliente.');return;}
  const fecha=document.getElementById('v-fecha-venta').value||isoHoy();
  // Si el panel de "también cobrar deuda anterior" está abierto, se valida ACÁ, antes de tocar la venta: si falta algo, se avisa y no se crea nada (ni la… (historial no publicado: 07-ventas.md)
  const deudaAnterior = leerDeudaAnteriorVenta(total, estadoPago);
  if(deudaAnterior==='invalido') return;
  // Saldo a favor del cliente: si la venta se cobra hoy y el cliente tiene saldo disponible, se pregunta ANTES de calcular nada (historial no publicado: 07-ventas.md)
  if(document.getElementById('overlay-uso-saldo-favor')) return; // ya hay una pregunta abierta (doble click)
  let saldoUsado=0;
  if(estadoPago==='cobrada' && cid){
    const saldoDisp=saldoAFavorDisponibleCliente(cid);
    if(saldoDisp>0.005){
      const resp=await preguntarUsoSaldoAFavor(saldoDisp, total);
      if(resp===null) return; // "Volver": no se confirma nada
      saldoUsado=resp;
    }
  }
  const totalACobrar=Math.round((total-saldoUsado)*100)/100;
  // Se captura ACÁ el identificador vigente en este momento del click, no se vuelve a leer más tarde — así toda la cadena de reintentos de ESTA confirmaci… (historial no publicado: 07-ventas.md)
  const ctxBase={items, total, cid, canal:ventaCanal, fecha, descGen, deudaAnterior, intentoId:_intentoVentaActualId, saldoUsado, totalACobrar};
  const panelDeudaCheck2=document.getElementById('v-deuda-anterior-panel');
  const panelDeudaAbiertoCheck = !!(panelDeudaCheck2 && panelDeudaCheck2.style.display!=='none');
  // Rediseño completo del cobro combinado (venta nueva + deuda anterior, ambas cobrándose HOY) (historial no publicado: 07-ventas.md)
  if(estadoPago==='cobrada' && panelDeudaAbiertoCheck && deudaAnterior && deudaAnterior!=='invalido'){
    const campoMontoHoy = deudaAnterior.valorCampo;
    const dist = calcularDistribucionCobroCombinado(totalACobrar, campoMontoHoy, deudaAnterior.disponible);
    // Escenario E ya NO rechaza el cobro: si sobra dinero después de cubrir la venta y la deuda seleccionada, el excedente queda registrado como SALDO A FAV… (historial no publicado: 07-ventas.md)
    const saldoAFavorGenerado = Math.round((dist.excedenteSinDestino||0)*100)/100;
    if(saldoAFavorGenerado>0.005 && !cid){
      alert('Para dejar saldo a favor necesitás seleccionar un cliente.');
      return;
    }
    const tipoPagoActual=document.getElementById('v-pago-tipo').value;
    const hayCombinado=document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row').length>0;
    const btnConfirmar = document.getElementById('btn-confirmar-venta');
    if(dist.saldoVentaPendiente>0.005){
      // Escenario C: el cliente paga menos que la venta nueva. Se
      // registra como pago parcial REAL de la venta (vía el mismo
      // mecanismo atómico de montoRecibidoParcial que ya usa el alta
      // normal) — la venta NO puede figurar cobrada. Solo se admite en
      // efectivo simple: tarjeta/split no tienen, en esta etapa, forma
      // de rastrear un pago parcial combinado con deuda anterior.
      if(tipoPagoActual!=='efectivo' || hayCombinado){
        alert('El importe ingresado ('+fmt(campoMontoHoy)+') no cubre el total de la venta ('+fmt(total)+'). Un pago parcial de la venta combinado con deuda anterior solo se admite en efectivo simple (sin combinar formas de pago). Corregí el importe o cambiá la forma de pago.');
        return;
      }
      if(!cid){
        alert('Para registrar un pago parcial de la venta (con saldo en cuenta corriente) necesitás seleccionar un cliente.');
        return;
      }
      if(saldoUsado>0.005){
        alert('Si usás saldo a favor, el pago de hoy tiene que cubrir el resto de la venta. Para un pago parcial, volvé a confirmar y elegí "No, dejarlo disponible".');
        return;
      }
      if(btnConfirmar){ btnConfirmar.disabled=true; btnConfirmar.dataset.textoOriginal=btnConfirmar.textContent; btnConfirmar.textContent='Confirmando...'; }
      try{
        await construirYGuardarVenta({...ctxBase, deudaAnterior:{...deudaAnterior, montoIngresado:dist.aplicadoDeuda}, distCombinado:dist, modo:'combinadoParcial'});
      } finally {
        if(btnConfirmar){ btnConfirmar.disabled=false; btnConfirmar.textContent=btnConfirmar.dataset.textoOriginal||'Confirmar venta'; }
      }
      return;
    }
    // Escenarios A/B: la venta queda cubierta completa — camino normal
    // de siempre, solo que deudaAnterior.montoIngresado ya viene
    // calculado por la distribución (nunca por el valor tecleado tal
    // cual, que ahora es el TOTAL recibido, no la porción de deuda).
    if(btnConfirmar){ btnConfirmar.disabled=true; btnConfirmar.dataset.textoOriginal=btnConfirmar.textContent; btnConfirmar.textContent='Confirmando...'; }
    try{
      await construirYGuardarVenta({...ctxBase, deudaAnterior:{...deudaAnterior, montoIngresado:dist.aplicadoDeuda}, saldoAFavorGenerado, modo:'normal', estadoPagoUsuario:estadoPago});
    } finally {
      if(btnConfirmar){ btnConfirmar.disabled=false; btnConfirmar.textContent=btnConfirmar.dataset.textoOriginal||'Confirmar venta'; }
    }
    return;
  }
  // Camino preexistente, SIN CAMBIOS: venta sin deuda anterior combinada
  // cobrándose hoy (sin deuda de por medio, o deuda ya resuelta arriba
  // como Escenario D). Mismo mecanismo de "saldo sin cubrir" de siempre.
  if(estadoPago==='cobrada'){
    const tipoPagoActual=document.getElementById('v-pago-tipo').value;
    const hayCombinado=document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row').length>0;
    if(tipoPagoActual==='efectivo' && !hayCombinado){
      const montoRecibidoInp=document.getElementById('v-monto-recibido');
      const montoRecibido=Math.round((montoRecibidoInp&&montoRecibidoInp.value!==''?+montoRecibidoInp.value:total)*100)/100;
      if(saldoUsado>0.005){
        // Con saldo a favor usado, el efectivo recibido debe cubrir el resto (total - saldoUsado) (historial no publicado: 07-ventas.md)
        if(totalACobrar>0.005 && montoRecibido<totalACobrar-0.005){
          alert('Si usás saldo a favor, el efectivo recibido tiene que cubrir el resto de la venta ('+fmt(totalACobrar)+'). Corregí el monto recibido, o volvé a confirmar y elegí "No, dejarlo disponible".');
          return;
        }
      } else if(montoRecibido<total-0.005){
        const faltante=Math.round((total-montoRecibido)*100)/100;
        abrirModalDecisionSaldoVenta({...ctxBase, montoRecibido, faltante});
        return;
      }
    }
  }
  // Sin faltante: camino normal, exactamente como siempre.
  const btnConfirmar = document.getElementById('btn-confirmar-venta');
  if(btnConfirmar){ btnConfirmar.disabled=true; btnConfirmar.dataset.textoOriginal=btnConfirmar.textContent; btnConfirmar.textContent='Confirmando...'; }
  try{
    await construirYGuardarVenta({...ctxBase, modo:'normal', estadoPagoUsuario:estadoPago});
  } finally {
    if(btnConfirmar){ btnConfirmar.disabled=false; btnConfirmar.textContent=btnConfirmar.dataset.textoOriginal||'Confirmar venta'; }
  }
}

// Fase 2: modal de 3 opciones cuando el efectivo recibido no cubre el total (Registrar saldo pendiente / Perdonar diferencia / Volver a corregir), y la… (historial no publicado: 07-ventas.md)
let _ctxDecisionVenta=null;
function abrirModalDecisionSaldoVenta(ctx){
  _ctxDecisionVenta=ctx;
  const overlay=document.createElement('div');
  overlay.id='overlay-decision-saldo-venta';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:600;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(2px)';
  overlay.innerHTML=`
    <div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:380px;max-width:95vw;border:1px solid var(--border);box-shadow:0 20px 60px rgba(0,0,0,.18)">
      <div style="font-size:15px;font-weight:600;margin-bottom:10px">⚠️ Queda un saldo sin cubrir</div>
      <div style="font-size:13px;color:var(--text2);margin-bottom:16px;background:var(--bg2);border-radius:8px;padding:10px 12px">
        <div style="display:flex;justify-content:space-between"><span>Total</span><strong>${fmt(ctx.total)}</strong></div>
        <div style="display:flex;justify-content:space-between"><span>Recibido</span><strong>${fmt(ctx.montoRecibido)}</strong></div>
        <div style="display:flex;justify-content:space-between;color:var(--red-text)"><span>Diferencia</span><strong>${fmt(ctx.faltante)}</strong></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn btn-primary" onclick="confirmarSaldoPendienteVenta(this)">📋 Registrar saldo pendiente</button>
        <button class="btn" onclick="confirmarPerdonarDiferenciaVenta(this)">🤝 Perdonar diferencia</button>
        <button class="btn btn-danger" onclick="cancelarDecisionSaldoVenta()">✕ Volver y corregir</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click',function(e){if(e.target===overlay) cancelarDecisionSaldoVenta();});
}
function cerrarModalDecisionSaldoVenta(){
  const overlay=document.getElementById('overlay-decision-saldo-venta');
  if(overlay) overlay.remove();
}
function cancelarDecisionSaldoVenta(){
  _ctxDecisionVenta=null;
  cerrarModalDecisionSaldoVenta();
}

async function confirmarSaldoPendienteVenta(btn){
  const ctx=_ctxDecisionVenta;
  if(!ctx) return;
  if(!ctx.cid){
    // La decisión de pedir cliente ocurre ACÁ, recién al elegir esta
    // opción — nunca antes de mostrar el modal.
    cerrarModalDecisionSaldoVenta();
    _ctxDecisionVenta=null;
    alert('Para registrar el saldo pendiente necesitás seleccionar un cliente.');
    const buscarEl=document.getElementById('v-cliente-buscar');
    if(buscarEl) buscarEl.focus();
    return;
  }
  cerrarModalDecisionSaldoVenta();
  _ctxDecisionVenta=null;
  if(btn) btn.disabled=true;
  try{
    // Punto 1: si la decisión viene de EDITAR una venta (no de crear una), se resuelve con aplicarEdicionVenta() — reutiliza el mismo flujo de edición (revi… (historial no publicado: 07-ventas.md)
    if(ctx.modoEdicion){
      const v=db.ventas.find(x=>x.id===ctx.ventaEditId);
      if(!v){ toast('Esa venta ya no existe.'); return; }
      await aplicarEdicionVenta(v, ctx.items, ctx.total, ctx.cid, 'pendiente', {tipo:'pendiente', montoRecibido:ctx.montoRecibido, faltante:ctx.faltante});
    } else {
      await construirYGuardarVenta({...ctx, modo:'pendiente'});
    }
  } finally {
    if(btn) btn.disabled=false;
  }
}
async function confirmarPerdonarDiferenciaVenta(btn){
  const ctx=_ctxDecisionVenta;
  if(!ctx) return;
  cerrarModalDecisionSaldoVenta();
  _ctxDecisionVenta=null;
  if(btn) btn.disabled=true;
  try{
    if(ctx.modoEdicion){
      const v=db.ventas.find(x=>x.id===ctx.ventaEditId);
      if(!v){ toast('Esa venta ya no existe.'); return; }
      await aplicarEdicionVenta(v, ctx.items, ctx.total, ctx.cid, 'cobrada', {tipo:'perdonado', montoRecibido:ctx.montoRecibido, faltante:ctx.faltante});
    } else {
      await construirYGuardarVenta({...ctx, modo:'perdonado'});
    }
  } finally {
    if(btn) btn.disabled=false;
  }
}

// Arma y guarda la venta — comparte TODO lo que antes vivía al final
// de guardarVenta(): descuento de stock, remito, sincronización de
// cta. cte., movimiento de caja, mensaje final. Los 3 caminos de alta
// (normal / saldo pendiente / perdonado) terminan siempre acá.
function construirYGuardarVenta(ctx){
  const {items, total, cid, canal, fecha, descGen, modo, montoRecibido, faltante, deudaAnterior, distCombinado} = ctx;
  let estadoPagoFinal, pagosNuevos=[], pagosDeudaAnterior=[], montoRecibidoParcialCombinado=0;
  // saldo a favor (ver guardarVenta) (historial no publicado: 07-ventas.md)
  const saldoUsadoCtx = (modo==='normal' && ctx.estadoPagoUsuario==='cobrada') ? (ctx.saldoUsado||0) : 0;
  const montoSaldoGeneradoCtx = (modo==='normal' && ctx.estadoPagoUsuario==='cobrada') ? (ctx.saldoAFavorGenerado||0) : 0;
  let pagosSaldo=[];
  if(modo==='combinadoParcial'){
    // Escenario C del cobro combinado: el cliente paga menos que la venta nueva (historial no publicado: 07-ventas.md)
    estadoPagoFinal='pendiente';
    montoRecibidoParcialCombinado = distCombinado ? distCombinado.aplicadoVenta : 0;
    pagosNuevos=[];
  } else if(modo==='pendiente'){
    estadoPagoFinal='pendiente';
    pagosNuevos=[];
    // ETAPA 1 (PRUEBA) — este camino (saldo parcial en efectivo, Fase 1
  } else if(modo==='perdonado'){
    estadoPagoFinal='cobrada';
    // Se construye a mano UN solo pago en efectivo por el monto REAL
    // recibido — nunca por el total. No pasa por leerFormasPagoVenta
    // porque esa función siempre exige que la suma cierre exacto con
    // el total, que es justo lo que acá no se cumple a propósito.
    pagosNuevos = construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto:montoRecibido}], canal);
    // Idem nota de arriba: "perdonado" tampoco se combina con deuda
    // anterior en esta etapa.
  } else {
    estadoPagoFinal = ctx.estadoPagoUsuario;
    if(estadoPagoFinal==='cobrada'){
      // ETAPA 1 (PRUEBA) — Punto 1 de la autorización: el total que debe
      // cerrar leerFormasPagoVenta() ahora es el COMBINADO (venta + lo
      // asignado a la deuda anterior, si la hay), porque "la deuda
      // anterior se cobra con las MISMAS filas de forma de pago que la
      // venta". Recién después de leer esas filas se separa qué importe
      // (de tarjeta de crédito o de cualquier otro medio) corresponde a
      // cada concepto — nunca antes.
      const montoDeudaAsignado = (deudaAnterior && deudaAnterior!=='invalido') ? deudaAnterior.montoIngresado : 0;
      // saldo a favor usado (reduce lo que se cobra de la venta) y saldo a favor generado (excedente que entra y queda a favor del cliente) (historial no publicado: 07-ventas.md)
      const totalVentaACobrar = Math.round((total-saldoUsadoCtx)*100)/100;
      const totalCombinado = Math.round((totalVentaACobrar+montoDeudaAsignado+montoSaldoGeneradoCtx)*100)/100;
      let filasCombinadas = [];
      if(totalCombinado>0.005){
        filasCombinadas = leerFormasPagoVenta(totalCombinado);
        if(filasCombinadas===false) return false; // error de validación, ya se avisó
      }
      let filasVenta, filasDeuda, filasSaldo=[];
      if(montoSaldoGeneradoCtx>0.005){
        ({filasVenta, filasDeuda, filasSaldo} = calcularDistribucionCobroVentaConSaldo(totalVentaACobrar, montoDeudaAsignado, montoSaldoGeneradoCtx, filasCombinadas));
        if(filasSaldo.some(f=>f.formaPagoId==='pago_directo_tercero')){
          alert('El saldo a favor no se puede cobrar como "pago directo a proveedor". Cubrí el excedente con otro medio de pago.');
          return false;
        }
      } else {
        ({filasVenta, filasDeuda} = calcularDistribucionCobroVenta(totalVentaACobrar, montoDeudaAsignado, filasCombinadas));
      }
      pagosNuevos = construirPagosDesdeSeleccionVenta(filasVenta, canal);
      if(montoDeudaAsignado>0) pagosDeudaAnterior = construirPagosDesdeSeleccionVenta(filasDeuda, canal);
      if(filasSaldo.length) pagosSaldo = construirPagosDesdeSeleccionVenta(filasSaldo, canal);
    } else if(estadoPagoFinal==='pendiente'){
      // ETAPA 1 (PRUEBA) — caso "solo cobrar la deuda anterior, la venta
      // nueva queda a fiar": la venta en sí no genera ningún pago propio
      // (pagosNuevos sigue en []), pero si se asignó un monto a la deuda
      // anterior, onCambioEstadoPagoVenta() dejó visible el bloque de
      // forma de pago sólo para ESE monto — se lee acá por
      // montoDeudaAsignado (no por `total`, que en este caso la venta no
      // cobra nada).
      const montoDeudaAsignado = (deudaAnterior && deudaAnterior!=='invalido') ? deudaAnterior.montoIngresado : 0;
      if(montoDeudaAsignado>0){
        const filasDeuda = leerFormasPagoVenta(montoDeudaAsignado);
        if(filasDeuda===false) return false; // error de validación, ya se avisó
        pagosDeudaAnterior = construirPagosDesdeSeleccionVenta(filasDeuda, canal);
      }
    }
  }
  // "Pago directo a proveedor" toca deudas de compras (otro documento compartido) y no puede ir dentro de la transacción atómica: no se admite para las po… (historial no publicado: 07-ventas.md)
  if(pagosDeudaAnterior.some(p=>p.formaPagoId==='pago_directo_tercero') || pagosSaldo.some(p=>p.formaPagoId==='pago_directo_tercero')){
    alert('La parte que se cobra de la deuda anterior (o el saldo a favor) no se puede pagar como "pago directo a proveedor". Usá otro medio de pago para esa parte.');
    return false;
  }
  const legacy = generarCamposLegacyDesdePagos(pagosNuevos);
  const datosVentaSinId={
    canal,fecha,hora:hora(),
    clienteId:cid?+cid:null,
    ...(listaIdVentaActual()?{listaId:listaIdVentaActual()}:{}),
    pago: legacy.pago,
    estado:estadoPagoFinal,items,total,descuentoGeneral:descGen,
    // Si esta venta viene de "Convertir en venta" de un presupuesto, queda esa nota desde el vamos (mismo texto que ya usaba la conversión directa de antes)… (historial no publicado: 07-ventas.md)
    obs: ventaDesdePresupuestoId ? 'Desde presupuesto PRES-'+String(ventaDesdePresupuestoId).padStart(4,'0') : '',
    // Marca con qué lógica de cantidad se cargaron estos items, para que una futura edición de esta venta la respete tal cual… (historial no publicado: 07-ventas.md)
    cantidadUnidadesReales:modalVentaLogicaNueva
  };
  if(pagosNuevos.length) datosVentaSinId.pagos = pagosNuevos;
  if(legacy.pagoDividido) datosVentaSinId.pagoDividido = legacy.pagoDividido;
  if(modo==='perdonado') datosVentaSinId.diferenciaPerdonada = faltante;
  // rastro en la venta (solo informativo; la fuente de verdad es db.saldosAFavor)… (historial no publicado: 07-ventas.md)
  if(saldoUsadoCtx>0.005) datosVentaSinId.saldoAFavorUsado = saldoUsadoCtx;
  if(montoSaldoGeneradoCtx>0.005) datosVentaSinId.saldoAFavorGenerado = montoSaldoGeneradoCtx;

  // Etapa A: pagosParaCuenta solo si la venta queda 'cobrada' — mismo criterio que la llamada a aplicarPagosVenta() que reemplaza (esa función compartida… (historial no publicado: 07-ventas.md)
  const pagosParaCuenta = (estadoPagoFinal==='cobrada') ? pagosNuevos
    : (modo==='pendiente' && montoRecibido>0) ? construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto:montoRecibido}], canal)
    : (modo==='combinadoParcial' && montoRecibidoParcialCombinado>0) ? construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto:montoRecibidoParcialCombinado}], canal)
    : [];
  // Se arma ACÁ, antes de la transacción, todo lo que esta venta puede necesitar generar además de sí misma (deuda de Cta (historial no publicado: 07-ventas.md)
  const pedidoRemito = canal==='envios' || (canal==='local' && document.getElementById('v-generar-remito').checked);
  const extra = {};
  if(ctx.intentoId) extra.intentoId = ctx.intentoId;
  if(pedidoRemito){
    const _yaEntregado = canal==='envios' && (document.getElementById('v-ya-entregado')||{}).value==='1';
    extra.remito = {
      dir: _yaEntregado ? '' : document.getElementById('v-envio-dir').value.trim(),
      fechaEnvio: _yaEntregado ? isoHoy() : (document.getElementById('v-fecha-envio') ? document.getElementById('v-fecha-envio').value : '')
    };
    if(_yaEntregado) extra.remito.entregado = true; // v179
  }
  if(modo==='pendiente') extra.montoRecibidoParcial = montoRecibido;
  if(modo==='combinadoParcial') extra.montoRecibidoParcial = montoRecibidoParcialCombinado;
  if(ventaDesdePresupuestoId) extra.presupuestoId = ventaDesdePresupuestoId; // v125 — se marca dentro de la transacción
  // Todo lo que antes se registraba DESPUÉS de la venta, por separado y con guardarDB() (cobro de la deuda anterior, saldo a favor usado/generado), ahora… (historial no publicado: 07-ventas.md)
  if(deudaAnterior && deudaAnterior!=='invalido' && pagosDeudaAnterior.length){
    extra.cobroDeuda = {
      didRaw: deudaAnterior.didRaw, clienteId: deudaAnterior.clienteId,
      montoEsperado: Math.round(pagosDeudaAnterior.reduce((a,p)=>a+p.monto,0)*100)/100,
      pagos: pagosDeudaAnterior, canal, fecha
    };
  }
  if(saldoUsadoCtx>0.005 || (montoSaldoGeneradoCtx>0.005 && pagosSaldo.length)){
    if(!cid){
      alert('El saldo a favor necesita un cliente seleccionado.');
      return false;
    }
    extra.saldoFavor = {
      clienteId: +cid, usado: saldoUsadoCtx,
      generado: pagosSaldo.length ? montoSaldoGeneradoCtx : 0,
      pagosSaldo: pagosSaldo
    };
  }
  return (async function(){
    let resultado;
    try{
      resultado = await crearVentaEnColeccionSeguraConReintento(datosVentaSinId, items, pagosParaCuenta, extra);
    }catch(e){
      console.error('Error al crear la venta (transacción atómica):', e);
      // Un error de conexión NO prueba que no se guardó nada (historial no publicado: 07-ventas.md)
      let certeza = (e && (e.code==='saldo-insuficiente' || e.code==='deuda-cambio' || e.code==='aborted' || clasificarErrorBatch(e)==='no_se_aplico')) ? 'no_se_aplico' : 'incierto';
      if(certeza==='incierto' && ctx.intentoId){
        try{
          const dInt = await FS_INTENTOS_VENTA.doc(ctx.intentoId).get();
          if(dInt.exists){
            resultado = await crearVentaEnColeccionSeguraConReintento(datosVentaSinId, items, pagosParaCuenta, extra);
            certeza = 'recuperada';
          } else certeza = 'no_se_aplico';
        }catch(e2){ certeza = 'incierto'; }
      }
      if(certeza!=='recuperada'){
        alert(certeza==='no_se_aplico'
          ? '⚠️ No se pudo confirmar la venta.\n\nNo se descontó stock ni se movió ningún saldo de cuenta — no se aplicó nada. Podés reintentar.\n\nDetalle: '+e.message
          : '⚠️ No se pudo confirmar si la venta llegó a guardarse (se cortó la conexión y no se pudo verificar).\n\nNO cargues la venta de nuevo en otra pantalla: volvé a apretar "Confirmar venta" en ESTA misma ventana (es seguro: si ya se había guardado, no se duplica nada), o recargá la página y revisá la lista de ventas.\n\nDetalle: '+e.message);
        return false;
      }
    }
    const venta = resultado.venta;
    // Reflejar localmente EXACTAMENTE lo que confirmó la transacción.
    db.productos = resultado.productos;
    if(!db.saldosCuentas) db.saldosCuentas={};
    Object.assign(db.saldosCuentas, resultado.saldosCuentas||{});
    // NO se hace db.ventas.push(venta) acá (historial no publicado: 07-ventas.md)
    ventasNuevasPorId.set(venta.id, venta);
    reconstruirVentasUnificadas();
    // Cta (historial no publicado: 07-ventas.md)
    if(resultado.cuentaCorrienteCompleta){
      // la transacción escribió la lista completa (ya incluye la deuda nueva, si la hay) (historial no publicado: 07-ventas.md)
      db.cuentaCorriente = resultado.cuentaCorrienteCompleta;
    } else if(resultado.nuevaDeuda){
      if(!db.cuentaCorriente) db.cuentaCorriente=[];
      // v166: puede haber llegado ya por el aviso en vivo de la nube; si se agregaba igual quedaban dos copias
      if(!db.cuentaCorriente.some(function(x){ return x.id===resultado.nuevaDeuda.id; })) db.cuentaCorriente.push(resultado.nuevaDeuda);
    }
    if(resultado.nuevoPagoCC){
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.pagosCC.some(function(x){ return x.id===resultado.nuevoPagoCC.id; })) db.pagosCC.push(resultado.nuevoPagoCC); // v166
    }
    if(resultado.nuevoCobroCC){
      if(!db.cobrosCC) db.cobrosCC=[];
      if(!db.cobrosCC.some(function(x){ return x.id===resultado.nuevoCobroCC.id; })) db.cobrosCC.push(resultado.nuevoCobroCC); // v166
    }
    // reflejo local de lo que la transacción escribió para deuda anterior / saldo a favor (sin duplicar si el listener lo trae antes o si es un reintento ya… (historial no publicado: 07-ventas.md)
    (resultado.nuevosPagosCC||[]).forEach(function(p){
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.pagosCC.some(function(x){ return x.id===p.id; })) db.pagosCC.push(p);
    });
    (resultado.nuevosCobrosCC||[]).forEach(function(c){
      if(!db.cobrosCC) db.cobrosCC=[];
      if(!db.cobrosCC.some(function(x){ return x.id===c.id; })) db.cobrosCC.push(c);
    });
    if(resultado.saldoMovs && resultado.saldoMovs.length){
      resultado.saldoMovs.forEach(function(m){ saldosFavorMovPorId.set(m.id, m); });
      reconstruirSaldosAFavor();
    }
    if(resultado.ventasActualizadas && resultado.ventasActualizadas.length){
      resultado.ventasActualizadas.forEach(function(vu){
        const vn = ventasNuevasPorId.get(vu.ventaId); if(vn) vn.estado = vu.estado;
        const vl = db.ventas.find(function(x){ return x.id===vu.ventaId; }); if(vl) vl.estado = vu.estado;
      });
      reconstruirVentasUnificadas();
    }
    if(resultado.nuevoRemito){
      // Se refleja vía el mapa + reconstrucción (no un push directo), así no se duplica si el oyente en tiempo real entrega este mismo remito casi al mismo ti… (historial no publicado: 07-ventas.md)
      remitosNuevosPorId.set(resultado.nuevoRemito.id, resultado.nuevoRemito);
      reconstruirRemitosUnificados();
      venta.fechaEnvio = resultado.nuevoRemito.fechaEnvio;
    }
    let msgExtra=pedidoRemito?' — remito generado':
      modo==='pendiente'?' — cobrado '+fmt(montoRecibido)+', quedan '+fmt(faltante)+' en cuenta corriente':
      modo==='perdonado'?' — cobrado '+fmt(montoRecibido)+', se perdonaron '+fmt(faltante):
      modo==='combinadoParcial'?' — pago parcial: cobrado '+fmt(montoRecibidoParcialCombinado)+' de la venta ('+fmt(total)+'), quedan '+fmt(Math.round((total-montoRecibidoParcialCombinado)*100)/100)+' en cuenta corriente':
      estadoPagoFinal==='pendiente'?' — cargada en cuenta corriente':'';
    // Lo único que puede necesitar todavía el candado general de guardarDB(): "pagó directo a un proveedor" (toca deudas de compras, que sí son estado compa… (historial no publicado: 07-ventas.md)
    if(resultado.camposLocalesProveedor) aplicarCamposServidorALocal(resultado.camposLocalesProveedor);
    if(resultado.camposServidor){
      const w = {}; Object.keys(resultado.camposServidor).forEach(function(k){ if(resultado.camposServidor[k]!==undefined) w[k]=resultado.camposServidor[k]; });
      aplicarCamposServidorALocal({whole:w});
    }
    (resultado.proveedorAplicado||[]).forEach(function(pa){
      msgExtra+=' — '+fmt(pa.aplicado)+' descontado de la deuda con '+pa.tercero;
    });
    let msgDeuda='';
    let msgSaldo='';
    // El cobro de la deuda anterior y el saldo a favor (usado/generado) YA quedaron escritos dentro de la transacción de la venta (todo o nada, con el mismo… (historial no publicado: 07-ventas.md)
    if(resultado._intentoYaResuelto){
      if(extra.cobroDeuda || extra.saldoFavor) msgDeuda=' — esta venta ya estaba confirmada (no se duplicó nada: ni cobro, ni saldo a favor)';
      if(extra.cobroDeuda){ renderCC(); updateCCMetrics(); }
    } else {
      if(resultado.montoDeudaAplicado>0.005){
        msgDeuda=' — además, se cobraron '+fmt(resultado.montoDeudaAplicado)+' de la deuda anterior';
        renderCC(); updateCCMetrics();
      }
      if(saldoUsadoCtx>0.005){
        msgSaldo+=' — se usaron '+fmt(saldoUsadoCtx)+' de saldo a favor, quedan '+fmt(saldoAFavorDisponibleCliente(venta.clienteId))+' disponibles';
      }
      if(montoSaldoGeneradoCtx>0.005 && pagosSaldo.length){
        msgSaldo+=' — quedan '+fmt(montoSaldoGeneradoCtx)+' a favor del cliente (saldo disponible total: '+fmt(saldoAFavorDisponibleCliente(venta.clienteId))+')';
      }
    }
    // Recién ACÁ, con la venta ya confirmada y persistida, se marca el presupuesto de origen como convertido — si el usuario hubiera cancelado en cualquier… (historial no publicado: 07-ventas.md)
    let msgPres='';
    if(ventaDesdePresupuestoId){
      const presOrigen=db.presupuestos.find(x=>x.id===ventaDesdePresupuestoId);
      if(presOrigen){
        presOrigen.estado='aceptado'; // v125 — ya quedó escrito en la nube dentro de la transacción de la venta
        if(typeof renderPresupuestos==='function') renderPresupuestos();
        msgPres=' — presupuesto PRES-'+String(presOrigen.id).padStart(4,'0')+' marcado como convertido';
      }
      ventaDesdePresupuestoId=null;
    }
    cerrarModal('modal-venta');renderVentas();
    updateInicio();
    if(typeof renderPanelCaja==='function') renderPanelCaja('local');
    toast('Venta registrada'+msgExtra+msgDeuda+msgSaldo+msgPres);
    return true;
  })();
}
// ── RANGO RÁPIDO DE FECHAS (Ventas) ──
function toISODateLocal(d){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function toggleRangoRapidoVentas(e){
  if(e) e.stopPropagation();
  const p=document.getElementById('v-rango-rapido-panel');
  const abrir = p.style.display==='none';
  p.style.display = abrir?'block':'none';
  if(abrir){
    setTimeout(()=>{
      document.addEventListener('click', cerrarRangoRapidoVentasFuera, {once:true});
    },0);
  }
}
function cerrarRangoRapidoVentasFuera(){
  const p=document.getElementById('v-rango-rapido-panel');
  if(p) p.style.display='none';
}
function aplicarRangoRapidoVentas(tipo){
  const hoy=new Date();
  let fd=null, fh=null;
  if(tipo==='hoy'){
    fd=fh=toISODateLocal(hoy);
  } else if(tipo==='ayer'){
    const ay=new Date(hoy); ay.setDate(ay.getDate()-1);
    fd=fh=toISODateLocal(ay);
  } else if(tipo==='7dias'){
    const ini=new Date(hoy); ini.setDate(ini.getDate()-6);
    fd=toISODateLocal(ini); fh=toISODateLocal(hoy);
  } else if(tipo==='30dias'){
    const ini=new Date(hoy); ini.setDate(ini.getDate()-29);
    fd=toISODateLocal(ini); fh=toISODateLocal(hoy);
  } else if(tipo==='estemes'){
    const ini=new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    fd=toISODateLocal(ini); fh=toISODateLocal(hoy);
  } else if(tipo==='mespasado'){
    const ini=new Date(hoy.getFullYear(), hoy.getMonth()-1, 1);
    const fin=new Date(hoy.getFullYear(), hoy.getMonth(), 0);
    fd=toISODateLocal(ini); fh=toISODateLocal(fin);
  } else if(tipo==='esteanio'){
    const ini=new Date(hoy.getFullYear(), 0, 1);
    fd=toISODateLocal(ini); fh=toISODateLocal(hoy);
  } else if(tipo==='todas'){
    fd=''; fh='';
  }
  document.getElementById('fv-fecha-desde').value=fd;
  document.getElementById('fv-fecha-hasta').value=fh;
  document.getElementById('v-rango-rapido-panel').style.display='none';
  renderVentas();
}

// Navegación con teclado en la tabla de Ventas (Etapa 3, alcance SOLO Ventas) (historial no publicado: 07-ventas.md)
let _ventaResaltadaId=null;

function limpiarResaltadoVentas(){
  const actual=document.querySelector('#tabla-ventas tr.fila-resaltada');
  if(actual) actual.classList.remove('fila-resaltada');
}
// Reaplica el resaltado buscando la fila por data-venta-id (no por
// posición): así sobrevive a que la tabla se redibuje sola por una venta
// de otra computadora. Si esa venta ya no está en los resultados
// filtrados, se suelta el resaltado en vez de "engancharse" a otra fila.
function aplicarResaltadoVentas(){
  limpiarResaltadoVentas();
  if(_ventaResaltadaId==null) return;
  const fila=document.querySelector('#tabla-ventas tr[data-venta-id="'+_ventaResaltadaId+'"]');
  if(fila) fila.classList.add('fila-resaltada');
  else _ventaResaltadaId=null;
}
// Solo mueve la página si la fila queda tapada por la barra superior fija
// (arriba) o fuera de la ventana (abajo) — nunca en cada tecla porque sí.
function scrollFilaVentasSiHaceFalta(fila){
  if(!fila) return;
  const rect=fila.getBoundingClientRect();
  const topbar=document.querySelector('.topbar');
  const margen=(topbar?topbar.getBoundingClientRect().height:0)+10;
  if(rect.top<margen) window.scrollBy(0, rect.top-margen);
  else if(rect.bottom>window.innerHeight) window.scrollBy(0, rect.bottom-window.innerHeight+10);
}
function onKeydownFiltroVentas(e){
  // Si hay un modal abierto (p.ej. el comprobante que abrió un Enter
  // anterior), esta función no hace NADA: el evento sigue su curso normal
  // y el Escape global sigue mandando, como en el resto del sistema.
  if(document.querySelector('.modal-overlay.open')) return;

  const tbody=document.getElementById('tabla-ventas');
  const filas=tbody?Array.from(tbody.querySelectorAll('tr[data-venta-id]')):[];

  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(!filas.length) return;
    e.preventDefault();
    let idx=filas.findIndex(f=>f.dataset.ventaId===String(_ventaResaltadaId));
    if(e.key==='ArrowDown') idx=(idx<0)?0:Math.min(idx+1,filas.length-1);
    else idx=(idx<0)?0:Math.max(idx-1,0);
    _ventaResaltadaId=filas[idx].dataset.ventaId;
    aplicarResaltadoVentas();
    scrollFilaVentasSiHaceFalta(filas[idx]);
    return;
  }
  if(e.key==='Enter'){
    if(_ventaResaltadaId==null) return;
    const fila=filas.find(f=>f.dataset.ventaId===String(_ventaResaltadaId));
    if(!fila) return;
    // El mismo botón que ya dibuja renderVentas (Ver, o Ver/Editar para un
    // cierre de caja) — nunca se duplica esa lógica acá.
    const btn=fila.querySelector('td:last-child button');
    if(btn){ e.preventDefault(); btn.click(); }
    return;
  }
  if(e.key==='Escape'){
    e.preventDefault();
    e.stopPropagation(); // no debe llegar al Escape global mientras haga algo acá
    if(_ventaResaltadaId!=null){ _ventaResaltadaId=null; limpiarResaltadoVentas(); return; }
    if(e.target.value){ e.target.value=''; renderVentas(); return; }
    e.target.blur();
  }
}
function onBlurFiltroVentas(){
  _ventaResaltadaId=null;
  limpiarResaltadoVentas();
}

function renderVentas(){
  const fe=document.getElementById('fv-estado').value;
  const ft=document.getElementById('fv-texto').value.toLowerCase();
  const fd=document.getElementById('fv-fecha-desde').value;
  const fh=document.getElementById('fv-fecha-hasta').value;

  // Base filtrada por fecha/estado/texto, SIN filtro de canal — para el resumen combinado.
  // Se excluyen esCierreCaja: no son ventas reales, son "cierres de caja"
  // viejos guardados como venta falsa — no deben sumar en las métricas
  // (pero siguen visibles/editables en la tabla de abajo, ver "lista").
  let baseSinCanal=[...db.ventas].filter(v=>!v.esCierreCaja);
  if(fe)baseSinCanal=baseSinCanal.filter(v=>v.estado===fe);
  if(ft)baseSinCanal=baseSinCanal.filter(v=>{const c=db.clientes.find(x=>x.id===v.clienteId);return c&&c.nombre.toLowerCase().includes(ft);});
  if(fd)baseSinCanal=baseSinCanal.filter(v=>v.fecha>=fd);
  if(fh)baseSinCanal=baseSinCanal.filter(v=>v.fecha<=fh);
  baseSinCanal=baseSinCanal.filter(v=>v.estado!=='anulada');
  const totalLocalCanal=baseSinCanal.filter(v=>v.canal==='local').reduce((a,v)=>a+v.total,0);
  const totalEnviosCanal=baseSinCanal.filter(v=>v.canal==='envios').reduce((a,v)=>a+v.total,0);
  const resumenCanalEl=document.getElementById('v-resumen-canales');
  if(resumenCanalEl){
    resumenCanalEl.innerHTML=`
      <div class="metric" style="--metric-color:var(--local)"><div class="lbl">🏪 Total Local</div><div class="val">${fmt(totalLocalCanal)}</div><div class="sub">${baseSinCanal.filter(v=>v.canal==='local').length} ventas</div></div>
      <div class="metric" style="--metric-color:var(--envios)"><div class="lbl">🚚 Total Envíos</div><div class="val">${fmt(totalEnviosCanal)}</div><div class="sub">${baseSinCanal.filter(v=>v.canal==='envios').length} ventas</div></div>
      <div class="metric" style="--metric-color:#1D9E75"><div class="lbl">Σ Total combinado</div><div class="val">${fmt(totalLocalCanal+totalEnviosCanal)}</div><div class="sub">${baseSinCanal.length} ventas</div></div>
    `;
  }

  // Orden visual de la tabla: antes se usaba .reverse(), que sólo invierte el orden en que "db.ventas" quedó armado en memoria (una concatenación de venta… (historial no publicado: 07-ventas.md)
  let lista=[...db.ventas].sort((a,b)=>b.id-a.id);
  if(tabVentas!=='todas')lista=lista.filter(v=>v.canal===tabVentas);
  if(fe)lista=lista.filter(v=>v.estado===fe);
  if(ft)lista=lista.filter(v=>{const c=db.clientes.find(x=>x.id===v.clienteId);return c&&c.nombre.toLowerCase().includes(ft);});
  if(fd)lista=lista.filter(v=>v.fecha>=fd);
  if(fh)lista=lista.filter(v=>v.fecha<=fh);

  // listaValida es SOLO para las métricas (v-metrics) — se excluyen
  // esCierreCaja del cálculo. "lista" (arriba) sigue intacta y sin
  // filtrar: esos registros siguen viéndose y editándose en la tabla.
  const listaValida=lista.filter(v=>v.estado!=='anulada'&&!v.esCierreCaja);
  const hoy=isoHoy();
  const listaHoy=listaValida.filter(v=>v.fecha===hoy);
  const totalGeneral=listaValida.reduce((a,v)=>a+v.total,0);
  const totalHoy=listaHoy.reduce((a,v)=>a+v.total,0);
  const totalCobrado=listaValida.filter(v=>v.estado==='cobrada').reduce((a,v)=>a+v.total,0);
  const totalDeuda=listaValida.filter(v=>v.estado==='pendiente').reduce((a,v)=>a+v.total,0);
  document.getElementById('v-metrics').innerHTML=`
    <div class="metric" style="--metric-color:#1D9E75"><div class="lbl">Total ventas</div><div class="val">${fmt(totalGeneral)}</div><div class="sub">${listaValida.length} operaciones</div></div>
    <div class="metric" style="--metric-color:#534AB7"><div class="lbl">Ventas de hoy</div><div class="val">${fmt(totalHoy)}</div><div class="sub">${listaHoy.length} operaciones</div></div>
    <div class="metric" style="--metric-color:var(--green-text)"><div class="lbl">Cobradas</div><div class="val">${fmt(totalCobrado)}</div><div class="sub">${listaValida.filter(v=>v.estado==='cobrada').length} ventas</div></div>
    <div class="metric" style="--metric-color:var(--deuda)"><div class="lbl">En deuda</div><div class="val">${fmt(totalDeuda)}</div><div class="sub">${listaValida.filter(v=>v.estado==='pendiente').length} ventas</div></div>
  `;

  document.getElementById('tabla-ventas').innerHTML=lista.map(v=>{
    const cli=db.clientes.find(c=>c.id===v.clienteId);
    const fechaEnvio=v.canal==='envios'&&v.fechaEnvio?isoFecha(v.fechaEnvio):'<span style="color:var(--text3)">—</span>';

    // Columna unificada: pago + estado
    let estadoHtml='';
    if(v.estado==='cobrada'){
      // Cobrada: mostrar en verde con el método de pago
      const pagoDetalle = v.esCierreCaja && v.desglose && v.desglose.length>1
        ? `<span style="font-size:11px;color:var(--text3)" title="${v.desglose.map(d=>d.medio+': '+fmt(d.monto)).join(' · ')}">🧾 Cierre de caja (${v.desglose.length} formas)</span>`
        : `<span style="font-size:11px;color:var(--text3)">${v.pago||'—'}</span>`;
      estadoHtml=`<div style="display:flex;flex-direction:column;gap:3px;align-items:flex-start">
        <span class="badge badge-ok">✓ Cobrado</span>
        ${pagoDetalle}
      </div>`;
    } else if(v.estado==='anulada'){
      estadoHtml=`<span class="badge badge-danger">Anulada</span>`;
    } else {
      // Pendiente: botón de cobrar
      estadoHtml=`<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">
        <span class="badge badge-warn">⏳ Pendiente</span>
        <button class="btn btn-primary" style="padding:3px 10px;font-size:11px" onclick="miniModalPago(${v.id})">💳 Cobrar</button>
      </div>`;
    }

    // Estado de envío (solo para envíos)
    let envioEstadoHtml='<span style="color:var(--text3)">—</span>';
    if(v.canal==='envios'){
      const est=v.estadoEnvio||'enviado';
      const badge=est==='entregado'?'ok':'warn';
      envioEstadoHtml=`<span class="badge badge-${badge}" style="cursor:pointer" onclick="toggleEstadoEnvio(${v.id})" title="Clic para cambiar">${est==='entregado'?'✓ Entregado':'📦 Enviado'}</span>`;
    }

    return`<tr data-venta-id="${v.id}">
      <td style="color:var(--text3);font-family:'DM Mono',monospace">#${v.id}</td>
      <td>${isoFecha(v.fecha)}</td>
      <td style="color:var(--text3)">${v.hora}</td>
      <td><span class="canal-indicator canal-${v.canal}">${v.canal==='local'?'Local':'Envíos'}</span></td>
      <td style="font-size:12px">${fechaEnvio}</td>
      <td>${cli?cli.nombre:'<span style="color:var(--text3)">Consumidor final</span>'}</td>
      <td>${envioEstadoHtml}</td>
      <td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(v.total)}</td>
      <td>${estadoHtml}</td>
      <td style="display:flex;gap:4px">
        ${v.esCierreCaja?
          `<button class="btn" style="padding:4px 10px;font-size:11px" onclick="editarCierreLocal(${v.id})">Ver / Editar</button>`
          :`<button class="btn" style="padding:4px 10px;font-size:11px" onclick="verComprobanteVenta(${v.id})">Ver</button>
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="abrirEditarVenta(${v.id})">Editar</button>
        ${(v.canal==='local'&&v.estado!=='anulada')?`<button class="btn" style="padding:4px 10px;font-size:11px" onclick="abrirModalPasarAEnvios(${v.id})" title="Pasar este pedido a la bandeja de Envíos">📦 A Envíos</button>`:''}`}
        ${v.estado!=='anulada'?`<button class="btn btn-danger" style="padding:4px 10px;font-size:11px" onclick="anularVenta(${v.id})">Anular</button>`:''}
      </td>
    </tr>`;
  }).join('')||'<tr><td colspan="10" class="empty">Sin ventas</td></tr>';
  aplicarResaltadoVentas(); // v108 — reaplica el resaltado por id tras cada redibujado
}

