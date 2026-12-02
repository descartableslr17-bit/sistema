// LR Descartables — ordenar cuentas corrientes (v165)
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).
//
// Ordena por dentro la cuenta corriente SIN CAMBIAR lo que debe cada cliente.
// Regla de oro: antes de guardar se compara lo que debe cada cliente (calcSaldoCliente)
// antes y después. Si cambia algún saldo que no esté en ARREGLOS_CONFIRMADOS, no se
// guarda nada.
//
// Por qué existe: en la época en que dos computadoras se pisaban los datos (hasta v157)
// se crearon registros con el mismo número; al separarlos (v158) quedaron pagos
// apuntando a deudas de otro cliente, deudas sueltas y clientes repetidos. La causa
// se corrigió en v164 (_syncActualizarReferencias).
//
// Qué hace (decidido con el usuario el 20/11/2026):
//  • ARREGLOS_CONFIRMADOS: cambios de saldo que el usuario confirmó (un cliente).
//  • CLIENTES_A_JUNTAR: pasa todo lo de un cliente viejo a uno actual (un cliente repetido).
//    Lo que el viejo tenía abierto se da por cerrado, para que el saldo del actual no cambie.
//  • Deudas de ventas cobradas, o de ventas que ya no existen, que seguían abiertas → se cierran.
//  • Ventas pendientes cuya deuda ya está pagada → se marcan cobradas.
//  • Ventas pendientes sin su deuda en cuenta corriente → se crea la deuda.
//  • Todo lo demás (pagos cruzados entre clientes como un cliente/otro cliente, clientes
//    borrados como AGUSTINA) NO se toca: el usuario confirmó que esos saldos están bien.

const ARREGLOS_CONFIRMADOS = []; // ya aplicados en la nube (24/11/2026)
const CLIENTES_A_JUNTAR = []; // ya aplicados en la nube (24/11/2026)

function _ocNombre(id){ const c=(db.clientes||[]).find(x=>x.id===id); return c?c.nombre:('cliente #'+id+' (ya no existe)'); }
function _ocPagosDeDeuda(d){ return (db.pagosCC||[]).filter(p=>p.deudaId===d.id||(d.ventaId&&p.ventaId===d.ventaId)); }
function _ocPendiente(d){ return Math.max(0, Math.round((d.monto-_ocPagosDeDeuda(d).reduce((a,p)=>a+p.monto,0))*100)/100); }
function _ocVenta(id){ return (db.ventas||[]).find(v=>v.id===id); }
function _ocEsVentaNueva(id){ try{ return ventasNuevasPorId.has(id); }catch(e){ return false; } }
function _ocCerrarDeuda(d){ d.pagado=d.monto; d.estado='pagado'; }
// "Abierta" con el mismo criterio que la pantalla de Cuenta Corriente (estado y campo pagado)
function _ocAbierta(d){ return !d.anulada && (d.estado!=='pagado' || (d.pagado||0) < d.monto-0.5); }

// Todos los clientes que aparecen en algún lado (incluye los que ya no existen)
function _ocClientesConMovimiento(){
  const ids=new Set((db.clientes||[]).map(c=>c.id));
  [db.ventas||[], db.cuentaCorriente||[], db.pagosCC||[]].forEach(arr=>arr.forEach(x=>{ if(x.clienteId!=null) ids.add(x.clienteId); }));
  return Array.from(ids);
}
function _ocFotoSaldos(){ const o={}; _ocClientesConMovimiento().forEach(id=>{ o[id]=Math.round(calcSaldoCliente(id)*100)/100; }); return o; }

// Aplica el orden sobre db (el real o una copia). Devuelve lo hecho y los cambios de ventas a escribir aparte.
function _ocAplicar(){
  const hecho=[]; const ventasCambiadas=new Map(); // id → {estado?, clienteId?}
  const marcarVenta=(v,cambio)=>{ Object.assign(v,cambio); ventasCambiadas.set(v.id, Object.assign(ventasCambiadas.get(v.id)||{}, cambio)); };
  const cc=db.cuentaCorriente||(db.cuentaCorriente=[]); const pagos=db.pagosCC||[];

  // 0) v166 — deudas copiadas (mismo contenido, otro número): quedaron por un error de v162–v165 al
  // guardar ventas a cuenta corriente. Se deja la de número más bajo; solo si ningún pago apunta a la copia.
  let n0=0; const vistasDeuda=new Map();
  cc.slice().sort((a,b)=>a.id-b.id).forEach(d=>{
    const clave=JSON.stringify(Object.keys(d).filter(k=>k!=='id').sort().map(k=>[k,d[k]]));
    if(!vistasDeuda.has(clave)){ vistasDeuda.set(clave,d); return; }
    if(pagos.some(p=>p.deudaId===d.id)) return;
    const i=cc.indexOf(d); if(i>=0){ cc.splice(i,1); n0++; }
  });
  if(n0) hecho.push('✅ '+n0+' deuda(s) copiadas por error (la misma venta cargada dos veces en cuenta corriente) se borran');

  // 1) arreglos confirmados (los únicos que cambian un saldo)
  ARREGLOS_CONFIRMADOS.forEach(a=>{
    const p=pagos.find(x=>x.id===a.pagoId && Math.abs(x.monto-a.pagoMonto)<1 && x.clienteId===a.cliente);
    const dNueva=cc.find(x=>x.id===a.deudaNueva && x.clienteId===a.cliente);
    if(!p || !dNueva){ hecho.push('⏭️ '+a.descripcion+' — ya estaba hecho o no se encontró'); return; }
    if(p.deudaId===a.deudaNueva){ hecho.push('⏭️ '+a.descripcion+' — ya estaba hecho'); return; }
    p.deudaId=a.deudaNueva;
    dNueva.pagado=Math.round((dNueva.monto-_ocPendiente(dNueva))*100)/100; dNueva.estado=_ocPendiente(dNueva)<=0.5?'pagado':(dNueva.pagado>0?'parcial':'pendiente');
    hecho.push('✅ '+a.descripcion);
  });

  // 2) juntar clientes repetidos: lo abierto del viejo se cierra (el saldo del actual no cambia)
  CLIENTES_A_JUNTAR.forEach(j=>{
    if(!(db.clientes||[]).some(c=>c.id===j.destino)){ hecho.push('⏭️ '+j.nombre+': no existe el cliente #'+j.destino); return; }
    let nV=0,nD=0,nP=0,cerrados=0;
    (db.ventas||[]).filter(v=>j.viejos.includes(v.clienteId)).forEach(v=>{
      const cambio={clienteId:j.destino};
      if(v.estado==='pendiente'){ cambio.estado='cobrada'; cerrados++; }
      marcarVenta(v,cambio); nV++;
    });
    // sus deudas sueltas (saldo anterior) abiertas: primero vuelven a ellas los pagos del MISMO cliente
    // que habían quedado en deudas de otros clientes (ej.: un cliente repetido $100.000 + $133.050 en una deuda de otro cliente)
    cc.filter(d=>j.viejos.includes(d.clienteId) && !d.ventaId && !d.anulada).forEach(d=>{
      pagos.filter(p=>j.viejos.includes(p.clienteId)).sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'')).forEach(p=>{
        const enDeuda=cc.find(x=>x.id===p.deudaId);
        if(!enDeuda || j.viejos.includes(enDeuda.clienteId) || enDeuda.clienteId===j.destino) return;
        if(_ocPendiente(d)>=p.monto-0.5){ p.deudaId=d.id; nP; }
      });
      // si igual quedó algo abierto, se da por cerrado (el usuario confirmó que el saldo de hoy está bien)
      if(_ocPendiente(d)>0.5){ d.anulada=true; d.obsCierre='Cerrada al juntar clientes repetidos (v165)'; cerrados++; }
    });
    cc.filter(d=>j.viejos.includes(d.clienteId)).forEach(d=>{
      if(_ocAbierta(d)){ _ocCerrarDeuda(d); cerrados++; }
      d.clienteId=j.destino; if(d.concepto) d.concepto=d.concepto.replace(/ - .+$/,' - '+_ocNombre(j.destino)); nD++;
    });
    pagos.filter(p=>j.viejos.includes(p.clienteId)).forEach(p=>{ p.clienteId=j.destino; nP++; });
    if(!nV && !nD && !nP){ hecho.push('⏭️ '+j.nombre+': ya estaba junto en el cliente #'+j.destino); return; }
    hecho.push(`✅ ${j.nombre}: ${nV} ventas, ${nD} deudas y ${nP} pagos de los clientes viejos (#${j.viejos.join(', #')}) pasan al cliente #${j.destino}`+(cerrados?` (${cerrados} cosas que figuraban abiertas se dan por cerradas)`:''));
  });

  // 2b) v166 — deuda de una venta pendiente con un monto distinto al total actual de la venta
  // (la venta se editó y el cambio de la deuda se perdió en épocas de guardados perdidos).
  // Se toma el total de la venta, que es el que usa la lista de clientes.
  let n2b=0;
  cc.forEach(d=>{
    if(d.anulada || !d.ventaId) return;
    const v=_ocVenta(d.ventaId);
    if(!v || v.estado!=='pendiente' || Math.abs((v.total||0)-d.monto)<0.5) return;
    d.monto=v.total;
    const pend=_ocPendiente(d);
    d.pagado=Math.round((d.monto-pend)*100)/100;
    d.estado=pend<=0.5?'pagado':(d.pagado>0?'parcial':'pendiente');
    n2b++;
  });
  if(n2b) hecho.push('✅ '+n2b+' deuda(s) con un monto distinto al de su venta (la venta se había editado) se corrigen al total actual de la venta');

  // 3) deudas abiertas de ventas cobradas, anuladas o que ya no existen → cerrar (no suman al saldo)
  let n3=0;
  cc.forEach(d=>{
    if(d.anulada || !d.ventaId) return;
    const v=_ocVenta(d.ventaId);
    if(_ocAbierta(d) && (!v || v.estado==='cobrada')){ _ocCerrarDeuda(d); n3++; }
  });
  if(n3) hecho.push('✅ '+n3+' deudas de ventas ya cobradas (o que ya no existen) que seguían abiertas se cierran');

  // 5) ventas pendientes sin su deuda en cuenta corriente → crear la deuda
  let n5=0;
  (db.ventas||[]).filter(v=>v.estado==='pendiente' && v.clienteId!=null && !cc.some(d=>d.ventaId===v.id)).forEach(v=>{
    const pagado=pagos.filter(p=>p.ventaId===v.id).reduce((a,p)=>a+p.monto,0);
    if(!db.next) db.next={}; if(!db.next.cc) db.next.cc=1;
    cc.push({id:db.next.cc++, clienteId:v.clienteId, ventaId:v.id, fecha:v.fecha, monto:v.total, pagado:Math.min(pagado,v.total),
      estado:pagado>=v.total-0.01?'pagado':(pagado>0?'parcial':'pendiente'), concepto:'Venta #'+v.id+' - '+_ocNombre(v.clienteId), tipo:'venta'});
    n5++;
  });
  if(n5) hecho.push('✅ '+n5+' venta(s) pendientes sin deuda en cuenta corriente: se les crea la deuda');

  // 4) ventas pendientes con la deuda ya pagada → cobradas
  let n4=0;
  cc.forEach(d=>{
    if(d.anulada || !d.ventaId) return;
    const v=_ocVenta(d.ventaId);
    if(v && v.estado==='pendiente' && _ocPendiente(d)<=0.5){ marcarVenta(v,{estado:'cobrada'}); if(_ocAbierta(d)) _ocCerrarDeuda(d); n4++; }
  });
  if(n4) hecho.push('✅ '+n4+' venta(s) pendientes que ya estaban pagadas pasan a cobradas');

  return {hecho, ventasCambiadas};
}

// Corre todo sobre una COPIA de los datos y compara los saldos. No toca db.
function _ocSimular(){
  const original=db; const antes=_ocFotoSaldos();
  db=JSON.parse(JSON.stringify(original));
  let r, despues;
  try{ r=_ocAplicar(); despues=_ocFotoSaldos(); } finally { db=original; }
  const permitidos=new Map(ARREGLOS_CONFIRMADOS.map(a=>[a.cliente,a.cambioSaldo]));
  const juntados=new Set(CLIENTES_A_JUNTAR.flatMap(j=>j.viejos));
  const cambios=[], problemas=[];
  new Set(Object.keys(antes).concat(Object.keys(despues))).forEach(k=>{
    const id=+k, a=antes[k]||0, d=despues[k]||0;
    // un cliente viejo que se juntó con otro: su saldo pasa al destino (y tiene que ser 0 de los dos lados)
    if(Math.abs(a-d)<0.5) return;
    if(juntados.has(id) && Math.abs(d)<0.5) return;   // sus registros pasaron al cliente actual
    const esperado=permitidos.get(id);
    if(esperado!==undefined && Math.abs((d-a)-esperado)<0.5) cambios.push({id,a,d});
    else problemas.push({id,a,d});
  });
  return {r, antes, despues, cambios, problemas};
}

function abrirRevisionCuentas(){
  const s=_ocSimular();
  let m=document.getElementById('modal-revision-cc');
  if(!m){
    m=document.createElement('div'); m.id='modal-revision-cc'; m.className='modal-overlay';
    m.innerHTML='<div class="modal" style="width:760px;max-width:96vw;max-height:92vh;overflow-y:auto"><h3>🧹 Ordenar cuentas corrientes</h3><div id="rc-cuerpo"></div>'
      +'<div class="modal-footer"><button class="btn" onclick="cerrarModal(\'modal-revision-cc\')">Cerrar</button>'
      +'<button class="btn btn-primary" id="rc-aplicar" onclick="aplicarOrdenCuentas()">Ordenar</button></div></div>';
    document.body.appendChild(m);
  }
  const hayAlgo=s.r.hecho.some(h=>h.startsWith('✅'));
  const ok=!s.problemas.length;
  document.getElementById('rc-aplicar').style.display=(hayAlgo&&ok)?'':'none';
  document.getElementById('rc-cuerpo').innerHTML=
    `<div class="alert alert-info" style="margin-bottom:14px"><div>Esto ordena la cuenta corriente por dentro <b>sin cambiar lo que debe cada cliente</b>. Antes de guardar se comprueba cliente por cliente; si algún saldo cambiara, no se guarda nada.</div></div>`
    + `<h4 style="margin:0 0 8px;font-size:13px">Qué se va a hacer</h4>`
    + `<div style="font-size:13px;line-height:1.7;margin-bottom:14px">${hayAlgo?s.r.hecho.map(h=>'<div>'+h+'</div>').join(''):'<div>✅ Ya está todo ordenado: no hay nada para hacer.</div>'}</div>`
    + `<h4 style="margin:0 0 8px;font-size:13px">Saldos de clientes</h4>`
    + (s.cambios.length?s.cambios.map(c=>`<div style="font-size:13px">• <b>${_ocNombre(c.id)}</b>: ${fmt(c.a)} → <b>${fmt(c.d)}</b> (confirmado)</div>`).join(''):'')
    + `<div style="font-size:13px;margin-top:4px">• ${ok?'<span style="color:var(--green-text);font-weight:600">Todos los demás clientes quedan debiendo exactamente lo mismo que hoy.</span>':'<span style="color:var(--red-text);font-weight:600">⚠️ Esto cambiaría saldos que no deberían cambiar, así que NO se puede aplicar:</span>'}</div>`
    + (ok?'':s.problemas.map(c=>`<div style="font-size:13px;color:var(--red-text)">&nbsp;&nbsp;– ${_ocNombre(c.id)}: ${fmt(c.a)} → ${fmt(c.d)}</div>`).join(''));
  abrirModal('modal-revision-cc');
}

async function aplicarOrdenCuentas(){
  const s=_ocSimular();
  if(s.problemas.length){ alert('No se aplicó nada: cambiaría saldos de clientes. Avisá para revisarlo.'); abrirRevisionCuentas(); return; }
  if(!confirm('¿Ordenar la cuenta corriente? Antes se descarga una copia de seguridad de los datos.')) return;
  try{ guardarCambios(); }catch(e){}
  const respaldo=JSON.parse(JSON.stringify(db));
  const r=_ocAplicar();
  // control final sobre los datos reales
  const permitidos=new Map(ARREGLOS_CONFIRMADOS.map(a=>[a.cliente,a.cambioSaldo]));
  const despues=_ocFotoSaldos();
  const juntados=new Set(CLIENTES_A_JUNTAR.flatMap(j=>j.viejos));
  const malos=Object.keys(s.antes).filter(k=>{ const dif=(despues[k]||0)-(s.antes[k]||0); if(Math.abs(dif)<0.5) return false; if(juntados.has(+k) && Math.abs(despues[k]||0)<0.5) return false; const e=permitidos.get(+k); return !(e!==undefined && Math.abs(dif-e)<0.5); });
  if(malos.length){ db=respaldo; alert('No se aplicó nada: algún saldo iba a cambiar ('+malos.map(k=>_ocNombre(+k)).join(', ')+').'); return; }
  // ventas que viven en su propia colección (ventasNuevas): se escriben juntas, todo o nada
  const nuevas=Array.from(r.ventasCambiadas.entries()).filter(([id])=>_ocEsVentaNueva(id));
  if(nuevas.length){
    try{
      const lote=firestore.batch();
      nuevas.forEach(([id,cambio])=>lote.update(FS_VENTAS_NUEVAS.doc(String(id)), cambio));
      await lote.commit();
      nuevas.forEach(([id,cambio])=>{ const vn=ventasNuevasPorId.get(id); if(vn) Object.assign(vn,cambio); });
    }catch(e){
      db=respaldo; try{ reconstruirVentasUnificadas(); }catch(e2){}
      alert('No se pudo guardar en la nube (revisá internet). No se aplicó nada.'); return;
    }
  }
  try{ reconstruirVentasUnificadas(); }catch(e){}
  guardarDB();
  try{ renderClientes(); }catch(e){} try{ renderCC(); }catch(e){} try{ updateInicio(); }catch(e){}
  toast('✅ Cuenta corriente ordenada. Ningún saldo cambió salvo los confirmados.');
  abrirRevisionCuentas();
}
