// LR Descartables — presupuestos remitos facturas
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── PRESUPUESTOS ──
function addItemPres(){addItemGeneric('pres-items','recalcPres');}
function addItemGeneric(contId,recalcFn){
  const cont=document.getElementById(contId);
  const uid='gi'+Date.now()+Math.random().toString(36).slice(2,5);
  const row=document.createElement('div');row.className='item-row-generico';
  row.innerHTML=`
    <div class="prod-search-wrap" style="position:relative">
      <input type="text" class="prod-buscar" data-uid="${uid}" data-recalc="${recalcFn}" placeholder="Buscar producto..." autocomplete="off" oninput="buscarProdGen(this)" onfocus="buscarProdGen(this)" onkeydown="onKeydownProdBuscarGen(event,this)" style="width:100%;height:34px;font-size:12px">
      <div class="prod-dropdown" id="dd-${uid}"></div>
      <input type="hidden" class="sel-producto" value="">
    </div>
    <div class="var-wrap-col" style="display:flex;align-items:center;gap:2px;min-width:0">
      <select class="sel-variante" onchange="onCambioVarianteGeneric(this,this.dataset.recalc);evitarRepetidoEnFila(this.closest('.item-row-generico'),'variante')" data-recalc="${recalcFn}" style="font-size:12px;height:34px;flex:1;min-width:0"><option value="">— variante —</option></select>
      <button type="button" class="btn-varias-variantes" style="display:none;flex-shrink:0;width:24px;height:26px;padding:0;font-size:12px;border:1px solid var(--border2);border-radius:5px;background:var(--surface);color:var(--text2);cursor:pointer" title="Agregar varias variantes de este producto" onclick="abrirPopupVariasVariantes(this,'generico','${contId}','${recalcFn}')">☑</button>
    </div>
    <input type="number" class="input-cant" value="1" min="1" oninput="${recalcFn}()" style="text-align:center;height:34px" placeholder="Cant.">
    <input type="number" class="input-precio" value="" min="0" placeholder="Precio $" oninput="${recalcFn}()" style="height:34px">
    <button class="btn btn-danger" style="padding:6px;height:34px" onclick="this.closest('.item-row-generico').remove();${recalcFn}()">✕</button>`;
  cont.appendChild(row);
}
function buscarProdGen(input){
  const uid=input.dataset.uid;
  const dd=document.getElementById('dd-'+uid);
  const q=input.value.toLowerCase().trim();
  if(!q){dd.style.display='none';return;}
  // v185: antes cortaba en 12 resultados y quedaban productos afuera (ej. "alumi" traía primero los de la categoría).
  // Ahora: primero los que tienen la palabra en el NOMBRE, después los de la categoría/código, y sin límite (como en Ventas).
  const _n=db.productos.filter(p=>p.nombre.toLowerCase().includes(q));
  const _o=db.productos.filter(p=>!p.nombre.toLowerCase().includes(q)&&(((p.cat||'').toLowerCase().includes(q))||(p.codigo&&p.codigo.toLowerCase().includes(q))));
  const matches=q.length>=2?_n.concat(_o):_n.concat(_o).slice(0,15);
  if(!matches.length){dd.style.display='none';return;}
  const recalcFn=input.dataset.recalc;
  dd.innerHTML=matches.map(p=>`<div class="prod-dropdown-item" onmousedown="seleccionarProdGen(event,'${uid}',${p.id},'${recalcFn}');evitarRepetidoTrasElegir('${uid}')"><span class="prod-nombre">${p.nombre}</span><span class="prod-cat">${p.cat||''}</span></div>`).join('');
  dd.style.display='block';
}
function seleccionarProdGen(e,uid,pid,recalcFn){
  e.preventDefault();
  const row=document.getElementById('dd-'+uid).closest('.item-row-generico');
  const p=db.productos.find(x=>x.id===pid);if(!p)return;
  row.querySelector('.prod-buscar').value=p.nombre;
  row.querySelector('.sel-producto').value=pid;
  document.getElementById('dd-'+uid).style.display='none';
  const selVar=row.querySelector('.sel-variante');
  let opts='';
  if(p.variantes&&p.variantes.length){
    opts=p.variantes.map(v=>`<option value="${v.id}" data-unidades="${v.unidades||1}" data-precio="${v.precio}">${v.nombre} — ${fmt(v.precio)}</option>`).join('');
  } else {
    opts=`<option value="base" data-unidades="1" data-precio="${p.precio}">Unidad — ${fmt(p.precio)}</option>`;
  }
  selVar.innerHTML=opts;
  const btnVarias=row.querySelector('.btn-varias-variantes');
  if(btnVarias) btnVarias.style.display=(p.variantes&&p.variantes.length>1)?'flex':'none';
  row.querySelector('.input-precio').value=p.variantes&&p.variantes.length?p.variantes[0].precio:p.precio;
  window[recalcFn]();
}
function onCambioProductoGeneric(sel,recalcFn){
  const row=sel.closest('.item-row-generico');
  const pid=+sel.value;
  const selVar=row.querySelector('.sel-variante');
  const inputPrecio=row.querySelector('.input-precio');
  const p=db.productos.find(x=>x.id===pid);
  if(!p){selVar.innerHTML='<option value="">—</option>';window[recalcFn]();return;}
  let opts=`<option value="base" data-unidades="1" data-precio="${p.precio}">Unidad — ${fmt(p.precio)}</option>`;
  if(p.variantes&&p.variantes.length){
    opts+=p.variantes.map(v=>`<option value="${v.id}" data-unidades="${v.unidades}" data-precio="${v.precio}">${v.nombre} — ${fmt(v.precio)}</option>`).join('');
  }
  selVar.innerHTML=opts;
  const firstOpt=selVar.options[0];
  inputPrecio.value=firstOpt?firstOpt.dataset.precio||p.precio:'';
  window[recalcFn]();
}
function onCambioVarianteGeneric(sel,recalcFn){
  const row=sel.closest('.item-row-generico');
  const opt=sel.options[sel.selectedIndex];
  if(opt&&opt.dataset.precio)row.querySelector('.input-precio').value=opt.dataset.precio;
  window[recalcFn]();
}
function recalcPres(){recalcGeneric('pres-items','pres-total');}
function recalcGeneric(contId,totalId){
  let tot=0;
  document.querySelectorAll('#'+contId+' .item-row-generico').forEach(row=>{
    const cant=+row.querySelector('.input-cant').value||1;
    const precio=+row.querySelector('.input-precio').value||0;
    tot+=cant*precio;
  });
  document.getElementById(totalId).textContent=fmt(tot);
}
function getItemsGeneric(contId){
  const items=[];
  document.querySelectorAll('#'+contId+' .item-row-generico').forEach(row=>{
    const pid=+row.querySelector('.sel-producto').value;
    const selVar=row.querySelector('.sel-variante');
    const varOpt=selVar?selVar.options[selVar.selectedIndex]:null;
    const unidades=varOpt&&varOpt.dataset.unidades?+varOpt.dataset.unidades:1;
    const varNombre=varOpt&&selVar.value!=='base'&&selVar.value?varOpt.textContent.split('—')[0].trim():'Unidad';
    const cantInp=row.querySelector('.input-cant');
    const precioInp=row.querySelector('.input-precio');
    const cant=cantInp?+cantInp.value||1:1;
    const precio=precioInp?+precioInp.value||0:0;
    if(pid&&precio>0)items.push({pid,cant,precio,subtotal:cant*precio,unidades,varNombre,unidadesTotal:cant*unidades});
  });
  return items;
}
function abrirModalPresupuesto(){
  if(restaurarSiYaEstaMinimizado('modal-presupuesto')) return;
  editPresId=null;
  document.getElementById('mpres-titulo').textContent='Nuevo presupuesto';
  llenarSelectClientes('pres-cliente');
  document.getElementById('pres-fecha').value=isoHoy();
  const v=new Date();v.setDate(v.getDate()+7);
  document.getElementById('pres-validez').value=isoLocal(v);
  document.getElementById('pres-items').innerHTML='';
  document.getElementById('pres-obs').value='';
  document.getElementById('pres-total').textContent='$0';
  addItemPres();
  abrirModal('modal-presupuesto');
}
function renderPresupuestos(){
  const fe=document.getElementById('fp-estado').value;
  const ft=document.getElementById('fp-texto').value.toLowerCase();
  // Actualizar vencidos
  const hoy=isoHoy();
  db.presupuestos.forEach(p=>{if(p.estado==='pendiente'&&p.validez<hoy)p.estado='vencido';});
  let lista=[...db.presupuestos].reverse();
  if(fe)lista=lista.filter(p=>p.estado===fe);
  if(ft)lista=lista.filter(p=>{const c=db.clientes.find(x=>x.id===p.clienteId);return c&&c.nombre.toLowerCase().includes(ft);});
  document.getElementById('tabla-presupuestos').innerHTML=lista.map(p=>{
    const cli=db.clientes.find(c=>c.id===p.clienteId);
    return`<tr>
      <td style="color:var(--text3);font-family:'DM Mono',monospace">PRES-${String(p.id).padStart(4,'0')}</td>
      <td>${isoFecha(p.fecha)}</td>
      <td style="font-weight:500">${cli?cli.nombre:'<span style="color:var(--text3)">Consumidor</span>'}</td>
      <td><span class="canal-indicator canal-${p.canal}">${p.canal==='local'?'Local':'Envíos'}</span></td>
      <td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(p.total)}</td>
      <td>${isoFecha(p.validez)}</td>
      <td><span class="badge doc-status-${p.estado}">${p.estado}</span></td>
      <td style="display:flex;gap:4px">
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="verPresupuesto(${p.id})">Ver</button>
        ${p.estado!=='vencido'?`<button class="btn btn-local" style="padding:4px 10px;font-size:11px" onclick="convertirPresVenta(${p.id})">→ Venta</button>`:''}
        <button class="btn btn-danger" style="padding:4px 8px;font-size:11px" onclick="eliminarPresupuesto(${p.id})" title="Eliminar presupuesto">✕</button>
      </td>
    </tr>`;
  }).join('')||'<tr><td colspan="8" class="empty">Sin presupuestos</td></tr>';
}
function eliminarPresupuesto(id){
  if(!confirm('¿Eliminar este presupuesto? Esta acción no se puede deshacer.'))return;
  db.presupuestos=db.presupuestos.filter(p=>p.id!==id);
  guardarDB();renderPresupuestos();toast('Presupuesto eliminado');
}
function verPresupuesto(id){
  const p=db.presupuestos.find(x=>x.id===id);if(!p)return;
  const cli=db.clientes.find(c=>c.id===p.clienteId);
  const html=`
    <div style="padding:8px 0">
      <div style="display:flex;justify-content:space-between;margin-bottom:20px">
        <div><h2 style="font-size:20px;font-weight:700">LR Descartables</h2><div style="color:var(--text2);font-size:13px">Sistema de Gestión</div></div>
        <div style="text-align:right"><div style="font-size:22px;font-weight:700;color:var(--text2)">PRESUPUESTO</div><div style="font-family:'DM Mono',monospace;font-size:14px">PRES-${String(p.id).padStart(4,'0')}</div></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;font-size:13px">
        <div><div style="font-size:11px;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Cliente</div><div style="font-weight:500">${cli?cli.nombre:'Consumidor final'}</div>${cli&&cli.dir?`<div style="color:var(--text2)">${cli.dir}</div>`:''}</div>
        <div style="text-align:right"><div style="font-size:11px;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Fechas</div><div>Emisión: <strong>${isoFecha(p.fecha)}</strong></div><div>Válido hasta: <strong>${isoFecha(p.validez)}</strong></div><div><span class="badge doc-status-${p.estado}">${p.estado}</span></div></div>
      </div>
      <table style="margin-bottom:16px"><thead><tr><th>Producto</th><th style="text-align:center">Cant.</th><th style="text-align:right">P. unit.</th><th style="text-align:right">Subtotal</th></tr></thead>
      <tbody>${p.items.map(i=>{const prod=db.productos.find(x=>x.id===i.pid);const varTxt=i.varNombre&&i.varNombre!=='Unidad'?` <span style="color:var(--text2);font-size:11px">(${i.varNombre})</span>`:'';return`<tr><td>${prod?prod.nombre:'Producto'}${varTxt}</td><td style="text-align:center">${i.cant}</td><td style="text-align:right;font-family:'DM Mono',monospace">${fmt(i.precio)}</td><td style="text-align:right;font-family:'DM Mono',monospace;font-weight:600">${fmt(i.subtotal)}</td></tr>`;}).join('')}</tbody></table>
      <div style="display:flex;justify-content:flex-end;margin-bottom:16px"><div style="background:var(--bg2);border-radius:var(--radius);padding:12px 20px;min-width:200px"><div style="display:flex;justify-content:space-between;font-size:16px;font-weight:700"><span>TOTAL</span><span style="font-family:'DM Mono',monospace">${fmt(p.total)}</span></div></div></div>
      ${p.obs?`<div style="border-top:1px solid var(--border);padding-top:12px;font-size:12px;color:var(--text2)"><strong>Observaciones:</strong> ${p.obs}</div>`:''}
    </div>`;
  document.getElementById('pres-preview-content').innerHTML=html;
  document.getElementById('btn-pres-convertir').onclick=()=>{convertirPresVenta(id);cerrarModal('modal-ver-presupuesto');};
  const btnEditar=document.getElementById('btn-pres-editar');
  if(btnEditar) btnEditar.onclick=()=>{cerrarModal('modal-ver-presupuesto');editarPresupuesto(id);};
  abrirModal('modal-ver-presupuesto');
}
function editarPresupuesto(id){
  const p=db.presupuestos.find(x=>x.id===id);if(!p)return;
  abrirModalPresupuesto();
  editPresId=id;
  document.getElementById('mpres-titulo').textContent='Editar presupuesto PRES-'+String(id).padStart(4,'0');
  document.getElementById('pres-cliente').value=p.clienteId||'';
  document.getElementById('pres-canal').value=p.canal||'local';
  document.getElementById('pres-fecha').value=p.fecha;
  document.getElementById('pres-validez').value=p.validez;
  document.getElementById('pres-obs').value=p.obs||'';
  const cont=document.getElementById('pres-items');
  cont.innerHTML='';
  p.items.forEach(item=>{
    addItemPres();
    const row=cont.lastElementChild;
    const buscarInp=row.querySelector('.prod-buscar');
    const selProd=row.querySelector('.sel-producto');
    const prod=db.productos.find(x=>x.id===item.pid);
    if(buscarInp&&prod) buscarInp.value=prod.nombre;
    if(selProd) selProd.value=item.pid;
    onCambioProductoGeneric(selProd,'recalcPres');
    const selVar=row.querySelector('.sel-variante');
    if(selVar){
      const opt=Array.from(selVar.options).find(o=>o.textContent.startsWith(item.varNombre));
      if(opt) selVar.value=opt.value;
    }
    row.querySelector('.input-cant').value=item.cant;
    row.querySelector('.input-precio').value=item.precio;
  });
  recalcPres();
}
function guardarPresupuesto(){
  const items=getItemsGeneric('pres-items');
  if(!items.length){alert('Agregá al menos un producto antes de continuar.');return;}
  const total=items.reduce((a,i)=>a+i.subtotal,0);
  const cid=document.getElementById('pres-cliente').value;
  if(editPresId){
    const p=db.presupuestos.find(x=>x.id===editPresId);
    if(p){
      p.canal=document.getElementById('pres-canal').value;
      p.fecha=document.getElementById('pres-fecha').value;
      p.validez=document.getElementById('pres-validez').value;
      p.clienteId=cid?+cid:null;
      p.items=items;
      p.total=total;
      p.obs=document.getElementById('pres-obs').value;
    }
  } else {
    const pres={id:db.next.pres++,canal:document.getElementById('pres-canal').value,fecha:document.getElementById('pres-fecha').value,validez:document.getElementById('pres-validez').value,clienteId:cid?+cid:null,items,total,obs:document.getElementById('pres-obs').value,estado:'pendiente'};
    db.presupuestos.push(pres);
  }
  editPresId=null;
  guardarDB();cerrarModal('modal-presupuesto');renderPresupuestos();toast('Presupuesto guardado');
}
// "Convertir en venta" ya no genera la venta directo: abre Venta Local precargada con los datos del presupuesto (cliente, productos, cantidades, precios… (historial no publicado: 11-presupuestos-remitos-facturas.md)
function convertirPresVenta(presId){
  const p=db.presupuestos.find(x=>x.id===presId);
  if(!p) return;
  const cli=db.clientes.find(c=>c.id===p.clienteId);
  // Traducción de unidades: en un presupuesto, "cantidad" son paquetes de esa variante y "precio" es el precio del paquete completo (ej (historial no publicado: 11-presupuestos-remitos-facturas.md)
  const itemsBorrador=(p.items||[]).map(function(i){
    const unidades=i.unidades||1;
    const cantidadReal=i.unidadesTotal!=null?i.unidadesTotal:(i.cant*unidades);
    const precioUnitario=Math.round((i.precio/unidades)*100)/100;
    const prod=db.productos.find(function(x){return x.id===i.pid;});
    return {
      pid:i.pid,
      prodNombre:prod?prod.nombre:'',
      varNombre:i.varNombre||'Unidad',
      cant:cantidadReal,
      precioUnit:precioUnitario,
      descuento:i.descuento||0
    };
  });
  const borrador={
    clienteId:p.clienteId||'',
    clienteNombre:cli?cli.nombre:'',
    listaPrecios:'general',
    fecha:isoHoy(),
    items:itemsBorrador,
    descuentoGeneral:0,
    estadoPago:'cobrada',
    pagoTipo:'',
    pagoCuenta:'',
    montoRecibido:'',
    splitRows:[],
    panelDeudaAbierto:false,
    generarRemitoLocal:false,
    envioDir:'',
    ventaEditId:null,
    modalVentaLogicaNueva:true
  };
  abrirModalVenta(p.canal||'local');
  aplicarBorradorAlModal(borrador);
  // Se fija DESPUÉS de aplicarBorradorAlModal/abrirModalVenta a
  // propósito — ambas cosas resetean este id de forma defensiva al
  // abrir el modal (ver el comentario en abrirModalVenta).
  ventaDesdePresupuestoId=presId;
  document.getElementById('mv-titulo').textContent='Nueva venta — desde presupuesto PRES-'+String(presId).padStart(4,'0');
  toast('Revisá y confirmá la venta — el presupuesto no se modifica hasta que la guardes');
}

// ── REMITOS ──
let _remEditBase = null;
let _remEditEnCurso = false;
function editarRemito(id){
  if(restaurarSiYaEstaMinimizado('modal-remito')) return;
  const r=db.remitos.find(x=>x.id===id);if(!r)return;
  const ventaDelRemito=(db.ventas||[]).find(function(v){return v.id===r.ventaId;});
  document.getElementById('rem-edit-id').value=id;
  document.getElementById('rem-dir').value=r.dir||'';
  document.getElementById('rem-fecha').value=(ventaDelRemito&&ventaDelRemito.fechaEnvio)||r.fechaEnvio||'';
  document.getElementById('rem-obs').value=r.obs||'';
  _remEditBase = {id:id, dir:r.dir||'', fechaEnvio:(ventaDelRemito&&ventaDelRemito.fechaEnvio)||r.fechaEnvio||'', obs:r.obs||''};
  abrirModal('modal-remito');
}
// Antes solo llamaba a guardarDB(), que EXCLUYE a propósito los remitos que ya viven en remitosNuevos de su guardado general (ver el filtro agregado en… (historial no publicado: 11-presupuestos-remitos-facturas.md)
async function editarRemitoAtomico(id, nuevos, base, nuevoLastModified){
  const remitoLocal = (db.remitos||[]).find(function(x){ return x.id===id; });
  const ventaIdLocal = remitoLocal ? remitoLocal.ventaId : null;
  const campos = ['dir','fechaEnvio','obs'];
  return await firestore.runTransaction(async function(transaction){
    // 1) LECTURAS
    const refRem = FS_REMITOS_NUEVOS.doc(String(id));
    const dRem = await transaction.get(refRem);
    let remServ = dRem.exists ? dRem.data() : null;
    const remEnNueva = !!remServ;
    const ventaId = remServ ? remServ.ventaId : ventaIdLocal;
    let refVenta = null, ventaServ = null, ventaEnNueva = false;
    if(ventaId!=null){
      refVenta = FS_VENTAS_NUEVAS.doc(String(ventaId));
      const dVenta = await transaction.get(refVenta);
      if(dVenta.exists){ ventaServ = dVenta.data(); ventaEnNueva = true; }
    }
    let datos = null;
    if(!remEnNueva || (ventaId!=null && !ventaEnNueva)){
      const dP = await transaction.get(FS_DOC);
      if(!dP.exists) throw new Error('No existe el documento principal (sistema/datos)');
      datos = dP.data();
    }
    if(!remServ) remServ = (datos.remitos||[]).find(function(x){ return x.id===id; }) || null;
    if(!remServ){ const e = new Error('El remito ya no existe'); e.code = 'remito-no-existe'; throw e; }
    if(ventaId!=null && !ventaServ) ventaServ = (datos.ventas||[]).find(function(x){ return x.id===ventaId; }) || null;
    const prevServidorLM = datos ? (datos._lastModified||0) : null;

    // 2) VERIFICACIÓN DE CONFLICTO: solo sobre lo que el usuario cambió.
    const eq = function(a,b){ return (a||'')===(b||''); };
    const fechaServ = (ventaServ && ventaServ.fechaEnvio) || remServ.fechaEnvio || '';
    const valorServ = {dir: remServ.dir||'', fechaEnvio: fechaServ, obs: remServ.obs||''};
    const cambiados = campos.filter(function(k){ return !eq(nuevos[k], base[k]); });
    const enConflicto = cambiados.filter(function(k){ return !eq(valorServ[k], base[k]) && !eq(valorServ[k], nuevos[k]); });
    if(enConflicto.length){
      const e = new Error('Otra computadora modificó este remito'); e.code = 'remito-conflicto';
      e.servidor = {dir: remServ.dir||'', fechaEnvio: fechaServ, obs: remServ.obs||'', campos: enConflicto, remitoId: id,
                    ventaId: ventaServ ? ventaId : null, remFecha: remServ.fechaEnvio||'', ventaFecha: ventaServ ? (ventaServ.fechaEnvio||'') : null};
      throw e;
    }

    // 3) ESCRITURAS — solo los campos cambiados que el servidor todavía no tiene
    const remPayload = {};
    cambiados.forEach(function(k){
      const actualRem = k==='fechaEnvio' ? (remServ.fechaEnvio||'') : (remServ[k]||'');
      if(!eq(actualRem, nuevos[k])) remPayload[k] = nuevos[k];
    });
    const ventaCambia = !!ventaServ && cambiados.indexOf('fechaEnvio')!==-1 && !eq(ventaServ.fechaEnvio, nuevos.fechaEnvio);
    const payloadPrincipal = {};
    if(Object.keys(remPayload).length){
      if(remEnNueva) transaction.update(refRem, remPayload);
      else payloadPrincipal.remitos = (datos.remitos||[]).map(function(x){ return x.id===id ? Object.assign({}, x, remPayload) : x; });
    }
    if(ventaCambia){
      if(ventaEnNueva) transaction.update(refVenta, {fechaEnvio: nuevos.fechaEnvio});
      else payloadPrincipal.ventas = (datos.ventas||[]).map(function(x){ return x.id===ventaId ? Object.assign({}, x, {fechaEnvio: nuevos.fechaEnvio}) : x; });
    }
    let lastModifiedEscrito = null;
    if(Object.keys(payloadPrincipal).length){
      lastModifiedEscrito = nuevoLastModified;
      payloadPrincipal._lastModified = nuevoLastModified;
      transaction.update(FS_DOC, payloadPrincipal);
    }
    const remFinal = Object.assign({}, remServ, remPayload);
    return {remitoId: id, ventaId: ventaServ ? ventaId : null,
            dir: remFinal.dir||'', obs: remFinal.obs||'', remFecha: remFinal.fechaEnvio||'',
            ventaFecha: ventaServ ? (ventaCambia ? nuevos.fechaEnvio : (ventaServ.fechaEnvio||'')) : null,
            lastModifiedEscrito: lastModifiedEscrito,
            servidorEstabaAlDia: prevServidorLM===null ? null : (prevServidorLM <= (db._lastModified||0))};
  });
}
// Refleja en esta computadora lo que YA está confirmado en Firebase.
function reflejarEdicionRemitoLocal(r){
  const campos = function(o){
    o.dir = r.dir; o.obs = r.obs;
    if((o.fechaEnvio||'') !== r.remFecha) o.fechaEnvio = r.remFecha;
  };
  if(remitosNuevosPorId.has(r.remitoId)){
    const c = Object.assign({}, remitosNuevosPorId.get(r.remitoId)); campos(c); remitosNuevosPorId.set(r.remitoId, c);
  } else {
    const hr = remitosHistoricos.find(function(x){ return x.id===r.remitoId; }); if(hr) campos(hr);
  }
  if(r.ventaId!=null && r.ventaFecha!=null){
    if(ventasNuevasPorId.has(r.ventaId)){
      const c = Object.assign({}, ventasNuevasPorId.get(r.ventaId));
      if((c.fechaEnvio||'')!==r.ventaFecha) c.fechaEnvio = r.ventaFecha;
      ventasNuevasPorId.set(r.ventaId, c);
    } else {
      const hv = ventasHistoricas.find(function(x){ return x.id===r.ventaId; });
      if(hv && (hv.fechaEnvio||'')!==r.ventaFecha) hv.fechaEnvio = r.ventaFecha;
    }
  }
  reconstruirVentasUnificadas();
  reconstruirRemitosUnificados();
  // Solo se adelanta el reloj local si esta computadora estaba al día (ver v128).
  if(r.lastModifiedEscrito && r.servidorEstabaAlDia) db._lastModified = r.lastModifiedEscrito;
  try{ localStorage.setItem(KEY, JSON.stringify(db)); }catch(e){}
}
// Tras un error que NO prueba que no se guardó: se consulta Firebase.
// Devuelve los valores reales del remito, o null si no se pudo consultar.
async function leerRemitoEnServidor(id, ventaIdLocal){
  try{
    const dR = await FS_REMITOS_NUEVOS.doc(String(id)).get();
    let rem = dR.exists ? dR.data() : null;
    let datos = null;
    if(!rem){
      const dP = await FS_DOC.get(); if(!dP.exists) return null;
      datos = dP.data(); rem = (datos.remitos||[]).find(function(x){ return x.id===id; }) || null;
    }
    if(!rem) return {noExiste:true};
    const vid = rem.ventaId!=null ? rem.ventaId : ventaIdLocal;
    let venta = null;
    if(vid!=null){
      const dV = await FS_VENTAS_NUEVAS.doc(String(vid)).get();
      if(dV.exists) venta = dV.data();
      else {
        if(!datos){ const dP2 = await FS_DOC.get(); if(!dP2.exists) return null; datos = dP2.data(); }
        venta = (datos.ventas||[]).find(function(x){ return x.id===vid; }) || null;
      }
    }
    return {dir: rem.dir||'', obs: rem.obs||'', fechaEnvio: (venta && venta.fechaEnvio) || rem.fechaEnvio || '',
            remFecha: rem.fechaEnvio||'', ventaFecha: venta ? (venta.fechaEnvio||'') : null, ventaId: venta ? vid : null};
  }catch(e){ return null; }
}
async function guardarEditRemito(){
  if(_remEditEnCurso) return; // doble clic: la primera operación sigue en curso
  const id=+document.getElementById('rem-edit-id').value;
  const rLocal=db.remitos.find(x=>x.id===id);if(!rLocal)return;
  const nuevos={
    dir: document.getElementById('rem-dir').value,
    fechaEnvio: document.getElementById('rem-fecha').value,
    obs: document.getElementById('rem-obs').value
  };
  // Base = lo que se vio al abrir el modal; si falta (no debería), lo que hay hoy en esta computadora.
  let base = (_remEditBase && _remEditBase.id===id) ? _remEditBase : null;
  if(!base){
    const vl=(db.ventas||[]).find(function(v){return v.id===rLocal.ventaId;});
    base={id:id, dir:rLocal.dir||'', fechaEnvio:(vl&&vl.fechaEnvio)||rLocal.fechaEnvio||'', obs:rLocal.obs||''};
  }
  if(nuevos.dir===base.dir && nuevos.fechaEnvio===base.fechaEnvio && nuevos.obs===base.obs){
    // Nada que guardar: no se escribe nada en Firebase.
    _remEditBase=null; cerrarModal('modal-remito'); toast('Sin cambios');
    return;
  }
  const btn=document.querySelector('#modal-remito button[onclick="guardarEditRemito()"]');
  _remEditEnCurso=true;
  if(btn){ btn.disabled=true; btn.textContent='Guardando...'; }
  const terminarOk=function(){
    _remEditBase=null;
    cerrarModal('modal-remito');renderRemitos();
    if(typeof renderEnvios==='function' && document.getElementById('s-envios')) renderEnvios();
    toast('Remito actualizado');
  };
  try{
    const r = await editarRemitoAtomico(id, nuevos, base, Date.now());
    reflejarEdicionRemitoLocal(r);
    terminarOk();
  }catch(e){
    if(e && e.code==='remito-conflicto'){
      const sv=e.servidor;
      // Los datos del servidor están confirmados: se reflejan acá. Lo que el usuario escribió sigue en el formulario.
      reflejarEdicionRemitoLocal({remitoId:sv.remitoId, ventaId:sv.ventaId, dir:sv.dir, obs:sv.obs, remFecha:sv.remFecha, ventaFecha:sv.ventaFecha, lastModifiedEscrito:null});
      _remEditBase = {id:id, dir:sv.dir, fechaEnvio:sv.fechaEnvio, obs:sv.obs};
      renderRemitos();
      if(typeof renderEnvios==='function' && document.getElementById('s-envios')) renderEnvios();
      const nombres={dir:'la dirección',fechaEnvio:'la fecha de envío',obs:'las observaciones'};
      const lista=sv.campos.map(function(k){return nombres[k];}).join(', ');
      if(confirm('Otra computadora modificó '+lista+' de este remito mientras lo tenías abierto. No se guardó nada.\n\nAceptar = volver a cargar los datos actuales en el formulario (se descarta lo que escribiste).\nCancelar = mantener lo que escribiste; si volvés a Guardar, se reemplazará lo que cambió la otra computadora.')){
        document.getElementById('rem-dir').value=sv.dir;
        document.getElementById('rem-fecha').value=sv.fechaEnvio;
        document.getElementById('rem-obs').value=sv.obs;
      }
    } else if(e && e.code==='remito-no-existe'){
      renderRemitos();
      alert('Este remito ya no existe en la nube (puede haberse eliminado desde otra computadora). No se guardó nada.');
    } else {
      console.error('No se pudo guardar la edición del remito #'+id+':', e);
      const certeza = clasificarErrorBatch(e);
      if(certeza==='no_se_aplico' || (e && e.code==='aborted')){
        alert('No se pudieron guardar los cambios del remito (revisá tu conexión a internet). No se guardó nada — podés volver a intentarlo.');
      } else {
        // Incierto: NO se asume nada — se consulta Firebase.
        const real = await leerRemitoEnServidor(id, rLocal.ventaId);
        const aplicado = real && !real.noExiste && real.dir===nuevos.dir && real.obs===nuevos.obs && real.fechaEnvio===nuevos.fechaEnvio;
        if(aplicado){
          reflejarEdicionRemitoLocal({remitoId:id, ventaId:real.ventaId, dir:real.dir, obs:real.obs, remFecha:real.remFecha, ventaFecha:real.ventaFecha, lastModifiedEscrito:null});
          terminarOk();
        } else if(real && !real.noExiste){
          alert('No se pudieron guardar los cambios del remito: la conexión falló y se verificó en la nube que NO se guardó nada. Podés volver a intentarlo.');
        } else {
          alert('No se pudo confirmar si los cambios llegaron a la nube (se perdió la conexión y no se pudo verificar). Esta computadora no cambió nada. Cerrá este formulario, recargá la página y revisá el remito antes de repetirlo.');
        }
      }
    }
  }finally{
    _remEditEnCurso=false;
    if(btn){ btn.disabled=false; btn.textContent='Guardar'; }
  }
}
function renderRemitos(){
  const fe=document.getElementById('fr-estado').value;
  const ft=document.getElementById('fr-texto').value.toLowerCase();
  const fd=document.getElementById('fr-fecha-desde').value;
  const fh=document.getElementById('fr-fecha-hasta').value;
  let lista=[...db.remitos].reverse();
  if(fe)lista=lista.filter(r=>r.estado===fe);
  if(ft)lista=lista.filter(r=>{const c=db.clientes.find(x=>x.id===r.clienteId);return c&&c.nombre.toLowerCase().includes(ft);});
  if(fd)lista=lista.filter(r=>r.fecha>=fd);
  if(fh)lista=lista.filter(r=>r.fecha<=fh);
  document.getElementById('tabla-remitos').innerHTML=lista.map(r=>{
    const cli=db.clientes.find(c=>c.id===r.clienteId);
    return`<tr>
      <td style="color:var(--text3);font-family:'DM Mono',monospace">REM-${String(r.id).padStart(4,'0')}</td>
      <td>${isoFecha(r.fecha)}</td>
      <td style="color:var(--text3);font-family:'DM Mono',monospace">${r.ventaId?`#${r.ventaId}`:'—'}</td>
      <td style="font-weight:500">${cli?cli.nombre:'<span style="color:var(--text3)">Consumidor</span>'}</td>
      <td style="color:var(--text2);font-size:12px">${r.dir||'<span style="color:var(--text3)">Sin dirección</span>'}</td>
      <td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(r.total)}</td>
      <td><span class="badge doc-status-${r.estado}">${r.estado}</span></td>
      <td style="display:flex;gap:4px;flex-wrap:wrap">
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="verRemito(${r.id})">🖨️ Ver</button>
        ${r.estado==='emitido'?`<button class="btn btn-local" style="padding:4px 10px;font-size:11px" onclick="marcarEntregado(${r.id})">✓ Entregado</button>`:''}
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="editarRemito(${r.id})">✏️ Dir.</button>
      </td>
    </tr>`;
  }).join('')||'<tr><td colspan="8" class="empty">Sin remitos — se generan al registrar ventas de envío</td></tr>';
}
// Mismo criterio que guardarEditRemito() de arriba… (historial no publicado: 11-presupuestos-remitos-facturas.md)
async function marcarEntregado(id){
  const r=db.remitos.find(x=>x.id===id);if(!r)return;
  const venta = r.ventaId!=null ? (db.ventas||[]).find(x=>x.id===r.ventaId) : null;
  if(venta){
    await marcarEnvioEstado(venta.id,'entregado');
    renderRemitos();
    return;
  }
  if(!esRemitoEnColeccionNueva(r)){
    alert('Este remito no tiene una venta asociada y es anterior al sistema nuevo: no se puede marcar como entregado de forma segura desde acá.');
    return;
  }
  try{
    await FS_REMITOS_NUEVOS.doc(String(id)).update({estado:'entregado'});
  }catch(e){
    console.error('No se pudo sincronizar el remito #'+id+' con Firestore:', e);
    alert('No se pudo marcar el remito como entregado (revisá tu conexión). No se aplicó ningún cambio — probá de nuevo en un momento.');
    return;
  }
  remitosNuevosPorId.set(id, Object.assign({}, remitosNuevosPorId.get(id)||r, {estado:'entregado'}));
  reconstruirRemitosUnificados();
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
  renderRemitos();toast('Remito marcado como entregado');
}
function verRemito(id){
  const r=db.remitos.find(x=>x.id===id);if(!r)return;
  const cli=db.clientes.find(c=>c.id===r.clienteId);
  const html=`
    <div style="padding:8px 0">
      <div style="display:flex;justify-content:space-between;margin-bottom:20px">
        <div><h2 style="font-size:20px;font-weight:700">LR Descartables</h2><div style="color:var(--text2);font-size:13px">Descartables al por mayor y menor</div></div>
        <div style="text-align:right"><div style="font-size:22px;font-weight:700;color:var(--text2)">REMITO</div><div style="font-family:'DM Mono',monospace;font-size:14px">REM-${String(r.id).padStart(4,'0')}</div>${r.ventaId?`<div style="font-size:11px;color:var(--text3)">Venta #${r.ventaId}</div>`:''}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;font-size:13px">
        <div>
          <div style="font-size:11px;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Destinatario</div>
          <div style="font-weight:600;font-size:14px">${cli?cli.nombre:'Consumidor final'}</div>
          ${r.dir?`<div style="color:var(--text2);margin-top:2px">📍 ${r.dir}</div>`:''}
          ${cli&&cli.tel?`<div style="color:var(--text2)">📞 ${cli.tel}</div>`:''}
        </div>
        <div style="text-align:right">
          <div style="font-size:11px;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Datos del envío</div>
          <div>Fecha: <strong>${isoFecha(r.fecha)}</strong></div>
          ${(()=>{const _vr=(db.ventas||[]).find(x=>x.id===r.ventaId); const _fe=(_vr&&_vr.fechaEnvio)||r.fechaEnvio||''; return _fe?`<div>Fecha de envío: <strong>${isoFecha(_fe)}</strong></div>`:'';})()}
          <div>Pago: <strong>${r.pago}</strong></div>
          <div style="margin-top:6px"><span class="badge doc-status-${r.estado}">${r.estado}</span></div>
        </div>
      </div>
      <table style="margin-bottom:16px">
        <thead><tr><th>Producto</th><th style="text-align:center">Cant.</th><th style="text-align:center">Variante</th><th style="text-align:right">P. unit.</th><th style="text-align:right">Subtotal</th></tr></thead>
        <tbody>${r.items.map(i=>{
          const prod=db.productos.find(x=>x.id===i.pid);
          return`<tr>
            <td>${prod?prod.nombre:'Producto'}</td>
            <td style="text-align:center">${i.cant}</td>
            <td style="text-align:center;color:var(--text2)">${i.varNombre||'Unidad'}</td>
            <td style="text-align:right;font-family:'DM Mono',monospace">${fmt(i.precio)}</td>
            <td style="text-align:right;font-family:'DM Mono',monospace;font-weight:600">${fmt(i.subtotal)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      <div style="display:flex;justify-content:flex-end;margin-bottom:16px">
        <div style="background:var(--bg2);border-radius:var(--radius);padding:14px 22px;min-width:220px">
          <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:700">
            <span>TOTAL</span><span style="font-family:'DM Mono',monospace">${fmt(r.total)}</span>
          </div>
        </div>
      </div>
      ${r.obs?`<div style="border-top:1px solid var(--border);padding-top:10px;font-size:12px;color:var(--text2);margin-bottom:20px"><strong>Obs:</strong> ${r.obs}</div>`:''}
      <div style="margin-top:36px;display:grid;grid-template-columns:1fr 1fr;gap:60px;font-size:12px;color:var(--text2)">
        <div style="text-align:center;border-top:1.5px solid var(--border2);padding-top:8px">Firma y aclaración receptor</div>
        <div style="text-align:center;border-top:1.5px solid var(--border2);padding-top:8px">Firma entregador</div>
      </div>
    </div>`;
  document.getElementById('rem-preview-content').innerHTML=html;
  abrirModal('modal-ver-remito');
}

// ── REPORTES ──
function parsearFechaVenta(fechaStr){
  if(!fechaStr) return null;
  if(fechaStr.indexOf('/')!==-1){
    // Histórico: DD/MM/YYYY
    const p=fechaStr.split('/');
    return new Date(+p[2], +p[1]-1, +p[0]);
  }
  // Actual: YYYY-MM-DD (ISO, sin hora)
  const p=fechaStr.split('-');
  return new Date(+p[0], +p[1]-1, +p[2]);
}
function getVentasPeriodo(){
  const periodo=document.getElementById('rep-periodo').value;
  const ahora=new Date();
  let desde,hasta=new Date(ahora);hasta.setHours(23,59,59);
  if(periodo==='hoy'){desde=new Date(ahora);desde.setHours(0,0,0,0);}
  else if(periodo==='semana'){desde=new Date(ahora);desde.setDate(ahora.getDate()-ahora.getDay()+1);desde.setHours(0,0,0,0);}
  else if(periodo==='mes'){desde=new Date(ahora.getFullYear(),ahora.getMonth(),1);}
  else if(periodo==='mes_ant'){desde=new Date(ahora.getFullYear(),ahora.getMonth()-1,1);hasta=new Date(ahora.getFullYear(),ahora.getMonth(),0,23,59,59);}
  else if(periodo==='año'){desde=new Date(ahora.getFullYear(),0,1);}
  return db.ventas.filter(v=>{
    if(v.estado==='anulada')return false;
    if(v.esCierreCaja)return false; // "cierre de caja" viejo guardado como venta falsa — no es una venta real
    const d=parsearFechaVenta(v.fecha);
    if(!d||isNaN(d.getTime()))return false;
    return d>=desde&&d<=hasta;
  });
}
function renderReportes(){
  const ventas=getVentasPeriodo();
  const total=ventas.reduce((a,v)=>a+v.total,0);
  const local=ventas.filter(v=>v.canal==='local').reduce((a,v)=>a+v.total,0);
  const envios=ventas.filter(v=>v.canal==='envios').reduce((a,v)=>a+v.total,0);
  const ticketProm=ventas.length?total/ventas.length:0;

  document.getElementById('rep-metrics').innerHTML=`
    <div class="metric" style="--metric-color:#1a1a18"><div class="lbl">Ventas totales</div><div class="val">${fmt(total)}</div><div class="sub">${ventas.length} operaciones</div></div>
    <div class="metric" style="--metric-color:var(--local)"><div class="lbl">Local</div><div class="val">${fmt(local)}</div><div class="sub">${ventas.filter(v=>v.canal==='local').length} ventas</div></div>
    <div class="metric" style="--metric-color:var(--envios)"><div class="lbl">Envíos</div><div class="val">${fmt(envios)}</div><div class="sub">${ventas.filter(v=>v.canal==='envios').length} ventas</div></div>
    <div class="metric" style="--metric-color:#7c5c00"><div class="lbl">Ticket promedio</div><div class="val">${fmt(ticketProm)}</div><div class="sub">Por operación</div></div>
  `;

  // Chart canal
  const maxCanal=Math.max(local,envios)||1;
  document.getElementById('rep-chart-canal').innerHTML=`<div class="chart-bar-wrap">
    ${barRow('Local',local,maxCanal,'#1D9E75')}
    ${barRow('Envíos',envios,maxCanal,'#534AB7')}
  </div>`;

  // Chart formas de pago
  const pagoMap={};
  ventas.forEach(v=>{pagoMap[v.pago]=(pagoMap[v.pago]||0)+v.total;});
  const maxPago=Math.max(...Object.values(pagoMap))||1;
  const pagoColors=['#1c1b18','#1D9E75','#534AB7','#BA7517','#E05B2B'];
  document.getElementById('rep-chart-pago').innerHTML=`<div class="chart-bar-wrap">${Object.entries(pagoMap).sort((a,b)=>b[1]-a[1]).map(([k,v],i)=>barRow(k,v,maxPago,pagoColors[i%pagoColors.length])).join('')}</div>`;

  // Chart productos más vendidos
  const prodMap={};
  ventas.forEach(v=>v.items.forEach(i=>{if(!prodMap[i.pid])prodMap[i.pid]={cant:0,total:0};prodMap[i.pid].cant+=i.cant;prodMap[i.pid].total+=i.subtotal;}));
  const topProd=Object.entries(prodMap).sort((a,b)=>b[1].total-a[1].total).slice(0,6);
  const maxProd=topProd.length?topProd[0][1].total:1;
  document.getElementById('rep-chart-productos').innerHTML=topProd.length?`<div class="chart-bar-wrap">${topProd.map(([pid,d])=>{const p=db.productos.find(x=>x.id===+pid);return barRow(p?p.nombre.substring(0,20)+'...':pid,d.total,maxProd,'#1c1b18',`${d.cant} uds`);}).join('')}</div>`:'<div class="empty">Sin datos</div>';

  // Chart clientes top
  const cliMap={};
  ventas.forEach(v=>{if(v.clienteId){if(!cliMap[v.clienteId])cliMap[v.clienteId]=0;cliMap[v.clienteId]+=v.total;}});
  const topCli=Object.entries(cliMap).sort((a,b)=>b[1]-a[1]).slice(0,6);
  const maxCli=topCli.length?topCli[0][1]:1;
  document.getElementById('rep-chart-clientes').innerHTML=topCli.length?`<div class="chart-bar-wrap">${topCli.map(([cid,tot])=>{const c=db.clientes.find(x=>x.id===+cid);return barRow(c?c.nombre.substring(0,20):cid,tot,maxCli,'#534AB7');}).join('')}</div>`:'<div class="empty">Sin datos con clientes identificados</div>';

  // Evolución 7 días
  const dias=[];
  for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);dias.push(d.toLocaleDateString('es-AR'));}
  const evol=dias.map(d=>({dia:d,total:db.ventas.filter(v=>v.fecha===d&&v.estado!=='anulada'&&!v.esCierreCaja).reduce((a,v)=>a+v.total,0)}));
  const maxEvol=Math.max(...evol.map(d=>d.total))||1;
  document.getElementById('rep-chart-evolucion').innerHTML=`
    <div style="display:flex;align-items:flex-end;gap:8px;height:100px;padding:8px 0">
      ${evol.map(d=>{
        const h=Math.max(4,Math.round(d.total/maxEvol*80));
        const esFin=new Date(d.dia.split('/').reverse().join('-')).getDay();
        return`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
          <div style="font-size:10px;color:var(--text3);font-family:'DM Mono',monospace">${fmt(d.total).replace('$','')}</div>
          <div style="width:100%;height:${h}px;background:${d.total>0?'var(--accent)':'var(--bg3)'};border-radius:4px 4px 0 0;transition:height .4s"></div>
          <div style="font-size:10px;color:var(--text3)">${d.dia.split('/').slice(0,2).join('/')}</div>
        </div>`;
      }).join('')}
    </div>
  `;
}
function barRow(label,val,max,color,extra=''){
  const pct=Math.round(val/max*100);
  return`<div class="chart-bar-row">
    <div class="chart-bar-label" title="${label}">${label}</div>
    <div class="chart-bar-track"><div class="chart-bar-fill" style="width:${pct}%;background:${color}">${pct>15?extra:'&nbsp;'}</div></div>
    <div class="chart-bar-val">${fmt(val)}</div>
  </div>`;
}

// ── FACTURAS ──
function abrirModalFactura(){
  if(restaurarSiYaEstaMinimizado('modal-factura')) return;
  llenarSelectClientes('f-cliente');
  document.getElementById('f-fecha').value=isoHoy();
  document.getElementById('f-monto').value='';
  document.getElementById('f-obs').value='';
  abrirModal('modal-factura');
}
function guardarFactura(){
  const monto=+document.getElementById('f-monto').value||0;
  if(!monto){alert('Por favor ingresá un monto.');return;}
  const cid=document.getElementById('f-cliente').value;
  const cli=cid?db.clientes.find(c=>c.id===+cid):null;
  db.facturas.push({id:db.next.f++,tipo:document.getElementById('f-tipo').value,canal:document.getElementById('f-canal').value,fecha:document.getElementById('f-fecha').value,clienteId:cid||null,cliente:cli?cli.nombre:'Consumidor final',monto,obs:document.getElementById('f-obs').value});
  guardarDB();cerrarModal('modal-factura');renderFacturas();toast('Factura registrada');
}
function renderFacturas(){
  document.getElementById('tabla-facturas').innerHTML=[...db.facturas].reverse().map(f=>`<tr>
    <td style="color:var(--text3);font-family:'DM Mono',monospace">#${f.id}</td>
    <td><span class="badge badge-info">Tipo ${f.tipo}</span></td>
    <td>${isoFecha(f.fecha)}</td>
    <td><span class="canal-indicator canal-${f.canal}">${f.canal==='local'?'Local':'Envíos'}</span></td>
    <td style="font-weight:500">${f.cliente}</td>
    <td style="font-weight:600;font-family:'DM Mono',monospace">${fmt(f.monto)}</td>
    <td><span class="badge badge-ok">registrada</span></td>
  </tr>`).join('')||'<tr><td colspan="7" class="empty">Sin facturas</td></tr>';
}


let editEncId=null;

function abrirModalEncargo(id){
  if(restaurarSiYaEstaMinimizado('modal-encargo')) return;
  editEncId=id||null;
  document.getElementById('menc-titulo').textContent=id?'Editar encargo':'Nuevo encargo';
  llenarSelectClientes('enc-cliente');
  const v=new Date();v.setDate(v.getDate()+7);
  document.getElementById('enc-fecha-limite').value=isoLocal(v);
  document.getElementById('enc-prod-buscar').value='';
  document.getElementById('enc-prod-id').value='';
  document.getElementById('enc-cantidad').value=1;
  document.getElementById('enc-monto').value='';
  document.getElementById('enc-pago').value='no';
  document.getElementById('enc-vendedor').value='';
  document.getElementById('enc-notas').value='';
  if(id){
    const enc=(db.encargos||[]).find(e=>e.id===id);if(!enc)return;
    document.getElementById('enc-cliente').value=enc.clienteId||'';
    document.getElementById('enc-prod-buscar').value=enc.productoNombre||'';
    document.getElementById('enc-prod-id').value=enc.productoId||'';
    document.getElementById('enc-cantidad').value=enc.cantidad;
    document.getElementById('enc-monto').value=enc.monto||'';
    document.getElementById('enc-pago').value=enc.pago;
    document.getElementById('enc-vendedor').value=enc.vendedor||'';
    document.getElementById('enc-fecha-limite').value=enc.fechaLimite||'';
    document.getElementById('enc-notas').value=enc.notas||'';
  }
  abrirModal('modal-encargo');
}


function eliminarProducto(id){
  if(!confirm('¿Eliminar este producto?'))return;
  db.productos=db.productos.filter(p=>p.id!==id);
  guardarDB();renderStock();toast('Producto eliminado');
}


function borrarTodosProductos(){
  if(!confirm('¿Restaurar productos desde el catálogo base? Se van a reemplazar los productos actuales.'))return;
  db.productos=PRODUCTOS_BASE.map(function(p){return Object.assign({},p);});
  db.next.p=PRODUCTOS_BASE.length+1;
  guardarDB();
  renderStock();
  toast('Productos restaurados desde el catálogo');
}


// Lista de precios con la que se hizo una venta: se guarda en la venta (listaId, solo si no es la general) y se restaura al editarla (historial no publicado: 11-presupuestos-remitos-facturas.md)
function listaIdVentaActual(){
  var sel=document.getElementById('v-lista-precios');
  var val=sel?sel.value:'general';
  return (val&&val!=='general'&&!isNaN(+val))?+val:null;
}
function inferirListaDeVenta(v){
  var listas=db.listasPrecios||[], items=v.items||[];
  if(!items.length||!listas.length) return null;
  var nueva=!!v.cantidadUnidadesReales;
  for(var k=0;k<listas.length;k++){
    var l=listas[k];
    var todo=items.every(function(i){
      var it=(l.items||[]).find(function(x){return x.pid===i.pid;});
      if(!it) return false;
      var p=db.productos.find(function(x){return x.id===i.pid;});
      return (it.variantes||[]).some(function(vr){
        if(vr.nombre!==i.varNombre) return false;
        var pv=p&&p.variantes?p.variantes.find(function(x){return String(x.id)===String(vr.vid);}):null;
        var un=nueva?((pv&&pv.unidades)||1):1;
        return Math.abs(vr.precio/un-i.precio)<0.02;
      });
    });
    if(todo) return l.id;
  }
  return null;
}
// v168 — Precio de un ítem guardado ANTES de su descuento por renglón.
// Ventas nuevas: precioLista. Ventas viejas: se recalcula desde el precio rebajado.
function _precioSinDescuento(i){
  if(i.precioLista!=null) return +i.precioLista;
  const d=+i.descuento||0;
  if(d<=0 || d>=100) return +i.precio;
  // desde el subtotal guardado (exacto): subtotal = precio original × (1 − d) × cantidad
  let base = (+i.subtotal>0 && +i.cant>0) ? (+i.subtotal)/((+i.cant)*(1-d/100)) : (+i.precio)/(1-d/100);
  // si un precio ENTERO cercano da exactamente el subtotal guardado, es ese (los subtotales se redondean)
  if(+i.subtotal>0 && +i.cant>0){
    const desdePrecio=(+i.precio)/(1-d/100);
    const cand=[];
    for(let n=Math.round(base)-3;n<=Math.round(base)+3;n++){ if(n>0 && Math.round(n*(1-d/100)*(+i.cant))===Math.round(+i.subtotal)) cand.push(n); }
    if(cand.length){ cand.sort((a,b)=>Math.abs(a-desdePrecio)-Math.abs(b-desdePrecio)); return cand[0]; }
  }
  base = Math.round(base*100)/100;
  if(Math.abs(base-Math.round(base))<0.05) base=Math.round(base);
  return base;
}
function abrirEditarVenta(id){
  const v=db.ventas.find(function(x){return x.id===id;});
  if(!v)return;
  if(v.diferenciaPerdonada>0){
    const sigue=confirm('Esta venta tiene '+fmt(v.diferenciaPerdonada)+' de diferencia perdonada registrada.\n\nSi la editás, ese dato se puede perder o quedar desactualizado.\n\n¿Querés continuar de todas formas?');
    if(!sigue) return;
  }
  ventaCanal=v.canal;
  abrirModalVenta(v.canal);
  // Se fija DESPUÉS de abrirModalVenta a propósito: esa función ahora resetea ventaEditId=null de forma defensiva al abrir (ver su comentario), así que fi… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  ventaEditId=id;
  // abrirModalVenta ahora precarga la fecha de envío con hoy; al EDITAR una venta existente se muestra la fecha que ya tiene (la edición no la modifica)… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  { const _fe=document.getElementById('v-fecha-envio'); if(_fe) _fe.value=v.fechaEnvio||''; }
  // Este campo nunca se leyó al guardar una edición (queda huérfano — aplicarEdicionVenta no lo toca), así que escribir algo ahí no cambiaba nada y podía… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  const dirWrapEdicion=document.getElementById('v-envio-dir-wrap');
  if(dirWrapEdicion) dirWrapEdicion.style.display='none';
  // Esta venta puntual decide con qué lógica se edita, no la apertura del modal en general (historial no publicado: 11-presupuestos-remitos-facturas.md)
  modalVentaLogicaNueva=!!v.cantidadUnidadesReales;
  document.getElementById('mv-titulo').textContent='Editar venta #'+id;
  const btnConf=document.getElementById('btn-confirmar-venta');
  if(btnConf)btnConf.textContent='Guardar cambios';
  const cli=db.clientes.find(function(c){return c.id===v.clienteId;});
  const buscarEl=document.getElementById('v-cliente-buscar');
  const clienteEl=document.getElementById('v-cliente');
  if(buscarEl)buscarEl.value=cli?cli.nombre:'Consumidor final';
  if(clienteEl)clienteEl.value=v.clienteId||'';
  document.getElementById('v-estado-pago').value=v.estado;
  if(v.estado==='cobrada'){
    const pagosParaPrefill = (v.pagos && v.pagos.length) ? v.pagos : reconstruirPagosLegacy(v);
    const p0 = pagosParaPrefill[0];
    poblarFormaPagoTipoVenta(p0?p0.formaPagoId:null);
    if(p0){
      poblarCuentaVenta();
      const valorCuenta0 = p0.formaPagoId==='pago_directo_tercero' ? p0.terceroDestino : p0.cuentaId;
      if(valorCuenta0) document.getElementById('v-pago-cuenta').value=valorCuenta0;
      const tipoSel=document.getElementById('v-pago-tipo');
      tipoSel.style.borderColor='var(--border2)';tipoSel.style.color='var(--text)';tipoSel.style.fontStyle='normal';
    }
    pagosParaPrefill.slice(1).forEach(function(p){
      const valorCuenta = p.formaPagoId==='pago_directo_tercero' ? p.terceroDestino : p.cuentaId;
      agregarFormaPagoVenta(p.monto, p.formaPagoId, valorCuenta);
    });
  } else {
    poblarFormaPagoTipoVenta();
  }
  document.getElementById('v-pago-tipo-wrap').style.display = v.estado==='pendiente' ? 'none' : 'block';
  { const _sw=document.getElementById('v-pago-split-wrap'); if(_sw) _sw.style.display = v.estado==='pendiente' ? 'none' : 'flex'; } // v143
  if(v.estado==='pendiente') document.getElementById('v-pago-cuenta-wrap').style.display='none';
  document.getElementById('v-items').innerHTML='';
  var _ventaEsListaEsp=false; // v155: solo las ventas de lista especial se muestran en paquetes al editarlas
  try{ _ventaEsListaEsp=!!(v.listaId||inferirListaDeVenta(v)); }catch(e){}
  (v.items||[]).forEach(function(i){
    const p=db.productos.find(function(x){return x.id===i.pid;});
    if(!p)return;
    addItem();
    const rows=document.querySelectorAll('#v-items .venta-item-row');
    const row=rows[rows.length-1];
    row.querySelector('.prod-buscar').value=p.nombre;
    row.querySelector('.sel-producto').value=p.id;
    let varOpts='';
    if(!p.variantes||!p.variantes.length){
      varOpts='<option value="base" data-unidades="1" data-precio="'+p.precio+'" selected>Unidad</option>';
    } else {
      varOpts=p.variantes.map(function(v2){
        var sel=v2.nombre===i.varNombre?' selected':'';
        return '<option value="'+v2.id+'" data-unidades="'+(v2.unidades||1)+'" data-precio="'+v2.precio+'"'+sel+'>'+v2.nombre+'</option>';
      }).join('');
    }
    row.querySelector('.sel-variante').innerHTML=varOpts;
    // venta guardada en unidades (lógica nueva): se muestra en paquetes de su variante… (historial no publicado: 11-presupuestos-remitos-facturas.md)
    var _uEd=+i.unidades||1;
    if(modalVentaLogicaNueva && _uEd>1 && i.cant>0 && _ventaEsListaEsp){
      var _paq=Math.round((i.cant/_uEd)*10000)/10000;
      row.querySelector('.input-cant').value=_paq;
      const precioUnitInp0=row.querySelector('.input-precio-unit');
      if(precioUnitInp0) precioUnitInp0.value = i.descuento ? Math.round(_precioSinDescuento(i)*_uEd*100)/100 : Math.round((i.subtotal/_paq)*100)/100;
    } else {
    row.querySelector('.input-cant').value=i.cant;
    const precioUnitInp=row.querySelector('.input-precio-unit');
    // v168: con descuento, i.precio ya viene rebajado; en el campo va el precio ANTES del descuento
    // (si no, el % se aplicaba dos veces al abrir la venta y al sacarlo no volvía al precio original)
    if(precioUnitInp) precioUnitInp.value = i.descuento ? Math.round(_precioSinDescuento(i)*100)/100 : i.precio;
    }
    const descInp=row.querySelector('.input-descuento-item');
    if(descInp&&i.descuento) descInp.value=i.descuento;
  });
  // Restaurar la lista de precios de la venta (para que al agregar productos aparezcan los de esa lista)… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  try{
    var _lid=v.listaId||null, _inferida=false;
    if(!_lid){ _lid=inferirListaDeVenta(v); _inferida=!!_lid; }
    var _selL=document.getElementById('v-lista-precios');
    if(_lid && _selL && (db.listasPrecios||[]).some(function(l){return l.id===+_lid;})){
      _selL.value=String(_lid);
      var _ln=(db.listasPrecios||[]).find(function(l){return l.id===+_lid;});
      if(_inferida) toast('Lista de precios de esta venta: '+(_ln.nombre||''));
    }
    actualizarBloqueoListaVenta();
    document.querySelectorAll('#v-items .venta-item-row').forEach(function(r){ r.dataset.modoPaq=ventaModoPaquetes()?'1':'0'; }); // v155
  }catch(e){ console.warn('lista de la venta',e); }
  recalcTotal();
}
function guardarEditVenta(){
  var id=+document.getElementById('ev-id').value;
  var v=db.ventas.find(function(x){return x.id===id;});
  if(!v)return;
  var nuevoEstado=document.getElementById('ev-estado').value;
  if(v.estado==='pendiente'&&nuevoEstado==='cobrada'){
    var cc=db.cuentaCorriente.find(function(c){return c.ventaId===id&&c.estado!=='pagado';});
    if(cc){cc.pagado=cc.monto;cc.estado='pagado';}
  }
  v.estado=nuevoEstado;
  v.pago=document.getElementById('ev-pago').value;
  v.total=+document.getElementById('ev-total').value||v.total;
  v.obs=document.getElementById('ev-obs').value;
  guardarDB();cerrarModal('modal-editar-venta');renderVentas();updateInicio();
  if(typeof renderPanelCaja==='function') renderPanelCaja('local');
  toast('Venta actualizada');
}
// v180: botón "Editar" del comprobante. Si se vino desde la ficha de un cliente, se cierra la ficha
// para que la venta quede adelante, y al terminar se vuelve a abrir (ver cerrarModal).
let _volverAFichaCliente=null;
function editarVentaDesdeComprobante(){
  const b=document.getElementById('btn-editar-desde-comp');
  const id=b ? +b.dataset.ventaId : 0;
  const v=(db.ventas||[]).find(function(x){return x.id===id;});
  if(!v){ alert('No se encontró la venta.'); return; }
  if(v.estado==='anulada'){ alert('Esta venta está anulada: no se puede editar.'); return; }
  const ficha=document.getElementById('modal-ver-cliente');
  const fichaAbierta=!!(ficha && ficha.classList.contains('open'));
  cerrarModal('modal-comprobante-venta');
  const mc=document.getElementById('modal-comprobante-venta'); if(mc) mc.style.zIndex='';
  if(fichaAbierta){ cerrarModal('modal-ver-cliente'); }
  abrirEditarVenta(id);
  // solo si la ventana de edición realmente se abrió, se recuerda volver a la ficha
  const mv=document.getElementById('modal-venta');
  if(fichaAbierta && v.clienteId && mv && mv.classList.contains('open')) _volverAFichaCliente=v.clienteId;
  else if(fichaAbierta && v.clienteId) setTimeout(function(){ verCliente(v.clienteId); },60);
}
let _verComprobanteActual=null; // {id, canal} — venta actualmente mostrada en el modal de comprobante, para el menú Imprimir
function verComprobanteVenta(id){
  var v=db.ventas.find(function(x){return x.id===id;});
  if(!v)return;
  var cli=db.clientes.find(function(c){return c.id===v.clienteId;});
  _verComprobanteActual={id:v.id, canal:v.canal};
  mostrarComprobanteEnvio(v,cli);
}
// Busca, SOLO PARA MOSTRAR (no muta nada, no vuelve a calcular ningún monto), si junto con esta venta se cobró también una deuda anterior — y de ser así… (historial no publicado: 11-presupuestos-remitos-facturas.md)
function obtenerCobroDeudaAnteriorDeVenta(ventaId){
  const cobros = (db.cobrosCC||[]).filter(c=>c.ventaCombinadaId===ventaId && !c.revertido);
  if(!cobros.length) return null;
  let montoCapital=0, montoRecargo=0;
  const medios=[]; // [{medio, monto, recargo}]
  cobros.forEach(cobro=>{
    montoCapital += cobro.montoTotal||0;
    montoRecargo += cobro.montoRecargoTotal||0;
    const pago = cobro.pago;
    if(!pago) return;
    if(pago.formaPagoId==='combinado' && pago.detalle && pago.detalle.length){
      pago.detalle.forEach(sub=>{
        medios.push({medio: medioLegacyDesdePago(sub), monto: sub.monto, recargo: sub.recargo?sub.recargo.montoRecargo:0});
      });
    } else {
      medios.push({medio: medioLegacyDesdePago(pago), monto: pago.monto, recargo: pago.recargo?pago.recargo.montoRecargo:0});
    }
  });
  montoCapital=Math.round(montoCapital*100)/100;
  montoRecargo=Math.round(montoRecargo*100)/100;
  return {montoCapital, montoRecargo, medios};
}
// Solo para MOSTRAR en remito/ticket: si un renglón se vendió en unidades pero es un múltiplo exacto de su paquete (ej (historial no publicado: 11-presupuestos-remitos-facturas.md)
function cantPrecioParaMostrar(v,i){
  try{
    var u=+i.unidades||1;
    if(v&&v.cantidadUnidadesReales && u>1 && !i.descuento && i.cant>=u && i.cant%u===0 && (v.listaId||inferirListaDeVenta(v))){ // v155: solo ventas de lista especial
      var paq=i.cant/u;
      var pu=i.subtotal/paq;
      if(Math.abs(pu*paq-i.subtotal)<0.5) return {cant:paq, precio:Math.round(pu*100)/100};
    }
  }catch(e){}
  return {cant:i.cant, precio:i.precio};
}
function construirTicketLocalHTML(v,cli){
  var itemsHtml=(v.items||[]).map(function(i){
    var p=db.productos.find(function(x){return x.id===i.pid;});
    var nombre=p?p.nombre:'-';
    var variante=i.varNombre&&i.varNombre!=='Unidad'?' ('+i.varNombre+')':'';
    var linea=nombre+variante;
    // Impresión térmica clarita: se cambiaron los grises (#555/#888) a negro y se pasó a negrita el texto funcional (nombre de producto, cantidad/precio, cl… (historial no publicado: 11-presupuestos-remitos-facturas.md)
    return '<div style="margin:6px 0"><span style="font-weight:600">'+linea+'</span><br>'+
      '<span style="display:flex;justify-content:space-between;gap:6px;font-weight:600">'+
      '<span>'+cantPrecioParaMostrar(v,i).cant+' x '+fmt(cantPrecioParaMostrar(v,i).precio)+(i.descuento?'  <span style="color:#000;font-size:11px;font-weight:400">(-'+i.descuento+'%)</span>':'')+'</span>'+
      '<span style="white-space:nowrap">'+fmt(i.subtotal)+'</span></span></div>'+
      '<div style="border-top:1px dashed #999;margin:4px 0"></div>';
  }).join('');

  var descGenHtml='';
  if(v.descuentoGeneral&&v.descuentoGeneral>0){
    var sinDesc=v.items.reduce(function(a,i){return a+i.subtotal;},0);
    descGenHtml='<div style="display:flex;justify-content:space-between;font-size:12px;color:#000;margin-bottom:4px">'+
      '<span>Descuento general ('+v.descuentoGeneral+'%)</span>'+
      '<span>-'+fmt(sinDesc-v.total)+'</span></div>';
  }

  // Recargo de la VENTA (sigue leyendo v.pagos, nunca modifica v.total) + lo que se cobró de DEUDA ANTERIOR junto con esta venta (leído de db.cobrosCC vía… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  var totalRecargoVentaTicket=0;
  (v.pagos||[]).forEach(function(p){ if(p.recargo) totalRecargoVentaTicket+=p.recargo.montoRecargo; });
  totalRecargoVentaTicket=Math.round(totalRecargoVentaTicket*100)/100;
  var deudaInfoTicket = obtenerCobroDeudaAnteriorDeVenta(v.id);
  var hayDeudaTicket = !!deudaInfoTicket;
  var totalRecargoCombinadoTicket = Math.round((totalRecargoVentaTicket + (hayDeudaTicket?deudaInfoTicket.montoRecargo:0))*100)/100;
  var totalCobradoHoyTicket = Math.round((v.total + totalRecargoVentaTicket + (hayDeudaTicket?(deudaInfoTicket.montoCapital+deudaInfoTicket.montoRecargo):0))*100)/100;

  var recargoHtml = totalRecargoVentaTicket>0
    ? '<div style="display:flex;justify-content:space-between;font-size:12px;color:#000;margin-bottom:4px">'+
      '<span>Recargo tarjeta de crédito (esta venta)</span><span>+'+fmt(totalRecargoVentaTicket)+'</span></div>'
    : '';
  var deudaHtmlTicket = hayDeudaTicket
    ? '<div style="border-top:1px dashed #999;margin:6px 0;padding-top:4px">'+
      '<div style="display:flex;justify-content:space-between;font-size:12px;color:#000"><span>Deuda anterior cobrada hoy</span><span>+'+fmt(deudaInfoTicket.montoCapital)+'</span></div>'+
      (deudaInfoTicket.montoRecargo>0 ? '<div style="display:flex;justify-content:space-between;font-size:12px;color:#000"><span>Recargo tarjeta (deuda anterior)</span><span>+'+fmt(deudaInfoTicket.montoRecargo)+'</span></div>' : '')+
      '</div>'
    : '';
  var totalCobradoHtmlTicket = (totalRecargoVentaTicket>0 || hayDeudaTicket)
    ? '<div style="display:flex;justify-content:space-between;font-size:14px;font-weight:700;margin-bottom:4px;border-top:1px dashed #999;padding-top:4px"><span>TOTAL COBRADO HOY</span><span>'+fmt(totalCobradoHoyTicket)+'</span></div>'
    : '';
  // Medios de pago: solo se detalla cuando hay algo más que contar que un
  // único medio simple (pago combinado de la venta, o deuda anterior
  // involucrada) — el "Pago: {v.pago}" de siempre alcanza para el caso
  // simple y no se toca.
  var medioLinesTicket = [];
  if(v.pagos && v.pagos.length>1){
    v.pagos.forEach(function(p){ medioLinesTicket.push(medioLegacyDesdePago(p)+': '+fmt(p.monto)+(p.recargo&&p.recargo.montoRecargo>0?' (+'+fmt(p.recargo.montoRecargo)+' recargo)':'')); });
  }
  if(hayDeudaTicket){
    deudaInfoTicket.medios.forEach(function(m){ medioLinesTicket.push(m.medio+' (deuda anterior): '+fmt(m.monto)+(m.recargo>0?' (+'+fmt(m.recargo)+' recargo)':'')); });
  }
  var mediosHtmlTicket = medioLinesTicket.length
    ? '<div style="font-size:10px;color:#000;margin:4px 0 8px">'+medioLinesTicket.join('<br>')+'</div>'
    : '';

  // v174: ticket nuevo — Wp desde Configuración, "TICKET N°" + "No válido como factura",
  // fecha dd/mm/aaaa, cliente solo si la venta tiene uno, sin emoji (la térmica no lo imprime).
  var cfgT=db.config||{};
  var wpT=String(cfgT.negWp||'3518181085').trim();
  var dirT=String(cfgT.negDir||'Av. Gandhi 224, Córdoba').trim();
  return '<div style="font-family:\'Courier New\',monospace;max-width:340px;margin:0 auto;padding:16px 20px;font-size:13px;line-height:1.45;background:#fff;color:#000">'+
    '<div style="text-align:center;margin-bottom:8px">'+
    '<div style="font-size:16px;font-weight:700;letter-spacing:1px">LR DESCARTABLES</div>'+
    '<div style="font-size:12px;font-weight:600">'+dirT+'</div>'+
    (wpT?'<div style="font-size:12px;font-weight:600">Wp: '+wpT+'</div>':'')+'</div>'+
    '<div style="border-top:3px double #000;border-bottom:3px double #000;padding:5px 0;text-align:center;margin-bottom:8px">'+
    '<div style="font-size:15px;font-weight:700;letter-spacing:1px">TICKET N° '+String(v.id).padStart(6,'0')+'</div>'+
    '<div style="font-size:11px;font-weight:600">No válido como factura</div>'+
    '<div style="font-size:12px;font-weight:600;margin-top:3px">'+fechaARFicha(v.fecha)+(v.hora?'  '+v.hora:'')+'</div>'+
    (cli?'<div style="font-size:12px;font-weight:700">Cliente: '+cli.nombre+'</div>':'')+
    (v.pago?'<div style="font-size:12px;font-weight:600">Pago: '+v.pago+'</div>':(v.estado==='pendiente'?'<div style="font-size:12px;font-weight:600">A cuenta corriente</div>':''))+'</div>'+
    '<div style="border-bottom:1px dashed #999;margin-bottom:6px">'+itemsHtml+'</div>'+
    descGenHtml+
    // El total nunca se corta: el número va siempre en un renglón y, si es muy largo, la letra se achica.
    '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;white-space:nowrap;font-size:'+(fmt(v.total).length<=9?18:(fmt(v.total).length<=11?15:13))+'px;font-weight:700;margin:4px 0 8px">'+
    '<span>TOTAL</span><span>'+fmt(v.total)+'</span></div>'+
    recargoHtml+
    deudaHtmlTicket+
    totalCobradoHtmlTicket+
    mediosHtmlTicket+
    '<div style="border-top:3px double #333;padding-top:8px;text-align:center;font-size:12px;color:#000;font-weight:700">¡Gracias por elegirnos!</div>'+
    '</div>';
}
function mostrarTicketLocal(v,cli){
  { const _be=document.getElementById('btn-editar-desde-comp'); if(_be){ _be.style.display = (v && v.id && v.estado!=='anulada') ? '' : 'none'; _be.dataset.ventaId = v && v.id ? v.id : ''; } } // v180
  document.getElementById('comprobante-venta-content').innerHTML=construirTicketLocalHTML(v,cli);
  abrirModal('modal-comprobante-venta');
}
// Este comprobante (el de la tabla ancha, usado para Envíos) no mostraba en ningún lado que un producto tenía descuento: el precio unitario ya viene con… (historial no publicado: 11-presupuestos-remitos-facturas.md)
function mostrarComprobanteEnvio(v,cli){
  { const _be=document.getElementById('btn-editar-desde-comp'); if(_be){ _be.style.display = (v && v.id && v.estado!=='anulada') ? '' : 'none'; _be.dataset.ventaId = v && v.id ? v.id : ''; } } // v180
  var num=String(v.id).padStart(4,'0');
  var rows=(v.items||[]).map(function(i){
    var p=db.productos.find(function(x){return x.id===i.pid;});
    var nom=(p?p.nombre:'-')+(i.varNombre&&i.varNombre!=='Unidad'?' ('+i.varNombre+')':'');
    var descTag=i.descuento?'<br><span style="font-size:10px;font-weight:400;color:#555">(-'+i.descuento+'%)</span>':'';
    return '<tr><td style="padding:8px 10px;border-right:1px solid #000;border-bottom:1px solid #ddd">'+nom+'</td>'+
      '<td style="padding:8px 10px;text-align:center;border-right:1px solid #000;border-bottom:1px solid #ddd">'+cantPrecioParaMostrar(v,i).cant+'</td>'+
      '<td style="padding:8px 10px;text-align:right;border-right:1px solid #000;border-bottom:1px solid #ddd">'+fmt(cantPrecioParaMostrar(v,i).precio)+descTag+'</td>'+
      '<td style="padding:8px 10px;text-align:right;border-bottom:1px solid #ddd">'+fmt(i.subtotal)+'</td></tr>';
  }).join('');
  var descGenRow='';
  if(v.descuentoGeneral&&v.descuentoGeneral>0){
    var sinDesc=(v.items||[]).reduce(function(a,i){return a+i.subtotal;},0);
    descGenRow='<tr><td colspan="3" style="padding:6px 10px;text-align:right;border-right:1px solid #000">Descuento general ('+v.descuentoGeneral+'%)</td>'+
      '<td style="padding:6px 10px;text-align:right">-'+fmt(sinDesc-v.total)+'</td></tr>';
  }
  // mismo criterio que construirTicketLocalHTML: recargo de la VENTA (v.pagos) + deuda anterior cobrada junto con esta venta (leída de db.cobrosCC, nunca… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  var totalRecargoVentaEnvio=0;
  (v.pagos||[]).forEach(function(p){ if(p.recargo) totalRecargoVentaEnvio+=p.recargo.montoRecargo; });
  totalRecargoVentaEnvio=Math.round(totalRecargoVentaEnvio*100)/100;
  var deudaInfoEnvio = obtenerCobroDeudaAnteriorDeVenta(v.id);
  var hayDeudaEnvio = !!deudaInfoEnvio;
  var totalCobradoHoyEnvio = Math.round((v.total + totalRecargoVentaEnvio + (hayDeudaEnvio?(deudaInfoEnvio.montoCapital+deudaInfoEnvio.montoRecargo):0))*100)/100;
  var recargoRowEnvio = totalRecargoVentaEnvio>0
    ? '<tr><td colspan="3" style="padding:6px 10px;text-align:right;border-right:1px solid #000">Recargo tarjeta de crédito (esta venta)</td>'+
      '<td style="padding:6px 10px;text-align:right">+'+fmt(totalRecargoVentaEnvio)+'</td></tr>'
    : '';
  var deudaRowEnvio = hayDeudaEnvio
    ? '<tr><td colspan="3" style="padding:6px 10px;text-align:right;border-right:1px solid #000">Deuda anterior cobrada hoy</td>'+
      '<td style="padding:6px 10px;text-align:right">+'+fmt(deudaInfoEnvio.montoCapital)+'</td></tr>'+
      (deudaInfoEnvio.montoRecargo>0 ? '<tr><td colspan="3" style="padding:6px 10px;text-align:right;border-right:1px solid #000">Recargo tarjeta (deuda anterior)</td>'+
        '<td style="padding:6px 10px;text-align:right">+'+fmt(deudaInfoEnvio.montoRecargo)+'</td></tr>' : '')
    : '';
  var totalCobradoRowEnvio = (totalRecargoVentaEnvio>0 || hayDeudaEnvio)
    ? '<tr style="font-weight:700"><td colspan="3" style="padding:6px 10px;text-align:right;border-right:1px solid #000;border-top:1px solid #000">TOTAL COBRADO HOY</td>'+
      '<td style="padding:6px 10px;text-align:right;border-top:1px solid #000">'+fmt(totalCobradoHoyEnvio)+'</td></tr>'
    : '';
  // Dirección de entrega y fecha de envío en el comprobante/remito de Envíos: cada línea aparece SOLO si tiene dato (sin dirección = no se muestra)… (historial no publicado: 11-presupuestos-remitos-facturas.md)
  var remDelComprobante=(db.remitos||[]).find(function(r){return r.ventaId===v.id;});
  var dirComprobante=(remDelComprobante&&remDelComprobante.dir)||'';
  var fechaEnvioComprobante=v.fechaEnvio||(remDelComprobante&&remDelComprobante.fechaEnvio)||'';
  var datosEnvioComprobanteHTML=
    (dirComprobante?'<div style="padding:8px 12px;border-bottom:1px solid #000"><strong>Dirección de entrega:</strong> '+dirComprobante+'</div>':'')+
    (fechaEnvioComprobante?'<div style="padding:8px 12px;border-bottom:1px solid #000"><strong>Fecha de envío:</strong> '+isoFecha(fechaEnvioComprobante)+'</div>':'');
  document.getElementById('comprobante-venta-content').innerHTML=
    '<div style="font-family:Arial,sans-serif;font-size:13px">'+
    '<div style="border:2px solid #000">'+
    '<div style="text-align:center;padding:10px;border-bottom:2px solid #000;font-size:18px;font-weight:700">COMPROBANTE DE VENTA</div>'+
    '<div style="display:grid;grid-template-columns:1fr 80px 1fr;border-bottom:1px solid #000">'+
    '<div style="padding:10px 12px;border-right:1px solid #000;display:flex;align-items:center;gap:10px">'+
    '<img src="data:image/jpeg;base64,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" style="width:44px;height:44px;object-fit:contain">'+
    '<div><div style="font-weight:700;font-size:14px">DESCARTABLES LR</div>'+
    '<div style="font-size:10px;color:#555">Av. Gandhi 224, Córdoba</div>'+
    '<div style="font-size:10px;color:#555">Wp 3518181085</div></div></div>'+
    '<div style="padding:12px;text-align:center;border-right:1px solid #000;font-size:42px;font-weight:700;display:flex;align-items:center;justify-content:center">X</div>'+
    '<div style="padding:12px;text-align:right"><div style="font-size:20px;font-weight:700">#'+num+'</div>'+
    '<div style="font-size:11px;color:#555">'+v.fecha+' '+v.hora+'</div></div></div>'+
    '<div style="padding:8px 12px;border-bottom:1px solid #000"><strong>Cliente:</strong> '+(cli?cli.nombre:'Consumidor final')+'</div>'+
    datosEnvioComprobanteHTML+
    '</div>'+
    '<table style="width:100%;border-collapse:collapse;border:2px solid #000;border-top:none">'+
    '<thead><tr style="background:#e0e0e0">'+
    '<th style="padding:8px 10px;text-align:left;border-right:1px solid #000;border-bottom:1px solid #000">Producto</th>'+
    '<th style="padding:8px 10px;text-align:center;border-right:1px solid #000;border-bottom:1px solid #000;width:70px">Cant.</th>'+
    '<th style="padding:8px 10px;text-align:right;border-right:1px solid #000;border-bottom:1px solid #000;width:110px">P. unit.</th>'+
    '<th style="padding:8px 10px;text-align:right;border-bottom:1px solid #000;width:110px">Subtotal</th>'+
    '</tr></thead><tbody>'+rows+'</tbody>'+
    '<tfoot>'+descGenRow+'<tr style="background:#f0f0f0;font-weight:700">'+
    '<td colspan="3" style="padding:8px 10px;border-right:1px solid #000;border-top:2px solid #000">TOTAL VENTA</td>'+
    '<td style="padding:8px 10px;text-align:right;border-top:2px solid #000">'+fmt(v.total)+'</td>'+
    '</tr>'+recargoRowEnvio+deudaRowEnvio+totalCobradoRowEnvio+'</tfoot></table>'+
    '</div>';
  abrirModal('modal-comprobante-venta');
}


