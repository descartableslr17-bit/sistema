// LR Descartables — actualizar precios excel
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── AUTO-CREACIÓN DE PRODUCTOS NUEVOS DESDE EL EXCEL DE PRECIOS ──
// Criterio confirmado contra el Excel real (hoja "LISTA DE PRECIOS LR"):
// cada bloque de categoría trae una fila de encabezado (sin costo ni
// precios numéricos, con el nombre de cada variante en las columnas
// J..N) que aplica a todas las filas de producto siguientes, hasta el
// próximo encabezado.

// Unidades base de UNA variante puntual.
// Paso 1: si el nombre de la variante empieza con "X"/"x" seguido de
// un número (X10, X 100, x25, X10KG...), esas son las unidades.
// Paso 2: si no hay número en el nombre de la variante (X UNI, X PAQ,
// X BULTO, X CAJA), se busca "bulto x NN" o "caja x NN" en el nombre
// del PRODUCTO (típicamente entre paréntesis).
// Paso 3: si no hay ninguna cantidad explícita, 1 — nunca se inventa.
// A propósito NO matchea números que no vienen justo después de la
// "X" (ej. "25MTS", "200g") para no confundir una medida física con
// una cantidad de unidades por paquete.
function calcularUnidadesVariante(nombreVariante, nombreProducto){
  const nv = String(nombreVariante||'').trim();
  const m1 = /^x\s*([0-9]+)/i.exec(nv);
  if(m1) return +m1[1];
  const np = String(nombreProducto||'');
  // El fallback solo busca "bulto x NN" cuando la variante es
  // justamente "...BULTO...", y "caja x NN" cuando es "...CAJA...".
  // Para "X UNI"/"X PAQ" (que no mencionan bulto ni caja) no hay nada
  // que buscar — quedan en 1 directamente, nunca heredan la cantidad
  // de otra variante del mismo producto.
  if(/bulto/i.test(nv)){
    const m2 = /bulto\s*x\s*([0-9]+)/i.exec(np);
    if(m2) return +m2[1];
  } else if(/caja/i.test(nv)){
    const m2 = /caja\s*x\s*([0-9]+)/i.exec(np);
    if(m2) return +m2[1];
  }
  return 1;
}

// Arma el array de variantes de UNA fila de producto, en el mismo
// orden en que aparecen las columnas del Excel (J,K,L,M,N — hasta 5).
// Solo incluye una posición si tiene nombre de variante Y precio.
function construirVariantesDesdeFila(nombreProducto, nombresVariante, pcts, pvs){
  const variantes = [];
  for(let i=0;i<5;i++){
    const nombreVar = (nombresVariante&&nombresVariante[i])?String(nombresVariante[i]).trim():'';
    const precio = (pvs&&pvs[i])?+pvs[i]:0;
    if(!nombreVar || precio<=0) continue;
    const v = {
      nombre: nombreVar,
      unidades: calcularUnidadesVariante(nombreVar, nombreProducto),
      precio
    };
    const margen = (pcts&&pcts[i])?+pcts[i]:0;
    if(margen>0) v.margen = margen;
    variantes.push(v);
  }
  return variantes;
}

// Igual que construirVariantesDesdeFila (que se sigue usando tal cual para productos NUEVOS, sin cambios), pero agrega el mismo fallback de margen (cost… (historial no publicado: 12-actualizar-precios-excel.md)
function parsearVariantesFilaExcel(nombreProducto, nombresVariante, pcts, pvs, costo){
  const variantes = [];
  for(let i=0;i<6;i++){
    const nombreVar = (nombresVariante&&nombresVariante[i])?String(nombresVariante[i]).trim():'';
    if(!nombreVar) continue;
    const pvDirecto = (pvs&&pvs[i])?+pvs[i]:0;
    const pct = (pcts&&pcts[i])?+pcts[i]:0;
    let precio=0, margen=0;
    if(pvDirecto>0){
      precio = pvDirecto;
    } else if(costo>0 && pct>0){
      precio = Math.ceil(costo*(1+pct/100)/100)*100;
      margen = pct;
    } else {
      continue; // ni precio directo ni margen para esta columna -> no hay info, se ignora
    }
    const v={nombre:nombreVar, unidades:calcularUnidadesVariante(nombreVar,nombreProducto), precio};
    if(margen>0) v.margen=margen;
    variantes.push(v);
  }
  return variantes;
}

// ── ACTUALIZAR PRECIOS DESDE EXCEL ──
let preciosData=[];
// Normalizador de nombres para el importador de precios (mayúsculas, espacios colapsados, comillas unificadas) (historial no publicado: 12-actualizar-precios-excel.md)
function normalizarNombreImportPrecios(s){
  return String(s).toUpperCase().replace(/\s+/g,' ').replace(/["""'']/g,'"').trim();
}
// Nombre (tal cual viene del Excel) de la fila de "no encontrados"
// que se está resolviendo en este momento — crear producto nuevo o
// asociar con "Editar este". Se usa para sacarla de la lista apenas
// se guarda, sin esperar a resubir el archivo.
let _nombreExcelEnResolucion=null;
function abrirModalActualizarPrecios(){
  preciosData=[];
  document.getElementById('precios-preview').style.display='none';
  document.getElementById('btn-confirmar-precios').disabled=true;
  document.getElementById('drop-zone-precios').innerHTML=`<input type="file" id="file-precios" accept=".xlsx,.xls" onchange="handleFilePrecios(this.files[0])" style="display:none"><div style="font-size:28px;margin-bottom:6px">📊</div><div style="font-weight:500;margin-bottom:4px">Arrastrá el Excel o hacé clic</div><div style="font-size:11px;color:var(--text3)">Acepta .xlsx y .xls</div>`;
  abrirModal('modal-actualizar-precios');
}
// Regenera SOLO el bloque de "productos no encontrados" (contador +
// filas con su botón "+ Agregar") a partir de preciosData._noEncontrados
// — se llama al cargar el Excel, y de nuevo cada vez que se resuelve
// un producto (crear nuevo o "Editar este"), sin tocar la tabla de
// "productos encontrados" ni exigir volver a subir el archivo.
function renderRevisionPrecios(){
  const wrap=document.getElementById('revision-wrap');
  if(!wrap) return;
  const revision=(preciosData&&preciosData._revision)||[];
  if(!revision.length){ wrap.innerHTML=''; return; }
  let html=`<div style="margin-top:10px;font-size:12px;font-weight:600;color:var(--warning,#c77)">⚠️ ${revision.length} fila(s) requieren revisión — no se van a tocar hasta que confirmes cuál producto corresponde:</div>`;
  revision.forEach((r,idx)=>{
    html+=`<div style="margin-top:8px;padding:8px;border:1px solid var(--border);border-radius:var(--radius);font-size:12px">
      <div style="font-weight:600">Excel: "${r.nombre}"</div>
      <div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:6px">`;
    r.candidatos.forEach(c=>{
      html+=`<span style="display:inline-flex;gap:4px;align-items:center">
        <button class="btn" style="font-size:11px;padding:3px 8px;height:26px" onclick="resolverRevisionComoExistente(${idx},${c.id},false)" title="Reconoce el producto y deja su nombre como está">Es: ${c.nombre}</button>
        <button class="btn" style="font-size:11px;padding:3px 8px;height:26px" onclick="resolverRevisionComoExistente(${idx},${c.id},true)" title="Reconoce el producto y le pone el nombre del Excel">✏️ y renombrar</button>
      </span>`;
    });
    html+=`<button class="btn btn-primary" style="font-size:11px;padding:3px 8px;height:26px" onclick="resolverRevisionComoNuevo(${idx})">Es un producto distinto → crear nuevo</button>`;
    html+='</div></div>';
  });
  wrap.innerHTML=html;
}
// Confirmar que una fila en revisión corresponde a un producto YA existente
// (v088: segundo botón opcional para además renombrar el producto al del Excel)
function resolverRevisionComoExistente(idx,prodId,renombrar){
  const revision=preciosData._revision;
  const r=revision[idx];
  if(!r)return;
  const prod=db.productos.find(p=>p.id===prodId);
  if(!prod)return;
  preciosData.push({prod,nombre:r.nombre,costo:r.costo,pct1:r.pct1,pct2:r.pct2,pv1:r.pv1,pv2:r.pv2,pcts:r.pcts,pvs:r.pvs,variantesHeader:r.variantesHeader});
  // Guarda el texto de Excel como alias PERMANENTE del producto (memoria interna del importador — NO toca prod.nombre ni ningún otro dato del producto), p… (historial no publicado: 12-actualizar-precios-excel.md)
  if(!prod.aliasesExcel) prod.aliasesExcel=[];
  let huboCambioProd=false;
  const aliasNorm=normalizarNombreImportPrecios(r.nombre);
  if(!prod.aliasesExcel.includes(aliasNorm)){
    prod.aliasesExcel.push(aliasNorm);
    huboCambioProd=true;
  }
  // Si además se pide cambiar el nombre (renombrar=true), el producto toma el nombre que trae el Excel (historial no publicado: 12-actualizar-precios-excel.md)
  const nombreViejo=prod.nombre;
  const nombreNuevo=String(r.nombre||'').trim();
  let renombrado=false, nombreOcupado=false;
  if(renombrar && nombreNuevo && normalizarNombreImportPrecios(nombreNuevo)!==normalizarNombreImportPrecios(nombreViejo)){
    const nuevoNorm=normalizarNombreImportPrecios(nombreNuevo);
    const otro=db.productos.find(p=>p.id!==prod.id && normalizarNombreImportPrecios(p.nombre)===nuevoNorm);
    if(otro){
      nombreOcupado=true;
    } else {
      const viejoNorm=normalizarNombreImportPrecios(nombreViejo);
      if(!prod.aliasesExcel.includes(viejoNorm)) prod.aliasesExcel.push(viejoNorm);
      prod.nombre=nombreNuevo;
      renombrado=true;
      huboCambioProd=true;
    }
  }
  if(huboCambioProd) guardarDB();
  revision.splice(idx,1);
  renderRevisionPrecios();
  document.getElementById('btn-confirmar-precios').disabled=preciosData.length===0;
  if(renombrado){
    toast(`"${nombreViejo}" ahora se llama "${nombreNuevo}" y se le van a aplicar los precios del Excel`);
  } else if(nombreOcupado){
    toast(`Ya existe otro producto llamado "${nombreNuevo}": no se renombró "${prod.nombre}". Se le aplican los precios igual.`);
  } else {
    toast(`"${r.nombre}" se va a aplicar a "${prod.nombre}" — guardado para reconocerlo automáticamente la próxima vez`);
  }
}
// Confirmar que una fila en revisión es en realidad un producto nuevo (no
// corresponde a ninguno de los candidatos sugeridos)
function resolverRevisionComoNuevo(idx){
  const revision=preciosData._revision;
  const r=revision[idx];
  if(!r)return;
  preciosData.push({nuevo:true,nombre:r.nombre,cat:r.cat,costo:r.costo,pct1:r.pct1,pct2:r.pct2,pv1:r.pv1,pv2:r.pv2,pcts:r.pcts,pvs:r.pvs,variantesHeader:r.variantesHeader});
  revision.splice(idx,1);
  renderRevisionPrecios();
  document.getElementById('btn-confirmar-precios').disabled=preciosData.length===0;
  toast(`"${r.nombre}" se va a crear como producto nuevo`);
}
function renderNoEncontradosPrecios(){
  const wrap=document.getElementById('no-encontrados-wrap');
  if(!wrap) return;
  const noEncontrados=(preciosData&&preciosData._noEncontrados)||[];
  if(!noEncontrados.length){ wrap.innerHTML=''; return; }
  // : estos productos ya no requieren click manual — se crean automáticamente al confirmar (historial no publicado: 12-actualizar-precios-excel.md)
  let html=`<div style="margin-top:10px;font-size:12px;font-weight:600;color:var(--text2)">🆕 ${noEncontrados.length} producto(s) nuevo(s) — se van a crear automáticamente al confirmar:</div>`;
  html+='<table style="width:100%;font-size:11px;border-collapse:collapse;margin-top:6px">';
  noEncontrados.forEach(n=>{
    html+=`<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:4px 6px">${n.nombre}</td>
      <td style="padding:4px 6px;color:var(--text3)">${n.cat||''}</td>
    </tr>`;
  });
  html+='</table>';
  html+='<div style="margin-top:4px;font-size:11px;color:var(--text3)">Si alguno de estos ya existe con otro nombre en el sistema, cancelá y corregí el nombre en el Excel antes de confirmar, para que no se cree un duplicado.</div>';
  wrap.innerHTML=html;
}
function handleFilePrecios(file){
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=new Uint8Array(e.target.result);
    const wb=XLSX.read(data,{type:'array'});
    // Buscar la hoja de lista de precios por nombre
    const sheetName=wb.SheetNames.find(s=>s.trim().toUpperCase()==='LISTA DE PRECIOS LR')||
                    wb.SheetNames.find(s=>s.toUpperCase().includes('LISTA DE PRECIOS'))||
                    wb.SheetNames.find(s=>s.toUpperCase().includes('LISTA'))||
                    wb.SheetNames[1]||wb.SheetNames[0];
    console.log('Hojas disponibles:', wb.SheetNames, '→ Usando:', sheetName);
    const ws=wb.Sheets[sheetName];
    const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:true});
    console.log('Total filas leídas:', rows.length, '| Fila 6 (muestra):', rows[5]);
    // Detectar dinámicamente en qué columna arranca la tabla (buscando el texto real "PRODUCTOS" del encabezado) en vez de asumir una posición fija (historial no publicado: 12-actualizar-precios-excel.md)
    let baseCol=0;
    for(let i=0;i<Math.min(15,rows.length);i++){
      const idx=(rows[i]||[]).findIndex(c=>typeof c==='string'&&c.trim().toUpperCase()==='PRODUCTOS');
      if(idx!==-1){ baseCol=idx; break; }
    }
    console.log('Columna base detectada (donde está "PRODUCTOS"):', baseCol, baseCol===0?'(igual que antes)':'(desplazada — se ajusta automáticamente)');
    preciosData=[];
    const matchados=[];
    const noEncontrados=[];
    const revision=[]; // v031 — filas sin match exacto pero con candidatos parciales: requieren confirmación manual
    let catActual='';
    let variantesHeader=['','','','',''];
    rows.forEach(row=>{
      // Mismo layout relativo de siempre (nombre, luego +2 costo, +3..+8
      // márgenes, +8..+13 precios de venta), pero arrancando desde
      // baseCol en vez de asumir 0 fijo.
      const nombre=String(row[baseCol]||'').trim();
      const costo=+row[baseCol+2]||0;
      // Leemos hasta 6 variantes posibles (por si algún producto tuviera más en el futuro)
      const pcts=[3,4,5,6,7,8].map(i=>+row[baseCol+i]||0);
      const pvs=[8,9,10,11,12,13].map(i=>+row[baseCol+i]||0);
      const pv1=pvs[0],pv2=pvs[1],pct1=pcts[0],pct2=pcts[1];
      // Fila de ENCABEZADO de bloque: sin costo ni precios numéricos,
      // pero con texto (nombre de variante) en alguna columna J..N —
      // define la categoría y los nombres de variante que van a
      // heredar todas las filas de producto siguientes.
      const nombresVariantesEnFila=[8,9,10,11,12].map(i=>{
        const v=row[baseCol+i];
        return (typeof v==='string' && v.trim()) ? v.trim() : '';
      });
      const esEncabezado = !costo && !pv1 && nombresVariantesEnFila.some(v=>v);
      if(esEncabezado){
        if(nombre) catActual=nombre; // Col B trae el nombre de la categoría
        variantesHeader=nombresVariantesEnFila;
        return;
      }
      if(!nombre||nombre.length<3)return;
      // Ignorar filas sin costo ni precios en NINGUNA columna (separadores,
      // filas vacías).
      const hayAlgunPrecio = costo>0 || pvs.some(v=>v>0);
      if(!hayAlgunPrecio)return;
      // Match de producto: SOLO coincidencia exacta de nombre normalizado decide una actualización automática (historial no publicado: 12-actualizar-precios-excel.md)
      const norm=normalizarNombreImportPrecios;
      const rn=norm(nombre);
      let prodExacto=db.productos.find(p=>norm(p.nombre)===rn);
      if(!prodExacto){
        // Alias guardados de resoluciones manuales anteriores ("esta fila del Excel corresponde a este producto") (historial no publicado: 12-actualizar-precios-excel.md)
        prodExacto=db.productos.find(p=>(p.aliasesExcel||[]).includes(rn));
      }
      if(prodExacto){
        preciosData.push({prod:prodExacto,nombre,costo,pct1,pct2,pv1,pv2,pcts,pvs,variantesHeader:variantesHeader.slice()});
        matchados.push({nombre,costo,pct1,pct2,pv1,pv2,match:prodExacto.nombre});
      } else {
        const candidatos=db.productos.filter(p=>{
          const pn=norm(p.nombre);
          return pn.includes(rn)||rn.includes(pn);
        });
        if(candidatos.length){
          revision.push({nombre,cat:catActual,costo,pct1,pct2,pv1,pv2,pcts,pvs,variantesHeader:variantesHeader.slice(),candidatos:candidatos.map(p=>({id:p.id,nombre:p.nombre}))});
        } else {
          preciosData.push({nuevo:true,nombre,cat:catActual,costo,pct1,pct2,pv1,pv2,pcts,pvs,variantesHeader:variantesHeader.slice()});
          noEncontrados.push({nombre,costo,pct1,pct2,pv1,pv2,cat:catActual});
        }
      }
    });
    // Preview
    let html='<div style="font-weight:600;margin-bottom:8px;color:var(--success)">✅ '+matchados.length+' productos encontrados:</div>';
    html+='<table style="width:100%;font-size:11px;border-collapse:collapse">';
    html+='<thead><tr style="background:var(--bg2)"><th style="padding:4px 6px;text-align:left">Producto</th><th style="padding:4px 6px;text-align:right">Costo</th><th style="padding:4px 6px;text-align:center">%V1</th><th style="padding:4px 6px;text-align:center">%V2</th><th style="padding:4px 6px;text-align:right">Venta V1</th><th style="padding:4px 6px;text-align:right">Venta V2</th></tr></thead><tbody>';
    matchados.slice(0,25).forEach(m=>{
      html+=`<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:3px 6px">${m.match}</td>
        <td style="padding:3px 6px;text-align:right">${m.costo?fmt(m.costo):'-'}</td>
        <td style="padding:3px 6px;text-align:center;color:var(--success)">${m.pct1?m.pct1+'%':'-'}</td>
        <td style="padding:3px 6px;text-align:center;color:var(--accent)">${m.pct2?m.pct2+'%':'-'}</td>
        <td style="padding:3px 6px;text-align:right;font-weight:600">${m.pv1?fmt(m.pv1):m.costo&&m.pct1?fmt(Math.ceil(m.costo*(1+m.pct1/100)/100)*100):'-'}</td>
        <td style="padding:3px 6px;text-align:right;font-weight:600">${m.pv2?fmt(m.pv2):'-'}</td>
      </tr>`;
    });
    if(matchados.length>25)html+=`<tr><td colspan="6" style="padding:4px 6px;color:var(--text3)">... y ${matchados.length-25} más</td></tr>`;
    html+='</tbody></table>';
    html+='<div id="no-encontrados-wrap"></div>';
    html+='<div id="revision-wrap"></div>';
    // Guardar no encontrados y revisión con datos para el modal
    preciosData._noEncontrados=noEncontrados;
    preciosData._revision=revision;
    document.getElementById('precios-preview-content').innerHTML=html;
    renderNoEncontradosPrecios();
    renderRevisionPrecios();
    document.getElementById('precios-preview').style.display='block';
    document.getElementById('btn-confirmar-precios').disabled=preciosData.length===0;
    document.getElementById('drop-zone-precios').innerHTML=`<div style="font-size:24px">✅</div><div style="font-weight:500">${file.name}</div><div style="font-size:11px;color:var(--text3)">${matchados.length} productos para actualizar${revision.length?` — ⚠️ ${revision.length} requieren revisión`:''}</div>`;
  };
  reader.readAsArrayBuffer(file);
}
function agregarDesdeExcel(nombre){
  const fila=preciosData._noEncontrados&&preciosData._noEncontrados.find(n=>n.nombre===nombre);
  // Buscar productos similares en el sistema
  const norm=s=>String(s).toUpperCase().replace(/\s+/g,' ').trim();
  const palabras=norm(nombre).split(' ').filter(p=>p.length>3);
  const similares=db.productos.filter(p=>{
    const pn=norm(p.nombre);
    return palabras.filter(w=>pn.includes(w)).length>=2;
  }).slice(0,5);

  if(similares.length){
    // Mostrar modal de selección
    const opts=similares.map(p=>`
      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-bottom:1px solid var(--border);gap:10px">
        <span style="font-size:12px">${p.nombre}</span>
        <button class="btn btn-primary" style="font-size:11px;padding:2px 10px;height:24px;white-space:nowrap" onclick="editarProductoDesdeExcel(${p.id},${fila?fila.costo:0},${fila?fila.pv1:0},'${nombre.replace(/'/g,"\\'")}')">Editar este</button>
      </div>`).join('');
    document.getElementById('comprobante-venta-content').innerHTML=`
      <div style="padding:16px">
        <div style="font-size:13px;font-weight:600;margin-bottom:4px">Producto del Excel:</div>
        <div style="font-size:12px;color:var(--text2);margin-bottom:12px;padding:8px;background:var(--bg2);border-radius:6px">${nombre}</div>
        <div style="font-size:12px;font-weight:600;margin-bottom:8px;color:var(--text2)">¿Es alguno de estos?</div>
        <div style="border:1px solid var(--border);border-radius:6px;overflow:hidden;margin-bottom:12px">${opts}</div>
        <div style="font-size:12px;color:var(--text3);margin-bottom:10px;text-align:center">— o —</div>
        <button class="btn btn-primary" style="width:100%" onclick="abrirNuevoProductoDesdeExcel('${nombre.replace(/'/g,"\\'")}')">+ Es un producto nuevo, agregar</button>
      </div>`;
    cerrarModal('modal-actualizar-precios');
    _verComprobanteActual=null;
    abrirModal('modal-comprobante-venta');
  } else {
    // No hay similares, abrir directo como nuevo
    cerrarModal('modal-actualizar-precios');
    abrirNuevoProductoDesdeExcel(nombre);
  }
}
function editarProductoDesdeExcel(pid, costo, pv1, nombreExcel){
  cerrarModal('modal-comprobante-venta');
  const p=db.productos.find(x=>x.id===pid);
  if(!p)return;
  _nombreExcelEnResolucion=nombreExcel||null;
  abrirModalProducto(pid);
  setTimeout(()=>{
    if(costo>0){const c=document.getElementById('p-costo');if(c)c.value=costo;}
    if(pv1>0){const pr=document.getElementById('p-precio');if(pr)pr.value=pv1;}
    // Al guardar, volver al modal de precios
    window._volverAPrecios=true;
  },100);
}
// Precarga el formulario de "Nuevo producto" con nombre, categoría,
// costo, precio base y TODAS las variantes detectadas (nombre,
// unidades, precio, margen) — vía addVariante(), la misma función que
// ya arma bien las filas al editar un producto existente. Nada se
// guarda solo: sigue siendo necesario apretar "Guardar producto" en
// el formulario, que sigue siendo guardarProducto() sin cambios.
function abrirNuevoProductoDesdeExcel(nombre){
  const fila=preciosData._noEncontrados&&preciosData._noEncontrados.find(n=>n.nombre===nombre);
  _nombreExcelEnResolucion=nombre;
  cerrarModal('modal-comprobante-venta');
  abrirModalProducto(null);
  setTimeout(()=>{
    const inp=document.getElementById('p-nombre');if(inp)inp.value=nombre;
    if(fila&&fila.cat){const c=document.getElementById('p-cat');if(c)c.value=fila.cat;}
    const costo=fila?fila.costo:0;
    if(costo>0){const c=document.getElementById('p-costo');if(c)c.value=costo;}
    const variantes=(fila&&fila.variantes)?fila.variantes:[];
    if(variantes.length){
      variantes.forEach(v=>addVariante(v));
      // Precio base = precio de la primera variante, mismo criterio
      // que ya usa el resto del sistema (confirmarActualizarPrecios)
      const pr=document.getElementById('p-precio');
      if(pr) pr.value=variantes[0].precio;
      onCambioPrecioBase();
    }
    // p-stock, p-min y p-proveedor quedan con los defaults que ya
    // pone abrirModalProducto(null) — 0, 5, vacío — para completar a mano.
    window._volverAPrecios=true;
  },100);
}
// Normalización de identidad de variante: saca TODOS los espacios (no solo colapsa) y sube a mayúsculas, así "X 50" / "X50" / "x50" reconocen como la mi… (historial no publicado: 12-actualizar-precios-excel.md)
function normVarExcel(s){
  return String(s).toUpperCase().replace(/\s+/g,'');
}

// Sincronización espejo de las variantes de UN producto contra una fila del Excel (historial no publicado: 12-actualizar-precios-excel.md)
function sincronizarVariantesProducto(prod, variantesFilaExcel){
  if(!variantesFilaExcel.length) return {tocado:false,creadas:0,eliminadas:0};
  const viejas=prod.variantes||[];
  let nextId=1+Math.max(0,...viejas.map(v=>v.id||0));
  const nuevas=[];
  let creadas=0;
  variantesFilaExcel.forEach(vExcel=>{
    const existente=viejas.find(v=>normVarExcel(v.nombre)===normVarExcel(vExcel.nombre));
    if(existente){
      existente.nombre=vExcel.nombre; // texto EXACTO del Excel actual
      existente.precio=vExcel.precio;
      if(vExcel.margen) existente.margen=vExcel.margen;
      nuevas.push(existente);
    } else {
      nuevas.push({id:nextId++,nombre:vExcel.nombre,unidades:vExcel.unidades,precio:vExcel.precio});
      creadas++;
    }
  });
  const eliminadas=viejas.filter(v=>!nuevas.includes(v)).length;
  prod.variantes=nuevas;
  if(prod.variantes.length) prod.precio=prod.variantes[0].precio;
  return {tocado:true,creadas,eliminadas};
}

function confirmarActualizarPrecios(){
  if(!preciosData.length)return;
  let actualizados=0, creados=0;
  const avisos=[];
  const conVariantesCreadas=[];
  const conVariantesEliminadas=[];
  const productosCreados=[];
  const productosSinVariantesEnEstaFila=[]; // aviso: tiene variantes en el sistema pero esta fila no especificó ninguna

  preciosData.forEach(fila=>{
    const {costo,pcts,pvs,pv1,pct1,variantesHeader,nombre,cat}=fila;

    if(fila.nuevo){
      // Producto que no existe todavía: se crea automáticamente, con la misma estructura que usa el alta manual de producto… (historial no publicado: 12-actualizar-precios-excel.md)
      const variantesFilaExcel=parsearVariantesFilaExcel(nombre,variantesHeader,pcts,pvs,costo);
      const variantes=variantesFilaExcel.map((v,i)=>({id:i+1,nombre:v.nombre,unidades:v.unidades,precio:v.precio}));
      let precio=0;
      if(variantes.length) precio=variantes[0].precio;
      else if(pv1>0) precio=pv1;
      else if(costo>0&&pct1>0) precio=Math.ceil(costo*(1+pct1/100)/100)*100;
      const dat={id:_nuevoIdProducto(),codigo:'',nombre,cat:cat||'',precio,costo:costo||0,stock:0,min:0,proveedor:'',variantes};
      db.productos.push(dat);
      productosCreados.push(nombre);
      creados++;
      return;
    }

    const prod=fila.prod;
    // Actualizar costo
    if(costo>0) prod.costo=costo;

    if(prod.variantes&&prod.variantes.length){
      const variantesFilaExcel=parsearVariantesFilaExcel(prod.nombre,variantesHeader,pcts,pvs,costo);
      const r=sincronizarVariantesProducto(prod,variantesFilaExcel);
      if(!r.tocado){
        // Esta fila del Excel no trae ninguna columna de variante, pero el
        // producto SÍ tiene variantes cargadas — no las tocamos (para no
        // vaciar por error), pero avisamos para que se revise ese caso.
        productosSinVariantesEnEstaFila.push(prod.nombre);
      } else {
        if(r.creadas>0) conVariantesCreadas.push(prod.nombre);
        if(r.eliminadas>0) conVariantesEliminadas.push(prod.nombre);
      }
    } else {
      // Producto de precio único (sin variantes, y esta fila tampoco las
      // define) — actualizar prod.precio directo.
      if(pv1>0){
        prod.precio=pv1;
      } else if(costo>0&&pct1>0){
        prod.precio=Math.ceil(costo*(1+pct1/100)/100)*100;
      }
    }
    // Guardar porcentajes (de la variante 1 y 2, como referencia general del producto)
    if(pcts&&pcts[0]>0) prod.margen1=pcts[0];
    if(pcts&&pcts[1]>0) prod.margen2=pcts[1];
    actualizados++;
  });

  guardarDB();
  cerrarModal('modal-actualizar-precios');
  renderStock();

  let partes=[`✅ ${actualizados} productos actualizados`];
  if(creados) partes.push(`${creados} creados`);
  if(conVariantesCreadas.length) partes.push(`variantes nuevas en ${conVariantesCreadas.length}`);
  if(conVariantesEliminadas.length) partes.push(`variantes quitadas en ${conVariantesEliminadas.length} (ya no estaban en el Excel)`);
  let msg=partes.join(' — ');
  if(productosSinVariantesEnEstaFila.length){
    msg+=`. ⚠️ Revisar: ${productosSinVariantesEnEstaFila.slice(0,3).join(', ')}${productosSinVariantesEnEstaFila.length>3?'...':''} tienen variantes en el sistema pero esta fila del Excel no especificó ninguna — no se tocaron.`;
  }
  const pendientes=(preciosData._revision||[]).length;
  if(pendientes){
    msg+=` — ⚠️ ${pendientes} fila(s) de "Requiere revisión" quedaron sin resolver, esos productos NO se tocaron.`;
  }
  toast(msg);
}

