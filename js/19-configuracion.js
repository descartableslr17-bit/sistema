// LR Descartables — configuracion
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── CONFIGURACIÓN / BACKUP ──

function renderConfig(){
  if(!db.config) db.config={};
  setTabConfig('negocio', document.querySelector('#s-config .tab.active')||document.querySelector('#s-config .tab'));
}

function setTabConfig(tab, btn){
  // Etapa 1: si hay cambios sin guardar en Cuentas y cobros y se intenta salir de esa solapa, avisar
  if(cfgCuentasDirty && tab!=='cuentas'){
    if(!confirm('Tenés cambios sin guardar en "Cuentas y cobros". Si salís ahora se van a perder.\n\n¿Salir igual sin guardar?')){
      return;
    }
    cfgCuentasDirty=false;
    cfgCuentasDraft=null;
    cfgFormasPagoDraft=null;
    cfgCuentasOriginalNombres=null;
    cfgCuentaDefaultDraft=null;
  }
  if(btn){
    btn.closest('.tabs').querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
  }
  const cont=document.getElementById('config-tab-content');
  if(!cont) return;
  if(tab==='negocio') renderConfigNegocio(cont);
  else if(tab==='usuarios') renderConfigUsuarios(cont);
  else if(tab==='cuentas') renderConfigCuentas(cont);
  else if(tab==='ventas') renderConfigVentas(cont);
  else if(tab==='impresion') renderConfigImpresion(cont);
  else if(tab==='apariencia') renderConfigApariencia(cont);
  else if(tab==='listasdiseno') renderConfigListasDiseno(cont);
  else if(tab==='facturacion') renderConfigFacturacion(cont);
  else if(tab==='datos') renderConfigDatos(cont);
}

// ── NEGOCIO ──
function renderConfigNegocio(cont){
  const cfg=db.config||{};
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>🏪 Datos del negocio</h3>
    <div class="form-grid">
      <div class="form-group"><label>Nombre del negocio</label><input type="text" id="cfg-nombre" value="${cfg.negNombre||'DESCARTABLES LR'}" style="width:100%"></div>
      <div class="form-group"><label>WhatsApp</label><input type="text" id="cfg-wp" value="${cfg.negWp||'3518181085'}" style="width:100%"></div>
      <div class="form-group" style="grid-column:1/-1"><label>Dirección</label><input type="text" id="cfg-dir" value="${cfg.negDir||'Av. Gandhi 224, Córdoba'}" style="width:100%"></div>
      <div class="form-group" style="grid-column:1/-1"><label>Email</label><input type="text" id="cfg-email" value="${cfg.negEmail||''}" style="width:100%"></div>
    </div>
    <div style="margin-top:12px;display:flex;gap:10px;align-items:center">
      <button class="btn btn-primary" onclick="guardarConfigNegocio()">💾 Guardar</button>
    </div>
  </div>`;
}
function guardarConfigNegocio(){
  if(!db.config) db.config={};
  db.config.negNombre=document.getElementById('cfg-nombre').value;
  db.config.negWp=document.getElementById('cfg-wp').value;
  db.config.negDir=document.getElementById('cfg-dir').value;
  db.config.negEmail=document.getElementById('cfg-email').value;
  guardarDB();toast('Datos del negocio guardados');
}

// ── USUARIOS ──
// Limpieza (aprobada): se quitó SECCIONES_DISP, un array pensado para
// asignar pantallas por perfil que no se leía en ningún otro lugar del
// archivo (la visibilidad real la maneja PERFILES.local.nav /
// PERFILES.admin.nav en configurarNav()).
function renderConfigUsuarios(cont){
  if(!db.config) db.config={};
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>🔐 Contraseña Administrativo</h3>
    <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
      <div class="form-group" style="flex:1;min-width:200px">
        <label>Nueva contraseña</label>
        <input type="password" id="cfg-pass-admin" placeholder="Dejar vacío = sin contraseña" style="width:100%">
      </div>
      <button class="btn btn-primary" onclick="guardarPassAdmin()" style="height:36px">💾 Guardar</button>
    </div>
    <div style="font-size:12px;color:var(--text3);margin-top:10px">Este sistema tiene dos perfiles: Local (operación diaria, sin contraseña) y Administrativo (gestión del negocio, protegido por esta contraseña).</div>
  </div>`;
}

// ══════════════════════════════════════════════════════════════════════
// ── ETAPA 1 — CONFIGURACIÓN: CUENTAS Y FORMAS DE COBRO ──
// Pantalla de administración pura sobre db.cuentas / db.formasPago
// (creados en la Etapa 0). NO conecta todavía con Venta Local, Envíos,
// Gastos ni Cta. Cte. — esos siguen usando exactamente lo mismo que hoy
// (CUENTAS_TRANSFERENCIA, PAGO_A_CUENTA, moverSaldoCuenta sin cambios).
// Los cambios se editan en un "borrador" en memoria (cfgCuentasDraft /
// cfgFormasPagoDraft) y solo se escriben a db al presionar "Guardar
// cambios", nunca automáticamente con cada clic.
// ══════════════════════════════════════════════════════════════════════

function normalizarNombreCuenta(nombre){
  return (nombre||'').trim().toLowerCase().replace(/\s+/g,' ');
}

// Completa campos nuevos de la Etapa 1 en cuentas que ya existían desde la
// Etapa 0 (que no los tenían). No toca ningún campo existente.
function asegurarCamposCuenta(c){
  if(!c.visibleEn) c.visibleEn={ventaLocal:true,ventaEnvios:true,gastos:true,cuentaCorriente:true};
  if(c.habilitadaLocal===undefined) c.habilitadaLocal=false;
  return c;
}

function generarIdCuentaUnico(nombre){
  let base=(nombre||'cuenta').toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');
  if(!base) base='cuenta';
  const idsExistentes=new Set(cfgCuentasDraft.map(c=>c.id));
  let id=base, n=2;
  while(idsExistentes.has(id)){ id=base+'_'+n; n++; }
  return id;
}

// Crea el borrador a partir de db.cuentas/db.formasPago tal como están guardados.
// Se llama al entrar a la solapa (nunca pisa un borrador ya en curso).
function iniciarDraftCuentas(){
  if(!db.cuentas) db.cuentas=[];
  if(!db.formasPago) db.formasPago=[];
  db.cuentas.forEach(asegurarCamposCuenta);
  cfgCuentasDraft = db.cuentas.map(c=>({...c, visibleEn:{...c.visibleEn}}));
  cfgFormasPagoDraft = db.formasPago.map(f=>({...f, comision:{...f.comision}}));
  cfgCuentasOriginalNombres = {};
  db.cuentas.forEach(c=>{ cfgCuentasOriginalNombres[c.id]=c.nombre; });
  // Cuenta predeterminada por forma de pago: borrador aparte, mismo patrón que cfgCuentasDraft/cfgFormasPagoDraft (se edita en memoria, se escribe a db re… (historial no publicado: 19-configuracion.md)
  if(!db.config) db.config={};
  cfgCuentaDefaultDraft = {...(db.config.cuentaDefaultPorFormaPago||{})};
  cfgCuentasDirty=false;
}

// Saldo actual guardado en db.saldosCuentas para una cuenta del borrador.
// Usa el nombre ORIGINAL (el que sigue en db) si la cuenta ya existía,
// para no mostrar "saldo $0" solo porque el nombre está siendo editado
// en el borrador y todavía no se guardó.
function getSaldoActualCuentaDraft(c){
  const esNueva = !cfgCuentasOriginalNombres || !(c.id in cfgCuentasOriginalNombres);
  const nombreEnDB = esNueva ? c.nombre : cfgCuentasOriginalNombres[c.id];
  return (db.saldosCuentas && db.saldosCuentas[nombreEnDB]) || 0;
}

function marcarCuentasDraftDirty(){
  cfgCuentasDirty=true;
  const ind=document.getElementById('cfg-cuentas-dirty-indicator');
  if(ind) ind.innerHTML='<span style="font-size:12px;color:var(--yellow-text)">● Tenés cambios sin guardar</span>';
}

function actualizarCampoCuentaDraft(i,campo,valor){
  cfgCuentasDraft[i][campo]=valor;
  marcarCuentasDraftDirty();
}

function actualizarVisibleEnDraft(i,campo,valor){
  cfgCuentasDraft[i].visibleEn[campo]=valor;
  marcarCuentasDraftDirty();
}

// Activar/desactivar con advertencia y doble confirmación si tiene saldo distinto de cero.
// checkboxEl: el propio <input> que disparó el evento, para poder revertirlo si se cancela.
function toggleActivaCuentaDraft(i, checkboxEl){
  const c=cfgCuentasDraft[i];
  const desactivando = c.activa===true;
  if(desactivando){
    const saldo=getSaldoActualCuentaDraft(c);
    if(Math.abs(saldo)>0.009){
      if(!confirm(`"${c.nombre}" tiene un saldo de ${fmt(saldo)}.\n\nSe puede desactivar igual: el saldo y el historial NO se borran ni se modifican, y la cuenta va a seguir apareciendo en Caja y Reportes mientras tenga saldo o movimientos.\n\n¿Continuar?`)){
        checkboxEl.checked=true; return;
      }
      if(!confirm('Confirmá una vez más para desactivar esta cuenta con saldo distinto de cero.')){
        checkboxEl.checked=true; return;
      }
    }
  }
  c.activa=!c.activa;
  marcarCuentasDraftDirty();
}

function moverOrdenCuentaDraft(i,delta){
  const j=i+delta;
  if(j<0||j>=cfgCuentasDraft.length) return;
  const tmp=cfgCuentasDraft[i].orden;
  cfgCuentasDraft[i].orden=cfgCuentasDraft[j].orden;
  cfgCuentasDraft[j].orden=tmp;
  const tmpItem=cfgCuentasDraft[i]; cfgCuentasDraft[i]=cfgCuentasDraft[j]; cfgCuentasDraft[j]=tmpItem;
  marcarCuentasDraftDirty();
  renderConfigCuentas(document.getElementById('config-tab-content'));
}

function toggleFormNuevaCuenta(){
  const f=document.getElementById('nueva-cuenta-form');
  if(f) f.style.display = f.style.display==='none' ? 'flex' : 'none';
}

function agregarCuentaDraft(){
  const nombreInp=document.getElementById('nc-nombre');
  const tipoInp=document.getElementById('nc-tipo');
  const nombre=(nombreInp.value||'').trim();
  if(!nombre){ alert('Ingresá un nombre para la cuenta nueva.'); return; }
  const norm=normalizarNombreCuenta(nombre);
  if(cfgCuentasDraft.some(c=>normalizarNombreCuenta(c.nombre)===norm)){
    alert('Ya existe una cuenta con ese nombre (ignorando mayúsculas y espacios).');
    return;
  }
  const maxOrden=cfgCuentasDraft.reduce((m,c)=>Math.max(m,c.orden||0),0);
  cfgCuentasDraft.push({
    id: generarIdCuentaUnico(nombre),
    nombre,
    tipo: tipoInp.value,
    activa: true,
    orden: maxOrden+1,
    favorita: false,
    visibleEn: {ventaLocal:true,ventaEnvios:true,gastos:true,cuentaCorriente:true},
    habilitadaLocal: false
  });
  nombreInp.value='';
  marcarCuentasDraftDirty();
  toggleFormNuevaCuenta();
  renderConfigCuentas(document.getElementById('config-tab-content'));
}

function actualizarCampoFormaPagoDraft(i,campo,valor){
  cfgFormasPagoDraft[i][campo]=valor;
  marcarCuentasDraftDirty();
}
function actualizarComisionTipoDraft(i,valor){
  cfgFormasPagoDraft[i].comision.tipo=valor;
  marcarCuentasDraftDirty();
  renderConfigCuentas(document.getElementById('config-tab-content')); // para actualizar el max=100 del input y el sufijo %/$ 
}
function actualizarComisionValorDraft(i,valor){
  cfgFormasPagoDraft[i].comision.valor=valor;
  marcarCuentasDraftDirty();
}

function validarNombresCuentasDraft(){
  const vistos=new Map();
  for(const c of cfgCuentasDraft){
    const key=normalizarNombreCuenta(c.nombre);
    if(!key) return `Una de las cuentas quedó sin nombre. Completá el nombre antes de guardar.`;
    if(vistos.has(key)) return `Hay dos cuentas con el mismo nombre ("${c.nombre}"). Los nombres no pueden repetirse, ni siquiera con mayúsculas/minúsculas o espacios distintos.`;
    vistos.set(key,c.id);
  }
  return null;
}

function validarComisionesDraft(){
  for(const f of cfgFormasPagoDraft){
    const val=+f.comision.valor;
    if(isNaN(val)||val<0) return `La comisión de "${f.nombre}" no puede ser negativa.`;
    if(f.comision.tipo==='porcentaje' && val>100) return `La comisión de "${f.nombre}" no puede superar el 100%.`;
  }
  return null;
}

function guardarCambiosCuentas(){
  const errNombres=validarNombresCuentasDraft();
  if(errNombres){ alert(errNombres); return; }
  const errComision=validarComisionesDraft();
  if(errComision){ alert(errComision); return; }

  // El nombre de las cuentas existentes es de solo lectura en esta etapa
  // (ver renderConfigCuentas), así que acá no hay renombres que resolver.
  // Solo falta inicializar el saldo en 0 para cuentas nuevas, si esa clave
  // todavía no existe en db.saldosCuentas.
  if(!db.saldosCuentas) db.saldosCuentas={};
  cfgCuentasDraft.forEach(c=>{
    const esNueva = !(c.id in cfgCuentasOriginalNombres);
    if(esNueva && db.saldosCuentas[c.nombre]===undefined){
      db.saldosCuentas[c.nombre]=0;
    }
  });
  // Confirmar cambios: recién ahora se escribe en db.cuentas / db.formasPago.
  // No se toca ninguna venta, gasto, pago, moverSaldoCuenta, PAGO_A_CUENTA
  // ni CUENTAS_TRANSFERENCIA — eso queda para la Etapa 2 en adelante.
  db.cuentas = cfgCuentasDraft.map(c=>({...c, visibleEn:{...c.visibleEn}}));
  db.formasPago = cfgFormasPagoDraft.map(f=>({...f, comision:{...f.comision}}));
  // Cuenta predeterminada por forma de pago: se guarda recién acá también, junto con el resto (historial no publicado: 19-configuracion.md)
  if(!db.config) db.config={};
  db.config.cuentaDefaultPorFormaPago = {...cfgCuentaDefaultDraft};
  guardarDB();
  cfgCuentasDirty=false;
  cfgCuentasDraft=null;
  cfgFormasPagoDraft=null;
  cfgCuentasOriginalNombres=null;
  cfgCuentaDefaultDraft=null;
  toast('✅ Cuentas y formas de cobro guardadas');
  renderConfigCuentas(document.getElementById('config-tab-content'));
}

function descartarCambiosCuentas(){
  if(cfgCuentasDirty && !confirm('¿Descartar los cambios sin guardar?')) return;
  cfgCuentasDraft=null;
  cfgFormasPagoDraft=null;
  cfgCuentasOriginalNombres=null;
  cfgCuentaDefaultDraft=null;
  cfgCuentasDirty=false;
  renderConfigCuentas(document.getElementById('config-tab-content'));
}

function renderConfigCuentas(cont){
  if(usuarioActual!=='admin'){
    cont.innerHTML='<div class="alert alert-warn">Esta sección es solo para el perfil Administrativo.</div>';
    return;
  }
  if(!cfgCuentasDraft) iniciarDraftCuentas();

  const listaCuentas = [...cfgCuentasDraft].sort((a,b)=>(a.orden||0)-(b.orden||0));
  const filasCuentas = listaCuentas.map(c=>{
    const i = cfgCuentasDraft.indexOf(c);
    const saldo = getSaldoActualCuentaDraft(c);
    return `<div class="card" style="margin-bottom:10px;padding:12px 14px">
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <div style="flex:1;min-width:160px;font-weight:600;display:flex;align-items:center;gap:6px" title="El nombre no se puede editar en esta etapa">🔒 ${c.nombre.replace(/</g,'&lt;')}</div>
        <select onchange="actualizarCampoCuentaDraft(${i},'tipo',this.value)" style="width:130px">
          <option value="efectivo" ${c.tipo==='efectivo'?'selected':''}>Efectivo</option>
          <option value="billetera" ${c.tipo==='billetera'?'selected':''}>Billetera</option>
          <option value="banco" ${c.tipo==='banco'?'selected':''}>Banco</option>
        </select>
        <label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer" title="Cuenta favorita">
          <input type="checkbox" ${c.favorita?'checked':''} onchange="actualizarCampoCuentaDraft(${i},'favorita',this.checked)"> ⭐ Favorita
        </label>
        <label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer">
          <input type="checkbox" ${c.activa?'checked':''} onchange="toggleActivaCuentaDraft(${i},this)"> Activa
        </label>
        <div style="display:flex;gap:2px">
          <button class="btn" style="padding:4px 8px;font-size:11px" onclick="moverOrdenCuentaDraft(${i},-1)" title="Subir">▲</button>
          <button class="btn" style="padding:4px 8px;font-size:11px" onclick="moverOrdenCuentaDraft(${i},1)" title="Bajar">▼</button>
        </div>
      </div>
      <div style="margin-top:8px;display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--text2)">
        <span style="font-weight:500">Dónde aparece:</span>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${c.visibleEn.ventaLocal?'checked':''} onchange="actualizarVisibleEnDraft(${i},'ventaLocal',this.checked)"> Venta local</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${c.visibleEn.ventaEnvios?'checked':''} onchange="actualizarVisibleEnDraft(${i},'ventaEnvios',this.checked)"> Envíos</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${c.visibleEn.gastos?'checked':''} onchange="actualizarVisibleEnDraft(${i},'gastos',this.checked)"> Gastos</label>
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${c.visibleEn.cuentaCorriente?'checked':''} onchange="actualizarVisibleEnDraft(${i},'cuentaCorriente',this.checked)"> Cta. cte.</label>
      </div>
      <div style="margin-top:8px;font-size:12px">
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ${c.habilitadaLocal?'checked':''} onchange="actualizarCampoCuentaDraft(${i},'habilitadaLocal',this.checked)"> Perfil Local puede usar esta cuenta al cobrar</label>
      </div>
      <div style="margin-top:6px;font-size:11px;color:var(--text3)">Saldo actual: ${fmt(saldo)}${!c.activa?' · <span style="color:var(--red-text)">Desactivada</span>':''}</div>
    </div>`;
  }).join('');

  const filasFormasPago = cfgFormasPagoDraft.map((f,i)=>{
    // ETAPA 1 (PRUEBA) — tarjeta_credito usa el mismo editor que
    // tarjeta_debito (mismo campo comision{tipo,valor}), solo cambia la
    // etiqueta mostrada ("Recargo" en vez de "Comisión") para que quede
    // claro que en crédito ese % se le suma al cliente, no se le resta
    // al negocio. El significado real de esa diferencia está en
    // construirPagosDesdeSeleccionVenta()/crearVentaEnColeccionSegura(),
    // no en esta pantalla.
    const esTarjetaDebito = f.id==='tarjeta_debito';
    const esTarjetaCredito = f.id==='tarjeta_credito';
    const esTarjeta = esTarjetaDebito || esTarjetaCredito;
    const etiquetaPct = esTarjetaCredito ? 'Recargo' : 'Comisión';
    return `<div class="card" style="margin-bottom:8px;padding:10px 14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px;font-weight:500">${f.nombre}</div>
      <label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer">
        <input type="checkbox" ${f.activa?'checked':''} onchange="actualizarCampoFormaPagoDraft(${i},'activa',this.checked)"> Activa
      </label>
      ${esTarjeta ? `
        <span style="font-size:12px;color:var(--text2)">${etiquetaPct}:</span>
        <select onchange="actualizarComisionTipoDraft(${i},this.value)" style="width:120px">
          <option value="porcentaje" ${f.comision.tipo==='porcentaje'?'selected':''}>Porcentaje</option>
          <option value="fijo" ${f.comision.tipo==='fijo'?'selected':''}>Monto fijo</option>
        </select>
        <input type="number" min="0" ${f.comision.tipo==='porcentaje'?'max="100"':''} step="0.01" value="${f.comision.valor}" oninput="actualizarComisionValorDraft(${i},this.value)" style="width:90px;text-align:right">
        <span style="font-size:12px;color:var(--text2)">${f.comision.tipo==='porcentaje'?'%':'$ (fijo)'}</span>
      ` : `<span style="font-size:12px;color:var(--text3)">Sin comisión</span>`}
    </div>`;
  }).join('');

  cont.innerHTML = `
  <div class="alert alert-info" style="margin-bottom:14px">Venta Local, Envíos, cobros de Cuenta Corriente, Gastos y Compras leen esta configuración (cuentas activas, favoritas, orden, y para el perfil Local también "habilitada"). Los cambios se guardan recién al presionar "Guardar cambios".</div>
  ${(function(){
    const pendientes=SALDOS_LEGACY_PENDIENTES_REVISION.filter(function(s){return db.saldosCuentas && Math.abs(db.saldosCuentas[s.clave]||0)>0.009;});
    if(!pendientes.length) return '';
    return '<div class="alert alert-warn" style="margin-bottom:14px">⚠️ Hay saldo legacy pendiente de revisión, de antes de separar las cuentas por dueño: '
      + pendientes.map(function(s){return '<strong>"'+s.clave+'"</strong> = '+fmt(db.saldosCuentas[s.clave])+' (compartido antes entre '+s.cuentasNuevas+')';}).join(', ')
      + '. No se repartió automáticamente entre las cuentas nuevas — hay que revisarlo y moverlo manualmente si corresponde.</div>';
  })()}

  <div class="card" style="margin-bottom:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <h3 style="margin:0">💳 Cuentas</h3>
      <button class="btn" onclick="toggleFormNuevaCuenta()">+ Nueva cuenta</button>
    </div>
    <div style="font-size:11px;color:var(--text3);margin-bottom:10px">🔒 El nombre de las cuentas no se puede editar en esta etapa. El cambio de nombre estará disponible cuando todos los movimientos usen el identificador interno de la cuenta.</div>
    <div id="nueva-cuenta-form" style="display:none;margin-bottom:12px;padding:12px;border:1px dashed var(--border2);border-radius:var(--radius);gap:10px;flex-wrap:wrap;align-items:flex-end">
      <div class="form-group"><label>Nombre</label><input type="text" id="nc-nombre" placeholder="Ej: MP Otro" style="width:200px"></div>
      <div class="form-group"><label>Tipo</label>
        <select id="nc-tipo" style="width:130px">
          <option value="efectivo">Efectivo</option>
          <option value="billetera">Billetera</option>
          <option value="banco" selected>Banco</option>
        </select>
      </div>
      <button class="btn btn-primary" onclick="agregarCuentaDraft()">Agregar</button>
    </div>
    ${filasCuentas || '<div class="empty">Sin cuentas cargadas</div>'}
  </div>

  <div class="card" style="margin-bottom:16px">
    <h3 style="margin:0 0 10px">💵 Formas de cobro</h3>
    ${filasFormasPago || '<div class="empty">Sin formas de pago cargadas</div>'}
  </div>

  <div class="card" style="margin-bottom:16px">
    <h3 style="margin:0 0 6px">🎯 Cuenta predeterminada según forma de pago</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Al elegir una forma de pago en Venta, Cta. Cte. o Gastos, se va a preseleccionar esta cuenta — siempre se puede cambiar a mano en esa operación puntual. Solo afecta a operaciones nuevas de acá en adelante, nunca a lo ya guardado.</div>
    ${renderFilasCuentaDefault()}
  </div>

  <div style="position:sticky;bottom:0;background:var(--bg,#fff);padding:12px 0;display:flex;gap:10px;align-items:center;border-top:1px solid var(--border)">
    <button class="btn btn-primary" onclick="guardarCambiosCuentas()">💾 Guardar cambios</button>
    <button class="btn" onclick="descartarCambiosCuentas()">Descartar cambios</button>
    <span id="cfg-cuentas-dirty-indicator">${cfgCuentasDirty?'<span style="font-size:12px;color:var(--yellow-text)">● Tenés cambios sin guardar</span>':'<span style="font-size:12px;color:var(--text3)">Todo guardado</span>'}</span>
  </div>`;
}

// Filas de la sección "Cuenta predeterminada según forma de pago" (historial no publicado: 19-configuracion.md)
function renderFilasCuentaDefault(){
  const formasConCuenta=[
    {id:'efectivo', nombre:'Efectivo'},
    {id:'transferencia', nombre:'Transferencia'},
    {id:'tarjeta_debito', nombre:'Tarjeta de débito'},
    {id:'tarjeta_credito', nombre:'Tarjeta de crédito'} // ETAPA 1 (PRUEBA)
  ];
  const cuentasActivas=(cfgCuentasDraft||db.cuentas||[]).filter(c=>c.activa);
  return formasConCuenta.map(f=>{
    const actual=cfgCuentaDefaultDraft?cfgCuentaDefaultDraft[f.id]:null;
    const opciones='<option value="">— Sin predeterminada —</option>'+
      cuentasActivas.map(c=>`<option value="${c.id}" ${c.id===actual?'selected':''}>${c.nombre}</option>`).join('');
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--border)">
      <span style="font-size:13px;font-weight:500">${f.nombre}</span>
      <select style="max-width:260px" onchange="actualizarCuentaDefaultDraft('${f.id}',this.value)">${opciones}</select>
    </div>`;
  }).join('');
}
function actualizarCuentaDefaultDraft(formaPagoId, cuentaId){
  if(!cfgCuentaDefaultDraft) cfgCuentaDefaultDraft={};
  if(cuentaId) cfgCuentaDefaultDraft[formaPagoId]=cuentaId;
  else delete cfgCuentaDefaultDraft[formaPagoId];
  marcarCuentasDraftDirty();
}


function guardarPassAdmin(){
  const pass=document.getElementById('cfg-pass-admin').value;
  if(!db.config) db.config={};
  db.config.passAdmin=pass;
  PERFILES.admin.pass=pass||null;
  guardarDB();toast(pass?'Contraseña guardada':'Contraseña eliminada');
  document.getElementById('cfg-pass-admin').value='';
}

// ── VENTAS ──
function renderConfigVentas(cont){
  if(!db.config) db.config={};
  const metodos=db.config.metodosPago||['Efectivo','Transferencia','Débito','Crédito','Cuenta corriente','Cheque'];
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>💳 Métodos de pago disponibles</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Estos métodos aparecen al crear una venta.</div>
    <div id="cfg-metodos-lista" style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
      ${metodos.map((m,i)=>`<div style="display:flex;align-items:center;gap:8px">
        <input type="text" value="${m}" data-idx="${i}" onchange="editarMetodoPago(this)" style="flex:1">
        <button class="btn btn-danger" style="padding:4px 10px;font-size:12px" onclick="eliminarMetodoPago(${i})">✕</button>
      </div>`).join('')}
    </div>
    <div style="display:flex;gap:8px">
      <input type="text" id="cfg-nuevo-metodo" placeholder="Nuevo método..." style="flex:1">
      <button class="btn btn-primary" onclick="agregarMetodoPago()">+ Agregar</button>
    </div>
  </div>
  <div class="card">
    <h3>🏷️ Categorías de gastos</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Categorías disponibles al registrar un gasto.</div>
    <div id="cfg-cats-lista" style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
      ${(db.config.catsGastos||['Flete','Servicios','Sueldos','Insumos','Otros']).map((c,i)=>`<div style="display:flex;align-items:center;gap:8px">
        <input type="text" value="${c}" data-idx="${i}" onchange="editarCatGasto(this)" style="flex:1">
        <button class="btn btn-danger" style="padding:4px 10px;font-size:12px" onclick="eliminarCatGasto(${i})">✕</button>
      </div>`).join('')}
    </div>
    <div style="display:flex;gap:8px">
      <input type="text" id="cfg-nueva-cat" placeholder="Nueva categoría..." style="flex:1">
      <button class="btn btn-primary" onclick="agregarCatGasto()">+ Agregar</button>
    </div>
  </div>`;
}
function editarMetodoPago(inp){
  if(!db.config.metodosPago) db.config.metodosPago=['Efectivo','Transferencia','Débito','Crédito','Cuenta corriente','Cheque'];
  db.config.metodosPago[+inp.dataset.idx]=inp.value;guardarDB();
}
function eliminarMetodoPago(i){
  if(!db.config.metodosPago) return;
  db.config.metodosPago.splice(i,1);guardarDB();setTabConfig('ventas',null);
}
function agregarMetodoPago(){
  const v=document.getElementById('cfg-nuevo-metodo').value.trim();
  if(!v)return;
  if(!db.config.metodosPago) db.config.metodosPago=['Efectivo','Transferencia','Débito','Crédito','Cuenta corriente','Cheque'];
  db.config.metodosPago.push(v);guardarDB();setTabConfig('ventas',null);
}
function editarCatGasto(inp){
  if(!db.config.catsGastos) db.config.catsGastos=['Flete','Servicios','Sueldos','Insumos','Otros'];
  db.config.catsGastos[+inp.dataset.idx]=inp.value;guardarDB();
}
function eliminarCatGasto(i){
  if(!db.config.catsGastos) return;
  db.config.catsGastos.splice(i,1);guardarDB();setTabConfig('ventas',null);
}
function agregarCatGasto(){
  const v=document.getElementById('cfg-nueva-cat').value.trim();
  if(!v)return;
  if(!db.config.catsGastos) db.config.catsGastos=['Flete','Servicios','Sueldos','Insumos','Otros'];
  db.config.catsGastos.push(v);guardarDB();setTabConfig('ventas',null);
}

// ── IMPRESION ──
function renderConfigImpresion(cont){
  cont.innerHTML=`
  <div class="card">
    <h3>🖨️ Formato de impresión</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:14px">Elegí cómo se imprime el comprobante de venta (envío):</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px">
      <div id="fmt-a4-label" onclick="setFormatoImpresion('a4')" style="flex:1;min-width:200px;border:2px solid var(--border2);border-radius:var(--radius-lg);padding:16px;cursor:pointer;transition:all .15s">
        <div style="font-weight:600;font-size:14px;margin-bottom:6px">📄 A4 completo</div>
        <div style="font-size:12px;color:var(--text2)">Un remito por hoja A4. Más grande y legible.</div>
      </div>
      <div id="fmt-a5doble-label" onclick="setFormatoImpresion('a5doble')" style="flex:1;min-width:200px;border:2px solid var(--border2);border-radius:var(--radius-lg);padding:16px;cursor:pointer;transition:all .15s">
        <div style="font-weight:600;font-size:14px;margin-bottom:6px">✂️ A5 — mitad en blanco</div>
        <div style="font-size:12px;color:var(--text2)">Remito a la izquierda, derecha en blanco para la próxima venta.</div>
      </div>
      <div id="fmt-a5x2-label" onclick="setFormatoImpresion('a5x2')" style="flex:1;min-width:200px;border:2px solid var(--border2);border-radius:var(--radius-lg);padding:16px;cursor:pointer;transition:all .15s">
        <div style="font-weight:600;font-size:14px;margin-bottom:6px">📋 A5 — dos copias</div>
        <div style="font-size:12px;color:var(--text2)">El mismo remito repetido dos veces, lado a lado.</div>
      </div>
    </div>
    <div id="fmt-info" style="font-size:12px;color:var(--text3)"></div>
  </div>`;
  actualizarUIFormato();
}

// ── APARIENCIA ──
function renderConfigApariencia(cont){
  const cfg=db.config||{};
  const colores=[
    {lbl:'Verde (default)',val:'#1D9E75'},
    {lbl:'Azul',val:'#1a4480'},
    {lbl:'Negro',val:'#1c1b18'},
    {lbl:'Violeta',val:'#534AB7'},
    {lbl:'Rojo',val:'#8b1a1a'},
  ];
  const actual=cfg.colorAccent||'#1c1b18';
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>🎨 Color principal</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:14px">El color que se usa en el menú y botones principales.</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      ${colores.map(c=>`<div onclick="aplicarColorAccent('${c.val}')" style="cursor:pointer;padding:12px 18px;border-radius:var(--radius-lg);background:${c.val};color:#fff;font-size:13px;font-weight:500;border:3px solid ${actual===c.val?'#fff':'transparent'};box-shadow:${actual===c.val?'0 0 0 3px '+c.val:'none'}">${c.lbl}</div>`).join('')}
      <div style="display:flex;align-items:center;gap:8px">
        <label style="font-size:13px;color:var(--text2)">Personalizado:</label>
        <input type="color" id="cfg-color-custom" value="${actual}" onchange="aplicarColorAccent(this.value)" style="width:48px;height:36px;border:1px solid var(--border2);border-radius:var(--radius);cursor:pointer">
      </div>
    </div>
  </div>
  <div class="card">
    <h3>🌓 Tema</h3>
    <div style="display:flex;gap:12px;flex-wrap:wrap">
      <div onclick="aplicarTema('claro')" style="flex:1;min-width:140px;border:2px solid ${(cfg.tema||'claro')==='claro'?'var(--accent)':'var(--border2)'};border-radius:var(--radius-lg);padding:16px;cursor:pointer;text-align:center">
        <div style="font-size:22px;margin-bottom:6px">☀️</div>
        <div style="font-weight:600">Claro</div>
      </div>
      <div onclick="aplicarTema('oscuro')" style="flex:1;min-width:140px;border:2px solid ${(cfg.tema||'claro')==='oscuro'?'var(--accent)':'var(--border2)'};border-radius:var(--radius-lg);padding:16px;cursor:pointer;text-align:center">
        <div style="font-size:22px;margin-bottom:6px">🌙</div>
        <div style="font-weight:600">Oscuro</div>
        <div style="font-size:11px;color:var(--text3)">Próximamente</div>
      </div>
    </div>
  </div>`;
}
function aplicarColorAccent(color){
  document.documentElement.style.setProperty('--accent', color);
  if(!db.config) db.config={};
  db.config.colorAccent=color;
  guardarDB();
  setTabConfig('apariencia',null);
  toast('Color actualizado');
}
function aplicarTema(tema){
  if(tema==='oscuro'){toast('Tema oscuro próximamente 😄');return;}
  if(!db.config) db.config={};
  db.config.tema=tema;
  guardarDB();
  setTabConfig('apariencia',null);
}

// ── DISEÑO DE LISTAS DE PRECIOS ──
function renderConfigListasDiseno(cont){
  const cfg=db.config||{};
  const colorPrim=cfg.listaColorPrimario||'#16a34a';
  const colorTexto=cfg.listaColorTexto||'#222222';
  const logo=cfg.listaLogo||'';
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>🖼️ Logo</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Se muestra arriba de cada lista de precios que descargues como imagen.</div>
    <div style="display:flex;align-items:center;gap:14px">
      <div style="width:80px;height:80px;border:1px dashed var(--border2);border-radius:var(--radius);display:flex;align-items:center;justify-content:center;overflow:hidden;background:#fff">
        ${logo?`<img src="${logo}" style="max-width:100%;max-height:100%;object-fit:contain">`:'<span style="font-size:11px;color:var(--text3)">Sin logo</span>'}
      </div>
      <div>
        <label for="lista-logo-input" class="btn btn-primary" style="cursor:pointer;display:inline-block">📤 Subir logo</label>
        <input type="file" id="lista-logo-input" accept="image/*" style="display:none" onchange="subirLogoLista(this)">
        ${logo?`<button class="btn" style="margin-left:8px" onclick="quitarLogoLista()">Quitar logo</button>`:''}
        <div style="font-size:11px;color:var(--text3);margin-top:6px">Recomendado: imagen cuadrada, fondo transparente o blanco.</div>
      </div>
    </div>
  </div>
  <div class="card" style="margin-bottom:14px">
    <h3>🎨 Colores de la lista</h3>
    <div class="form-grid">
      <div class="form-group">
        <label>Color principal (títulos y categorías)</label>
        <input type="color" id="lista-color-prim" value="${colorPrim}" onchange="guardarDisenoLista()" style="width:60px;height:36px;border:1px solid var(--border2);border-radius:var(--radius);cursor:pointer">
      </div>
      <div class="form-group">
        <label>Color del texto</label>
        <input type="color" id="lista-color-texto" value="${colorTexto}" onchange="guardarDisenoLista()" style="width:60px;height:36px;border:1px solid var(--border2);border-radius:var(--radius);cursor:pointer">
      </div>
    </div>
  </div>
  <div class="card">
    <h3>ℹ️ Información a mostrar</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:10px">Usa los datos cargados en la pestaña "🏪 Negocio".</div>
    <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
      <input type="checkbox" id="lista-mostrar-dir" ${cfg.listaMostrarDireccion!==false?'checked':''} onchange="guardarDisenoLista()">
      <span style="font-size:13px">Mostrar dirección</span>
    </label>
    <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
      <input type="checkbox" id="lista-mostrar-wp" ${cfg.listaMostrarWp!==false?'checked':''} onchange="guardarDisenoLista()">
      <span style="font-size:13px">Mostrar WhatsApp</span>
    </label>
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
      <input type="checkbox" id="lista-mostrar-fecha" ${cfg.listaMostrarFecha!==false?'checked':''} onchange="guardarDisenoLista()">
      <span style="font-size:13px">Mostrar fecha de vigencia</span>
    </label>
  </div>`;
}
function subirLogoLista(input){
  const file=input.files&&input.files[0];
  if(!file) return;
  if(file.size>1024*1024*2){ alert('La imagen es muy pesada, usá una de menos de 2MB.'); return; }
  const reader=new FileReader();
  reader.onload=function(e){
    if(!db.config) db.config={};
    db.config.listaLogo=e.target.result;
    guardarDB();
    setTabConfig('listasdiseno',null);
    toast('Logo actualizado');
  };
  reader.readAsDataURL(file);
}
function quitarLogoLista(){
  if(!db.config) db.config={};
  db.config.listaLogo='';
  guardarDB();
  setTabConfig('listasdiseno',null);
}
function guardarDisenoLista(){
  if(!db.config) db.config={};
  db.config.listaColorPrimario=document.getElementById('lista-color-prim').value;
  db.config.listaColorTexto=document.getElementById('lista-color-texto').value;
  db.config.listaMostrarDireccion=document.getElementById('lista-mostrar-dir').checked;
  db.config.listaMostrarWp=document.getElementById('lista-mostrar-wp').checked;
  db.config.listaMostrarFecha=document.getElementById('lista-mostrar-fecha').checked;
  guardarDB();
  toast('Diseño guardado');
}

// ── FACTURACION ──
function renderConfigFacturacion(cont){
  const cfg=db.config||{};
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <div class="alert alert-info" style="margin-bottom:14px">⚙️ Estos datos se usarán cuando se integre la facturación con ARCA/AFIP. Por ahora podés completarlos para tenerlos listos.</div>
    <h3>🧾 Datos de facturación</h3>
    <div class="form-grid">
      <div class="form-group"><label>CUIT</label><input type="text" id="cfg-fact-cuit" value="${cfg.factCuit||''}" placeholder="20-12345678-9" style="width:100%"></div>
      <div class="form-group"><label>Razón social</label><input type="text" id="cfg-fact-razon" value="${cfg.factRazon||''}" style="width:100%"></div>
      <div class="form-group"><label>Condición IVA</label>
        <select id="cfg-fact-iva" style="width:100%">
          <option value="monotributo" ${cfg.factIva==='monotributo'?'selected':''}>Monotributista</option>
          <option value="responsable" ${cfg.factIva==='responsable'?'selected':''}>Responsable Inscripto</option>
          <option value="exento" ${cfg.factIva==='exento'?'selected':''}>Exento</option>
        </select>
      </div>
      <div class="form-group"><label>Punto de venta</label><input type="number" id="cfg-fact-pv" value="${cfg.factPv||'1'}" style="width:100%"></div>
      <div class="form-group"><label>Inicio de actividades</label><input type="date" id="cfg-fact-inicio" value="${cfg.factInicio||''}" style="width:100%"></div>
      <div class="form-group"><label>Actividad principal</label><input type="text" id="cfg-fact-actividad" value="${cfg.factActividad||''}" placeholder="Ej: Comercio al por menor" style="width:100%"></div>
    </div>
    <button class="btn btn-primary" onclick="guardarConfigFacturacion()" style="margin-top:12px">💾 Guardar</button>
  </div>`;
}
function guardarConfigFacturacion(){
  if(!db.config) db.config={};
  db.config.factCuit=document.getElementById('cfg-fact-cuit').value;
  db.config.factRazon=document.getElementById('cfg-fact-razon').value;
  db.config.factIva=document.getElementById('cfg-fact-iva').value;
  db.config.factPv=document.getElementById('cfg-fact-pv').value;
  db.config.factInicio=document.getElementById('cfg-fact-inicio').value;
  db.config.factActividad=document.getElementById('cfg-fact-actividad').value;
  guardarDB();toast('Datos de facturación guardados');
}

// ── DATOS ──
function renderConfigDatos(cont){
  const stats=[
    {lbl:'Ventas',val:db.ventas.length,icon:'🛒'},
    {lbl:'Clientes',val:db.clientes.length,icon:'👥'},
    {lbl:'Gastos LR',val:(db.gastos||[]).length,icon:'💸'},
    {lbl:'Gastos Vida',val:(db.gastosVida||[]).length,icon:'🏠'},
    {lbl:'Remitos',val:db.remitos.length,icon:'🚚'},
  ];
  let kb='?';
  try{kb=(localStorage.getItem(KEY)||'{}').length/1024;kb=kb.toFixed(1);}catch(e){}
  cont.innerHTML=`
  <div class="card" style="margin-bottom:14px">
    <h3>📊 Estado de los datos</h3>
    <div class="grid4" style="margin-bottom:12px">${stats.map(s=>'<div class="metric"><div class="lbl">'+s.icon+' '+s.lbl+'</div><div class="val" style="font-size:22px">'+s.val+'</div></div>').join('')}</div>
    <div style="font-size:12px;color:var(--text2)">💾 Tamaño local: <strong>${kb} KB</strong></div>
  </div>
  <div class="card" style="margin-bottom:14px">
    <h3>💾 Backup</h3>
    <div class="alert alert-info" style="margin-bottom:14px">Exportá el backup regularmente. Para pasar datos a otro navegador o PC, exportá e importá el archivo JSON.</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn btn-primary" onclick="exportarDatos()" style="padding:10px 20px">⬇️ Exportar backup</button>
      <button class="btn" onclick="document.getElementById('import-backup-input').click()" style="padding:10px 20px">⬆️ Importar backup</button>
      <input type="file" id="import-backup-input" accept=".json" style="display:none" onchange="importarDatos(this)">
    </div>
  </div>
  <div class="card" style="margin-bottom:14px">
    <h3>🧹 Ordenar cuentas corrientes</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Ordena por dentro la cuenta corriente (deudas sueltas, clientes repetidos) <b>sin cambiar lo que debe cada cliente</b>. Primero te muestra qué va a hacer; no cambia nada hasta que confirmes.</div>
    <button class="btn btn-primary" onclick="abrirRevisionCuentas()" style="padding:10px 20px">🧹 Ver y ordenar</button>
  </div>
  <div class="card" style="margin-bottom:14px">
    <h3>🔐 Sesión en este dispositivo</h3>
    <div style="font-size:13px;color:var(--text2);margin-bottom:12px">Conectado como <b>${(typeof auth!=='undefined'&&auth.currentUser&&auth.currentUser.email)||'—'}</b>. Cerrá la sesión si este dispositivo deja de ser del negocio.</div>
    <button class="btn" onclick="cerrarSesionNube()" style="padding:10px 20px">Cerrar sesión en este dispositivo</button>
  </div>
  <div class="card" style="border-left:3px solid var(--red-text)">
    <h3 style="color:var(--red-text)">⚠️ Zona de peligro</h3>
    <div class="alert alert-danger" style="margin-bottom:14px">Estas acciones son irreversibles. Hacé un backup antes.</div>
    <button class="btn btn-danger" onclick="resetearDatos()">🗑️ Borrar todos los datos</button>
  </div>`;
}

function exportarDatos(){
  try {
    const datos = JSON.stringify(db, null, 2);
    const blob = new Blob([datos], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fecha = new Date().toISOString().split('T')[0];
    a.href = url;
    a.download = 'LR_Descartables_backup_'+fecha+'.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('✅ Backup exportado correctamente');
  } catch(e) {
    alert('Error al exportar: '+e.message);
  }
}

