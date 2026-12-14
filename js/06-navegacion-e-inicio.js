// LR Descartables — navegacion e inicio
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── FECHA TOPBAR ──
(function(){
  const el=document.getElementById('fecha-top');
  const d=new Date();
  el.textContent=d.toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'});
  setInterval(()=>el.textContent=new Date().toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'}),60000);
})();

// ── HELPERS ──
function llenarSelectClientes(id,incluirVacio=true){
  const s=document.getElementById(id);if(!s)return;
  s.innerHTML=(incluirVacio?'<option value="">Consumidor final</option>':'')+db.clientes.map(c=>`<option value="${c.id}">${c.nombre}</option>`).join('');
}
function llenarSelectClientesReq(id){
  const s=document.getElementById(id);if(!s)return;
  s.innerHTML='<option value="">— Seleccionar —</option>'+db.clientes.map(c=>`<option value="${c.id}">${c.nombre}</option>`).join('');
}
function stockEstado(p){
  if(p.stock<=0)return{badge:'danger',txt:'Sin stock'};
  if(p.stock<=p.min)return{badge:'warn',txt:'Stock bajo'};
  return{badge:'ok',txt:'OK'};
}

// ── DASHBOARD ──
// ── INICIO ──
// Función pura de solo lectura: suma el campo de monto indicado para el
// mes y año ACTUALES de cada registro (según su campo de fecha, 'fecha'
// por defecto). No muta el array recibido, no toca db.* ni persiste nada
// (ni guardarDB, ni Firebase, ni localStorage) — solo lee y devuelve un
// número. Valores de monto vacíos/inválidos se toman como 0.
// Los filtros propios de cada dominio (ej. excluir ventas anuladas)
// quedan explícitos en cada llamado vía "opciones", en vez de estar
// escondidos adentro de la función — así el criterio real de cada
// pantalla se ve en el lugar donde se usa, no acá.
function totalDelMes(arr, campoMonto, opciones){
  const opts = opciones || {};
  const campoFecha = opts.campoFecha || 'fecha';
  const campoEstado = opts.campoEstado || null;
  const valoresExcluir = opts.valoresExcluir || [];
  const mesActual = new Date().getMonth();
  const anioActual = new Date().getFullYear();
  return (arr || []).reduce(function(total, item){
    if(!item) return total;
    if(campoEstado && valoresExcluir.indexOf(item[campoEstado]) !== -1) return total;
    const fechaStr = item[campoFecha];
    if(!fechaStr) return total;
    const d = new Date(fechaStr);
    if(isNaN(d.getTime())) return total;
    if(d.getMonth() !== mesActual || d.getFullYear() !== anioActual) return total;
    const monto = +item[campoMonto];
    return total + (isNaN(monto) ? 0 : monto);
  }, 0);
}

// Vacían solo el CONTENIDO de datos de cada perfil (los "ia-*"/"il-*"),
// sin tocar el esqueleto de contenedores (#inicio-local/#inicio-admin ni
// sus divs hijos) — así el contenedor queda realmente sin datos en el DOM,
// pero sigue existiendo para el próximo render de ese perfil.
function vaciarInicioLocal(){
  ['il-caja','il-ventas','il-envios','il-encargos','il-pendientes','il-stock','il-accesos'].forEach(function(id){
    const el = document.getElementById(id);
    if(el) el.innerHTML = '';
  });
}
function vaciarInicioAdmin(){
  ['ia-ventas','ia-caja','ia-cc','ia-proveedores','ia-gastos','ia-stock','ia-presupuestos','ia-movimientos'].forEach(function(id){
    const el = document.getElementById(id);
    if(el) el.innerHTML = '';
  });
}

// Despachador único: sigue siendo la única función pública de Inicio.
// Según el perfil activo, arma SOLO el contenedor que corresponde y deja
// vacío de CONTENIDO (no solo oculto) el del otro perfil, para que ningún
// dato administrativo quede insertado en el DOM cuando el perfil es Local
// (y viceversa) — sin destruir el esqueleto que el próximo render necesita.
function updateInicio(){
  const contLocal = document.getElementById('inicio-local');
  const contAdmin = document.getElementById('inicio-admin');
  if(!contLocal || !contAdmin) return;
  // las tarjetas "Ventas de hoy" y "Stock crítico" del bloque Local repiten datos que el bloque Administrativo ya muestra; solo se ocultan para Administra… (historial no publicado: 06-navegacion-e-inicio.md)
  const _dupLocal = ['il-ventas','il-stock'].map(function(id){
    const el = document.getElementById(id);
    return el ? el.closest('.card') : null;
  });
  if(usuarioActual === 'admin'){
    // Administrativo ve primero la operación del Local y debajo su resumen administrativo (historial no publicado: 06-navegacion-e-inicio.md)
    _dupLocal.forEach(function(c){ if(c) c.style.display = 'none'; });
    contLocal.style.display = 'block';
    updateInicioLocal();
    contAdmin.style.display = 'block';
    updateInicioAdmin();
  } else {
    _dupLocal.forEach(function(c){ if(c) c.style.display = ''; });
    contAdmin.style.display = 'none';
    vaciarInicioAdmin();
    contLocal.style.display = 'block';
    updateInicioLocal();
  }
}

function updateInicioLocal(){
  // 1) Estado de Caja Local
  const abierta = !!db.cajaActual.local;
  let cajaHtml = '';
  if(!abierta){
    cajaHtml = '<div class="stat-row"><span>○ Cerrada</span><span></span></div>';
  } else {
    const c = db.cajaActual.local;
    const apertura = c.apertura || '00:00';
    const hd = db.ventas.filter(v=>v.fecha===isoHoy()&&v.canal==='local'&&v.estado!=='anulada'&&v.hora>=apertura);
    const ef = hd.reduce((a,v)=>a+efectivoDeVenta(v),0)
      +(db.pagosCC||[]).filter(p=>p.fecha===isoHoy()&&p.medio==='Efectivo'&&p.canal==='local'&&(p.hora||'00:00')>=apertura).reduce((a,p)=>a+p.monto,0);
    const gastosHoy=(db.gastos||[]).filter(g=>g.fecha===isoHoy()&&(g.canal==='local'||g.canal==='general')&&g.desdeCaja&&(g.hora||'00:00')>=apertura).reduce((a,g)=>a+g.monto,0);
    const movsHoy=(db.movimientosCaja||[]).filter(m=>m.fecha===isoHoy()&&m.canal==='local'&&(m.hora||'00:00')>=apertura);
    const ingresosHoy=movsHoy.filter(m=>m.tipo==='ingreso').reduce((a,m)=>a+m.monto,0);
    const retirosHoy=movsHoy.filter(m=>m.tipo==='retiro').reduce((a,m)=>a+m.monto,0);
    const ini = c.inicial||0;
    const efectivoDisp = ini+ef+ingresosHoy-gastosHoy-retirosHoy;
    cajaHtml = `
      <div class="stat-row"><span>● Abierta desde ${apertura}</span><span></span></div>
      ${c.turno?`<div class="stat-row"><span>Turno</span><span>${c.turno}</span></div>`:''}
      ${c.encargado?`<div class="stat-row"><span>Encargado</span><span>${c.encargado}</span></div>`:''}
      <div class="stat-row"><span>Efectivo disponible</span><span style="font-weight:600">${fmt(efectivoDisp)}</span></div>
    `;
  }
  document.getElementById('il-caja').innerHTML = cajaHtml;

  // 2) Ventas de hoy — Local (se excluyen registros esCierreCaja: son
  // "cierres de caja" viejos guardados como venta falsa, no ventas reales)
  const ventasLocalHoy = db.ventas.filter(v=>v.fecha===isoHoy()&&v.canal==='local'&&v.estado!=='anulada'&&!v.esCierreCaja);
  const totalLocalHoy = ventasLocalHoy.reduce((a,v)=>a+v.total,0);
  const pendCobroLocal = ventasLocalHoy.filter(v=>v.estado!=='cobrada').reduce((a,v)=>a+v.total,0);
  document.getElementById('il-ventas').innerHTML = `
    <div class="stat-row"><span>Total</span><span style="font-weight:600">${fmt(totalLocalHoy)}</span></div>
    <div class="stat-row"><span>Cantidad</span><span>${ventasLocalHoy.length}</span></div>
    ${pendCobroLocal>0?`<div class="stat-row" style="color:var(--deuda)"><span>⏳ Pendiente de cobro</span><span>${fmt(pendCobroLocal)}</span></div>`:''}
  `;

  // 3) Envíos — mismo criterio de agrupamiento que usa la pantalla Envíos
  const listaEnvios = db.ventas.filter(v=>v.canal==='envios'&&v.estado!=='anulada');
  const hoyEnvios = isoHoy();
  const grupos = {pendiente:0, preparado:0, entregado:0};
  listaEnvios.forEach(v=>{
    const est = estadoEnvioNormalizado(v);
    if(est==='entregado'){
      if(v.fechaEntregado===hoyEnvios) grupos.entregado++;
    } else {
      grupos[est]++;
    }
  });
  document.getElementById('il-envios').innerHTML = `
    <div class="stat-row"><span>Pendientes</span><span style="font-weight:600">${grupos.pendiente}</span></div>
    <div class="stat-row"><span>Preparados</span><span style="font-weight:600">${grupos.preparado}</span></div>
    <div class="stat-row"><span>Entregados hoy</span><span style="font-weight:600">${grupos.entregado}</span></div>
  `;

  // 4) Encargos
  const encPend=(db.encargos||[]).filter(e=>e.estado==='pendiente').length;
  const encListo=(db.encargos||[]).filter(e=>e.estado==='listo').length;
  document.getElementById('il-encargos').innerHTML = `
    <div class="stat-row"><span>Pendientes</span><span style="font-weight:600">${encPend}</span></div>
    <div class="stat-row"><span>Listos</span><span style="font-weight:600">${encListo}</span></div>
  `;

  // 4b) Pendientes del local (v175)
  const _ilPend=document.getElementById('il-pendientes');
  if(_ilPend && typeof htmlResumenPendientes==='function') _ilPend.innerHTML=htmlResumenPendientes();

  // 5) Stock crítico (hasta 5) — mismo criterio que ya existía
  const critLocal = db.productos.filter(p=>p.stock<=p.min).slice(0,5);
  document.getElementById('il-stock').innerHTML = critLocal.length?critLocal.map(p=>{
    const e=stockEstado(p);
    return`<div class="stat-row"><span>${p.nombre}</span><span><span class="badge badge-${e.badge}">${p.stock}</span></span></div>`;
  }).join(''):'<div class="empty" style="padding:16px">Todo el stock OK ✓</div>';

  // 6) Accesos rápidos
  document.getElementById('il-accesos').innerHTML = `
    <button class="btn btn-primary" onclick="abrirModalVenta('local')">➕ Nueva venta</button>
    <button class="btn btn-envios" onclick="abrirModalVenta('envios')">🚚 Venta envío</button>
    <button class="btn" onclick="nav('envios')">Ver Envíos</button>
    <button class="btn" onclick="nav('encargos')">Ver Encargos</button>
  `;
}

function updateInicioAdmin(){
  // 1) Ventas — hoy y mes, Local/Envíos (se excluyen registros
  // esCierreCaja: son "cierres de caja" viejos guardados como venta
  // falsa —item pid:0—, no ventas reales; no deben sumar en ningún total)
  const ventasHoyTodas = db.ventas.filter(v=>v.fecha===isoHoy()&&v.estado!=='anulada'&&!v.esCierreCaja);
  const totalHoy = ventasHoyTodas.reduce((a,v)=>a+v.total,0);
  const totalMes = totalDelMes(db.ventas.filter(v=>!v.esCierreCaja), 'total', {campoEstado:'estado', valoresExcluir:['anulada']});
  const localHoy = ventasHoyTodas.filter(v=>v.canal==='local').reduce((a,v)=>a+v.total,0);
  const enviosHoy = ventasHoyTodas.filter(v=>v.canal==='envios').reduce((a,v)=>a+v.total,0);
  document.getElementById('ia-ventas').innerHTML = `
    <div class="stat-row"><span>Total hoy</span><span style="font-weight:600">${fmt(totalHoy)}</span></div>
    <div class="stat-row"><span>Total del mes</span><span style="font-weight:600">${fmt(totalMes)}</span></div>
    <div class="stat-row"><span>Local — hoy</span><span>${fmt(localHoy)}</span></div>
    <div class="stat-row"><span>Envíos — hoy</span><span>${fmt(enviosHoy)}</span></div>
  `;

  // 2) Caja y cuentas — resumen de solo lectura (la edición sigue solo en "Caja y cuentas")
  if(!db.saldosCuentas) db.saldosCuentas={};
  const efLocalSaldo = db.saldosCuentas['Efectivo Local']||0;
  const efEnviosSaldo = db.saldosCuentas['Efectivo Envíos']||0;
  const efGeneralSaldo = db.saldosCuentas['Efectivo Caja General']||0;
  const cuentasBancarias = Object.entries(db.saldosCuentas).filter(([k])=>k!=='Efectivo Local'&&k!=='Efectivo Envíos'&&k!=='Efectivo Caja General');
  const totalCuentasBanc = cuentasBancarias.reduce((a,[,v])=>a+(+v||0),0);
  const totalEfectivo = efLocalSaldo+efEnviosSaldo+efGeneralSaldo;
  let cajaLocalAbiertaHtml = '';
  if(db.cajaActual.local){
    const c = db.cajaActual.local;
    const apertura = c.apertura||'00:00';
    const hd = db.ventas.filter(v=>v.fecha===isoHoy()&&v.canal==='local'&&v.estado!=='anulada'&&v.hora>=apertura);
    const ef = hd.reduce((a,v)=>a+efectivoDeVenta(v),0)
      +(db.pagosCC||[]).filter(p=>p.fecha===isoHoy()&&p.medio==='Efectivo'&&p.canal==='local'&&(p.hora||'00:00')>=apertura).reduce((a,p)=>a+p.monto,0);
    const gastosHoy=(db.gastos||[]).filter(g=>g.fecha===isoHoy()&&(g.canal==='local'||g.canal==='general')&&g.desdeCaja&&(g.hora||'00:00')>=apertura).reduce((a,g)=>a+g.monto,0);
    const movsHoy=(db.movimientosCaja||[]).filter(m=>m.fecha===isoHoy()&&m.canal==='local'&&(m.hora||'00:00')>=apertura);
    const ingresosHoy=movsHoy.filter(m=>m.tipo==='ingreso').reduce((a,m)=>a+m.monto,0);
    const retirosHoy=movsHoy.filter(m=>m.tipo==='retiro').reduce((a,m)=>a+m.monto,0);
    const efectivoDisp=(c.inicial||0)+ef+ingresosHoy-gastosHoy-retirosHoy;
    cajaLocalAbiertaHtml = `<div class="stat-row"><span>💵 Caja Local (abierta)</span><span style="font-weight:600">${fmt(efectivoDisp)}</span></div>`;
  }
  document.getElementById('ia-caja').innerHTML = `
    ${cajaLocalAbiertaHtml}
    <div class="stat-row"><span>Efectivo (todas las cajas)</span><span>${fmt(totalEfectivo)}</span></div>
    <div class="stat-row"><span>Cuentas / bancos</span><span>${fmt(totalCuentasBanc)}</span></div>
    <div class="stat-row" style="font-weight:700"><span>Total líquido</span><span>${fmt(totalEfectivo+totalCuentasBanc)}</span></div>
  `;

  // 3) Cuenta corriente — deuda total, cantidad de deudores, top deudores
  const totalDeudaCC = calcTotalDeuda();
  const cantDeudores = new Set(db.cuentaCorriente.filter(cc=>cc.estado!=='pagado').map(cc=>cc.clienteId)).size;
  const topDeudores = db.cuentaCorriente.filter(cc=>cc.estado!=='pagado').slice(0,4);
  document.getElementById('ia-cc').innerHTML = `
    <div class="stat-row"><span>Deuda total</span><span style="font-weight:600">${fmt(totalDeudaCC)}</span></div>
    <div class="stat-row"><span>Clientes con deuda</span><span>${cantDeudores}</span></div>
    ${topDeudores.length?topDeudores.map(d=>{
      const cli=db.clientes.find(c=>c.id===d.clienteId);
      const saldo=d.monto-d.pagado;
      return`<div class="stat-row"><span>${cli?cli.nombre:'?'}</span><span class="cc-saldo-neg">${fmt(saldo)}</span></div>`;
    }).join(''):'<div class="empty" style="padding:8px 0">Sin deudores 🎉</div>'}
  `;

  // 4) Proveedores — ETAPA E (v003): agrupa db.compras por proveedor
  // (saldo>0). db.deudasProveedor queda sin usar acá.
  const gruposProv = _agruparComprasPorProveedor();
  const totalDeudaProv = gruposProv.reduce((a,g)=>a+g.saldo,0);
  document.getElementById('ia-proveedores').innerHTML = `
    <div class="stat-row"><span>Deuda total</span><span style="font-weight:600">${fmt(totalDeudaProv)}</span></div>
    ${gruposProv.length?gruposProv.slice(0,4).map(g=>
      `<div class="stat-row"><span>${g.proveedor}</span><span class="cc-saldo-neg">${fmt(g.saldo)}</span></div>`
    ).join(''):'<div class="empty" style="padding:8px 0">Sin deudas pendientes 🎉</div>'}
  `;

  // 5) Gastos del mes — LR y Vida, cifras SEPARADAS, sin sumar ni calcular ganancia
  const gastosLRMes = totalDelMes(db.gastos, 'monto');
  document.getElementById('ia-gastos').innerHTML = `
    <div class="stat-row"><span>Gastos (mes)</span><span style="font-weight:600">${fmt(gastosLRMes)}</span></div>
  `;

  // 6) Stock crítico (hasta 5)
  const critAdmin = db.productos.filter(p=>p.stock<=p.min).slice(0,5);
  document.getElementById('ia-stock').innerHTML = critAdmin.length?critAdmin.map(p=>{
    const e=stockEstado(p);
    return`<div class="stat-row"><span>${p.nombre}</span><span><span class="badge badge-${e.badge}">${p.stock}</span></span></div>`;
  }).join(''):'<div class="empty" style="padding:16px">Todo el stock OK ✓</div>';

  // 7) Últimos presupuestos (últimos 3)
  const ultPresAdmin=[...db.presupuestos].reverse().slice(0,3);
  document.getElementById('ia-presupuestos').innerHTML = ultPresAdmin.length?ultPresAdmin.map(p=>{
    const cli=db.clientes.find(c=>c.id===p.clienteId);
    return`<div class="stat-row"><span>${cli?cli.nombre:'Consumidor'}</span><span><span class="badge doc-status-${p.estado}">${p.estado}</span> ${fmt(p.total)}</span></div>`;
  }).join(''):'<div class="empty" style="padding:16px">Sin presupuestos</div>';

  // 8) Últimos movimientos — ventas + gastos LR + pagos CC recibidos, combinados.
  // Gastos Vida queda deliberadamente afuera (decisión aprobada). Se ordena por
  // fecha y, dentro del mismo día, por hora — usando '00:00' SOLO como criterio
  // de orden cuando no hay hora guardada, nunca como dato mostrado en pantalla.
  const movVentas = [...db.ventas].filter(v=>v.estado!=='anulada').slice(-15).map(v=>{
    const cli=db.clientes.find(c=>c.id===v.clienteId);
    return{fecha:v.fecha, hora:v.hora||null, tipo:'Venta', signo:1,
      detalle:(v.canal==='local'?'Local':'Envíos')+' · '+(cli?cli.nombre:'Consumidor final'), monto:v.total};
  });
  const movGastosLR = [...db.gastos].slice(-15).map(g=>({
    fecha:g.fecha, hora:g.hora||null, tipo:'Gasto LR', signo:-1,
    detalle:g.desc||g.cat, monto:g.monto
  }));
  const movPagosCC = [...(db.pagosCC||[])].slice(-15).map(p=>{
    const cli=db.clientes.find(c=>c.id===p.clienteId);
    return{fecha:p.fecha, hora:p.hora||null, tipo:'Pago CC recibido', signo:1,
      detalle:cli?cli.nombre:'Cliente', monto:p.monto};
  });
  const movimientos = [...movVentas, ...movGastosLR, ...movPagosCC]
    .sort((a,b)=>{
      const fa=a.fecha||'', fb=b.fecha||'';
      if(fa!==fb) return fb.localeCompare(fa);
      return (b.hora||'00:00').localeCompare(a.hora||'00:00');
    })
    .slice(0,12);
  document.getElementById('ia-movimientos').innerHTML = movimientos.length?movimientos.map(m=>`
    <tr>
      <td>${isoFecha(m.fecha)}</td>
      <td style="font-family:'DM Mono',monospace;color:var(--text3)">${m.hora||'—'}</td>
      <td><span class="chip">${m.tipo}</span></td>
      <td>${m.detalle}</td>
      <td style="font-weight:600;font-family:'DM Mono',monospace;color:${m.signo>0?'var(--green-text)':'var(--red-text)'}">${m.signo>0?'+':'-'}${fmt(Math.abs(m.monto))}</td>
    </tr>
  `).join(''):'<tr><td colspan="5" class="empty">Sin movimientos</td></tr>';
}


