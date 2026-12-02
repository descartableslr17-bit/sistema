// LR Descartables — caja
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── MODAL ABRIR CAJA ──
let cajaCanal = 'local';

// CAJA LOCAL ÚNICA Y COMPARTIDA ENTRE COMPUTADORAS Alcance acotado: resuelve exclusivamente que no se puedan abrir dos Cajas Local en simultáneo desde c… (historial no publicado: 17-caja.md)

// Bandera: ESTA sesión está en medio de abrir/cerrar por su propia
// acción — el listener de abajo la usa para ignorar la notificación que
// su PROPIO cambio dispara (el onSnapshot avisa a todos, incluida la
// sesión que originó el cambio, y lo hace SÍNCRONAMENTE dentro de la
// propia transacción — ANTES de que esa sesión termine de actualizar
// db.cajaActual.local por su cuenta. Sin esta bandera, el listener
// alcanzaría a "auto-sincronizarse" contra el documento grande todavía
// desactualizado, y se pisaría a sí mismo).
let _operacionCajaLocalPropiaEnCurso = false;

// Abre la Caja Local de forma atómica: si dos computadoras intentan abrir
// "al mismo tiempo", Firestore garantiza que solo una transacción gana —
// la otra se reintenta sola, vuelve a leer el estado ya actualizado, y
// aborta sin escribir nada. Devuelve {ok:true,cajaId,fecha,apertura,
// responsable} o {ok:false, motivo:'YA_ABIERTA'|'OFFLINE', datosCajaAbierta?}.
async function abrirCajaLocalTransaccional(fecha, responsable, aperturaHora){
  const cajaId = 'caja_local_'+String(fecha).replace(/\//g,'-')+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,7);
  _operacionCajaLocalPropiaEnCurso = true;
  try{
    let resultado;
    await firestore.runTransaction(async (transaction)=>{
      const doc = await transaction.get(FS_CAJA_LOCAL_ESTADO);
      const data = doc.exists ? doc.data() : {estado:'cerrada'};
      if(data.estado==='abierta'){
        // Ya la abrió otra computadora — no escribimos nada, la transacción
        // termina como un commit vacío (no es un error, es la respuesta).
        resultado = {ok:false, motivo:'YA_ABIERTA', datosCajaAbierta:data};
        return;
      }
      transaction.set(FS_CAJA_LOCAL_ESTADO, {
        estado:'abierta', cajaId, fecha, responsable: responsable||'', apertura: aperturaHora, _lastModified: Date.now()
      });
      resultado = {ok:true, cajaId, fecha, responsable, apertura: aperturaHora};
    });
    return resultado;
  } catch(e){
    console.warn('Error en transacción de apertura de Caja Local:', e);
    return {ok:false, motivo:'OFFLINE'};
  } finally {
    _operacionCajaLocalPropiaEnCurso = false;
  }
}

// Cierra la Caja Local, validando que el cajaId que tiene esta sesión
// coincida con el vigente en Firestore — evita que una sesión vieja
// cierre (mal) una caja que ya no es la que ella abrió.
async function cerrarCajaLocalFirestore(cajaId){
  _operacionCajaLocalPropiaEnCurso = true;
  try{
    let resultado;
    await firestore.runTransaction(async (transaction)=>{
      const doc = await transaction.get(FS_CAJA_LOCAL_ESTADO);
      if(!doc.exists){
        // Nadie usó todavía el mecanismo nuevo (por ejemplo, esta caja se
        // abrió con una versión anterior del sistema, sin cajaId). Se
        // permite cerrar igual, sin comparar nada, y de paso el documento
        // queda inicializado en 'cerrada' para el mecanismo nuevo de acá
        // en adelante.
        transaction.set(FS_CAJA_LOCAL_ESTADO, {estado:'cerrada', cajaId:null, _lastModified:Date.now()});
        resultado = {ok:true};
        return;
      }
      const data = doc.data();
      if(data.estado!=='abierta'){
        resultado = {ok:false, motivo:'YA_CERRADA', datosActuales:data};
        return;
      }
      if((data.cajaId||null) !== (cajaId||null)){
        resultado = {ok:false, motivo:'CAJA_ID_NO_COINCIDE', datosActuales:data};
        return;
      }
      transaction.set(FS_CAJA_LOCAL_ESTADO, {estado:'cerrada', cajaId:null, _lastModified:Date.now()});
      resultado = {ok:true};
    });
    return resultado;
  } catch(e){
    console.warn('Error cerrando Caja Local en Firestore:', e);
    return {ok:false, motivo:'OFFLINE'};
  }
}

// Persistencia segura de un cierre de Caja Local (historial no publicado: 17-caja.md)
async function agregarCierreCajaSeguro(canal, cierreObj){
  const nuevoLastModified = Date.now();
  await firestore.runTransaction(async function(transaction){
    const docPrincipal = await transaction.get(FS_DOC);
    if(!docPrincipal.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const updatePayload = {};
    updatePayload['cajas.'+canal] = LR_FV.arrayUnion(cierreObj);
    updatePayload._lastModified = nuevoLastModified;
    transaction.update(FS_DOC, updatePayload);
  });
  db._lastModified = nuevoLastModified;
}
async function agregarCierreCajaSeguroConReintento(canal, cierreObj, intentosRestantes){
  if(typeof intentosRestantes!=='number') intentosRestantes=3;
  try{
    return await agregarCierreCajaSeguro(canal, cierreObj);
  }catch(e){
    const mensaje=(e&&e.message||'').toLowerCase();
    const esContencion = mensaje.includes('does not match the required base version')
      || mensaje.includes('aborted') || (e&&e.code==='aborted');
    if(esContencion && intentosRestantes>0){
      await new Promise(function(r){ setTimeout(r, 150+Math.random()*250); });
      return agregarCierreCajaSeguroConReintento(canal, cierreObj, intentosRestantes-1);
    }
    throw e; // no es contención, o se agotaron los reintentos
  }
}

// Trae el detalle completo de la Caja Local (inicial, cuentas, etc.) desde
// el documento grande sistema/datos cuando esta sesión se entera de que
// la caja está abierta pero no tiene esos datos. Solo toca
// db.cajaActual.local — nada más del db local se reemplaza.
function sincronizarCajaLocalCompleta(){
  FS_DOC.get().then(function(doc){
    if(doc.exists){
      const remoto = doc.data();
      if(remoto.cajaActual){
        db.cajaActual.local = remoto.cajaActual.local;
      }
    }
    if(typeof renderPanelCaja==='function') renderPanelCaja('local');
    if(typeof updateInicio==='function') updateInicio();
  }).catch(function(e){
    console.warn('No se pudo traer el detalle completo de la Caja Local:', e);
  });
}

// Escucha en vivo el documento chico de estado — así todas las
// computadoras se enteran al instante si otra abrió o cerró la Caja
// Local, sin depender del botón manual "Sincronizar" ni de recargar la
// página. No toca el mecanismo general de sync de sistema/datos.
let _unsubscribeCajaLocalEstado = null;
function iniciarListenerCajaLocal(){
  if(_unsubscribeCajaLocalEstado) return; // ya está escuchando, no duplicar
  try{
    _unsubscribeCajaLocalEstado = FS_CAJA_LOCAL_ESTADO.onSnapshot(function(doc){
      if(!doc.exists) return;
      // Ignorar la notificación que dispara mi propia acción en curso —
      // esa la maneja el código que la originó (confirmarAbrirCaja /
      // confirmarCerrarCaja), no este listener.
      if(_operacionCajaLocalPropiaEnCurso) return;
      const remoto = doc.data();
      const estaAbiertaLocalmente = !!(db.cajaActual && db.cajaActual.local);
      const cajaIdLocal = estaAbiertaLocalmente ? db.cajaActual.local.cajaId : null;
      if(remoto.estado==='abierta' && !estaAbiertaLocalmente){
        sincronizarCajaLocalCompleta();
        toast('🔓 Caja Local abierta'+(remoto.responsable?' por '+remoto.responsable:''));
      } else if(remoto.estado==='cerrada' && estaAbiertaLocalmente){
        db.cajaActual.local = null;
        if(typeof renderPanelCaja==='function') renderPanelCaja('local');
        if(typeof updateInicio==='function') updateInicio();
        toast('🔒 Caja Local cerrada desde otra computadora');
      } else if(remoto.estado==='abierta' && estaAbiertaLocalmente && remoto.cajaId!==cajaIdLocal){
        // Se cerró y se volvió a abrir una caja NUEVA mientras esta sesión
        // seguía con los datos de la anterior.
        sincronizarCajaLocalCompleta();
        toast('🔄 La Caja Local cambió desde otra computadora');
      }
    }, function(err){
      console.warn('Listener de Caja Local interrumpido:', err);
    });
  }catch(e){
    console.warn('No se pudo iniciar el listener de Caja Local:', e);
  }
}

// Paso 5, Etapa A: mantener db.listasPrecios sincronizado en vivo con Firestore mientras la pestaña está abierta, en vez de quedarse con la foto de cuan… (historial no publicado: 17-caja.md)
let _unsubscribeListasPrecios = null;
let _listasPreciosRemotoPendiente = null;
function iniciarListenerListasPrecios(){
  if(_unsubscribeListasPrecios) return; // ya está escuchando, no duplicar
  try{
    _unsubscribeListasPrecios = FS_LISTAS_PRECIOS.onSnapshot(function(doc){
      if(!doc.exists) return;
      const remoto = doc.data();
      if(!remoto || !Array.isArray(remoto.listas)) return;
      if(listaEditando){
        _listasPreciosRemotoPendiente = remoto.listas;
        return;
      }
      db.listasPrecios = remoto.listas;
      const modalListas = document.getElementById('modal-listas-precios');
      if(modalListas && modalListas.style.display==='flex') renderListasPrecios();
    }, function(err){
      console.warn('Listener de Listas de Precios interrumpido:', err);
    });
  }catch(e){
    console.warn('No se pudo iniciar el listener de Listas de Precios:', e);
  }
}

// Paso 5, Etapa A (tramo 2): mismo mecanismo que listasPrecios, aplicado ahora a productos, clientes, cuentaCorriente y pagosCC (historial no publicado: 17-caja.md)
var _unsubscribeDatosCompartidos = null;
var _pendientesSyncPorCampo = {};
function _modalAbierto(id){
  var el = document.getElementById(id);
  return !!(el && el.classList && el.classList.contains('open'));
}
function iniciarListenerDatosCompartidos(){
  // v158 — Trae TODO sistema/datos (antes solo productos/clientes/cta.cte.)
  // y lo combina con lo local sin pisar lo que todavía no se subió.
  if(_unsubscribeDatosCompartidos) return;
  try{
    _unsubscribeDatosCompartidos = FS_DOC.onSnapshot(function(doc){
      try{ _syncRecibirDeNube(doc.exists ? doc.data() : null); }
      catch(e){ console.error('Error combinando datos de la nube:', e); }
    }, function(err){
      console.warn('Listener de sistema/datos interrumpido:', err);
      _syncIndicador('pendiente');
    });
  }catch(e){
    console.warn('No se pudo iniciar el listener de datos compartidos:', e);
  }
}

function abrirModalAbrirCaja(canal){
  if(restaurarSiYaEstaMinimizado('modal-abrir-caja')) return;
  cajaCanal = canal;
  document.getElementById('mac-titulo').textContent = 'Abrir caja — '+(canal==='local'?'Local':'Envíos');
  document.getElementById('mac-obs').value = '';
  document.getElementById('mac-fecha').value = isoHoy();
  document.getElementById('mac-encargado').value = '';
  // Sugiere el turno según la hora real al abrir la caja (antes de las 15:00 → Mañana, de ahí en más → Tarde), para no depender de acordarse de cambiarlo… (historial no publicado: 17-caja.md)
  document.getElementById('mac-turno').value = (new Date().getHours() >= 15) ? 'Tarde' : 'Mañana';
  // Unifica v090 (turno automático, arriba) con v088 (botón "y renombrar" en el importador de precios, más abajo) (historial no publicado: 17-caja.md)
  const logoWrap = document.getElementById('mac-logo-wrap');
  if(logoWrap){
    const logo = db.config && db.config.listaLogo;
    logoWrap.innerHTML = logo ? `<img src="${logo}" style="width:100%;height:100%;object-fit:contain">` : '🛍️';
  }
  // Resetear modo manual
  macManualActivo=false;
  document.getElementById('mac-manual-wrap').style.display='none';
  document.getElementById('mac-billetes-tabla').style.display='table';
  document.getElementById('mac-manual-monto').value='';
  const btnManualMac=document.getElementById('mac-toggle-manual-btn');
  if(btnManualMac) btnManualMac.textContent='✏️ Escribir monto total';
  // Inicializar billetes
  const tbody = document.getElementById('mac-billetes-body');
  tbody.innerHTML = BILLETES.map(b=>`
    <tr>
      <td style="font-weight:500;font-family:'DM Mono',monospace">$${b.toLocaleString('es-AR')}</td>
      <td><input type="number" min="0" value="0" class="mac-billete" data-valor="${b}" oninput="calcMacBilletes()" style="width:80px;text-align:center"></td>
      <td class="subtotal mac-sub-${b}">$0</td>
    </tr>`).join('');
  // Inicializar cuentas
  document.getElementById('mac-cuentas-lista').innerHTML = CUENTAS_BANCO.map(c=>`
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border)">
      <span style="font-weight:500">🏦 ${c}</span>
      <input type="number" min="0" value="0" id="mac-cuenta-${c.replace(/ /g,'-')}" placeholder="$0" style="width:140px;text-align:right">
    </div>`).join('');
  // Mostrar pestaña cuentas solo para admin
  const esBtnCuentas = document.querySelector('#modal-abrir-caja .tab:nth-child(2)');
  if(esBtnCuentas){
    esBtnCuentas.style.display = usuarioActual === 'admin' ? '' : 'none';
  }
  calcMacBilletes();
  setTabAbrirCaja('efectivo', document.querySelector('#modal-abrir-caja .tab'));
  abrirModal('modal-abrir-caja');
}

function setTabAbrirCaja(tab, btn){
  document.querySelectorAll('#modal-abrir-caja .tab').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  document.getElementById('mac-efectivo').style.display = tab==='efectivo'?'block':'none';
  document.getElementById('mac-cuentas').style.display = tab==='cuentas'?'block':'none';
}

let macManualActivo=false;
function toggleMacManual(){
  macManualActivo=!macManualActivo;
  document.getElementById('mac-manual-wrap').style.display=macManualActivo?'block':'none';
  document.getElementById('mac-billetes-tabla').style.display=macManualActivo?'none':'table';
  document.getElementById('mac-toggle-manual-btn').textContent=macManualActivo?'🧮 Contar billetes':'✏️ Escribir monto total';
  calcMacBilletes();
}

function calcMacBilletes(){
  let total = 0;
  if(macManualActivo){
    total = +document.getElementById('mac-manual-monto').value||0;
  } else {
    document.querySelectorAll('.mac-billete').forEach(inp=>{
      const valor = +inp.dataset.valor;
      const cant = +inp.value||0;
      const sub = cant*valor;
      total += sub;
      const el = document.querySelector('.mac-sub-'+valor);
      if(el)el.textContent = fmt(sub);
    });
  }
  document.getElementById('mac-billetes-total').textContent = fmt(total);
  return total;
}

async function confirmarAbrirCaja(){
  const efectivo = calcMacBilletes();
  const cuentas = {};
  CUENTAS_BANCO.forEach(c=>{
    const el = document.getElementById('mac-cuenta-'+c.replace(/ /g,'-'));
    cuentas[c] = el?+el.value||0:0;
  });
  const fechaIso = document.getElementById('mac-fecha').value || isoHoy();
  const fechaFormateada = isoFecha(fechaIso);
  const aperturaHora = hora();
  const turno = document.getElementById('mac-turno')?document.getElementById('mac-turno').value:'';
  const encargado = document.getElementById('mac-encargado').value;
  const obs = document.getElementById('mac-obs').value;

  let cajaIdNueva=null;
  if(cajaCanal==='local'){
    // Caja Local: apertura atómica vía Firestore antes de escribir nada localmente (historial no publicado: 17-caja.md)
    const btnConfirmar=document.querySelector('#modal-abrir-caja .btn-primary');
    if(btnConfirmar) btnConfirmar.disabled=true;
    const resultado = await abrirCajaLocalTransaccional(fechaFormateada, encargado, aperturaHora);
    if(btnConfirmar) btnConfirmar.disabled=false;
    if(!resultado.ok){
      if(resultado.motivo==='YA_ABIERTA'){
        const resp=resultado.datosCajaAbierta&&resultado.datosCajaAbierta.responsable;
        alert('La Caja Local ya está abierta desde otra computadora'+(resp?' ('+resp+')':'')+'. Vas a ver esa misma caja.');
        sincronizarCajaLocalCompleta();
        cerrarModal('modal-abrir-caja');
        renderCaja();
        if(typeof renderPanelCaja==='function') renderPanelCaja('local');
      } else {
        alert('No se pudo confirmar con el servidor que la Caja Local esté disponible (sin conexión). Probá de nuevo cuando tengas internet.');
      }
      return;
    }
    cajaIdNueva=resultado.cajaId;
  }

  db.cajaActual[cajaCanal] = {
    fecha: fechaFormateada,
    apertura: aperturaHora,
    turno,
    encargado,
    inicial: efectivo,
    cuentas: cuentas,
    obs
  };
  if(cajaIdNueva) db.cajaActual[cajaCanal].cajaId=cajaIdNueva;
  // Sincronizar con el sistema unificado de saldos por cuenta
  if(!db.saldosCuentas) db.saldosCuentas={};
  db.saldosCuentas[cajaCanal==='local'?'Efectivo Local':'Efectivo Envíos'] = efectivo;
  Object.entries(cuentas).forEach(([nombre,monto])=>{
    if(monto>0) db.saldosCuentas[nombre]=monto;
  });
  guardarDB();
  cerrarModal('modal-abrir-caja');
  renderCaja();
  updateInicio();
  if(typeof renderPanelCaja==='function') renderPanelCaja(cajaCanal);
  toast('Caja '+cajaCanal+' abierta con '+fmt(efectivo)+' en efectivo');
}

// Botón de apertura usa nuevo modal
function abrirCaja(canal){
  if(canal!=='local'){ console.warn('Caja '+canal+' no existe — la única caja con apertura/cierre es Caja Local.'); return; }
  abrirModalAbrirCaja(canal);
}


// ── NUEVA LÓGICA DE CAJA ──

// Período real de una caja (fecha+hora de apertura → fecha+hora de cierre), en vez de asumir "todo es de hoy" (isoHoy()) o "apertura y cierre son el mis… (historial no publicado: 17-caja.md)

// Normaliza una fecha de caja a ISO (yyyy-mm-dd). cierre.fecha puede
// haber quedado guardada como "D/M/YYYY" (bug de isoFecha() al abrir,
// no corregido acá — es un cambio aparte) o ya en ISO. No reescribe
// nada en la base, solo normaliza el valor en el momento de leer.
function normalizarFechaCaja(f){
  if(!f) return f;
  return f.includes('/')
    ? f.split('/').reverse().map(function(p,i){return i===0?p:(p.length<2?'0'+p:p);}).join('-')
    : f;
}

// Fecha del día calendario siguiente, en ISO.
function sumarUnDiaISO(fechaISO){
  const d = new Date(fechaISO+'T00:00:00');
  d.setDate(d.getDate()+1);
  return d.toISOString().split('T')[0];
}

// Arma el período {inicio, fin} de una caja, en formato "YYYY-MM-DDTHH:MM"
// (comparable como texto). fin=null si la caja sigue abierta (sin límite
// superior — todo desde la apertura hasta ahora le pertenece, ya que solo
// puede haber una caja abierta por canal a la vez).
// - fechaCierreExplicita: si existe (cierres nuevos, ver confirmarCerrarCaja),
//   se usa directo, sin adivinar nada.
// - Si no existe (cierres viejos, como el del 27/08 ya reparado) y hay
//   horaCierre: se aplica la heurística "si la hora de cierre es MENOR a
//   la de apertura, el cierre fue al día calendario siguiente" — cubre el
//   caso normal de una caja olvidada una noche. Si la caja quedó abierta
//   2 o más días, esta heurística asumiría un solo día de más; por eso,
//   de acá en más, los cierres nuevos guardan fechaCierre explícita y no
//   dependen de esto.
function calcularPeriodoCaja(fechaAperturaRaw, horaApertura, horaCierre, fechaCierreExplicitaRaw){
  const fechaAperturaISO = normalizarFechaCaja(fechaAperturaRaw);
  const inicio = fechaAperturaISO+'T'+(horaApertura||'00:00');
  if(!horaCierre) return {inicio, fin:null}; // caja todavía abierta
  let fechaCierreISO;
  if(fechaCierreExplicitaRaw){
    fechaCierreISO = normalizarFechaCaja(fechaCierreExplicitaRaw);
  } else if(horaCierre < (horaApertura||'00:00')){
    fechaCierreISO = sumarUnDiaISO(fechaAperturaISO); // heurística: cruzó medianoche
  } else {
    fechaCierreISO = fechaAperturaISO; // caso normal, mismo día
  }
  const fin = fechaCierreISO+'T'+horaCierre;
  return {inicio, fin};
}

// Chequea si una fecha+hora de una operación (venta, gasto, pago, etc.)
// cae dentro de un período {inicio, fin} ya calculado.
function dentroDelPeriodoCaja(fecha, hora, periodo){
  const dt = (fecha||'')+'T'+(hora||'00:00');
  if(dt < periodo.inicio) return false;
  if(periodo.fin!==null && dt > periodo.fin) return false;
  return true;
}

// Centraliza el cálculo de "efectivo esperado" en Caja Local/Envíos desde la apertura del turno actual (historial no publicado: 17-caja.md)
// v161 — cajaCerrada (opcional): un cierre guardado en db.cajas[canal]; se calcula con la MISMA cuenta, sobre su período real.
function calcularEsperadoCaja(canal, cajaCerrada){
  const actual = cajaCerrada || db.cajaActual[canal];
  const apertura = actual ? (actual.apertura||'00:00') : '00:00';
  const ini = actual ? (actual.inicial||0) : 0;
  const periodo = cajaCerrada
    ? calcularPeriodoCaja(cajaCerrada.fecha, apertura, cajaCerrada.cierre||'23:59', cajaCerrada.fechaCierre)
    : (actual ? calcularPeriodoCaja(actual.fecha, apertura, null, null) : {inicio:isoHoy()+'T00:00', fin:null});
  // Se excluyen esCierreCaja: son "cierres de caja" viejos guardados
  // como venta falsa, no ventas reales — no deben aportar a ningún
  // desglose (ni al de forma de pago que arma renderPanelCaja más abajo).
  const hd = db.ventas.filter(v=>v.canal===canal&&v.estado!=='anulada'&&!v.esCierreCaja&&dentroDelPeriodoCaja(v.fecha,v.hora,periodo));
  // Piezas separadas de ventas vs (historial no publicado: 17-caja.md)
  const ventasEf = hd.reduce((a,v)=>a+efectivoDeVenta(v),0);
  const ventasDig = hd.reduce((a,v)=>a+digitalDeVenta(v),0);
  const pagosCCPeriodo = (db.pagosCC||[]).filter(p=>p.canal===canal&&dentroDelPeriodoCaja(p.fecha,p.hora,periodo));
  // p.monto+p.montoRecargo (en vez de solo p.monto): el capital aplicado a la deuda sigue siendo p.monto (eso no cambia, ver aplicarDistribucionCobroVenta… (historial no publicado: 17-caja.md)
  const pagosCCEf = pagosCCPeriodo.filter(p=>p.medio==='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  const pagosCCDig = pagosCCPeriodo.filter(p=>p.medio!=='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  // saldo a favor generado en este período (dinero que entró pero no corresponde a ninguna venta ni deuda): el efectivo entra al esperado de caja igual qu… (historial no publicado: 17-caja.md)
  const saldoFavorMovs = (db.saldosAFavor||[]).filter(m=>m.tipo==='generado' && !m.anulado && (m.canal||'local')===canal && dentroDelPeriodoCaja(m.fecha,m.hora,periodo));
  const saldoFavorEf = saldoFavorMovs.reduce((a,m)=>a+(m.medios||[]).filter(x=>x.medio==='Efectivo').reduce((b,x)=>b+x.monto,0),0);
  const ef = ventasEf + pagosCCEf + saldoFavorEf;
  const dig = ventasDig;
  // gastosLista se separa del reduce puramente para poder reusar la MISMA lista filtrada en el drill-down de Caja Local (ver abrirDetalleCajaBucket) sin d… (historial no publicado: 17-caja.md)
  const gastosLista = (db.gastos||[]).filter(g=>(g.canal===canal||g.canal==='general')&&g.desdeCaja&&dentroDelPeriodoCaja(g.fecha,g.hora,periodo));
  const gastos = gastosLista.reduce((a,g)=>a+g.monto,0);
  const movs = (db.movimientosCaja||[]).filter(m=>m.canal===canal&&dentroDelPeriodoCaja(m.fecha,m.hora,periodo));
  const ingresos = movs.filter(m=>m.tipo==='ingreso').reduce((a,m)=>a+m.monto,0);
  const retiros = movs.filter(m=>m.tipo==='retiro').reduce((a,m)=>a+m.monto,0);
  const esperado = ini+ef+ingresos-gastos-retiros;
  // Campos NUEVOS, puramente aditivos, para separar en el Resumen del turno "lo que se vendió" de "lo que se cobró" de "lo que quedó pendiente" — sin toca… (historial no publicado: 17-caja.md)
  const totalVendidoTurno = hd.reduce((a,v)=>a+v.total,0);
  const perdonadoTurno = hd.reduce((a,v)=>a+(v.diferenciaPerdonada||0),0);
  // Distingue, dentro de los cobros de cta. cte. de este período, cuáles
  // corresponden a una deuda de una venta de ESTE MISMO turno (pago
  // parcial cobrado al momento o cobrado más tarde el mismo turno) de
  // cuáles son genuinamente cobros de deudas de turnos anteriores.
  const ventasHoyIds = new Set(hd.map(v=>v.id));
  const pagosCCHoy = pagosCCPeriodo.filter(p=>p.ventaId && ventasHoyIds.has(p.ventaId));
  const pagosCCAnterior = pagosCCPeriodo.filter(p=>!(p.ventaId && ventasHoyIds.has(p.ventaId)));
  // mismo criterio que pagosCCEf/pagosCCDig arriba: se incluye el recargo (||0 para no afectar pagosCC viejos)… (historial no publicado: 17-caja.md)
  const pagosCCHoyEf = pagosCCHoy.filter(p=>p.medio==='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  const pagosCCHoyDig = pagosCCHoy.filter(p=>p.medio!=='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  const cobrosAnteriorEf = pagosCCAnterior.filter(p=>p.medio==='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  const cobrosAnteriorDig = pagosCCAnterior.filter(p=>p.medio!=='Efectivo').reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  const cobradoHoyEf = ventasEf + pagosCCHoyEf;
  const cobradoHoyDig = ventasDig + pagosCCHoyDig;
  const saldoUsadoTurno = hd.reduce((a,v)=>a+(v.saldoAFavorUsado||0),0); // v6
  const deudaNuevaTurno = Math.round((totalVendidoTurno - cobradoHoyEf - cobradoHoyDig - perdonadoTurno - saldoUsadoTurno)*100)/100;
  return {apertura, ini, hd, ef, dig, gastos, movs, ingresos, retiros, esperado,
    periodo, ventasEf, ventasDig, pagosCCEf, pagosCCDig, pagosCCTotal: pagosCCEf+pagosCCDig, saldoFavorEf,
    totalVendidoTurno, perdonadoTurno, cobradoHoyEf, cobradoHoyDig, cobrosAnteriorEf, cobrosAnteriorDig, deudaNuevaTurno,
    // puramente aditivo, para el drill-down de Caja Local: la lista de gastos que ya compone "gastos" arriba, y el mismo pagosCCPeriodo que ya se usaba inte… (historial no publicado: 17-caja.md)
    gastosLista, pagosCCPeriodo};
}

// Corrección real de cálculo (bug encontrado, no solo visual): antes se clasificaba cada venta ENTERA por un solo string (v.pago), que en un pago COMBIN… (historial no publicado: 17-caja.md)
function desglosarMediosDePagoCaja(canal, hd, periodo){
  // monto: montoAMoverPorPago(p) en vez de p.monto, para que el desglose por medio (totalTarjetas/totalMP/totalTransf) incluya el recargo de tarjeta de cr… (historial no publicado: 17-caja.md)
  const fragmentosPago = hd.flatMap(v=>{
    const pagos = (v.pagos && v.pagos.length) ? v.pagos : reconstruirPagosLegacy(v);
    return pagos.map(p=>({medio: medioLegacyDesdePago(p), monto: montoAMoverPorPago(p), ventaId:v.id, clienteId:v.clienteId, fecha:v.fecha, hora:v.hora}));
  });
  // ídem para los cobros de cta (historial no publicado: 17-caja.md)
  const pagosCC2 = (db.pagosCC||[]).filter(p=>p.medio!=='Efectivo'&&p.canal===canal&&dentroDelPeriodoCaja(p.fecha,p.hora,periodo))
    .map(p=>Object.assign({}, p, {monto: p.monto+(p.montoRecargo||0)}))
    // la parte NO efectivo de un saldo a favor generado entra al desglose por medio igual que un cobro de cta (historial no publicado: 17-caja.md)
    .concat((db.saldosAFavor||[]).filter(m=>m.tipo==='generado'&&!m.anulado&&(m.canal||'local')===canal&&dentroDelPeriodoCaja(m.fecha,m.hora,periodo))
      .flatMap(m=>(m.medios||[]).filter(x=>x.medio!=='Efectivo').map(x=>({medio:x.medio, monto:x.monto, ventaId:m.ventaId, clienteId:m.clienteId, fecha:m.fecha, hora:m.hora}))));
  const esMP = p => /MP/i.test(p);
  const esTarjeta = p => /^Tarjeta/.test(p||''); // v161: débito y crédito
  const esTransfBanco = p => !esTarjeta(p) && p!=='Efectivo' && p!=='Proveedor' && !esMP(p);
  const sumaMedio = pred => [...fragmentosPago.filter(f=>pred(f.medio)).map(f=>f.monto),...pagosCC2.filter(p=>pred(p.medio)).map(p=>p.monto)].reduce((a,b)=>a+b,0);
  // Detalle por movimiento (ventas + pagosCC), puramente aditivo: no cambia ninguno de los 3 totales de siempre, solo junta la lista de movimientos que lo… (historial no publicado: 17-caja.md)
  const detalleMedio = pred => [
    ...fragmentosPago.filter(f=>pred(f.medio)).map(f=>({tipo:'venta', ventaId:f.ventaId, clienteId:f.clienteId, fecha:f.fecha, hora:f.hora, medio:f.medio, monto:f.monto})),
    ...pagosCC2.filter(p=>pred(p.medio)).map(p=>({tipo:'pago', ventaId:p.ventaId||null, clienteId:p.clienteId, fecha:p.fecha, hora:p.hora, medio:p.medio, monto:p.monto}))
  ];
  return {
    totalTarjetas: sumaMedio(esTarjeta), totalMP: sumaMedio(esMP), totalTransf: sumaMedio(esTransfBanco),
    detalleTarjetas: detalleMedio(esTarjeta), detalleMP: detalleMedio(esMP), detalleTransf: detalleMedio(esTransfBanco)
  };
}
// Drill-down de solo lectura para Caja Local: no cambia ni un cálculo de calcularEsperadoCaja()/desglosarMediosDePagoCaja() — junta lo que esas mismas f… (historial no publicado: 17-caja.md)
function abrirDetalleCajaBucket(tipo, canal, idxCierre){
  const cajaCerrada = (idxCierre!==undefined && idxCierre!==null) ? db.cajas[canal][idxCierre] : null;
  const {hd, pagosCCPeriodo, gastosLista, periodo} = calcularEsperadoCaja(canal, cajaCerrada);
  const {detalleTransf, detalleTarjetas, detalleMP} = desglosarMediosDePagoCaja(canal, hd, periodo);
  const titulos = {
    efectivo:'💵 Efectivo — ventas y cobros del turno',
    transferencias:'🏦 Transferencias del turno',
    tarjetas:'💳 Tarjetas del turno',
    mp:'💳 Mercado Pago del turno',
    gastos:'🧾 Gastos del turno'
  };
  const tituloEl=document.getElementById('detalle-caja-bucket-titulo');
  if(tituloEl) tituloEl.textContent = titulos[tipo]||'Detalle';
  const body=document.getElementById('detalle-caja-bucket-body');
  if(!body) return;

  if(tipo==='gastos'){
    body.innerHTML = !gastosLista.length ? '<div class="empty">Sin gastos en este turno</div>' :
      '<div class="table-wrap"><table><thead><tr><th>Hora</th><th>Categoría</th><th>Descripción</th><th>Importe</th></tr></thead><tbody>'+
      [...gastosLista].sort((a,b)=>(a.hora||'').localeCompare(b.hora||'')).map(g=>`<tr>
        <td>${g.hora||'—'}</td>
        <td>${g.cat||'—'}</td>
        <td style="color:var(--text2)">${g.desc||'—'}</td>
        <td style="font-family:monospace;font-weight:600;color:var(--red-text)">${fmt(g.monto)}</td>
      </tr>`).join('')+'</tbody></table></div>';
    abrirModal('modal-detalle-caja-bucket');
    return;
  }

  let items=[];
  if(tipo==='efectivo'){
    // Mismo criterio que ya usa "ef"/ventasEf del panel: efectivoDeVenta()
    // recorre v.pagos, nunca v.total — más los cobros de cta.cte. en
    // efectivo del período (pagosCCPeriodo, ya calculado arriba).
    items = [
      ...hd.filter(v=>efectivoDeVenta(v)>0).map(v=>({tipo:'venta', ventaId:v.id, clienteId:v.clienteId, hora:v.hora, monto:efectivoDeVenta(v)})),
      ...pagosCCPeriodo.filter(p=>p.medio==='Efectivo').map(p=>({tipo:'pago', ventaId:p.ventaId||null, clienteId:p.clienteId, hora:p.hora, monto:p.monto+(p.montoRecargo||0)})),
      // v161 — el efectivo que quedó como saldo a favor también entra al cajón
      ...(db.saldosAFavor||[]).filter(m=>m.tipo==='generado'&&!m.anulado&&(m.canal||'local')===canal&&dentroDelPeriodoCaja(m.fecha,m.hora,periodo))
        .flatMap(m=>(m.medios||[]).filter(x=>x.medio==='Efectivo').map(x=>({tipo:'saldo', ventaId:m.ventaId||null, clienteId:m.clienteId, hora:m.hora, monto:x.monto})))
    ];
  } else if(tipo==='transferencias'){ items=detalleTransf; }
  else if(tipo==='tarjetas'){ items=detalleTarjetas; }
  else if(tipo==='mp'){ items=detalleMP; }

  items.sort((a,b)=>(a.hora||'').localeCompare(b.hora||''));
  if(!items.length){ body.innerHTML='<div class="empty">Sin movimientos</div>'; abrirModal('modal-detalle-caja-bucket'); return; }
  body.innerHTML='<div class="table-wrap"><table><thead><tr><th>Hora</th><th>Cliente</th><th>Concepto</th><th>Importe</th></tr></thead><tbody>'+
    items.map(it=>{
      const cli=it.clienteId?db.clientes.find(c=>c.id===it.clienteId):null;
      const concepto = it.ventaId
        ? `<span style="cursor:pointer;text-decoration:underline" onclick="verComprobanteVentaApilado(${it.ventaId})" title="Ver detalle completo de la venta">${it.tipo==='venta'?'Venta':it.tipo==='saldo'?'Saldo a favor — venta':'Cobro deuda — venta'} #${it.ventaId}</span>`
        : 'Cobro de deuda de cuenta corriente';
      return `<tr>
        <td>${it.hora||'—'}</td>
        <td>${cli?cli.nombre:'Consumidor final'}</td>
        <td>${concepto}</td>
        <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${fmt(it.monto)}</td>
      </tr>`;
    }).join('')+'</tbody></table></div>';
  abrirModal('modal-detalle-caja-bucket');
}
// ══════════════════════════════════════════════════════════════════
// v161 — RESUMEN DE CAJA ÚNICO (caja abierta, al cerrar y caja cerrada)
// Tres bloques, cada número una sola vez:
//  1) Ventas del turno: vendido / cobrado / a cuenta corriente.
//  2) Plata que entró: tabla por medio de pago (ventas | cobro deudas |
//     saldo a favor | total).
//  3) Efectivo en el cajón: inicial + entró en efectivo + ingresos −
//     gastos − retiros = tendría que haber (+ contado y diferencia).
// Usa SIEMPRE calcularEsperadoCaja(), así abierta y cerrada coinciden.
// ══════════════════════════════════════════════════════════════════
function grupoMedioCaja(medio){
  if(medio==='Efectivo') return 'efectivo';
  if(/^Tarjeta/.test(medio||'')) return 'tarjetas'; // débito y crédito
  if(medio==='Proveedor') return null;
  if(/MP/i.test(medio||'')) return 'mp';
  return 'transferencias';
}
// r = resultado de calcularEsperadoCaja(canal, caja)
function tablaMediosCaja(canal, r){
  const filas={efectivo:{ventas:0,deudas:0,saldo:0}, transferencias:{ventas:0,deudas:0,saldo:0}, tarjetas:{ventas:0,deudas:0,saldo:0}, mp:{ventas:0,deudas:0,saldo:0}};
  const sumar=(medio,col,monto)=>{ const g=grupoMedioCaja(medio); if(g&&filas[g]) filas[g][col]+=monto||0; };
  const idsTurno=new Set(r.hd.map(v=>v.id));
  // Ventas: efectivo con efectivoDeVenta() (mismo criterio que el esperado), el resto por cada pago
  r.hd.forEach(v=>{
    filas.efectivo.ventas+=efectivoDeVenta(v);
    const pagos=(v.pagos&&v.pagos.length)?v.pagos:reconstruirPagosLegacy(v);
    pagos.forEach(p=>{ const m=medioLegacyDesdePago(p); if(m!=='Efectivo') sumar(m,'ventas',montoAMoverPorPago(p)); });
  });
  // Cobros de cuenta corriente: de ventas de este turno → "ventas"; el resto → "cobro deudas"
  (r.pagosCCPeriodo||[]).forEach(p=>{
    const monto=p.monto+(p.montoRecargo||0);
    sumar(p.medio, (p.ventaId&&idsTurno.has(p.ventaId))?'ventas':'deudas', monto);
  });
  // Saldo a favor que dejaron clientes en este turno
  (db.saldosAFavor||[]).filter(m=>m.tipo==='generado'&&!m.anulado&&(m.canal||'local')===canal&&dentroDelPeriodoCaja(m.fecha,m.hora,r.periodo))
    .forEach(m=>(m.medios||[]).forEach(x=>sumar(x.medio,'saldo',x.monto)));
  const red=n=>Math.round(n*100)/100;
  Object.values(filas).forEach(f=>{ f.ventas=red(f.ventas); f.deudas=red(f.deudas); f.saldo=red(f.saldo); f.total=red(f.ventas+f.deudas+f.saldo); });
  const tot={ventas:0,deudas:0,saldo:0,total:0};
  Object.values(filas).forEach(f=>{ tot.ventas+=f.ventas; tot.deudas+=f.deudas; tot.saldo+=f.saldo; tot.total+=f.total; });
  Object.keys(tot).forEach(k=>tot[k]=red(tot[k]));
  return {filas, tot};
}
// opts: {idxCierre (si es una caja cerrada), cierre (el objeto guardado), modo:'abierta'|'cerrando'|'cerrada'}
function htmlResumenCaja(canal, r, opts){
  opts=opts||{};
  const idxArg = (opts.idxCierre!==undefined && opts.idxCierre!==null) ? ','+opts.idxCierre : '';
  const titulo=(n,t)=>`<p style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin:0 0 8px;display:flex;align-items:center;gap:8px"><span style="background:var(--text);color:var(--surface);border-radius:50%;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;letter-spacing:0">${n}</span>${t}</p>`;
  const mono="font-family:'DM Mono',monospace";

  // ── 1) Ventas del turno
  const cobrado=Math.round((r.cobradoHoyEf+r.cobradoHoyDig)*100)/100;
  const saldoUsado=r.hd.reduce((a,v)=>a+(v.saldoAFavorUsado||0),0);
  const celda=(label,val,color)=>`<div style="flex:1;min-width:110px;padding:10px 12px;border-left:1px solid var(--border)"><div style="font-size:11px;color:var(--text2);white-space:nowrap">${label}</div><div style="font-size:17px;font-weight:600;margin-top:2px;${mono};color:${color}">${fmt(val)}</div></div>`;
  const bloque1 = titulo(1,'Ventas del turno')+
    `<div style="display:flex;flex-wrap:wrap;border:1px solid var(--border);border-radius:var(--radius-lg);overflow:hidden;margin-left:0">
      <div style="flex:1;min-width:110px;padding:10px 12px"><div style="font-size:11px;color:var(--text2)">Vendido <span style="color:var(--text3)">(${r.hd.length} venta${r.hd.length===1?'':'s'})</span></div><div style="font-size:17px;font-weight:600;margin-top:2px;${mono}">${fmt(r.totalVendidoTurno)}</div></div>
      ${celda('Cobrado',cobrado,'var(--green-text)')}
      ${celda('A cuenta corriente',Math.max(0,r.deudaNuevaTurno),'var(--deuda)')}
      ${r.perdonadoTurno>0?celda('Perdonado',r.perdonadoTurno,'var(--text3)'):''}
      ${saldoUsado>0?celda('Pagado con saldo a favor',saldoUsado,'var(--text2)'):''}
    </div>`;

  // ── 2) Plata que entró
  const {filas, tot}=tablaMediosCaja(canal, r);
  const conSaldo=tot.saldo>0;
  const nombres={efectivo:'💵 Efectivo', transferencias:'🏦 Transferencias', tarjetas:'💳 Tarjetas', mp:'💳 Mercado Pago'};
  const td=(v,extra)=>`<td style="padding:6px 12px;text-align:right;${mono};font-size:13px;${extra||''}">${v?fmt(v):'—'}</td>`;
  const filasHtml=Object.keys(nombres).filter(k=>k==='efectivo'||filas[k].total>0).map(k=>{
    const f=filas[k]; const apagada=f.total===0?'opacity:.45;':'';
    return `<tr style="cursor:pointer;${apagada}" onclick="abrirDetalleCajaBucket('${k}','${canal}'${idxArg})" title="Ver qué ventas y cobros forman este total">
      <td style="padding:6px 12px;color:var(--text2);white-space:nowrap">${nombres[k]}</td>${td(f.ventas)}${td(f.deudas)}${conSaldo?td(f.saldo):''}${td(f.total,'font-weight:600;color:var(--text)')}</tr>`;
  }).join('');
  const th=(t,izq)=>`<th style="font-size:10px;font-weight:500;color:var(--text3);text-align:${izq?'left':'right'};padding:9px 12px 4px;text-transform:uppercase;letter-spacing:.04em;background:none;border:none">${t}</th>`;
  const bloque2 = titulo(2,'Plata que entró')+
    `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;background:var(--bg2);border-radius:var(--radius-lg);overflow:hidden">
      <thead><tr>${th('Medio',true)}${th('Ventas')}${th('Cobro deudas')}${conSaldo?th('Saldo a favor'):''}${th('Total')}</tr></thead>
      <tbody>${filasHtml}
      <tr style="border-top:1px solid var(--border2);font-weight:700">
        <td style="padding:9px 12px">Total</td>${td(tot.ventas,'font-weight:700')}${td(tot.deudas,'font-weight:700')}${conSaldo?td(tot.saldo,'font-weight:700'):''}${td(tot.total,'font-weight:700')}</tr>
      </tbody></table></div>
    <div style="font-size:11px;color:var(--text3);margin-top:6px">Tocá una fila para ver qué ventas y cobros la forman.</div>`;

  // ── 3) Efectivo en el cajón
  const fila=(label,val,signo,color,clic)=>{
    const apagada=!val&&signo?'opacity:.45;':'';
    return `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 16px;${apagada}${clic?'cursor:pointer;':''}"${clic?` onclick="${clic}" title="Ver detalle"`:''}>
      <span style="font-size:13px;color:var(--text2)">${label}</span>
      <span style="font-size:14px;font-weight:600;${mono};color:${color||'var(--text)'}">${signo||''}${fmt(val)}</span></div>`;
  };
  let pieCierre='';
  if(opts.modo==='cerrada' && opts.cierre && opts.cierre.contado!==undefined){
    const c=opts.cierre;
    const dif=Math.round((c.contado-r.esperado)*100)/100;
    const estilo=dif===0?'background:var(--green-bg);color:var(--green-text)':dif>0?'background:var(--blue-bg);color:var(--blue-text)':'background:var(--red-bg);color:var(--red-text)';
    const texto=dif===0?'✓ Cuadra':dif>0?'Sobran '+fmt(dif):'Faltan '+fmt(Math.abs(dif));
    const cambio=(typeof c.total==='number' && Math.abs(c.total-r.esperado)>=1)
      ? `<div style="font-size:11px;color:var(--text3);padding:0 16px 10px">Al cerrar se esperaban ${fmt(c.total)} (diferencia en ese momento: ${fmt(c.diferencia||0)}). Cambió porque después se corrigieron ventas, cobros o gastos de esta caja.</div>`:'';
    pieCierre=`<div style="margin-top:10px;border:1px solid var(--border2);border-radius:var(--radius-lg);overflow:hidden">
      <div style="display:flex;justify-content:space-between;padding:9px 16px"><span style="color:var(--text2)">Contaste</span><span style="${mono};font-weight:600">${fmt(c.contado)}</span></div>
      <div style="display:flex;justify-content:space-between;padding:9px 16px;font-weight:700;${estilo}"><span>Diferencia</span><span style="${mono}">${texto}</span></div>
      ${cambio}</div>`;
  }
  const bloque3 = titulo(3,'Efectivo en el cajón')+
    `<div style="background:var(--bg2);border-radius:var(--radius-lg);overflow:hidden">
      <div style="height:8px"></div>
      ${fila('Efectivo inicial', r.ini)}
      ${fila('Entró en efectivo <span style="color:var(--text3)">(fila 💵)</span>', r.ef, '+', 'var(--green-text)')}
      ${fila('Ingresos', r.ingresos, '+', 'var(--green-text)')}
      ${fila('Gastos pagados de la caja', r.gastos, '−', 'var(--red-text)', r.gastos>0?`abrirDetalleCajaBucket('gastos','${canal}'${idxArg})`:'')}
      ${fila('Retiros', r.retiros, '−', 'var(--red-text)')}
      <div style="background:var(--blue-bg);color:var(--blue-text);padding:14px 16px;display:flex;justify-content:space-between;align-items:center;margin-top:6px">
        <span style="font-size:13px">Tendría que haber</span>
        <span style="font-size:24px;font-weight:700;${mono}">${fmt(r.esperado)}</span>
      </div>
    </div>${pieCierre}`;

  return `<div style="display:flex;flex-direction:column;gap:20px;max-width:760px"><div>${bloque1}</div><div>${bloque2}</div><div>${bloque3}</div></div>`;
}

function renderPanelCaja(canal){
  if(canal!=='local') return; // v020 — única caja con panel es Caja Local
  const abierta = !!db.cajaActual[canal];
  const cerradaDiv = document.getElementById('caja-'+canal+'-cerrada');
  const abiertaDiv = document.getElementById('caja-'+canal+'-abierta');
  const badge = document.getElementById('badge-'+canal);
  
  if(cerradaDiv) cerradaDiv.style.display = abierta ? 'none' : 'block';
  if(abiertaDiv) abiertaDiv.style.display = abierta ? 'block' : 'none';
  
  if(badge){
    badge.className = 'caja-estado ' + (abierta ? 'caja-open' : 'caja-closed');
    const turnoTxt = abierta && db.cajaActual[canal].turno ? ' — Turno '+db.cajaActual[canal].turno : '';
    const encargadoTxt = abierta && db.cajaActual[canal].encargado ? ' — '+db.cajaActual[canal].encargado : '';
    badge.textContent = abierta ? '● Abierta desde ' + db.cajaActual[canal].apertura + turnoTxt + encargadoTxt : '○ Cerrada — ' + (canal==='local'?'Local':'Envíos');
  }
  
  if(abierta){
    const {ini, hd, ef, dig, gastos:gastosHoy, movs:movsHoy, ingresos:ingresosHoy, retiros:retirosHoy, esperado:efectivoDisp,
      periodo, ventasEf, ventasDig, pagosCCTotal,
      totalVendidoTurno, perdonadoTurno, cobradoHoyEf, cobradoHoyDig, cobrosAnteriorEf, cobrosAnteriorDig, deudaNuevaTurno} = calcularEsperadoCaja(canal);
    const apertura = db.cajaActual[canal].apertura||'00:00';
    
    if(canal==='local'){
      const resumenEl = document.getElementById('local-resumen-turno');
      if(resumenEl){
        resumenEl.innerHTML = htmlResumenCaja(canal, calcularEsperadoCaja(canal), {modo:'abierta'}); // v161
      }
      // Historial cronológico unificado del turno
      const histEl = document.getElementById('local-historial-turno');
      if(histEl){
        const eventos=[];
        hd.forEach(v=>{
          const cli=db.clientes.find(c=>c.id===v.clienteId);
          const accVenta=`<button class="btn" style="padding:3px 8px;font-size:11px" onclick="verComprobanteVenta(${v.id})" title="Ver">👁</button>`+
            `<button class="btn" style="padding:3px 8px;font-size:11px" onclick="abrirEditarVenta(${v.id})" title="Editar">✏️</button>`+
            // Mismo botón que ya existe en la pantalla Ventas; acá faltaba porque esta lista (Historial del turno) tiene su propio armado de botones por evento, sep… (historial no publicado: 17-caja.md)
            ((v.canal==='local'&&v.estado!=='anulada')?`<button class="btn" style="padding:3px 8px;font-size:11px" onclick="abrirModalPasarAEnvios(${v.id})" title="Pasar a Envíos">📦</button>`:'')+
            `<button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="anularVenta(${v.id})" title="Anular">✕</button>`;
          // Una venta a Cuenta Corriente (estado 'pendiente') todavía no generó ningún ingreso de caja — el cobro real, si llega, se registra aparte como "Cobro C… (historial no publicado: 17-caja.md)
          if(v.estado==='pendiente'){
            eventos.push({hora:v.hora||'00:00',tipo:'Cta. Cte.',pendiente:true,monto:v.total,label:(cli?cli.nombre:'Consumidor final')+' — Pendiente de pago',accion:accVenta});
          } else {
            eventos.push({hora:v.hora||'00:00',tipo:'Venta',signo:1,monto:v.total,label:(cli?cli.nombre:'Consumidor final')+' — '+v.pago,accion:accVenta});
          }
        });
        (db.gastos||[]).filter(g=>g.fecha===isoHoy()&&(g.canal==='local'||g.canal==='general')&&g.desdeCaja&&(g.hora||'00:00')>=apertura).forEach(g=>{
          eventos.push({hora:g.hora||'00:00',tipo:'Gasto',signo:-1,monto:g.monto,label:g.desc||g.cat,accion:`<button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="eliminarGasto(${g.id})">✕</button>`});
        });
        movsHoy.forEach(m=>{
          eventos.push({hora:m.hora||'00:00',tipo:m.tipo==='ingreso'?'Ingreso':'Retiro',signo:m.tipo==='ingreso'?1:-1,monto:m.monto,label:m.desc,accion:''});
        });
        (db.pagosCC||[]).filter(p=>p.fecha===isoHoy()&&p.canal===canal&&(p.hora||'00:00')>=apertura).forEach(p=>{
          const cli=db.clientes.find(c=>c.id===p.clienteId);
          eventos.push({hora:p.hora||'00:00',tipo:'Cobro CC',signo:1,monto:p.monto,label:(cli?cli.nombre:'—')+' — '+p.medio,accion:''});
        });
        eventos.sort((a,b)=>a.hora<b.hora?-1:a.hora>b.hora?1:0);
        if(eventos.length){
          histEl.innerHTML = eventos.map(e=>`
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px">
              <div>
                <span style="color:var(--text3);font-family:'DM Mono',monospace;margin-right:8px">${e.hora}</span>
                <span class="chip" style="margin-right:6px${e.pendiente?';background:var(--yellow-bg);color:var(--yellow-text)':''}">${e.tipo}</span>
                <span style="color:var(--text2)">${e.label}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span style="font-weight:600;font-family:'DM Mono',monospace;color:${e.pendiente?'var(--yellow-text)':(e.signo>0?'var(--green-text)':'var(--red-text)')}">${e.pendiente?'':(e.signo>0?'+':'-')}${fmt(e.monto)}</span>
                ${e.accion}
              </div>
            </div>`).join('');
        } else {
          histEl.innerHTML = '<div class="empty" style="padding:12px">Sin movimientos todavía</div>';
        }
      }
    }
    
    // Historial
    renderHistCaja(canal);
  } else {
    renderHistCaja(canal);
  }
}

// Etiqueta de turno para el historial (historial no publicado: 17-caja.md)
function etiquetaTurnoHist(turno){
  if(turno==='Mañana') return '🌅 Mañana';
  if(turno==='Tarde') return '🌇 Tarde';
  return turno || 'Turno';
}

// Por defecto, "Historial de cierres — Local" (pantalla de uso diario) solo muestra los cierres de las 2 fechas más recientes; el resto sigue existiendo… (historial no publicado: 17-caja.md)
let histCajaMostrarTodo = {local:false, envios:false};
function toggleHistCajaCompleto(canal){
  histCajaMostrarTodo[canal] = !histCajaMostrarTodo[canal];
  renderHistCaja(canal);
}
function renderHistCaja(canal){
  const hist = document.getElementById('hist-'+canal);
  if(!hist) return;
  const cajas = db.cajas[canal];
  if(!cajas.length){ hist.innerHTML='<tr><td colspan="8" class="empty">Sin cierres</td></tr>'; return; }

  // Agrupar por fecha de apertura (misma fecha que ya se mostraba antes,
  // c.fecha), conservando el índice real en db.cajas[canal] para que
  // "Ver / Editar" siga apuntando exactamente al mismo registro.
  const grupos = {};
  const ordenFechas = [];
  cajas.forEach((c,idx)=>{
    // Agrupar por fecha NORMALIZADA (ISO), no por c.fecha crudo: cierres viejos pueden tener c.fecha guardado como "D/M/YYYY" en vez de ISO (bug ya conocido… (historial no publicado: 17-caja.md)
    const fechaKey = normalizarFechaCaja(c.fecha) || c.fecha;
    if(!grupos[fechaKey]){ grupos[fechaKey]=[]; ordenFechas.push(fechaKey); }
    grupos[fechaKey].push({c,idx});
  });
  // Fechas de más reciente a más antigua; dentro de cada fecha, orden
  // cronológico (el mismo orden en que se fueron cerrando las cajas).
  ordenFechas.sort().reverse();
  // Recorte SOLO visual: no toca cajas, grupos ni ordenFechas más abajo salvo para decidir cuántas fechas efectivamente se listan… (historial no publicado: 17-caja.md)
  const totalFechas = ordenFechas.length;
  const fechasAMostrar = histCajaMostrarTodo[canal] ? ordenFechas : ordenFechas.slice(0,2);
  const fechasOcultas = totalFechas - fechasAMostrar.length;

  let html='';
  fechasAMostrar.forEach(fecha=>{
    // fecha ya viene normalizada (ISO) desde el agrupamiento de arriba, así que isoFecha() la puede formatear sin dar "Invalid Date"… (historial no publicado: 17-caja.md)
    html += `<tr><td colspan="8" style="background:var(--surface2,var(--surface));font-weight:700;padding:8px 10px">📅 ${isoFecha(fecha)}</td></tr>`;
    grupos[fecha].forEach(({c,idx})=>{
      // "Efectivo cobrado" (antes "Ventas ef."): mismo valor c.efectivo de siempre — ya incluía ventas + cobros de deuda anterior en efectivo, solo se corrige… (historial no publicado: 17-caja.md)
      const neto = (c.ingresos||0) - (c.gastos||0) - (c.retiros||0);
      const colorNeto = neto>0 ? 'var(--green-text)' : neto<0 ? 'var(--red-text)' : '';
      const signoNeto = neto>0 ? '+' : '';
      html += `<tr>
        <td>${etiquetaTurnoHist(c.turno)}</td><td>${c.apertura}</td><td>${c.cierre||'—'}</td>
        <td>${fmt(c.inicial)}</td><td>${fmt(c.efectivo)}</td>
        <td style="${colorNeto?'color:'+colorNeto:''}">${signoNeto}${fmt(neto)}</td>
        <td style="font-weight:600">${fmt(c.total)}</td>
        <td style="display:flex;gap:4px">
          <button class="btn" style="padding:4px 10px;font-size:11px" onclick="verDetalleCaja('${canal}',${idx})">Ver / Editar</button>
        </td>
      </tr>`;
    });
  });
  if(fechasOcultas>0 || histCajaMostrarTodo[canal]){
    html += `<tr><td colspan="8" style="text-align:center;padding:10px">
      <button class="btn" style="font-size:11px" onclick="toggleHistCajaCompleto('${canal}')">
        ${histCajaMostrarTodo[canal] ? '▴ Ver solo los 2 más recientes' : '▾ Ver historial completo ('+fechasOcultas+' fecha'+(fechasOcultas===1?'':'s')+' más)'}
      </button>
    </td></tr>`;
  }
  hist.innerHTML = html;
}

function renderCajaLocalSimple(){
  const ventasLocal = (db.ventas||[]).filter(v=>v.canal==='local'&&v.estado!=='anulada'&&v.obs==='Cierre de caja del día');
  const hoy = isoHoy();
  const mesActual = hoy.substring(0,7);
  const totalHoy = ventasLocal.filter(v=>v.fecha===hoy).reduce((a,v)=>a+v.total,0);
  const totalMes = ventasLocal.filter(v=>(v.fecha||'').startsWith(mesActual)).reduce((a,v)=>a+v.total,0);
  const totalHist = ventasLocal.reduce((a,v)=>a+v.total,0);
  const elHoy=document.getElementById('local-simple-hoy');
  const elMes=document.getElementById('local-simple-mes');
  const elTot=document.getElementById('local-simple-total');
  if(elHoy) elHoy.textContent=fmt(totalHoy);
  if(elMes) elMes.textContent=fmt(totalMes);
  if(elTot) elTot.textContent=fmt(totalHist);
  const hist=document.getElementById('hist-local-simple');
  if(hist){
    const lista=[...ventasLocal].reverse();
    hist.innerHTML = lista.map(v=>`<tr>
      <td>${isoFecha(v.fecha)}</td>
      <td><span class="chip">${v.pago}</span></td>
      <td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(v.total)}</td>
      <td><button class="btn btn-danger" style="padding:4px 10px;font-size:11px" onclick="anularVenta(${v.id})">✕</button></td>
    </tr>`).join('') || '<tr><td colspan="4" class="empty">Sin cierres cargados todavía</td></tr>';
  }
}

// Override renderCaja
function renderCaja(){
  const hd = db.ventas.filter(v=>v.fecha===isoHoy()&&v.estado!=='anulada');
  const totalLocal = hd.filter(v=>v.canal==='local').reduce((a,v)=>a+v.total,0);
  const totalEnvios = hd.filter(v=>v.canal==='envios').reduce((a,v)=>a+v.total,0);
  const elL=document.getElementById('caja-ventas-local-hoy'); if(elL) elL.textContent=fmt(totalLocal);
  const elE=document.getElementById('caja-ventas-envios-hoy'); if(elE) elE.textContent=fmt(totalEnvios);
  renderSaldosCuentasCaja();
}

// Limpieza (aprobada): setTabAcumulada y renderDetalleCuentas se
// eliminaron de acá — referenciaban #caja-acumulada-panel,
// #acum-resumen-panel, #acum-cuentas-panel y #detalle-cuentas-content,
// ninguno de los cuales existe en el HTML actual de #s-caja (que hoy es
// solo ventas del día + saldos por cuenta). Ningún botón las llamaba.

// Gasto rápido desde caja
// Gasto desde Caja Local — usa el modal completo de Gastos, precargado en canal Local
function abrirGastoDesdeCajaLocal(){
  abrirModalGasto(null);
  const selCanal = document.getElementById('g-canal');
  if(selCanal) selCanal.value = 'local';
}
async function guardarGastoRapido(){
  if(_gastoOperacionEnCurso) return;
  const monto = +document.getElementById('gr-monto').value||0;
  if(!monto){alert('Ingresá un monto.');return;}
  const cat=document.getElementById('gr-cat').value;
  const desc = document.getElementById('gr-desc').value.trim()||cat;
  const fecha=isoHoy();
  const campos={fecha,cat,canal:'local',desc,monto,proveedor:''};
  const idsAntes=new Set((db.gastos||[]).map(function(g){return g.id;}));
  const btn=document.querySelector('#modal-gasto-rapido button[onclick="guardarGastoRapido()"]');
  const textoBtn=btn?btn.textContent:'';
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  let ok=false;
  try{
    // alta segura (número de gasto y saldo de Efectivo Local salen de los datos de la nube)… (historial no publicado: 17-caja.md)
    ok = await correrOperacionGastoSegura(function(){
      if(!db.gastos)db.gastos=[];
      db.gastos.push({
        id:_nuevoIdGasto(), fecha:fecha, cat:cat, canal:'local', desc:desc, monto:monto,
        pago:'Efectivo', proveedor:'', hora:hora(), desdeCaja:true
      });
      moverSaldoCuenta('Efectivo', monto, -1, 'local');
      return true;
    }, function(real){ return (real.gastos||[]).some(function(g){ return !idsAntes.has(g.id) && _mismoGasto(g,campos) && g.pago==='Efectivo'; }); }, 'anotar el gasto');
  }finally{
    if(btn){ btn.disabled=false; btn.textContent=textoBtn; }
  }
  if(!ok) return;
  cerrarModal('modal-gasto-rapido');
  renderCaja();renderPanelCaja('local');
  toast('Gasto anotado: '+fmt(monto));
}

// Ingreso / retiro de dinero desde caja
let movCajaTipo='ingreso';
let movCajaCanal='local';
function abrirMovimientoCaja(tipo,canal){
  if(!db.cajaActual[canal||'local']){alert('Abrí la caja primero.');return;}
  movCajaTipo=tipo;
  movCajaCanal=canal||'local';
  document.getElementById('mov-titulo').textContent = tipo==='ingreso' ? '💵 Registrar ingreso de dinero' : '💸 Retiro de dinero (pasa a Caja General)';
  document.getElementById('mov-desc').value='';
  document.getElementById('mov-monto').value='';
  abrirModal('modal-movimiento-caja');
}
// Lógica de guardado extraída de guardarMovimientoCaja() para poder reutilizarla tal cual desde el retiro opcional al cerrar caja (confirmarCerrarCaja),… (historial no publicado: 17-caja.md)
function registrarMovimientoCaja(tipo, canal, desc, monto){
  if(!db.movimientosCaja) db.movimientosCaja=[];
  if(!db.next.mov) db.next.mov=1;
  const registro={
    id:db.next.mov++,
    tipo:tipo,
    canal:canal,
    desc:desc,
    monto:monto,
    fecha:isoHoy(),
    hora:hora()
  };
  db.movimientosCaja.push(registro);
  moverSaldoCuenta('Efectivo', monto, tipo==='ingreso'?1:-1, canal);
  if(tipo==='retiro'){
    // La plata retirada de Caja Local pasa a la Caja General que ve Administración
    if(!db.saldosCuentas) db.saldosCuentas={};
    if(db.saldosCuentas['Efectivo Caja General']===undefined) db.saldosCuentas['Efectivo Caja General']=0;
    db.saldosCuentas['Efectivo Caja General'] = Math.round((db.saldosCuentas['Efectivo Caja General']+monto)*100)/100;
  }
  return registro;
}

function guardarMovimientoCaja(){
  const monto = +document.getElementById('mov-monto').value||0;
  if(!monto){alert('Ingresá un monto.');return;}
  const desc = document.getElementById('mov-desc').value.trim()||(movCajaTipo==='ingreso'?'Ingreso de dinero':'Retiro de dinero');
  registrarMovimientoCaja(movCajaTipo, movCajaCanal, desc, monto);
  guardarDB();cerrarModal('modal-movimiento-caja');
  renderCaja();if(typeof renderPanelCaja==='function')renderPanelCaja(movCajaCanal);
  toast((movCajaTipo==='ingreso'?'Ingreso':'Retiro')+' registrado: '+fmt(monto)+(movCajaTipo==='retiro'?' — pasó a Caja General':''));
}

// Modal cierre de caja
let cajaCierreCanal='local';
function cerrarCaja(canal){
  if(canal!=='local'){ console.warn('Caja '+canal+' no existe — la única caja con apertura/cierre es Caja Local.'); return; }
  if(!db.cajaActual[canal]){alert('La caja no está abierta.');return;}
  cajaCierreCanal=canal;
  document.getElementById('mcc-titulo').textContent='Cerrar caja — '+(canal==='local'?'Local':'Envíos');
  // Resetear modo manual
  mccManualActivo=false;
  document.getElementById('mcc-manual-wrap').style.display='none';
  document.getElementById('mcc-billetes-tabla').style.display='table';
  document.getElementById('mcc-manual-monto').value='';
  const inputRetiroReset=document.getElementById('mcc-retiro-monto');
  if(inputRetiroReset) inputRetiroReset.value='';
  const btnManual=document.getElementById('mcc-toggle-manual-btn');
  if(btnManual) btnManual.textContent='✏️ Escribir monto total';
  // Billetes
  const tbody=document.getElementById('mcc-billetes-body');
  // Semilla de valores: primero el borrador de ESTA caja abierta (si ya se venía tipeando algo y se cerró/reabrió el modal), y si no existe, el último con… (historial no publicado: 17-caja.md)
  const semillaBilletes = db.cajaActual[canal].borradorBilletes
    || (db.ultimoConteoBilletes && db.ultimoConteoBilletes[canal])
    || {};
  tbody.innerHTML=BILLETES.map(b=>`<tr>
    <td style="font-weight:500;font-family:'DM Mono',monospace">$${b.toLocaleString('es-AR')}</td>
    <td><input type="number" min="0" value="${semillaBilletes[b]||0}" class="mcc-billete" data-valor="${b}" oninput="calcMccBilletes();guardarBorradorBilletesCaja()" style="width:80px;text-align:center"></td>
    <td class="subtotal mcc-sub-${b}">$0</td>
  </tr>`).join('');
  // Resumen del turno antes de cerrar (v161: el mismo resumen que la caja abierta)
  const resEl=document.getElementById('mcc-resumen-turno');
  if(resEl) resEl.innerHTML=htmlResumenCaja(canal, calcularEsperadoCaja(canal), {modo:'cerrando'});
  calcMccBilletes();
  // Cuentas
  const aperturaModal=db.cajaActual[canal].apertura||'00:00';
  const hd=db.ventas.filter(v=>v.fecha===isoHoy()&&v.canal===canal&&v.estado!=='anulada'&&!v.esCierreCaja&&v.pago!=='Efectivo'&&v.hora>=aperturaModal);
  const formas=['Tarjeta','Transferencia Galicia Rodri','Transferencia Nx Rodri','Transferencia MP Luli','Transferencia Santander Luli','Transferencia Guell'];
  let cuentasHtml='';
  formas.forEach(function(f){
    const ventasF=hd.filter(function(v){return v.pago===f;});
    const pagosF=(db.pagosCC||[]).filter(function(p){return p.canal!=='fuera_de_caja'&&p.fecha===isoHoy()&&p.medio===f&&(p.hora||'00:00')>=aperturaModal;}); // v136: sin los pagos 'solo marcados'
    const ini=(db.cajaActual[canal].cuentas||{})[f]||0;
    const totalVentas=ventasF.reduce(function(a,v){return a+v.total;},0);
    const totalPagos=pagosF.reduce(function(a,p){return a+p.monto;},0);
    const total=ini+totalVentas+totalPagos;
    if(!ventasF.length&&!pagosF.length&&!ini)return;
    var filas='';
    if(ini>0)filas+='<tr><td style="color:var(--text2)">Saldo inicial</td><td style="text-align:right;font-family:monospace">'+fmt(ini)+'</td></tr>';
    ventasF.forEach(function(v){
      var cli=db.clientes.find(function(c){return c.id===v.clienteId;});
      filas+='<tr><td style="color:var(--text2)">Venta #'+v.id+' — '+(cli?cli.nombre:'Consumidor final')+'</td><td style="text-align:right;font-family:monospace">'+fmt(v.total)+'</td></tr>';
    });
    pagosF.forEach(function(p){
      var cli=db.clientes.find(function(c){return c.id===p.clienteId;});
      filas+='<tr><td style="color:var(--text2)">Cobro CC — '+(cli?cli.nombre:'—')+'</td><td style="text-align:right;font-family:monospace">'+fmt(p.monto)+'</td></tr>';
    });
    cuentasHtml+='<div class="card" style="margin-bottom:10px">'+
      '<h3 style="display:flex;justify-content:space-between;margin-bottom:8px">'+
      '<span>🏦 '+f+'</span>'+
      '<span style="font-family:monospace;font-weight:700">'+fmt(total)+'</span></h3>'+
      '<table style="width:100%"><tbody>'+filas+'</tbody>'+
      '<tfoot><tr style="border-top:2px solid var(--border);font-weight:700">'+
      '<td>TOTAL</td><td style="text-align:right;font-family:monospace">'+fmt(total)+'</td>'+
      '</tr></tfoot></table></div>';
  });
  document.getElementById('mcc-cuentas-detalle').innerHTML=cuentasHtml||'<div class="empty">Sin movimientos digitales</div>';
  // Gastos
  const gastosHoy=(db.gastos||[]).filter(g=>g.fecha===isoHoy()&&(g.canal===canal||g.canal==='general')&&g.desdeCaja&&(g.hora||'00:00')>=aperturaModal);
  const totalGastos=gastosHoy.reduce((a,g)=>a+g.monto,0);
  const movsHoyModal=(db.movimientosCaja||[]).filter(m=>m.fecha===isoHoy()&&m.canal===canal&&(m.hora||'00:00')>=aperturaModal);
  let gastosHtml=gastosHoy.length?
    gastosHoy.map(g=>`<div class="stat-row"><span>${g.desc||g.cat} <span class="chip">${g.cat}</span></span><span style="color:var(--red-text)">${fmt(g.monto)}</span></div>`).join('')+
    `<div class="stat-row" style="font-weight:700"><span>Total gastos</span><span style="color:var(--red-text)">${fmt(totalGastos)}</span></div>`:
    '<div class="empty">Sin gastos del día</div>';
  if(movsHoyModal.length){
    gastosHtml += `<h3 style="margin-top:16px">💵 Ingresos y retiros</h3>` + movsHoyModal.map(m=>`<div class="stat-row"><span>${m.desc} <span class="chip">${m.tipo==='ingreso'?'Ingreso':'Retiro'}</span></span><span style="color:${m.tipo==='ingreso'?'var(--green-text)':'var(--red-text)'}">${fmt(m.monto)}</span></div>`).join('');
  }
  document.getElementById('mcc-gastos-detalle').innerHTML=gastosHtml;
  setTabCerrarCaja('efectivo',document.querySelector('#modal-cerrar-caja .tab'));
  abrirModal('modal-cerrar-caja');
}

let mccManualActivo=false;
function toggleMccManual(){
  mccManualActivo=!mccManualActivo;
  document.getElementById('mcc-manual-wrap').style.display=mccManualActivo?'block':'none';
  document.getElementById('mcc-billetes-tabla').style.display=mccManualActivo?'none':'table';
  document.getElementById('mcc-toggle-manual-btn').textContent=mccManualActivo?'🧮 Contar billetes':'✏️ Escribir monto total';
  calcMccBilletes();
}

// Borrador del conteo de billetes: guarda {denominación: cantidad} en db.cajaActual[canal].borradorBilletes cada vez que se toca un input de la calculad… (historial no publicado: 17-caja.md)
let _mccBorradorTimer=null;
function guardarBorradorBilletesCaja(){
  const canal=cajaCierreCanal;
  if(!canal || !db.cajaActual[canal]) return; // caja ya cerrada o modal no corresponde a un cierre en curso
  const mapa={};
  document.querySelectorAll('.mcc-billete').forEach(inp=>{
    const valor=+inp.dataset.valor;
    const cant=+inp.value||0;
    if(cant>0) mapa[valor]=cant;
  });
  db.cajaActual[canal].borradorBilletes=mapa;
  clearTimeout(_mccBorradorTimer);
  _mccBorradorTimer=setTimeout(()=>{ guardarDB(); }, 600);
}

function calcMccBilletes(){
  let total=0;
  if(mccManualActivo){
    total = +document.getElementById('mcc-manual-monto').value||0;
  } else {
    document.querySelectorAll('.mcc-billete').forEach(inp=>{
      const valor=+inp.dataset.valor;const cant=+inp.value||0;const sub=cant*valor;total+=sub;
      const el=document.querySelector('.mcc-sub-'+valor);if(el)el.textContent=fmt(sub);
    });
  }
  document.getElementById('mcc-billetes-total').textContent=fmt(total);
  // Calcular diferencia
  const {esperado} = calcularEsperadoCaja(cajaCierreCanal);
  // Si hay un retiro cargado en el campo de "retiro al cerrar" (todavía no registrado, solo escrito en el input), se resta acá nada más que para el cálcul… (historial no publicado: 17-caja.md)
  const inputRetiroCierre=document.getElementById('mcc-retiro-monto');
  const retiroCierrePendiente = inputRetiroCierre ? (+inputRetiroCierre.value||0) : 0;
  const esperadoConRetiro = esperado - retiroCierrePendiente;
  const dif=total-esperadoConRetiro;
  const el=document.getElementById('mcc-diferencia');
  if(el){
    el.style.background=dif===0?'var(--green-bg)':dif>0?'var(--blue-bg)':'var(--red-bg)';
    el.style.color=dif===0?'var(--green-text)':dif>0?'var(--blue-text)':'var(--red-text)';
    const notaRetiro=retiroCierrePendiente>0?' (incluye retiro de '+fmt(retiroCierrePendiente)+')':'';
    el.textContent=(dif===0?'✓ Caja cuadrada — Esperado: '+fmt(esperadoConRetiro):dif>0?'Sobran '+fmt(dif)+' (esperado: '+fmt(esperadoConRetiro)+')':'Faltan '+fmt(Math.abs(dif))+' (esperado: '+fmt(esperadoConRetiro)+')')+notaRetiro;
  }
  return total;
}

function setTabCerrarCaja(tab,btn){
  document.querySelectorAll('#modal-cerrar-caja .tab').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  ['efectivo','cuentas','gastos'].forEach(t=>document.getElementById('mcc-'+t).style.display=t===tab?'block':'none');
}

// Traba de reentrada: evita que confirmarCerrarCaja() corra dos veces en simultáneo (doble clic, doble tap) mientras la primera ejecución todavía está e… (historial no publicado: 17-caja.md)
let cierreCajaEnProceso=false;
async function confirmarCerrarCaja(){
  if(cierreCajaEnProceso) return;
  cierreCajaEnProceso=true;
  try{
    await confirmarCerrarCajaInterno();
  } finally {
    cierreCajaEnProceso=false;
  }
}

// Se envuelve toda la función en un try/finally para que la bandera _operacionCajaLocalPropiaEnCurso (ahora prendida por más tiempo, ver cerrarCajaLocal… (historial no publicado: 17-caja.md)
async function confirmarCerrarCajaInterno(){
try{
  const canal=cajaCierreCanal;
  if(!db.cajaActual[canal])return;

  if(canal==='local'){
    // Validar contra Firestore antes de cerrar: evita que una sesión vieja cierre una caja que ya no es la vigente (por ejemplo, si otra computadora ya cerr… (historial no publicado: 17-caja.md)
    const btnConfirmarCierre=document.querySelector('#modal-cerrar-caja .btn-primary');
    if(btnConfirmarCierre) btnConfirmarCierre.disabled=true;
    const resultado = await cerrarCajaLocalFirestore(db.cajaActual[canal].cajaId);
    if(btnConfirmarCierre) btnConfirmarCierre.disabled=false;
    if(!resultado.ok){
      if(resultado.motivo==='OFFLINE'){
        alert('No se pudo confirmar el cierre con el servidor (sin conexión). Probá de nuevo cuando tengas internet.');
      } else {
        alert('Esta Caja Local ya no es la vigente — probablemente se cerró y se volvió a abrir desde otra computadora. Se va a actualizar la información.');
        sincronizarCajaLocalCompleta();
        cerrarModal('modal-cerrar-caja');
        renderCaja();
        if(typeof renderPanelCaja==='function') renderPanelCaja('local');
      }
      return;
    }
  }

  const totalContado=calcMccBilletes();

  // Retiro opcional al cerrar caja (historial no publicado: 17-caja.md)
  const inputRetiroCierre=document.getElementById('mcc-retiro-monto');
  const montoRetiroCierre = inputRetiroCierre ? (+inputRetiroCierre.value||0) : 0;
  if(montoRetiroCierre>0){
    registrarMovimientoCaja('retiro', canal, 'Retiro al cerrar caja', montoRetiroCierre);
    inputRetiroCierre.value='';
  }

  const {ini, ef, dig, gastos, ingresos:ingresosConf, retiros:retirosConf, esperado:esperadoFinal} = calcularEsperadoCaja(canal);
  const cierreObj = {
    // Mismo cajaId único que ya generó abrirCajaLocalTransaccional() al abrir esta caja — se reutiliza tal cual como identificador del cierre, no se inventa… (historial no publicado: 17-caja.md)
    id: db.cajaActual[canal].cajaId || ('cierre_'+canal+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,7)),
    fecha:db.cajaActual[canal].fecha,apertura:db.cajaActual[canal].apertura,
    turno:db.cajaActual[canal].turno||'',
    // fechaCierre explícita (la fecha REAL del día en que se cierra, isoHoy() en este momento exacto es correcta porque se ejecuta acá mismo) (historial no publicado: 17-caja.md)
    cierre:hora(),fechaCierre:isoHoy(),inicial:ini,efectivo:ef,digital:dig,
    gastos:gastos,ingresos:ingresosConf,retiros:retirosConf,total:esperadoFinal,contado:totalContado,
    diferencia:totalContado-esperadoFinal
  };
  // Punto: persistir el cierre en Firestore ANTES de darlo por hecho acá (push local, nulear cajaActual, etc.), con el mismo mecanismo seguro (arrayUnion… (historial no publicado: 17-caja.md)
  if(canal==='local'){
    try{
      await agregarCierreCajaSeguroConReintento('local', cierreObj);
    }catch(e){
      console.error('No se pudo persistir el cierre de Caja Local en Firestore:', e);
      const btnConfirmarCierre2=document.querySelector('#modal-cerrar-caja .btn-primary');
      if(btnConfirmarCierre2) btnConfirmarCierre2.disabled=false;
      alert('⚠️ No se pudo guardar este cierre en la nube (revisá tu conexión a internet).\n\nLa caja sigue abierta — no se aplicó ningún cambio todavía. Volvé a intentar cerrarla.');
      return;
    }
  }
  db.cajas[canal].push(cierreObj);
  // CORRECCIÓN: hasta acá el cierre solo guardaba la diferencia como dato histórico, pero el saldo de "Efectivo Local"/"Efectivo Envíos" en db.saldosCuent… (historial no publicado: 17-caja.md)
  if(!db.saldosCuentas) db.saldosCuentas={};
  db.saldosCuentas[canal==='local'?'Efectivo Local':'Efectivo Envíos'] = Math.round(totalContado*100)/100;
  // Guarda el conteo de billetes de este cierre como semilla para la próxima caja (db.ultimoConteoBilletes[canal] sobrevive aunque db.cajaActual[canal] se… (historial no publicado: 17-caja.md)
  if(!mccManualActivo && db.cajaActual[canal].borradorBilletes){
    if(!db.ultimoConteoBilletes) db.ultimoConteoBilletes={};
    db.ultimoConteoBilletes[canal]=db.cajaActual[canal].borradorBilletes;
  }
  db.cajaActual[canal]=null;
  guardarDB();cerrarModal('modal-cerrar-caja');renderCaja();updateInicio();
  if(typeof renderPanelCaja==='function') renderPanelCaja(canal);
  toast('Caja '+canal+' cerrada');
}finally{
  _operacionCajaLocalPropiaEnCurso = false;
}
}


function setTabVerCaja(tab, btn){
  document.querySelectorAll('#modal-ver-caja .tab').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  ['resumen','transferencias','gastos'].forEach(t=>{
    const el=document.getElementById('mvc-'+t);
    if(el)el.style.display=t===tab?'block':'none';
  });
}

let _cierreCanal='', _cierreIdx=0;

function abrirGastoDesdeVerCaja(){
  if(restaurarSiYaEstaMinimizado('modal-gasto')) return;
  const cierre = db.cajas[_cierreCanal][_cierreIdx];
  if(!cierre) return;
  document.getElementById('g-id').value = '';
  document.getElementById('mg-titulo').textContent = 'Nuevo gasto';
  document.getElementById('g-fecha').value = cierre.fecha.includes('/')
    ? cierre.fecha.split('/').reverse().join('-')
    : cierre.fecha;
  document.getElementById('g-cat').value = 'Otros';
  document.getElementById('g-canal').value = _cierreCanal;
  document.getElementById('g-desc').value = '';
  document.getElementById('g-monto').value = '';
  document.getElementById('g-proveedor').value = '';
  document.getElementById('g-pagado').checked = true;
  limpiarSplitGasto();
  // adaptado al motor nuevo de Gastos: el tipo va en minúscula ('efectivo', no 'Efectivo') y la visibilidad/población del selector de cuenta la resuelve o… (historial no publicado: 17-caja.md)
  document.getElementById('g-pago-tipo').value = 'efectivo';
  onCambioFormaPagoGasto();
  // Subir z-index para que quede encima del modal de caja
  const mg = document.getElementById('modal-gasto');
  mg.style.zIndex = '400';
  abrirModal('modal-gasto');
}

function eliminarCierreCaja(){
  if(!confirm('¿Eliminar este registro de caja? Esta acción no se puede deshacer.'))return;
  const canal=_cierreCanal;
  db.cajas[canal].splice(_cierreIdx, 1);
  guardarDB();
  cerrarModal('modal-ver-caja');
  renderCaja();
  renderPanelCaja(canal); // reconstruye el historial (hist-local) con índices actualizados — sin esto, los botones "Ver / Editar" quedan con índices viejos y dejan de responder tras borrar
  toast('Registro de caja eliminado');
}

function verDetalleCaja(canal, idx){
  const cierre = db.cajas[canal][idx];
  if(!cierre)return;
  _cierreCanal=canal; _cierreIdx=idx;
  document.getElementById('mvc-titulo').textContent = 'Caja '+(canal==='local'?'Local':'Envíos')+' — '+cierre.fecha;
  renderVerCaja();
  setTabVerCaja('resumen', document.querySelector('#modal-ver-caja .tab'));
  abrirModal('modal-ver-caja');
}

function renderVerCaja(){
  const canal=_cierreCanal, idx=_cierreIdx;
  const cierre = db.cajas[canal][idx];
  if(!cierre)return;

  // ── Resumen (v161: misma cuenta y mismos 3 bloques que la caja abierta) ──
  const rCaja = calcularEsperadoCaja(canal, cierre);
  const periodoCierre = rCaja.periodo;
  const ventas = db.ventas.filter(v=>v.canal===canal&&!v.esCierreCaja&&dentroDelPeriodoCaja(v.fecha,v.hora,periodoCierre));
  const gastos = rCaja.gastosLista;
  const totalGastos = rCaja.gastos;
  const fechaTxt = (normalizarFechaCaja(cierre.fecha)||'').split('-').reverse().join('/');

  document.getElementById('mvc-resumen').innerHTML = `
    <div style="font-size:13px;color:var(--text2);margin-bottom:16px">📅 ${fechaTxt}${cierre.turno?' · Turno '+cierre.turno:''} · Abrió ${cierre.apertura||'—'} · Cerró ${cierre.cierre||'—'}</div>
    <div style="margin-bottom:20px">${htmlResumenCaja(canal, rCaja, {modo:'cerrada', cierre, idxCierre:idx})}</div>
    <div style="margin-bottom:10px">
      <div style="font-size:11px;color:var(--text2);font-weight:600;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Ventas de esta caja</div>
      <div class="table-wrap">
        <table><thead><tr><th>#</th><th>Hora</th><th>Cliente</th><th>Pago</th><th>Total</th><th>Estado</th><th></th></tr></thead>
        <tbody id="mvc-ventas-tbody"></tbody></table>
      </div>
    </div>
    <button class="btn btn-primary" style="font-size:12px" onclick="cerrarModal(\'modal-ver-caja\');abrirModalVenta(\'${canal}\')">+ Agregar venta</button>
  `;
  // Renderizar ventas por separado
  const tbody = document.getElementById('mvc-ventas-tbody');
  if(tbody){
    tbody.innerHTML = ventas.length ? ventas.map(function(v){
      var cli2=db.clientes.find(function(c){return c.id===v.clienteId;});
      var estadoClass=v.estado==='cobrada'?'ok':v.estado==='pendiente'?'warn':'danger';
      var elimBtn=v.estado!=='anulada'?'<button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="eliminarVentaCaja('+v.id+')">Eliminar</button>':'';
      return '<tr><td style="color:var(--text3)">#'+v.id+'</td><td>'+v.hora+'</td><td>'+(cli2?cli2.nombre:'Consumidor final')+'</td><td><span class="chip">'+v.pago+'</span></td><td style="font-weight:600">'+fmt(v.total)+'</td><td><span class="badge badge-'+estadoClass+'">'+v.estado+'</span></td><td>'+elimBtn+'</td></tr>';
    }).join('') : '<tr><td colspan="7" class="empty">Sin ventas</td></tr>';
  }

  // ── Transferencias ──
  const ventasTransf = ventas.filter(v=>v.estado!=='anulada'&&v.pago!=='Efectivo');
  const pagosCC = (db.pagosCC||[]).filter(p=>p.canal!=='fuera_de_caja'&&p.medio!=='Efectivo'&&dentroDelPeriodoCaja(p.fecha,p.hora,periodoCierre)); // v136: sin los pagos 'solo marcados'
  const formas = ['Tarjeta','Transferencia Galicia Rodri','Transferencia Nx Rodri','Transferencia MP Luli','Transferencia Santander Luli','Transferencia Guell'];
  let transfHtml = '';
  formas.forEach(forma=>{
    const vv=ventasTransf.filter(v=>v.pago===forma);
    const pp=pagosCC.filter(p=>p.medio===forma);
    if(!vv.length&&!pp.length)return;
    const total=[...vv.map(v=>v.total),...pp.map(p=>p.monto)].reduce((a,b)=>a+b,0);
    transfHtml+=`<div class="card" style="margin-bottom:12px">
      <h3 style="display:flex;justify-content:space-between"><span>🏦 ${forma}</span><span style="font-family:'DM Mono',monospace">${fmt(total)}</span></h3>
      <table><thead><tr><th>Tipo</th><th>Cliente</th><th>Hora</th><th>Monto</th><th>✓</th></tr></thead><tbody>
      ${vv.map(v=>{const cli=db.clientes.find(c=>c.id===v.clienteId);return`<tr><td><span class="badge badge-ok">Venta #${v.id}</span></td><td>${cli?cli.nombre:'Consumidor final'}</td><td>${v.hora}</td><td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(v.total)}</td><td><input type="checkbox" style="width:16px;height:16px"></td></tr>`;}).join('')}
      ${pp.map(p=>{const cli=db.clientes.find(c=>c.id===p.clienteId);return`<tr><td><span class="badge badge-info">Pago CC</span></td><td>${cli?cli.nombre:'—'}</td><td>—</td><td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(p.monto)}</td><td><input type="checkbox" style="width:16px;height:16px"></td></tr>`;}).join('')}
      </tbody></table>
    </div>`;
  });
  document.getElementById('mvc-transferencias').innerHTML = transfHtml||'<div class="empty">Sin transferencias ese día</div>';

  // ── Gastos ──
  document.getElementById('mvc-gastos').innerHTML = gastos.length ?
    `<div class="table-wrap"><table><thead><tr><th>Cat.</th><th>Descripción</th><th>Pago</th><th>Monto</th><th></th></tr></thead><tbody>
    ${gastos.map(g=>`<tr>
      <td><span class="badge badge-info">${g.cat}</span></td>
      <td>${g.desc}</td>
      <td><span class="chip">${g.pago}</span></td>
      <td style="color:var(--red-text);font-weight:600">${fmt(g.monto)}</td>
      <td><button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="eliminarGastoCaja(${g.id})">✕</button></td>
    </tr>`).join('')}
    </tbody></table></div>
    <div class="total-box"><span class="lbl">Total gastos</span><span class="amt" style="color:var(--red-text)">${fmt(totalGastos)}</span></div>
    <button class="btn btn-primary" style="font-size:12px;margin-top:8px" onclick="abrirGastoDesdeVerCaja()">+ Agregar gasto</button>` :
    `<div class="empty">Sin gastos pagados de esta caja</div>
    <button class="btn btn-primary" style="font-size:12px;margin-top:8px" onclick="abrirGastoDesdeVerCaja()">+ Agregar gasto</button>`;
}

// Mismo agregado que eliminarVentaPendiente() de arriba… (historial no publicado: 17-caja.md)
async function eliminarVentaCaja(ventaId){
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v){ toast('Esa venta ya no existe.'); return; }
  if(!confirm('¿Eliminar esta venta?'))return;
  if(!verificarAnulacionSaldoAFavor(ventaId)) return; // v6

  // Mismo agujero que eliminarVentaPendiente(): esta función es la responsable confirmada de los casos otro cliente (ventas #985 y #1177, motivoAnulacion "e… (historial no publicado: 17-caja.md)
  const anul = await anularVentaSegura(ventaId, 'Venta #'+ventaId+' eliminada desde Caja');
  if(!anul.ok) return;
  renderVerCaja();renderVentas();updateInicio();
  toast('Venta eliminada');
}

async function eliminarGastoCaja(gastoId){
  if(!confirm('¿Eliminar este gasto?'))return;
  // Mismo efecto de siempre (solo quita el gasto de la lista, sin tocar saldos), pero sobre los datos de la nube y confirmado antes de cambiar acá… (historial no publicado: 17-caja.md)
  const ok = await correrOperacionGastoSegura(function(){
    db.gastos=(db.gastos||[]).filter(function(g){return g.id!==gastoId;});
    return true;
  }, function(real){ return !(real.gastos||[]).some(function(g){return g.id===gastoId;}); }, 'eliminar el gasto');
  if(!ok) return;
  renderVerCaja();renderGastos();
  toast('Gasto eliminado');
}


function guardarEditCaja(){
  const canal = document.getElementById('ec-canal').value;
  const idx = +document.getElementById('ec-idx').value;
  const c = db.cajas[canal][idx];
  if(!c)return;
  c.efectivo = +document.getElementById('ec-efectivo').value||0;
  c.digital = +document.getElementById('ec-digital').value||0;
  c.gastos = +document.getElementById('ec-gastos').value||0;
  c.inicial = +document.getElementById('ec-inicial').value||0;
  c.total = c.inicial + c.efectivo - c.gastos;
  guardarDB();cerrarModal('modal-editar-caja');renderCaja();
  toast('Caja actualizada');
}


let mostrarCosto = false;
function toggleCosto(){
  mostrarCosto = !mostrarCosto;
  document.querySelectorAll('.col-costo').forEach(function(el){
    el.style.display = mostrarCosto ? '' : 'none';
  });
  const btn = document.getElementById('btn-toggle-costo');
  if(btn) btn.textContent = mostrarCosto ? '🙈 Ocultar costo' : '👁 Ver costo';
}


