// LR Descartables — usuarios y billetes
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── SISTEMA DE USUARIOS ──
const PERFILES = {
  local: {
    nombre: 'Local',
    icon: '🏪',
    nav: ['inicio','envios','stock','cajalocal','clientes','presupuestos','encargos','pendientes','config'],
    pass: null
  },
  admin: {
    nombre: 'Administrativo',
    icon: '🔐',
    // Administrativo = espacio principal: incluye todas las secciones del Local (inicio, envios, stock, cajalocal, clientes, presupuestos, encargos) + las p… (historial no publicado: 13-usuarios-y-billetes.md)
    nav: ['inicio','ventas','cajalocal','envios','stock','clientes','presupuestos','encargos','pendientes','gastos','finanzas','facturas','config'],
    pass: null
  }
};

let usuarioActual = null;

function mostrarLoginAdmin(){
  // Si no hay contraseña, entrar directo
  if(!PERFILES.admin.pass){
    entrarConPerfil('admin');
    return;
  }
  const form = document.getElementById('login-admin-form');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
  if(form.style.display === 'block') document.getElementById('admin-pass').focus();
}

function loginAdmin(){
  const pass = document.getElementById('admin-pass').value;
  const err = document.getElementById('login-error');
  if(pass === PERFILES.admin.pass){
    err.style.display = 'none';
    entrarConPerfil('admin');
  } else {
    err.style.display = 'block';
    document.getElementById('admin-pass').value = '';
    document.getElementById('admin-pass').focus();
  }
}

function loginPerfil(perfil){
  entrarConPerfil(perfil);
}

function entrarConPerfil(perfil){
  usuarioActual = perfil;
  const p = PERFILES[perfil];
  
  // Actualizar badge
  document.getElementById('usuario-icon').textContent = p.icon;
  document.getElementById('usuario-nombre').textContent = p.nombre;
  
  // Ocultar login
  document.getElementById('login-screen').style.display = 'none';
  
  // Configurar nav según perfil
  configurarNav(perfil);

  // Tab Cuenta Corriente (dentro de Clientes): Local nunca tuvo acceso a
  // Cuenta Corriente por separado (no está en PERFILES.local.nav), así
  // que al unificar Clientes+CtaCte en una sola sección con tabs hay que
  // seguir ocultándosela explícitamente — si no, Local ganaría acceso a
  // cobros/deudas que antes no tenía, aunque nunca haya sido la intención.
  const tabCC = document.getElementById('tab-cli-cuentacorriente');
  if(tabCC) tabCC.style.display = perfil==='admin' ? '' : 'none';
  
  // Ir a la primera sección del perfil (antes era nav('inicio') fijo;
  // ahora usa la propia lista del perfil, para que Administrativo no
  // aterrice en una pantalla sin botón visible para volver a ella)
  nav(p.nav[0]);
  updateInicio();
}

function configurarNav(perfil){
  const p = PERFILES[perfil];
  const navBtns = document.querySelectorAll('.nav button');
  navBtns.forEach(btn => {
    const onclick = btn.getAttribute('onclick') || '';
    // Extraer el id de la sección
    const m = onclick.match(/nav\('([^']+)'\)/);
    if(!m) return;
    const secId = m[1];
    // Config siempre oculto para no-admin
    if(secId === 'config' && perfil !== 'admin'){ btn.style.display='none'; return; }
    // Mostrar/ocultar según perfil
    const visible = p.nav.includes(secId);
    btn.style.display = visible ? '' : 'none';
  });
  
}

function cerrarSesion(){
  if(!confirm('¿Cerrar sesión?')) return;
  usuarioActual = null;
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('login-admin-form').style.display = 'none';
  document.getElementById('admin-pass').value = '';
  document.getElementById('login-error').style.display = 'none';
  // Restaurar nav completo
  document.querySelectorAll('.nav button').forEach(b => b.style.display = '');
}

// Mostrar login al cargar
window.addEventListener('load', function(){
  document.getElementById('login-screen').style.display = 'flex';
});

// Aviso al cerrar/recargar la página si hay cambios sin guardar en Cuentas y cobros
window.addEventListener('beforeunload', function(e){
  if(cfgCuentasDirty){
    e.preventDefault();
    e.returnValue='';
  }
});


// ── CALCULADORA DE BILLETES ──
const BILLETES = [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10];

function initBilletes(canal){
  const tbody = document.getElementById('billetes-'+canal+'-body');
  if(!tbody) return;
  tbody.innerHTML = BILLETES.map(b => `
    <tr>
      <td style="font-weight:500;font-family:'DM Mono',monospace">$${b.toLocaleString('es-AR')}</td>
      <td><input type="number" min="0" value="0" class="billete-input" data-valor="${b}" data-canal="${canal}" oninput="calcBilletes('${canal}')" style="width:80px;text-align:center"></td>
      <td class="subtotal billete-sub-${b}-${canal}">$0</td>
    </tr>
  `).join('');
}

function calcBilletes(canal){
  let total = 0;
  document.querySelectorAll('.billete-input[data-canal="'+canal+'"]').forEach(inp => {
    const valor = +inp.dataset.valor;
    const cant = +inp.value || 0;
    const sub = cant * valor;
    total += sub;
    const subEl = document.querySelector('.billete-sub-'+valor+'-'+canal);
    if(subEl) subEl.textContent = fmt(sub);
  });
  const totalEl = document.getElementById('billetes-'+canal+'-total');
  if(totalEl) totalEl.textContent = fmt(total);
  return total;
}

function getTotalBilletes(canal){
  return calcBilletes(canal);
}

function resetBilletes(canal){
  document.querySelectorAll('.billete-input[data-canal="'+canal+'"]').forEach(inp => {
    inp.value = 0;
  });
  calcBilletes(canal);
}

// Limpieza (aprobada): renderCierreDetallado se eliminó de acá — leía
// #cierre-efectivo/#cierre-cuentas/#cierre-total-dia, IDs que no existen
// en ningún HTML del archivo. Solo la llamaban setTabCaja (ya eliminada
// arriba) y setTabAcumulada (sin llamadores propios, ver más abajo) —
// ningún botón real la disparaba.

// "Efectivo Caja General" ya es una cuenta real de db.cuentas (id:'caja_general'), así que sale sola de filasEfectivo como cualquier otra — se retira la… (historial no publicado: 13-usuarios-y-billetes.md)
function renderSaldosCuentasCaja(){
  const cont = document.getElementById('saldos-cuentas-caja-content');
  if(!cont) return;
  inicializarSaldosCuentas();
  const fmt2 = n=>'$'+Math.round(n).toLocaleString('es-AR');

  const cuentasActivas = (db.cuentas||[]).filter(c=>c.activa);
  const filasDe = lista => lista.map(c=>{
    const clave = obtenerClaveSaldoParaCuenta(c.id);
    return {id:c.id, nombre:c.nombre, clave, monto: clave ? (db.saldosCuentas[clave]||0) : 0};
  });
  const filasEfectivo = filasDe(cuentasActivas.filter(c=>c.tipo==='efectivo'));
  const filasBanco = filasDe(cuentasActivas.filter(c=>c.tipo!=='efectivo'));

  const efTotal = filasEfectivo.reduce((a,f)=>a+f.monto,0);
  const totalCuentas = filasBanco.reduce((a,f)=>a+f.monto,0);
  const totalGeneral = efTotal+totalCuentas;

  // Cuentas descontinuadas (activa:false) que todavía tienen saldo: no
  // se migran ni se ocultan a ciegas, quedan visibles acá hasta que se
  // decida qué hacer con esa plata.
  const filasDiscontinuadas = filasDe((db.cuentas||[]).filter(c=>!c.activa))
    .filter(f=>Math.round((f.monto||0)*100)!==0);

  const filaHTML = (f, inputWidth) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;gap:8px">
          <span>${f.nombre}</span>
          <input type="number" value="${f.monto}" style="width:${inputWidth}px;height:30px;text-align:right;font-family:'DM Mono',monospace;font-size:13px;border:1px solid var(--border2);border-radius:6px;padding:0 8px" onchange="guardarSaldoCuenta('${(f.clave||'').replace(/'/g,"\\'")}', this.value); renderSaldosCuentasCaja();">
        </div>`;

  cont.innerHTML = `
  <div style="background:linear-gradient(135deg,#1D9E75,#15805e);color:#fff;border-radius:14px;padding:22px 24px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
    <div>
      <div style="font-size:12px;opacity:.85;text-transform:uppercase;letter-spacing:.5px;font-weight:600">💰 Total líquido (efectivo + cuentas)</div>
      <div style="font-size:34px;font-weight:700;font-family:'DM Mono',monospace">${fmt2(totalGeneral)}</div>
    </div>
    <div style="display:flex;gap:18px;font-size:13px">
      <div><div style="opacity:.8">Efectivo</div><div style="font-weight:700;font-size:16px">${fmt2(efTotal)}</div></div>
      <div><div style="opacity:.8">Cuentas</div><div style="font-weight:700;font-size:16px">${fmt2(totalCuentas)}</div></div>
    </div>
  </div>
  <div class="grid2" style="gap:16px">
    <div class="card">
      <h3>💵 Efectivo</h3>
      ${filasEfectivo.map(f=>filaHTML(f,120)).join('')}
      <div style="display:flex;justify-content:space-between;padding:9px 0 0;font-size:14px;font-weight:700">
        <span>Total efectivo</span><span style="color:var(--local)">${fmt2(efTotal)}</span>
      </div>
    </div>
    <div class="card">
      <h3>🏦 Cuentas / bancos</h3>
      <div>
        ${filasBanco.map(f=>filaHTML(f,110)).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;padding:9px 0 0;font-size:14px;font-weight:700">
        <span>Total en cuentas</span><span style="color:var(--envios)">${fmt2(totalCuentas)}</span>
      </div>
    </div>
  </div>
  ${filasDiscontinuadas.length ? `
  <div class="card" style="margin-top:16px;border:1px solid var(--yellow-text)">
    <h3>⚠️ Cuentas descontinuadas con saldo pendiente</h3>
    <div style="font-size:11px;color:var(--text3);margin-bottom:8px">Ya no reciben movimientos nuevos, pero todavía tienen plata cargada. No se migró ni se tocó — queda acá hasta que decidas qué hacer con ella.</div>
    ${filasDiscontinuadas.map(f=>filaHTML(f,120)).join('')}
  </div>` : ''}`;
}

// Override guardarPago para que sume a caja
const _origGuardarPago = guardarPago;
// Motor único de pago de deuda de Cta (historial no publicado: 13-usuarios-y-billetes.md)
function ejecutarPagoDeudaCliente(opts){
  const {didRaw, clienteId, montoIngresado, tipoPago, cuentaOProveedor, canalPago, fechaPago, obsPago} = opts;
  // soloMarcar: el cobro baja la deuda pero no pasa por la caja (canal 'fuera_de_caja') ni mueve ninguna cuenta (historial no publicado: 13-usuarios-y-billetes.md)
  const soloMarcar = !!opts.soloMarcar && tipoPago!=='pago_directo_tercero';
  if(!didRaw) return {ok:false, mensaje:'Seleccioná una deuda.'};
  if(!montoIngresado) return {ok:false, mensaje:'Ingresá un monto.'};
  if(tipoPago==='pago_directo_tercero' && !cuentaOProveedor) return {ok:false, mensaje:'Elegí a qué proveedor le pagó.'};
  const medioPago = medioLegacyDesdePago(filaSeleccionAPago(tipoPago, cuentaOProveedor, montoIngresado));

  // 1) Armar el PLAN sin mutar nada todavía: qué deudas se tocan y por cuánto.
  let plan=[];
  let restanteSinAsignar, restanteSobrante;
  const esLote = String(didRaw).indexOf('ids:')===0; // v154: cobro de varias ventas elegidas (lista de deudas)
  const idsLote = esLote ? String(didRaw).slice(4).split(',').map(Number) : null;
  if(didRaw==='total' || esLote){
    const deudas = db.cuentaCorriente.filter(d=>d.clienteId===clienteId&&d.estado!=='pagado'&&!d.anulada&&(!esLote||idsLote.indexOf(d.id)!==-1)).sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'')||a.id-b.id);
    let restante = montoIngresado;
    deudas.forEach(deuda=>{
      if(restante<=0) return;
      const pendiente = pendienteRealDeCuenta(deuda); // v109 — antes: deuda.monto - deuda.pagado
      const aplicar = Math.min(pendiente, restante);
      if(aplicar<=0) return;
      plan.push({deudaId:deuda.id, clienteId, aplicar});
      restante -= aplicar;
    });
    restanteSinAsignar = restante;
  } else {
    const did = +didRaw;
    const deuda = db.cuentaCorriente.find(d=>d.id===did);
    if(!deuda) return {ok:false, mensaje:'No se encontró esa deuda.'};
    const pendiente = pendienteRealDeCuenta(deuda); // v109 — antes: deuda.monto - deuda.pagado
    const aplicar = Math.min(montoIngresado, pendiente);
    plan.push({deudaId:did, clienteId:deuda.clienteId, aplicar});
    restanteSobrante = montoIngresado - aplicar;
  }
  const montoAplicado = plan.reduce((a,f)=>a+f.aplicar,0);
  if(montoAplicado<=0) return {ok:false, mensaje:'No hay ninguna deuda pendiente para aplicar este pago.'};

  // 2) Ejecutar TODO el efecto financiero como una sola unidad atómica —
  // un único registro en db.cobrosCC es dueño del movimiento de cuenta y
  // de la reducción de deuda de proveedor; las filas de db.pagosCC solo
  // referencian ese cobro por cobroId y reparten el importe entre las
  // deudas del cliente.
  let msgPago = soloMarcar ? 'Pago registrado como pagado (no pasa por la caja ni mueve cuentas)' : 'Pago registrado — aparece en el cierre de caja';
  const ok = ejecutarConReversionSiFalla(function(){
    const pagoCobro = construirPagosDesdeSeleccionVenta([filaSeleccionAPago(tipoPago, cuentaOProveedor, montoAplicado)], canalPago)[0];
    if(soloMarcar){ pagoCobro.cuentaId=null; delete pagoCobro.recargo; pagoCobro.comision=null; pagoCobro.soloMarcado=true; } // v136: sin cuenta => ni se aplica ni se revierte movimiento de saldo
    // Igual que en aplicarDistribucionCobroVentaProvisional: si este pago es tarjeta_credito, pagoCobro.recargo ya viene calculado (con el % default de Conf… (historial no publicado: 13-usuarios-y-billetes.md)
    const totalRecargoPago = pagoCobro.recargo ? pagoCobro.recargo.montoRecargo : 0;
    const recargoPorFilaCC = repartirRecargoEntrePlanDeudas(plan, montoAplicado, totalRecargoPago);
    if(pagoCobro.formaPagoId==='pago_directo_tercero'){
      const r=distribuirPagoProveedorFIFOCompras(cuentaOProveedor, montoAplicado, fechaPago, 'Cobrado directo por el cliente — cta. cte.');
      pagoCobro.aplicacionesProveedor = r.aplicaciones;
      if(r.aplicado>0){
        if(!db.gastos) db.gastos=[];
        if(!db.next.gasto) db.next.gasto=1;
        db.gastos.push({
          id:db.next.gasto++,
          fecha:fechaPago, cat:'Compra a proveedor', canal:'general',
          desc:'Pago directo a '+cuentaOProveedor+' (cliente) — cta. cte.',
          monto:r.aplicado, pago:'Pago directo a proveedor', proveedor:cuentaOProveedor,
          hora:hora(), desdeCaja:false, esPagoDeuda:true, compraId:r.comprasTocadas[0]||null
        });
        msgPago+=' — '+fmt(r.aplicado)+' descontado de la deuda con '+cuentaOProveedor;
      }
    } else {
      aplicarPagosVenta([pagoCobro]);
    }
    const cobroId = crearRegistroCobroCC(pagoCobro);
    // montoRecargoTotal sobre el registro de cobro, mismo criterio que aplicarDistribucionCobroVentaProvisional (no existía este campo antes de Etapa 1, por… (historial no publicado: 13-usuarios-y-billetes.md)
    const cobroCCRecienCreado = (db.cobrosCC||[]).find(c=>c.id===cobroId);
    if(cobroCCRecienCreado) cobroCCRecienCreado.montoRecargoTotal = totalRecargoPago;
    plan.forEach((f,idxPlanCC)=>{
      const deuda=db.cuentaCorriente.find(d=>d.id===f.deudaId);
      if(!deuda) throw new Error('Deuda #'+f.deudaId+' no encontrada durante la ejecución.');
      deuda.pagado = Math.min(deuda.pagado+f.aplicar, deuda.monto);
      deuda.estado = deuda.pagado>=deuda.monto?'pagado':(deuda.pagado>0?'parcial':'pendiente');
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.next.pcc) db.next.pcc=1;
      db.pagosCC.push({id:db.next.pcc++,cobroId,deudaId:f.deudaId,clienteId:f.clienteId,fecha:fechaPago,hora:hora(),monto:f.aplicar,montoRecargo:recargoPorFilaCC[idxPlanCC]||0,medio:medioPago,canal:(soloMarcar?'fuera_de_caja':canalPago),obs:obsPago});
      // Esta función paga deudas de Cuenta Corriente, pero nunca actualizaba venta.estado cuando esa deuda correspondía a una venta puntual: el pago quedaba b… (historial no publicado: 13-usuarios-y-billetes.md)
      if(deuda.ventaId){
        const ventaDeLaDeuda=db.ventas.find(x=>x.id===deuda.ventaId);
        if(ventaDeLaDeuda && ventaDeLaDeuda.estado!=='anulada'){
          const pagadoRealVenta=db.pagosCC.filter(p=>p.ventaId===ventaDeLaDeuda.id||p.deudaId===deuda.id).reduce((a,p)=>a+p.monto,0);
          ventaDeLaDeuda.estado = pagadoRealVenta>=ventaDeLaDeuda.total-0.01 ? 'cobrada' : 'pendiente';
        }
      }
    });
    if((didRaw==='total'||esLote) && restanteSinAsignar>0.01){
      msgPago = 'Se aplicaron '+fmt(montoAplicado)+' a la deuda — '+fmt(restanteSinAsignar)+' de más no se pudo asignar (superaba lo que debía)';
    } else if(didRaw!=='total' && !esLote){
      if(restanteSobrante>0.01){
        msgPago = 'Se aplicaron '+fmt(montoAplicado)+' — el resto ('+fmt(restanteSobrante)+') superaba esa deuda y no se aplicó';
      }
    }
  });
  if(!ok) return {ok:false, mensaje:'No se pudo registrar el pago (no se aplicó nada).'};
  return {ok:true, mensaje:msgPago, montoAplicado};
}
// GUARDADO SEGURO DE COBROS DE DEUDA (historial no publicado: 13-usuarios-y-billetes.md)
let _ccOperacionEnCurso=false;
async function pagoDeudaClienteAtomico(opts, nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    // Ventas que podría tocar el cobro (su estado pasa a 'cobrada'): las nuevas viven en su propia colección.
    const cc=datos.cuentaCorriente||[];
    let cand=[];
    if(opts.didRaw==='total') cand=cc.filter(function(d){return d.clienteId===opts.clienteId&&d.estado!=='pagado'&&!d.anulada&&d.ventaId!=null;}).map(function(d){return d.ventaId;});
    else if(String(opts.didRaw).indexOf('ids:')===0){ const idsL=String(opts.didRaw).slice(4).split(',').map(Number); cand=cc.filter(function(d){return idsL.indexOf(d.id)!==-1&&d.ventaId!=null;}).map(function(d){return d.ventaId;}); }
    else { const d=cc.find(function(x){return x.id===+opts.didRaw;}); if(d&&d.ventaId!=null) cand=[d.ventaId]; }
    const histIds=new Set((datos.ventas||[]).map(function(v){return v.id;}));
    const extras={};
    const uniq=Array.from(new Set(cand));
    for(let i=0;i<uniq.length;i++){
      if(histIds.has(uniq[i])) continue;
      const dv=await transaction.get(FS_VENTAS_NUEVAS.doc(String(uniq[i])));
      if(dv.exists) extras[uniq[i]]=dv.data();
    }
    const base=JSON.parse(JSON.stringify(datos));
    base.ventas=(base.ventas||[]).concat(Object.keys(extras).map(function(k){return JSON.parse(JSON.stringify(extras[k]));}));
    let rr=null;
    const r=ejecutarSobreSnapshotServidor(base,function(){ rr=ejecutarPagoDeudaCliente(opts); return rr; });
    if(!rr || !rr.ok){ const e=new Error((rr&&rr.mensaje)||'No se pudo registrar el pago (no se aplicó nada).'); e.code='pago-rechazado'; throw e; }
    const ventasDespues=r.datos.ventas||[];
    const estadosNuevos={};
    Object.keys(extras).forEach(function(k){
      const vd=ventasDespues.find(function(x){return x.id===Number(k);});
      if(vd && vd.estado!==extras[k].estado) estadosNuevos[k]=vd.estado;
    });
    r.datos.ventas=ventasDespues.filter(function(x){return !Object.prototype.hasOwnProperty.call(extras,String(x.id));});
    const dif=calcularCamposModificados(datos,r.datos);
    transaction.update(FS_DOC,Object.assign({},dif.payload,{_lastModified:nuevoLM}));
    Object.keys(estadosNuevos).forEach(function(k){ transaction.update(FS_VENTAS_NUEVAS.doc(String(k)),{estado:estadosNuevos[k]}); });
    return {res:rr, locales:dif.locales, estadosNuevos:estadosNuevos, lastModifiedEscrito:nuevoLM,
            servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
// Corre una operación de cuenta corriente de forma segura. {ok:true,...} solo si la nube la confirmó
// (o se verificó que ya estaba aplicada). Con ok:false esta computadora no cambió nada.
async function correrOperacionCCSegura(atomica, verificar, queHacia){
  if(_ccOperacionEnCurso) return {ok:false};
  _ccOperacionEnCurso=true;
  try{
    const r=await atomica();
    aplicarCamposServidorALocal(r.locales);
    let tocoVentaNueva=false;
    Object.keys(r.estadosNuevos||{}).forEach(function(k){ const vn=ventasNuevasPorId.get(Number(k)); if(vn){ vn.estado=r.estadosNuevos[k]; tocoVentaNueva=true; } });
    if(tocoVentaNueva) reconstruirVentasUnificadas();
    if(r.servidorEstabaAlDia && r.lastModifiedEscrito) db._lastModified=r.lastModifiedEscrito;
    try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
    return {ok:true, r:r};
  }catch(e){
    if(e && e.code==='pago-rechazado'){ alert(e.message); return {ok:false}; }
    console.error('No se pudo '+queHacia+':',e);
    const certeza=clasificarErrorBatch(e);
    if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
      alert('NO se pudo '+queHacia+' (revisá tu conexión a internet). No se aplicó ningún cambio — podés volver a intentarlo.');
      return {ok:false};
    }
    let real=null;
    try{ const dP=await FS_DOC.get(); real=dP.exists?dP.data():null; }catch(e2){ real=null; }
    if(real && verificar(real)){
      const whole={}; ['cuentaCorriente','pagosCC','cobrosCC','gastos','compras'].forEach(function(k){ if(Array.isArray(real[k])) whole[k]=real[k]; });
      const nxt={}; ['cc','pcc','cobroCC','gasto'].forEach(function(k){ if(real.next && real.next[k]!==undefined) nxt[k]=real.next[k]; });
      aplicarCamposServidorALocal({whole:whole, sub:{saldosCuentas:real.saldosCuentas||{}, next:nxt}});
      try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e3){}
      return {ok:true, verificada:true};
    }
    if(real){
      alert('NO se pudo '+queHacia+': la conexión falló y se verificó en la nube que no se aplicó ningún cambio. Podés volver a intentarlo.');
    } else {
      alert('No se pudo confirmar si el cambio llegó a la nube (se perdió la conexión y no se pudo verificar). Esta computadora no cambió nada. Recargá la página (F5) y revisá la cuenta corriente antes de volver a cargarlo.');
    }
    return {ok:false};
  }finally{
    _ccOperacionEnCurso=false;
  }
}
async function guardarPago(){
  if(_ccOperacionEnCurso) return; // doble clic: la primera operación sigue en curso
  const didRaw = document.getElementById('pago-deuda-id').value;
  const clienteId = +document.getElementById('pago-cliente').value||0;
  const montoIngresado = +document.getElementById('pago-monto').value||0;
  const canalPago = document.getElementById('pago-canal').value;
  const fechaPago = document.getElementById('pago-fecha').value;
  const obsPago = document.getElementById('pago-obs').value;
  const tipoPago = document.getElementById('pago-medio-tipo').value;
  const cuentaOProveedor = document.getElementById('pago-medio-cuenta').value;
  const soloMarcar = !!(document.getElementById('pago-solo-marcar')||{}).checked && tipoPago!=='pago_directo_tercero'; // v136
  const opts={didRaw, clienteId, montoIngresado, tipoPago, cuentaOProveedor, canalPago, fechaPago, obsPago, soloMarcar};

  // Validaciones simples con lo que se ve en pantalla (sin escribir nada).
  if(!didRaw){ alert('Seleccioná una deuda.'); return; }
  if(!montoIngresado){ alert('Ingresá un monto.'); return; }
  if(tipoPago==='pago_directo_tercero' && !cuentaOProveedor){ alert('Elegí a qué proveedor le pagó.'); return; }

  const idsPccAntes=new Set((db.pagosCC||[]).map(function(x){return x.id;}));
  const btn=document.querySelector('#modal-pago button[onclick="guardarPago()"]');
  const textoBtn=btn?btn.textContent:'';
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  let out;
  try{
    out = await correrOperacionCCSegura(function(){ return pagoDeudaClienteAtomico(opts, Date.now()); },
      function(real){
        return (real.pagosCC||[]).some(function(x){
          return !idsPccAntes.has(x.id) && x.clienteId===clienteId && x.fecha===fechaPago && (x.obs||'')===(obsPago||'') && x.canal===(soloMarcar?'fuera_de_caja':canalPago) && x.monto>0;
        });
      }, 'registrar el pago');
  }finally{
    if(btn){ btn.disabled=false; btn.textContent=textoBtn; }
  }
  if(!out.ok) return; // el formulario queda abierto, sin cambios locales

  cerrarModal('modal-pago');
  renderCC();
  updateCCMetrics();
  updateInicio();
  toast(out.r ? out.r.res.mensaje : 'Pago registrado — aparece en el cierre de caja');
}


