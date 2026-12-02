// LR Descartables — productos stock
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── STOCK ──
// Producto base — costo/precio/margen bidireccional en los 3 sentidos,
// EXACTAMENTE la misma lógica y fórmulas que ya usan las variantes de
// abajo (costoVariante/onCambioPrecioVariante/onCambioMargenVariante),
// aplicada al producto en sí en lugar de a una fila de variante.
// Precio -> recalcula margen (no toca costo)
function onCambioPrecioBase(){
  const p=+document.getElementById('p-precio').value||0;
  const c=+document.getElementById('p-costo').value||0;
  const margenInp=document.getElementById('p-margen');
  margenInp.value = c>0 ? Math.round((p/c-1)*100) : '';
  renderVariantesAlert();
}
// Margen -> recalcula precio (no toca costo), mismo redondeo a la
// centena que usan las variantes.
function onCambioMargenBase(){
  const m=+document.getElementById('p-margen').value||0;
  const c=+document.getElementById('p-costo').value||0;
  if(c>0) document.getElementById('p-precio').value=Math.ceil(c*(1+m/100)/100)*100;
}
// Costo -> recalcula precio usando el margen ACTUAL (no toca el margen),
// y además recalcula el precio de cada variante preservando su margen
// individual (comportamiento de v036, sin cambios acá).
function onCambioCostoBase(){
  const c=+document.getElementById('p-costo').value||0;
  const margenInp=document.getElementById('p-margen');
  if(margenInp.value!==''){
    const m=+margenInp.value||0;
    if(c>0) document.getElementById('p-precio').value=Math.ceil(c*(1+m/100)/100)*100;
  }
  recalcularPreciosVariantesDesdeCosto();
  renderVariantesAlert();
}
function renderVariantesAlert(){
  const lista=document.getElementById('p-variantes-lista');
  const alerta=document.getElementById('p-variantes-alert');
  if(lista&&lista.children.length>0){alerta.style.display='flex';}else{alerta.style.display='none';}
}
function addVariante(v){
  const cont=document.getElementById('p-variantes-lista');
  const vid='var_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
  const row=document.createElement('div');row.className='variante-row';row.dataset.vid=vid;
  row.innerHTML=`
    <div><label>Nombre variante</label><input type="text" placeholder="Ej: Paquete x10, Caja x50" value="${v?v.nombre:''}" class="var-nombre" style="width:100%"></div>
    <div><label>Unidades base</label><input type="number" min="1" value="${v?v.unidades:10}" class="var-unidades" style="width:100%" title="Cuántas unidades base representa esta variante" oninput="onCambioUnidadesVariante(this)"></div>
    <div><label>Precio venta ($)</label><input type="number" min="0" value="${v?v.precio:''}" class="var-precio" placeholder="0" style="width:100%" oninput="onCambioPrecioVariante(this)"></div>
    <div><label>Margen (%)</label><input type="number" step="1" value="${v&&v.margen?v.margen:''}" class="var-margen" placeholder="0" style="width:100%" oninput="onCambioMargenVariante(this)"></div>
    <button class="btn btn-danger" style="padding:6px;height:32px;margin-top:16px" onclick="this.closest('.variante-row').remove();renderVariantesAlert()" title="Eliminar variante">✕</button>`;
  cont.appendChild(row);
  // Si la variante trae precio pero no margen guardado (por ejemplo productos viejos sin ese dato), calculamos el margen inicial una sola vez a partir del… (historial no publicado: 09-productos-stock.md)
  if(v && v.precio>0 && !v.margen){
    const margenInp=row.querySelector('.var-margen');
    const cv=costoVariante(row);
    if(cv>0) margenInp.value=Math.round((v.precio/cv-1)*100);
  }
  renderVariantesAlert();
}
// Costo de una variante = costo unitario base × sus unidades base.
function costoVariante(row){
  const costoBase=+document.getElementById('p-costo').value||0;
  const unidades=+row.querySelector('.var-unidades').value||1;
  return costoBase*unidades;
}
// Precio de variante -> recalcula SU margen (no toca las demás variantes,
// ni el costo/precio base).
function onCambioPrecioVariante(input){
  const row=input.closest('.variante-row');
  const precio=+input.value||0;
  const cv=costoVariante(row);
  const margenInp=row.querySelector('.var-margen');
  margenInp.value = cv>0 ? Math.round((precio/cv-1)*100) : '';
}
// Margen de variante -> recalcula SU precio, redondeado a la centena como
// ya hace el importador de Excel (misma fórmula: costo×(1+margen/100)).
function onCambioMargenVariante(input){
  const row=input.closest('.variante-row');
  const margen=+input.value||0;
  const cv=costoVariante(row);
  const precioInp=row.querySelector('.var-precio');
  if(cv>0) precioInp.value=Math.ceil(cv*(1+margen/100)/100)*100;
}
// Unidades base de variante -> recalcula SU precio manteniendo el margen
// que ya tenía cargado. Si todavía no había margen (variante nueva sin
// cargar ninguno), en cambio recalcula el margen a partir del precio que
// ya estaba puesto, para no perder esa referencia sin razón.
function onCambioUnidadesVariante(input){
  const row=input.closest('.variante-row');
  const margenInp=row.querySelector('.var-margen');
  const precioInp=row.querySelector('.var-precio');
  const cv=costoVariante(row);
  if(margenInp.value!==''){
    const margen=+margenInp.value||0;
    if(cv>0) precioInp.value=Math.ceil(cv*(1+margen/100)/100)*100;
  } else if(precioInp.value!==''){
    const precio=+precioInp.value||0;
    margenInp.value = cv>0 ? Math.round((precio/cv-1)*100) : '';
  }
}
function recalcularPreciosVariantesDesdeCosto(){
  const costoBase=+document.getElementById('p-costo').value||0;
  document.querySelectorAll('#p-variantes-lista .variante-row').forEach(row=>{
    const margenInp=row.querySelector('.var-margen');
    if(margenInp.value==='') return; // sin margen propio, no se toca
    const margen=+margenInp.value||0;
    const unidades=+row.querySelector('.var-unidades').value||1;
    const cv=costoBase*unidades;
    const precioInp=row.querySelector('.var-precio');
    if(cv>0) precioInp.value=Math.ceil(cv*(1+margen/100)/100)*100;
  });
}
// Botón "⟳ Recalcular precios" — recalcula TODAS las variantes de una,
// cada una respetando su propio margen (misma fórmula que el importador
// de Excel: costo × unidades × (1 + margen/100)). Ya no usa el precio
// base ni fuerza el margen del producto base sobre las variantes.
function recalcVariantesDesdeBase(){
  const costoBase=+document.getElementById('p-costo').value||0;
  if(!costoBase){ toast('Cargá el costo unitario del producto primero.'); return; }
  let recalculadas=0;
  document.querySelectorAll('#p-variantes-lista .variante-row').forEach(row=>{
    const margenInp=row.querySelector('.var-margen');
    if(margenInp.value===''){
      // Sin margen propio todavía: lo calculamos desde el precio actual
      // (si hay), para que a partir de ahora tenga un margen que preservar.
      const precioInp=row.querySelector('.var-precio');
      if(precioInp.value!==''){
        const cv=costoVariante(row);
        if(cv>0) margenInp.value=Math.round((+precioInp.value/cv-1)*100);
      }
      return;
    }
    const margen=+margenInp.value||0;
    const unidades=+row.querySelector('.var-unidades').value||1;
    const cv=costoBase*unidades;
    const precioInp=row.querySelector('.var-precio');
    precioInp.value=Math.ceil(cv*(1+margen/100)/100)*100;
    recalculadas++;
  });
  toast(recalculadas?`Precios recalculados en ${recalculadas} variante(s), respetando su margen individual`:'No hay variantes con margen cargado para recalcular');
}
function abrirModalProducto(id){
  if(restaurarSiYaEstaMinimizado('modal-producto')) return;
  editProdId=id;
  document.getElementById('mp-titulo').textContent=id?'Editar producto':'Nuevo producto';
  document.getElementById('p-variantes-lista').innerHTML='';
  if(id){
    const p=db.productos.find(x=>x.id===id);if(!p)return;
    document.getElementById('p-codigo').value=p.codigo||'';
    document.getElementById('p-nombre').value=p.nombre||'';
    document.getElementById('p-cat').value=p.cat||'';
    document.getElementById('p-precio').value=p.precio||'';
    document.getElementById('p-costo').value=p.costo||'';
    document.getElementById('p-stock').value=p.stock||0;
    document.getElementById('p-min').value=p.min||5;
    document.getElementById('p-proveedor').value=p.proveedor||'';
    // Igual criterio que addVariante(): si el producto ya tiene un margen guardado, se precarga directo (fuente de verdad, no se recalcula) (historial no publicado: 09-productos-stock.md)
    const margenInpBase=document.getElementById('p-margen');
    if(p.margen!==undefined && p.margen!==null && p.margen!==''){
      margenInpBase.value=p.margen;
    } else if(p.precio>0 && p.costo>0){
      margenInpBase.value=Math.round((p.precio/p.costo-1)*100);
    } else {
      margenInpBase.value='';
    }
    if(p.variantes&&p.variantes.length){
      // addVariante() ya precarga el margen de cada variante directamente desde v.margen (si lo tenía guardado) o lo calcula una sola vez desde su precio si n… (historial no publicado: 09-productos-stock.md)
      p.variantes.forEach(v=>addVariante(v));
    }
  } else {
    ['p-codigo','p-nombre','p-cat','p-precio','p-costo','p-proveedor'].forEach(id=>document.getElementById(id).value='');
    document.getElementById('p-stock').value='0';document.getElementById('p-min').value='5';
    document.getElementById('p-margen').value='';
  }
  renderVariantesAlert();
  abrirModal('modal-producto');
}
function cancelarModalProducto(){
  // Si se venía del flujo de "Actualizar precios" y se cancela sin
  // guardar, no debe quedar colgada ninguna bandera — ni la de
  // "volver a precios" ni la del nombre que se estaba resolviendo.
  window._volverAPrecios=false;
  if(typeof _nombreExcelEnResolucion!=='undefined') _nombreExcelEnResolucion=null;
  cerrarModal('modal-producto');
}
function guardarProducto(){
  const nombre=document.getElementById('p-nombre').value.trim();
  if(!nombre){alert('Por favor ingresá un nombre.');return;}
  // Recolectar variantes
  const variantes=[];
  document.querySelectorAll('#p-variantes-lista .variante-row').forEach((row,i)=>{
    const vNombre=row.querySelector('.var-nombre').value.trim();
    const unidades=+row.querySelector('.var-unidades').value||1;
    const precio=+row.querySelector('.var-precio').value||0;
    const margenInp=row.querySelector('.var-margen');
    const margen=margenInp&&margenInp.value!==''?+margenInp.value:undefined;
    if(vNombre&&precio>0){
      const vObj={id:i+1,nombre:vNombre,unidades,precio};
      if(margen!==undefined) vObj.margen=margen;
      variantes.push(vObj);
    }
  });
  const margenBaseInp=document.getElementById('p-margen');
  const margenBase=margenBaseInp&&margenBaseInp.value!==''?+margenBaseInp.value:undefined;
  const dat={
    codigo:document.getElementById('p-codigo').value,
    nombre,cat:document.getElementById('p-cat').value,
    precio:+document.getElementById('p-precio').value||0,
    costo:+document.getElementById('p-costo').value||0,
    stock:+document.getElementById('p-stock').value||0,
    min:+document.getElementById('p-min').value||0,
    proveedor:document.getElementById('p-proveedor').value,
    variantes
  };
  if(margenBase!==undefined) dat.margen=margenBase;
  if(editProdId){Object.assign(db.productos.find(p=>p.id===editProdId),dat);}
  else{dat.id=_nuevoIdProducto();db.productos.push(dat);}
  guardarDB();cerrarModal('modal-producto');renderStock();toast('Producto guardado');
  if(window._volverAPrecios){
    window._volverAPrecios=false;
    if(typeof _nombreExcelEnResolucion==='string' && _nombreExcelEnResolucion){
      // Se resolvió (creó o asoció) este producto del Excel — sacarlo
      // de "no encontrados" sin esperar a resubir el archivo.
      if(preciosData&&preciosData._noEncontrados){
        preciosData._noEncontrados=preciosData._noEncontrados.filter(n=>n.nombre!==_nombreExcelEnResolucion);
      }
      _nombreExcelEnResolucion=null;
      if(typeof renderNoEncontradosPrecios==='function') renderNoEncontradosPrecios();
    }
    abrirModal('modal-actualizar-precios');
  }
}
function abrirPopupVariantes(pid,el){
  const p=db.productos.find(x=>x.id===pid);
  if(!p||!p.variantes||!p.variantes.length)return;
  document.getElementById('var-popup-titulo').textContent=p.nombre;
  document.getElementById('var-popup-items').innerHTML=p.variantes.map(v=>
    `<div class="var-popup-item"><span class="var-popup-nombre">${v.nombre}</span><span class="var-popup-precio">${fmt(v.precio)}</span></div>`
  ).join('');
  const rect=el.getBoundingClientRect();
  const popup=document.getElementById('var-popup');
  popup.style.display='block';
  popup.style.top=Math.min(rect.bottom+8,window.innerHeight-200)+'px';
  popup.style.left=Math.min(rect.left,window.innerWidth-380)+'px';
  document.getElementById('var-popup-overlay').classList.add('open');
}
function cerrarPopupVariantes(){
  document.getElementById('var-popup').style.display='none';
  document.getElementById('var-popup-overlay').classList.remove('open');
}

// "Varias variantes": agrega una fila por cada variante tildada del MISMO producto (historial no publicado: 09-productos-stock.md)
let _ctxVariasVariantes=null; // {pid, modo, row, contId, recalcFn}

function abrirPopupVariasVariantes(btn, modo, contId, recalcFn){
  const row=modo==='venta' ? btn.closest('.venta-item-row') : btn.closest('.item-row-generico');
  if(!row) return;
  const pid=+row.querySelector('.sel-producto').value;
  const p=db.productos.find(x=>x.id===pid);
  if(!p) return;
  // Mismo criterio que ya usa seleccionarProdVenta(): si hay una lista de precios activa, el popup solo debe ofrecer las variantes cargadas en ESA lista,… (historial no publicado: 09-productos-stock.md)
  let variantesParaPopup=[]; // [{id, nombre, precio}]
  if(modo==='venta'){
    const selListaVenta=document.getElementById('v-lista-precios');
    const listaVal=selListaVenta?selListaVenta.value:'general';
    const listaActiva=(listaVal&&listaVal!=='general')?(db.listasPrecios||[]).find(l=>l.id===+listaVal):null;
    if(listaActiva){
      const item=(listaActiva.items||[]).find(i=>i.pid===pid);
      variantesParaPopup=(item?item.variantes:[]).map(v=>({id:v.vid, nombre:v.nombre, precio:v.precio}));
    } else if(p.variantes&&p.variantes.length){
      variantesParaPopup=p.variantes.map(v=>({id:v.id, nombre:v.nombre, precio:getPrecioCliente(p.id,v.id,v.precio)}));
    }
  } else {
    variantesParaPopup=(p.variantes||[]).map(v=>({id:v.id, nombre:v.nombre, precio:v.precio}));
  }
  if(variantesParaPopup.length<2) return;
  _ctxVariasVariantes={pid, modo, row, contId, recalcFn};
  document.getElementById('varias-var-popup-titulo').textContent='Agregar variantes de "'+p.nombre+'"';
  document.getElementById('varias-var-popup-items').innerHTML=variantesParaPopup.map(v=>
    `<label class="varias-var-item"><input type="checkbox" data-vid="${v.id}"><span>${v.nombre} — ${fmt(v.precio)}</span></label>`
  ).join('');
  const rect=btn.getBoundingClientRect();
  const popup=document.getElementById('varias-var-popup');
  popup.style.display='block';
  popup.style.top=Math.min(rect.bottom+8,window.innerHeight-260)+'px';
  popup.style.left=Math.min(rect.left,window.innerWidth-380)+'px';
  document.getElementById('varias-var-popup-overlay').classList.add('open');
  const primerCheck=document.querySelector('#varias-var-popup-items input[type=checkbox]');
  if(primerCheck) primerCheck.focus();
}
function cerrarPopupVariasVariantes(){
  document.getElementById('varias-var-popup').style.display='none';
  document.getElementById('varias-var-popup-overlay').classList.remove('open');
  _ctxVariasVariantes=null;
}
// Aprovecha el mismo criterio de teclado que los dropdowns: Enter confirma, Esc cierra SOLO este popup (corta la propagación para no disparar de paso el… (historial no publicado: 09-productos-stock.md)
function onKeydownPopupVarias(e){
  if(e.key==='Enter'){ e.preventDefault(); confirmarVariasVariantes(); }
  else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); cerrarPopupVariasVariantes(); }
}
function confirmarVariasVariantes(){
  const ctx=_ctxVariasVariantes;
  if(!ctx) return;
  const marcados=Array.from(document.querySelectorAll('#varias-var-popup-items input[type=checkbox]:checked')).map(c=>+c.dataset.vid);
  cerrarPopupVariasVariantes();
  if(!marcados.length) return;
  marcados.forEach((vid,i)=>{
    let fila;
    if(i===0){
      // La fila donde se apretó "☑ Varias" se reutiliza para la PRIMERA
      // variante tildada — nunca se crea una fila de más.
      fila=ctx.row;
    } else if(ctx.modo==='venta'){
      addItem();
      const filas=document.querySelectorAll('#v-items .venta-item-row');
      fila=filas[filas.length-1];
      seleccionarProdVenta({preventDefault(){}}, fila.querySelector('.prod-buscar').dataset.uid, ctx.pid);
    } else {
      addItemGeneric(ctx.contId, ctx.recalcFn);
      const filas=document.querySelectorAll('#'+ctx.contId+' .item-row-generico');
      fila=filas[filas.length-1];
      seleccionarProdGen({preventDefault(){}}, fila.querySelector('.prod-buscar').dataset.uid, ctx.pid, ctx.recalcFn);
    }
    const selVar=fila.querySelector('.sel-variante');
    selVar.value=String(vid);
    if(ctx.modo==='venta') onCambioVariante(selVar);
    else onCambioVarianteGeneric(selVar, ctx.recalcFn);
  });
  if(ctx.modo==='venta'){ recalcTotal(); actualizarBloqueoListaVenta(); }
  else window[ctx.recalcFn]();
}
function renderStock(){
  const fcEl=document.getElementById('fs-cat');
  if(!fcEl) return; // Sección de Productos eliminada del menú
  const fc=fcEl.value;
  const fe=document.getElementById('fs-estado').value;
  const ft=document.getElementById('fs-texto').value.toLowerCase();
  // Categorías
  const cats=[...new Set(db.productos.map(p=>p.cat).filter(Boolean))];
  const catSel=document.getElementById('fs-cat');
  const prev=catSel.value;
  catSel.innerHTML='<option value="">Todas las categorías</option>'+cats.map(c=>`<option value="${c}">${c}</option>`).join('');
  catSel.value=prev;
  let lista=db.productos;
  if(fc)lista=lista.filter(p=>p.cat===fc);
  if(fe==='ok')lista=lista.filter(p=>p.stock>p.min);
  else if(fe==='bajo')lista=lista.filter(p=>p.stock>0&&p.stock<=p.min);
  else if(fe==='sin')lista=lista.filter(p=>p.stock<=0);
  if(ft)lista=lista.filter(p=>p.nombre.toLowerCase().includes(ft)||p.codigo.toLowerCase().includes(ft));
  document.getElementById('tabla-stock').innerHTML=lista.map(p=>{
    const e=stockEstado(p);
    const margen=p.precio>0?Math.round((p.precio-p.costo)/p.precio*100):0;
    const varBadge=p.variantes&&p.variantes.length?`<span class="variante-badge" style="cursor:pointer" onclick="abrirPopupVariantes(${p.id},this)" title="Ver precios">📦 ${p.variantes.length} variante${p.variantes.length>1?'s':''} 👁</span>`:'';
    // Armar precios de variantes para mostrar
    const preciosHTML=p.variantes&&p.variantes.length
      ?p.variantes.map(v=>`<span style="font-size:11px;background:var(--bg2);border-radius:4px;padding:2px 6px;margin-right:4px;white-space:nowrap"><span style="color:var(--text3)">${v.nombre}:</span> <strong>${fmt(v.precio)}</strong></span>`).join('')
      :`<span style="font-size:11px;color:var(--text2)">${fmt(p.precio)}</span>`;
    return`<tr>
      <td style="font-family:'DM Mono',monospace;font-size:12px;color:var(--text3)">${p.codigo||'—'}</td>
      <td style="font-weight:500">${p.nombre} ${varBadge}</td>
      <td><span class="chip">${p.cat||'—'}</span></td>
      <td class="col-costo" style="display:none;font-family:'DM Mono',monospace;color:var(--text2)">${p.costo>0?fmt(p.costo):'—'}</td>
      <td style="line-height:2">${preciosHTML}</td>
      <td style="font-weight:600;font-family:'DM Mono',monospace">${p.stock} <span style="font-size:10px;color:var(--text3)">u.</span></td>
      <td style="color:var(--text3)">${p.min}</td>
      <td><span class="badge badge-${e.badge}">${e.txt}</span></td>
      <td style="display:flex;gap:4px"><button class="btn" style="padding:4px 10px;font-size:11px" onclick="abrirModalProducto(${p.id})">Editar</button><button class="btn btn-danger" style="padding:4px 10px;font-size:11px" onclick="eliminarProducto(${p.id})">Eliminar</button></td>
    </tr>`;
  }).join('')||'<tr><td colspan="10" class="empty">Sin productos</td></tr>';
}

// ── IMPORTAR EXCEL ──
function abrirModalImport(){resetImport();abrirModal('modal-import');}
function resetImport(){
  importData=[];importHeaders=[];
  document.getElementById('import-config').style.display='none';
  document.getElementById('btn-confirmar-import').disabled=true;
  document.getElementById('file-input').value='';
  document.getElementById('drop-zone').style.display='block';
}
function handleFile(file){
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=new Uint8Array(e.target.result);
    const wb=XLSX.read(data,{type:'array'});
    const ws=wb.Sheets[wb.SheetNames[0]];
    const rows=XLSX.utils.sheet_to_json(ws,{header:1});
    if(rows.length<2){alert('El archivo parece estar vacío.');return;}
    importHeaders=rows[0].map(String);
    importData=rows.slice(1).filter(r=>r.some(c=>c!==undefined&&c!==''));
    renderImportConfig();
  };
  reader.readAsArrayBuffer(file);
}
function renderImportConfig(){
  const fields=[{k:'nombre',l:'Nombre *'},{k:'codigo',l:'Código/SKU'},{k:'cat',l:'Categoría'},{k:'precio',l:'Precio venta'},{k:'costo',l:'Costo'},{k:'stock',l:'Stock actual'},{k:'min',l:'Stock mínimo'},{k:'proveedor',l:'Proveedor'}];
  const opts='<option value="">— No importar —</option>'+importHeaders.map((h,i)=>`<option value="${i}">${h}</option>`).join('');
  document.getElementById('col-map').innerHTML=fields.map(f=>{
    const auto=importHeaders.findIndex(h=>h.toLowerCase().includes(f.k.toLowerCase())||h.toLowerCase()===f.l.toLowerCase().replace(' *',''));
    return`<label>${f.l}</label><select id="col-${f.k}">${opts}</select>`;
  }).join('');
  fields.forEach(f=>{
    const auto=importHeaders.findIndex(h=>h.toLowerCase().includes(f.k));
    if(auto>=0)document.getElementById('col-'+f.k).value=auto;
  });
  document.getElementById('preview-count').textContent=importData.length;
  const prev=importData.slice(0,5);
  document.getElementById('preview-table').innerHTML=`<table><thead><tr>${importHeaders.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${prev.map(r=>`<tr>${importHeaders.map((_,i)=>`<td>${r[i]||''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  document.getElementById('import-config').style.display='block';
  document.getElementById('btn-confirmar-import').disabled=false;
}
function confirmarImport(){
  const getCol=k=>{const v=document.getElementById('col-'+k).value;return v===''?-1:+v;};
  const cols={nombre:getCol('nombre'),codigo:getCol('codigo'),cat:getCol('cat'),precio:getCol('precio'),costo:getCol('costo'),stock:getCol('stock'),min:getCol('min'),proveedor:getCol('proveedor')};
  if(cols.nombre<0){alert('Por favor seleccioná la columna de Nombre para poder importar.');return;}
  const mode=document.querySelector('input[name="import-mode"]:checked').value;
  if(mode==='replace')db.productos=[];
  let added=0,updated=0;
  importData.forEach(row=>{
    const nombre=String(row[cols.nombre]||'').trim();if(!nombre)return;
    const codigo=cols.codigo>=0?String(row[cols.codigo]||''):'';
    const existing=db.productos.find(p=>(codigo&&p.codigo===codigo)||p.nombre===nombre);
    const dat={nombre,codigo,cat:cols.cat>=0?String(row[cols.cat]||''):'',precio:cols.precio>=0?+row[cols.precio]||0:0,costo:cols.costo>=0?+row[cols.costo]||0:0,stock:cols.stock>=0?+row[cols.stock]||0:0,min:cols.min>=0?+row[cols.min]||5:5,proveedor:cols.proveedor>=0?String(row[cols.proveedor]||''):''};
    if(existing&&mode==='merge'){Object.assign(existing,dat);updated++;}
    else{dat.id=_nuevoIdProducto();db.productos.push(dat);added++;}
  });
  guardarDB();cerrarModal('modal-import');resetImport();renderStock();
  toast(`Importado: ${added} nuevos, ${updated} actualizados`);
}

