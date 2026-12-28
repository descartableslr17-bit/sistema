// LR Descartables — gastos y compras
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── GASTOS ──
const CUENTAS_BANCO = ['Galicia','Naranja X','Mercado Pago','Santander','Guell'];

function abrirModalGasto(id){
  if(restaurarSiYaEstaMinimizado('modal-gasto')) return;
  document.getElementById('g-id').value = id||'';
  document.getElementById('mg-titulo').textContent = id?'Editar gasto':'Nuevo gasto';
  document.getElementById('g-fecha').value = isoHoy();
  limpiarSplitGasto();
  if(!id){
    document.getElementById('g-cat').value = 'Otros';
    document.getElementById('g-canal').value = 'general';
    document.getElementById('g-desc').value = '';
    document.getElementById('g-monto').value = '';
    document.getElementById('g-pago-tipo').value = 'efectivo';
    document.getElementById('g-proveedor').value = '';
    document.getElementById('g-pagado').checked = true;
    onCambioFormaPagoGasto();
  } else {
    const g = (db.gastos||[]).find(x=>x.id===+id);
    if(!g)return;
    // Compatibilidad de solo lectura: un gasto viejo con cat "Compra a
    // proveedor" (Etapa J, v003 — categoría retirada) puede no calzar
    // con ninguna opción del select actual; en ese caso el select
    // simplemente no selecciona nada, pero el resto de los datos del
    // gasto se edita con normalidad. El historial no se toca.
    document.getElementById('g-cat').value = g.cat;
    document.getElementById('g-canal').value = g.canal||'general';
    document.getElementById('g-desc').value = g.desc;
    document.getElementById('g-monto').value = g.monto;
    document.getElementById('g-proveedor').value = g.proveedor||'';
    document.getElementById('g-pagado').checked = g.pagado!==false;
    if(g.pago==='en_deuda'){
      document.getElementById('g-pago-tipo').value='en_deuda';
      onCambioFormaPagoGasto();
    } else if(g.pagos && g.pagos.length){
      // Formato nuevo (v018+): repoblar EXACTO desde pagos[], sin adivinar nada.
      document.getElementById('g-pago-tipo').value = g.pagos[0].formaPagoId;
      actualizarFormaPago('g-pago-tipo','g-pago-cuenta-wrap','g-pago-cuenta','g-pago-cuenta-label', g.pagos[0].cuentaId, g.canal);
      document.getElementById('g-pago-cuenta').value = g.pagos[0].cuentaId||'';
      document.getElementById('g-pago-split-btn-wrap').style.display='flex';
      g.pagos.slice(1).forEach(p=>agregarFormaPagoGasto(p.monto, p.formaPagoId, p.cuentaId));
    } else {
      // Gasto legacy (anterior a v018, sin pagos[]): precarga de
      // comodidad de UI únicamente — no reconstruye ningún movimiento
      // financiero real (eso lo hace revertirEfectoGasto al guardar).
      precargarPagoGastoLegacyEnForm('g-pago-tipo','g-pago-cuenta-wrap','g-pago-cuenta','g-pago-cuenta-label', g.pago, g.canal);
      document.getElementById('g-pago-split-btn-wrap').style.display='flex';
      if(g.pagoDividido && g.pagoDividido.length>1){
        g.pagoDividido.slice(1).forEach(row=>{
          let tipoRow='efectivo';
          if(row.medio==='Tarjeta') tipoRow='tarjeta_debito';
          else if(row.medio && row.medio.indexOf('Transferencia')===0) tipoRow='transferencia';
          agregarFormaPagoGasto(row.monto, tipoRow, TRANSFERENCIA_LEGACY_A_CUENTA_GASTO[row.medio]||null);
        });
      }
    }
  }
  toggleDeudaProveedor();
  abrirModal('modal-gasto');
}
// ══════════════════════════════════════════════════════════════════
// ETAPA A (v003) — MÓDULO COMPRAS: estructura de datos pura.
// Todavía SIN conectar a ningún modal ni botón. Estas funciones son
// las únicas que van a leer/escribir db.compras de acá en adelante.
// No tocan db.deudasProveedor ni el flujo viejo de "Compra a
// proveedor" dentro de Gastos — eso se retira en una etapa posterior,
// una vez que este módulo esté probado.
// ══════════════════════════════════════════════════════════════════

// Deriva el estado (pendiente/parcial/pagada) a partir del saldo,
// dejando el saldo siempre entre 0 y totalFactura (nunca negativo ni
// por encima del total, por si algún redondeo se pasa de rosca).
function recalcularEstadoCompra(compra){
  if(!compra) return;
  let saldo = Math.round((compra.saldo||0)*100)/100;
  const total = Math.round((compra.totalFactura||0)*100)/100;
  if(saldo < 0) saldo = 0;
  if(saldo > total) saldo = total;
  compra.saldo = saldo;
  if(saldo<=0) compra.estado='pagada';
  else if(saldo>=total) compra.estado='pendiente';
  else compra.estado='parcial';
}

// Suma stock por cada ítem de la compra. Solo toca stock — nada de
// plata ni de deuda. Protegida contra doble aplicación con
// compra.stockAplicado (una compra nunca debe sumar stock dos veces).
// Si algún producto de la compra ya no existe en db.productos, corta
// con error para que la operación que la llame pueda revertir todo
// (ver ejecutarConReversionSiFalla, usado en la Etapa C).
function aplicarIngresoStockCompra(compra){
  if(!compra) throw new Error('aplicarIngresoStockCompra: compra inválida.');
  if(compra.stockAplicado) return; // ya se aplicó — no duplicar
  if(!compra.items || !compra.items.length) throw new Error('La compra no tiene productos cargados.');
  compra.items.forEach(it=>{
    const p=db.productos.find(x=>x.id===it.pid);
    if(!p) throw new Error('Producto #'+it.pid+' ya no existe — no se puede confirmar el ingreso de stock.');
    p.stock = (p.stock||0) + it.total;
  });
  compra.stockAplicado = true;
}

// Revierte exactamente el stock que sumó aplicarIngresoStockCompra
// (usado al editar una compra: primero se revierte el ingreso viejo,
// después se vuelve a aplicar el nuevo — mismo cuidado que ya existe
// hoy en guardarGasto para itemsCompra).
function revertirIngresoStockCompra(compra){
  if(!compra || !compra.stockAplicado) return;
  (compra.items||[]).forEach(it=>{
    const p=db.productos.find(x=>x.id===it.pid);
    if(p) p.stock = Math.max(0, (p.stock||0)-it.total);
  });
  compra.stockAplicado = false;
}

// Registra el efecto financiero de UN pago sobre una compra puntual.
// No toca stock. Si no se pasa "pago" (o no trae monto definido), la
// compra simplemente queda con el saldo que tenía (pendiente si es
// recién creada) — este es el único caso de "sin pago" válido; un
// pago EXPLÍCITO con monto 0 o negativo se rechaza (ver validación).
// Si hay pago, pago.cuentaId es OBLIGATORIO — este módulo solo conoce
// el motor nuevo (db.cuentas/moverSaldoCuentaPorId), nunca la forma de
// pago vieja en string. ÚNICA excepción (Etapa F, v003): si el pago
// nunca pasó por una cuenta propia (el cliente le pagó directo al
// proveedor), el llamador debe pasar cuentaId:null junto con
// sinMovimientoDeCuenta:true de forma EXPLÍCITA — así se distingue a
// propósito de "se olvidaron de elegir una cuenta". moverSaldoCuentaPorId
// ya es un no-op seguro con cuentaId null, así que no hace falta
// condicionar el llamado.
function registrarMovimientoFinancieroCompra(compra, pago){
  if(!compra) throw new Error('registrarMovimientoFinancieroCompra: compra inválida.');
  if(compra.saldo===undefined || compra.saldo===null) compra.saldo = compra.totalFactura;
  if(!compra.pagos) compra.pagos=[];
  if(!pago || pago.monto===undefined || pago.monto===null){
    recalcularEstadoCompra(compra);
    return null;
  }
  const monto = Math.round((+pago.monto||0)*100)/100;
  if(monto<=0) throw new Error('El monto del pago debe ser mayor a cero.');
  if(monto > compra.saldo + 0.01) throw new Error('El pago ('+monto+') supera el saldo pendiente de la compra ('+compra.saldo+').');
  if(!pago.cuentaId && !pago.sinMovimientoDeCuenta) throw new Error('Falta la cuenta desde la que sale el pago (cuentaId).');
  if(!db.next.pagoCompra) db.next.pagoCompra=1;
  const registroPago = {
    id: db.next.pagoCompra++,
    fecha: pago.fecha || isoHoy(),
    monto,
    cuentaId: pago.cuentaId || null,
    comprobante: pago.comprobante || '',
    obs: pago.obs || '',
    sinMovimientoDeCuenta: !!pago.sinMovimientoDeCuenta
  };
  moverSaldoCuentaPorId(pago.cuentaId, monto, -1); // no-op seguro si cuentaId es null
  compra.pagos.push(registroPago);
  compra.saldo = Math.round((compra.saldo - monto)*100)/100;
  recalcularEstadoCompra(compra);
  return registroPago;
}

// ══════════════════════════════════════════════════════════════════
// ETAPA B (v003) — MÓDULO COMPRAS: selector dinámico de cuentas.
// Reutiliza EXCLUSIVAMENTE cuentasDisponiblesPara('gastos', tipo), la
// misma función que ya usa Ventas (Etapa 2). No se agrega ningún
// array de cuentas hardcodeado — la única fuente de verdad es
// db.cuentas. Todavía sin conectar a ningún modal real (eso es
// Etapa C); estas funciones ya quedan listas para que la Etapa C las
// use al construir el formulario de Compra.
// ══════════════════════════════════════════════════════════════════

// cuentasDisponiblesPara(campoVisible, tipoDestino) solo distingue dos
// ramas en su propio filtro: tipoDestino==='efectivo' → cuentas con
// tipo 'efectivo'; cualquier otro valor → todo lo que NO es efectivo
// (billeteras + bancos). Compras no necesita el paso intermedio de
// "tipo de pago" que tiene Ventas (Efectivo/Transferencia/Tarjeta) —
// alcanza con un único selector con TODAS las cuentas habilitadas
// para 'gastos', así que llamamos a la función dos veces (una por
// cada rama de su propio filtro binario) y concatenamos. Ningún
// nombre de cuenta se escribe acá: viene siempre de db.cuentas.
function cuentasDisponiblesCompra(){
  return [
    ...cuentasDisponiblesPara('gastos','efectivo'),
    ...cuentasDisponiblesPara('gastos','no_efectivo') // cualquier valor != 'efectivo' trae billeteras+bancos
  ];
}

// Arma el HTML de <option> para el selector de cuenta de Compras.
// Si no hay ninguna cuenta habilitada, NUNCA deja el select vacío en
// silencio: devuelve una única opción deshabilitada que lo dice
// explícitamente, para que la UI pueda mostrar el aviso correspondiente.
function opcionesCuentaCompraHTML(valorSeleccionado){
  const cuentas = cuentasDisponiblesCompra();
  if(!cuentas.length){
    return '<option value="" disabled selected>Sin cuentas habilitadas</option>';
  }
  return '<option value="">— Seleccionar —</option>' +
    cuentas.map(c=>`<option value="${c.id}" ${c.id===valorSeleccionado?'selected':''}>${c.nombre}${c.favorita?' ⭐':''}</option>`).join('');
}

// Puebla el <select> de cuenta de Compras (por id de elemento DOM).
// Devuelve {hayCuentas, cuentas} para que quien la llame (Etapa C, al
// guardar la compra) decida qué hacer si no hay ninguna disponible —
// esta función solo informa, nunca bloquea ni decide por su cuenta.
function poblarCuentaCompra(selectId, valorSeleccionado){
  const cuentas = cuentasDisponiblesCompra();
  const sel = document.getElementById(selectId);
  if(sel){
    sel.innerHTML = opcionesCuentaCompraHTML(valorSeleccionado);
    sel.disabled = cuentas.length===0;
  }
  return {hayCuentas: cuentas.length>0, cuentas};
}

// ══════════════════════════════════════════════════════════════════
// ETAPA C (v003) — MÓDULO COMPRAS: modal y flujo de alta.
// Orquesta las funciones puras de la Etapa A (stock/plata) y el
// selector de la Etapa B (cuentas), todo dentro de
// ejecutarConReversionSiFalla para que un error a mitad de camino no
// deje stock sumado sin su registro de compra, o viceversa.
// No toca db.deudasProveedor en ningún punto.
// ══════════════════════════════════════════════════════════════════

let coItemUidSeq = 0;

function abrirModalCompra(){
  if(restaurarSiYaEstaMinimizado('modal-compra')) return;
  document.getElementById('co-proveedor').value = '';
  document.getElementById('co-fecha').value = isoHoy();
  document.getElementById('co-factura').value = '';
  document.getElementById('co-items').innerHTML = '';
  document.getElementById('co-total').value = '';
  document.getElementById('co-pago-monto').value = '';
  document.getElementById('co-pago-comprobante').value = '';
  document.getElementById('co-pago-obs').value = '';
  poblarCuentaCompra('co-pago-cuenta', null);
  actualizarAvisoCuentaCompra();
  abrirModal('modal-compra');
}
function cerrarModalCompra(){
  cerrarModal('modal-compra');
}

// Muestra el aviso "sin cuentas habilitadas" en cuanto el usuario
// intenta escribir un monto de pago, sin esperar a guardar — pura
// mejora de UX sobre el diagnóstico que ya da poblarCuentaCompra().
function actualizarAvisoCuentaCompra(){
  const aviso = document.getElementById('co-pago-aviso');
  if(!aviso) return;
  const monto = +document.getElementById('co-pago-monto').value || 0;
  const {hayCuentas} = poblarCuentaCompra('co-pago-cuenta', document.getElementById('co-pago-cuenta').value);
  if(monto>0 && !hayCuentas){
    aviso.style.display = 'block';
    aviso.textContent = '⚠ No hay cuentas habilitadas para pagar ahora — la compra se va a guardar como Pendiente.';
  } else {
    aviso.style.display = 'none';
    aviso.textContent = '';
  }
}

// ── Ítems de la compra: copia adaptada de addItemCompra/getItemsCompra
// (Gastos), con ids/clases propias para no interferir con el modal
// viejo mientras conviva con este durante la migración. ──
function addItemCompraNueva(){
  const cont = document.getElementById('co-items');
  const uid = 'co'+(++coItemUidSeq)+Date.now().toString(36);
  const row = document.createElement('div');
  row.className = 'compra-item-row';
  row.innerHTML = `
    <div class="prod-search-wrap" style="position:relative">
      <input type="text" class="prod-buscar" data-uid="${uid}" placeholder="Buscar producto..." autocomplete="off" oninput="buscarProdCompraNueva(this)" onfocus="buscarProdCompraNueva(this)" onkeydown="onKeydownProdBuscarCompra(event,this)" style="width:100%;height:34px;font-size:12px">
      <div class="prod-dropdown" id="co-dd-${uid}"></div>
      <input type="hidden" class="co-sel-producto" value="">
    </div>
    <select class="co-sel-variante" style="font-size:12px;height:34px"><option value="base" data-unidades="1">Unidad</option></select>
    <input type="number" class="co-input-cant" value="1" min="1" style="text-align:center;height:34px" placeholder="Cant.">
    <button class="btn btn-danger" style="padding:0;height:34px;width:28px;font-size:11px;min-width:0;display:flex;align-items:center;justify-content:center" onclick="this.closest('.compra-item-row').remove()">✕</button>`;
  cont.appendChild(row);
}
function buscarProdCompraNueva(input){
  const uid = input.dataset.uid;
  const dd = document.getElementById('co-dd-'+uid);
  const q = input.value.toLowerCase().trim();
  if(!q){ dd.style.display='none'; return; }
  // v185: sin límite de 12 y primero los que tienen la palabra en el nombre
  const _n=db.productos.filter(p=>p.nombre.toLowerCase().includes(q));
  const _o=db.productos.filter(p=>!p.nombre.toLowerCase().includes(q)&&((p.cat&&p.cat.toLowerCase().includes(q))||(p.codigo&&p.codigo.toLowerCase().includes(q))));
  const matches=q.length>=2?_n.concat(_o):_n.concat(_o).slice(0,15);
  if(!matches.length){ dd.style.display='none'; return; }
  dd.innerHTML = matches.map(p=>`<div class="prod-dropdown-item" onmousedown="seleccionarProdCompraNueva(event,'${uid}',${p.id})"><span class="prod-nombre">${p.nombre}</span><span class="prod-cat">${p.cat||''}</span></div>`).join('');
  dd.style.display='block';
}
function seleccionarProdCompraNueva(e, uid, pid){
  e.preventDefault();
  const row = document.getElementById('co-dd-'+uid).closest('.compra-item-row');
  const p = db.productos.find(x=>x.id===pid);
  if(!p) return;
  row.querySelector('.prod-buscar').value = p.nombre;
  row.querySelector('.co-sel-producto').value = pid;
  document.getElementById('co-dd-'+uid).style.display = 'none';
  const selVar = row.querySelector('.co-sel-variante');
  let opts = `<option value="base" data-unidades="1">Unidad</option>`;
  if(p.variantes && p.variantes.length){
    opts += p.variantes.map(v=>`<option value="${v.id}" data-unidades="${v.unidades||1}">${v.nombre} (${v.unidades||1} un.)</option>`).join('');
  }
  selVar.innerHTML = opts;
}
function getItemsCompraNueva(){
  const items = [];
  document.querySelectorAll('#co-items .compra-item-row').forEach(row=>{
    const pid = +row.querySelector('.co-sel-producto').value;
    if(!pid) return;
    const selVar = row.querySelector('.co-sel-variante');
    const opt = selVar.options[selVar.selectedIndex];
    const unidades = opt && opt.dataset.unidades ? +opt.dataset.unidades : 1;
    const cant = +row.querySelector('.co-input-cant').value || 0;
    if(cant<=0) return;
    const p = db.productos.find(x=>x.id===pid);
    items.push({pid, nombre: p?p.nombre:'', unidades, cant, total: cant*unidades});
  });
  return items;
}

// ── Orquestador: valida, arma la compra y ejecuta stock + plata como
// una sola unidad atómica. ──
function guardarCompra(){
  const proveedor = document.getElementById('co-proveedor').value;
  if(!proveedor){ alert('Seleccioná un proveedor.'); return; }
  const fecha = document.getElementById('co-fecha').value || isoHoy();
  const numeroFactura = document.getElementById('co-factura').value.trim();
  const items = getItemsCompraNueva();
  if(!items.length){ alert('Cargá al menos un producto recibido.'); return; }
  const totalFactura = Math.round((+document.getElementById('co-total').value||0)*100)/100;
  if(totalFactura<=0){ alert('Ingresá el total de la factura.'); return; }

  const montoPagoInput = Math.round((+document.getElementById('co-pago-monto').value||0)*100)/100;
  const cuentaId = document.getElementById('co-pago-cuenta').value || null;
  // Re-chequeo defensivo de cuentas habilitadas al momento exacto de
  // guardar (por si cambió algo desde que se abrió el modal).
  const {hayCuentas} = poblarCuentaCompra('co-pago-cuenta', cuentaId);

  let montoPago = montoPagoInput;
  let seForzoPendientePorFaltaDeCuentas = false;
  if(montoPago>0 && !hayCuentas){
    // No hay forma de pagar aunque el usuario haya cargado un monto:
    // la compra se guarda igual, queda Pendiente, se avisa después.
    montoPago = 0;
    seForzoPendientePorFaltaDeCuentas = true;
  } else if(montoPago>0 && !cuentaId){
    alert('Elegí la cuenta desde la que sale el pago, o dejá el monto en blanco para guardar la compra como pendiente.');
    return;
  }

  let compraCreada = null;
  const ok = ejecutarConReversionSiFalla(function(){
    if(!db.compras) db.compras=[];
    if(!db.next.compra) db.next.compra=1;
    const compra = {
      id: db.next.compra++,
      proveedor,
      fecha,
      numeroFactura,
      items,
      totalFactura,
      saldo: totalFactura,
      estado: 'pendiente',
      pagos: [],
      stockAplicado: false,
      creadaEn: new Date().toISOString()
    };
    db.compras.push(compra);
    aplicarIngresoStockCompra(compra); // stock — puede tirar error y revertir todo
    if(montoPago>0 && cuentaId){
      registrarMovimientoFinancieroCompra(compra, {
        monto: montoPago,
        cuentaId,
        fecha,
        comprobante: document.getElementById('co-pago-comprobante').value.trim(),
        obs: document.getElementById('co-pago-obs').value.trim()
      });
    } else {
      recalcularEstadoCompra(compra); // sin pago: queda pendiente con saldo=totalFactura
    }
    compraCreada = compra;
  });

  if(!ok) return; // ejecutarConReversionSiFalla ya avisó y revirtió todo — no seguir

  guardarDB();
  cerrarModalCompra();
  if(typeof renderStock==='function') renderStock();

  let msg = 'Compra registrada — '+compraCreada.items.length+' producto(s) sumado(s) al stock';
  if(compraCreada.estado==='pagada') msg += ' — pagada completa';
  else if(compraCreada.estado==='parcial') msg += ' — pago parcial registrado, saldo pendiente '+fmt(compraCreada.saldo);
  else msg += ' — queda pendiente'+(seForzoPendientePorFaltaDeCuentas?' (no había cuentas habilitadas para pagar ahora)':'');
  toast(msg);
}

// ══════════════════════════════════════════════════════════════════
// ETAPA D (v003) — MÓDULO COMPRAS: pago posterior sobre una compra
// puntual + pantallas de listado y detalle. Sigue sin tocar
// db.deudasProveedor en ningún punto. Todo pago/reversión usa
// exclusivamente el motor nuevo (db.cuentas / moverSaldoCuentaPorId)
// y queda envuelto en ejecutarConReversionSiFalla.
// ══════════════════════════════════════════════════════════════════

// ── Lógica pura (testable sin DOM): nunca usa alert(), siempre
// lanza Error ante un estado inválido. ──

// Aplica un pago a una compra puntual identificada por id. No permite
// pagar una compra ya saldada. El pago en sí (monto/cuenta/tope de
// saldo) lo valida registrarMovimientoFinancieroCompra (Etapa A).
// Devuelve el registro del pago, o null si ejecutarConReversionSiFalla
// tuvo que revertir todo (en ese caso ya mostró su propio aviso —
// esta función no vuelve a alertar para no duplicar el mensaje).
function abonarCompra(compraId, datosPago){
  const compra = (db.compras||[]).find(c=>c.id===compraId);
  if(!compra) throw new Error('No se encontró la compra #'+compraId+'.');
  if(compra.estado==='pagada') throw new Error('Esta compra ya está saldada.');
  let registro = null;
  const ok = ejecutarConReversionSiFalla(function(){
    registro = registrarMovimientoFinancieroCompra(compra, datosPago);
  });
  return ok ? registro : null;
}

// Revierte un pago puntual ya aplicado a una compra: devuelve el
// monto a la cuenta de origen y ajusta saldo/estado. NO borra el
// pago original (auditoría completa, mismo criterio que ya usa el
// resto del sistema para reversiones) — lo marca `revertido:true` y
// agrega un registro nuevo con monto negativo dejando constancia.
function revertirPagoCompra(compraId, pagoId, motivo){
  const compra = (db.compras||[]).find(c=>c.id===compraId);
  if(!compra) throw new Error('No se encontró la compra #'+compraId+'.');
  const pago = (compra.pagos||[]).find(p=>p.id===pagoId && !p.revertido && !p.esReversion);
  if(!pago) throw new Error('Ese pago ya no existe o ya fue revertido.');
  let ok = false;
  ejecutarConReversionSiFalla(function(){
    moverSaldoCuentaPorId(pago.cuentaId, pago.monto, 1); // devuelve la plata a la cuenta de origen
    pago.revertido = true;
    compra.saldo = Math.round((compra.saldo + pago.monto)*100)/100;
    if(!db.next.pagoCompra) db.next.pagoCompra=1;
    compra.pagos.push({
      id: db.next.pagoCompra++,
      fecha: isoHoy(),
      monto: -pago.monto,
      cuentaId: pago.cuentaId,
      comprobante: '',
      obs: motivo || ('Reversión del pago #'+pago.id),
      esReversion: true,
      pagoOriginalId: pago.id
    });
    recalcularEstadoCompra(compra);
    ok = true;
  });
  return ok;
}

// ── Pantallas: listado y detalle ──

function abrirModalCompras(){
  renderListaCompras();
  abrirModal('modal-compras');
}
function renderListaCompras(){
  const cont = document.getElementById('compras-lista');
  if(!cont) return;
  const compras = (db.compras||[]).slice().sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||'') || b.id-a.id);
  if(!compras.length){
    cont.innerHTML = '<div class="empty" style="padding:20px 0">Todavía no hay compras cargadas</div>';
    return;
  }
  const colorEstado = e => e==='pagada' ? 'var(--green-text)' : e==='parcial' ? '#c9820a' : 'var(--red-text)';
  let html = '<table style="width:100%;border-collapse:collapse;font-size:13px">';
  html += '<thead><tr style="background:var(--bg2)"><th style="padding:8px;text-align:left">Proveedor</th><th style="padding:8px;text-align:left">Fecha</th><th style="padding:8px;text-align:left">Factura</th><th style="padding:8px;text-align:right">Total</th><th style="padding:8px;text-align:right">Saldo</th><th style="padding:8px;text-align:center">Estado</th></tr></thead><tbody>';
  compras.forEach(c=>{
    html += `<tr style="border-bottom:1px solid var(--border);cursor:pointer" onclick="abrirDetalleCompra(${c.id})">
      <td style="padding:8px;font-weight:600">${c.proveedor}</td>
      <td style="padding:8px;color:var(--text3)">${isoFecha(c.fecha)}</td>
      <td style="padding:8px;color:var(--text3)">${c.numeroFactura||'—'}</td>
      <td style="padding:8px;text-align:right;font-family:'DM Mono',monospace">${fmt(c.totalFactura)}</td>
      <td style="padding:8px;text-align:right;font-weight:700;font-family:'DM Mono',monospace;color:${c.saldo>0?'var(--red-text)':'var(--green-text)'}">${c.saldo>0?fmt(c.saldo):'—'}</td>
      <td style="padding:8px;text-align:center"><span style="color:${colorEstado(c.estado)};font-weight:600">${c.estado}</span></td>
    </tr>`;
  });
  html += '</tbody></table>';
  cont.innerHTML = html;
}

function abrirDetalleCompra(compraId){
  if(restaurarSiYaEstaMinimizado('modal-detalle-compra')) return;
  renderDetalleCompra(compraId);
  cerrarModal('modal-compras');
  abrirModal('modal-detalle-compra');
}

function renderDetalleCompra(compraId){
  const compra = (db.compras||[]).find(c=>c.id===compraId);
  document.getElementById('dc-compra-id').value = compraId;
  if(!compra){
    document.getElementById('dc-titulo').textContent = 'Compra';
    document.getElementById('dc-contenido').innerHTML = '<div class="empty" style="padding:20px 0">No se encontró la compra.</div>';
    document.getElementById('dc-pago-wrap').style.display = 'none';
    return;
  }
  document.getElementById('dc-titulo').textContent = compra.proveedor+' — '+isoFecha(compra.fecha)+(compra.numeroFactura?' — Fact. '+compra.numeroFactura:'');

  let html = '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:12px">';
  html += '<thead><tr><th style="text-align:left;padding:4px">Producto</th><th style="text-align:center;padding:4px">Cant.</th></tr></thead><tbody>';
  (compra.items||[]).forEach(it=>{
    html += `<tr style="border-top:1px solid var(--border)"><td style="padding:4px">${it.nombre}</td><td style="padding:4px;text-align:center">${it.total}</td></tr>`;
  });
  html += '</tbody></table>';

  html += `<div style="display:flex;justify-content:space-between;font-weight:600;margin-bottom:8px">
    <span>Total factura: ${fmt(compra.totalFactura)}</span>
    <span style="color:${compra.saldo>0?'var(--red-text)':'var(--green-text)'}">${compra.saldo>0?'Saldo: '+fmt(compra.saldo):'Saldada ✓'}</span>
  </div>`;

  const pagos = compra.pagos||[];
  if(pagos.length){
    html += '<div style="font-size:12px;color:var(--text3);margin-bottom:4px">Pagos</div>';
    pagos.forEach(p=>{
      const cuenta = (db.cuentas||[]).find(c=>c.id===p.cuentaId);
      const nombreCuenta = cuenta ? cuenta.nombre : (p.cuentaId||'—');
      const esNegativo = p.monto<0;
      const puedeDeshacer = !p.revertido && !p.esReversion;
      html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;font-size:12px;${p.revertido?'opacity:.55;text-decoration:line-through':''}">
        <span>${isoFecha(p.fecha)} — ${nombreCuenta}${p.esReversion?' (reversión)':''}</span>
        <span style="display:flex;align-items:center;gap:6px">
          <span style="color:${esNegativo?'var(--text3)':'var(--green-text)'}">${esNegativo?'+':'-'}${fmt(Math.abs(p.monto))}</span>
          ${puedeDeshacer ? `<button class="btn btn-danger" style="font-size:10px;padding:2px 6px" onclick="deshacerPagoCompra(${compra.id},${p.id})">Deshacer</button>` : ''}
        </span>
      </div>`;
    });
  }

  document.getElementById('dc-contenido').innerHTML = html;

  const wrapPago = document.getElementById('dc-pago-wrap');
  if(compra.estado==='pagada'){
    wrapPago.style.display = 'none';
  } else {
    wrapPago.style.display = 'block';
    document.getElementById('dc-pago-monto').value = '';
    document.getElementById('dc-pago-comprobante').value = '';
    document.getElementById('dc-pago-obs').value = '';
    poblarCuentaCompra('dc-pago-cuenta', null);
  }
}

// ── Wrappers de DOM: leen el formulario, validan lo obvio con
// mensajes específicos, y delegan en la lógica pura de arriba. ──

function registrarPagoDesdeDetalleCompra(){
  const compraId = +document.getElementById('dc-compra-id').value;
  const monto = Math.round((+document.getElementById('dc-pago-monto').value||0)*100)/100;
  const cuentaId = document.getElementById('dc-pago-cuenta').value || null;
  if(monto<=0){ alert('Ingresá un monto de pago mayor a cero.'); return; }
  if(!cuentaId){ alert('Elegí la cuenta desde la que sale el pago.'); return; }

  let registro;
  try{
    registro = abonarCompra(compraId, {
      monto,
      cuentaId,
      fecha: isoHoy(),
      comprobante: document.getElementById('dc-pago-comprobante').value.trim(),
      obs: document.getElementById('dc-pago-obs').value.trim()
    });
  }catch(e){
    alert(e.message);
    return;
  }
  if(!registro) return; // ejecutarConReversionSiFalla ya mostró su propio aviso — no duplicar

  guardarDB();
  renderDetalleCompra(compraId);
  renderListaCompras();
  const compra = (db.compras||[]).find(c=>c.id===compraId);
  toast('Pago registrado'+(compra && compra.saldo>0 ? ' — saldo pendiente '+fmt(compra.saldo) : ' — compra saldada ✓'));
}

function deshacerPagoCompra(compraId, pagoId){
  if(!confirm('¿Deshacer este pago? El monto vuelve a la cuenta de origen.')) return;
  let ok;
  try{
    ok = revertirPagoCompra(compraId, pagoId, 'Deshecho manualmente desde el detalle de la compra');
  }catch(e){
    alert(e.message);
    return;
  }
  if(!ok) return;

  guardarDB();
  renderDetalleCompra(compraId);
  renderListaCompras();
  toast('Pago revertido');
}

// ══════════════════════════════════════════════════════════════════
// ETAPA E (v003) — MÓDULO COMPRAS: integración con paneles existentes.
// Agrupa db.compras por proveedor para los resúmenes de Inicio y
// Finanzas. No toca db.deudasProveedor.
// ══════════════════════════════════════════════════════════════════
function _agruparComprasPorProveedor(){
  const grupos = {};
  (db.compras||[]).forEach(c=>{
    if(!c.saldo || c.saldo<=0) return;
    const key = (c.proveedor||'Sin especificar').trim();
    if(!grupos[key]) grupos[key] = {proveedor:key, saldo:0, compras:0};
    grupos[key].saldo += c.saldo;
    grupos[key].compras++;
  });
  return Object.values(grupos)
    .map(g=>({...g, saldo: Math.round(g.saldo*100)/100}))
    .sort((a,b)=>b.saldo-a.saldo);
}

// ══════════════════════════════════════════════════════════════════
// ETAPA F (v003) — MÓDULO COMPRAS: integración con VENTAS.
// Motor FIFO para "pago directo a un tercero/proveedor" (el cliente le
// paga directo al proveedor — el dinero nunca pasa por una cuenta
// propia) — reemplaza a _distribuirPagoProveedorFIFO para Ventas,
// operando sobre db.compras en vez de db.deudasProveedor.
//
// IMPORTANTE: db.deudasProveedor NO se toca en ningún punto de este
// bloque. Cuenta Corriente y Gastos siguen usando el motor viejo
// hasta que se migren en una etapa posterior — conviven sin
// interferirse porque cada uno lee/escribe su propia colección.
// ══════════════════════════════════════════════════════════════════

// Reparte `monto` entre las compras PENDIENTES de `proveedorNombre`
// (más vieja primero). Por defecto (sin `cuentaId`) NO mueve ninguna
// cuenta propia — usa registrarMovimientoFinancieroCompra con
// cuentaId:null + sinMovimientoDeCuenta:true (Etapa A/F), para el caso
// "el cliente le pagó directo al proveedor" (Ventas / Cuenta Corriente).
// Si se pasa `cuentaId` (Etapa H: pago general al proveedor desde una
// cuenta propia), cada aplicación SÍ descuenta esa cuenta real vía el
// mismo registrarMovimientoFinancieroCompra — es el único caso en que
// este motor mueve db.cuentas. Envuelto en ejecutarConReversionSiFalla:
// si algo falla a mitad de camino, no queda ninguna compra parcialmente
// tocada ni ninguna cuenta parcialmente descontada.
// Devuelve {aplicado, restante, comprasTocadas, aplicaciones} —
// "aplicaciones" trae {compraId, montoAplicado, pagoId} para poder
// revertir con precisión después.
function distribuirPagoProveedorFIFOCompras(proveedorNombre, monto, fecha, obs, cuentaId){
  const montoInicial = Math.round((+monto||0)*100)/100;
  let resultado = {aplicado:0, restante:montoInicial, comprasTocadas:[], aplicaciones:[]};
  if(montoInicial<=0 || !proveedorNombre) return resultado;

  const ok = ejecutarConReversionSiFalla(function(){
    const pendientes = (db.compras||[])
      .filter(c=>c.saldo>0 && (c.proveedor||'').trim()===proveedorNombre.trim())
      .sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'') || a.id-b.id);
    let restante = montoInicial;
    let aplicado = 0;
    const comprasTocadas = [];
    const aplicaciones = [];
    for(const c of pendientes){
      if(restante<=0) break;
      const usar = Math.min(restante, c.saldo);
      if(usar<=0) continue;
      const pagoOpts = cuentaId
        ? {monto: usar, cuentaId, fecha, obs: obs||''}
        : {monto: usar, cuentaId: null, sinMovimientoDeCuenta: true, fecha, obs: obs||''};
      const registroPago = registrarMovimientoFinancieroCompra(c, pagoOpts);
      restante = Math.round((restante-usar)*100)/100;
      aplicado = Math.round((aplicado+usar)*100)/100;
      comprasTocadas.push(c.id);
      aplicaciones.push({compraId:c.id, montoAplicado:Math.round(usar*100)/100, pagoId:registroPago.id});
    }
    resultado = {aplicado, restante, comprasTocadas, aplicaciones};
  });

  if(!ok){
    // ejecutarConReversionSiFalla ya avisó y revirtió todo — no hay
    // que devolver aplicaciones que en los hechos no quedaron guardadas.
    return {aplicado:0, restante:montoInicial, comprasTocadas:[], aplicaciones:[]};
  }
  return resultado;
}

// Revierte EXACTAMENTE las aplicaciones que quedaron guardadas dentro
// de un pago de venta (p.aplicacionesProveedor) cuando ese pago se
// distribuyó con distribuirPagoProveedorFIFOCompras. A propósito NO
// vuelve a correr un FIFO inverso (las compras del proveedor pueden
// haber cambiado desde entonces). Reutiliza revertirPagoCompra
// (Etapa D) — que ya deja el rastro de auditoría y ya sabe no mover
// ninguna cuenta cuando el pago original tenía cuentaId:null.
function revertirAplicacionesProveedorCompras(aplicaciones, motivo){
  (aplicaciones||[]).forEach(a=>{
    const compra = (db.compras||[]).find(c=>c.id===a.compraId);
    if(!compra) return; // la compra ya no existe: no hay nada que restaurar con precisión
    try{
      revertirPagoCompra(a.compraId, a.pagoId, motivo || 'Reversión de pago directo a proveedor (edición/anulación de venta)');
    }catch(e){
      console.warn('No se pudo revertir automáticamente la aplicación sobre la compra #'+a.compraId+': '+e.message);
    }
  });
}

// GASTOS LR / GASTOS VIDA SOBRE EL MOTOR NUEVO DE CUENTAS A partir de acá, un gasto (LR o Vida) que mueve plata guarda su efecto real en gasto.pagos[] (… (historial no publicado: 14-gastos-y-compras.md)

// Mapa de las 4 transferencias legacy conocidas → cuentaId. Es un
// subconjunto A PROPÓSITO de resolverCuentaDesdeString: acá no entra
// 'Tarjeta' (nunca tuvo cuenta en el motor viejo de Gastos).
const TRANSFERENCIA_LEGACY_A_CUENTA_GASTO = {
  'Transferencia Galicia Rodri': 'galicia_rodri',
  'Transferencia Nx Rodri': 'nx_rodri',
  'Transferencia MP Luli': 'mp_luli',
  'Transferencia Santander Luli': 'santander_luli'
};

// Devuelve [{cuentaId, monto}, ...] con SOLO los movimientos que el
// motor viejo realmente aplicó para este gasto — nunca inventa ni
// "corrige" nada. canal: g.canal (Gastos LR) o undefined (Gastos Vida,
// que nunca tuvo canal, así que el efectivo legacy ahí NUNCA se movió).
function reconstruirEfectoLegacyGasto(pago, pagoDividido, monto, canal){
  const filas = (pagoDividido && pagoDividido.length) ? pagoDividido
    : (pago && pago!=='en_deuda' ? [{medio:pago, monto:monto}] : []);
  const out = [];
  filas.forEach(r=>{
    let cuentaId = null;
    if(r.medio==='Efectivo'){
      if(canal==='local') cuentaId='caja_local';
      else if(canal==='envios') cuentaId='efectivo_repartidor';
      // general / sin canal: el motor viejo nunca tocó nada acá.
    } else {
      cuentaId = TRANSFERENCIA_LEGACY_A_CUENTA_GASTO[r.medio] || null; // Tarjeta y cualquier otro string → null
    }
    if(cuentaId && r.monto) out.push({cuentaId, monto:r.monto});
  });
  return out;
}

// Mapa entre el valor del <select> "tipo" de Gastos (LR/Vida) y el
// formaPagoId real de db.formasPago.
const GASTO_TIPO_A_FORMAPAGOID = {'Efectivo':'efectivo','Transferencia':'transferencia','Tarjeta':'tarjeta_debito'};

// Devuelve true si esta combinación forma de pago + canal EXIGE elegir
// una cuenta real (no puede autoasignarse). Reglas nuevas (v018):
// - Efectivo con canal local/envíos: se autoasigna (Caja Local /
//   Efectivo Repartidor), no exige nada — no cambia respecto de antes.
// - Efectivo con canal general, o sin canal (Gastos Vida): SIEMPRE
//   exige cuenta — antes esto no tocaba ninguna cuenta; ahora sí, con
//   la cuenta que el usuario elija (ej. Caja Casa/Efectivo Caja
//   General).
// - Transferencia y Tarjeta: siempre exigen cuenta (Tarjeta corrige el
//   bug legacy de no tener ninguna cuenta asociada).
function requiereCuentaGasto(formaPagoId, canal){
  if(formaPagoId==='efectivo') return canal!=='local' && canal!=='envios';
  if(formaPagoId==='transferencia' || formaPagoId==='tarjeta_debito') return true;
  return false;
}

// Arma gasto.pagos[] a partir de {formaPagoId, cuentaId, monto} ya
// elegidos en el formulario. A propósito NO reutiliza
// construirPagosDesdeSeleccionVenta: esa función auto-asigna
// cuentaId='caja_local' para CUALQUIER canal que no sea 'envios' —
// eso pisaría la regla nueva de que Efectivo con canal general (o sin
// canal, Gastos Vida) exige una cuenta explícita, sin default
// silencioso. La validación de "falta elegir cuenta" se hace ANTES de
// llamar a esta función (ver guardarGasto/guardarGastoVida).
function construirPagosDesdeSeleccionGasto(fila, canal){
  let cuentaId = fila.cuentaId || null;
  if(fila.formaPagoId==='efectivo'){
    if(canal==='local') cuentaId='caja_local';
    else if(canal==='envios') cuentaId='caja_general'; // v019: antes 'efectivo_repartidor' (discontinuada)
    // general/sin canal: cuentaId ya viene elegido por el usuario (validado antes)
  }
  return {cuentaId, formaPagoId:fila.formaPagoId||null, monto:fila.monto, comision:null};
}

// IMPORTANTE — signo invertido respecto de aplicarPagosVenta/
// revertirPagosVenta: en una Venta el dinero ENTRA (aplicar=+1,
// revertir=-1); en un Gasto el dinero SALE (aplicar=-1, revertir=+1).
// Por eso estas dos funciones son propias de Gastos y no reutilizan
// aplicarPagosVenta/revertirPagosVenta pese a tener la misma forma de
// pagos[].

// Aplica el efecto financiero de un gasto con pagos[] (formato nuevo
// exclusivamente — un gasto legacy jamás se "aplica" de nuevo, solo
// se revierte si corresponde). La plata SALE de la cuenta (signo -1).
function aplicarEfectoGasto(g){
  (g.pagos||[]).forEach(p=>{
    if(!p.cuentaId) return;
    moverSaldoCuentaPorId(p.cuentaId, p.monto, -1);
  });
}
// Revierte el efecto financiero real de un gasto YA PAGADO (LR o
// Vida), sea formato nuevo (g.pagos[]) o legacy (reconstruido fiel,
// sin inventar). La plata VUELVE a la cuenta (signo +1). No hace nada
// si el gasto nunca se aplicó (pago==='en_deuda' o pagado===false) —
// eso lo decide quien llama.
function revertirEfectoGasto(g){
  if(g.pagos && g.pagos.length){
    g.pagos.forEach(p=>{
      if(!p.cuentaId) return;
      moverSaldoCuentaPorId(p.cuentaId, p.monto, 1);
    });
  } else {
    const legacy = reconstruirEfectoLegacyGasto(g.pago, g.pagoDividido, g.monto, g.canal);
    legacy.forEach(r=>moverSaldoCuentaPorId(r.cuentaId, r.monto, 1));
  }
}

// Gastos LR sobre el motor nuevo de cuentas (historial no publicado: 14-gastos-y-compras.md)
let _gastoOperacionEnCurso=false;
function _nuevoIdGasto(){
  if(!db.next) db.next={};
  const id=Math.max(db.next.gasto||1,_maxIdLista(db.gastos)+1);
  db.next.gasto=id+1;
  return id;
}
async function _ejecutarOperacionGastoAtomica(mutadora){
  const nuevoLM=Date.now();
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const r=ejecutarSobreSnapshotServidor(datos,function(){ return mutadora(); });
    const dif=calcularCamposModificados(datos,r.datos);
    let escrito=null;
    if(Object.keys(dif.payload).length){
      transaction.update(FS_DOC,Object.assign({},dif.payload,{_lastModified:nuevoLM}));
      escrito=nuevoLM;
    }
    return {resultado:r.resultado,locales:dif.locales,lastModifiedEscrito:escrito,
            servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
// Corre una operación sobre gastos de forma segura. Devuelve true solo si la nube la confirmó
// (o se verificó que ya estaba aplicada). Si devuelve false, esta computadora no cambió nada.
//   mutadora: se ejecuta sobre la foto del servidor (db = datos de la nube)
//   verificar(datosNube): true si la operación ya figura aplicada en la nube
async function correrOperacionGastoSegura(mutadora, verificar, queHacia){
  if(_gastoOperacionEnCurso) return false;
  _gastoOperacionEnCurso=true;
  try{
    const r=await _ejecutarOperacionGastoAtomica(mutadora);
    aplicarCamposServidorALocal(r.locales);
    if(r.servidorEstabaAlDia && r.lastModifiedEscrito) db._lastModified=r.lastModifiedEscrito;
    try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
    return true;
  }catch(e){
    if(e && e.code==='gasto-no-existe'){
      alert('Este gasto ya no existe en la nube (puede haberse eliminado desde otra computadora). No se guardó nada. Recargá la página (F5).');
      return false;
    }
    console.error('No se pudo '+queHacia+':',e);
    const certeza=clasificarErrorBatch(e);
    if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
      alert('NO se pudo '+queHacia+' (revisá tu conexión a internet). No se aplicó ningún cambio — podés volver a intentarlo.');
      return false;
    }
    // Incierto: no se asume nada, se consulta la nube.
    let real=null;
    try{ const dP=await FS_DOC.get(); real=dP.exists?dP.data():null; }catch(e2){ real=null; }
    if(real && verificar(real)){
      aplicarCamposServidorALocal({whole:{gastos:real.gastos||[]},sub:{saldosCuentas:real.saldosCuentas||{},next:(real.next&&real.next.gasto!==undefined)?{gasto:real.next.gasto}:{}}});
      try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e3){}
      return true;
    }
    if(real){
      alert('NO se pudo '+queHacia+': la conexión falló y se verificó en la nube que no se aplicó ningún cambio. Podés volver a intentarlo.');
    } else {
      alert('No se pudo confirmar si el cambio llegó a la nube (se perdió la conexión y no se pudo verificar). Esta computadora no cambió nada. Recargá la página (F5) y revisá la lista de gastos antes de volver a cargarlo.');
    }
    return false;
  }finally{
    _gastoOperacionEnCurso=false;
  }
}
function _mismoGasto(g,c){
  return g && g.fecha===c.fecha && g.cat===c.cat && g.canal===c.canal && (g.desc||'')===(c.desc||'') && g.monto===c.monto && (g.proveedor||'')===(c.proveedor||'');
}
async function guardarGasto(){
  if(_gastoOperacionEnCurso) return; // doble clic: la primera operación sigue en curso
  const monto = +document.getElementById('g-monto').value||0;
  if(!monto){alert('Ingresá un monto.');return;}
  const id = document.getElementById('g-id').value;
  const canal = document.getElementById('g-canal').value;
  const tipoPago = document.getElementById('g-pago-tipo').value; // 'efectivo'|'transferencia'|'tarjeta_debito'|'en_deuda'
  let filasPago = null;
  if(tipoPago!=='en_deuda'){
    // v178: con más de una forma de pago, tienen que sumar justo el monto del gasto
    const _stG=estadoSplitGasto();
    if(_stG.activo && Math.abs(_stG.falta)>=0.005){
      if(_stG.falta>0) alert('Pagaste con más de una forma, pero falta asignar '+fmt(_stG.falta)+'.\n\nCompletá los montos (o tocá "Poner lo que falta") hasta llegar a '+fmt(_stG.total)+'.');
      else alert('Las formas de pago suman '+fmt(_stG.asignado)+', '+fmt(-_stG.falta)+' más que el gasto ('+fmt(_stG.total)+'). Corregí los montos.');
      return;
    }
    filasPago = leerFormasPagoGasto(monto, canal);
    if(filasPago===false) return; // error de validación, ya se avisó
  }
  const campos={
    fecha: document.getElementById('g-fecha').value,
    cat: document.getElementById('g-cat').value,
    canal, monto,
    desc: document.getElementById('g-desc').value,
    proveedor: document.getElementById('g-proveedor').value
  };
  const quedaEnDeuda = tipoPago==='en_deuda';
  const idsAntes=new Set((db.gastos||[]).map(function(g){return g.id;}));
  const btn=document.querySelector('#modal-gasto button[onclick="guardarGasto()"]');
  const textoBtn=btn?btn.textContent:'';
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  let ok=false;
  try{
    ok = await correrOperacionGastoSegura(function(){
      // Corre sobre los datos de la NUBE (db = foto del servidor).
      if(!db.gastos) db.gastos=[];
      const idx = id ? db.gastos.findIndex(function(g){return g.id===+id;}) : -1;
      if(id && idx<0){ const e=new Error('El gasto ya no existe'); e.code='gasto-no-existe'; throw e; }
      const gastoAnterior = idx>=0 ? db.gastos[idx] : null;
      // 1) Revertir el efecto anterior, si el gasto ya estaba pagado.
      if(gastoAnterior && gastoAnterior.pago!=='en_deuda') revertirEfectoGasto(gastoAnterior);
      // 2) Construir el registro nuevo.
      let pagosNuevos = null, legacy = {pago:'en_deuda', pagoDividido:null};
      if(filasPago){
        pagosNuevos = filasPago.map(function(f){return construirPagosDesdeSeleccionGasto(f, canal);});
        legacy = generarCamposLegacyDesdePagos(pagosNuevos);
      }
      const dat = {
        id: id?+id:_nuevoIdGasto(),
        fecha: campos.fecha, cat: campos.cat, canal, desc: campos.desc, monto,
        pago: legacy.pago, pagado: tipoPago!=='en_deuda', proveedor: campos.proveedor,
        hora: hora(), desdeCaja: true
      };
      if(legacy.pagoDividido) dat.pagoDividido = legacy.pagoDividido;
      if(pagosNuevos) dat.pagos = pagosNuevos;
      if(idx>=0) db.gastos[idx]=dat; else db.gastos.push(dat);
      // 3) Aplicar el efecto nuevo, si corresponde.
      if(pagosNuevos) aplicarEfectoGasto(dat);
      return dat;
    }, function(real){
      const lista=real.gastos||[];
      if(id) return _mismoGasto(lista.find(function(g){return g.id===+id;}),campos);
      return lista.some(function(g){ return !idsAntes.has(g.id) && _mismoGasto(g,campos); });
    }, id?'guardar los cambios del gasto':'registrar el gasto');
  }finally{
    if(btn){ btn.disabled=false; btn.textContent=textoBtn; }
  }
  if(!ok) return; // el formulario queda abierto, sin cambios locales

  const mg = document.getElementById('modal-gasto');
  mg.style.zIndex = '';
  cerrarModal('modal-gasto');
  renderGastos();
  if(document.getElementById('modal-ver-caja').classList.contains('open')){renderVerCaja();}
  renderCaja();
  if(typeof renderPanelCaja==='function') renderPanelCaja('local');
  updateInicio();
  toast(quedaEnDeuda?'📋 Gasto registrado como pendiente de pago':(id?'Gasto actualizado':'Gasto registrado'));
}

// ── TOGGLE DEUDA PROVEEDOR ──
function toggleDeudaProveedor(){
  const pago = document.getElementById('g-pago-tipo').value;
  const wrap = document.getElementById('g-deuda-venc-wrap');
  if(wrap) wrap.style.display = pago==='en_deuda' ? 'block' : 'none';
}

// ── PAGO DIVIDIDO EN GASTOS (varias formas de pago para un mismo gasto) ──
let gPagoSplitCount = 0;
function opcionesCuentaGastoHTML(formaPagoId, valorSeleccionado){
  if(formaPagoId!=='efectivo' && formaPagoId!=='transferencia' && formaPagoId!=='tarjeta_debito') return '';
  const tipoDestino = formaPagoId==='efectivo' ? 'efectivo' : 'no_efectivo';
  const cuentas = cuentasDisponiblesPara('gastos', tipoDestino);
  if(!cuentas.length) return '<option value="">Sin cuentas configuradas</option>';
  return '<option value="">— Seleccionar —</option>'+cuentas.map(c=>`<option value="${c.id}" ${c.id===valorSeleccionado?'selected':''}>${c.nombre}${c.favorita?' ⭐':''}</option>`).join('');
}
// v178: "Pagué con más de una forma" rediseñado, igual que en Ventas: cada forma con su monto
// (también la primera, en g-pago-principal-monto), aviso de cuánto falta y no se guarda hasta que
// sume justo el total. Al guardar se sigue usando leerFormasPagoGasto() (la 1ª forma = el resto).
let _gSplitPrincipalAuto=false;
function agregarFormaPagoGasto(monto, tipoPreset, cuentaPreset){
  gPagoSplitCount++;
  const cont = document.getElementById('g-pago-split-extra');
  const restaurando = monto!==undefined && monto!==null && monto!=='';
  if(restaurando && !cont.querySelector('.g-pago-split-row')) _gSplitPrincipalAuto=true;
  const row = document.createElement('div');
  row.className = 'g-pago-split-row';
  row.style.cssText = 'display:flex;gap:6px;margin-top:6px;align-items:center';
  const principal=(document.getElementById('g-pago-tipo')||{}).value;
  const tipoInicial = tipoPreset || (principal==='efectivo' ? 'transferencia' : 'efectivo');
  const cuentaInicial = cuentaPreset || cuentaDefaultParaFormaPago(tipoInicial,'gastos');
  row.innerHTML = `
    <span class="split-n g-split-n"></span>
    <select style="flex:1.1;height:34px;min-width:0" class="g-pago-split-tipo" onchange="onCambioTipoSplitGasto(this)">
      <option value="efectivo">Efectivo</option>
      <option value="transferencia">Transferencia</option>
      <option value="tarjeta_debito">Tarjeta</option>
    </select>
    <select style="flex:1.3;height:34px;min-width:0" class="g-pago-split-cuenta">${opcionesCuentaGastoHTML(tipoInicial, cuentaInicial)}</select>
    <input type="number" min="0" placeholder="Monto" class="g-pago-split-monto" style="flex:1;height:34px;min-width:0;font-weight:600" value="${restaurando?monto:''}" oninput="actualizarInfoSplitGasto()">
    <button type="button" class="btn btn-danger" style="padding:4px 9px;font-size:11px" onclick="this.closest('.g-pago-split-row').remove();actualizarInfoSplitGasto()" title="Quitar esta forma">✕</button>`;
  row.querySelector('.g-pago-split-tipo').value = tipoInicial;
  cont.appendChild(row);
  actualizarInfoSplitGasto();
  if(!restaurando){
    const pm=document.getElementById('g-pago-principal-monto');
    if(pm && pm.value==='') pm.focus(); else { const m=row.querySelector('.g-pago-split-monto'); if(m) m.focus(); }
  }
}
function onCambioTipoSplitGasto(sel){
  const row=sel.closest('.g-pago-split-row');
  const cuentaSel=row.querySelector('.g-pago-split-cuenta');
  cuentaSel.innerHTML=opcionesCuentaGastoHTML(sel.value, cuentaDefaultParaFormaPago(sel.value,'gastos'));
  actualizarInfoSplitGasto();
}
function estadoSplitGasto(){
  const total = Math.round((+document.getElementById('g-monto').value||0)*100)/100;
  const extraRows = [...document.querySelectorAll('#g-pago-split-extra > .g-pago-split-row')];
  if(!extraRows.length) return {activo:false, total, asignado:total, falta:0};
  const pm=document.getElementById('g-pago-principal-monto');
  const principal = pm ? (+pm.value||0) : 0;
  const sumExtra = extraRows.reduce((a,row)=>a+(+row.querySelector('.g-pago-split-monto').value||0),0);
  const asignado = Math.round((principal+sumExtra)*100)/100;
  return {activo:true, total, asignado, falta:Math.round((total-asignado)*100)/100, principal, extraRows};
}
function _gSplitNombre(sel){ return sel && sel.selectedIndex>=0 && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent.trim() : ''; }
function actualizarInfoSplitGasto(){
  const info = document.getElementById('g-pago-split-info');
  if(!info) return;
  info.textContent='';
  const extraRows = [...document.querySelectorAll('#g-pago-split-extra > .g-pago-split-row')];
  const activo = extraRows.length>0;
  const wrapPM=document.getElementById('g-pago-principal-monto-wrap');
  const panel=document.getElementById('g-pago-split-panel');
  const btn=document.getElementById('g-pago-split-btn');
  if(wrapPM) wrapPM.style.display = activo ? 'block' : 'none';
  if(panel) panel.style.display = activo ? 'block' : 'none';
  if(btn) btn.style.display = activo ? 'none' : '';
  const pm=document.getElementById('g-pago-principal-monto');
  if(!activo){ if(pm) pm.value=''; _gSplitPrincipalAuto=false; return; }
  extraRows.forEach((row,i)=>{ const n=row.querySelector('.g-split-n'); if(n) n.textContent=i+2; });
  if(_gSplitPrincipalAuto && pm && pm.value===''){
    const tot=+document.getElementById('g-monto').value||0;
    if(tot>0){
      const sumExtra=extraRows.reduce((a,row)=>a+(+row.querySelector('.g-pago-split-monto').value||0),0);
      pm.value=Math.max(0, Math.round((tot-sumExtra)*100)/100);
      _gSplitPrincipalAuto=false;
    }
  }
  const st=estadoSplitGasto();
  const partes=[];
  if(st.principal>0) partes.push(fmt(st.principal)+' '+_gSplitNombre(document.getElementById('g-pago-tipo')));
  extraRows.forEach(row=>{ const m=+row.querySelector('.g-pago-split-monto').value||0; if(m>0) partes.push(fmt(m)+' '+_gSplitNombre(row.querySelector('.g-pago-split-tipo'))); });
  const est=document.getElementById('g-split-estado');
  if(est){
    if(!st.total){ est.className='split-estado falta'; est.innerHTML='<span>Primero poné el monto total del gasto</span><span></span>'; }
    else if(Math.abs(st.falta)<0.005){ est.className='split-estado ok'; est.innerHTML=`<span>✓ Completo: ${escHtml(partes.join(' + '))}</span><span>${fmt(st.total)}</span>`; }
    else if(st.falta>0){ est.className='split-estado falta'; est.innerHTML=`<span>⚠ Falta asignar</span><span>${fmt(st.falta)}</span>`; }
    else { est.className='split-estado pasa'; est.innerHTML=`<span>⚠ Te pasaste del total (${fmt(st.total)})</span><span>${fmt(-st.falta)}</span>`; }
  }
  const comp=document.getElementById('g-split-completar');
  if(comp){
    let destino;
    if(pm && pm.value==='') destino='forma 1';
    else { const vac=extraRows.filter(r=>r.querySelector('.g-pago-split-monto').value===''); destino='forma '+((vac.length? extraRows.indexOf(vac[0]) : extraRows.length-1)+2); }
    if(st.total && st.falta>0.005){ comp.style.display=''; comp.textContent='↳ Poner lo que falta ('+fmt(st.falta)+') en la '+destino; }
    else comp.style.display='none';
  }
}
function completarSplitGasto(){
  const st=estadoSplitGasto(); if(!st.activo || st.falta<=0.005) return;
  const pm=document.getElementById('g-pago-principal-monto');
  let inp;
  if(pm && pm.value==='') inp=pm;
  else { const vac=st.extraRows.find(r=>r.querySelector('.g-pago-split-monto').value===''); inp=(vac||st.extraRows[st.extraRows.length-1]).querySelector('.g-pago-split-monto'); }
  inp.value=Math.round(((+inp.value||0)+st.falta)*100)/100;
  if(inp===pm) _gSplitPrincipalAuto=false;
  actualizarInfoSplitGasto();
}
function limpiarSplitGasto(){
  gPagoSplitCount = 0;
  _gSplitPrincipalAuto = false;
  const cont = document.getElementById('g-pago-split-extra');
  if(cont) cont.innerHTML='';
  const info = document.getElementById('g-pago-split-info');
  if(info) info.textContent='';
  const pm=document.getElementById('g-pago-principal-monto'); if(pm) pm.value='';
  const wrapPM=document.getElementById('g-pago-principal-monto-wrap'); if(wrapPM) wrapPM.style.display='none';
  const panel=document.getElementById('g-pago-split-panel'); if(panel) panel.style.display='none';
  const btn=document.getElementById('g-pago-split-btn'); if(btn) btn.style.display='';
}
// Convierte una fila de UI (tipo + cuenta) a {formaPagoId,cuentaId,monto}.
function filaSeleccionAPagoGasto(formaPagoId, cuentaId, monto){
  return {formaPagoId, cuentaId: cuentaId||null, monto};
}
// Lee el formulario completo (principal + filas combinadas) de Gastos
// y devuelve [{formaPagoId,cuentaId,monto}, ...] listas para
// construirPagosDesdeSeleccionGasto. Valida: la suma no supera el
// total, y toda fila que requiereCuentaGasto() tiene su cuenta
// elegida. Devuelve false ante cualquier error (ya avisado con alert).
function leerFormasPagoGasto(totalMonto, canal){
  const principalTipo=document.getElementById('g-pago-tipo').value;
  const principalCuentaSel=document.getElementById('g-pago-cuenta');
  const principalCuenta=principalCuentaSel?principalCuentaSel.value:'';
  const extraRows=[...document.querySelectorAll('#g-pago-split-extra > .g-pago-split-row')];
  let filas;
  if(!extraRows.length){
    filas=[filaSeleccionAPagoGasto(principalTipo, principalCuenta, totalMonto)];
  } else {
    const filasExtra=extraRows.map(row=>filaSeleccionAPagoGasto(
      row.querySelector('.g-pago-split-tipo').value,
      row.querySelector('.g-pago-split-cuenta').value,
      +row.querySelector('.g-pago-split-monto').value||0
    ));
    const sumExtra=filasExtra.reduce((a,f)=>a+f.monto,0);
    const resto=Math.round((totalMonto-sumExtra)*100)/100;
    if(resto<0){ alert('La suma de las formas de pago supera el monto total del gasto.'); return false; }
    filas=[filaSeleccionAPagoGasto(principalTipo, principalCuenta, resto), ...filasExtra.filter(f=>f.monto>0)];
  }
  for(const f of filas){
    if(requiereCuentaGasto(f.formaPagoId, canal) && !f.cuentaId){
      const etiqueta = f.formaPagoId==='efectivo'?'Efectivo':(f.formaPagoId==='tarjeta_debito'?'Tarjeta':'Transferencia');
      alert('Elegí la cuenta desde la que sale el pago en '+etiqueta+'.');
      return false;
    }
  }
  return filas;
}

// ── ABRIR MODAL DEUDAS PROVEEDOR ──
function abrirModalDeudasProv(){
  renderDeudasProv();
  abrirModal('modal-deudas-prov');
}

// ══════════════════════════════════════════════════════════════════
// ETAPA H (v003) — MÓDULO COMPRAS: pantalla "Deudas a proveedores"
// reescrita por completo sobre db.compras. Reutiliza:
// - _agruparComprasPorProveedor() (Etapa E) para el listado agrupado.
// - distribuirPagoProveedorFIFOCompras(..., cuentaId) (Etapa F/G/H)
//   para el pago general — ahora con cuentaId real, así que SÍ mueve
//   la cuenta elegida (a diferencia de Ventas/Cta.Cte., que nunca
//   mueven cuenta porque el dinero fue directo al proveedor).
// - poblarCuentaCompra()/cuentasDisponiblesCompra() (Etapa B) para el
//   selector dinámico de cuentas.
// - abrirDetalleCompra() (Etapa D) para ver/pagar una compra puntual.
// Cero lecturas o escrituras de db.deudasProveedor en todo el bloque.
// ══════════════════════════════════════════════════════════════════

function renderDeudasProv(){
  const grupos = _agruparComprasPorProveedor();
  let html='';
  if(!grupos.length){
    html='<div class="empty" style="padding:20px 0">Sin deudas pendientes con proveedores 🎉</div>';
  } else {
    html='<table style="width:100%;border-collapse:collapse;font-size:13px">';
    html+='<thead><tr style="background:var(--bg2)"><th style="padding:8px;text-align:left">Proveedor</th><th style="padding:8px;text-align:left">Compras pendientes</th><th style="padding:8px;text-align:right">Saldo total</th><th style="padding:8px"></th></tr></thead><tbody>';
    grupos.forEach(g=>{
      html+=`<tr style="border-bottom:1px solid var(--border);cursor:pointer" onclick="abrirDetalleProveedor('${g.proveedor.replace(/'/g,"\\'")}')">
        <td style="padding:10px 8px;font-weight:600">${g.proveedor}</td>
        <td style="padding:10px 8px;color:var(--text3);font-size:12px">${g.compras}</td>
        <td style="padding:10px 8px;text-align:right;font-weight:700;color:var(--red-text);font-family:'DM Mono',monospace">${fmt(g.saldo)}</td>
        <td style="padding:10px 8px;text-align:right"><button class="btn" style="font-size:11px;padding:4px 12px" onclick="event.stopPropagation();abrirDetalleProveedor('${g.proveedor.replace(/'/g,"\\'")}')">Ver detalle</button></td>
      </tr>`;
    });
    html+='</tbody></table>';
  }
  document.getElementById('deudas-prov-lista').innerHTML=html;
}

function abrirDetalleProveedor(proveedorNombre){
  renderDetalleProveedor(proveedorNombre);
  cerrarModal('modal-deudas-prov');
  abrirModal('modal-detalle-deuda-prov');
}

// Compras PENDIENTES (saldo>0) de un proveedor, más viejas primero —
// misma fuente y mismo orden que usa el motor FIFO, para que lo que
// se ve acá coincida exactamente con lo que un pago general va a tocar.
function _comprasPendientesDeProveedor(proveedorNombre){
  return (db.compras||[])
    .filter(c=>c.saldo>0 && (c.proveedor||'').trim()===(proveedorNombre||'').trim())
    .sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'') || a.id-b.id);
}

function renderDetalleProveedor(proveedorNombre){
  const compras = _comprasPendientesDeProveedor(proveedorNombre);
  const saldoTotal = Math.round(compras.reduce((a,c)=>a+c.saldo,0)*100)/100;
  document.getElementById('ddp-proveedor').value = proveedorNombre;
  if(!compras.length){
    document.getElementById('ddp-titulo').textContent = proveedorNombre;
    document.getElementById('ddp-contenido').innerHTML = '<div class="empty" style="padding:20px 0">Sin saldo pendiente con este proveedor 🎉</div>';
    document.getElementById('ddp-btn-pago').style.display = 'none';
    return;
  }
  document.getElementById('ddp-btn-pago').style.display = 'inline-flex';
  document.getElementById('ddp-titulo').textContent = proveedorNombre+' — Saldo total: '+fmt(saldoTotal);
  let html = '<table style="width:100%;border-collapse:collapse;font-size:12px">';
  html += '<thead><tr><th style="text-align:left;padding:4px">Compra</th><th style="text-align:right;padding:4px">Total</th><th style="text-align:right;padding:4px">Saldo</th><th></th></tr></thead><tbody>';
  compras.forEach(c=>{
    html += `<tr style="border-top:1px solid var(--border);cursor:pointer" onclick="abrirDetalleCompra(${c.id})">
        <td style="padding:4px;color:var(--text2)">${isoFecha(c.fecha)}${c.numeroFactura?' — Fact. '+c.numeroFactura:''}</td>
        <td style="padding:4px;text-align:right;color:var(--text3)">${fmt(c.totalFactura)}</td>
        <td style="padding:4px;text-align:right;font-weight:600;color:var(--red-text)">${fmt(c.saldo)}</td>
        <td style="padding:4px;text-align:right"><span style="font-size:11px;color:var(--text3)">${c.estado==='parcial'?'parcial':''}</span></td>
      </tr>`;
  });
  html += '</tbody></table>';
  html += '<div style="font-size:11px;color:var(--text3);margin-top:8px">Tocá una compra para ver su detalle y pagarla individualmente, o usá "Registrar pago" para abonar un monto general que se reparte por FIFO (la más vieja primero).</div>';
  document.getElementById('ddp-contenido').innerHTML = html;
}

function irARegistrarPagoDesdeDetalle(){
  const proveedor=document.getElementById('ddp-proveedor').value;
  cerrarModal('modal-detalle-deuda-prov');
  abrirAbonarProveedor(proveedor);
}

function abrirAbonarProveedor(proveedorNombre){
  if(restaurarSiYaEstaMinimizado('modal-abonar-deuda')) return;
  const compras = _comprasPendientesDeProveedor(proveedorNombre);
  const saldoTotal = Math.round(compras.reduce((a,c)=>a+c.saldo,0)*100)/100;
  if(!compras.length){ alert('Ese proveedor no tiene saldo pendiente.'); return; }
  document.getElementById('ad-proveedor').value=proveedorNombre;
  document.getElementById('ad-fecha').value=isoHoy();
  document.getElementById('ad-monto').value='';
  document.getElementById('ad-obs').value='';
  document.getElementById('ad-resumen').innerHTML=
    `<strong>${proveedorNombre}</strong> — ${compras.length} compra(s) pendiente(s)<br>
     <span style="color:var(--red-text)">Saldo total pendiente: ${fmt(saldoTotal)}</span>
     <div style="font-size:11px;color:var(--text3);margin-top:4px">El pago se descuenta primero de la compra más vieja pendiente. Podés abonar cualquier monto, no hace falta que sea el total.</div>`;
  poblarCuentaCompra('ad-cuenta', null);
  actualizarAvisoCuentaAbonar();
  cerrarModal('modal-deudas-prov');
  cerrarModal('modal-detalle-deuda-prov');
  abrirModal('modal-abonar-deuda');
}

// A diferencia de la carga de una compra (donde "sin cuentas" se
// resuelve dejándola Pendiente sin bloquear), acá el usuario está
// pidiendo explícitamente PAGAR AHORA — si no hay ninguna cuenta
// habilitada no hay forma de cumplir eso, así que se bloquea el botón
// con un aviso claro en vez de dejar guardar un pago sin cuenta real.
function actualizarAvisoCuentaAbonar(){
  const {hayCuentas} = poblarCuentaCompra('ad-cuenta', document.getElementById('ad-cuenta').value);
  const aviso = document.getElementById('ad-cuenta-aviso');
  const btn = document.getElementById('ad-btn-confirmar');
  if(!hayCuentas){
    aviso.style.display='block';
    aviso.textContent='⚠ No hay ninguna cuenta habilitada para pagar. Habilitá una cuenta (Configuración → Cuentas) antes de registrar este pago.';
    btn.disabled = true;
  } else {
    aviso.style.display='none';
    aviso.textContent='';
    btn.disabled = false;
  }
  return hayCuentas;
}

function confirmarAbonarProveedor(){
  const proveedor=document.getElementById('ad-proveedor').value;
  const monto=+document.getElementById('ad-monto').value||0;
  if(!monto){alert('Ingresá un monto.');return;}
  const compras = _comprasPendientesDeProveedor(proveedor);
  const saldoTotal = Math.round(compras.reduce((a,c)=>a+c.saldo,0)*100)/100;
  if(!compras.length){alert('No se encontró saldo pendiente de ese proveedor.');return;}
  if(monto>saldoTotal+0.5){alert('El monto supera el saldo total pendiente con '+proveedor+' ('+fmt(saldoTotal)+')');return;}
  const cuentaId=document.getElementById('ad-cuenta').value;
  if(!cuentaId){
    // Puede pasar por dos motivos distintos: no hay ninguna cuenta
    // habilitada (bloqueado más arriba con aviso), o hay cuentas pero
    // el usuario no eligió ninguna — en ambos casos no se puede seguir.
    if(!actualizarAvisoCuentaAbonar()) return; // ya mostró el aviso de "sin cuentas"
    alert('Elegí la cuenta desde la que sale el pago.');
    return;
  }
  const fecha=document.getElementById('ad-fecha').value;
  const obs=document.getElementById('ad-obs').value;
  const r=distribuirPagoProveedorFIFOCompras(proveedor, monto, fecha, obs, cuentaId);
  if(r.aplicado<=0){alert('No se pudo aplicar el pago.');return;}
  // Registro de auditoría en Gastos (no crea deuda ni toca db.deudasProveedor
  // — es solo trazabilidad, igual que en Ventas/Cta.Cte., Etapa F/G).
  if(!db.gastos) db.gastos=[];
  if(!db.next.gasto) db.next.gasto=1;
  db.gastos.push({
    id:db.next.gasto++,
    fecha,
    cat:'Compra a proveedor',
    canal:'general',
    desc:'Pago deuda — '+proveedor,
    monto:r.aplicado,
    pago:'Pago a proveedor',
    proveedor,
    hora:hora(),
    desdeCaja:true,
    esPagoDeuda:true,
    compraId:r.comprasTocadas[0]||null
  });
  guardarDB();
  cerrarModal('modal-abonar-deuda');
  const saldaRestante = Math.round((saldoTotal - r.aplicado)*100)/100;
  toast('✅ Pago de '+fmt(r.aplicado)+' registrado a '+proveedor+(saldaRestante<=0.5?' — Deuda saldada!':' — Saldo restante: '+fmt(saldaRestante)));
  if(typeof renderFinanzas==='function') renderFinanzas();
  if(typeof renderResumenDeudasGastos==='function') renderResumenDeudasGastos();
  renderGastos();
}

function renderResumenDeudasGastos(){
  const cont=document.getElementById('gastos-deudas-resumen');
  if(!cont) return;
  const grupos=_agruparComprasPorProveedor();
  if(!grupos.length){ cont.innerHTML=''; return; }
  let html=`<div class="card" style="padding:14px 16px">
    <h3 style="margin-bottom:10px">📋 Deudas con proveedores</h3>
    <div style="display:flex;flex-wrap:wrap;gap:8px">`;
  grupos.forEach(g=>{
    html+=`<div style="display:flex;align-items:center;gap:8px;background:var(--bg2);border-radius:20px;padding:6px 12px;font-size:12px;cursor:pointer" onclick="abrirDetalleProveedor('${g.proveedor.replace(/'/g,"\\'")}')">
      <span style="font-weight:600">${g.proveedor}</span>
      <span style="color:var(--red-text);font-weight:600">${fmt(g.saldo)}</span>
    </div>`;
  });
  html+=`</div></div>`;
  cont.innerHTML=html;
}

