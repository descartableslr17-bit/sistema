// LR Descartables — operaciones seguras nube
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// Etapa 1 de la migración gradual de Ventas (historial no publicado: 05-operaciones-seguras-nube.md)
async function obtenerSiguienteIdVentaSeguro(){
  return await firestore.runTransaction(async function(transaction){
    const doc = await transaction.get(FS_CONTADOR_VENTA);
    let siguiente;
    if(!doc.exists || typeof doc.data().siguienteId !== 'number'){
      // Primera vez: semilla = contador local actual, para no colisionar
      // con ids de ventas históricas ya usados en db.ventas.
      siguiente = (db.next && typeof db.next.v==='number') ? db.next.v : 1;
    } else {
      siguiente = doc.data().siguienteId;
    }
    const idAsignado = siguiente;
    transaction.set(FS_CONTADOR_VENTA, {siguienteId: siguiente+1, _actualizado: Date.now()}, {merge:true});
    return idAsignado;
  });
}

// Etapa 2 de la migración gradual (stock y cuentas a prueba de concurrencia) (historial no publicado: 05-operaciones-seguras-nube.md)

// Mueve el saldo de una cuenta (db.saldosCuentas, que es un OBJETO
// clave→número, no un array) usando FieldValue.increment() — una
// operación atómica nativa de Firestore que suma/resta sin necesidad de
// leer el valor actual primero. Dos computadoras moviendo la MISMA cuenta
// al mismo tiempo no pueden pisarse: Firestore aplica ambos incrementos,
// nunca solo el último. No usa runTransaction porque no hace falta —
// increment() ya es seguro por sí solo para este tipo de campo.
async function moverSaldoCuentaSeguro(cuentaId, monto, signo){
  if(!monto || !cuentaId) return null;
  const key = obtenerClaveSaldoParaCuenta(cuentaId);
  if(!key) return null;
  const delta = Math.round(signo*monto*100)/100;
  const path = new LR_Ruta('saldosCuentas', key); // v163: FS_DOC es lógico (ver 00b)
  const nuevoLastModified = Date.now();
  await FS_DOC.update(path, LR_FV.increment(delta), '_lastModified', nuevoLastModified);
  db._lastModified = nuevoLastModified;
  return {key, delta};
}

// Descuenta stock de varios productos (db.productos, que SÍ es un array)
// usando runTransaction: lee el array fresco desde Firestore, resta el
// stock de cada item, y escribe de vuelta ÚNICAMENTE el campo "productos"
// — nunca toca ventas, clientes, cajas ni ningún otro campo del documento
// grande. Si dos computadoras descuentan stock del mismo producto casi al
// mismo tiempo, Firestore detecta el conflicto y reintenta automáticamente
// la transacción con los datos frescos, igual que ya probamos con el
// contador de venta en la Etapa 1.
// items: [{pid, unidadesTotal}, ...] — misma forma que ya arma
// construirYGuardarVenta() hoy para descontar stock.
async function descontarStockSeguro(items){
  if(!items || !items.length) return null;
  const nuevoLastModified = Date.now();
  const cambios = await firestore.runTransaction(async function(transaction){
    const doc = await transaction.get(FS_DOC);
    if(!doc.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const data = doc.data();
    const productos = data.productos || [];
    const cambios = [];
    items.forEach(function(item){
      const p = productos.find(function(x){ return x.id===item.pid; });
      if(p){
        const stockAntes = p.stock;
        p.stock = Math.max(0, p.stock - item.unidadesTotal);
        cambios.push({pid:item.pid, stockAntes, stockDespues:p.stock});
      }
    });
    transaction.update(FS_DOC, {productos: productos, _lastModified: nuevoLastModified});
    return cambios;
  });
  db._lastModified = nuevoLastModified;
  return cambios;
}

// Etapa 3 de la migración gradual de Ventas (historial no publicado: 05-operaciones-seguras-nube.md)
function ejecutarSobreSnapshotServidor(datosServidor, fn){
  const dbOriginal = db;
  const scratch = JSON.parse(JSON.stringify(datosServidor || {}));
  if(!scratch.next) scratch.next = {};
  db = scratch;
  let resultado, error = null, dbFinal = null;
  try{ resultado = fn(); }catch(e){ error = e; }
  dbFinal = db;            // por si ejecutarConReversionSiFalla lo reasignó
  db = dbOriginal;         // SIEMPRE se restaura
  if(error) throw error;
  return {resultado, datos: dbFinal};
}
// Diferencia campo a campo (primer nivel) entre lo leído y lo calculado.
// next y saldosCuentas se escriben por subclave (para no pisar contadores/
// cuentas que otra computadora cambie en otro lugar). Devuelve el payload
// para update() y lo necesario para reflejarlo localmente.
function calcularCamposModificados(antes, despues){
  const payload = {}, locales = {whole:{}, sub:{}};
  const eq = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
  Object.keys(despues||{}).forEach(function(k){
    if(k==='_lastModified') return;
    if(eq((antes||{})[k], despues[k])) return;
    // v162 — si alguna subclave tiene punto u otro carácter especial (p.ej. una cuenta "Transf. Juan"),
    // Firebase la partiría en dos niveles: en ese caso se escribe el campo entero.
    const subclavesSeguras = despues[k] && typeof despues[k]==='object' && Object.keys(despues[k]).every(function(s){ return /^[^.~*\/\[\]`]+$/.test(s); });
    const subclave = (k==='next' || k==='saldosCuentas') && despues[k] && typeof despues[k]==='object' && !Array.isArray(despues[k]) && subclavesSeguras;
    if(subclave){
      Object.keys(despues[k]).forEach(function(s){
        if(!eq(((antes||{})[k]||{})[s], despues[k][s])){
          payload[k+'.'+s] = despues[k][s];
          if(!locales.sub[k]) locales.sub[k] = {};
          locales.sub[k][s] = despues[k][s];
        }
      });
    } else {
      payload[k] = despues[k];
      locales.whole[k] = despues[k];
    }
  });
  return {payload, locales};
}
// Refleja en esta computadora lo que la transacción escribió en el servidor.
function aplicarCamposServidorALocal(locales){
  if(!locales) return;
  // v158 — Lo que escribió la transacción ya está en la nube: también pasa a la base.
  try{
    if(_syncBase){
      Object.keys(locales.whole||{}).forEach(function(k){ if(!SYNC_EXCLUIDOS[k]) _syncBase[k]=_syncClon(locales.whole[k]); });
      Object.keys(locales.sub||{}).forEach(function(k){
        if(!_syncBase[k] || typeof _syncBase[k]!=='object') _syncBase[k]={};
        Object.keys(locales.sub[k]).forEach(function(sk){ _syncBase[k][sk]=_syncClon(locales.sub[k][sk]); });
      });
      if(_syncBase.ventas) _syncBase.ventas=_syncVista({ventas:_syncBase.ventas}).ventas;
      if(_syncBase.remitos) _syncBase.remitos=_syncVista({remitos:_syncBase.remitos}).remitos;
    }
  }catch(e){}
  const copia = x=>JSON.parse(JSON.stringify(x));
  Object.keys(locales.whole||{}).forEach(function(k){
    if(k==='ventas'){ ventasHistoricas = copia(locales.whole[k]); reconstruirVentasUnificadas(); }
    else if(k==='remitos'){ remitosHistoricos = copia(locales.whole[k]); reconstruirRemitosUnificados(); }
    else db[k] = copia(locales.whole[k]);
  });
  Object.keys(locales.sub||{}).forEach(function(k){
    if(!db[k] || typeof db[k]!=='object') db[k] = {};
    Object.keys(locales.sub[k]).forEach(function(s){ db[k][s] = copia(locales.sub[k][s]); });
  });
}

// Piezas PURAS (sin Firestore, sin DOM) que usa la transacción atómica para registrar, junto con la venta, el cobro de deuda anterior y el saldo a favor (historial no publicado: 05-operaciones-seguras-nube.md)
function pendienteRealDeCuentaEn(d, pagosCCArr){
  if(d.anulada) return 0; // v139: deuda de una venta anulada: no se puede cobrar
  const pagado=(pagosCCArr||[]).filter(p=>p.deudaId===d.id||(d.ventaId&&p.ventaId===d.ventaId)).reduce((a,p)=>a+p.monto,0);
  return Math.max(0, Math.round((d.monto-pagado)*100)/100);
}
// Mismo reparto que aplicarDistribucionCobroVentaProvisional() (esa función
// queda intacta), pero sobre las listas del servidor.
function planificarCobroDeudaAnterior(didRaw, clienteId, montoIngresado, cuentaCorrienteArr, pagosCCArr){
  montoIngresado = Math.round((montoIngresado||0)*100)/100;
  if(!didRaw) return {ok:false, mensaje:'Seleccioná una deuda.'};
  if(montoIngresado<=0) return {ok:false, mensaje:'No hay ningún monto asignado a la deuda anterior.'};
  const plan=[];
  if(didRaw==='total'){
    const deudas=(cuentaCorrienteArr||[]).filter(d=>d.clienteId===clienteId&&d.estado!=='pagado'&&!d.anulada).slice().sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));
    let restante=montoIngresado;
    deudas.forEach(deuda=>{
      if(restante<=0) return;
      const aplicar=Math.min(pendienteRealDeCuentaEn(deuda,pagosCCArr), restante);
      if(aplicar<=0) return;
      plan.push({deudaId:deuda.id, clienteId, aplicar});
      restante-=aplicar;
    });
  } else {
    const did=+didRaw;
    const deuda=(cuentaCorrienteArr||[]).find(d=>d.id===did);
    if(!deuda) return {ok:false, mensaje:'No se encontró esa deuda.'};
    const aplicar=Math.min(montoIngresado, pendienteRealDeCuentaEn(deuda,pagosCCArr));
    plan.push({deudaId:did, clienteId:deuda.clienteId, aplicar});
  }
  const montoAplicado=Math.round(plan.reduce((a,f)=>a+f.aplicar,0)*100)/100;
  if(montoAplicado<=0) return {ok:false, mensaje:'No hay ninguna deuda pendiente para aplicar este pago.'};
  return {ok:true, plan, montoAplicado};
}
// Efecto del cobro de la deuda anterior: nueva lista de cuenta corriente,
// filas de pagosCC, registro de cobro y estado de las ventas de esas deudas.
// o: {plan, pagosDeuda, ventaId, fecha, hora, canal, cobroId, pccIds,
//     cuentaCorrienteArr, pagosCCArr, ventaPorId(id)->{id,estado,total}|null}
function calcularEfectoCobroDeudaAnterior(o){
  const r2=n=>Math.round((n||0)*100)/100;
  const cc=JSON.parse(JSON.stringify(o.cuentaCorrienteArr||[]));
  const montoAplicado=r2(o.plan.reduce((a,f)=>a+f.aplicar,0));
  const medioPago = o.pagosDeuda.length===1 ? medioLegacyDesdePago(o.pagosDeuda[0]) : 'Combinado';
  const totalRecargo = r2(o.pagosDeuda.reduce((a,p)=>a+(p.recargo?p.recargo.montoRecargo:0),0));
  const recargoPorFila = repartirRecargoEntrePlanDeudas(o.plan, montoAplicado, totalRecargo);
  const nuevoCobro = {id:o.cobroId, montoTotal:montoAplicado, montoRecargoTotal:totalRecargo,
    ventaCombinadaId:o.ventaId,
    pago:(o.pagosDeuda.length===1?o.pagosDeuda[0]:{formaPagoId:'combinado', monto:montoAplicado, detalle:o.pagosDeuda}), revertido:false};
  const nuevosPagosCC=[];
  const ventasActualizadas=[];
  const todosPagos=(o.pagosCCArr||[]).slice();
  o.plan.forEach(function(f,i){
    const deuda=cc.find(d=>d.id===f.deudaId);
    if(!deuda) throw new Error('Deuda #'+f.deudaId+' no encontrada durante la ejecución.');
    deuda.pagado=Math.min((deuda.pagado||0)+f.aplicar, deuda.monto);
    deuda.estado=deuda.pagado>=deuda.monto?'pagado':(deuda.pagado>0?'parcial':'pendiente');
    const fila={id:o.pccIds[i], cobroId:o.cobroId, deudaId:f.deudaId, clienteId:f.clienteId, fecha:o.fecha, hora:o.hora,
      monto:f.aplicar, montoRecargo:recargoPorFila[i]||0, medio:medioPago, canal:o.canal, obs:'Cobrada junto con una venta nueva'};
    nuevosPagosCC.push(fila); todosPagos.push(fila);
    if(deuda.ventaId){
      const vd=o.ventaPorId?o.ventaPorId(deuda.ventaId):null;
      if(vd && vd.estado!=='anulada'){
        const pagadoReal=todosPagos.filter(p=>p.ventaId===vd.id||p.deudaId===deuda.id).reduce((a,p)=>a+p.monto,0);
        const nuevoEstado = pagadoReal>=vd.total-0.01 ? 'cobrada' : 'pendiente';
        ventasActualizadas.push({ventaId:vd.id, estado:nuevoEstado});
      }
    }
  });
  return {cuentaCorrienteNueva:cc, nuevosPagosCC, nuevoCobro, ventasActualizadas, montoAplicado, totalRecargo};
}
// Movimientos de saldo a favor de UNA venta + saldo nuevo del cliente.
// Lanza error (code 'saldo-insuficiente') si se quiere usar más de lo disponible
// según el saldo LEÍDO dentro de la transacción.
// o: {ventaId, clienteId, usado, generado, saldoActual, fecha, hora, canal, cobroId, pagosSaldo, intentoId}
function calcularEfectoSaldoAFavor(o){
  const r2=n=>Math.round((n||0)*100)/100;
  const usado=r2(o.usado), generado=r2(o.generado), saldoActual=r2(o.saldoActual);
  if(usado>0 && usado>saldoActual+0.005){
    const e=new Error('El saldo a favor disponible del cliente ($'+saldoActual.toFixed(2)+') ya no alcanza para usar $'+usado.toFixed(2)+'. Otra computadora pudo haberlo usado.');
    e.code='saldo-insuficiente'; throw e;
  }
  const movs=[];
  if(usado>0) movs.push({id:'saf_u_'+o.ventaId, tipo:'usado', clienteId:+o.clienteId, monto:usado, fecha:o.fecha, hora:o.hora,
    canal:o.canal||'local', ventaId:o.ventaId, anulado:false, obs:'Aplicado a la venta #'+o.ventaId, intentoId:o.intentoId||null});
  let cobro=null;
  if(generado>0){
    const pagos=o.pagosSaldo||[];
    const totalRecargo=r2(pagos.reduce((a,p)=>a+(p.recargo?p.recargo.montoRecargo:0),0));
    cobro={id:o.cobroId, montoTotal:generado, montoRecargoTotal:totalRecargo, ventaSaldoFavorId:o.ventaId, esSaldoAFavor:true,
      pago:(pagos.length===1?pagos[0]:{formaPagoId:'combinado', monto:generado, detalle:pagos}), revertido:false};
    movs.push({id:'saf_g_'+o.ventaId, tipo:'generado', clienteId:+o.clienteId, monto:generado, fecha:o.fecha, hora:o.hora,
      canal:o.canal||'local', ventaId:o.ventaId, cobroId:o.cobroId,
      medios:pagos.map(p=>({medio:medioLegacyDesdePago(p), monto:montoAMoverPorPago(p)})),
      anulado:false, obs:'Cobro superior a venta + deuda anterior — venta #'+o.ventaId, intentoId:o.intentoId||null});
  }
  return {movs, cobro, saldoNuevo:r2(saldoActual-usado+generado)};
}
// Compensación al anular una venta, sobre lo LEÍDO del servidor:
// gen / uso = datos del movimiento (o null si no existe), saldoActual = saldo del cliente.
function calcularCompensacionSaldoAnulacion(gen, uso, saldoActual){
  const r2=n=>Math.round((n||0)*100)/100;
  let delta=0; const anularIds=[];
  if(gen && !gen.anulado){ delta-=gen.monto; anularIds.push(gen.id); }
  if(uso && !uso.anulado){ delta+=uso.monto; anularIds.push(uso.id); }
  delta=r2(delta);
  const saldoNuevo=r2((saldoActual||0)+delta);
  if(saldoNuevo < -0.005){
    return {ok:false, saldoNuevo, mensaje:'No se puede anular esta venta: generó $'+(gen?gen.monto:0).toFixed(2)+' de saldo a favor y el cliente ya usó parte en otra compra (saldo vigente: $'+r2(saldoActual).toFixed(2)+'). Primero anulá esa compra y después esta.'};
  }
  return {ok:true, anularIds, delta, saldoNuevo};
}

async function crearVentaEnColeccionSegura(datosVentaSinId, items, pagosParaCuenta, extra){
  extra = extra || {};
  const nuevoLastModified = Date.now();
  const resultado = await firestore.runTransaction(async function(transaction){
    // 1) TODAS las lecturas primero (regla de Firestore para transacciones)
    const docIntento = extra.intentoId ? await transaction.get(FS_INTENTOS_VENTA.doc(extra.intentoId)) : null;
    const docContador = await transaction.get(FS_CONTADOR_VENTA);
    const docPrincipal = await transaction.get(FS_DOC);
    if(!docPrincipal.exists) throw new Error('No existe el documento principal (sistema/datos)');
    if(docIntento && docIntento.exists){
      // Este intento YA se resolvió: no se crea nada nuevo (ni venta, ni
      // descuento de stock, ni cuenta corriente/pagos/remito — todo eso
      // ya se aplicó la primera vez). Se devuelve la venta ya existente,
      // con el estado actual de productos/saldos, para que el llamador
      // pueda reflejarla localmente igual que si la acabara de crear.
      const ventaIdExistente = docIntento.data().ventaId;
      const docVentaExistente = await transaction.get(FS_VENTAS_NUEVAS.doc(String(ventaIdExistente)));
      const dataPrincipalActual = docPrincipal.data();
      // lo que esa primera vez dejó escrito (deuda anterior / saldo a favor), para que esta computadora lo refleje igual aunque se haya perdido la respuesta… (historial no publicado: 05-operaciones-seguras-nube.md)
      const efectosPrevios = docIntento.data().efectos || {};
      return {
        _lastModifiedServidor: dataPrincipalActual._lastModified || null,
        camposServidor: {compras: dataPrincipalActual.compras, gastos: dataPrincipalActual.gastos, presupuestos: dataPrincipalActual.presupuestos},
        venta: docVentaExistente.exists ? docVentaExistente.data() : {id: ventaIdExistente},
        productos: dataPrincipalActual.productos || [],
        saldosCuentas: dataPrincipalActual.saldosCuentas || {},
        nuevaDeuda: null, nuevoPagoCC: null, nuevoCobroCC: null, nuevoRemito: null,
        cuentaCorrienteCompleta: dataPrincipalActual.cuentaCorriente || null,
        nuevosPagosCC: efectosPrevios.pagosCC || [], nuevosCobrosCC: efectosPrevios.cobrosCC || [],
        saldoMovs: efectosPrevios.saldoMovs || [], ventasActualizadas: [],
        _intentoYaResuelto: true
      };
    }
    // Qué filas auxiliares hace falta generar para ESTA venta puntual, decidido ANTES de leer el contador auxiliar (para leerlo una sola vez, solo si realme… (historial no publicado: 05-operaciones-seguras-nube.md)
    const necesitaCC = datosVentaSinId.estado==='pendiente' && !!datosVentaSinId.clienteId;
    const necesitaPagoParcial = !!(extra.montoRecibidoParcial>0);
    const necesitaRemito = !!extra.remito;
    // Cobro de deuda anterior y saldo a favor: se LEE todo lo que hace falta del servidor acá (antes de escribir nada) y se planifica sobre eso, no sobre la… (historial no publicado: 05-operaciones-seguras-nube.md)
    const cobroDeudaExtra = (extra.cobroDeuda && extra.cobroDeuda.pagos && extra.cobroDeuda.pagos.length) ? extra.cobroDeuda : null;
    const saldoExtra = extra.saldoFavor || null;
    const necesitaSaldo = !!(saldoExtra && (saldoExtra.usado>0.005 || saldoExtra.generado>0.005));
    const docSaldoCli = necesitaSaldo ? await transaction.get(FS_SALDOS_FAVOR_CLI.doc(String(saldoExtra.clienteId))) : null;
    const dataLectura = docPrincipal.data();
    let planDeuda = null;
    const docsVentaDeDeuda = {};
    if(cobroDeudaExtra){
      planDeuda = planificarCobroDeudaAnterior(cobroDeudaExtra.didRaw, cobroDeudaExtra.clienteId, cobroDeudaExtra.montoEsperado,
        dataLectura.cuentaCorriente||[], dataLectura.pagosCC||[]);
      if(!planDeuda.ok || Math.abs(planDeuda.montoAplicado - cobroDeudaExtra.montoEsperado) > 0.01){
        const e = new Error('La deuda anterior cambió mientras cargabas la venta (otra computadora pudo haberla cobrado). No se guardó nada — volvé a abrir la venta y reintentá.'
          + (planDeuda.ok ? '' : ' Detalle: '+planDeuda.mensaje));
        e.code = 'deuda-cambio'; throw e;
      }
      const cc0 = dataLectura.cuentaCorriente||[];
      for(const f of planDeuda.plan){
        const d0 = cc0.find(function(x){ return x.id===f.deudaId; });
        if(d0 && d0.ventaId && !docsVentaDeDeuda[d0.ventaId]){
          docsVentaDeDeuda[d0.ventaId] = await transaction.get(FS_VENTAS_NUEVAS.doc(String(d0.ventaId)));
        }
      }
    }
    const docContadoresAux = (necesitaCC||necesitaPagoParcial||necesitaRemito||(planDeuda&&planDeuda.plan.length))
      ? await transaction.get(FS_CONTADORES_AUX) : null;

    // 2) Calcular todo en memoria, sin escribir nada todavía
    const siguienteId = (!docContador.exists || typeof docContador.data().siguienteId!=='number')
      ? ((db.next && typeof db.next.v==='number') ? db.next.v : 1)
      : docContador.data().siguienteId;

    const dataPrincipal = docPrincipal.data();
    const productos = dataPrincipal.productos || [];
    (items||[]).forEach(function(item){
      const p = productos.find(function(x){ return x.id===item.pid; });
      if(p) p.stock = Math.max(0, p.stock - item.unidadesTotal);
    });

    // Acumular por cuenta antes de escribir, para no perder ningún
    // incremento si dos pagos de la misma venta tocan la misma cuenta.
    const incrementosPorCuenta = {};
    // también entran las cuentas de lo cobrado por deuda anterior y por saldo a favor generado… (historial no publicado: 05-operaciones-seguras-nube.md)
    (pagosParaCuenta||[]).concat(cobroDeudaExtra?cobroDeudaExtra.pagos:[]).concat((saldoExtra&&saldoExtra.generado>0.005)?(saldoExtra.pagosSaldo||[]):[]).forEach(function(p){
      if(!p.cuentaId) return; // misma regla que aplicarPagosVenta(): sin cuentaId no mueve nada
      const key = obtenerClaveSaldoParaCuenta(p.cuentaId);
      if(!key) return;
      // ETAPA 1 (PRUEBA) — antes esta línea solo sabía restar comisión;
      // ahora delega en montoAMoverPorPago() (definida más abajo en el
      // archivo, pero disponible acá por hoisting de function) para que
      // también sepa sumar el recargo de tarjeta de crédito, con la
      // misma fórmula que usan aplicarPagosVenta/revertirPagosVenta —
      // un solo lugar de cálculo, nunca dos fórmulas que puedan divergir.
      const delta = montoAMoverPorPago(p);
      incrementosPorCuenta[key] = (incrementosPorCuenta[key]||0) + delta;
    });
    const saldosCuentasResultado = Object.assign({}, dataPrincipal.saldosCuentas||{});
    Object.keys(incrementosPorCuenta).forEach(function(key){
      saldosCuentasResultado[key] = Math.round(((saldosCuentasResultado[key]||0) + incrementosPorCuenta[key])*100)/100;
    });

    const venta = Object.assign({id: siguienteId}, datosVentaSinId);

    // Filas auxiliares (historial no publicado: 05-operaciones-seguras-nube.md)
    const auxData = docContadoresAux && docContadoresAux.exists ? docContadoresAux.data() : {};
    function proximoAux(campo, fallbackLocal){
      return (typeof auxData[campo]==='number') ? auxData[campo]
        : ((db.next && typeof db.next[fallbackLocal]==='number') ? db.next[fallbackLocal] : 1);
    }
    const auxIncrementos = {};
    let pccNext = proximoAux('pcc','pcc');
    function tomarPcc(){ const id = pccNext++; auxIncrementos.pcc = pccNext; return id; }
    let nuevaDeuda=null, nuevoPagoCC=null, nuevoCobroCC=null, nuevoRemito=null;

    if(necesitaCC){
      const ccId = proximoAux('cc','cc');
      auxIncrementos.cc = ccId+1;
      const cli = db.clientes.find(function(c){ return c.id===venta.clienteId; });
      const hoy30 = new Date(); hoy30.setDate(hoy30.getDate()+30);
      nuevaDeuda = {
        id: ccId, clienteId: venta.clienteId, fecha: venta.fecha || isoHoy(),
        vencimiento: isoLocal(hoy30),
        concepto: 'Venta #'+venta.id+(cli?' - '+cli.nombre:''),
        monto: venta.total, pagado: 0, estado: 'pendiente',
        tipo: 'venta', ventaId: venta.id
      };
    }
    if(necesitaPagoParcial){
      // pagosParaCuenta[0] es exactamente el mismo objeto que ya armó
      // construirPagosDesdeSeleccionVenta() afuera — se reutiliza tal
      // cual, no se reconstruye acá, para no arriesgar una forma distinta.
      const pagoCobroObj = pagosParaCuenta[0];
      const pccId = tomarPcc();
      const monto = Math.round(((pagoCobroObj&&pagoCobroObj.monto)||0)*100)/100;
      const cobroId = 'cobro_cc_'+pccId;
      nuevoPagoCC = {
        id: pccId, cobroId: cobroId, clienteId: venta.clienteId, ventaId: venta.id,
        fecha: venta.fecha, hora: venta.hora, monto: monto, medio: 'Efectivo',
        canal: venta.canal||'local', obs: 'Pago parcial al confirmar la venta #'+venta.id
      };
      nuevoCobroCC = {id: cobroId, montoTotal: monto, pago: pagoCobroObj, revertido: false};
      if(nuevaDeuda){
        nuevaDeuda.pagado = Math.min(monto, nuevaDeuda.monto);
        nuevaDeuda.estado = nuevaDeuda.pagado>=nuevaDeuda.monto ? 'pagado' : (nuevaDeuda.pagado>0?'parcial':'pendiente');
      }
    }
    if(necesitaRemito){
      const remId = proximoAux('rem','rem');
      auxIncrementos.rem = remId+1;
      venta.fechaEnvio = extra.remito.fechaEnvio||'';
      venta.remitoId = remId; // v125 — para que anular la venta encuentre su remito sin consultas
      nuevoRemito = {
        id: remId, ventaId: venta.id, canal: venta.canal, fecha: isoHoy(),
        clienteId: venta.clienteId, dir: extra.remito.dir||'', fechaEnvio: extra.remito.fechaEnvio||'',
        items: venta.items, total: venta.total, pago: venta.pago, obs: venta.obs||'', estado: 'emitido'
      };
      // v179: "Ya entregado" al crear la venta de envío: venta y remito nacen entregados (mismos campos que marcarEnvioEstado)
      if(extra.remito.entregado){
        venta.estadoEnvio = 'entregado';
        venta.fechaEntregado = isoHoy();
        venta.horaEntregado = new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
        nuevoRemito.estado = 'entregado';
      }
    }

    // Efectos de deuda anterior y saldo a favor, calculados sobre lo leído… (historial no publicado: 05-operaciones-seguras-nube.md)
    let efectoDeuda = null, efectoSaldo = null;
    const idCobroDeuda = 'cobro_cc_v'+siguienteId+'_d';
    const idCobroSaldo = 'cobro_cc_v'+siguienteId+'_s';
    let ventasLegacyModificadas = null;
    if(planDeuda){
      const pccIds = planDeuda.plan.map(function(){ return tomarPcc(); });
      efectoDeuda = calcularEfectoCobroDeudaAnterior({
        plan: planDeuda.plan, pagosDeuda: cobroDeudaExtra.pagos, ventaId: siguienteId,
        fecha: cobroDeudaExtra.fecha || venta.fecha, hora: venta.hora, canal: cobroDeudaExtra.canal || venta.canal,
        cobroId: idCobroDeuda, pccIds: pccIds,
        cuentaCorrienteArr: dataLectura.cuentaCorriente||[], pagosCCArr: dataLectura.pagosCC||[],
        ventaPorId: function(vid){
          const dd = docsVentaDeDeuda[vid];
          if(dd && dd.exists) return dd.data();
          return (dataLectura.ventas||[]).find(function(x){ return x.id===vid; }) || null;
        }
      });
      if(nuevaDeuda) efectoDeuda.cuentaCorrienteNueva.push(nuevaDeuda);
    }
    if(necesitaSaldo){
      efectoSaldo = calcularEfectoSaldoAFavor({
        ventaId: siguienteId, clienteId: saldoExtra.clienteId, usado: saldoExtra.usado, generado: saldoExtra.generado,
        saldoActual: (docSaldoCli && docSaldoCli.exists) ? (docSaldoCli.data().saldo||0) : 0,
        fecha: venta.fecha, hora: venta.hora, canal: venta.canal, cobroId: idCobroSaldo,
        pagosSaldo: saldoExtra.pagosSaldo, intentoId: extra.intentoId
      });
    }
    // Pago directo a proveedor (aplicación FIFO sobre las compras, gasto asociado) y marca del presupuesto de origen: ahora también dentro de la transacción… (historial no publicado: 05-operaciones-seguras-nube.md)
    let camposProveedor = null;
    const proveedorAplicado = [];
    const pagosDirectos = (venta.estado==='cobrada') ? (venta.pagos||[]).filter(function(p){ return p.formaPagoId==='pago_directo_tercero' && p.terceroDestino; }) : [];
    if(pagosDirectos.length || extra.presupuestoId){
      const rp = ejecutarSobreSnapshotServidor(dataLectura, function(){
        pagosDirectos.forEach(function(p){
          const r = distribuirPagoProveedorFIFOCompras(p.terceroDestino, p.monto, venta.fecha, 'Venta #'+venta.id+' — pagó directo al proveedor');
          p.aplicacionesProveedor = r.aplicaciones;
          if(r.aplicado>0){
            if(!db.gastos) db.gastos=[];
            if(!db.next.gasto) db.next.gasto=1;
            db.gastos.push({
              id:db.next.gasto++, fecha:venta.fecha, cat:'Compra a proveedor', canal:'general',
              desc:'Pago directo a '+p.terceroDestino+' (cliente) — Venta #'+venta.id,
              monto:r.aplicado, pago:'Pago directo a proveedor', proveedor:p.terceroDestino,
              hora:venta.hora, desdeCaja:false, esPagoDeuda:true, compraId:r.comprasTocadas[0]||null
            });
            proveedorAplicado.push({tercero:p.terceroDestino, aplicado:r.aplicado});
          }
        });
        if(extra.presupuestoId){
          const pr = (db.presupuestos||[]).find(function(x){ return x.id===extra.presupuestoId; });
          if(pr) pr.estado = 'aceptado';
        }
      });
      camposProveedor = calcularCamposModificados(dataLectura, rp.datos);
    }
    const pagosCCNuevos = (nuevoPagoCC?[nuevoPagoCC]:[]).concat(efectoDeuda?efectoDeuda.nuevosPagosCC:[]);
    const cobrosCCNuevos = (nuevoCobroCC?[nuevoCobroCC]:[]).concat(efectoDeuda?[efectoDeuda.nuevoCobro]:[]).concat((efectoSaldo&&efectoSaldo.cobro)?[efectoSaldo.cobro]:[]);

    // 3) TODAS las escrituras — un solo update() a FS_DOC (no se puede
    // escribir el mismo documento dos veces en una transacción), y un
    // set() a cada uno de los otros documentos chicos.
    transaction.set(FS_CONTADOR_VENTA, {siguienteId: siguienteId+1, _actualizado: Date.now()}, {merge:true});
    // Se deja "marcado" este intento como resuelto, en la MISMA transacción que crea la venta: si algo vuelve a ejecutar este mismo intento (reintento o dob… (historial no publicado: 05-operaciones-seguras-nube.md)
    if(extra.intentoId){
      transaction.set(FS_INTENTOS_VENTA.doc(extra.intentoId), {ventaId: siguienteId, creadoEn: Date.now(),
        efectos: JSON.parse(JSON.stringify({pagosCC: pagosCCNuevos, cobrosCC: cobrosCCNuevos, saldoMovs: efectoSaldo?efectoSaldo.movs:[]}))});
    }
    if(Object.keys(auxIncrementos).length){
      transaction.set(FS_CONTADORES_AUX, Object.assign({_actualizado: Date.now()}, auxIncrementos), {merge:true});
    }
    const updatePayload = {productos: productos, _lastModified: nuevoLastModified};
    // v162 — con una cuenta cuyo nombre tiene punto, la ruta "saldosCuentas.Transf. Juan" se partiría:
    // en ese caso (estamos dentro de la transacción, con los datos recién leídos) se escribe el objeto entero.
    const clavesIncSeguras = Object.keys(incrementosPorCuenta).every(function(k){ return /^[^.~*\/\[\]`]+$/.test(k); });
    if(clavesIncSeguras){
      Object.keys(incrementosPorCuenta).forEach(function(key){
        updatePayload['saldosCuentas.'+key] = LR_FV.increment(incrementosPorCuenta[key]);
      });
    } else {
      const saldosNuevos = JSON.parse(JSON.stringify(dataLectura.saldosCuentas||{}));
      Object.keys(incrementosPorCuenta).forEach(function(key){ saldosNuevos[key] = Math.round(((saldosNuevos[key]||0)+incrementosPorCuenta[key])*100)/100; });
      updatePayload.saldosCuentas = saldosNuevos;
    }
    // arrayUnion: agrega el elemento nuevo al array sin leer ni pisar el resto (historial no publicado: 05-operaciones-seguras-nube.md)
    if(efectoDeuda) updatePayload.cuentaCorriente = efectoDeuda.cuentaCorrienteNueva;
    else if(nuevaDeuda) updatePayload.cuentaCorriente = LR_FV.arrayUnion(nuevaDeuda);
    if(pagosCCNuevos.length) updatePayload.pagosCC = LR_FV.arrayUnion.apply(null, pagosCCNuevos);
    if(cobrosCCNuevos.length) updatePayload.cobrosCC = LR_FV.arrayUnion.apply(null, cobrosCCNuevos);
    if(efectoDeuda){
      efectoDeuda.ventasActualizadas.forEach(function(vu){
        const dd = docsVentaDeDeuda[vu.ventaId];
        if(dd && dd.exists){
          transaction.update(FS_VENTAS_NUEVAS.doc(String(vu.ventaId)), {estado: vu.estado});
        } else {
          if(!ventasLegacyModificadas) ventasLegacyModificadas = JSON.parse(JSON.stringify(dataLectura.ventas||[]));
          const vl = ventasLegacyModificadas.find(function(x){ return x.id===vu.ventaId; });
          if(vl) vl.estado = vu.estado;
        }
      });
      if(ventasLegacyModificadas) updatePayload.ventas = ventasLegacyModificadas;
    }
    if(efectoSaldo){
      efectoSaldo.movs.forEach(function(m){ transaction.set(FS_SALDOS_FAVOR_MOV.doc(m.id), m); });
      transaction.set(FS_SALDOS_FAVOR_CLI.doc(String(saldoExtra.clienteId)), {clienteId:+saldoExtra.clienteId, saldo:efectoSaldo.saldoNuevo, _actualizado:Date.now()});
    }
    // El remito ya NO se guarda acá (arrayUnion en sistema/datos): pasa a vivir en su propio documento en remitosNuevos, igual que la venta ya vive en FS_VE… (historial no publicado: 05-operaciones-seguras-nube.md)
    if(camposProveedor) Object.assign(updatePayload, camposProveedor.payload);
    transaction.update(FS_DOC, updatePayload);
    transaction.set(FS_VENTAS_NUEVAS.doc(String(siguienteId)), venta);
    if(nuevoRemito) transaction.set(FS_REMITOS_NUEVOS.doc(String(nuevoRemito.id)), nuevoRemito);

    return {venta, productos, saldosCuentas: saldosCuentasResultado, nuevaDeuda, nuevoPagoCC, nuevoCobroCC, nuevoRemito,
      cuentaCorrienteCompleta: efectoDeuda ? efectoDeuda.cuentaCorrienteNueva : null,
      nuevosPagosCC: efectoDeuda ? efectoDeuda.nuevosPagosCC : [],
      nuevosCobrosCC: cobrosCCNuevos.filter(function(c){ return c!==nuevoCobroCC; }),
      saldoMovs: efectoSaldo ? efectoSaldo.movs : [],
      ventasActualizadas: efectoDeuda ? efectoDeuda.ventasActualizadas : [],
      proveedorAplicado: proveedorAplicado, camposLocalesProveedor: camposProveedor ? camposProveedor.locales : null,
      montoDeudaAplicado: efectoDeuda ? efectoDeuda.montoAplicado : 0};
  });
  db._lastModified = resultado._lastModifiedServidor || nuevoLastModified;
  return resultado;
}

// Etapa A: reintento adicional, POR FUERA de la transacción, para el caso de contención muy alta (hallazgo real de la prueba aislada: con 10 transaccion… (historial no publicado: 05-operaciones-seguras-nube.md)
async function crearVentaEnColeccionSeguraConReintento(datosVentaSinId, items, pagosParaCuenta, extra, intentosRestantes){
  if(typeof intentosRestantes !== 'number') intentosRestantes = 3;
  try{
    return await crearVentaEnColeccionSegura(datosVentaSinId, items, pagosParaCuenta, extra);
  }catch(e){
    const mensaje = (e && e.message || '').toLowerCase();
    const esContencion = mensaje.includes('does not match the required base version')
      || mensaje.includes('aborted') || (e && e.code==='aborted');
    if(esContencion && intentosRestantes>0){
      await new Promise(function(r){ setTimeout(r, 150 + Math.random()*250); });
      return crearVentaEnColeccionSeguraConReintento(datosVentaSinId, items, pagosParaCuenta, extra, intentosRestantes-1);
    }
    throw e; // no es contención, o se agotaron los reintentos: se avisa como antes
  }
}

// Etapa A (modelo compartido para A1 creación / A2 edición- anulación / A3 cobro de pendiente — se define TODO esto ahora, para que A2 y A3 no obliguen… (historial no publicado: 05-operaciones-seguras-nube.md)
let ventasNuevasPorId = new Map(); // id -> venta, alimentado por el onSnapshot
let ventasHistoricas = [];         // foto de sistema/datos.ventas, congelada al cargar la página
// Mismo par de variables, para remitos… (historial no publicado: 05-operaciones-seguras-nube.md)
let remitosNuevosPorId = new Map(); // id -> remito, alimentado por el onSnapshot
let remitosHistoricos = [];         // foto de sistema/datos.remitos, congelada al cargar la página
let _unsubscribeRemitosNuevos = null;
let _unsubscribeVentasNuevas = null;

// Reconstruye db.ventas combinando históricas + nuevas, sin duplicados.
// Se llama cada vez que cambia algo en ventasNuevasPorId.
function reconstruirVentasUnificadas(){
  const nuevas = Array.from(ventasNuevasPorId.values());
  const idsNuevas = new Set(nuevas.map(function(v){ return v.id; }));
  db.ventas = ventasHistoricas.filter(function(v){ return !idsNuevas.has(v.id); }).concat(nuevas);
}

// Usada por A2 (editar/anular) y A3 (cobrar pendiente) para decidir si
// una venta puntual vive en la colección nueva o en sistema/datos.
// Se construye ahora (A1), aunque todavía nadie la llame.
function esVentaEnColeccionNueva(venta){
  return !!venta && ventasNuevasPorId.has(venta.id);
}

// Mismo trío de funciones, para remitos… (historial no publicado: 05-operaciones-seguras-nube.md)
function reconstruirRemitosUnificados(){
  const nuevos = Array.from(remitosNuevosPorId.values());
  const idsNuevos = new Set(nuevos.map(function(r){ return r.id; }));
  db.remitos = remitosHistoricos.filter(function(r){ return !idsNuevos.has(r.id); }).concat(nuevos);
}
function esRemitoEnColeccionNueva(remito){
  return !!remito && remitosNuevosPorId.has(remito.id);
}
// Oyente en tiempo real de remitosNuevos — mismo criterio que
// iniciarListenerVentas(): todo cambio (alta desde crearVentaEnColeccionSegura
// o pasarVentaAEnviosSeguro, edición desde guardarEditRemito/marcarEntregado,
// baja desde anularVenta/eliminarVentaPendiente/eliminarVentaCaja) se refleja
// solo, en todas las computadoras con la página abierta.
function iniciarListenerRemitos(){
  if(_unsubscribeRemitosNuevos) return; // ya está escuchando, no duplicar
  try{
    _unsubscribeRemitosNuevos = FS_REMITOS_NUEVOS.onSnapshot(function(snapshot){
      snapshot.docChanges().forEach(function(change){
        const remito = change.doc.data();
        if(change.type==='removed'){
          remitosNuevosPorId.delete(remito.id);
        } else {
          remitosNuevosPorId.set(remito.id, remito);
        }
      });
      reconstruirRemitosUnificados();
      if(typeof renderEnvios==='function' && document.getElementById('s-envios')) renderEnvios();
      if(typeof renderVentas==='function' && document.getElementById('s-ventas') && document.getElementById('s-ventas').classList.contains('active')) renderVentas();
      if(typeof renderRemitos==='function' && document.getElementById('tabla-remitos')) renderRemitos();
    }, function(error){
      console.warn('Listener de remitosNuevos interrumpido (reintentará solo):', error);
    });
  }catch(e){ console.warn('No se pudo iniciar el listener de remitosNuevos:', e); }
}

// Movimientos de saldo a favor en vivo: db.saldosAFavor es SIEMPRE un espejo de la colección saldosFavorMov (nunca se arma a mano)… (historial no publicado: 05-operaciones-seguras-nube.md)
let saldosFavorMovPorId = new Map();
let _unsubscribeSaldosFavor = null;
function reconstruirSaldosAFavor(){
  db.saldosAFavor = Array.from(saldosFavorMovPorId.values());
}
function iniciarListenerSaldosFavor(){
  if(_unsubscribeSaldosFavor) return;
  try{
    _unsubscribeSaldosFavor = FS_SALDOS_FAVOR_MOV.onSnapshot(function(snapshot){
      snapshot.docChanges().forEach(function(change){
        const m = change.doc.data();
        if(change.type==='removed') saldosFavorMovPorId.delete(m.id);
        else saldosFavorMovPorId.set(m.id, m);
      });
      reconstruirSaldosAFavor();
    }, function(error){
      console.warn('Listener de saldosFavorMov interrumpido (reintentará solo):', error);
    });
  }catch(e){ console.warn('No se pudo iniciar el listener de saldosFavorMov:', e); }
}

// El onSnapshot que faltó en la Etapa 3 original: escucha la colección
// completa, y cada cambio (alta, edición futura de A2, baja futura de
// A2) se refleja solo, en todas las computadoras con la página abierta,
// sin recargar ni sincronizar.
function iniciarListenerVentas(){
  try{
    _unsubscribeVentasNuevas = FS_VENTAS_NUEVAS.onSnapshot(function(snapshot){
      snapshot.docChanges().forEach(function(change){
        const venta = change.doc.data();
        if(change.type==='removed'){
          ventasNuevasPorId.delete(venta.id);
        } else {
          ventasNuevasPorId.set(venta.id, venta);
        }
      });
      reconstruirVentasUnificadas();
      // Refresco automático de lo que esté visible, sin que nadie
      // recargue ni sincronice — esta es la parte central de la Etapa A.
      if(typeof renderVentas==='function') renderVentas();
      if(typeof updateInicio==='function') updateInicio();
      if(typeof renderPanelCaja==='function') renderPanelCaja('local');
    }, function(error){
      console.warn('Listener de ventasNuevas interrumpido (reintentará solo):', error);
    });
  }catch(e){ console.warn('No se pudo iniciar el listener de ventasNuevas:', e); }
}


function setFormatoImpresion(fmt){
  if(!db.config) db.config={};
  db.config.formatoImpresion=fmt;
  guardarDB();
  actualizarUIFormato();
  var toasts={'a4':'Formato: A4 completo','a5doble':'Formato: A5 — mitad en blanco','a5x2':'Formato: A5 — dos copias'};
  toast(toasts[fmt]||fmt);
}
function actualizarUIFormato(){
  var fmt=(db.config&&db.config.formatoImpresion)||'a5doble';
  var els={'a4':'fmt-a4-label','a5doble':'fmt-a5doble-label','a5x2':'fmt-a5x2-label'};
  var infos={
    'a4':'Un comprobante por hoja A4.',
    'a5doble':'Remito a la izquierda, derecha en blanco. Impresión horizontal.',
    'a5x2':'Dos copias del mismo remito lado a lado para cortar. Impresión horizontal.'
  };
  var sel='flex:1;min-width:200px;border:2px solid var(--accent);background:rgba(0,0,0,.04);border-radius:var(--radius-lg);padding:16px;cursor:pointer;transition:all .15s';
  var def='flex:1;min-width:200px;border:2px solid var(--border2);border-radius:var(--radius-lg);padding:16px;cursor:pointer;transition:all .15s';
  Object.keys(els).forEach(function(k){
    var el=document.getElementById(els[k]);
    if(el) el.style.cssText=(k===fmt?sel:def);
  });
  var info=document.getElementById('fmt-info');
  if(info) info.textContent=infos[fmt]||'';
}
// Si el comprobante es largo, lo achica (zoom) lo justo para que entre ENTERO en una sola hoja (historial no publicado: 05-operaciones-seguras-nube.md)
function ajustarComprobanteAUnaHoja(el, fmt){
  if(!el) return 1;
  var anchoMm = fmt==='a4' ? 190 : 130;      // ancho útil del comprobante en cada formato
  var altoDispMm = fmt==='a4' ? 266 : 188;   // alto útil de la hoja (con margen de seguridad)
  var antes={w:el.style.width,f:el.style.fontSize,z:el.style.zoom};
  var z=1;
  try{
    el.style.zoom=''; el.style.width=anchoMm+'mm'; if(fmt!=='a4') el.style.fontSize='11px';
    var altoMm=el.scrollHeight*25.4/96;
    if(altoMm>altoDispMm) z=Math.max(0.4, Math.floor((altoDispMm/altoMm)*100)/100);
  }catch(e){ z=1; }
  el.style.width=antes.w; el.style.fontSize=antes.f; el.style.zoom=antes.z;
  if(z<1) el.style.zoom=String(z);
  return z;
}
function imprimirComprobante(){
  var fmt=(db.config&&db.config.formatoImpresion)||'a5doble';
  var cont=document.getElementById('comprobante-venta-content');
  var copia=document.getElementById('print-copia');
  var sep=document.getElementById('print-separador');
  document.body.classList.remove('print-a4','print-a5doble','print-a5x2');
  var printClass=fmt==='a5x2'?'print-a5doble':('print-'+fmt);
  document.body.classList.add(printClass);
  if(fmt==='a5doble'){
    var styleEl=document.getElementById('print-page-style');
    if(!styleEl){styleEl=document.createElement('style');styleEl.id='print-page-style';document.head.appendChild(styleEl);}
    styleEl.textContent='@media print{@page{size:A4 landscape;margin:6mm}body.print-a5doble{size:A4 landscape}}';
    if(copia){copia.innerHTML=(fmt==='a5x2'?cont.innerHTML:'');copia.style.display='';}
    if(sep){sep.style.display='';}
  } else {
    var styleEl=document.getElementById('print-page-style');
    if(!styleEl){styleEl=document.createElement('style');styleEl.id='print-page-style';document.head.appendChild(styleEl);}
    styleEl.textContent='@media print{@page{size:A4 portrait;margin:10mm}}';
    if(copia){copia.style.display='none';}
    if(sep){sep.style.display='none';}
  }
  var _zoomComp=ajustarComprobanteAUnaHoja(cont, fmt==='a4'?'a4':'a5');
  if(copia && _zoomComp<1 && fmt==='a5x2') copia.style.zoom=String(_zoomComp);
  window.print();
  setTimeout(function(){
    if(cont) cont.style.zoom='';
    if(copia){copia.style.display='none'; copia.style.zoom='';}
    if(sep){sep.style.display='none';}
    document.body.classList.remove('print-a4','print-a5doble');
    var styleEl=document.getElementById('print-page-style');
    if(styleEl) styleEl.textContent='';
  }, 800);
}

// ── Menú "Imprimir" del comprobante de venta: Térmico (solo Local) / A4 ──
function toggleMenuImprimir(e){
  e.stopPropagation();
  var m=document.getElementById('menu-imprimir');
  if(m.style.display==='none'||!m.style.display){
    var esLocal=_verComprobanteActual&&_verComprobanteActual.canal==='local';
    var opts='';
    if(esLocal){
      opts+='<div onclick="imprimirTermico58()" style="padding:10px 16px;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:13px">🧾 Ticket 58 mm (Xprinter)</div>';
      // v180: se quitó "Imprimir térmico 80 mm" (ya no se usa)
      opts+='<div style="height:1px;background:var(--border);margin:4px 0"></div>';
    }
    opts+='<div onclick="cerrarMenuImprimir();imprimirComprobante()" style="padding:10px 16px;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:13px">📄 Imprimir A4</div>';
    opts+='<div style="height:1px;background:var(--border);margin:4px 0"></div>';
    opts+='<div onclick="cerrarMenuImprimir();guardarComoPDF()" style="padding:10px 16px;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:13px">💾 Guardar PDF</div>';
    // Cuarta opción, agregada al lado de las tres de siempre sin tocarlas: copia el comprobante como imagen al portapapeles… (historial no publicado: 05-operaciones-seguras-nube.md)
    opts+='<div style="height:1px;background:var(--border);margin:4px 0"></div>';
    opts+='<div onclick="cerrarMenuImprimir();copiarComprobanteComoImagen()" style="padding:10px 16px;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:13px">📋 Copiar imagen</div>';
    m.innerHTML=opts;
    var r=document.getElementById('btn-imprimir-venta').getBoundingClientRect();
    // Alto real del menú ya armado (temporalmente visible pero fuera de pantalla para medirlo sin parpadeo)
    m.style.visibility='hidden';
    m.style.display='block';
    m.style.top='0px';
    var alto=m.offsetHeight;
    m.style.visibility='';
    var espacioAbajo=window.innerHeight-r.bottom-4;
    if(espacioAbajo<alto && r.top>alto){
      // No entra abajo pero sí arriba: abre hacia arriba
      m.style.top=(r.top-alto-4)+'px';
    } else {
      m.style.top=(r.bottom+4)+'px';
    }
    m.style.left=Math.min(r.left, window.innerWidth-200)+'px';
    m.style.display='block';
    // v172: la imagen del comprobante se empieza a preparar apenas se abre el menú,
    // así "Copiar imagen" queda listo casi al instante.
    try{ if(typeof _lrCapturarComprobante==='function') setTimeout(function(){ _lrCapturarComprobante().catch(function(){}); },50); }catch(e2){}
  } else {
    m.style.display='none';
  }
}
function cerrarMenuImprimir(){
  var m=document.getElementById('menu-imprimir');
  if(m) m.style.display='none';
}
document.addEventListener('click',function(e){
  var m=document.getElementById('menu-imprimir');
  var btn=document.getElementById('btn-imprimir-venta');
  if(m&&m.style.display==='block'&&!m.contains(e.target)&&e.target!==btn) cerrarMenuImprimir();
});
// Imprime el ticket térmico SIN mostrarlo nunca en pantalla: lo arma en un
// contenedor propio, oculto (display:none salvo durante la impresión misma
// vía la clase body.print-termico), y el comprobante lindo del modal queda
// visible detrás sin cambiar en ningún momento.
function imprimirTermico(){
  cerrarMenuImprimir();
  if(!_verComprobanteActual) return;
  var v=db.ventas.find(function(x){return x.id===_verComprobanteActual.id;});
  if(!v) return;
  var cli=db.clientes.find(function(c){return c.id===v.clienteId;});
  var cont=document.getElementById('comprobante-termico-content');
  if(cont) cont.innerHTML=construirTicketLocalHTML(v,cli);
  document.body.classList.remove('print-a4','print-a5doble','print-a5x2');
  document.body.classList.add('print-termico');
  var styleEl=document.getElementById('print-page-style');
  if(!styleEl){styleEl=document.createElement('style');styleEl.id='print-page-style';document.head.appendChild(styleEl);}
  styleEl.textContent='@media print{@page{size:80mm auto;margin:4mm}}';
  window.print();
  setTimeout(function(){
    document.body.classList.remove('print-termico');
    if(cont) cont.innerHTML='';
    if(styleEl) styleEl.textContent='';
  }, 800);
}
// Ticket 58 mm (Xprinter XP-58) (historial no publicado: 05-operaciones-seguras-nube.md)
function imprimirTermico58(){
  cerrarMenuImprimir();
  if(!_verComprobanteActual) return;
  var v=db.ventas.find(function(x){return x.id===_verComprobanteActual.id;});
  if(!v) return;
  var cli=db.clientes.find(function(c){return c.id===v.clienteId;});
  var ticket=construirTicketLocalHTML(v,cli);
  // Ventana propia: Chrome ignora el @page de un iframe y usa el de la
  // pantalla principal (por eso salía con márgenes, encabezado y hueco).
  var w=window.open('','ticket58','width=1000,height=720');
  if(!w){ toast('El navegador bloqueó la ventana del ticket. Permití ventanas emergentes para este sitio.',4500); return; }
  var d=w.document;
  d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"><title>Ticket</title><style id="pg">@page{margin:0}'+
    'html,body{margin:0;padding:0;background:#fff;color:#000}'+
    'body{width:46mm;padding:0 0 0 1mm;box-sizing:content-box}'+
    'body>div{max-width:none!important;width:100%!important;padding:0!important;margin:0!important;font-size:12px!important;box-sizing:border-box;word-break:break-word}'+
    '</style></head><body>'+ticket+'</body></html>');
  d.close();
  setTimeout(function(){
    try{
      w.focus();
      w.print();
      setTimeout(function(){ try{w.close();}catch(e){} },500);
    }catch(e){ toast('No se pudo imprimir: '+e.message,3500); }
  }, 400);
}
// "Guardar PDF": usa el mismo comprobante lindo y el mismo mecanismo de
// impresión A4 (imprimirComprobante) — el navegador ya ofrece "Guardar como
// PDF" como destino dentro de su propio diálogo de impresión. Solo se agrega
// un aviso breve para que quede claro qué elegir ahí.
function guardarComoPDF(){
  toast('En la ventana que se abre, elegí "Guardar como PDF" como destino', 3200);
  imprimirComprobante();
}

function nav(id){
  // Punto 4: validación REAL de permisos, no solo el botón escondido (historial no publicado: 05-operaciones-seguras-nube.md)
  if(usuarioActual && PERFILES[usuarioActual] && !PERFILES[usuarioActual].nav.includes(id)){
    console.warn('Acceso denegado: la sección "'+id+'" no está habilitada para el perfil "'+usuarioActual+'".');
    if(id!=='inicio'){
      nav(PERFILES[usuarioActual].nav[0] || 'inicio');
    }
    return;
  }
  // "Compras / Proveedores" no es una pantalla propia — es el acceso
  // de primer nivel al módulo de modales que ya existe (v016). No
  // crea ninguna sección nueva, no cambia el resto de la navegación.
  if(id==='compras'){ abrirModalCompras(); return; }
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav button').forEach(b=>b.classList.remove('active'));
  document.getElementById('s-'+id).classList.add('active');
  const btns=document.querySelectorAll('.nav button');
  btns.forEach(b=>{if(b.getAttribute('onclick')===`nav('${id}')`){b.classList.add('active');}});
  if(id==='inicio')
updateInicio();
  if(id==='ventas'){
    // Al entrar a la pantalla de Ventas, los filtros de fecha arrancan en el día de hoy (historial no publicado: 05-operaciones-seguras-nube.md)
    // v169: por defecto, el mes actual (del 1 del mes a hoy) en lugar de solo hoy
    const _hoyVentasNav = toISODateLocal(new Date());
    const _d1 = new Date(); _d1.setDate(1);
    document.getElementById('fv-fecha-desde').value = toISODateLocal(_d1);
    document.getElementById('fv-fecha-hasta').value = _hoyVentasNav;
    renderVentas();
  }
  if(id==='stock')renderStock();
  if(id==='envios'){ if(typeof renderEnvios==='function') renderEnvios(); }
  if(id==='cajalocal'){ if(typeof renderPanelCaja==='function') renderPanelCaja('local'); }
  if(id==='clientes')renderClientesSeccion();
  // v183: al entrar se redibujan con los datos actuales (antes quedaba lo dibujado al abrir el sistema y parecía que no había encargos)
  if(id==='presupuestos'){ if(typeof renderPresupuestos==='function') renderPresupuestos(); }
  if(id==='encargos'){ if(typeof renderEncargos==='function') renderEncargos(); }
  if(id==='remitos')renderRemitos();
  if(id==='facturas')renderFacturas();
  if(id==='gastos'){renderGastos();}
  if(id==='gastosvida'){renderGastosVida();}
  if(id==='finanzas')renderFinanzasSeccion();
  if(id==='config')renderConfig();
  if(id==='pendientes'){ if(typeof renderPendientes==='function') renderPendientes(); }
}

function toast(msg,dur=2200){
  const t=document.getElementById('toast');t.textContent=msg;t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),dur);
}
function abrirModal(id){document.getElementById(id).classList.add('open');document.body.classList.add('modal-abierto');}
function cerrarModal(id){
  document.getElementById(id).classList.remove('open');
  // v180: si la venta se abrió para editar desde la ficha de un cliente, al cerrarla se vuelve a esa ficha (ya actualizada)
  if(id==='modal-venta' && typeof _volverAFichaCliente!=='undefined' && _volverAFichaCliente){
    const _cid=_volverAFichaCliente; _volverAFichaCliente=null;
    setTimeout(function(){ try{ verCliente(_cid); if(typeof activarTabCliente==='function') activarTabCliente('ventas',_cid); }catch(e){} }, 60);
  }
  if(!document.querySelector('.modal-overlay.open'))document.body.classList.remove('modal-abierto');
  // Cerrar siempre gana sobre minimizar: si por algún camino se cierra una ventana que había quedado en la lista de minimizadas (no debería pasar en uso n… (historial no publicado: 05-operaciones-seguras-nube.md)
  if(modalesMinimizados.length && modalesMinimizados.some(m=>m.id===id)){
    modalesMinimizados=modalesMinimizados.filter(m=>m.id!==id);
    renderBarraModalesMinimizados();
  }
  // Paso 5, Etapa A (tramo 2): si mientras este modal estaba abierto llegó una actualización en vivo de productos/clientes/cuenta corriente desde otra com… (historial no publicado: 05-operaciones-seguras-nube.md)
  if(typeof _pendientesSyncPorCampo!=='undefined'){
    if(id==='modal-producto' && _pendientesSyncPorCampo.productos){
      db.productos=_pendientesSyncPorCampo.productos;
      delete _pendientesSyncPorCampo.productos;
      if(typeof renderStock==='function') renderStock();
    }
    if(id==='modal-cliente' && _pendientesSyncPorCampo.clientes){
      db.clientes=_pendientesSyncPorCampo.clientes;
      delete _pendientesSyncPorCampo.clientes;
      if(typeof renderClientes==='function') renderClientes();
    }
    if(id==='modal-pago' || id==='modal-deuda'){
      // Dos modales distintos tocan cuenta corriente — solo aplicamos
      // cuando NINGUNO de los dos sigue abierto.
      var ctaCteAunAbierta = (typeof _modalAbierto==='function') && (_modalAbierto('modal-pago') || _modalAbierto('modal-deuda'));
      if(!ctaCteAunAbierta){
        if(_pendientesSyncPorCampo.cuentaCorriente){
          db.cuentaCorriente=_pendientesSyncPorCampo.cuentaCorriente;
          delete _pendientesSyncPorCampo.cuentaCorriente;
          if(typeof renderCC==='function') renderCC();
        }
        if(_pendientesSyncPorCampo.pagosCC){
          db.pagosCC=_pendientesSyncPorCampo.pagosCC;
          delete _pendientesSyncPorCampo.pagosCC;
        }
      }
    }
  }
}

// Esc general y Ctrl+Enter para confirmar la venta (historial no publicado: 05-operaciones-seguras-nube.md)
document.addEventListener('keydown', function(e){
  if(e.key==='Escape'){
    manejarEscapeGlobal();
  } else if((e.ctrlKey||e.metaKey) && e.key==='Enter'){
    const mv=document.getElementById('modal-venta');
    if(mv && mv.classList.contains('open') && mv.contains(document.activeElement)){
      e.preventDefault();
      guardarVenta();
    }
  }
});
function manejarEscapeGlobal(){
  // No interferir con la decisión de saldo (perdonar/pendiente) — esa
  // sigue con su propio Cancelar, tal cual pediste no tocarla.
  if(document.getElementById('overlay-decision-saldo-venta')) return;
  const abiertos=Array.from(document.querySelectorAll('.modal-overlay.open'));
  if(!abiertos.length) return;
  let elegido=abiertos[0];
  for(const m of abiertos){
    if((parseInt(getComputedStyle(m).zIndex)||0) >= (parseInt(getComputedStyle(elegido).zIndex)||0)) elegido=m;
  }
  const id=elegido.id;
  if(id==='modal-venta') cancelarModalVenta();
  else if(id==='modal-producto') cancelarModalProducto();
  // Estos tres se muestran con style.display (no con abrirModal), así que cerrarModal(id) solo les sacaría la clase 'open' y quedarían visibles: cada uno… (historial no publicado: 05-operaciones-seguras-nube.md)
  else if(id==='modal-listas-precios'){
    // Con productos tildados en la lista en armado, Escape no la cierra ni la descarta (sin aviso) (historial no publicado: 05-operaciones-seguras-nube.md)
    if(!(listaEditando && (listaEditando.items||[]).length)) cerrarModalListasPrecios();
  }
  else if(id==='modal-ver-lista') cerrarModalVerLista();
  else if(id==='modal-pasar-envios') cerrarModalPasarEnvios();
  else cerrarModal(id);
}

// Punto 7: minimizar/restaurar genérico para las ventanas de trabajo (Cliente, Producto, Deuda, Registrar pago, Presupuesto, Remito, Factura, Encargo, G… (historial no publicado: 05-operaciones-seguras-nube.md)
let modalesMinimizados=[]; // [{id, titulo}]

function esModalMinimizado(id){
  return modalesMinimizados.some(m=>m.id===id);
}
// Se llama al PRINCIPIO de cada función que abre una de estas 15
// ventanas, antes de que esa función toque un solo campo del
// formulario. Si ya hay una minimizada de este mismo tipo, la restaura
// tal cual estaba y devuelve true — la función que llamó debe cortar
// ahí (return), sin seguir con su reseteo habitual.
function restaurarSiYaEstaMinimizado(id){
  if(!esModalMinimizado(id)) return false;
  restaurarModal(id);
  toast('Ya tenías esta ventana abierta — se restauró tal como estaba');
  return true;
}
function minimizarModal(id){
  const overlay=document.getElementById(id);
  if(!overlay) return;
  overlay.classList.remove('open');
  if(!document.querySelector('.modal-overlay.open')) document.body.classList.remove('modal-abierto');
  const h3=overlay.querySelector('h3');
  const titulo=h3?h3.textContent:id;
  if(!esModalMinimizado(id)) modalesMinimizados.push({id, titulo});
  renderBarraModalesMinimizados();
}
function restaurarModal(id){
  modalesMinimizados=modalesMinimizados.filter(m=>m.id!==id);
  abrirModal(id); // el MISMO div, tal cual quedó — nunca la función de apertura propia
  renderBarraModalesMinimizados();
}
function renderBarraModalesMinimizados(){
  const barra=document.getElementById('barra-modales-minimizados');
  if(!barra) return;
  if(!modalesMinimizados.length){ barra.style.display='none'; barra.innerHTML=''; return; }
  barra.style.display='flex';
  barra.innerHTML = modalesMinimizados.map(m=>
    `<span class="btn" style="cursor:pointer;padding:6px 10px;font-size:12px" onclick="restaurarModal('${m.id}')">🗔 ${m.titulo}</span>`
  ).join('');
}

