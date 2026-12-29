// LR Descartables — clientes y cuenta corriente
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── CAJA ──
// Limpieza (aprobada): acá vivía el sistema viejo de Caja — setTabCaja,
// abrirCaja/cerrarCaja/renderCaja/resumenCajaHTML basadas en pestañas
// "local/envios/acumulada" que ya no existen en el HTML (#s-caja hoy es
// una pantalla simple de saldos). Ninguna de esas funciones tenía
// llamadores activos (se verificó cada forma de invocación: onclick,
// llamada directa y setTimeout) — las versiones que realmente se usan
// hoy son abrirCaja/cerrarCaja/renderCaja/renderPanelCaja más abajo en
// este archivo. No se tocó ningún dato (db.cajaActual, db.cajas,
// db.saldosCuentas, db.movimientosCaja quedan igual).

// ── CLIENTES ──
function poblarSelectListaPrecios(sel){
  if(!sel) return;
  const valActual=sel.value;
  const listas=(db.listasPrecios||[]).filter(function(l){return l&&l.nombre;});
  sel.innerHTML='<option value="">Ninguna (precio general)</option>'+
    listas.map(function(l){return '<option value="'+l.id+'">'+l.nombre+'</option>';}).join('');
  sel.value=valActual||'';
}
function abrirModalCliente(nombrePrefill){
  if(restaurarSiYaEstaMinimizado('modal-cliente')) return;
  ['c-nombre','c-tel','c-email','c-cuit','c-dir','c-obs','c-deuda-inicial'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('c-canal').value='';
  poblarSelectListaPrecios(document.getElementById('c-lista-precios'));
  document.getElementById('c-lista-precios').value='';
  // Reset por defecto: si esta apertura no viene explícitamente desde Nueva Venta, el flujo queda idéntico al de siempre (flujo normal de la sección Clien… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  clienteOrigenVenta=false;
  if(nombrePrefill) document.getElementById('c-nombre').value=nombrePrefill;
  abrirModal('modal-cliente');
}
// Alta de cliente nuevo iniciada desde el dropdown de búsqueda de cliente en Nueva Venta (opción "➕ Agregar nuevo cliente") (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function abrirNuevoClienteDesdeVenta(e){
  if(e&&e.preventDefault) e.preventDefault();
  var nombreTipeado=(document.getElementById('v-cliente-buscar').value||'').trim();
  document.getElementById('v-cliente-dropdown').style.display='none';
  abrirModalCliente(nombreTipeado);
  clienteOrigenVenta=true; // seteado DESPUÉS de abrirModalCliente(), que resetea el flag
}
// Alta de cliente SEGURA (antes: el número de cliente salía del contador de ESTA computadora, el cliente se agregaba acá y se subía a la nube "sin esper… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
let _clienteAltaEnCurso=false;
function _maxIdLista(arr){ return (arr||[]).reduce(function(m,x){ return (x&&typeof x.id==='number'&&x.id>m)?x.id:m; },0); }
// Nombres de Excel (aliasesExcel) asignados al producto equivocado (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function _quitarSufijoExcel(n){ return normalizarNombreImportPrecios(n).replace(/\s*\([^)]*\)\s*$/,'').trim(); }
function _aliasesMalAsignados(productos){
  const porNombre={};
  (productos||[]).forEach(function(p,i){ const k=normalizarNombreImportPrecios(p.nombre); (porNombre[k]=porNombre[k]||[]).push(i); });
  const out=[];
  (productos||[]).forEach(function(p,i){
    const propio=normalizarNombreImportPrecios(p.nombre);
    (p.aliasesExcel||[]).forEach(function(a){
      const base=_quitarSufijoExcel(a);
      if(base===propio || a===propio) return;                      // el alias es del producto que lo tiene
      const dueños=porNombre[base]||porNombre[a];
      if(!dueños || dueños.length!==1 || dueños[0]===i) return;    // sin dueño claro: no se toca
      out.push({desde:i, hacia:dueños[0], alias:a});
    });
  });
  return out;
}
async function repararAliasesExcelAtomico(nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const prods=Array.isArray(datos.productos)?datos.productos.slice():[];
    const lista=_aliasesMalAsignados(prods);
    const cambios=[];
    lista.forEach(function(x){
      const d=prods[x.desde], h=prods[x.hacia];
      d.aliasesExcel=(d.aliasesExcel||[]).filter(function(a){return a!==x.alias;});
      if(!h.aliasesExcel) h.aliasesExcel=[];
      if(h.aliasesExcel.indexOf(x.alias)===-1) h.aliasesExcel.push(x.alias);
      cambios.push({alias:x.alias, desde:d.nombre, hacia:h.nombre});
    });
    if(cambios.length) transaction.update(FS_DOC,{productos:prods,_lastModified:nuevoLM});
    return {cambios:cambios, locales:cambios.length?{whole:{productos:prods},sub:{}}:{whole:{},sub:{}}, estadosNuevos:{},
            lastModifiedEscrito:cambios.length?nuevoLM:null, servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
function cerrarRepararAliasesExcel(){ const m=document.getElementById('modal-reparar-alias'); if(m&&m.parentNode) m.parentNode.removeChild(m); }
function abrirRepararAliasesExcel(){
  cerrarRepararAliasesExcel();
  const lista=_aliasesMalAsignados(db.productos);
  const esc=function(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
  const filas=lista.map(function(x){
    return '<tr><td style="padding:4px 8px">'+esc(x.alias)+'</td><td style="padding:4px 8px">'+esc(db.productos[x.desde].nombre)+'</td><td style="padding:4px 8px"><b>'+esc(db.productos[x.hacia].nombre)+'</b></td></tr>';
  }).join('');
  const d=document.createElement('div');
  d.id='modal-reparar-alias';
  d.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px';
  d.innerHTML='<div style="background:var(--bg,#fff);color:var(--text,#222);border-radius:12px;max-width:820px;width:100%;max-height:90vh;display:flex;flex-direction:column;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.4)">'
    +'<h3 style="margin:0 0 8px">🔧 Reparar nombres de Excel mal asignados</h3>'
    +(lista.length
      ? '<p style="margin:0 0 10px;font-size:13px">El importador de precios recuerda con qué producto va cada nombre del Excel. Estos nombres están guardados en un producto, pero son <b>exactamente el nombre de otro</b>, y por eso al importar le pisan los precios al equivocado. Al confirmar, cada nombre pasa al producto correcto. <b>No cambia precios, stock, ventas ni nombres de productos.</b> Después volvé a importar el Excel para que cada producto tome sus precios.</p>'
        +'<div style="overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:8px;margin-bottom:10px"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left"><th style="padding:6px 8px">Nombre en el Excel</th><th style="padding:6px 8px">Hoy está en</th><th style="padding:6px 8px">Pasa a</th></tr></thead><tbody>'+filas+'</tbody></table></div>'
      : '<p style="margin:0 0 12px">No encontré nombres de Excel mal asignados. Todo en orden 🎉</p>')
    +'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="btn-ral-cancelar">'+(lista.length?'Cancelar':'Cerrar')+'</button>'
    +(lista.length?'<button class="btn btn-primary" id="btn-ral-confirmar">Reparar</button>':'')+'</div></div>';
  document.body.appendChild(d);
  document.getElementById('btn-ral-cancelar').onclick=cerrarRepararAliasesExcel;
  const bc=document.getElementById('btn-ral-confirmar');
  if(bc) bc.onclick=function(){ confirmarRepararAliasesExcel(bc); };
}
async function confirmarRepararAliasesExcel(btn){
  if(_ccOperacionEnCurso) return;
  const textoBtn=btn.textContent; btn.disabled=true; btn.textContent='Reparando...';
  let out;
  try{
    out=await correrOperacionCCSegura(function(){ return repararAliasesExcelAtomico(Date.now()); },
      function(real){ return _aliasesMalAsignados(real.productos).length===0; },
      'reparar los nombres de Excel');
  }finally{ btn.disabled=false; btn.textContent=textoBtn; }
  if(!out.ok) return;
  cerrarRepararAliasesExcel();
  const n=out.r?out.r.cambios.length:null;
  toast(n===null?'✅ Nombres de Excel reparados':(n?'✅ '+n+' nombre'+(n===1?'':'s')+' de Excel pasaron al producto correcto':'No había nada para reparar'));
}
// IDs de producto repetidos (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function _nuevoIdProducto(){
  if(!db.next) db.next={};
  var n=Math.max(db.next.p||0, _maxIdLista(db.productos)+1);
  db.next.p=n+1;
  return n;
}
// 2) Reparación: en cada grupo de productos con el mismo id, el PRIMERO (el que el sistema ya encontraba siempre al buscar
//    ese id, y por lo tanto el dueño de todo el historial) conserva el número; los demás reciben números nuevos.
function _gruposProductosIdRepetido(productos){
  var m={}, ord=[];
  (productos||[]).forEach(function(p){ if(!(p.id in m)){m[p.id]=[];ord.push(p.id);} m[p.id].push(p); });
  return ord.filter(function(id){return m[id].length>1;}).map(function(id){return {id:id, productos:m[id]};});
}
async function repararProductosIdRepetidoAtomico(nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const prods=Array.isArray(datos.productos)?datos.productos.slice():[];
    const grupos=_gruposProductosIdRepetido(prods);
    let proximo=Math.max(_maxIdLista(prods)+1,(datos.next&&datos.next.p)||1);
    const cambios=[];
    grupos.forEach(function(g){
      g.productos.forEach(function(p,idx){
        if(idx===0) return;
        const viejo=p.id; p.id=proximo++;
        cambios.push({nombre:p.nombre, idViejo:viejo, idNuevo:p.id});
      });
    });
    if(cambios.length) transaction.update(FS_DOC,{productos:prods,'next.p':proximo,_lastModified:nuevoLM});
    return {cambios:cambios, locales:cambios.length?{whole:{productos:prods},sub:{next:{p:proximo}}}:{whole:{},sub:{}}, estadosNuevos:{},
            lastModifiedEscrito:cambios.length?nuevoLM:null, servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
function cerrarRepararIdsProductos(){ const m=document.getElementById('modal-reparar-idprod'); if(m&&m.parentNode) m.parentNode.removeChild(m); }
function abrirRepararIdsProductos(){
  cerrarRepararIdsProductos();
  const grupos=_gruposProductosIdRepetido(db.productos);
  const esc=function(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
  const usos=function(id){ return (db.ventas||[]).filter(function(v){return (v.items||[]).some(function(i){return i.pid===id;});}).length; };
  const filas=grupos.map(function(g){
    const u=usos(g.id);
    return g.productos.map(function(p,idx){
      return '<tr><td style="padding:4px 8px">#'+g.id+'</td><td style="padding:4px 8px">'+esc(p.nombre)+'</td><td style="padding:4px 8px">'+(idx===0?'<b>conserva #'+g.id+'</b> ('+u+' venta'+(u===1?'':'s')+' con este número)':'recibe un número nuevo')+'</td></tr>';
    }).join('');
  }).join('');
  const d=document.createElement('div');
  d.id='modal-reparar-idprod';
  d.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px';
  d.innerHTML='<div style="background:var(--bg,#fff);color:var(--text,#222);border-radius:12px;max-width:760px;width:100%;max-height:90vh;display:flex;flex-direction:column;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.4)">'
    +'<h3 style="margin:0 0 8px">🔧 Reparar productos con número repetido</h3>'
    +(grupos.length
      ? '<p style="margin:0 0 10px;font-size:13px">Estos productos comparten el mismo número interno, y por eso al elegir uno el sistema carga el otro. En cada grupo, el <b>primero</b> conserva el número (es el que el sistema ya encontraba siempre, así que mantiene su historial de ventas y listas). Los demás reciben un número nuevo. No cambia nombres, precios, stock ni ventas.</p>'
        +'<div style="overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:8px;margin-bottom:10px"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left"><th style="padding:6px 8px">N°</th><th style="padding:6px 8px">Producto</th><th style="padding:6px 8px">Qué pasa</th></tr></thead><tbody>'+filas+'</tbody></table></div>'
      : '<p style="margin:0 0 12px">No hay productos con número repetido. Todo en orden 🎉</p>')
    +'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="btn-ridp-cancelar">'+(grupos.length?'Cancelar':'Cerrar')+'</button>'
    +(grupos.length?'<button class="btn btn-primary" id="btn-ridp-confirmar">Reparar</button>':'')+'</div></div>';
  document.body.appendChild(d);
  document.getElementById('btn-ridp-cancelar').onclick=cerrarRepararIdsProductos;
  const bc=document.getElementById('btn-ridp-confirmar');
  if(bc) bc.onclick=function(){ confirmarRepararIdsProductos(bc); };
}
async function confirmarRepararIdsProductos(btn){
  if(_ccOperacionEnCurso) return;
  const textoBtn=btn.textContent; btn.disabled=true; btn.textContent='Reparando...';
  let out;
  try{
    out=await correrOperacionCCSegura(function(){ return repararProductosIdRepetidoAtomico(Date.now()); },
      function(real){ return _gruposProductosIdRepetido(real.productos).length===0; },
      'reparar los productos');
  }finally{ btn.disabled=false; btn.textContent=textoBtn; }
  if(!out.ok) return;
  cerrarRepararIdsProductos();
  try{ if(typeof renderStock==='function') renderStock(); }catch(e){}
  const n=out.r?out.r.cambios.length:null;
  toast(n===null?'✅ Productos reparados':(n?'✅ '+n+' productos con número nuevo':'No había nada para reparar'));
}
async function crearClienteAtomico(datos, deudaInicial, nuevoLastModified){
  return await firestore.runTransaction(async function(transaction){
    const dP = await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const d = dP.data();
    const clientesServ = Array.isArray(d.clientes) ? d.clientes : [];
    const nextServ = d.next || {};
    const clienteId = Math.max(nextServ.c||1, _maxIdLista(clientesServ)+1);
    const cliente = Object.assign({id:clienteId}, datos);
    const upd = {clientes: clientesServ.concat([cliente]), _lastModified: nuevoLastModified};
    upd['next.c'] = clienteId+1;
    let deuda = null;
    if(deudaInicial>0){
      const ccServ = Array.isArray(d.cuentaCorriente) ? d.cuentaCorriente : [];
      const ccId = Math.max(nextServ.cc||1, _maxIdLista(ccServ)+1);
      deuda = {id:ccId, clienteId:clienteId, ventaId:null, fecha:isoHoy(), monto:deudaInicial, pagado:0, estado:'pendiente',
               obs:'Saldo anterior al '+new Date().toLocaleDateString('es-AR')};
      upd.cuentaCorriente = ccServ.concat([deuda]);
      upd['next.cc'] = ccId+1;
    }
    transaction.update(FS_DOC, upd);
    return {cliente:cliente, deuda:deuda, lastModifiedEscrito:nuevoLastModified,
            servidorEstabaAlDia: ((d._lastModified||0) <= (db._lastModified||0))};
  });
}
// Refleja en esta computadora lo que YA está confirmado en la nube.
function reflejarAltaClienteLocal(r){
  if(!db.clientes.some(function(x){ return x.id===r.cliente.id; })) db.clientes.push(r.cliente);
  if(!db.next) db.next={};
  db.next.c = Math.max(db.next.c||1, r.cliente.id+1);
  if(r.deuda){
    if(!db.cuentaCorriente.some(function(x){ return x.id===r.deuda.id; })) db.cuentaCorriente.push(r.deuda);
    db.next.cc = Math.max(db.next.cc||1, r.deuda.id+1);
  }
  if(r.servidorEstabaAlDia && r.lastModifiedEscrito) db._lastModified = r.lastModifiedEscrito;
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
  // Lo que el oyente en vivo dejó "pendiente" mientras el formulario estaba abierto es anterior a esta alta.
  if(typeof _pendientesSyncPorCampo!=='undefined'){ delete _pendientesSyncPorCampo.clientes; if(r.deuda) delete _pendientesSyncPorCampo.cuentaCorriente; }
}
async function guardarCliente(){
  if(_clienteAltaEnCurso) return; // doble clic: la primera operación sigue en curso
  const nombre=document.getElementById('c-nombre').value.trim();
  if(!nombre){alert('Por favor ingresá un nombre.');return;}
  const listaIdVal=document.getElementById('c-lista-precios').value;
  const datos={nombre,tel:document.getElementById('c-tel').value,email:document.getElementById('c-email').value,cuit:document.getElementById('c-cuit').value,canal:document.getElementById('c-canal').value,dir:document.getElementById('c-dir').value,obs:document.getElementById('c-obs').value,listaId:listaIdVal?+listaIdVal:null};
  const deudaInicial=+document.getElementById('c-deuda-inicial').value||0;
  const btn=document.querySelector('#modal-cliente button[onclick="guardarCliente()"]');
  _clienteAltaEnCurso=true;
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  const idsAntes=new Set(db.clientes.map(function(x){return x.id;}));
  let resultado=null;
  try{
    resultado = await crearClienteAtomico(datos, deudaInicial, Date.now());
  }catch(e){
    console.error('No se pudo guardar el cliente nuevo:', e);
    const certeza = clasificarErrorBatch(e);
    if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
      alert('NO se guardó el cliente (revisá tu conexión a internet). No quedó nada a medias: el formulario sigue abierto para que vuelvas a intentar.');
    } else {
      // Incierto: se consulta la nube para saber si el cliente llegó a guardarse.
      let real=null;
      try{
        const dP=await FS_DOC.get();
        if(dP.exists){
          const d=dP.data();
          const cs=(d.clientes||[]).filter(function(x){
            return !idsAntes.has(x.id) && x.nombre===datos.nombre && (x.tel||'')===datos.tel && (x.email||'')===datos.email && (x.cuit||'')===datos.cuit &&
                   (x.canal||'')===datos.canal && (x.dir||'')===datos.dir && (x.obs||'')===datos.obs && (x.listaId||null)===(datos.listaId||null);
          });
          if(cs.length){
            const cl=cs[cs.length-1];
            const dd=deudaInicial>0 ? ((d.cuentaCorriente||[]).filter(function(x){ return x.clienteId===cl.id && x.ventaId===null && x.monto===deudaInicial; })[0]||null) : null;
            real={cliente:cl, deuda:dd};
          } else real={noEsta:true};
        }
      }catch(e2){ real=null; }
      if(real && real.cliente){
        resultado={cliente:real.cliente, deuda:real.deuda, lastModifiedEscrito:null, servidorEstabaAlDia:false};
      } else if(real && real.noEsta){
        alert('NO se guardó el cliente: la conexión falló y se verificó en la nube que no llegó nada. El formulario sigue abierto para que vuelvas a intentar.');
      } else {
        alert('No se pudo confirmar si el cliente llegó a la nube (se perdió la conexión y no se pudo verificar). Esta computadora no cambió nada. Cerrá el formulario, recargá la página (F5) y fijate si el cliente aparece en la lista antes de volver a cargarlo.');
      }
    }
  }finally{
    _clienteAltaEnCurso=false;
    if(btn){ btn.disabled=false; btn.textContent='Guardar'; }
  }
  if(!resultado) return; // el formulario queda abierto, sin cambios locales
  reflejarAltaClienteLocal(resultado);
  const clienteId=resultado.cliente.id;
  cerrarModal('modal-cliente');renderClientes();
  // Si el alta se inició desde Nueva Venta, seleccionamos el cliente recién creado en la venta que sigue abierta atrás, con la misma lógica que si lo hubi… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  if(clienteOrigenVenta){
    clienteOrigenVenta=false;
    seleccionarClienteVentaPorId(clienteId);
    toast('Cliente creado y seleccionado en la venta');
  } else {
    toast('Cliente guardado');
  }
}
// (v028: se eliminaron acá las funciones de "precio especial individual"
// del cliente — renderPreciosEspLista, buscarProdPrecioEsp,
// seleccionarProdPrecioEsp, agregarPrecioEsp, eliminarPrecioEsp. Ese
// mecanismo se reemplazó por completo por las listas de precios asignadas.
// Los datos viejos en cliente.preciosEsp, si existían, quedan en el db sin
// usarse — no se borran ni se leen en ningún lado.)
function fechaARFicha(iso){
  if(!iso) return '—';
  const partes=String(iso).split('-');
  if(partes.length!==3) return iso;
  const [y,m,d]=partes;
  return `${d.padStart(2,'0')}/${m.padStart(2,'0')}/${y}`;
}
function verComprobanteVentaApilado(id){
  const mc=document.getElementById('modal-comprobante-venta');
  if(mc) mc.style.zIndex='300';
  verComprobanteVenta(id);
}
function verCliente(id){
  const c=db.clientes.find(x=>x.id===id);if(!c)return;
  const compras=db.ventas.filter(v=>v.clienteId===id&&v.estado!=='anulada');
  const totalVentas=compras.reduce((a,v)=>a+v.total,0);
  const cobradasCompletas=compras.filter(v=>v.estado==='cobrada').reduce((a,v)=>a+v.total,0);
  // Mismo criterio que calcSaldoCliente()/listaDeudasPendientesReales(): lo "cobrado" de una venta pendiente es la suma de sus pagos REALES en db.pagosCC… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  const parcialesCobrado=compras.filter(v=>v.estado==='pendiente').reduce((a,v)=>{
    const cc=(db.cuentaCorriente||[]).find(d=>d.ventaId===v.id);
    const pagado=(db.pagosCC||[]).filter(p=>p.ventaId===v.id||(cc&&p.deudaId===cc.id)).reduce((s,p)=>s+p.monto,0);
    return a+pagado;
  },0);
  const totalCobrado=cobradasCompletas+parcialesCobrado;
  const saldo=calcSaldoCliente(id);
  document.getElementById('ver-cliente-body').innerHTML=`
  <div style="font-size:13px">
    <!-- Métricas -->
    <div class="grid2" style="margin-bottom:16px;gap:12px">
      <div class="metric" style="--metric-color:var(--envios);cursor:pointer" onclick="activarTabCliente('ventas',${id})" title="Ver el detalle de las ventas">
        <div class="lbl">Total de ventas</div>
        <div class="val" style="color:var(--envios)">${fmt(totalVentas)}</div>
        <div class="sub">${compras.length} ventas registradas</div>
      </div>
      <div class="metric" style="--metric-color:var(--deuda)">
        <div class="lbl">Balance de deuda</div>
        <div class="val" style="color:${saldo>0?'var(--deuda)':'var(--local)'}">${fmt(saldo)}</div>
        <div class="sub">${saldo>0?'Debe':'Sin deuda pendiente'}</div>
      </div>
    </div>
    <!-- Datos + botón pago -->
    <div style="background:var(--bg);border-radius:var(--radius-lg);padding:14px 16px;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px">
        <div>
          <div style="font-weight:700;font-size:15px;margin-bottom:8px">${c.nombre}</div>
          <div style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--text2)">
            ${c.tel?`<span>📱 ${c.tel}</span>`:''}
            ${c.email?`<span>✉️ ${c.email}</span>`:''}
            ${c.dir?`<span>📍 ${c.dir}</span>`:''}
            ${c.cuit?`<span>🪪 ${c.cuit}</span>`:''}
          </div>
        </div>
        <div style="text-align:right;font-size:12px;color:var(--text2);display:flex;flex-direction:column;gap:4px">
          <span style="cursor:pointer" onclick="activarTabCliente('ventas',${id})" title="Ver el detalle de las ventas">Total ventas: <strong>${fmt(totalVentas)}</strong></span>
          <span>Cobrado: <strong>${fmt(totalCobrado)}</strong></span>
          <span>Deuda: <strong style="color:var(--deuda)">${fmt(saldo)}</strong></span>
          <span>Saldo a favor: <strong>${fmt(0)}</strong></span>
        </div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">${saldo>0?`<button class="btn btn-primary" onclick="abrirPagoDesdeCliente(${id})">💳 Registrar pago de deuda</button>`:''}<button class="btn" onclick="abrirSaldoAnterior(${id})" title="Lo que te debía de antes de usar el sistema (no es una venta)">+ Saldo anterior</button></div>
    </div>
    <!-- Pestañas -->
    <div class="tabs" id="tabs-cliente" style="margin-bottom:12px">
      <button class="tab active" onclick="setTabCliente('historial',this,${id})">📋 Historial</button>
      <button class="tab" onclick="setTabCliente('ventas',this,${id})">🛒 Ventas</button>
      <button class="tab" onclick="setTabCliente('pagos',this,${id})">💳 Pagos</button>
      <button class="tab" onclick="setTabCliente('precios',this,${id})">💲 Precios</button>
    </div>
    <div id="tab-cliente-content"></div>
  </div>`;
  renderTabCliente('historial', id);
  abrirModal('modal-ver-cliente');
}

function setTabCliente(tab, btn, id){
  btn.closest('.tabs').querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderTabCliente(tab, id);
}
// Salto directo a una pestaña de la ficha del cliente desde el resumen de arriba (ej (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function activarTabCliente(tab, id){
  const cont=document.getElementById('tabs-cliente');
  if(cont){
    const idx={historial:0,ventas:1,pagos:2,precios:3}[tab];
    const btns=[...cont.querySelectorAll('.tab')];
    btns.forEach(b=>b.classList.remove('active'));
    if(btns[idx]) btns[idx].classList.add('active');
  }
  renderTabCliente(tab, id);
}

function renderTabCliente(tab, id){
  const cont=document.getElementById('tab-cliente-content');
  if(!cont) return;
  const ventas=[...db.ventas.filter(v=>v.clienteId===id&&v.estado!=='anulada')].sort((a,b)=>b.id-a.id);
  const pagos=[...(db.pagosCC||[]).filter(p=>p.clienteId===id)].sort((a,b)=>b.id-a.id);

  if(tab==='ventas'){
    if(!ventas.length){cont.innerHTML='<div class="empty">Sin ventas registradas</div>';return;}
    cont.innerHTML='<div id="vc-lote-bar" style="display:none;align-items:center;gap:10px;justify-content:space-between;background:var(--surface2,#f4f2ec);border:1px solid var(--border);border-radius:10px;padding:8px 12px;margin-bottom:8px;font-size:13px"><span id="vc-lote-txt"></span><button class="btn btn-primary" onclick="abrirPagoLoteVentasCliente('+id+')">💳 Cobrar seleccionadas</button></div><div class="table-wrap"><table><thead><tr><th style="width:28px"><input type="checkbox" id="vc-todas" title="Tildar todas las pendientes" onclick="toggleTodasVentasCliente(this)"></th><th>N°</th><th>Fecha</th><th>Canal</th><th>Total</th><th>Cobrado</th><th>Pendiente</th><th>Medio de pago</th><th>Estado</th><th></th></tr></thead><tbody>'+
      ventas.map(v=>{
        // Cobrado/Pendiente por venta: se recalcula SIEMPRE sumando los pagos reales de db.pagosCC vinculados a esta venta (por ventaId o por deudaId de su fila… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
        const cc=(db.cuentaCorriente||[]).find(x=>x.ventaId===v.id);
        let cobrado, pendiente;
        if(v.estado==='cobrada'){ cobrado=v.total; pendiente=0; }
        else {
          cobrado=(db.pagosCC||[]).filter(p=>p.ventaId===v.id||(cc&&p.deudaId===cc.id)).reduce((s,p)=>s+p.monto,0);
          pendiente=Math.max(0, Math.round((v.total-cobrado)*100)/100);
        }
        const puedeLote = v.estado!=='cobrada' && pendiente>0 && cc && !cc.anulada;
        return `<tr>
          <td>${puedeLote?`<input type="checkbox" class="vc-chk" data-vid="${v.id}" data-pend="${pendiente}" onchange="actualizarBarraLoteVentasCliente()">`:''}</td>
          <td style="font-family:monospace;color:var(--text3);cursor:pointer" onclick="verComprobanteVentaApilado(${v.id})" title="Ver detalle completo de la venta">#${v.id}</td>
          <td>${fechaARFicha(v.fecha)} ${v.hora||''}</td>
          <td><span class="canal-indicator canal-${v.canal}">${v.canal==='local'?'Local':'Envíos'}</span></td>
          <td style="font-family:monospace;font-weight:600">${fmt(v.total)}</td>
          <td style="font-family:monospace;color:var(--green-text)">${fmt(cobrado)}</td>
          <td style="font-family:monospace;color:var(--deuda)">${pendiente>0?fmt(pendiente):'$0'}</td>
          <td style="font-size:12px;color:var(--text2)">${cobrado>0?(v.pago||'—'):'—'}</td>
          <td><span class="badge badge-${v.estado==='cobrada'?'ok':'warn'}" style="cursor:pointer" onclick="abrirPagoVentaCliente(${v.id},${id})" title="Clic para registrar pago">${v.estado}</span></td>
          <td><button class="btn btn-danger" style="font-size:12px;padding:4px 8px" title="Eliminar esta venta" onclick="eliminarVentaDesdeCliente(${v.id},${id})">🗑</button></td>
        </tr>`;
      }).join('')+'</tbody></table></div>';
    return;
  }

  if(tab==='pagos'){
    // Separados en dos conceptos que antes se mostraban mezclados en una sola lista: (a) ventas que se cobraron completas al momento de cerrarse — nunca gen… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
    const ventasCobradasAlMomento=ventas.filter(v=>v.estado==='cobrada'&&!pagos.some(p=>p.ventaId===v.id));
    if(!ventasCobradasAlMomento.length && !pagos.length){cont.innerHTML='<div class="empty">Sin pagos registrados</div>';return;}

    let html='';
    if(ventasCobradasAlMomento.length){
      html+=`<p style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin:0 0 8px">🛒 Ventas cobradas al momento</p>
      <div class="table-wrap" style="margin-bottom:18px"><table><thead><tr><th>Fecha</th><th>N°</th><th>Importe</th><th>Medio</th></tr></thead><tbody>`+
      ventasCobradasAlMomento.map(v=>`<tr>
        <td>${fechaARFicha(v.fecha)}</td>
        <td style="font-family:monospace;color:var(--text3);cursor:pointer" onclick="verComprobanteVentaApilado(${v.id})" title="Ver detalle completo de la venta">#${v.id}</td>
        <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${fmt(v.total)}</td>
        <td>${v.pago||'—'}</td>
      </tr>`).join('')+'</tbody></table></div>';
    }

    if(pagos.length){
      // Cobro agrupado: cuando un mismo cobroId aparece en más de una fila
      // de pagosCC (un cobro repartido entre varias deudas del cliente),
      // se marca visualmente para dejar claro que esas filas no son pagos
      // financieros independientes — eliminar cualquiera revierte el
      // cobro completo (ver eliminarPagoCliente).
      // v184: un cobro repartido entre varias deudas se muestra en UNA fila con el total
      // que pagó el cliente, y abajo el detalle de cómo se repartió (solo es la vista).
      const grupos=[]; const porCobro={};
      pagos.forEach(p=>{
        if(p.cobroId){
          if(!porCobro[p.cobroId]){ porCobro[p.cobroId]={p:p, filas:[]}; grupos.push(porCobro[p.cobroId]); }
          porCobro[p.cobroId].filas.push(p);
        } else grupos.push({p:p, filas:[p]});
      });
      const _descDeuda=function(f){
        const d=f.deudaId!=null ? (db.cuentaCorriente||[]).find(x=>x.id===f.deudaId) : null;
        const vid=f.ventaId || (d && d.ventaId);
        const v=vid ? (db.ventas||[]).find(x=>x.id===vid) : null;
        const fecha=(v && v.fecha) || (d && d.fecha) || '';
        const fTxt=fecha ? ' · '+fechaARFicha(fecha).split('/').slice(0,2).join('/') : '';
        if(vid) return `<span style="cursor:pointer;text-decoration:underline dotted" onclick="verComprobanteVentaApilado(${vid})" title="Ver la venta">Venta #${vid}</span>${fTxt}`;
        if(d && d.concepto) return String(d.concepto).replace(/</g,'&lt;')+fTxt;
        return 'Deuda'+fTxt;
      };
      html+=`<p style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin:0 0 8px">💳 Pagos de deuda registrados</p>
      <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Importe</th><th>Método</th><th>Lugar</th><th>Obs.</th><th></th></tr></thead><tbody>`+
      grupos.map(g=>{
        const p=g.p; const esGrupo=g.filas.length>1;
        const total=Math.round(g.filas.reduce((a,f)=>a+(+f.monto||0),0)*100)/100;
        const badgeGrupo = esGrupo ? ' <span class="badge badge-ok" style="font-size:10px" title="Un solo pago que se repartió entre varias deudas. Eliminarlo revierte el pago completo.">pagó '+g.filas.length+' deudas</span>' : '';
        const detalle = esGrupo ? `<tr class="pago-grupo-detalle"><td style="border-top:none;padding-top:0"></td><td colspan="5" style="border-top:none;padding-top:0">
            <div style="background:var(--bg2);border-radius:8px;padding:6px 10px;font-size:12px;color:var(--text2)">`+
            g.filas.slice().reverse().map(f=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:2px 0"><span>${_descDeuda(f)}</span><span style="font-family:monospace">${fmt(f.monto)}</span></div>`).join('')+
            `</div></td></tr>` : '';
        return `<tr${esGrupo?' class="pago-grupo"':''}>
        <td${esGrupo?' style="border-bottom:none"':''}>${fechaARFicha(p.fecha)}</td>
        <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${fmt(total)}</td>
        <td>${p.medio||'—'}${badgeGrupo}</td>
        <td style="font-size:12px">${p.canal==='fuera_de_caja'?'Fuera de caja':(p.canal==='envios'?'Envíos':(p.canal==='local'?'Local':'—'))}</td>
        <td style="color:var(--text2)">${p.obs||'—'}</td>
        <td style="white-space:nowrap"><button class="btn" style="padding:3px 8px;font-size:11px" title="Editar lugar de cobro, fecha u observaciones" onclick="abrirEditarPagoCliente(${p.id},${id})">✏️</button> <button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="eliminarPagoCliente(${p.id},${id})">✕</button></td>
      </tr>`+detalle;
      }).join('')+'</tbody></table></div>';
    }

    cont.innerHTML=html;
    return;
  }

  if(tab==='precios'){
    const cli=db.clientes.find(x=>x.id===id);
    const listaAsignada=cli.listaId?(db.listasPrecios||[]).find(l=>l.id===cli.listaId):null;
    cont.innerHTML=`
      <div style="margin-bottom:10px;padding:10px 12px;background:var(--bg2);border-radius:var(--radius);font-size:12px;color:var(--text2)">
        📋 Lista de precios asignada: <strong style="color:var(--text1)">${listaAsignada?listaAsignada.nombre:'Ninguna (usa precio general)'}</strong>
        <span style="color:var(--text3)"> — se cambia desde "Editar cliente"</span>
      </div>
      ${listaAsignada
        ? `<div style="margin-bottom:6px;color:var(--text2);font-size:12px">Productos y precios de <strong>${listaAsignada.nombre}</strong> — cuando elijas a <strong>${cli.nombre}</strong> en una venta, va a usar estos precios.</div>${renderTablaListaPrecios(listaAsignada)}`
        : `<div class="empty" style="padding:20px 0">Este cliente no tiene lista asignada — en Venta se usa el precio general del producto.</div>`
      }`;
    return;
  }


  // El Historial mostraba antes UNA FILA POR CADA FILA DE db.pagosCC, aunque varias compartieran el mismo cobroId (un solo pago real repartido entre varia… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  const idsPagoEnVenta=new Set();
  const infoVenta=function(v){
    const cc=(db.cuentaCorriente||[]).find(x=>x.ventaId===v.id);
    if(v.estado==='cobrada'){
      return {estado:'cobrada', cobrado:v.total, cobros:[{fecha:v.fecha, medio:v.pago||''}]};
    }
    const ps=pagos.filter(p=>p.ventaId===v.id||(cc&&p.deudaId===cc.id));
    ps.forEach(p=>idsPagoEnVenta.add(p.id));
    const cobrado=ps.reduce((a,p)=>a+p.monto,0);
    const pend=Math.max(0, Math.round((v.total-cobrado)*100)/100);
    const estado = cobrado>0 && pend<=0.5 ? 'cobrada' : (cobrado>0 ? 'parcial' : 'pendiente');
    const vistos=new Set(); const cobros=[];
    ps.slice().sort((x,y)=>String(x.fecha).localeCompare(String(y.fecha))).forEach(p=>{
      const k=(p.cobroId||('solo_'+p.id))+'|'+p.fecha; if(vistos.has(k)) return; vistos.add(k);
      cobros.push({fecha:p.fecha, medio:p.medio||''});
    });
    return {estado, cobrado, cobros};
  };
  const infoPorVenta={}; ventas.forEach(v=>{ infoPorVenta[v.id]=infoVenta(v); });
  // v188: deudas sueltas (saldo anterior / deuda cargada a mano) se ven como fila propia
  const sueltas=(db.cuentaCorriente||[]).filter(d=>d.clienteId===id && !d.ventaId && !d.anulada).map(d=>{
    const ps=pagos.filter(p=>p.deudaId===d.id); ps.forEach(p=>idsPagoEnVenta.add(p.id));
    const cobrado=Math.round(ps.reduce((a,p)=>a+p.monto,0)*100)/100;
    const pend=Math.max(0,Math.round((d.monto-cobrado)*100)/100);
    const vistos=new Set(); const cobros=[];
    ps.slice().sort((x,y)=>String(x.fecha).localeCompare(String(y.fecha))).forEach(p=>{ const k=(p.cobroId||('solo_'+p.id))+'|'+p.fecha; if(vistos.has(k)) return; vistos.add(k); cobros.push({fecha:p.fecha, medio:p.medio||''}); });
    return {fecha:d.fecha||'', hora:'', tipo:'suelta', deuda:d, cobrado, cobros, estado: cobrado>0&&pend<=0.5?'cobrada':(cobrado>0?'parcial':'pendiente')};
  });
  const gruposPago={};
  pagos.forEach(p=>{
    if(idsPagoEnVenta.has(p.id)) return; // ya se ve dentro de su venta
    const clave=p.cobroId||('solo_'+p.id);
    if(!gruposPago[clave]) gruposPago[clave]={cobroId:p.cobroId||null, fecha:p.fecha, hora:p.hora||'', medio:p.medio, aplicaciones:[]};
    gruposPago[clave].aplicaciones.push(p);
  });
  const pagosAgrupados=Object.values(gruposPago).map(g=>({
    fecha:g.fecha, hora:g.hora, tipo:'pago',
    monto:g.aplicaciones.reduce((a,p)=>a+p.monto,0),
    medio:g.medio, cobroId:g.cobroId, cantidadAplicaciones:g.aplicaciones.length,
  }));
  const items=[
    ...ventas.map(v=>({fecha:v.fecha,hora:v.hora||'',tipo:'venta',estado:v.estado,total:v.total,id:v.id})),
    ...pagosAgrupados,
    ...sueltas
  ].sort((a,b)=>{
    const da=new Date(a.fecha.split('/').reverse().join('-')+(a.hora?' '+a.hora:''));
    const db2=new Date(b.fecha.split('/').reverse().join('-')+(b.hora?' '+b.hora:''));
    return db2-da;
  });
  if(!items.length){cont.innerHTML='<div class="empty">Sin movimientos</div>';return;}
  cont.innerHTML='<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Estado</th><th>Total</th><th>Cobrado</th><th>Cobro (fecha · método)</th></tr></thead><tbody>'+
    items.map(it=>{
      if(it.tipo==='suelta'){
        const d=it.deuda; const esSA=esSaldoAnterior(d);
        const nota=String(d.obs||d.concepto||'').replace(/^Saldo anterior( al [0-9\/]+)?( - )?/,'').replace(/</g,'&lt;');
        const cobrosHTML=it.cobros.length?it.cobros.map(c=>fechaARFicha(c.fecha)+(c.medio?' · '+c.medio:'')).join('<br>'):'';
        return `<tr class="fila-saldo-anterior">
          <td>${fechaARFicha(it.fecha)}</td>
          <td><b>📌 ${esSA?'Saldo anterior':String(d.concepto||'Deuda').replace(/</g,'&lt;')}</b>${esSA?`<div style="font-size:11px;color:#8a5a00">${nota||'lo que debía antes del sistema'}</div>`:''}</td>
          <td><span class="badge badge-${it.estado==='cobrada'?'ok':'warn'}">${it.estado}</span></td>
          <td style="font-family:monospace;font-weight:600">${fmt(d.monto)}</td>
          <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${it.cobrado>0?fmt(it.cobrado):'—'}</td>
          <td style="font-size:12px">${cobrosHTML}${cobrosHTML?'<br>':''}<button class="btn" style="padding:2px 7px;font-size:11px" title="Corregir monto, fecha o nota" onclick="abrirSaldoAnterior(${id},${d.id})">✏️</button> <button class="btn btn-danger" style="padding:2px 7px;font-size:11px" title="Borrar" onclick="borrarSaldoAnterior(${id},${d.id})">✕</button></td>
        </tr>`;
      }
      if(it.tipo==='venta'){
        const inf=infoPorVenta[it.id];
        const txtEstado=inf.estado==='cobrada'?'cobrada':(inf.estado==='parcial'?'parcial':'pendiente');
        const cobrosHTML=inf.cobros.length
          ? inf.cobros.map(c=>fechaARFicha(c.fecha)+(c.medio?' · '+c.medio:'')).join('<br>')
          : '—';
        return `<tr>
          <td>${fechaARFicha(it.fecha)} ${it.hora}</td>
          <td><span class="badge badge-info">Venta #${it.id}</span></td>
          <td><span class="badge badge-${inf.estado==='cobrada'?'ok':'warn'}">${txtEstado}</span></td>
          <td style="font-family:monospace;font-weight:600">${fmt(it.total)}</td>
          <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${inf.cobrado>0?fmt(inf.cobrado):'—'}</td>
          <td style="font-size:12px">${cobrosHTML}</td>
        </tr>`;
      } else {
        const botonDetalle = it.cantidadAplicaciones>1
          ? ` <button class="btn" style="padding:2px 8px;font-size:11px" onclick="abrirDetallePagoCliente('${it.cobroId}')">Ver detalle</button>`
          : '';
        return `<tr>
          <td>${fechaARFicha(it.fecha)}</td>
          <td><span class="badge badge-ok">Pago</span></td>
          <td>—</td><td>—</td>
          <td style="font-family:monospace;font-weight:600;color:var(--green-text)">${fmt(it.monto)}</td>
          <td style="font-size:12px">${fechaARFicha(it.fecha)}${it.medio?' · '+it.medio:''}${botonDetalle}</td>
        </tr>`;
      }
    }).join('')+'</tbody></table></div>';
}

// Abre el modal con el detalle de cómo se repartió un pago (un cobroId) entre las deudas/ventas del cliente (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function abrirDetallePagoCliente(cobroId){
  const aplicaciones=(db.pagosCC||[]).filter(p=>p.cobroId===cobroId);
  if(!aplicaciones.length){ toast('No se encontró el detalle de este pago.'); return; }
  const total=aplicaciones.reduce((a,p)=>a+p.monto,0);
  const fecha=aplicaciones[0].fecha;
  const medio=aplicaciones[0].medio;
  const filas=aplicaciones.map(p=>{
    const cc=(db.cuentaCorriente||[]).find(d=>d.id===p.deudaId);
    const etiqueta=cc?(cc.concepto||cc.obs||'Deuda #'+p.deudaId):'Deuda #'+p.deudaId;
    return `<tr><td style="padding:5px 0">${etiqueta}</td><td style="padding:5px 0;text-align:right;font-family:monospace">${fmt(p.monto)}</td></tr>`;
  }).join('');
  document.getElementById('detalle-pago-body').innerHTML = `
    <div style="padding:4px 2px 14px">
      <div style="font-size:13px;color:var(--text2);margin-bottom:2px">Pago del ${fechaARFicha(fecha)} — <strong style="color:var(--text1)">${fmt(total)}</strong></div>
      <div style="font-size:12px;color:var(--text3);margin-bottom:14px">Método: ${medio||'—'}</div>
      <div style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);margin-bottom:4px">Aplicado a</div>
      <table style="width:100%;font-size:13px;border-collapse:collapse"><tbody>${filas}</tbody></table>
    </div>`;
  abrirModal('modal-detalle-pago');
}

function miniModalPago(ventaId){
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v) return;
  const cli=v.clienteId?db.clientes.find(c=>c.id===v.clienteId):null;
  // Etapa 2 (v008): el monto sugerido/máximo es el SALDO PENDIENTE real
  // (según la deuda de cta. cte., que ya no se reescribe), no siempre
  // el total original — así el widget queda correcto también en el
  // segundo pago parcial de una misma venta.
  const cc=(db.cuentaCorriente||[]).find(x=>x.ventaId===ventaId);
  const pendiente = cc ? Math.round((cc.monto-cc.pagado)*100)/100 : v.total;
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:500;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(2px)';
  overlay.innerHTML=`
    <div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:380px;max-width:95vw;border:1px solid var(--border);box-shadow:0 20px 60px rgba(0,0,0,.18)">
      <div style="font-size:15px;font-weight:600;margin-bottom:6px">💳 Registrar cobro</div>
      <div style="font-size:12px;color:var(--text2);margin-bottom:16px">${cli?cli.nombre:'Consumidor final'} — ${pendiente<v.total?'Saldo pendiente: <strong>'+fmt(pendiente)+'</strong> (total '+fmt(v.total)+')':'Total: <strong>'+fmt(v.total)+'</strong>'}</div>
      <div class="form-group" style="margin-bottom:12px">
        <label>Monto a cobrar</label>
        <input type="number" id="mini-pago-monto" value="${pendiente}" min="0" max="${pendiente}" style="width:100%;padding:8px 12px;border:1px solid var(--border2);border-radius:var(--radius);background:var(--bg2);color:var(--text1);font-size:14px;font-weight:600" oninput="actualizarRestoMiniPago(${pendiente})">
        <div id="mini-pago-resto" style="font-size:12px;color:var(--text3);margin-top:4px"></div>
      </div>
      <div class="form-group" style="margin-bottom:12px">
        <label>Forma de pago</label>
        <select id="mini-pago-medio" style="width:100%">
          <option value="">Seleccioná...</option>
          ${opcionesMedioVentaClienteHTML()}
        </select>
      </div>
      <div class="form-group" style="margin-bottom:12px">
        <label>¿Dónde se cobra?</label>
        <select id="mini-pago-canal" style="width:100%">
          <option value="local" ${v.canal!=='envios'?'selected':''}>🏪 Local (en el mostrador)</option>
          <option value="envios" ${v.canal==='envios'?'selected':''}>🚚 Envíos</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;justify-content:space-between;margin-top:16px">
        <button class="btn btn-danger" style="font-size:12px" onclick="this.closest('div[style*=fixed]').remove()">Cancelar</button>
        <button class="btn btn-danger" style="font-size:12px" onclick="eliminarVentaPendiente(${ventaId},this)">🗑 Eliminar</button>
        <button class="btn btn-primary" onclick="confirmarMiniPago(${ventaId},this)">✓ Confirmar</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click',function(e){if(e.target===overlay)overlay.remove();});
}
function actualizarRestoMiniPago(total){
  const monto=+document.getElementById('mini-pago-monto').value||0;
  const resto=total-monto;
  const div=document.getElementById('mini-pago-resto');
  if(!div) return;
  if(resto>0){
    div.innerHTML='<span style="color:var(--deuda)">⚠️ Queda debiendo: <strong>'+fmt(resto)+'</strong> — va a cuenta corriente</span>';
  } else if(monto>total){
    div.innerHTML='<span style="color:var(--danger)">El monto no puede superar el total de la venta</span>';
  } else {
    div.innerHTML='<span style="color:var(--ok)">✓ Pago completo</span>';
  }
}
// Etapa 2 (v008) — corregida: NUNCA reescribe cc.monto (el monto de
// la deuda es siempre el total original de la venta, sincronizado
// por sincronizarCuentaCorrienteVenta). Cada pago se registra en
// db.pagosCC, y cc.pagado se recalcula SUMANDO esos registros reales
// — no incrementando a ciegas — el mismo criterio robusto que ya
// usan guardarPago() y eliminarPagoCliente(), así que admite
// cualquier cantidad de pagos parciales sucesivos (desde acá o desde
// Cuenta Corriente, indistinto) sin perder sincronía.
function confirmarMiniPago(ventaId, btn){
  const medioRaw=document.getElementById('mini-pago-medio').value; // "formaPagoId|cuentaId"
  if(!medioRaw){alert('Seleccioná la forma de pago.');return;}
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v) return;
  // Punto 2: el canal del COBRO puede no ser el mismo que el canal de la venta original (ej (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  const canalSelEl=document.getElementById('mini-pago-canal');
  const canalCobro=canalSelEl?canalSelEl.value:(v.canal||'local');
  const cc=(db.cuentaCorriente||[]).find(x=>x.ventaId===ventaId);
  const pendienteActual = cc ? Math.round((cc.monto-cc.pagado)*100)/100 : v.total;
  const montoCobrado=+document.getElementById('mini-pago-monto').value||pendienteActual;
  if(montoCobrado>pendienteActual+0.01){alert('El monto no puede superar lo pendiente de esta venta ('+fmt(pendienteActual)+').');return;}
  if(montoCobrado<=0){alert('El monto debe ser mayor a cero.');return;}
  const partes=medioRaw.split('|');
  let medio='', msgFinal='';

  const ok=ejecutarConReversionSiFalla(function(){
    const pagoCobro=construirPagosDesdeSeleccionVenta([{formaPagoId:partes[0], cuentaId:partes[1]||null, monto:montoCobrado}], canalCobro)[0];
    medio=medioLegacyDesdePago(pagoCobro);
    v.pago=medio;
    v.montoCobrado=montoCobrado;
    aplicarPagosVenta([pagoCobro]);
    const cobroId=crearRegistroCobroCC(pagoCobro);
    if(!db.pagosCC) db.pagosCC=[];
    if(!db.next.pcc) db.next.pcc=1;
    db.pagosCC.push({
      id:db.next.pcc++, cobroId, clienteId:v.clienteId, ventaId:ventaId,
      fecha:isoHoy(), hora:hora(), monto:montoCobrado, medio:medio,
      canal:canalCobro, obs:'Pago venta #'+ventaId
    });
    let saldaCompleto;
    if(cc){
      const totalPagado = db.pagosCC.filter(p=>p.ventaId===ventaId).reduce((a,p)=>a+p.monto,0);
      cc.pagado = Math.min(Math.round(totalPagado*100)/100, cc.monto);
      cc.estado = cc.pagado>=cc.monto ? 'pagado' : (cc.pagado>0?'parcial':'pendiente');
      if(cc.estado==='pagado') cc.fechaPago=isoHoy();
      saldaCompleto = cc.estado==='pagado';
    } else {
      // Venta pendiente sin cliente (solo posible en datos legacy
      // previos a la validación de la Etapa 1): no hay deuda que
      // sincronizar, se decide únicamente por el total de la venta.
      saldaCompleto = montoCobrado>=v.total-0.01;
    }
    if(saldaCompleto){
      v.estado='cobrada';
      msgFinal='✅ Venta cobrada — '+medio;
    } else {
      v.estado='pendiente';
      const restoNuevo = cc ? Math.round((cc.monto-cc.pagado)*100)/100 : Math.round((v.total-montoCobrado)*100)/100;
      msgFinal='💰 Cobrado '+fmt(montoCobrado)+' — quedan '+fmt(restoNuevo)+' en cuenta corriente';
    }
  });
  if(!ok) return;
  guardarDB();
  btn.closest('div[style*=fixed]').remove();
  renderVentas();
  toast(msgFinal);
}
// ══════════════════════════════════════════════════════════════════
// FASE 1 (v013) — "Monto recibido" en venta nueva, efectivo simple.
// Aplica el efectivo REALMENTE recibido contra la deuda de cta. cte.
// que sincronizarCuentaCorrienteVenta ya creó para esta venta (llamar
// SIEMPRE después de esa función). Reutiliza exactamente el mismo
// patrón ya probado de confirmarMiniPago(): mueve la caja real con
// el monto recibido (nunca el total), registra el cobro, y recalcula
// el saldo de la deuda sumando los pagos reales — cero lógica nueva
// de cuenta corriente. Todos los importes se manejan redondeados a 2
// decimales para evitar errores de punto flotante, sin perdonar ni
// redondear la diferencia comercial en sí.
function aplicarPagoParcialAlCrearVenta(venta, montoRecibido){
  const monto=Math.round((+montoRecibido||0)*100)/100;
  const pagoCobro=construirPagosDesdeSeleccionVenta([{formaPagoId:'efectivo', cuentaId:null, monto}], venta.canal)[0];
  aplicarPagosVenta([pagoCobro]); // mueve a la caja real SOLO el efectivo recibido
  const cobroId=crearRegistroCobroCC(pagoCobro);
  if(!db.pagosCC) db.pagosCC=[];
  if(!db.next.pcc) db.next.pcc=1;
  db.pagosCC.push({
    id:db.next.pcc++, cobroId, clienteId:venta.clienteId, ventaId:venta.id,
    fecha:venta.fecha, hora:venta.hora, monto, medio:'Efectivo',
    canal:venta.canal||'local', obs:'Pago parcial al confirmar la venta #'+venta.id
  });
  const cc=(db.cuentaCorriente||[]).find(d=>d.ventaId===venta.id);
  if(cc){
    const totalPagado=db.pagosCC.filter(p=>p.ventaId===venta.id).reduce((a,p)=>a+p.monto,0);
    cc.pagado=Math.min(Math.round(totalPagado*100)/100, cc.monto);
    cc.estado=cc.pagado>=cc.monto ? 'pagado' : (cc.pagado>0?'parcial':'pendiente');
  }
}
// Se agrega acá el mismo borrado seguro del remito que ya tiene anularVenta() (si esta venta tiene un remito viviendo en remitosNuevos) (historial no publicado: 10-clientes-y-cuenta-corriente.md)
async function eliminarVentaPendiente(ventaId, btn){
  const v=db.ventas.find(x=>x.id===ventaId);
  if(!v){ toast('Esa venta ya no existe.'); return; }
  if(!confirm('¿Eliminar esta venta pendiente?')) return;
  if(!verificarAnulacionSaldoAFavor(ventaId)) return; // v6

  // Antes, esta función solo protegía el remito (línea de abajo) y nunca el documento de la VENTA en ventasNuevas — ese era el agujero real (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  const anul = await anularVentaSegura(ventaId, 'Venta #'+ventaId+' eliminada (pendiente)');
  if(!anul.ok) return;
  btn.closest('div[style*=fixed]').remove();
  renderVentas();
  toast('Venta eliminada');
}

// Eliminar una venta directo desde la ficha del cliente (pestaña Ventas) (historial no publicado: 10-clientes-y-cuenta-corriente.md)
var _eliminandoVentaCliente=false;
async function eliminarVentaDesdeCliente(ventaId, clienteId){
  if(_eliminandoVentaCliente) return;
  var v=db.ventas.find(function(x){return x.id===ventaId;});
  if(!v){ toast('Esa venta ya no existe.'); return; }
  if(!confirm('¿Eliminar la venta #'+ventaId+' del '+fechaARFicha(v.fecha)+' por '+fmt(v.total)+'?\n\nSe deshacen su stock, cobros y deuda. No se puede deshacer.')) return;
  if(!verificarAnulacionSaldoAFavor(ventaId)) return;
  _eliminandoVentaCliente=true;
  try{
    var anul=await anularVentaSegura(ventaId,'Venta #'+ventaId+' eliminada desde la ficha del cliente');
    if(!anul.ok) return;
    try{ verCliente(clienteId); activarTabCliente('ventas',clienteId); }catch(e){ console.warn(e); }
    try{ renderVentas(); }catch(e){}
    try{ updateInicio(); }catch(e){}
    if(typeof renderEnvios==='function' && document.getElementById('s-envios')) { try{ renderEnvios(); }catch(e){} }
    if(typeof renderPanelCaja==='function') { try{ renderPanelCaja('local'); }catch(e){} }
    try{ renderClientes(); }catch(e){}
    toast('Venta eliminada');
  } finally { _eliminandoVentaCliente=false; }
}
// Cobrar VARIAS ventas de un cliente de una sola vez (tildando en la solapa Ventas de la ficha)… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function actualizarBarraLoteVentasCliente(){
  var chks=Array.prototype.slice.call(document.querySelectorAll('.vc-chk'));
  var marc=chks.filter(function(c){return c.checked;});
  var bar=document.getElementById('vc-lote-bar'); if(!bar) return;
  var total=marc.reduce(function(a,c){return a+(+c.getAttribute('data-pend')||0);},0);
  bar.style.display=marc.length?'flex':'none';
  var t=document.getElementById('vc-lote-txt'); if(t) t.innerHTML='<b>'+marc.length+'</b> venta'+(marc.length===1?'':'s')+' tildada'+(marc.length===1?'':'s')+' — total a cobrar <b>'+fmt(total)+'</b>';
  var todas=document.getElementById('vc-todas'); if(todas) todas.checked = chks.length>0 && marc.length===chks.length;
}
function toggleTodasVentasCliente(el){
  Array.prototype.slice.call(document.querySelectorAll('.vc-chk')).forEach(function(c){c.checked=el.checked;});
  actualizarBarraLoteVentasCliente();
}
function abrirPagoLoteVentasCliente(clienteId){
  var ids=Array.prototype.slice.call(document.querySelectorAll('.vc-chk')).filter(function(c){return c.checked;}).map(function(c){return Number(c.getAttribute('data-vid'));});
  if(!ids.length){ toast('Tildá al menos una venta'); return; }
  var items=[];
  ids.forEach(function(vid){
    var v=(db.ventas||[]).find(function(x){return x.id===vid;});
    var cc=(db.cuentaCorriente||[]).find(function(d){return d.ventaId===vid&&!d.anulada;});
    if(!v||!cc) return;
    var pend=pendienteRealDeCuenta(cc); if(pend>0) items.push({v:v,cc:cc,pend:pend});
  });
  if(!items.length){ toast('Las ventas tildadas ya no tienen deuda pendiente'); return; }
  items.sort(function(a,b){return String(a.cc.fecha||'').localeCompare(String(b.cc.fecha||''))||a.cc.id-b.cc.id;});
  var total=Math.round(items.reduce(function(a,x){return a+x.pend;},0)*100)/100;
  var nEnv=items.filter(function(x){return x.v.canal==='envios';}).length;
  var canalDef = nEnv*2>=items.length ? 'envios' : 'local';
  var cn=db.clientes.find(function(c){return c.id===clienteId;});
  var overlay=document.createElement('div');
  overlay.id='modal-pago-lote';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:400;display:flex;align-items:center;justify-content:center;padding:16px';
  overlay.innerHTML='<div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:400px;max-width:100%;max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.2);border:1px solid var(--border)">'
    +'<h3 style="font-size:15px;font-weight:600;margin-bottom:10px">Cobrar '+items.length+' venta'+(items.length===1?'':'s')+(cn?' — '+cn.nombre:'')+'</h3>'
    +'<div style="font-size:12.5px;color:var(--text2);margin-bottom:10px;line-height:1.6">'+items.map(function(x){return '#'+x.v.id+' · '+fmt(x.pend);}).join(' &nbsp;|&nbsp; ')+'</div>'
    +'<div style="margin-bottom:12px;font-size:13px;color:var(--text2)">Total a cobrar: <strong style="color:var(--deuda)">'+fmt(total)+'</strong></div>'
    +'<div class="form-group" style="margin-bottom:12px"><label>Monto</label><input type="number" id="pago-lote-monto" value="'+total+'" style="width:100%"></div>'
    +'<div class="form-group" style="margin-bottom:12px"><label>Método de pago</label><select id="pago-lote-medio" style="width:100%">'+opcionesMedioVentaClienteHTML()+'</select></div>'
    +'<div class="form-group" style="margin-bottom:12px"><label>Lugar de cobro</label><select id="pago-lote-canal" style="width:100%"><option value="local"'+(canalDef==='local'?' selected':'')+'>Local</option><option value="envios"'+(canalDef==='envios'?' selected':'')+'>Envíos</option></select></div>'
    +'<div class="form-group" style="margin-bottom:16px"><label style="display:flex;gap:8px;align-items:flex-start;font-weight:500;cursor:pointer"><input type="checkbox" id="pago-lote-solo-marcar" style="margin-top:3px" checked><span>Solo marcar como pagado <span style="font-weight:400;color:var(--text3)">(no pasa por la caja ni mueve cuentas)</span></span></label></div>'
    +'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="pago-lote-cancel">Cancelar</button><button class="btn btn-primary" id="pago-lote-ok">✓ Confirmar pago</button></div></div>';
  document.body.appendChild(overlay);
  var cerrar=function(){ if(overlay.parentNode) overlay.parentNode.removeChild(overlay); };
  document.getElementById('pago-lote-cancel').onclick=cerrar;
  overlay.onclick=function(e){ if(e.target===overlay) cerrar(); };
  document.getElementById('pago-lote-ok').onclick=async function(){
    if(_ccOperacionEnCurso) return;
    var monto=parseFloat(document.getElementById('pago-lote-monto').value);
    if(isNaN(monto)||monto<=0){ alert('Ingresá un monto válido'); return; }
    var partes=document.getElementById('pago-lote-medio').value.split('|');
    var canal=document.getElementById('pago-lote-canal').value;
    var solo=!!document.getElementById('pago-lote-solo-marcar').checked && partes[0]!=='pago_directo_tercero';
    var fecha=isoHoy();
    var obs='Pago ventas '+items.map(function(x){return '#'+x.v.id;}).join(', ');
    var idsAntes=new Set((db.pagosCC||[]).map(function(x){return x.id;}));
    var opts={didRaw:'ids:'+items.map(function(x){return x.cc.id;}).join(','), clienteId:clienteId, montoIngresado:monto, tipoPago:partes[0], cuentaOProveedor:partes[1]||'', canalPago:canal, fechaPago:fecha, obsPago:obs, soloMarcar:solo};
    var btn=document.getElementById('pago-lote-ok'); var tx=btn.textContent; btn.disabled=true; btn.textContent='Guardando...';
    var out;
    try{
      out=await correrOperacionCCSegura(function(){ return pagoDeudaClienteAtomico(opts, Date.now()); },
        function(real){ return (real.pagosCC||[]).some(function(x){ return !idsAntes.has(x.id) && x.clienteId===clienteId && x.fecha===fecha && (x.obs||'')===obs && x.monto>0; }); },
        'registrar el pago');
    }finally{ btn.disabled=false; btn.textContent=tx; }
    if(!out.ok) return;
    cerrar();
    try{ renderCC(); updateCCMetrics(); updateInicio(); }catch(e){}
    toast(out.r ? out.r.res.mensaje : 'Pago registrado');
    verCliente(clienteId);
  };
}
function abrirPagoVentaCliente(ventaId, clienteId){
  // Mostrar mini-formulario de pago inline
  var v=db.ventas.find(function(x){return x.id===ventaId;});
  if(!v)return;
  // Calcular lo realmente pagado ya
  var ccPrev=(db.cuentaCorriente||[]).find(function(d){return d.ventaId===ventaId;}); // v152: los pagos nuevos se anotan contra la deuda (deudaId)
  var yaPagado=(db.pagosCC||[]).filter(function(p){return p.ventaId===ventaId||(ccPrev&&p.deudaId===ccPrev.id);}).reduce(function(a,p){return a+p.monto;},0);
  var pendiente=Math.max(0, v.total - yaPagado);
  // Crear overlay simple
  var overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:400;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML=`
    <div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:360px;box-shadow:0 20px 60px rgba(0,0,0,.2);border:1px solid var(--border)">
      <h3 style="font-size:15px;font-weight:600;margin-bottom:16px">Registrar pago — Venta #${ventaId}</h3>
      <div style="margin-bottom:12px;font-size:13px;color:var(--text2)">Total: <strong style="color:var(--text)">${fmt(v.total)}</strong> &nbsp;|&nbsp; Pendiente: <strong style="color:var(--deuda)">${fmt(pendiente||v.total)}</strong></div>
      <div class="form-group" style="margin-bottom:12px">
        <label>Monto</label>
        <input type="number" id="pago-vc-monto" value="${pendiente}" style="width:100%" placeholder="Monto a pagar">
      </div>
      <div class="form-group" style="margin-bottom:16px">
        <label>Método de pago</label>
        <select id="pago-vc-medio" style="width:100%">
          ${opcionesMedioVentaClienteHTML()}
        </select>
      </div>
      <div class="form-group" style="margin-bottom:16px">
        <label style="display:flex;gap:8px;align-items:flex-start;font-weight:500;cursor:pointer">
          <input type="checkbox" id="pago-vc-solo-marcar" style="margin-top:3px" checked><!-- v151: viene tildado de entrada (se puede destildar) -->
          <span>Solo marcar como pagado <span style="font-weight:400;color:var(--text3)">(no pasa por la caja ni mueve cuentas)</span></span>
        </label>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn" id="pago-vc-cancel">Cancelar</button>
        <button class="btn btn-primary" id="pago-vc-ok">✓ Confirmar pago</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById('pago-vc-cancel').onclick=function(){document.body.removeChild(overlay);};
  overlay.onclick=function(e){if(e.target===overlay)document.body.removeChild(overlay);};
  document.getElementById('pago-vc-ok').onclick=async function(){
    var monto=parseFloat(document.getElementById('pago-vc-monto').value);
    if(isNaN(monto)||monto<=0){alert('Ingresá un monto válido');return;}
    var medioRaw=document.getElementById('pago-vc-medio').value; // "formaPagoId|cuentaId"
    var partes=medioRaw.split('|');
    var medio='';
    var soloMarcarVC=!!document.getElementById('pago-vc-solo-marcar').checked && partes[0]!=='pago_directo_tercero'; // v136
    // Si la venta tiene su deuda en cuenta corriente (lo normal), el cobro se guarda por el camino SEGURO (el mismo de "Registrar pago de deuda"): en una so… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
    var ccVC=(db.cuentaCorriente||[]).find(function(d){return d.ventaId===ventaId && !d.anulada;});
    if(ccVC){
      if(_ccOperacionEnCurso) return;
      var btnOk=document.getElementById('pago-vc-ok'); var txtOk=btnOk.textContent; btnOk.disabled=true; btnOk.textContent='Guardando...';
      var obsVC='Pago venta #'+ventaId, fechaVC=isoHoy(), canalVC=v.canal;
      var idsAntesVC=new Set((db.pagosCC||[]).map(function(x){return x.id;}));
      var optsVC={didRaw:String(ccVC.id), clienteId:clienteId, montoIngresado:monto, tipoPago:partes[0], cuentaOProveedor:partes[1]||'', canalPago:canalVC, fechaPago:fechaVC, obsPago:obsVC, soloMarcar:soloMarcarVC};
      var outVC;
      try{
        outVC=await correrOperacionCCSegura(function(){ return pagoDeudaClienteAtomico(optsVC, Date.now()); },
          function(real){ return (real.pagosCC||[]).some(function(x){ return !idsAntesVC.has(x.id) && x.clienteId===clienteId && x.fecha===fechaVC && (x.obs||'')===obsVC && x.monto>0; }); },
          'registrar el pago');
      }finally{ btnOk.disabled=false; btnOk.textContent=txtOk; }
      if(!outVC.ok) return; // el cuadro queda abierto, sin cambios
      if(overlay.parentNode) document.body.removeChild(overlay);
      try{ renderCC(); updateCCMetrics(); updateInicio(); }catch(e){}
      toast(outVC.r ? outVC.r.res.mensaje : 'Pago registrado');
      verCliente(clienteId);
      return;
    }
    var ok=ejecutarConReversionSiFalla(function(){
      var pagoCobro=construirPagosDesdeSeleccionVenta([{formaPagoId:partes[0], cuentaId:partes[1]||null, monto:monto}], v.canal)[0];
      medio=medioLegacyDesdePago(pagoCobro);
      if(soloMarcarVC){ pagoCobro.cuentaId=null; delete pagoCobro.recargo; pagoCobro.comision=null; pagoCobro.soloMarcado=true; } // v136
      if(!db.pagosCC) db.pagosCC=[];
      if(!db.next.pcc) db.next.pcc=1;
      aplicarPagosVenta([pagoCobro]);
      var cobroId=crearRegistroCobroCC(pagoCobro);
      db.pagosCC.push({id:db.next.pcc++,cobroId:cobroId,clienteId:clienteId,ventaId:ventaId,fecha:isoHoy(),monto:monto,medio:medio,canal:(soloMarcarVC?'fuera_de_caja':v.canal),obs:'Pago venta #'+ventaId});
      // Actualizar la deuda en cuenta corriente (sea pago parcial o total)
      var totalPagado=(db.pagosCC.filter(function(p){return p.ventaId===ventaId;}).reduce(function(a,p){return a+p.monto;},0));
      var cc=db.cuentaCorriente.find(function(d){return d.ventaId===ventaId;});
      if(cc){
        cc.pagado = Math.min(totalPagado, cc.monto);
        cc.estado = cc.pagado>=cc.monto ? 'pagado' : 'parcial';
      }
      if(totalPagado>=v.total){
        v.estado='cobrada';
        v.pago=medio;
      }
    });
    if(!ok) return;
    guardarDB();
    document.body.removeChild(overlay);
    toast('Pago registrado');
    verCliente(clienteId);
  };
}

// Un cobro repartido entre varias deudas del cliente (mismo cobroId en
// varias filas de db.pagosCC) es una unidad indivisible: el efecto
// financiero (cuenta propia + deuda de proveedor) es UNO SOLO para todo
// el cobro, así que no se puede eliminar una sola fila sin revertir el
// cobro completo. Esta función detecta el grupo, avisa con un mensaje
// específico si hay más de una fila involucrada, y — si se confirma —
// revierte todo (efecto financiero + TODAS las deudas relacionadas) en
// una única operación atómica vía ejecutarConReversionSiFalla. Para un
// cobro de una sola fila, el comportamiento es el de siempre, pero sigue
// pasando por db.cobrosCC igual que antes.
function ejecutarEliminarPagoCliente(pagoId){
  var pago=db.pagosCC.find(function(p){return p.id===pagoId;});
  if(!pago) return {ok:false, mensaje:'No se encontró el pago'};
  var grupo = pago.cobroId
    ? db.pagosCC.filter(function(p){return p.cobroId===pago.cobroId;})
    : [pago];
  var esAgrupado = grupo.length>1;
  var grupoIds = grupo.map(function(p){return p.id;});

  // Se sacan TODAS las filas del grupo de una sola vez.
  db.pagosCC=db.pagosCC.filter(function(p){return grupoIds.indexOf(p.id)===-1;});

  grupo.forEach(function(p){
    if(p.ventaId){
      var v=db.ventas.find(function(x){return x.id===p.ventaId;});
      if(v){
        var cc=db.cuentaCorriente.find(function(x){return x.ventaId===v.id;});
        var totalPagado=db.pagosCC.filter(function(x){return x.ventaId===v.id||(cc&&x.deudaId===cc.id);}).reduce(function(a,x){return a+x.monto;},0);
        if(totalPagado<v.total) v.estado='pendiente';
        if(cc){
          cc.pagado = Math.min(totalPagado, cc.monto);
          cc.estado = cc.pagado>=cc.monto ? 'pagado' : (cc.pagado>0?'parcial':'pendiente');
        }
      }
    } else if(p.deudaId){
      var deuda=db.cuentaCorriente.find(function(d){return d.id===p.deudaId;});
      if(deuda){
        deuda.pagado = Math.max(0, (deuda.pagado||0) - p.monto);
        deuda.estado = deuda.pagado>=deuda.monto ? 'pagado' : (deuda.pagado>0?'parcial':'pendiente');
        // si la deuda es de una venta, la venta vuelve a pendiente (si ya no está pagada completa)… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
        if(deuda.ventaId!=null){
          var vd=db.ventas.find(function(x){return x.id===deuda.ventaId;});
          if(vd && vd.estado==='cobrada'){
            var pagadoV=db.pagosCC.filter(function(x){return x.ventaId===vd.id||x.deudaId===deuda.id;}).reduce(function(a,x){return a+x.monto;},0);
            if(pagadoV<vd.total) vd.estado='pendiente';
          }
        }
      }
    }
  });

  var motivo = esAgrupado
    ? 'Cobro agrupado eliminado ('+grupo.length+' deudas afectadas, disparado desde pago #'+pagoId+')'
    : 'Fila de cobro eliminada (pago #'+pagoId+')';
  if(pago.cobroId){
    revertirCobroCC(pago.cobroId, motivo);
  } else if(pago.pago){
    revertirPagosVenta([pago.pago]);
  } else if(pago.medio){
    moverSaldoCuenta(pago.medio, pago.monto, -1, pago.canal||'local');
  }
  return {ok:true, cantidad:grupo.length, esAgrupado:esAgrupado};
}

// Misma transacción segura que el cobro (pagoDeudaClienteAtomico): lee la foto del servidor, corre la lógica
// y escribe cuenta corriente, pagos, saldos Y el estado de las ventas nuevas (ventasNuevas) juntos o nada.
async function eliminarPagoClienteAtomico(pagoId, nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const pagos=datos.pagosCC||[], cc=datos.cuentaCorriente||[];
    const pg=pagos.find(function(p){return p.id===pagoId;});
    if(!pg){ const e=new Error('Ese pago ya no existe (puede que ya se haya eliminado desde otra computadora). Recargá la página.'); e.code='pago-rechazado'; throw e; }
    const grupo = pg.cobroId ? pagos.filter(function(p){return p.cobroId===pg.cobroId;}) : [pg];
    const cand=[];
    grupo.forEach(function(p){
      if(p.ventaId!=null) cand.push(p.ventaId);
      else if(p.deudaId!=null){ const d=cc.find(function(x){return x.id===p.deudaId;}); if(d&&d.ventaId!=null) cand.push(d.ventaId); }
    });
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
    const r=ejecutarSobreSnapshotServidor(base,function(){ rr=ejecutarEliminarPagoCliente(pagoId); return rr; });
    if(!rr || !rr.ok){ const e=new Error((rr&&rr.mensaje)||'No se pudo eliminar el pago (no se aplicó nada).'); e.code='pago-rechazado'; throw e; }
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
async function eliminarPagoCliente(pagoId, clienteId){
  if(_ccOperacionEnCurso) return;
  var pago=db.pagosCC.find(function(p){return p.id===pagoId;});
  if(!pago){ toast('No se encontró el pago'); return; }
  var grupo = pago.cobroId ? db.pagosCC.filter(function(p){return p.cobroId===pago.cobroId;}) : [pago];
  var esAgrupado = grupo.length>1;
  var mensaje = esAgrupado
    ? 'Este pago fue aplicado a varias deudas. Al eliminarlo se revertirá el cobro completo y se restaurarán todas las deudas relacionadas ('+grupo.length+' deudas afectadas). ¿Confirmás?'
    : '¿Eliminar este pago?';
  if(!confirm(mensaje)) return;
  var out = await correrOperacionCCSegura(function(){ return eliminarPagoClienteAtomico(pagoId, Date.now()); },
    function(real){ return !(real.pagosCC||[]).some(function(x){return x.id===pagoId;}); },
    'eliminar el pago');
  if(!out.ok) return;
  toast(esAgrupado ? 'Cobro agrupado eliminado — '+grupo.length+' deudas restauradas' : 'Pago eliminado');
  try{ renderCC(); updateCCMetrics(); updateInicio(); }catch(e){}
  verCliente(clienteId);
}

// EDITAR un pago de cliente (lugar de cobro, fecha, observaciones) sin eliminarlo (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function ejecutarEditarPagoCliente(pagoId, cambios){
  var pago=(db.pagosCC||[]).find(function(p){return p.id===pagoId;});
  if(!pago) return {ok:false, mensaje:'Ese pago ya no existe (puede que se haya eliminado desde otra computadora). Recargá la página.'};
  var grupo = pago.cobroId ? db.pagosCC.filter(function(p){return p.cobroId===pago.cobroId;}) : [pago];
  grupo.forEach(function(p){
    if(cambios.canal && p.canal!=='fuera_de_caja') p.canal=cambios.canal;
    if(cambios.fecha) p.fecha=cambios.fecha;
    if(cambios.obs!==undefined) p.obs=cambios.obs;
  });
  if(pago.cobroId && cambios.canal && pago.canal!=='fuera_de_caja'){
    var cobro=(db.cobrosCC||[]).find(function(c){return c.id===pago.cobroId;});
    if(cobro && cobro.pago && cobro.pago.canal!==undefined) cobro.pago.canal=cambios.canal;
  }
  return {ok:true, cantidad:grupo.length};
}
async function editarPagoClienteAtomico(pagoId, cambios, nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    let rr=null;
    const r=ejecutarSobreSnapshotServidor(JSON.parse(JSON.stringify(datos)),function(){ rr=ejecutarEditarPagoCliente(pagoId,cambios); return rr; });
    if(!rr || !rr.ok){ const e=new Error((rr&&rr.mensaje)||'No se pudo editar el pago (no se aplicó nada).'); e.code='pago-rechazado'; throw e; }
    const dif=calcularCamposModificados(datos,r.datos);
    transaction.update(FS_DOC,Object.assign({},dif.payload,{_lastModified:nuevoLM}));
    return {res:rr, locales:dif.locales, estadosNuevos:{}, lastModifiedEscrito:nuevoLM,
            servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
function abrirEditarPagoCliente(pagoId, clienteId){
  var pago=(db.pagosCC||[]).find(function(p){return p.id===pagoId;});
  if(!pago){ toast('No se encontró el pago'); return; }
  var grupo = pago.cobroId ? db.pagosCC.filter(function(p){return p.cobroId===pago.cobroId;}) : [pago];
  var fueraDeCaja = pago.canal==='fuera_de_caja';
  var overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:400;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML=`
    <div style="background:var(--surface);border-radius:var(--radius-xl);padding:24px;width:380px;max-width:92vw;box-shadow:0 20px 60px rgba(0,0,0,.2);border:1px solid var(--border)">
      <h3 style="font-size:15px;font-weight:600;margin-bottom:6px">Editar pago</h3>
      <div style="margin-bottom:14px;font-size:12px;color:var(--text2)">
        ${fmt(grupo.reduce(function(a,p){return a+p.monto;},0))} · ${pago.medio||'—'}${grupo.length>1?' · cobro agrupado ('+grupo.length+' deudas): el cambio se aplica a todas':''}
      </div>
      ${fueraDeCaja
        ? '<div style="margin-bottom:12px;font-size:12px;color:var(--text3)">Este pago está marcado como "solo pagado": no pasa por la caja, así que no tiene lugar de cobro.</div>'
        : `<div class="form-group" style="margin-bottom:12px"><label>¿Dónde se cobra?</label>
            <select id="epc-canal" style="width:100%"><option value="local"${pago.canal==='local'?' selected':''}>Local (en el mostrador)</option><option value="envios"${pago.canal==='envios'?' selected':''}>Envíos</option></select></div>`}
      <div class="form-group" style="margin-bottom:12px"><label>Fecha</label><input type="date" id="epc-fecha" value="${pago.fecha||''}" style="width:100%"></div>
      <div class="form-group" style="margin-bottom:12px"><label>Observaciones</label><input type="text" id="epc-obs" value="${String(pago.obs||'').replace(/"/g,'&quot;')}" style="width:100%"></div>
      <div style="font-size:11px;color:var(--text3);margin-bottom:14px">Para cambiar el monto o el método de pago, eliminá el pago y volvé a cargarlo.</div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn" id="epc-cancel">Cancelar</button>
        <button class="btn btn-primary" id="epc-ok">Guardar cambios</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById('epc-cancel').onclick=function(){document.body.removeChild(overlay);};
  overlay.onclick=function(e){if(e.target===overlay)document.body.removeChild(overlay);};
  document.getElementById('epc-ok').onclick=async function(){
    var canalEl=document.getElementById('epc-canal');
    var cambios={ canal: canalEl?canalEl.value:null, fecha: document.getElementById('epc-fecha').value, obs: document.getElementById('epc-obs').value };
    if(!cambios.fecha){ alert('Elegí una fecha.'); return; }
    var btn=document.getElementById('epc-ok'); btn.disabled=true; btn.textContent='Guardando...';
    var out=await correrOperacionCCSegura(function(){ return editarPagoClienteAtomico(pagoId, cambios, Date.now()); },
      function(real){ return (real.pagosCC||[]).some(function(x){return x.id===pagoId && x.fecha===cambios.fecha && (x.obs||'')===cambios.obs && (!cambios.canal || x.canal===cambios.canal);}); },
      'guardar los cambios del pago');
    if(!out.ok){ btn.disabled=false; btn.textContent='Guardar cambios'; return; }
    if(overlay.parentNode) document.body.removeChild(overlay);
    toast('Pago actualizado');
    try{ renderCC(); updateCCMetrics(); updateInicio(); }catch(e){}
    verCliente(clienteId);
  };
}

function abrirPagoDesdeCliente(clienteId){
  // Usar el modal de pago existente con el cliente preseleccionado
  cerrarModal('modal-ver-cliente');
  setTimeout(function(){
    abrirModalPago();
    setTimeout(function(){
      var sel=document.getElementById('pago-cliente');
      if(sel) sel.value=clienteId;
      var fn=window.cargarDeudasCliente;
      if(fn) fn();
    },100);
  },200);
}

function editarCliente(id){
  if(restaurarSiYaEstaMinimizado('modal-editar-cliente')) return;
  const c=db.clientes.find(x=>x.id===id);if(!c)return;
  document.getElementById('c-edit-id').value=id;
  document.getElementById('ce-nombre').value=c.nombre||'';
  document.getElementById('ce-tel').value=c.tel||'';
  document.getElementById('ce-email').value=c.email||'';
  document.getElementById('ce-cuit').value=c.cuit||'';
  document.getElementById('ce-canal').value=c.canal||'';
  document.getElementById('ce-dir').value=c.dir||'';
  document.getElementById('ce-obs').value=c.obs||'';
  poblarSelectListaPrecios(document.getElementById('ce-lista-precios'));
  document.getElementById('ce-lista-precios').value=c.listaId?String(c.listaId):'';
  // Foto de lo que se ve al abrir, para detectar si otra computadora lo cambió mientras tanto… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  _cliEditBase={id:id,nombre:c.nombre||'',tel:c.tel||'',email:c.email||'',cuit:c.cuit||'',canal:c.canal||'',dir:c.dir||'',obs:c.obs||'',listaId:c.listaId||null};
  abrirModal('modal-editar-cliente');
}

// Edición de cliente SEGURA: una transacción que cambia SOLO los campos que se modificaron en este cliente, comparando con lo que se vio al abrir (si ot… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
let _cliEditBase=null, _cliEditEnCurso=false;
const CAMPOS_EDIT_CLIENTE=['nombre','tel','email','cuit','canal','dir','obs','listaId'];
async function editarClienteAtomico(id, nuevos, base, nuevoLastModified){
  return await firestore.runTransaction(async function(transaction){
    const dP = await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const d = dP.data();
    const lista = Array.isArray(d.clientes) ? d.clientes : [];
    const serv = lista.find(function(x){ return x.id===id; });
    if(!serv){ const e=new Error('El cliente ya no existe'); e.code='cliente-no-existe'; throw e; }
    const eq=function(a,b){ return (a||'')===(b||''); };
    const cambiados=CAMPOS_EDIT_CLIENTE.filter(function(k){ return k==='listaId' ? (nuevos.listaId||null)!==(base.listaId||null) : !eq(nuevos[k],base[k]); });
    const igualServ=function(k){ return k==='listaId' ? (serv.listaId||null)===(nuevos.listaId||null) : eq(serv[k],nuevos[k]); };
    const igualBase=function(k){ return k==='listaId' ? (serv.listaId||null)===(base.listaId||null) : eq(serv[k],base[k]); };
    const conflicto=cambiados.filter(function(k){ return !igualBase(k) && !igualServ(k); });
    if(conflicto.length){
      const e=new Error('Otra computadora modificó este cliente'); e.code='cliente-conflicto';
      e.servidor={cliente:Object.assign({},serv), campos:conflicto};
      throw e;
    }
    const aEscribir={};
    cambiados.forEach(function(k){ if(!igualServ(k)) aEscribir[k]=nuevos[k]; });
    let lastModifiedEscrito=null;
    if(Object.keys(aEscribir).length){
      const nuevaLista=lista.map(function(x){ return x.id===id ? Object.assign({},x,aEscribir) : x; });
      transaction.update(FS_DOC,{clientes:nuevaLista,_lastModified:nuevoLastModified});
      lastModifiedEscrito=nuevoLastModified;
    }
    return {cliente:Object.assign({},serv,aEscribir), lastModifiedEscrito:lastModifiedEscrito,
            servidorEstabaAlDia:((d._lastModified||0)<=(db._lastModified||0))};
  });
}
function reflejarEdicionClienteLocal(r){
  const i=db.clientes.findIndex(function(x){ return x.id===r.cliente.id; });
  if(i>=0) db.clientes[i]=Object.assign({},db.clientes[i],r.cliente); else db.clientes.push(r.cliente);
  if(r.servidorEstabaAlDia && r.lastModifiedEscrito) db._lastModified=r.lastModifiedEscrito;
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
}
async function guardarEditCliente(){
  if(_cliEditEnCurso) return;
  const id=+document.getElementById('c-edit-id').value;
  const c=db.clientes.find(x=>x.id===id);if(!c)return;
  const nombre=document.getElementById('ce-nombre').value.trim();
  if(!nombre){alert('Por favor ingresá un nombre.');return;}
  const listaIdVal=document.getElementById('ce-lista-precios').value;
  const nuevos={nombre:nombre,tel:document.getElementById('ce-tel').value,email:document.getElementById('ce-email').value,cuit:document.getElementById('ce-cuit').value,
    canal:document.getElementById('ce-canal').value,dir:document.getElementById('ce-dir').value,obs:document.getElementById('ce-obs').value,listaId:listaIdVal?+listaIdVal:null};
  const base=(_cliEditBase&&_cliEditBase.id===id)?_cliEditBase:{id:id,nombre:c.nombre||'',tel:c.tel||'',email:c.email||'',cuit:c.cuit||'',canal:c.canal||'',dir:c.dir||'',obs:c.obs||'',listaId:c.listaId||null};
  const hayCambios=CAMPOS_EDIT_CLIENTE.some(function(k){ return k==='listaId' ? (nuevos.listaId||null)!==(base.listaId||null) : (nuevos[k]||'')!==(base[k]||''); });
  if(!hayCambios){ _cliEditBase=null; cerrarModal('modal-editar-cliente'); toast('Sin cambios'); return; }
  const btn=document.querySelector('#modal-editar-cliente button[onclick="guardarEditCliente()"]');
  _cliEditEnCurso=true;
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  let resultado=null;
  try{
    resultado=await editarClienteAtomico(id,nuevos,base,Date.now());
  }catch(e){
    if(e && e.code==='cliente-conflicto'){
      const sv=e.servidor;
      reflejarEdicionClienteLocal({cliente:sv.cliente,lastModifiedEscrito:null,servidorEstabaAlDia:false});
      _cliEditBase={id:id,nombre:sv.cliente.nombre||'',tel:sv.cliente.tel||'',email:sv.cliente.email||'',cuit:sv.cliente.cuit||'',canal:sv.cliente.canal||'',dir:sv.cliente.dir||'',obs:sv.cliente.obs||'',listaId:sv.cliente.listaId||null};
      renderClientes();
      const nombres={nombre:'el nombre',tel:'el teléfono',email:'el email',cuit:'el CUIT',canal:'el canal',dir:'la dirección',obs:'las observaciones',listaId:'la lista de precios'};
      const lista=sv.campos.map(function(k){return nombres[k];}).join(', ');
      if(confirm('Otra computadora modificó '+lista+' de este cliente mientras lo tenías abierto. No se guardó nada.\n\nAceptar = volver a cargar los datos actuales en el formulario (se descarta lo que escribiste).\nCancelar = dejar el formulario como está.')){
        editarCliente(id);
      }
    } else if(e && e.code==='cliente-no-existe'){
      alert('Este cliente ya no existe en la nube (puede haberse eliminado desde otra computadora). No se guardó nada.');
    } else {
      console.error('No se pudo guardar la edición del cliente #'+id+':',e);
      const certeza=clasificarErrorBatch(e);
      if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
        alert('NO se guardaron los cambios del cliente (revisá tu conexión a internet). No se guardó nada — podés volver a intentarlo.');
      } else {
        let real=null;
        try{
          const dP=await FS_DOC.get();
          if(dP.exists){ real=(dP.data().clientes||[]).find(function(x){return x.id===id;})||{noExiste:true}; }
        }catch(e2){ real=null; }
        const aplicado=real && !real.noExiste && CAMPOS_EDIT_CLIENTE.every(function(k){ return k==='listaId' ? (real.listaId||null)===(nuevos.listaId||null) : (real[k]||'')===(nuevos[k]||''); });
        if(aplicado){ resultado={cliente:real,lastModifiedEscrito:null,servidorEstabaAlDia:false}; }
        else if(real && !real.noExiste){ alert('NO se guardaron los cambios: la conexión falló y se verificó en la nube que no llegó nada. Podés volver a intentarlo.'); }
        else { alert('No se pudo confirmar si los cambios llegaron a la nube. Esta computadora no cambió nada. Cerrá este formulario, recargá la página (F5) y revisá el cliente antes de volver a editarlo.'); }
      }
    }
  }finally{
    _cliEditEnCurso=false;
    if(btn){ btn.disabled=false; btn.textContent='Guardar cambios'; }
  }
  if(!resultado) return;
  reflejarEdicionClienteLocal(resultado);
  _cliEditBase=null;
  cerrarModal('modal-editar-cliente');renderClientes();
  toast('Cliente actualizado');
}

function toggleActivoCliente(id){
  const c=db.clientes.find(x=>x.id===id);if(!c)return;
  if(c.activo===false){
    // Reactivar
    if(!confirm('¿Reactivar este cliente?'))return;
    c.activo=true;
    guardarDB();renderClientes();
    toast('Cliente reactivado');
  } else {
    // Eliminar (queda oculto, sus ventas se conservan)
    if(!confirm('¿Eliminar el cliente "'+c.nombre+'"? Sus ventas anteriores se conservan.'))return;
    db.clientes=db.clientes.filter(x=>x.id!==id);
    guardarDB();renderClientes();
    toast('Cliente eliminado');
  }
}

function toggleInfoCliente(e,btn){
  e.stopPropagation();
  var popup=btn.nextElementSibling;
  var isOpen=popup.style.display==='block';
  document.querySelectorAll('.info-cli-popup').forEach(function(p){p.style.display='none';});
  if(!isOpen) popup.style.display='block';
}
document.addEventListener('click',function(e){
  if(!e.target.closest('.info-cli-popup')&&!e.target.closest('button')){
    document.querySelectorAll('.info-cli-popup').forEach(function(p){p.style.display='none';});
  }
});

// ── MENÚ UNIFICADO 👥 CLIENTES (v018) — Clientes | Cuenta Corriente ──
// Reorganización puramente visual/navegación: reutiliza tal cual
// renderClientes() y renderCC()+updateCCMetrics() — ninguna de las tres
// cambia su lógica, datos, cobros ni deudas.
function renderClientesSeccion(){
  setTabClientes('clientes', document.querySelector('#s-clientes .tab.active')||document.querySelector('#s-clientes .tab'));
}
function setTabClientes(tab, btn){
  if(btn){
    btn.closest('.tabs').querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
  }
  ['clientes','cuentacorriente'].forEach(t=>{
    const el=document.getElementById('cli-tab-'+t);
    if(el) el.style.display = (t===tab) ? 'block' : 'none';
  });
  if(tab==='clientes') renderClientes();
  else if(tab==='cuentacorriente'){ renderCC(); updateCCMetrics(); }
}

// Se saca la columna Info (toggleInfoCliente no se toca, solo deja de usarse acá); el nombre abre verCliente() — el mismo detalle completo que ya usaba… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
let fcOrden = {campo:'nombre', dir:'asc'};
function ordenarClientes(campo){
  if(fcOrden.campo===campo){
    fcOrden.dir = fcOrden.dir==='asc'?'desc':'asc';
  } else {
    fcOrden.campo = campo;
    fcOrden.dir = campo==='nombre' ? 'asc' : 'desc';
  }
  renderClientes();
}
function renderClientes(){
  const f=document.getElementById('fc-texto').value.toLowerCase();
  const filtroDeuda=document.getElementById('fc-filtro-deuda').value;
  const filtroCompras=document.getElementById('fc-filtro-compras').value;

  let lista=db.clientes
    .filter(c=>!f||c.nombre.toLowerCase().includes(f)||c.email.toLowerCase().includes(f)||(c.cuit&&c.cuit.includes(f)))
    .map(c=>{
      const compras=db.ventas.filter(v=>v.clienteId===c.id&&v.estado!=='anulada');
      const total=compras.reduce((a,v)=>a+v.total,0);
      const saldo=calcSaldoCliente(c.id); // v109 — sin cambios, misma fuente de siempre
      return {c, compras:compras.length, total, saldo};
    });

  if(filtroDeuda==='con') lista=lista.filter(x=>x.saldo>0);
  else if(filtroDeuda==='sin') lista=lista.filter(x=>x.saldo<=0);

  if(filtroCompras==='con') lista=lista.filter(x=>x.compras>0);
  else if(filtroCompras==='sin') lista=lista.filter(x=>x.compras===0);

  lista.sort((a,b)=>{
    let cmp;
    if(fcOrden.campo==='nombre') cmp=a.c.nombre.localeCompare(b.c.nombre,'es',{sensitivity:'base'});
    else if(fcOrden.campo==='compras') cmp=a.compras-b.compras;
    else if(fcOrden.campo==='total') cmp=a.total-b.total;
    else cmp=a.saldo-b.saldo;
    return fcOrden.dir==='desc' ? -cmp : cmp;
  });

  ['nombre','compras','total','saldo'].forEach(campo=>{
    const el=document.getElementById('fc-sort-'+campo);
    if(el) el.textContent = fcOrden.campo===campo ? (fcOrden.dir==='desc'?'▼':'▲') : '';
  });

  document.getElementById('tabla-clientes').innerHTML=lista.map(({c,compras,total,saldo})=>{
    const saldoClass=saldo>0?'cc-saldo-neg':saldo<0?'cc-saldo-pos':'cc-saldo-zero';
    const inactivo=c.activo===false;
    return`<tr style="${inactivo?'opacity:.45':''}">
      <td style="font-weight:500" title="Ver detalle del cliente">
        <span style="cursor:pointer;color:var(--blue-text)" onclick="verCliente(${c.id})">${c.nombre}</span>
        <button class="btn" style="padding:1px 6px;font-size:10px;margin-left:4px" onclick="event.stopPropagation();editarCliente(${c.id})" title="Editar cliente">✏️</button>
        ${inactivo?' <span class=\"chip\" style=\"background:var(--red-bg);color:var(--red-text)\">inactivo</span>':''}
      </td>
      <td>${compras}</td>
      <td style="font-family:'DM Mono',monospace">${fmt(total)}</td>
      <td class="${saldoClass}">${saldo>0?fmt(saldo)+' debe':saldo<0?fmt(-saldo)+' a favor':'—'}</td>
      <td style="display:flex;gap:4px;flex-wrap:wrap">
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="verCliente(${c.id})">👁 Ver</button>
        ${saldo>0?`<button class="btn btn-primary" style="padding:4px 10px;font-size:11px" onclick="abrirPagoDesdeCliente(${c.id})">💳 Pagar</button>`:''}
        <button class="btn ${inactivo?'btn-local':'btn-danger'}" style="padding:4px 10px;font-size:11px" onclick="toggleActivoCliente(${c.id})">${inactivo?'✓ Activar':'🗑 Eliminar'}</button>
      </td>
    </tr>`;
  }).join('')||'<tr><td colspan="5" class="empty">Sin resultados</td></tr>';
  const elCant=document.getElementById('cli-resumen-cantidad');
  const elDeuda=document.getElementById('cli-resumen-deuda');
  if(elCant) elCant.textContent=db.clientes.length;
  if(elDeuda) elDeuda.textContent=fmt(calcTotalDeuda());
}

// ── CUENTA CORRIENTE ──
function pendienteRealDeCuenta(d){
  if(d.anulada) return 0; // v139: deuda de una venta anulada: no se puede cobrar
  const pagado=(db.pagosCC||[]).filter(p=>p.deudaId===d.id||(d.ventaId&&p.ventaId===d.ventaId)).reduce((a,p)=>a+p.monto,0);
  return Math.max(0, Math.round((d.monto-pagado)*100)/100);
}
function listaDeudasPendientesReales(){
  const out=[];
  (db.ventas||[]).filter(v=>v.estado==='pendiente'&&v.clienteId).forEach(v=>{
    const cc=(db.cuentaCorriente||[]).find(d=>d.ventaId===v.id);
    const pagado=(db.pagosCC||[]).filter(p=>p.ventaId===v.id||(cc&&p.deudaId===cc.id)).reduce((a,p)=>a+p.monto,0);
    const pendiente=Math.max(0, Math.round((v.total-pagado)*100)/100);
    if(pendiente>0) out.push({clienteId:v.clienteId, pendiente, vencimiento:cc?cc.vencimiento:null});
  });
  (db.cuentaCorriente||[]).filter(d=>!d.ventaId&&!d.anulada).forEach(d=>{
    const pagado=(db.pagosCC||[]).filter(p=>p.deudaId===d.id).reduce((a,p)=>a+p.monto,0);
    const pendiente=Math.max(0, Math.round((d.monto-pagado)*100)/100);
    if(pendiente>0) out.push({clienteId:d.clienteId, pendiente, vencimiento:d.vencimiento});
  });
  return out;
}
function calcSaldoCliente(cid){
  return listaDeudasPendientesReales().filter(d=>d.clienteId===cid).reduce((a,d)=>a+d.pendiente,0);
}
function calcTotalDeuda(){
  return listaDeudasPendientesReales().reduce((a,d)=>a+d.pendiente,0);
}
function updateCCMetrics(){
  const deudas=listaDeudasPendientesReales();
  const total=deudas.reduce((a,d)=>a+d.pendiente,0);
  const cantDeudores=new Set(deudas.map(d=>d.clienteId)).size;
  document.getElementById('cc-total-deuda').textContent=fmt(total);
  document.getElementById('cc-cant-deudores').textContent=cantDeudores+' clientes con deuda';
  const hoy30=new Date();hoy30.setDate(hoy30.getDate()-30);
  const vencida=deudas.filter(d=>d.vencimiento&&new Date(d.vencimiento)<hoy30).reduce((a,d)=>a+d.pendiente,0);
  document.getElementById('cc-vencida').textContent=fmt(vencida);
  const mes=new Date().getMonth();const anio=new Date().getFullYear();
  // +（p.montoRecargo||0): "Cobrado este mes" ahora incluye el recargo de tarjeta de crédito que haya venido con algún cobro de deuda — antes solo contaba… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  const cobrado=db.pagosCC.filter(p=>{const d=new Date(p.fecha);return d.getMonth()===mes&&d.getFullYear()===anio;}).reduce((a,p)=>a+p.monto+(p.montoRecargo||0),0);
  document.getElementById('cc-cobrado-mes').textContent=fmt(cobrado);
}
// REPARAR DEUDAS FALTANTES (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function listarDeudasFaltantesLocal(){
  const out=[];
  (db.ventas||[]).filter(function(v){return v.estado==='pendiente'&&v.clienteId;}).forEach(function(v){
    if((db.cuentaCorriente||[]).some(function(d){return d.ventaId===v.id;})) return;
    const pagado=(db.pagosCC||[]).filter(function(p){return p.ventaId===v.id;}).reduce(function(a,p){return a+p.monto;},0);
    const pend=Math.max(0,Math.round((v.total-pagado)*100)/100);
    if(pend>0) out.push({ventaId:v.id,clienteId:v.clienteId,fecha:v.fecha,pendiente:pend});
  });
  return out.sort(function(a,b){return (a.fecha||'').localeCompare(b.fecha||'')||a.ventaId-b.ventaId;});
}
async function repararDeudasFaltantesAtomico(ventaIds, nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const dAux=await transaction.get(FS_CONTADORES_AUX);
    const aux=dAux.exists?dAux.data():{};
    const cc=Array.isArray(datos.cuentaCorriente)?datos.cuentaCorriente.slice():[];
    const histPorId={}; (datos.ventas||[]).forEach(function(v){histPorId[v.id]=v;});
    const ventas={};
    for(let i=0;i<ventaIds.length;i++){
      const vid=ventaIds[i];
      if(histPorId[vid]){ ventas[vid]=histPorId[vid]; continue; }
      const dv=await transaction.get(FS_VENTAS_NUEVAS.doc(String(vid)));
      if(dv.exists) ventas[vid]=dv.data();
    }
    // Siguiente id libre: mayor entre los registros existentes y los dos contadores (el de sistema/datos y el auxiliar de ventas).
    let proximo=Math.max(_maxIdLista(cc)+1,(datos.next&&datos.next.cc)||1,aux.cc||1);
    const creadas=[];
    ventaIds.forEach(function(vid){
      const v=ventas[vid];
      if(!v || v.estado!=='pendiente' || !v.clienteId) return;              // ya no está pendiente (o no existe): no se toca
      if(cc.some(function(d){return d.ventaId===vid;})) return;             // ya tiene registro: no se duplica
      const pagado=(datos.pagosCC||[]).filter(function(p){return p.ventaId===vid;}).reduce(function(a,p){return a+p.monto;},0);
      const pend=Math.max(0,Math.round((v.total-pagado)*100)/100);
      if(pend<=0) return;
      const cli=(datos.clientes||[]).find(function(c){return c.id===v.clienteId;});
      const base=new Date((v.fecha||isoHoy())+'T12:00:00'); base.setDate(base.getDate()+30);
      const fila={id:proximo++, clienteId:v.clienteId, fecha:v.fecha||isoHoy(), vencimiento:base.toISOString().split('T')[0],
        concepto:'Venta #'+vid+(cli?' - '+cli.nombre:''), monto:v.total, pagado:Math.round(pagado*100)/100,
        estado:pagado>0?'parcial':'pendiente', tipo:'venta', ventaId:vid};
      cc.push(fila); creadas.push(fila);
    });
    if(creadas.length){
      transaction.update(FS_DOC,{cuentaCorriente:cc,'next.cc':proximo,_lastModified:nuevoLM});
      transaction.set(FS_CONTADORES_AUX,{_actualizado:Date.now(),cc:proximo},{merge:true});
    }
    return {creadas:creadas, locales:creadas.length?{whole:{cuentaCorriente:cc},sub:{next:{cc:proximo}}}:{whole:{},sub:{}}, estadosNuevos:{},
            lastModifiedEscrito:creadas.length?nuevoLM:null, servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
function cerrarRepararDeudasFaltantes(){
  const m=document.getElementById('modal-reparar-deudas'); if(m&&m.parentNode) m.parentNode.removeChild(m);
}
function abrirRepararDeudasFaltantes(){
  cerrarRepararDeudasFaltantes();
  const lista=listarDeudasFaltantesLocal();
  const esc=function(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
  const filas=lista.map(function(x){
    const c=(db.clientes||[]).find(function(k){return k.id===x.clienteId;});
    return '<tr><td style="padding:4px 8px">'+esc(c?c.nombre:'Cliente #'+x.clienteId)+'</td><td style="padding:4px 8px">#'+x.ventaId+'</td><td style="padding:4px 8px">'+esc(x.fecha)+'</td><td style="padding:4px 8px;text-align:right">'+fmt(x.pendiente)+'</td></tr>';
  }).join('');
  const total=lista.reduce(function(a,x){return a+x.pendiente;},0);
  const d=document.createElement('div');
  d.id='modal-reparar-deudas';
  d.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px';
  d.innerHTML='<div style="background:var(--bg,#fff);color:var(--text,#222);border-radius:12px;max-width:720px;width:100%;max-height:90vh;display:flex;flex-direction:column;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.4)">'
    +'<h3 style="margin:0 0 8px">🔧 Reparar deudas faltantes</h3>'
    +(lista.length
      ? '<p style="margin:0 0 10px;font-size:13px">Estas ventas pendientes cuentan como deuda del cliente pero no tienen su registro en cuenta corriente, por eso "Deuda a pagar" sale vacío. Al confirmar se crea el registro que falta para cada una. No se modifica ninguna venta, pago ni saldo.</p>'
        +'<div style="overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:8px;margin-bottom:10px"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left"><th style="padding:6px 8px">Cliente</th><th style="padding:6px 8px">Venta</th><th style="padding:6px 8px">Fecha</th><th style="padding:6px 8px;text-align:right">Pendiente</th></tr></thead><tbody>'+filas+'</tbody></table></div>'
        +'<div style="font-size:13px;margin-bottom:12px"><b>'+lista.length+'</b> registros a crear — total pendiente <b>'+fmt(total)+'</b></div>'
      : '<p style="margin:0 0 12px">No hay deudas faltantes. Todas las ventas pendientes tienen su registro 🎉</p>')
    +'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="btn-rdf-cancelar">'+(lista.length?'Cancelar':'Cerrar')+'</button>'
    +(lista.length?'<button class="btn btn-primary" id="btn-rdf-confirmar">Crear '+lista.length+' registros</button>':'')+'</div></div>';
  document.body.appendChild(d);
  document.getElementById('btn-rdf-cancelar').onclick=cerrarRepararDeudasFaltantes;
  const bc=document.getElementById('btn-rdf-confirmar');
  if(bc) bc.onclick=function(){ confirmarRepararDeudasFaltantes(lista.map(function(x){return x.ventaId;}), bc); };
}
async function confirmarRepararDeudasFaltantes(ventaIds, btn){
  if(_ccOperacionEnCurso) return;
  const idsCCAntes=new Set((db.cuentaCorriente||[]).map(function(d){return d.id;}));
  const textoBtn=btn.textContent; btn.disabled=true; btn.textContent='Creando...';
  let out;
  try{
    out=await correrOperacionCCSegura(function(){ return repararDeudasFaltantesAtomico(ventaIds, Date.now()); },
      function(real){ return (real.cuentaCorriente||[]).some(function(d){ return ventaIds.indexOf(d.ventaId)!==-1 && !idsCCAntes.has(d.id); }); },
      'crear los registros de deuda');
  }finally{
    btn.disabled=false; btn.textContent=textoBtn;
  }
  if(!out.ok) return; // el cuadro queda abierto, sin cambios
  cerrarRepararDeudasFaltantes();
  renderCC(); updateCCMetrics();
  const n=out.r ? out.r.creadas.length : null;
  toast(n===null ? '✅ Registros de deuda creados' : (n ? '✅ Se crearon '+n+' registros de deuda' : 'No había nada para reparar (ya estaban al día)'));
}
// Reparar ventas marcadas "cobrada" que todavía tienen deuda pendiente en cuenta corriente (efecto del error anterior a v147: al borrar un pago, la vent… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function listarVentasCobradasConDeudaLocal(){
  const out=[];
  (db.ventas||[]).filter(function(v){return (v.estado==='cobrada'||v.estado==='pendiente')&&v.clienteId;}).forEach(function(v){
    const d=(db.cuentaCorriente||[]).find(function(x){return x.ventaId===v.id&&!x.anulada;});
    if(!d) return;
    const pend=pendienteRealDeCuentaEn(d, db.pagosCC||[]);
    const pagado=(db.pagosCC||[]).filter(function(p){return p.deudaId===d.id||p.ventaId===v.id;}).reduce(function(a,p){return a+p.monto;},0);
    if(v.estado==='cobrada' && pend>0) out.push({ventaId:v.id,clienteId:v.clienteId,fecha:v.fecha,total:v.total,pendiente:pend,destino:'pendiente'});
    // : al revés — figura pendiente pero su deuda ya está totalmente pagada (historial no publicado: 10-clientes-y-cuenta-corriente.md)
    else if(v.estado==='pendiente' && pend<=0.01 && pagado>0) out.push({ventaId:v.id,clienteId:v.clienteId,fecha:v.fecha,total:v.total,pendiente:0,destino:'cobrada'});
  });
  return out.sort(function(a,b){return (a.clienteId-b.clienteId)||(a.fecha||'').localeCompare(b.fecha||'')||a.ventaId-b.ventaId;});
}
async function repararVentasCobradasConDeudaAtomico(ventaIds, nuevoLM){
  return await firestore.runTransaction(async function(transaction){
    const dP=await transaction.get(FS_DOC);
    if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
    const datos=dP.data();
    const cc=datos.cuentaCorriente||[], pagos=datos.pagosCC||[];
    const hist=(datos.ventas||[]).map(function(v){return v;});
    const histPorId={}; hist.forEach(function(v){histPorId[v.id]=v;});
    const extras={};
    for(let i=0;i<ventaIds.length;i++){
      const vid=ventaIds[i];
      // : se mira SIEMPRE también la colección nueva: si la venta existe en las dos partes, la que manda es la nueva… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
      const dv=await transaction.get(FS_VENTAS_NUEVAS.doc(String(vid)));
      if(dv.exists) extras[vid]=dv.data();
    }
    const reparadas=[], estadosNuevos={}; let tocoHist=false;
    ventaIds.forEach(function(vid){
      const v=extras[vid]||histPorId[vid];
      if(!v || !v.clienteId) return;
      const d=cc.find(function(x){return x.ventaId===vid&&!x.anulada;});
      if(!d) return;
      const pend=pendienteRealDeCuentaEn(d,pagos);
      const pagadoV=pagos.filter(function(p){return p.deudaId===d.id||p.ventaId===vid;}).reduce(function(a,p){return a+p.monto;},0);
      let nuevo=null;
      if(v.estado==='cobrada' && pend>0) nuevo='pendiente';
      else if(v.estado==='pendiente' && pend<=0.01 && pagadoV>0) nuevo='cobrada';
      if(!nuevo) return;                                                     // ya cambió / ya está bien: no se toca
      if(histPorId[vid]){ histPorId[vid].estado=nuevo; tocoHist=true; }
      if(extras[vid]){ estadosNuevos[vid]=nuevo; }
      reparadas.push(vid);
    });
    if(tocoHist) transaction.update(FS_DOC,{ventas:hist,_lastModified:nuevoLM});
    else if(reparadas.length) transaction.update(FS_DOC,{_lastModified:nuevoLM});
    Object.keys(estadosNuevos).forEach(function(k){ transaction.update(FS_VENTAS_NUEVAS.doc(String(k)),{estado:estadosNuevos[k]}); });
    return {reparadas:reparadas, locales:tocoHist?{whole:{ventas:hist},sub:{}}:{whole:{},sub:{}}, estadosNuevos:estadosNuevos,
            lastModifiedEscrito:reparadas.length?nuevoLM:null, servidorEstabaAlDia:((datos._lastModified||0)<=(db._lastModified||0))};
  });
}
function cerrarRepararVentasCobradas(){
  const m=document.getElementById('modal-reparar-cobradas'); if(m&&m.parentNode) m.parentNode.removeChild(m);
}
function abrirRepararVentasCobradas(){
  cerrarRepararVentasCobradas();
  const lista=listarVentasCobradasConDeudaLocal();
  const esc=function(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
  const filas=lista.map(function(x){
    const c=(db.clientes||[]).find(function(k){return k.id===x.clienteId;});
    return '<tr><td style="padding:4px 8px"><input type="checkbox" class="rvc-chk" data-vid="'+x.ventaId+'" checked></td><td style="padding:4px 8px">'+esc(c?c.nombre:'Cliente #'+x.clienteId)+'</td><td style="padding:4px 8px">#'+x.ventaId+'</td><td style="padding:4px 8px">'+esc(x.fecha)+'</td><td style="padding:4px 8px;text-align:right">'+fmt(x.total)+'</td><td style="padding:4px 8px;text-align:right">'+fmt(x.pendiente)+'</td><td style="padding:4px 8px"><b>'+x.destino+'</b></td></tr>';
  }).join('');
  const d=document.createElement('div');
  d.id='modal-reparar-cobradas';
  d.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px';
  d.innerHTML='<div style="background:var(--bg,#fff);color:var(--text,#222);border-radius:12px;max-width:760px;width:100%;max-height:90vh;display:flex;flex-direction:column;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.4)">'
    +'<h3 style="margin:0 0 8px">🔧 Reparar estado de ventas</h3>'
    +(lista.length
      ? '<p style="margin:0 0 10px;font-size:13px">El estado de estas ventas no coincide con su deuda en cuenta corriente: figuran <b>cobradas</b> pero la deuda sigue pendiente (pasan a <b>pendiente</b>), o figuran <b>pendientes</b> pero su deuda ya está pagada (pasan a <b>cobrada</b>). Se cambian las marcadas. No se cambian deudas, pagos ni cuentas. <b>Destildá las que sí estén pagadas</b> (si en realidad cobraste esa venta, esa deuda hay que registrarla como pagada desde Cuenta Corriente).</p>'
        +'<div style="overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:8px;margin-bottom:10px"><table style="width:100%;font-size:13px;border-collapse:collapse"><thead><tr style="text-align:left;position:sticky;top:0;background:var(--bg,#fff)"><th style="padding:6px 8px"></th><th style="padding:6px 8px">Cliente</th><th style="padding:6px 8px">Venta</th><th style="padding:6px 8px">Fecha</th><th style="padding:6px 8px;text-align:right">Total</th><th style="padding:6px 8px;text-align:right">Deuda pendiente</th><th style="padding:6px 8px">Pasa a</th></tr></thead><tbody>'+filas+'</tbody></table></div>'
      : '<p style="margin:0 0 12px">Todas las ventas coinciden con su deuda. Todo en orden 🎉</p>')
    +'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="btn-rvc-cancelar">'+(lista.length?'Cancelar':'Cerrar')+'</button>'
    +(lista.length?'<button class="btn btn-primary" id="btn-rvc-confirmar">Reparar las marcadas</button>':'')+'</div></div>';
  document.body.appendChild(d);
  document.getElementById('btn-rvc-cancelar').onclick=cerrarRepararVentasCobradas;
  const bc=document.getElementById('btn-rvc-confirmar');
  if(bc) bc.onclick=function(){
    const ids=Array.prototype.slice.call(d.querySelectorAll('.rvc-chk')).filter(function(c){return c.checked;}).map(function(c){return Number(c.getAttribute('data-vid'));});
    if(!ids.length){ toast('No marcaste ninguna venta'); return; }
    confirmarRepararVentasCobradas(ids, bc);
  };
}
async function confirmarRepararVentasCobradas(ventaIds, btn){
  if(_ccOperacionEnCurso) return;
  const estadoAntes={}; ventaIds.forEach(function(id){ const vv=(db.ventas||[]).find(function(x){return x.id===id;}); estadoAntes[id]=vv?vv.estado:null; });
  const textoBtn=btn.textContent; btn.disabled=true; btn.textContent='Reparando...';
  let out;
  try{
    out=await correrOperacionCCSegura(function(){ return repararVentasCobradasConDeudaAtomico(ventaIds, Date.now()); },
      function(real){ return ventaIds.every(function(id){ const v=(real.ventas||[]).find(function(x){return x.id===id;}); return !v || v.estado!==estadoAntes[id]; }); },
      'reparar las ventas');
  }finally{
    btn.disabled=false; btn.textContent=textoBtn;
  }
  if(!out.ok) return;
  cerrarRepararVentasCobradas();
  try{ renderCC(); updateCCMetrics(); if(typeof renderVentas==='function') renderVentas(); }catch(e){}
  const n=out.r ? out.r.reparadas.length : null;
  toast(n===null ? '✅ Ventas reparadas' : (n ? '✅ '+n+' ventas reparadas' : 'No había nada para reparar (ya estaban al día)'));
}
// ── v188: SALDO ANTERIOR desde la ficha del cliente ──
function esSaldoAnterior(d){ return d && (d.tipo==='saldo_anterior' || /^Saldo anterior/i.test(String(d.obs||'')) || /^Saldo anterior/i.test(String(d.concepto||''))); }
function _refrescarFichaCliente(clienteId){
  try{ verCliente(clienteId); activarTabCliente('historial',clienteId); }catch(e){}
  try{ renderCC(); updateCCMetrics(); }catch(e){}
  try{ renderClientes(); }catch(e){}
}
function abrirSaldoAnterior(clienteId, deudaId){
  const cli=db.clientes.find(c=>c.id===clienteId); if(!cli) return;
  const d=deudaId?(db.cuentaCorriente||[]).find(x=>x.id===deudaId):null;
  if(deudaId && !d){ toast('Ese saldo ya no existe'); return; }
  const notaVieja=d?String(d.nota!=null?d.nota:(d.obs||d.concepto||'')).replace(/^Saldo anterior( al [0-9\/]+)?( - )?/,''):'';
  const esc=t=>String(t||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:400;display:flex;align-items:center;justify-content:center';
  ov.innerHTML=`<div style="background:var(--surface);border-radius:var(--radius-xl);padding:22px;width:360px;max-width:92vw;border:2px solid #e0a100;box-shadow:0 20px 60px rgba(0,0,0,.2)">
    <h3 style="font-size:15px;font-weight:600;margin-bottom:6px">${d?'Corregir saldo anterior':'Saldo anterior'} de ${esc(cli.nombre)}</h3>
    <div style="font-size:12px;color:var(--text2);margin-bottom:12px">Lo que te debía de antes de empezar a usar el sistema. No es una venta: no toca stock ni caja.</div>
    <div class="form-group" style="margin-bottom:10px"><label>Monto</label><input type="number" id="sa-monto" min="0" value="${d?d.monto:''}" style="width:100%"></div>
    <div class="form-group" style="margin-bottom:10px"><label>Fecha (desde cuándo lo debe)</label><input type="date" id="sa-fecha" value="${d?(d.fecha||''):isoHoy()}" style="width:100%"></div>
    <div class="form-group" style="margin-bottom:14px"><label>Nota (opcional)</label><input type="text" id="sa-nota" value="${esc(notaVieja)}" placeholder="Ej: cuaderno viejo" style="width:100%"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="sa-cancel">Cancelar</button><button class="btn btn-primary" id="sa-ok">Guardar</button></div></div>`;
  document.body.appendChild(ov);
  const cerrar=()=>{ if(ov.parentNode) document.body.removeChild(ov); };
  document.getElementById('sa-cancel').onclick=cerrar;
  ov.onclick=e=>{ if(e.target===ov) cerrar(); };
  setTimeout(()=>{ const m=document.getElementById('sa-monto'); if(m) m.focus(); },50);
  document.getElementById('sa-ok').onclick=async function(){
    const monto=Math.round((+document.getElementById('sa-monto').value||0)*100)/100;
    const fecha=document.getElementById('sa-fecha').value||isoHoy();
    const nota=document.getElementById('sa-nota').value.trim();
    if(!(monto>0)){ alert('Poné el monto que te debía.'); return; }
    if(d){
      const pagado=(db.pagosCC||[]).filter(p=>p.deudaId===d.id).reduce((a,p)=>a+p.monto,0);
      if(monto+0.5<pagado){ alert('Ya te pagó '+fmt(pagado)+' de este saldo: el monto no puede ser menor.'); return; }
    }
    const btn=this; btn.disabled=true; btn.textContent='Guardando...';
    const concepto='Saldo anterior'+(nota?' - '+nota:'');
    const venc=new Date(fecha+'T12:00:00'); venc.setDate(venc.getDate()+30);
    const idsAntes=new Set((db.cuentaCorriente||[]).map(x=>x.id));
    let out;
    try{
      out=await correrOperacionCCSegura(function(){
        return _ejecutarOperacionGastoAtomica(function(){
          if(!db.cuentaCorriente) db.cuentaCorriente=[];
          if(d){
            const x=db.cuentaCorriente.find(y=>y.id===d.id);
            if(!x){ const e=new Error('Ese saldo ya no existe en la nube. Recargá la página (F5).'); e.code='pago-rechazado'; throw e; }
            x.monto=monto; x.fecha=fecha; x.concepto=concepto; x.obs=concepto; x.nota=nota; x.tipo='saldo_anterior'; x.vencimiento=isoLocal(venc);
            const pag=(db.pagosCC||[]).filter(p=>p.deudaId===x.id).reduce((a,p)=>a+p.monto,0);
            x.pagado=Math.round(pag*100)/100; x.estado=pag>=monto-0.5?'pagado':(pag>0?'parcial':'pendiente');
            return x.id;
          }
          if(!db.next) db.next={};
          const nid=Math.max(db.next.cc||1,_maxIdLista(db.cuentaCorriente)+1); db.next.cc=nid+1;
          db.cuentaCorriente.push({id:nid,clienteId:clienteId,ventaId:null,fecha:fecha,vencimiento:isoLocal(venc),concepto:concepto,obs:concepto,nota:nota,monto:monto,pagado:0,estado:'pendiente',tipo:'saldo_anterior'});
          return nid;
        }).then(function(r){ r.estadosNuevos={}; return r; });
      }, function(real){
        const cc=real.cuentaCorriente||[];
        return d ? cc.some(x=>x.id===d.id && x.monto===monto && x.fecha===fecha && x.concepto===concepto)
                 : cc.some(x=>!idsAntes.has(x.id) && x.clienteId===clienteId && x.monto===monto && x.fecha===fecha && x.tipo==='saldo_anterior');
      }, d?'corregir el saldo anterior':'guardar el saldo anterior');
    }finally{ btn.disabled=false; btn.textContent='Guardar'; }
    if(!out||!out.ok) return;
    cerrar(); _refrescarFichaCliente(clienteId);
    toast(d?'Saldo anterior corregido':'Saldo anterior guardado');
  };
}
async function borrarSaldoAnterior(clienteId, deudaId){
  const d=(db.cuentaCorriente||[]).find(x=>x.id===deudaId); if(!d){ toast('Ese saldo ya no existe'); return; }
  if((db.pagosCC||[]).some(p=>p.deudaId===deudaId)){ alert('Este saldo ya tiene pagos aplicados: no se puede borrar. Si el monto estaba mal, corregilo con ✏️.'); return; }
  if(!confirm('¿Borrar este saldo de '+fmt(d.monto)+'?')) return;
  const out=await correrOperacionCCSegura(function(){
    return _ejecutarOperacionGastoAtomica(function(){
      if((db.pagosCC||[]).some(p=>p.deudaId===deudaId)){ const e=new Error('Este saldo ya tiene pagos aplicados (desde otra computadora): no se borró.'); e.code='pago-rechazado'; throw e; }
      db.cuentaCorriente=(db.cuentaCorriente||[]).filter(x=>x.id!==deudaId);
      return deudaId;
    }).then(function(r){ r.estadosNuevos={}; return r; });
  }, function(real){ return !(real.cuentaCorriente||[]).some(x=>x.id===deudaId); }, 'borrar el saldo anterior');
  if(!out||!out.ok) return;
  _refrescarFichaCliente(clienteId);
  toast('Saldo borrado');
}
function abrirModalDeuda(){
  if(restaurarSiYaEstaMinimizado('modal-deuda')) return;
  llenarSelectClientesReq('cc-cliente');
  document.getElementById('cc-fecha').value=isoHoy();
  document.getElementById('cc-concepto').value='';document.getElementById('cc-monto').value='';
  const v=new Date();v.setDate(v.getDate()+30);
  document.getElementById('cc-vencimiento').value=isoLocal(v);
  abrirModal('modal-deuda');
}
// Carga de deuda manual SEGURA: el número de deuda sale de la nube y la deuda se agrega sobre los datos de la nube; esta computadora cambia recién cuand… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
async function guardarDeuda(){
  if(_ccOperacionEnCurso) return;
  const cid=document.getElementById('cc-cliente').value;
  if(!cid){alert('Por favor seleccioná un cliente.');return;}
  const monto=+document.getElementById('cc-monto').value||0;
  if(!monto){alert('Por favor ingresá un monto.');return;}
  const campos={clienteId:+cid,fecha:document.getElementById('cc-fecha').value,vencimiento:document.getElementById('cc-vencimiento').value,concepto:document.getElementById('cc-concepto').value||'Deuda manual',monto,pagado:0,estado:'pendiente',tipo:document.getElementById('cc-tipo').value};
  const idsAntes=new Set((db.cuentaCorriente||[]).map(function(x){return x.id;}));
  const btn=document.querySelector('#modal-deuda button[onclick="guardarDeuda()"]');
  const textoBtn=btn?btn.textContent:'';
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  let out;
  try{
    out = await correrOperacionCCSegura(function(){
      return _ejecutarOperacionGastoAtomica(function(){
        if(!db.cuentaCorriente) db.cuentaCorriente=[];
        if(!db.next) db.next={};
        const id=Math.max(db.next.cc||1,_maxIdLista(db.cuentaCorriente)+1);
        db.next.cc=id+1;
        db.cuentaCorriente.push(Object.assign({id:id},campos));
        return id;
      }).then(function(r){ r.estadosNuevos={}; return r; });
    }, function(real){
      return (real.cuentaCorriente||[]).some(function(x){
        return !idsAntes.has(x.id) && x.clienteId===campos.clienteId && x.monto===campos.monto && x.fecha===campos.fecha && x.concepto===campos.concepto && (x.tipo||'')===(campos.tipo||'');
      });
    }, 'registrar la deuda');
  }finally{
    if(btn){ btn.disabled=false; btn.textContent=textoBtn; }
  }
  if(!out.ok) return;
  cerrarModal('modal-deuda');renderCC();updateCCMetrics();toast('Deuda registrada');
}
function abrirModalPago(){
  if(restaurarSiYaEstaMinimizado('modal-pago')) return;
  llenarSelectClientesReq('pago-cliente');
  document.getElementById('pago-fecha').value=isoHoy();
  document.getElementById('pago-monto').value='';
  document.getElementById('pago-obs').value='';
  poblarFormaPagoTipoCtaCte('efectivo');
  // Paso 4: antes se ocultaba el selector de cuenta a mano acá, porque Efectivo nunca lo necesitaba (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  poblarCuentaCtaCte();
  document.getElementById('pago-canal-wrap').style.display='block';
  ajustarSoloMarcarPagoCliente(); // v136
  cargarDeudasCliente();
  abrirModal('modal-pago');
}
// Antes usaba el campo d.pagado guardado (podía quedar desactualizado si un pago no lo actualizó); ahora usa pendienteRealDeCuenta(), la misma cuenta co… (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function cargarDeudasCliente(){
  const cid=+document.getElementById('pago-cliente').value;
  const deudas=db.cuentaCorriente.filter(d=>d.clienteId===cid&&d.estado!=='pagado'&&!d.anulada);
  if(!deudas.length){
    document.getElementById('pago-deuda-id').innerHTML='<option value="">Sin deudas pendientes</option>';
    document.getElementById('pago-monto').value='';
    return;
  }
  const totalDeuda=deudas.reduce((a,d)=>a+pendienteRealDeCuenta(d),0);
  const opciones = deudas.length>1
    ? `<option value="total">💰 Toda la deuda — debe ${fmt(totalDeuda)}</option>`
    : '';
  document.getElementById('pago-deuda-id').innerHTML = opciones + deudas.map(d=>`<option value="${d.id}">${d.concepto || d.obs || 'Deuda'} — debe ${fmt(pendienteRealDeCuenta(d))}</option>`).join('');
  actualizarMontoDeuda();
}
// Mismo criterio que cargarDeudasCliente(): el monto que se autocompleta ahora sale de pendienteRealDeCuenta(), no del campo guardado (historial no publicado: 10-clientes-y-cuenta-corriente.md)
function actualizarMontoDeuda(){
  const cid=+document.getElementById('pago-cliente').value;
  const sel=document.getElementById('pago-deuda-id').value;
  if(sel==='total'){
    const deudas=db.cuentaCorriente.filter(d=>d.clienteId===cid&&d.estado!=='pagado'&&!d.anulada);
    const totalDeuda=deudas.reduce((a,d)=>a+pendienteRealDeCuenta(d),0);
    document.getElementById('pago-monto').value=totalDeuda;
  } else if(sel){
    const d=db.cuentaCorriente.find(x=>x.id===+sel);
    if(d) document.getElementById('pago-monto').value=pendienteRealDeCuenta(d);
  }
}
// ── DEUDA POR CLIENTE (ranking, mayor a menor) ──
let ccOrden = {campo:'monto', dir:'desc'};
function ordenarCCPorCliente(campo){
  if(ccOrden.campo===campo){
    ccOrden.dir = ccOrden.dir==='desc'?'asc':'desc';
  } else {
    ccOrden.campo = campo;
    ccOrden.dir = campo==='monto'?'desc':'asc';
  }
  renderCCPorCliente();
}
function renderCCPorCliente(){
  const cont=document.getElementById('cc-por-cliente');
  if(!cont) return;
  const porCliente={};
  db.cuentaCorriente.filter(d=>d.estado!=='pagado').forEach(d=>{
    const saldo=d.monto-d.pagado;
    if(saldo<=0) return;
    porCliente[d.clienteId]=(porCliente[d.clienteId]||0)+saldo;
  });
  let filas=Object.entries(porCliente).map(([cid,monto])=>{
    const cli=db.clientes.find(c=>c.id===+cid);
    return {id:+cid, nombre:cli?cli.nombre:'Cliente #'+cid, monto};
  });
  filas.sort((a,b)=>{
    let cmp = ccOrden.campo==='nombre' ? a.nombre.localeCompare(b.nombre) : a.monto-b.monto;
    return ccOrden.dir==='desc' ? -cmp : cmp;
  });
  ['nombre','monto'].forEach(campo=>{
    const el=document.getElementById('cc-sort-'+campo);
    if(el) el.textContent = ccOrden.campo===campo ? (ccOrden.dir==='desc'?'▼':'▲') : '';
  });
  cont.innerHTML = filas.map(f=>`<tr style="cursor:pointer" onclick="verCliente(${f.id})">
    <td style="font-weight:500;color:var(--blue-text)">${f.nombre}</td>
    <td style="font-family:'DM Mono',monospace;font-weight:600;color:var(--deuda)">${fmt(f.monto)}</td>
  </tr>`).join('') || '<tr><td colspan="2" class="empty">Sin clientes con deuda</td></tr>';
}

function renderCC(){
  renderCCPorCliente();
  const fcli=document.getElementById('fcc-cliente').value;
  const fest=document.getElementById('fcc-estado').value;
  const ft=document.getElementById('fcc-texto').value.toLowerCase();
  // Llenar filtro clientes
  const sel=document.getElementById('fcc-cliente');
  const prev=sel.value;
  sel.innerHTML='<option value="">Todos los clientes</option>'+db.clientes.map(c=>`<option value="${c.id}">${c.nombre}</option>`).join('');
  sel.value=prev;
  let lista=[...db.cuentaCorriente].reverse();
  if(fcli)lista=lista.filter(d=>d.clienteId===+fcli);
  if(fest)lista=lista.filter(d=>d.estado===fest);
  if(ft){lista=lista.filter(d=>{const c=db.clientes.find(x=>x.id===d.clienteId);return(c&&c.nombre.toLowerCase().includes(ft))||d.concepto.toLowerCase().includes(ft);});}
  document.getElementById('tabla-cc').innerHTML=lista.map(d=>{
    const cli=db.clientes.find(c=>c.id===d.clienteId);
    const saldo=d.monto-d.pagado;
    const hoy=new Date();const venc=new Date(d.vencimiento+'T00:00:00');
    const vencido=d.estado!=='pagado'&&venc<hoy;
    return`<tr>
      <td>${isoFecha(d.fecha)}</td>
      <td style="font-weight:500">${cli?cli.nombre:'—'}</td>
      <td>${d.concepto}</td>
      <td style="font-family:'DM Mono',monospace">${fmt(d.monto)}</td>
      <td style="font-family:'DM Mono',monospace;color:var(--green-text)">${fmt(d.pagado)}</td>
      <td style="font-family:'DM Mono',monospace;font-weight:600;color:${saldo>0?'var(--red-text)':'var(--green-text)'}">${fmt(saldo)}</td>
      <td style="${vencido?'color:var(--red-text);font-weight:500':''}">${isoFecha(d.vencimiento)}${vencido?' ⚠️':''}</td>
      <td><span class="badge ${d.estado==='pagado'?'badge-ok':d.estado==='parcial'?'badge-warn':'badge-danger'}">${d.estado}</span></td>
      <td>${d.estado!=='pagado'?`<button class="btn" style="padding:4px 10px;font-size:11px" onclick="pagoRapido(${d.id})">Cobrar</button>`:''}</td>
    </tr>`;
  }).join('')||'<tr><td colspan="9" class="empty">Sin movimientos en cuenta corriente</td></tr>';
}
function pagoRapido(did){
  const deuda=db.cuentaCorriente.find(d=>d.id===did);
  if(!deuda){ toast('Esa deuda ya no existe.'); return; }
  // Punto 2: antes esto cobraba SIEMPRE Local + Efectivo, sin preguntar nada (ni canal ni medio de pago) (historial no publicado: 10-clientes-y-cuenta-corriente.md)
  abrirModalPago();
  document.getElementById('pago-cliente').value = String(deuda.clienteId);
  cargarDeudasCliente();
  document.getElementById('pago-deuda-id').value = String(did);
  actualizarMontoDeuda();
}

