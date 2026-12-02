// LR Descartables — finanzas
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── MENÚ UNIFICADO 💰 FINANZAS (v018) — Resumen | Cuentas | Reportes ──
// Reorganización puramente visual/navegación: reutiliza tal cual
// renderFinanzas() (Resumen), renderSaldosCuentasCaja() (Cuentas) y
// renderReportes() (Reportes) — ninguna de las tres cambia su lógica.
function renderFinanzasSeccion(){
  setTabFinanzas('resumen', document.querySelector('#s-finanzas .tab.active')||document.querySelector('#s-finanzas .tab'));
}
function setTabFinanzas(tab, btn){
  if(btn){
    btn.closest('.tabs').querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
  }
  ['resumen','cuentas','reportes'].forEach(t=>{
    const el=document.getElementById('fin-tab-'+t);
    if(el) el.style.display = (t===tab) ? 'block' : 'none';
  });
  if(tab==='resumen') renderFinanzas();
  else if(tab==='cuentas') renderSaldosCuentasCaja();
  else if(tab==='reportes') renderReportes();
}

// ── PANEL FINANCIERO ADMIN ──
function renderFinanzas(){
  const fmt2=n=>'$'+Math.round(n).toLocaleString('es-AR');

  // 1) GASTOS VIDA — pagados vs pendientes
  const gVidaTodos = db.gastosVida||[];
  const gVidaPagados = gVidaTodos.filter(g=>g.pagado!==false);
  const gVidaPendientes = gVidaTodos.filter(g=>g.pagado===false);
  const gVidaPagadosTotal = gVidaPagados.reduce((a,g)=>a+g.monto,0);
  const gVidaPendTotal = gVidaPendientes.reduce((a,g)=>a+g.monto,0);
  // Detalle "por persona": agrupa lo ya PAGADO por g.cat (Rodri/Luli/etc.
  // son valores existentes de ese mismo campo, no hay campo nuevo).
  const gVidaPorCat = {};
  gVidaPagados.forEach(g=>{ gVidaPorCat[g.cat] = (gVidaPorCat[g.cat]||0) + g.monto; });
  const gVidaPorCatOrdenado = Object.entries(gVidaPorCat).sort((a,b)=>b[1]-a[1]);

  // 2) GASTOS LR — pagados vs pendientes
  const gLRTodos = (db.gastos||[]).filter(g=>!g.esPagoDeuda);
  const gLRPagados = gLRTodos.filter(g=>g.pago!=='en_deuda'&&g.pagado!==false);
  const gLRPendientes = gLRTodos.filter(g=>g.pago==='en_deuda'||g.pagado===false);
  const gLRPagadosTotal = gLRPagados.reduce((a,g)=>a+g.monto,0);
  const gLRPendTotal = gLRPendientes.reduce((a,g)=>a+g.monto,0);
  // Detalle "por categoría": agrupa lo ya PAGADO por g.cat.
  const gLRPorCat = {};
  gLRPagados.forEach(g=>{ gLRPorCat[g.cat] = (gLRPorCat[g.cat]||0) + g.monto; });
  const gLRPorCatOrdenado = Object.entries(gLRPorCat).sort((a,b)=>b[1]-a[1]);

  // 3) DEUDAS A PROVEEDORES (lo que vos debés) — ETAPA E (v003): fuente
  // única db.compras (saldo>0). db.deudasProveedor queda sin usar acá;
  // no se migra ni se suma (datos de prueba, sin necesidad de convivencia).
  const comprasPend = (db.compras||[]).filter(c=>c.saldo>0).sort((a,b)=>b.saldo-a.saldo);
  const comprasPendTotal = comprasPend.reduce((a,c)=>a+c.saldo,0);

  // 4) DEUDORES (lo que te deben — cuenta corriente)
  const ccPend = (db.cuentaCorriente||[]).filter(cc=>cc.estado!=='pagado');
  const deudoresTotal = ccPend.reduce((a,cc)=>a+(cc.monto-(cc.pagado||0)),0);
  const porCliente={};
  ccPend.forEach(cc=>{
    const c=(db.clientes||[]).find(x=>x.id===cc.clienteId);
    const nombre=c?c.nombre:'Cliente #'+cc.clienteId;
    porCliente[nombre]=(porCliente[nombre]||0)+(cc.monto-(cc.pagado||0));
  });

  const filaGasto=(g,tipo)=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;gap:8px">
      <div style="min-width:0">
        <div style="font-weight:500">${g.desc||g.cat}${g.pago==='en_deuda'?'<span class="badge badge-warn" style="margin-left:6px;font-size:10px">📋 En deuda</span>':''}</div>
        <div style="font-size:11px;color:var(--text3)">${isoFecha(g.fecha)} · ${g.cat}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
        <span style="font-weight:600;color:var(--red-text);font-family:'DM Mono',monospace">${fmt2(g.monto)}</span>
        ${g.pago==='en_deuda'
          ? `<button class="btn" style="font-size:10px;padding:3px 9px;height:24px" onclick="abrirModalGasto(${g.id})">Ver deuda</button>`
          : `<button class="btn btn-primary" style="font-size:10px;padding:3px 9px;height:24px" onclick="${tipo==='lr'?'marcarGastoPagado':'marcarGastoVidaPagado'}(${g.id})">✓ Pagar</button>`}
      </div>
    </div>`;

  // Fila compacta para el detalle agrupado (por persona en Vida, por
  // categoría en LR) — solo lectura, no dispara ninguna acción.
  const filaDetalleCat=(nombre,monto)=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;font-size:12px">
      <span style="color:var(--text2)">${nombre}</span>
      <span style="font-weight:600;font-family:'DM Mono',monospace">${fmt2(monto)}</span>
    </div>`;
  const bloqueDetalleCat=(titulo,filas)=> filas.length ? `
    <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
      <div style="font-size:11px;color:var(--text3);margin-bottom:4px;text-transform:uppercase;letter-spacing:.3px">${titulo}</div>
      ${filas.map(([nombre,monto])=>filaDetalleCat(nombre,monto)).join('')}
    </div>` : '';

  const html=`
  <div class="alert alert-info" style="margin-bottom:16px">💰 Los saldos por cuenta (efectivo y bancos) están en la pestaña <b>Cuentas</b>. Acá tenés el resumen general de gastos y deudas.</div>

  <div class="grid2" style="gap:16px;margin-bottom:16px">
    <div class="card">
      <h3>🏠 Gastos Vida</h3>
      <div style="display:flex;gap:14px;margin-bottom:10px">
        <div style="flex:1;background:var(--bg2);border-radius:8px;padding:10px 12px">
          <div style="font-size:11px;color:var(--text2)">Pagados</div>
          <div style="font-weight:700;font-size:16px;color:#22c55e">${fmt2(gVidaPagadosTotal)}</div>
        </div>
        <div style="flex:1;background:var(--bg2);border-radius:8px;padding:10px 12px">
          <div style="font-size:11px;color:var(--text2)">Pendientes (${gVidaPendientes.length})</div>
          <div style="font-weight:700;font-size:16px;color:var(--red-text)">${fmt2(gVidaPendTotal)}</div>
        </div>
      </div>
      ${bloqueDetalleCat('Por persona', gVidaPorCatOrdenado)}
      ${gVidaPendientes.length ? gVidaPendientes.map(g=>filaGasto(g,'vida')).join('') : '<div class="empty" style="padding:8px 0;font-size:12px">Sin gastos pendientes 🎉</div>'}
    </div>
    <div class="card">
      <h3>📦 Gastos LR</h3>
      <div style="display:flex;gap:14px;margin-bottom:10px">
        <div style="flex:1;background:var(--bg2);border-radius:8px;padding:10px 12px">
          <div style="font-size:11px;color:var(--text2)">Pagados</div>
          <div style="font-weight:700;font-size:16px;color:#22c55e">${fmt2(gLRPagadosTotal)}</div>
        </div>
        <div style="flex:1;background:var(--bg2);border-radius:8px;padding:10px 12px">
          <div style="font-size:11px;color:var(--text2)">Pendientes (${gLRPendientes.length})</div>
          <div style="font-weight:700;font-size:16px;color:var(--red-text)">${fmt2(gLRPendTotal)}</div>
        </div>
      </div>
      ${bloqueDetalleCat('Por categoría', gLRPorCatOrdenado)}
      ${gLRPendientes.length ? gLRPendientes.map(g=>filaGasto(g,'lr')).join('') : '<div class="empty" style="padding:8px 0;font-size:12px">Sin gastos pendientes 🎉</div>'}
    </div>
  </div>

  <div class="grid2" style="gap:16px">
    <div class="card">
      <h3>📋 Deudas a proveedores <span style="float:right;font-weight:700;color:var(--red-text)">${fmt2(comprasPendTotal)}</span></h3>
      ${!comprasPend.length ? '<div class="empty" style="padding:8px 0;font-size:12px">Sin deudas pendientes 🎉</div>' :
        comprasPend.map(c=>`
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px">
          <div><span style="font-weight:500">${c.proveedor}</span><span style="color:var(--text3);font-size:11px;margin-left:6px">${c.numeroFactura?('Fact. '+c.numeroFactura):isoFecha(c.fecha)}</span></div>
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-weight:600;color:var(--red-text)">${fmt2(c.saldo)}</span>
            <button class="btn" style="font-size:10px;padding:3px 9px;height:24px" onclick="abrirDetalleCompra(${c.id})">Abonar</button>
          </div>
        </div>`).join('')}
    </div>
    <div class="card">
      <h3>👥 Deudores <span style="float:right;font-weight:700;color:var(--red-text)">${fmt2(deudoresTotal)}</span></h3>
      ${!Object.keys(porCliente).length ? '<div class="empty" style="padding:8px 0;font-size:12px">Sin deudores 🎉</div>' :
        Object.entries(porCliente).sort((a,b)=>b[1]-a[1]).map(([nombre,monto])=>
        `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px"><span>${nombre}</span><span style="font-weight:600;color:var(--red-text)">${fmt2(monto)}</span></div>`
        ).join('')}
    </div>
  </div>`;
  document.getElementById('finanzas-content').innerHTML=html;
}
// : si el gasto ya tiene pagos[] (formato nuevo), aplica con el motor nuevo (aplicarEfectoGasto) (historial no publicado: 16-finanzas.md)
function marcarGastoPagado(id){
  const g=(db.gastos||[]).find(x=>x.id===id);
  if(!g)return;
  if(!g.pagado && g.pago!=='en_deuda'){
    if(g.pagos && g.pagos.length){
      aplicarEfectoGasto(g);
    } else {
      const legacy = reconstruirEfectoLegacyGasto(g.pago, g.pagoDividido, g.monto, g.canal);
      legacy.forEach(r=>moverSaldoCuentaPorId(r.cuentaId, r.monto, -1));
    }
  }
  g.pagado=true;
  guardarDB();
  renderFinanzas();
  toast('Gasto marcado como pagado ✓');
}
function marcarGastoVidaPagado(id){
  const g=(db.gastosVida||[]).find(x=>x.id===id);
  if(!g)return;
  if(!g.pagado){
    if(g.pagos && g.pagos.length){
      aplicarEfectoGasto(g);
    } else {
      const legacy = reconstruirEfectoLegacyGasto(g.pago, null, g.monto, g.canal);
      legacy.forEach(r=>moverSaldoCuentaPorId(r.cuentaId, r.monto, -1));
    }
  }
  g.pagado=true;
  guardarDB();
  renderFinanzas();
  toast('Gasto marcado como pagado ✓');
}
function guardarSaldoCuenta(nombre,valor){
  if(!db.saldosCuentas) db.saldosCuentas={};
  db.saldosCuentas[nombre]=+valor||0;
  guardarDB();
  renderFinanzas();
  toast('Saldo actualizado ✓');
}
function renderGastos(){
  if(!db.gastos)db.gastos=[];
  const fc = document.getElementById('fg-cat').value;
  const fd = document.getElementById('fg-desde').value;
  const fh = document.getElementById('fg-hasta').value;
  const ft = document.getElementById('fg-texto').value.toLowerCase();
  let lista = [...db.gastos].reverse();
  if(fc)lista = lista.filter(g=>g.cat===fc);
  if(fd)lista = lista.filter(g=>g.fecha>=fd);
  if(fh)lista = lista.filter(g=>g.fecha<=fh);
  if(ft)lista = lista.filter(g=>g.desc.toLowerCase().includes(ft)||(g.proveedor&&g.proveedor.toLowerCase().includes(ft)));

  // Métricas
  const hoy_gastos = db.gastos.filter(g=>g.fecha===isoHoy()).reduce((a,g)=>a+g.monto,0);
  const mes = new Date().getMonth(); const anio = new Date().getFullYear();
  const mes_gastos = db.gastos.filter(g=>{const d=new Date(g.fecha);return d.getMonth()===mes&&d.getFullYear()===anio;}).reduce((a,g)=>a+g.monto,0);
  const total_gastos = db.gastos.reduce((a,g)=>a+g.monto,0);
  const totalAdeudado = _agruparComprasPorProveedor().reduce((a,g)=>a+g.saldo,0);
  document.getElementById('gastos-metrics').innerHTML = `
    <div class="metric" style="--metric-color:var(--red-text)"><div class="lbl">Gastos hoy</div><div class="val">${fmt(hoy_gastos)}</div></div>
    <div class="metric" style="--metric-color:#E05B2B"><div class="lbl">Gastos este mes</div><div class="val">${fmt(mes_gastos)}</div></div>
    <div class="metric" style="--metric-color:#a09d98"><div class="lbl">Total histórico</div><div class="val">${fmt(total_gastos)}</div></div>
    <div class="metric" style="--metric-color:var(--deuda);cursor:pointer" onclick="abrirModalDeudasProv()"><div class="lbl">Gastos adeudados</div><div class="val">${fmt(totalAdeudado)}</div></div>
  `;

  if(typeof renderResumenDeudasGastos==='function') renderResumenDeudasGastos();

  const catColors = {'Compra a proveedor':'badge-info','Flete':'badge-warn','Servicios':'badge-warn','Sueldos':'badge-danger','Insumos':'badge-ok','Otros':'badge-info'};
  document.getElementById('tabla-gastos').innerHTML = lista.map(g=>`<tr>
    <td>${isoFecha(g.fecha)}</td>
    <td><span class="badge ${catColors[g.cat]||'badge-info'}">${g.cat}</span></td>
    <td>${g.desc}${g.proveedor?'<span style="color:var(--text3);font-size:11px"> — '+g.proveedor+'</span>':''}${(g.pago==='en_deuda')?'<span class="badge badge-warn" style="margin-left:6px;font-size:10px">EN DEUDA</span>':''}${g.pagado===false?'<span class="badge" style="margin-left:6px;font-size:10px;background:#fff3cd;color:#856404">⏳ PENDIENTE</span>':''}</td>
    <td style="font-weight:600;font-family:'DM Mono',monospace;color:var(--red-text)">${fmt(g.monto)}</td>
    <td><span class="chip">${(g.pago==='en_deuda')?'📋 En deuda':g.pago}</span>${g.pagoDividido&&g.pagoDividido.length>1?`<span class="chip" style="margin-left:4px;font-size:10px" title="${g.pagoDividido.map(r=>r.medio+': '+fmt(r.monto)).join(' · ')}">+${g.pagoDividido.length-1} más</span>`:''}</td>
    <td><span class="canal-indicator canal-${g.canal||'general'}" style="${g.canal==='general'?'background:var(--bg3);color:var(--text2)':''}">${g.canal==='local'?'Local':g.canal==='envios'?'Envíos':'General'}</span></td>
    <td style="display:flex;gap:4px">
      ${(g.pago==='en_deuda')?`<button class="btn btn-primary" style="padding:4px 10px;font-size:11px" onclick="abrirModalGasto(${g.id})">Ver deuda</button>`:`<button class="btn" style="padding:4px 10px;font-size:11px" onclick="abrirModalGasto(${g.id})">Editar</button>`}
      <button class="btn btn-danger" style="padding:4px 10px;font-size:11px" onclick="eliminarGasto(${g.id})">✕</button>
    </td>
  </tr>`).join('')||'<tr><td colspan="7" class="empty">Sin gastos registrados</td></tr>';
}

async function eliminarGasto(id){
  if(!confirm('¿Eliminar este gasto?'))return;
  const g = (db.gastos||[]).find(x=>x.id===id);
  if(!g){ toast('Ese gasto ya no existe.'); return; }
  // Misma operación segura que guardarGasto: se revierte el efecto y se quita el gasto sobre los datos de la nube… (historial no publicado: 16-finanzas.md)
  const ok = await correrOperacionGastoSegura(function(){
    const gs=(db.gastos||[]).find(function(x){return x.id===id;});
    if(gs){
      if(gs.pago!=='en_deuda') revertirEfectoGasto(gs);
      db.gastos = db.gastos.filter(function(x){return x.id!==id;});
    }
    return true; // si ya no estaba en la nube, no hay nada más que hacer
  }, function(real){ return !(real.gastos||[]).some(function(x){return x.id===id;}); }, 'eliminar el gasto');
  if(!ok) return;
  renderGastos();toast('Gasto eliminado');
}

// ── GASTOS VIDA (personal) ──
// Gastos Vida nunca tiene canal (undefined) — por eso, a diferencia de
// Gastos LR, Efectivo acá SIEMPRE exige elegir cuenta explícita
// (ver requiereCuentaGasto). Reutiliza actualizarFormaPago/
// opcionesCuentaGastoHTML, mismas funciones que Gastos LR.
function onCambioFormaPagoGastoVida(){
  actualizarFormaPago('gv-pago-tipo','gv-pago-cuenta-wrap','gv-pago-cuenta','gv-pago-cuenta-label', null, undefined);
}
function abrirModalGastoVida(id){
  document.getElementById('gv-id').value = id||'';
  document.getElementById('mgv-titulo').textContent = id?'Editar gasto':'Nuevo gasto de vida';
  if(!id){
    document.getElementById('gv-fecha').value = isoHoy();
    document.getElementById('gv-cat').value = 'Alquiler';
    document.getElementById('gv-desc').value = '';
    document.getElementById('gv-monto').value = '';
    document.getElementById('gv-pago-tipo').value = 'efectivo';
    document.getElementById('gv-pagado').checked = true;
    onCambioFormaPagoGastoVida();
  } else {
    const g = (db.gastosVida||[]).find(x=>x.id===+id);
    if(!g)return;
    document.getElementById('gv-fecha').value = g.fecha;
    document.getElementById('gv-cat').value = g.cat;
    document.getElementById('gv-desc').value = g.desc;
    document.getElementById('gv-monto').value = g.monto;
    document.getElementById('gv-pagado').checked = g.pagado!==false;
    if(g.pagos && g.pagos.length){
      // Formato nuevo (v018+): repoblar EXACTO desde pagos[].
      document.getElementById('gv-pago-tipo').value = g.pagos[0].formaPagoId;
      actualizarFormaPago('gv-pago-tipo','gv-pago-cuenta-wrap','gv-pago-cuenta','gv-pago-cuenta-label', g.pagos[0].cuentaId, undefined);
      document.getElementById('gv-pago-cuenta').value = g.pagos[0].cuentaId||'';
    } else {
      // Legacy (anterior a v018): precarga de comodidad de UI
      // únicamente — no reconstruye ningún movimiento financiero real.
      precargarPagoGastoLegacyEnForm('gv-pago-tipo','gv-pago-cuenta-wrap','gv-pago-cuenta','gv-pago-cuenta-label', g.pago, undefined);
    }
  }
  abrirModal('modal-gasto-vida');
}
// Gastos Vida sobre el motor nuevo de cuentas (historial no publicado: 16-finanzas.md)
function guardarGastoVida(){
  const monto = +document.getElementById('gv-monto').value||0;
  if(!monto){alert('Ingresá un monto.');return;}
  const id = document.getElementById('gv-id').value;
  const tipoPago = document.getElementById('gv-pago-tipo').value;
  const cuentaId = document.getElementById('gv-pago-cuenta').value || null;
  const pagado = document.getElementById('gv-pagado')?document.getElementById('gv-pagado').checked:true;
  if(requiereCuentaGasto(tipoPago, undefined) && !cuentaId){
    alert('Elegí la cuenta desde la que sale este gasto.');
    return;
  }
  if(!db.gastosVida)db.gastosVida=[];
  if(!db.next.gv)db.next.gv=1;
  const idx = id ? db.gastosVida.findIndex(g=>g.id===+id) : -1;
  const gastoAnterior = idx>=0 ? db.gastosVida[idx] : null;

  const ok = ejecutarConReversionSiFalla(function(){
    // 1) Revertir el efecto anterior, si ya estaba pagado.
    if(gastoAnterior && gastoAnterior.pagado!==false){
      revertirEfectoGasto(gastoAnterior);
    }
    // 2) Construir y guardar el registro nuevo.
    const filaPago = construirPagosDesdeSeleccionGasto({formaPagoId:tipoPago, cuentaId, monto}, undefined);
    const pagosNuevos = [filaPago];
    const legacy = generarCamposLegacyDesdePagos(pagosNuevos);
    const dat = {
      id: id?+id:db.next.gv++,
      fecha: document.getElementById('gv-fecha').value||isoHoy(),
      cat: document.getElementById('gv-cat').value,
      desc: document.getElementById('gv-desc').value,
      monto,
      pago: legacy.pago,
      pagado,
      hora: hora(),
      pagos: pagosNuevos
    };
    if(idx>=0) db.gastosVida[idx]=dat; else db.gastosVida.push(dat);
    // 3) Aplicar el efecto nuevo, solo si está marcado como pagado.
    if(pagado) aplicarEfectoGasto(dat);
  });
  if(!ok) return;

  guardarDB();
  cerrarModal('modal-gasto-vida');
  renderGastosVida();
  updateInicio();
  toast(id?'Gasto actualizado':'Gasto registrado');
}
function eliminarGastoVida(id){
  if(!confirm('¿Eliminar este gasto?'))return;
  const g = (db.gastosVida||[]).find(x=>x.id===id);
  if(!g){ toast('Ese gasto ya no existe.'); return; }
  const ok = ejecutarConReversionSiFalla(function(){
    if(g.pagado!==false) revertirEfectoGasto(g);
  });
  if(!ok) return;
  db.gastosVida = (db.gastosVida||[]).filter(x=>x.id!==id);
  guardarDB();renderGastosVida();toast('Gasto eliminado');
}
function renderGastosVida(){
  if(!db.gastosVida)db.gastosVida=[];
  const fc = document.getElementById('fgv-cat').value;
  const fd = document.getElementById('fgv-desde').value;
  const fh = document.getElementById('fgv-hasta').value;
  const ft = document.getElementById('fgv-texto').value.toLowerCase();
  let lista = [...db.gastosVida].reverse();
  if(fc)lista = lista.filter(g=>g.cat===fc);
  if(fd)lista = lista.filter(g=>g.fecha>=fd);
  if(fh)lista = lista.filter(g=>g.fecha<=fh);
  if(ft)lista = lista.filter(g=>(g.desc||'').toLowerCase().includes(ft));

  const hoy_gastos = db.gastosVida.filter(g=>g.fecha===isoHoy()).reduce((a,g)=>a+g.monto,0);
  const mes = new Date().getMonth(); const anio = new Date().getFullYear();
  const mes_gastos = db.gastosVida.filter(g=>{const d=new Date(g.fecha);return d.getMonth()===mes&&d.getFullYear()===anio;}).reduce((a,g)=>a+g.monto,0);
  const total_gastos = db.gastosVida.reduce((a,g)=>a+g.monto,0);
  document.getElementById('gastosvida-metrics').innerHTML = `
    <div class="metric" style="--metric-color:var(--vida)"><div class="lbl">Gastos hoy</div><div class="val">${fmt(hoy_gastos)}</div></div>
    <div class="metric" style="--metric-color:var(--vida)"><div class="lbl">Gastos este mes</div><div class="val">${fmt(mes_gastos)}</div></div>
    <div class="metric" style="--metric-color:#a09d98"><div class="lbl">Total histórico</div><div class="val">${fmt(total_gastos)}</div></div>
  `;

  document.getElementById('tabla-gastosvida').innerHTML = lista.map(g=>`<tr>
    <td>${isoFecha(g.fecha)}</td>
    <td><span class="chip">${g.cat}</span></td>
    <td>${g.desc||'—'}${g.pagado===false?'<span class="badge" style="margin-left:6px;font-size:10px;background:#fff3cd;color:#856404">⏳ PENDIENTE</span>':''}</td>
    <td style="font-weight:600;font-family:'DM Mono',monospace;color:var(--red-text)">${fmt(g.monto)}</td>
    <td><span class="chip">${g.pago}</span></td>
    <td style="display:flex;gap:4px">
      <button class="btn" style="padding:4px 10px;font-size:11px" onclick="abrirModalGastoVida(${g.id})">Editar</button>
      <button class="btn btn-danger" style="padding:4px 10px;font-size:11px" onclick="eliminarGastoVida(${g.id})">✕</button>
    </td>
  </tr>`).join('')||'<tr><td colspan="6" class="empty">Sin gastos registrados</td></tr>';
}

