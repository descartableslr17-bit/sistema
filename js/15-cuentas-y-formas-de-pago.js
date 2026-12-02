// LR Descartables — cuentas y formas de pago
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── FORMA DE PAGO EN DOS NIVELES: Efectivo/Transferencia/Tarjeta + Cuenta (Gastos LR/Vida) ──
const PROVEEDORES_LISTA = ['ZUMA','VASA','GUELL','REY','CORPEL','INPLA','COTILLON','GIRAUDO','EXTRA'];

// : reemplaza CUENTAS_TRANSFERENCIA (lista fija de 4 strings) por las cuentas reales de db.cuentas habilitadas para 'gastos' (visibleEn.gastos), igual q… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function actualizarFormaPago(idTipo, idCuentaWrap, idCuenta, idCuentaLabel, cuentaIdDefault, canal){
  const tipo = document.getElementById(idTipo).value; // formaPagoId: 'efectivo'|'transferencia'|'tarjeta_debito'|'en_deuda'
  const wrap = document.getElementById(idCuentaWrap);
  const sel = document.getElementById(idCuenta);
  const lbl = document.getElementById(idCuentaLabel);
  if(requiereCuentaGasto(tipo, canal)){
    // Si no viene un cuentaIdDefault explícito (o sea, no se está restaurando el valor real de un gasto ya guardado), se resuelve acá la cuenta predetermina… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
    const cuentaResuelta = cuentaIdDefault || cuentaDefaultParaFormaPago(tipo,'gastos');
    sel.innerHTML = opcionesCuentaGastoHTML(tipo, cuentaResuelta);
    if(lbl) lbl.textContent = tipo==='efectivo' ? 'Cuenta de efectivo' : 'Cuenta';
    wrap.style.display='block';
  } else {
    wrap.style.display='none';
  }
}

// Precarga de comodidad de UI para editar un gasto LEGACY (sin
// pagos[]): a partir del string viejo guardado (ej. "Transferencia
// Galicia Rodri"), preselecciona tipo + sugiere la cuenta equivalente.
// Es SOLO para no obligar a re-tipear desde cero — no mueve ni
// reconstruye ningún saldo (eso lo hace revertirEfectoGasto, que usa
// una tabla deliberadamente más estricta, ver reconstruirEfectoLegacyGasto).
function precargarPagoGastoLegacyEnForm(idTipo, idCuentaWrap, idCuenta, idCuentaLabel, medioLegacy, canal){
  let tipo='efectivo';
  if(medioLegacy==='Tarjeta') tipo='tarjeta_debito';
  else if(medioLegacy && medioLegacy.indexOf('Transferencia')===0) tipo='transferencia';
  document.getElementById(idTipo).value=tipo;
  const cuentaIdSugerida = TRANSFERENCIA_LEGACY_A_CUENTA_GASTO[medioLegacy] || null;
  actualizarFormaPago(idTipo, idCuentaWrap, idCuenta, idCuentaLabel, cuentaIdSugerida, canal);
}

// ETAPA 1 (PRUEBA) — Muestra u oculta el bloque de forma de pago según
// estado de la venta (cobrada/pendiente) Y el monto asignado a deuda
// anterior: aunque la venta quede "pendiente" (a fiar), si ya se le
// asignó un monto a una deuda anterior (caso "solo cobrar la deuda, la
// venta nueva queda a fiar") el bloque tiene que seguir visible, porque
// ESE cobro sí necesita elegir medio/cuenta.
//
// Importante: sólo poblamos/limpiamos los selectores cuando el bloque
// efectivamente CAMBIA de oculto a visible (o viceversa) — si ya estaba
// visible y la usuaria sólo tocó el monto de la deuda, no queremos
// pisarle la forma de pago/cuenta/split que ya había elegido para la
// venta. Se llama tanto desde el onchange del estado de pago como desde
// toggleDeudaAnteriorVenta()/actualizarMontoDeudaAnteriorVenta().
function onCambioEstadoPagoVenta(){
  const panelDeuda=document.getElementById('v-deuda-anterior-panel');
  const montoDeudaAsignado = (panelDeuda && panelDeuda.style.display!=='none')
    ? (+document.getElementById('v-deuda-anterior-monto').value||0) : 0;
  const pendiente = document.getElementById('v-estado-pago').value==='pendiente' && montoDeudaAsignado<=0;
  const wrapTipo=document.getElementById('v-pago-tipo-wrap');
  const estabaOculto = wrapTipo.style.display==='none';
  wrapTipo.style.display = pendiente ? 'none' : 'block';
  const splitWrap=document.getElementById('v-pago-split-wrap');
  if(splitWrap) splitWrap.style.display = pendiente ? 'none' : 'flex';
  if(pendiente){
    document.getElementById('v-pago-cuenta-wrap').style.display='none';
    limpiarSplitVenta();
    const tipoSel=document.getElementById('v-pago-tipo');
    tipoSel.value='';
    tipoSel.style.borderColor='var(--danger)';tipoSel.style.color='var(--text3)';tipoSel.style.fontStyle='italic';
  } else if(estabaOculto){
    // Recién se muestra (venía oculto): hay que poblar los selectores
    // desde cero. Si YA estaba visible, no tocamos nada — evita pisar
    // una forma de pago/cuenta/split que la usuaria ya había elegido.
    poblarFormaPagoTipoVenta();
    poblarCuentaVenta();
  }
}

function onCambioFormaPagoVenta(){
  const tipoSel=document.getElementById('v-pago-tipo');
  tipoSel.style.borderColor=tipoSel.value?'var(--border2)':'var(--danger)';
  tipoSel.style.color=tipoSel.value?'var(--text)':'var(--text3)';
  tipoSel.style.fontStyle=tipoSel.value?'normal':'italic';
  poblarCuentaVenta();
  // Fase 1 (v013) — Monto recibido: solo tiene sentido con Efectivo
  // simple, sin pagos combinados (esos casos quedan fuera de esta fase).
  const wrapMR=document.getElementById('v-monto-recibido-wrap');
  if(wrapMR){
    const hayCombinado=document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row').length>0;
    if(tipoSel.value==='efectivo' && !hayCombinado){
      wrapMR.style.display='block';
      const total=recalcTotal();
      document.getElementById('v-monto-recibido').value=total;
      actualizarAvisoMontoRecibido();
    } else {
      wrapMR.style.display='none';
    }
  }
}
// Aviso en vivo (no bloquea nada, la validación real es al confirmar).
function actualizarAvisoMontoRecibido(totalYaCalculado){
  const aviso=document.getElementById('v-monto-recibido-aviso');
  const inp=document.getElementById('v-monto-recibido');
  if(!aviso||!inp) return;
  const total=Math.round((totalYaCalculado!==undefined?totalYaCalculado:(recalcTotal()||0))*100)/100;
  const recibido=Math.round((+inp.value||0)*100)/100;
  if(recibido<total-0.005){
    aviso.style.display='block';
    aviso.style.color='var(--red-text)';
    aviso.textContent='Falta cobrar: '+fmt(Math.round((total-recibido)*100)/100);
  } else if(recibido>total+0.005){
    aviso.style.display='block';
    aviso.style.color='var(--green-text)';
    aviso.textContent='Vuelto: '+fmt(Math.round((recibido-total)*100)/100);
  } else {
    aviso.style.display='none';
    aviso.textContent='';
  }
}

function onCambioFormaPagoCliente(){
  poblarCuentaCtaCte();
  const esProv = document.getElementById('pago-medio-tipo').value==='pago_directo_tercero';
  document.getElementById('pago-canal-wrap').style.display = esProv?'none':'block';
  ajustarSoloMarcarPagoCliente(); // v136
}
// "Solo marcar como pagado": el cobro baja la deuda del cliente pero NO pasa por la caja ni mueve cuentas (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function ajustarSoloMarcarPagoCliente(){
  const cb=document.getElementById('pago-solo-marcar'); const wrap=document.getElementById('pago-solo-marcar-wrap'); const sel=document.getElementById('pago-medio-tipo');
  if(!cb||!wrap||!sel) return;
  const tipo=sel.value;
  if(tipo==='pago_directo_tercero'){ cb.checked=false; wrap.style.display='none'; return; }
  wrap.style.display='block';
  cb.checked = tipo!=='efectivo';
}

// ── ETAPA 2: cobros de Cuenta Corriente también leen db.cuentas/db.formasPago ──
function opcionesCuentaCtaCteHTML(tipo, valorSeleccionado){
  if(tipo==='pago_directo_tercero'){
    return '<option value="">— Seleccionar —</option>'+PROVEEDORES_LISTA.map(p=>`<option ${p===valorSeleccionado?'selected':''}>${p}</option>`).join('');
  }
  // Paso 4: mismo criterio que ya se aplicó en Paso 3 (v115) para el cobro de una venta puntual — Efectivo ahora también deja elegir cuenta destino (Caja… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
  if(tipo!=='transferencia' && tipo!=='tarjeta_debito' && tipo!=='efectivo') return '';
  const cuentas=cuentasDisponiblesPara('cuentaCorriente', tipo);
  if(!cuentas.length) return '<option value="">Sin cuentas configuradas</option>';
  // mismo criterio que Venta: sin preselección real, opción vacía explícita en vez de que gane la primera de la lista por orden/favorita… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
  const hayPreseleccion = cuentas.some(c=>c.id===valorSeleccionado);
  const blanco = hayPreseleccion ? '' : '<option value="" selected>— Sin predeterminada —</option>';
  return blanco+cuentas.map(c=>`<option value="${c.id}" ${c.id===valorSeleccionado?'selected':''}>${c.nombre}${c.favorita?' ⭐':''}</option>`).join('');
}
function poblarFormaPagoTipoCtaCte(valorPreseleccionado){
  const sel=document.getElementById('pago-medio-tipo');
  if(!sel) return;
  sel.innerHTML=opcionesFormaPagoVentaHTML(valorPreseleccionado||'efectivo');
  sel.value=valorPreseleccionado||'efectivo';
}
function poblarCuentaCtaCte(){
  const tipo=document.getElementById('pago-medio-tipo').value;
  const wrap=document.getElementById('pago-medio-cuenta-wrap');
  const sel=document.getElementById('pago-medio-cuenta');
  const lbl=document.getElementById('pago-medio-cuenta-label');
  if(tipo==='transferencia'||tipo==='tarjeta_debito'||tipo==='pago_directo_tercero'){
    const defaultCuenta = tipo==='pago_directo_tercero' ? null : cuentaDefaultParaFormaPago(tipo,'cuentaCorriente');
    sel.innerHTML=opcionesCuentaCtaCteHTML(tipo,defaultCuenta);
    if(lbl) lbl.textContent = tipo==='pago_directo_tercero' ? '¿A qué proveedor?' : 'Cuenta';
    wrap.style.display='block';
  } else if(tipo==='efectivo'){
    // Paso 4: mismo patrón que poblarCuentaVenta() para Efectivo (historial no publicado: 15-cuentas-y-formas-de-pago.md)
    const canalActual = document.getElementById('pago-canal').value;
    const defaultCanal = canalActual==='envios' ? 'caja_general' : 'caja_local';
    const preseleccion = cuentaDefaultParaFormaPago(tipo,'cuentaCorriente') || defaultCanal;
    sel.innerHTML=opcionesCuentaCtaCteHTML(tipo,preseleccion);
    if(lbl) lbl.textContent='¿A qué caja va este efectivo?';
    wrap.style.display='block';
  } else {
    wrap.style.display='none';
  }
}

// Lista plana "forma + cuenta" (valor "formaPagoId|cuentaId") para el
// mini-formulario de pago inline al lado de una venta con cta. cte.
function opcionesMedioVentaClienteHTML(){
  const formasActivas=(db.formasPago||[]).filter(f=>f.activa);
  let opts='';
  // Antes "Efectivo" era una sola opción sin cuenta (quedaba en manos del canal de la venta decidir el destino) (historial no publicado: 15-cuentas-y-formas-de-pago.md)
  if(formasActivas.some(f=>f.id==='efectivo')){
    const cuentasEfectivo=cuentasDisponiblesPara('cuentaCorriente','efectivo');
    if(cuentasEfectivo.length){
      cuentasEfectivo.forEach(c=>{
        opts+=`<option value="efectivo|${c.id}">Efectivo → ${c.nombre}</option>`;
      });
    } else {
      opts+='<option value="efectivo|">Efectivo</option>';
    }
  }
  if(formasActivas.some(f=>f.id==='tarjeta_debito')){
    cuentasDisponiblesPara('cuentaCorriente','tarjeta_debito').forEach(c=>{
      opts+=`<option value="tarjeta_debito|${c.id}">Tarjeta → ${c.nombre}</option>`;
    });
  }
  if(formasActivas.some(f=>f.id==='transferencia')){
    cuentasDisponiblesPara('cuentaCorriente','transferencia').forEach(c=>{
      opts+=`<option value="transferencia|${c.id}">Transferencia ${c.nombre}</option>`;
    });
  }
  return opts || '<option value="efectivo|">Efectivo</option>';
}

function onCambioFormaPagoGasto(){
  const tipo=document.getElementById('g-pago-tipo').value;
  const canal=document.getElementById('g-canal').value;
  actualizarFormaPago('g-pago-tipo','g-pago-cuenta-wrap','g-pago-cuenta','g-pago-cuenta-label', null, canal);
  const splitWrap=document.getElementById('g-pago-split-btn-wrap');
  if(tipo==='en_deuda'){
    limpiarSplitGasto();
    splitWrap.style.display='none';
  } else {
    splitWrap.style.display='flex';
  }
  toggleDeudaProveedor();
  actualizarInfoSplitGasto();
}

// ── SALDOS POR CUENTA: se actualizan solos cuando cargás una venta,
// un cobro de cta. cte. o un gasto con una forma de pago digital ──
const PAGO_A_CUENTA = {
  'Transferencia Galicia Rodri': 'Galicia',
  'Transferencia Nx Rodri': 'Naranja X',
  'Transferencia MP Luli': 'Mercado Pago',
  'Transferencia Santander Luli': 'Santander'
  // Transferencia Guell no suma acá: ese caso ahora se resuelve
  // exclusivamente por el tipo de pago "pago_directo_tercero"
  // (Etapa F/G, v003) sobre db.compras — no por el nombre del medio.
};
function inicializarSaldosCuentas(){
  if(!db.saldosCuentas) db.saldosCuentas={};
  ['Galicia','Naranja X','Mercado Pago','Santander','Guell'].forEach(c=>{ if(db.saldosCuentas[c]===undefined) db.saldosCuentas[c]=0; });
  let migrado=false;
  if(db.saldosCuentas['Efectivo Local']===undefined){
    db.saldosCuentas['Efectivo Local']=_calcularEfectivoDesdeAperturaMigracion('local');
    migrado=true;
  }
  if(db.saldosCuentas['Efectivo Envíos']===undefined){
    db.saldosCuentas['Efectivo Envíos']=_calcularEfectivoDesdeAperturaMigracion('envios');
    migrado=true;
  }
  if(migrado){ try{guardarDB();}catch(e){} }
}
// Se usa una sola vez para no perder la plata ya declarada al abrir caja
function _calcularEfectivoDesdeAperturaMigracion(canal){
  const cajaAct = db.cajaActual[canal];
  if(!cajaAct) return 0;
  const apertura = cajaAct.apertura||'00:00';
  const ini = cajaAct.inicial||0;
  const ventasEf = db.ventas.filter(v=>v.fecha===isoHoy()&&v.canal===canal&&v.estado!=='anulada'&&v.hora>=apertura).reduce((a,v)=>a+efectivoDeVenta(v),0);
  const pagosEf = (db.pagosCC||[]).filter(p=>p.fecha===isoHoy()&&p.medio==='Efectivo'&&p.canal===canal&&(p.hora||'00:00')>=apertura).reduce((a,p)=>a+p.monto,0);
  const gastosHoy = (db.gastos||[]).filter(g=>g.fecha===isoHoy()&&(g.canal===canal||g.canal==='general')&&g.desdeCaja&&(g.hora||'00:00')>=apertura).reduce((a,g)=>a+g.monto,0);
  return ini+ventasEf+pagosEf-gastosHoy;
}

// ══════════════════════════════════════════════════════════════════════
// ── ETAPA 0 — NUEVA ESTRUCTURA FINANCIERA (db.cuentas / db.formasPago) ──
// Este bloque es puramente ADITIVO: crea estructuras nuevas y funciones
// de lectura/normalización. No modifica ni reescribe ningún registro
// existente en db.ventas, db.gastos, db.pagosCC, db.cuentaCorriente, etc.
// No introduce todavía cuentaId/formaPagoId/tipoMovimiento en ventas,
// gastos ni pagos nuevos — eso queda para una etapa posterior, una vez
// definido el modelo para operaciones con uno o varios pagos.
// ══════════════════════════════════════════════════════════════════════

// Versión de esquema financiero. Sirve de guard: si ya está en la versión
// actual, no se vuelve a inicializar nada (evita duplicar cuentas o pisar
// ediciones del usuario en Configuración al recargar la página).
const SCHEMA_FINANCIERO_VERSION = 'v1';

// Catálogo base de cuentas (Etapa 0). tipo: 'efectivo' | 'billetera' | 'banco'.
// Se usa SOLO para poblar db.cuentas la primera vez; después de eso,
// la fuente de verdad es db.cuentas tal como quedó editado por el usuario.
const CUENTAS_BASE_INICIALES = [
  {id:'caja_local',          nombre:'Caja Local',          tipo:'efectivo',  activa:true,  orden:1, favorita:true},
  {id:'efectivo_repartidor', nombre:'Efectivo Repartidor', tipo:'efectivo',  activa:false, orden:2, favorita:false},
  {id:'caja_general',        nombre:'Efectivo Caja General', tipo:'efectivo', activa:true, orden:9, favorita:false},
  {id:'mp_luli',             nombre:'MP Luli',             tipo:'billetera', activa:true, orden:3, favorita:true},
  {id:'mp_rodri',            nombre:'MP Rodri',            tipo:'billetera', activa:true, orden:4, favorita:false},
  {id:'galicia_rodri',       nombre:'Galicia Rodri',       tipo:'banco',     activa:true, orden:5, favorita:true},
  {id:'santander_luli',      nombre:'Santander Luli',      tipo:'banco',     activa:true, orden:6, favorita:false},
  {id:'nx_luli',             nombre:'NX Luli',             tipo:'banco',     activa:true, orden:7, favorita:false},
  {id:'nx_rodri',            nombre:'NX Rodri',            tipo:'banco',     activa:true, orden:8, favorita:false}
];

// Catálogo base de formas de pago (Etapa 0). La comisión vive ACÁ,
// en la forma de pago, no en la cuenta — así Santander puede recibir
// tanto transferencias (sin comisión) como tarjeta (con comisión).
// comision.tipo: 'ninguna' | 'porcentaje' | 'fijo'
const FORMAS_PAGO_BASE_INICIALES = [
  {id:'efectivo',             nombre:'Efectivo',                    requiereCuenta:false, comision:{tipo:'ninguna',    valor:0}, activa:true},
  {id:'transferencia',        nombre:'Transferencia',               requiereCuenta:true,  comision:{tipo:'ninguna',    valor:0}, activa:true},
  {id:'tarjeta_debito',       nombre:'Tarjeta de débito',           requiereCuenta:true,  comision:{tipo:'porcentaje', valor:2}, activa:true},
  // ETAPA 1 (PRUEBA) — Tarjeta de crédito: usa el mismo campo "comision"
  // {tipo,valor} que ya usa tarjeta_debito en Configuración (mismo editor,
  // mismo draft, cero código nuevo ahí) — pero OJO: para esta forma de
  // pago ese valor se interpreta como RECARGO (se SUMA a lo que paga el
  // cliente y a lo que entra a la cuenta), nunca como comisión descontada
  // (que se RESTA, como hace tarjeta_debito). La distinción de signo vive
  // en construirPagosDesdeSeleccionVenta() y en el delta de
  // crearVentaEnColeccionSegura(), no acá — acá es solo el storage del %.
  {id:'tarjeta_credito',      nombre:'Tarjeta de crédito',          requiereCuenta:true,  comision:{tipo:'porcentaje', valor:5}, activa:true},
  {id:'cuenta_corriente',     nombre:'Cuenta corriente',            requiereCuenta:false, comision:{tipo:'ninguna',    valor:0}, activa:true},
  {id:'pago_combinado',       nombre:'Pago combinado',              requiereCuenta:false, comision:{tipo:'ninguna',    valor:0}, activa:true},
  {id:'pago_directo_tercero', nombre:'Pago directo a un tercero',   requiereCuenta:false, comision:{tipo:'ninguna',    valor:0}, activa:true}
];

// Lista de referencia de tipos de movimiento. Usada por las funciones de
// normalización para clasificar movimientos existentes al leerlos.
const TIPOS_MOVIMIENTO = ['venta','cobro_cliente','pago_proveedor','compra','sueldo','gasto','transferencia_interna','retiro_socio','ingreso_manual','ajuste'];

// Crea db.cuentas / db.formasPago / db.tiposMovimiento SOLO si el esquema
// financiero todavía no fue inicializado (db._schemaFinanciero). No toca
// nada si ya existe, así que recargar la página no duplica ni pisa cambios
// hechos por el usuario en Configuración (cuando esa pantalla exista).
function inicializarEsquemaFinanciero(){
  if(db._schemaFinanciero===SCHEMA_FINANCIERO_VERSION) return; // ya inicializado, no tocar nada
  if(!db.cuentas) db.cuentas = CUENTAS_BASE_INICIALES.map(c=>({...c}));
  if(!db.formasPago) db.formasPago = FORMAS_PAGO_BASE_INICIALES.map(f=>({...f, comision:{...f.comision}}));
  if(!db.tiposMovimiento) db.tiposMovimiento = TIPOS_MOVIMIENTO.slice();
  db._schemaFinanciero = SCHEMA_FINANCIERO_VERSION;
  try{guardarDB();}catch(e){console.warn('No se pudo guardar la inicialización del esquema financiero:',e);}
}

// Simplificación de cuentas de efectivo (a pedido explícito): formaliza "Efectivo Caja General" como cuenta real de db.cuentas y desactiva "Efectivo Rep… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function migrarCuentaCajaGeneral(){
  if(db._cuentaCajaGeneralMigrada) return;
  if(!db.cuentas) db.cuentas=[];
  if(!db.cuentas.some(c=>c.id==='caja_general')){
    const base = db.cuentas.find(c=>c.id==='caja_local');
    const maxOrden = db.cuentas.reduce((a,c)=>Math.max(a,c.orden||0),0);
    db.cuentas.push({
      id:'caja_general',
      nombre:'Efectivo Caja General',
      tipo:'efectivo',
      activa:true,
      orden: maxOrden+1,
      favorita:false,
      // Copia la visibilidad de Caja Local (misma naturaleza: cuenta de
      // efectivo de uso general) para que aparezca donde corresponde
      // desde el primer momento, sin depender de que alguien la
      // habilite a mano en Configuración.
      visibleEn: base && base.visibleEn ? {...base.visibleEn} : {ventaLocal:true, ventaEnvios:true, gastos:true, cuentaCorriente:true},
      habilitadaLocal: base ? !!base.habilitadaLocal : true
    });
  }
  const repartidor = db.cuentas.find(c=>c.id==='efectivo_repartidor');
  if(repartidor) repartidor.activa=false;
  db._cuentaCajaGeneralMigrada = true;
  try{guardarDB();}catch(e){console.warn('No se pudo guardar la migración de Caja General:',e);}
}

// ── FUNCIONES DE NORMALIZACIÓN (leen datos viejos, no los modifican) ──
// Interpretan el string libre "pago" que ya existe en ventas/gastos/pagosCC
// y devuelven el id de cuenta/forma de pago correspondiente en el nuevo
// esquema, sin escribir nada en el registro original.

// pagoTexto: el valor histórico guardado en v.pago / g.pago / p.medio (ej: "Efectivo", "Transferencia Galicia Rodri")
// canal: 'local' | 'envios' | otro — determina a qué efectivo va el pago en efectivo
function resolverCuentaDesdeString(pagoTexto, canal){
  if(!pagoTexto) return null;
  if(pagoTexto==='Efectivo'){
    if(canal==='local') return 'caja_local';
    if(canal==='envios') return 'efectivo_repartidor';
    return null; // gasto general/personal: no hay cuenta de efectivo clara, igual que en moverSaldoCuenta
  }
  const mapaTransferencias = {
    'Transferencia Galicia Rodri': 'galicia_rodri',
    'Transferencia Nx Rodri': 'nx_rodri',
    'Transferencia MP Luli': 'mp_luli',
    'Transferencia Santander Luli': 'santander_luli'
    // 'Transferencia Guell' no mapea a ninguna cuenta propia: esa plata
    // no entra a LR, se descuenta directo de la deuda del proveedor.
  };
  if(mapaTransferencias[pagoTexto]) return mapaTransferencias[pagoTexto];
  if(pagoTexto==='Tarjeta') return 'santander_luli'; // hoy la única cuenta que cobra con tarjeta
  return null; // Cuenta corriente, Proveedor, Cierre de caja, etc. no tienen una cuenta única
}

// Devuelve el id de forma de pago (db.formasPago) correspondiente a un valor histórico.
function resolverFormaPagoDesdeString(pagoTexto){
  if(!pagoTexto) return null;
  if(pagoTexto==='Efectivo') return 'efectivo';
  if(pagoTexto==='Tarjeta') return 'tarjeta_debito';
  if(pagoTexto==='pendiente') return 'cuenta_corriente';
  if(pagoTexto.indexOf('Transferencia')===0) return 'transferencia';
  if(pagoTexto==='Cierre de caja') return 'pago_combinado';
  return 'pago_directo_tercero'; // valores de proveedor (ej. nombre de proveedor guardado como "pago")
}

// ══════════════════════════════════════════════════════════════════════
// ── ETAPA 2 — venta.pagos COMO FUENTE ÚNICA DE VERDAD ──
// Todo lo de acá es ADITIVO: no modifica moverSaldoCuenta, PAGO_A_CUENTA,
// CUENTAS_TRANSFERENCIA ni Gastos. Los formularios de Venta Local/Envíos
// siguen usando los mismos <select> de siempre (para no tocar Gastos, que
// comparte esas funciones); lo que cambia es qué se hace con lo elegido:
// en vez de escribir "pago"/"pagoDividido" directamente, se arma
// venta.pagos[] (con cuentaId/formaPagoId/comisión) y "pago"/"pagoDividido"
// se DERIVAN de ahí, solo por compatibilidad con Caja/Finanzas/Reportes,
// que en esta etapa siguen sin tocarse.
// ══════════════════════════════════════════════════════════════════════

// Mapeo cuentaId → clave real usada en db.saldosCuentas.
// Solo cubre las cuentas donde reusar la clave legacy es inequívoco (un
// único dueño histórico: el efectivo físico y las cuentas de Galicia y
// Santander). MP Luli/MP Rodri y NX Luli/NX Rodri NO están acá a propósito:
// antes de la Etapa 2 compartían el mismo saldo pooled ("Mercado Pago" /
// "Naranja X") entre dos personas, y esa agrupación quedó eliminada — cada
// una ahora tiene su propia clave independiente (su nombre), inicializada
// en cero. El saldo pooled viejo NO se reparte ni se borra: queda intacto
// bajo su clave original, marcado como legacy pendiente de revisión manual
// (ver advertencia en Configuración → Cuentas y cobros).
const CUENTA_ID_A_SALDO_KEY = {
  caja_local: 'Efectivo Local',
  efectivo_repartidor: 'Efectivo Envíos',
  caja_general: 'Efectivo Caja General',
  galicia_rodri: 'Galicia',
  santander_luli: 'Santander'
};
// Claves legacy pooled que quedaron pendientes de revisión tras separar
// las cuentas por dueño. Solo se usan para mostrar la advertencia — nunca
// se leen ni se escriben automáticamente desde el motor de ventas.
const SALDOS_LEGACY_PENDIENTES_REVISION = [
  {clave:'Mercado Pago', cuentasNuevas:'MP Luli / MP Rodri'},
  {clave:'Naranja X', cuentasNuevas:'NX Luli / NX Rodri'}
];
// Inverso, para reconstruir el string "pago" viejo a partir de un pago nuevo.
const CUENTA_ID_A_STRING_LEGACY = {
  galicia_rodri: 'Transferencia Galicia Rodri',
  nx_rodri: 'Transferencia Nx Rodri',
  nx_luli: 'Transferencia Nx Rodri',
  mp_luli: 'Transferencia MP Luli',
  mp_rodri: 'Transferencia MP Luli',
  santander_luli: 'Transferencia Santander Luli'
};

function obtenerClaveSaldoParaCuenta(cuentaId){
  if(CUENTA_ID_A_SALDO_KEY[cuentaId]) return CUENTA_ID_A_SALDO_KEY[cuentaId];
  const c=(db.cuentas||[]).find(x=>x.id===cuentaId);
  return c ? c.nombre : null; // MP Luli/MP Rodri/NX Luli/NX Rodri y cuentas creadas por el usuario: su propio nombre como clave, independiente
}

// Inicializa en 0 las claves de saldo de las cuentas que se separaron del
// pooled legacy, solo si esa clave todavía no existe (no pisa nada).
function inicializarSaldosCuentasSeparadas(){
  if(!db.saldosCuentas) db.saldosCuentas={};
  let migrado=false;
  ['mp_luli','mp_rodri','nx_luli','nx_rodri'].forEach(id=>{
    const c=(db.cuentas||[]).find(x=>x.id===id);
    if(c && db.saldosCuentas[c.nombre]===undefined){ db.saldosCuentas[c.nombre]=0; migrado=true; }
  });
  if(migrado){ try{guardarDB();}catch(e){} }
}

// Mueve saldo directo por cuentaId (no pasa por moverSaldoCuenta/PAGO_A_CUENTA).
function moverSaldoCuentaPorId(cuentaId, monto, signo){
  if(!monto || !cuentaId) return;
  const key=obtenerClaveSaldoParaCuenta(cuentaId);
  if(!key) return;
  if(!db.saldosCuentas) db.saldosCuentas={};
  if(db.saldosCuentas[key]===undefined) db.saldosCuentas[key]=0;
  db.saldosCuentas[key]=Math.round((db.saldosCuentas[key]+signo*monto)*100)/100;
}

// Arma venta.pagos[] a partir de las filas {medio, monto} que ya devuelven
// leerFormasPagoVenta() (split) o el pago único del formulario. La comisión
// de tarjeta se calcula acá, leyendo la config VIGENTE en este momento, y
// queda copiada dentro del pago — nunca se registra como gasto.
// SOLO se usa para reconstruir ventas VIEJAS (reconstruirPagosLegacy) —
// las ventas nuevas usan construirPagosDesdeSeleccionVenta, que no pasa
// por strings ni por CUENTAS_TRANSFERENCIA/PAGO_A_CUENTA en ningún momento.
function construirPagosDesdeFormularioVenta(entradas, canal){
  return (entradas||[]).map(e=>{
    const formaPagoId=resolverFormaPagoDesdeString(e.medio);
    const cuentaId=resolverCuentaDesdeString(e.medio, canal);
    const pago={cuentaId: cuentaId||null, formaPagoId: formaPagoId||null, monto: e.monto, comision:null};
    if(formaPagoId==='tarjeta_debito'){
      const fp=(db.formasPago||[]).find(f=>f.id==='tarjeta_debito');
      const com=fp?fp.comision:{tipo:'ninguna',valor:0};
      let montoComision=0;
      if(com.tipo==='porcentaje') montoComision=Math.round(e.monto*(com.valor/100)*100)/100;
      else if(com.tipo==='fijo') montoComision=Math.min(com.valor, e.monto);
      pago.comision={tipo:com.tipo, valorAplicado:com.valor, montoComision, montoNeto:Math.round((e.monto-montoComision)*100)/100};
    }
    return pago;
  });
}

// Arma venta.pagos[] DIRECTO desde la selección hecha en el formulario
// (cuentaId/formaPagoId ya elegidos por la persona, sin strings de por
// medio). Esta es la fuente real para toda venta nueva de acá en adelante.
// Incluye el pago directo a un tercero como un tipo de pago más — no queda
// afuera del motor: no mueve ninguna cuenta propia (cuentaId:null), pero
// sí forma parte de venta.pagos igual que cualquier otro.
function construirPagosDesdeSeleccionVenta(filas, canal){
  return (filas||[]).map(f=>{
    let cuentaId=f.cuentaId||null;
    // Antes, cualquier cuenta elegida para un pago en efectivo se pisaba acá siempre según el canal (envíos -> caja_general, local -> caja_local), sin dejar… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
    if(f.formaPagoId==='efectivo' && !cuentaId){
      cuentaId = canal==='envios' ? 'caja_general' : 'caja_local'; // v019: Envíos en efectivo ya no va a Efectivo Repartidor (discontinuada), va a Efectivo Caja General
    }
    const pago={cuentaId, formaPagoId:f.formaPagoId||null, monto:f.monto, comision:null};
    if(f.formaPagoId==='pago_directo_tercero'){
      pago.cuentaId=null;
      pago.terceroDestino=f.terceroDestino||'';
    }
    if(f.formaPagoId==='tarjeta_debito'){
      const fp=(db.formasPago||[]).find(x=>x.id==='tarjeta_debito');
      const com=fp?fp.comision:{tipo:'ninguna',valor:0};
      let montoComision=0;
      if(com.tipo==='porcentaje') montoComision=Math.round(f.monto*(com.valor/100)*100)/100;
      else if(com.tipo==='fijo') montoComision=Math.min(com.valor, f.monto);
      pago.comision={tipo:com.tipo, valorAplicado:com.valor, montoComision, montoNeto:Math.round((f.monto-montoComision)*100)/100};
    }
    // ETAPA 1 (PRUEBA) — Tarjeta de crédito: campo NUEVO y DISTINTO de
    // "comision" a propósito (polaridad opuesta). "comision" en este
    // sistema siempre RESTA (el negocio absorbe un costo, entra menos
    // plata que lo que pagó el cliente). El recargo de crédito es lo
    // contrario: lo paga el cliente de más, y a la cuenta tiene que
    // entrar MÁS que f.monto, no menos. Por eso nunca se escribe en
    // pago.comision — eso rompería crearVentaEnColeccionSegura() y
    // aplicarPagosVenta(), que restan comision.montoNeto cuando existe.
    // Se calcula UNA SOLA VEZ, acá, con calcularRecargoCredito() — ningún
    // otro lugar del código vuelve a calcular este número, solo lo lee.
    if(f.formaPagoId==='tarjeta_credito'){
      const pct = (typeof f.porcentajeRecargo==='number' && !isNaN(f.porcentajeRecargo))
        ? f.porcentajeRecargo
        : porcentajeRecargoCreditoDefault();
      pago.recargo = calcularRecargoCredito(f.monto, pct);
    }
    return pago;
  });
}

// ETAPA 1 (PRUEBA) — único punto de cálculo del recargo de tarjeta de
// crédito. "monto" es SIEMPRE el importe efectivamente asignado a esa
// fila de tarjeta de crédito (nunca un saldo pendiente, nunca lo cobrado
// con otro medio) — la separación de qué importe le corresponde a
// crédito ya ocurrió antes de llegar acá (en leerFormasPagoVenta/el
// reparto venta+deuda). Devuelve también montoBruto = lo que realmente
// hay que cobrarle al cliente/mover en la cuenta de destino.
function calcularRecargoCredito(monto, porcentaje){
  const pct = (+porcentaje)||0;
  const montoRecargo = Math.round((monto*pct/100)*100)/100;
  return {
    tipo:'porcentaje', valorAplicado:pct,
    montoRecargo,
    montoBruto: Math.round((monto+montoRecargo)*100)/100
  };
}

// ETAPA 1 (PRUEBA) — único punto que decide "cuánto entra/sale realmente
// de la cuenta de destino por este pago". Generaliza lo que antes era
// solo "comision ? montoNeto : monto" (que únicamente sabía RESTAR) para
// que también sepa SUMAR un recargo — mismo monto que ya calculó
// calcularRecargoCredito(), nunca se vuelve a calcular acá. Usado tanto
// por aplicarPagosVenta/revertirPagosVenta (edición/reversión) como por
// crearVentaEnColeccionSegura (alta nueva) — un solo lugar, para que no
// puedan quedar desincronizados entre sí.
function montoAMoverPorPago(p){
  const base = p.comision ? p.comision.montoNeto : p.monto;
  const recargo = p.recargo ? p.recargo.montoRecargo : 0;
  return Math.round((base+recargo)*100)/100;
}

// Reparte un recargo total entre las filas de un "plan" de cobro de Cuenta Corriente (cada fila = una deuda vieja distinta tocada por el mismo cobro), d… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function repartirRecargoEntrePlanDeudas(plan, montoAplicado, totalRecargo){
  if(!totalRecargo || montoAplicado<=0) return (plan||[]).map(()=>0);
  const out=[];
  let asignado=0;
  (plan||[]).forEach((f,i)=>{
    if(i===plan.length-1){
      out.push(Math.round((totalRecargo-asignado)*100)/100);
      return;
    }
    const share = Math.round((totalRecargo*(f.aplicar/montoAplicado))*100)/100;
    asignado = Math.round((asignado+share)*100)/100;
    out.push(share);
  });
  return out;
}
// Aplica/revierte los movimientos de una venta a las cuentas reales.
// Usa el monto NETO (después de comisión) cuando corresponde, y el monto
// BRUTO (con recargo) cuando corresponde. El pago directo a un tercero
// (cuentaId:null) queda naturalmente afuera de este movimiento — no mueve
// saldo propio, se resuelve aparte contra la deuda del proveedor (ver
// guardarVenta).
function aplicarPagosVenta(pagos){
  (pagos||[]).forEach(p=>{
    if(!p.cuentaId) return; // cta. cte. / pago directo a proveedor: no mueve ninguna cuenta propia
    moverSaldoCuentaPorId(p.cuentaId, montoAMoverPorPago(p), 1);
  });
}
// Antes, cuando el "pago" a revertir era el objeto sintético {formaPagoId:'combinado', monto, detalle:[...]} que arma aplicarDistribucionCobroVentaProvi… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function revertirUnPago(p){
  if(!p) return;
  if(p.formaPagoId==='combinado' && p.detalle && p.detalle.length){
    p.detalle.forEach(sub=>revertirUnPago(sub));
    return;
  }
  if(!p.cuentaId) return;
  moverSaldoCuentaPorId(p.cuentaId, montoAMoverPorPago(p), -1);
}
function revertirPagosVenta(pagos){
  (pagos||[]).forEach(p=>revertirUnPago(p));
}

// Reversión completa de una venta cobrada: cuentas propias (como siempre)
// + deuda de proveedor de cada pago directo a un tercero que la venta haya
// tenido, usando el detalle exacto guardado en aplicacionesProveedor.
// Fallback conservador: si un pago directo a tercero NO tiene
// aplicacionesProveedor guardado (venta de antes de esta corrección, o
// reconstruida por compatibilidad desde datos legacy), NO se toca ninguna
// deuda de proveedor — solo se avisa por consola — para no arriesgar
// restaurar saldo en una deuda que no corresponde.
function revertirPagosVentaCompleto(pagos, motivo){
  revertirPagosVenta(pagos);
  (pagos||[]).forEach(p=>{
    if(p.formaPagoId!=='pago_directo_tercero') return;
    if(p.aplicacionesProveedor && p.aplicacionesProveedor.length){
      revertirAplicacionesProveedorCompras(p.aplicacionesProveedor, motivo);
    } else {
      console.warn('No se pudo revertir automáticamente el pago directo a "'+(p.terceroDestino||'?')+'" por '+fmt(p.monto)+': no tiene detalle de aplicación guardado. Revisar manualmente la compra del proveedor si corresponde.');
    }
  });
}

// ══════════════════════════════════════════════════════════════════════
// ── db.cobrosCC: registro único por cobro de Cuenta Corriente ──
// Cuando un cobro se reparte entre varias deudas del cliente, el efecto
// financiero (movimiento de cuenta propia + reducción de deuda de
// proveedor) es UNO SOLO, no uno por cada deuda tocada. Este registro es
// el dueño de ese efecto; las filas de db.pagosCC que reparten el cobro
// entre las deudas del cliente solo lo REFERENCIAN por cobroId — nunca
// copian aplicacionesProveedor ni vuelven a aplicar el movimiento.
// ══════════════════════════════════════════════════════════════════════
function crearRegistroCobroCC(pago){
  if(!db.cobrosCC) db.cobrosCC=[];
  if(!db.next.cobroCC) db.next.cobroCC=1;
  const id='cobro_cc_'+(db.next.cobroCC++);
  db.cobrosCC.push({id, montoTotal:pago.monto, pago, revertido:false});
  return id;
}

// Revierte el efecto financiero de un cobro UNA SOLA VEZ, sin importar
// cuántas filas de db.pagosCC compartan el mismo cobroId ni cuántas veces
// se llame (idempotente vía el flag "revertido"). Si se elimina/anula una
// sola fila de un cobro repartido en varias deudas, esto deshace el
// movimiento de cuenta y la deuda de proveedor del cobro completo — el
// importe de las demás deudas del cliente que ese cobro haya afectado se
// restaura aparte, por fila, en el lugar donde se llama a esta función.
function revertirCobroCC(cobroId, motivo){
  if(!cobroId || !db.cobrosCC) return;
  const cobro=db.cobrosCC.find(c=>c.id===cobroId);
  if(!cobro || cobro.revertido) return;
  revertirPagosVenta([cobro.pago]);
  if(cobro.pago.formaPagoId==='pago_directo_tercero'){
    if(cobro.pago.aplicacionesProveedor && cobro.pago.aplicacionesProveedor.length){
      revertirAplicacionesProveedorCompras(cobro.pago.aplicacionesProveedor, motivo);
    } else {
      console.warn('No se pudo revertir automáticamente el pago directo a "'+(cobro.pago.terceroDestino||'?')+'" del cobro '+cobroId+': no tiene detalle de aplicación guardado.');
    }
  }
  cobro.revertido=true;
  // Rastro de auditoría del cobro: por qué se revirtió y cuándo, para
  // poder reconstruir el historial de un cobro agrupado más adelante.
  cobro.motivoReversion = motivo || null;
  cobro.fechaReversion = isoHoy();
}

// ── ATOMICIDAD ──
// Ejecuta una mutación compuesta (saldos + deudas cliente + deudas
// proveedor + historial) tomando una foto de db ANTES de tocar nada. Si
// algo dentro de accion() lanza una excepción, se restaura esa foto
// completa — no queda nada aplicado a medias — y se avisa a la persona.
// Devuelve true si se aplicó, false si se revirtió por error.
function ejecutarConReversionSiFalla(accion){
  const snapshot=JSON.stringify(db);
  try{
    accion();
    return true;
  }catch(e){
    db=JSON.parse(snapshot);
    console.error('Operación revertida por error, no se aplicó ningún cambio:', e);
    alert('Hubo un error al procesar el cobro. No se aplicó ningún cambio.');
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════
// ETAPA 1 (PRUEBA) — Reparto del cobro combinado (venta actual + deuda
// anterior) entre ambos conceptos.
//
// Punto 1 de la autorización de Luli: "antes de calcular [el recargo], el
// sistema debe identificar qué importe de tarjeta de crédito se asigna a
// la venta actual y qué importe se asigna a la deuda anterior". Por eso
// esta función corre ANTES de calcular ningún recargo: recibe las filas
// de forma de pago YA LEÍDAS del formulario (leerFormasPagoVenta, sobre
// el total COMBINADO = totalVenta + montoDeudaAsignado, con el % de
// recargo tal como lo tecleó la usuaria en cada fila, pero sin calcular
// aún el recargo en pesos) y las separa en dos listas de filas: filasVenta
// (hasta cubrir totalVenta) y filasDeuda (el resto, hasta montoDeudaAsignado).
//
// Regla de reparto, simple y determinística: se recorren las filas en el
// orden en que la usuaria las cargó (primero la principal, después cada
// combinada) y cada una se "vacía" primero en la venta hasta llenarla;
// lo que sobra de esa fila (si la fila alcanza y sobra) pasa a la deuda.
// Ninguna fila se cuenta dos veces ni queda sin asignar.
//
// Es PURA: no toca document ni db, no calcula recargo (eso lo hace
// después construirPagosDesdeSeleccionVenta, UNA VEZ por cada sub-fila
// resultante — ver nota de redondeo en el informe de pruebas) y no mueve
// ningún saldo. Devuelve {filasVenta, filasDeuda}, cada una lista para
// pasar a construirPagosDesdeSeleccionVenta(..., canal).
function calcularDistribucionCobroVenta(totalVenta, montoDeudaAsignado, filasPago){
  let restanteVenta = Math.round((totalVenta||0)*100)/100;
  // tope defensivo: nunca se asigna a la deuda más de lo que efectivamente se le asignó (montoDeudaAsignado) (historial no publicado: 15-cuentas-y-formas-de-pago.md)
  let restanteDeuda = Math.round((montoDeudaAsignado||0)*100)/100;
  const filasVenta=[], filasDeuda=[];
  (filasPago||[]).forEach(f=>{
    const monto = Math.round((f.monto||0)*100)/100;
    if(monto<=0) return;
    const aVenta = Math.max(0, Math.min(monto, restanteVenta));
    const sobra = Math.round((monto-aVenta)*100)/100;
    const aDeuda = Math.max(0, Math.min(sobra, restanteDeuda));
    restanteVenta = Math.round((restanteVenta-aVenta)*100)/100;
    restanteDeuda = Math.round((restanteDeuda-aDeuda)*100)/100;
    if(aVenta>0) filasVenta.push(Object.assign({}, f, {monto:aVenta}));
    if(aDeuda>0) filasDeuda.push(Object.assign({}, f, {monto:aDeuda}));
  });
  return {filasVenta, filasDeuda};
}

// ETAPA 1 (PRUEBA) — Aplica la porción del cobro combinado que corresponde
// a la DEUDA ANTERIOR (ya separada por calcularDistribucionCobroVenta y ya
// convertida en pagos reales por construirPagosDesdeSeleccionVenta, con su
// recargo de tarjeta de crédito ya calculado si corresponde).
//
// Punto 3 de la autorización: esto es explícitamente PROVISIONAL y vive
// SOLO en el archivo de prueba — no es la solución definitiva de
// atomicidad (Etapa 2, no autorizada todavía). Igual que la función que
// reemplaza en este flujo (ejecutarPagoDeudaCliente, que queda intacta y
// se sigue usando para el pago de deuda "suelto", sin venta nueva, desde
// Cuenta Corriente), esto muta db EN MEMORIA dentro de
// ejecutarConReversionSiFalla (rollback local si algo tira excepción) y
// persiste con guardarDB() — el mismo camino, con el mismo límite
// conocido: si guardarDB() falla en la escritura a Firestore por un
// problema de red, falla en silencio (ver informe) y la escritura local
// ya aplicada NO se revierte. Documentado, no resuelto — queda para la
// Etapa 2.
//
// A diferencia de ejecutarPagoDeudaCliente, NO vuelve a leer una forma de
// pago propia de la deuda: usa los MISMOS pagos (pagosDeuda) que ya salieron
// de las filas combinadas de la venta — así la plata nunca se mueve dos
// veces (una vez por la venta, otra por la deuda) ni se pierde el recargo
// de tarjeta ya calculado en esa porción.
function aplicarDistribucionCobroVentaProvisional(deudaAnteriorInfo, pagosDeuda, canalPago, fechaPago, ventaCombinadaId){
  const {didRaw, clienteId} = deudaAnteriorInfo;
  const montoIngresado = Math.round(pagosDeuda.reduce((a,p)=>a+p.monto,0)*100)/100;
  if(!didRaw) return {ok:false, mensaje:'Seleccioná una deuda.'};
  if(montoIngresado<=0) return {ok:false, mensaje:'No hay ningún monto asignado a la deuda anterior.'};

  // 1) Plan — qué deudas se tocan y por cuánto (misma lógica que
  //    ejecutarPagoDeudaCliente, sin duplicar código: una sola fuente de
  //    verdad para "cómo se reparte un monto entre deudas del cliente").
  let plan=[], restanteSinAsignar=0, restanteSobrante=0;
  if(didRaw==='total'){
    const deudas=(db.cuentaCorriente||[]).filter(d=>d.clienteId===clienteId&&d.estado!=='pagado').sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));
    let restante=montoIngresado;
    deudas.forEach(deuda=>{
      if(restante<=0) return;
      const pendiente=pendienteRealDeCuenta(deuda);
      const aplicar=Math.min(pendiente, restante);
      if(aplicar<=0) return;
      plan.push({deudaId:deuda.id, clienteId, aplicar});
      restante-=aplicar;
    });
    restanteSinAsignar=restante;
  } else {
    const did=+didRaw;
    const deuda=(db.cuentaCorriente||[]).find(d=>d.id===did);
    if(!deuda) return {ok:false, mensaje:'No se encontró esa deuda.'};
    const pendiente=pendienteRealDeCuenta(deuda);
    const aplicar=Math.min(montoIngresado, pendiente);
    plan.push({deudaId:did, clienteId:deuda.clienteId, aplicar});
    restanteSobrante=montoIngresado-aplicar;
  }
  const montoAplicado=plan.reduce((a,f)=>a+f.aplicar,0);
  if(montoAplicado<=0) return {ok:false, mensaje:'No hay ninguna deuda pendiente para aplicar este pago.'};

  const medioPago = pagosDeuda.length===1 ? medioLegacyDesdePago(pagosDeuda[0]) : 'Combinado';
  // Recargo TOTAL que venía incluido en esta porción de deuda (ya calculado por construirPagosDesdeSeleccionVenta sobre filasDeuda, antes de llegar acá —… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
  const totalRecargoDeuda = Math.round(pagosDeuda.reduce((a,p)=>a+(p.recargo?p.recargo.montoRecargo:0),0)*100)/100;
  const recargoPorFila = repartirRecargoEntrePlanDeudas(plan, montoAplicado, totalRecargoDeuda);
  let msgPago='Pago registrado — aparece en el cierre de caja';
  const ok = ejecutarConReversionSiFalla(function(){
    // 2) Mover las cuentas reales por la porción exacta asignada a la
    //    deuda — mismo motor (aplicarPagosVenta/montoAMoverPorPago) que
    //    usa la venta, así comisión/recargo se tratan idéntico en los dos
    //    lados del reparto.
    aplicarPagosVenta(pagosDeuda);
    pagosDeuda.filter(p=>p.formaPagoId==='pago_directo_tercero' && p.terceroDestino).forEach(p=>{
      const r=distribuirPagoProveedorFIFOCompras(p.terceroDestino, p.monto, fechaPago, 'Deuda anterior cobrada junto a una venta — pagó directo al proveedor');
      p.aplicacionesProveedor=r.aplicaciones;
      if(r.aplicado>0){
        if(!db.gastos) db.gastos=[];
        if(!db.next.gasto) db.next.gasto=1;
        db.gastos.push({id:db.next.gasto++, fecha:fechaPago, cat:'Compra a proveedor', canal:'general',
          desc:'Pago directo a '+p.terceroDestino+' (cliente) — deuda anterior + venta', monto:r.aplicado,
          pago:'Pago directo a proveedor', proveedor:p.terceroDestino, hora:hora(), desdeCaja:false, esPagoDeuda:true, compraId:r.comprasTocadas[0]||null});
        msgPago+=' — '+fmt(r.aplicado)+' descontado de la deuda con '+p.terceroDestino;
      }
    });
    // 3) Un solo registro de cobro (igual que ejecutarPagoDeudaCliente),
    //    con el conjunto completo de pagos de la deuda — si se reparte en
    //    varias filas, viajan todas juntas en un solo cobroId.
    if(!db.cobrosCC) db.cobrosCC=[];
    if(!db.next.cobroCC) db.next.cobroCC=1;
    const cobroId='cobro_cc_'+(db.next.cobroCC++);
    // ventaCombinadaId: SOLO para que un comprobante pueda encontrar después "qué deuda anterior se cobró junto con esta venta" (ver obtenerCobroDeudaAnteri… (historial no publicado: 15-cuentas-y-formas-de-pago.md)
    db.cobrosCC.push({id:cobroId, montoTotal:montoAplicado, montoRecargoTotal:totalRecargoDeuda,
      ventaCombinadaId: ventaCombinadaId||null,
      pago:(pagosDeuda.length===1?pagosDeuda[0]:{formaPagoId:'combinado', monto:montoAplicado, detalle:pagosDeuda}), revertido:false});
    plan.forEach((f,idxPlan)=>{
      const deuda=(db.cuentaCorriente||[]).find(d=>d.id===f.deudaId);
      if(!deuda) throw new Error('Deuda #'+f.deudaId+' no encontrada durante la ejecución.');
      deuda.pagado=Math.min(deuda.pagado+f.aplicar, deuda.monto);
      deuda.estado=deuda.pagado>=deuda.monto?'pagado':(deuda.pagado>0?'parcial':'pendiente');
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.next.pcc) db.next.pcc=1;
      // montoRecargo: la porción de recargo (prorrateada, ver repartirRecargoEntrePlanDeudas) que corresponde a ESTA fila (historial no publicado: 15-cuentas-y-formas-de-pago.md)
      db.pagosCC.push({id:db.next.pcc++, cobroId, deudaId:f.deudaId, clienteId:f.clienteId, fecha:fechaPago, hora:hora(), monto:f.aplicar, montoRecargo:recargoPorFila[idxPlan]||0, medio:medioPago, canal:canalPago, obs:'Cobrada junto con una venta nueva'});
      if(deuda.ventaId){
        const ventaDeLaDeuda=db.ventas.find(x=>x.id===deuda.ventaId);
        if(ventaDeLaDeuda && ventaDeLaDeuda.estado!=='anulada'){
          const pagadoRealVenta=db.pagosCC.filter(p=>p.ventaId===ventaDeLaDeuda.id||p.deudaId===deuda.id).reduce((a,p)=>a+p.monto,0);
          ventaDeLaDeuda.estado = pagadoRealVenta>=ventaDeLaDeuda.total-0.01 ? 'cobrada' : 'pendiente';
        }
      }
    });
    if(didRaw==='total' && restanteSinAsignar>0.01){
      msgPago='Se aplicaron '+fmt(montoAplicado)+' a la deuda — '+fmt(restanteSinAsignar)+' de más no se pudo asignar (superaba lo que debía)';
    } else if(didRaw!=='total' && restanteSobrante>0.01){
      msgPago='Se aplicaron '+fmt(montoAplicado)+' — el resto ('+fmt(restanteSobrante)+') superaba esa deuda y no se aplicó';
    }
  });
  if(!ok) return {ok:false, mensaje:'No se pudo registrar el pago de la deuda anterior (no se aplicó nada de esa porción — la venta, si ya se había creado, queda igual).'};
  return {ok:true, mensaje:msgPago, montoAplicado, montoRecargoAplicado:totalRecargoDeuda};
}

// Reconstruye "temporalmente" venta.pagos para una venta VIEJA que todavía
// no lo tiene (usando las funciones de normalización de la Etapa 0), para
// poder revertir su saldo con el mismo motor que las ventas nuevas. No se
// guarda nada hasta que la venta se vuelve a guardar (edición).
function reconstruirPagosLegacy(v){
  if(v.pagoDividido && v.pagoDividido.length) return construirPagosDesdeFormularioVenta(v.pagoDividido, v.canal);
  if(v.pago) return construirPagosDesdeFormularioVenta([{medio:v.pago, monto:v.total}], v.canal);
  return [];
}

// Convierte un pago nuevo al string "medio" que entendía el sistema viejo.
function medioLegacyDesdePago(p){
  if(p.formaPagoId==='pago_directo_tercero') return p.terceroDestino || '';
  if(p.formaPagoId==='efectivo') return 'Efectivo';
  if(p.formaPagoId==='tarjeta_debito') return 'Tarjeta';
  if(p.formaPagoId==='tarjeta_credito') return 'Tarjeta de crédito'; // ETAPA 1 (PRUEBA)
  if(p.cuentaId && CUENTA_ID_A_STRING_LEGACY[p.cuentaId]) return CUENTA_ID_A_STRING_LEGACY[p.cuentaId];
  if(p.cuentaId){
    const c=(db.cuentas||[]).find(x=>x.id===p.cuentaId);
    if(c) return c.nombre; // cuenta nueva sin string legacy conocido: se usa el nombre tal cual
  }
  return 'Efectivo';
}

// Fuente única de verdad del dinero REAL cobrado por una venta al momento de crearla (historial no publicado: 15-cuentas-y-formas-de-pago.md)
function efectivoDeVenta(v){
  let t=0;
  (v.pagos||[]).forEach(p=>{ if(medioLegacyDesdePago(p)==='Efectivo') t+=montoAMoverPorPago(p); });
  return Math.round(t*100)/100;
}
function digitalDeVenta(v){
  let t=0;
  (v.pagos||[]).forEach(p=>{ if(medioLegacyDesdePago(p)!=='Efectivo') t+=montoAMoverPorPago(p); });
  return Math.round(t*100)/100;
}

// Deriva "pago"/"pagoDividido" (campos viejos) A PARTIR de venta.pagos.
// Nadie más debe escribir esos dos campos directamente para ventas nuevas.
function generarCamposLegacyDesdePagos(pagos){
  if(!pagos || !pagos.length) return {pago:'', pagoDividido:null};
  const pagoDividido = pagos.length>1
    ? pagos.map(p=>({medio: medioLegacyDesdePago(p), monto: p.comision?p.comision.montoNeto:p.monto}))
    : null;
  return {pago: medioLegacyDesdePago(pagos[0]), pagoDividido};
}

function moverSaldoCuenta(formaPago, monto, signo, canal){
  if(!monto) return;
  let cuenta;
  if(formaPago==='Efectivo'){
    if(canal==='local') cuenta='Efectivo Local';
    else if(canal==='envios') cuenta='Efectivo Envíos';
    else return; // gasto sin canal claro (general/personal) — no tocamos el efectivo para no adivinar de qué caja salió
  } else {
    cuenta = PAGO_A_CUENTA[formaPago];
  }
  if(!cuenta) return;
  if(!db.saldosCuentas) db.saldosCuentas={};
  if(db.saldosCuentas[cuenta]===undefined) db.saldosCuentas[cuenta]=0;
  db.saldosCuentas[cuenta] = Math.round((db.saldosCuentas[cuenta] + signo*monto)*100)/100;
}

