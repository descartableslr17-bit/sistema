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
function renderAvisosListaPrecios(){
  const w=document.getElementById('avisos-lp-wrap'); if(w) w.innerHTML=htmlAvisosListaPrecios(revisarCambiosListaPrecios());
}
function renderRevisionPrecios(){
  try{ renderAvisosListaPrecios(); }catch(e){}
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
  const _sinPv=n=>!(n.pv1>0) && !(n.pvs||[]).some(v=>v>0) && !(n.costo>0&&n.pct1>0);
  html+='<table style="width:100%;font-size:11px;border-collapse:collapse;margin-top:6px">';
  noEncontrados.forEach(n=>{
    html+=`<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:4px 6px">${n.nombre}</td>
      <td style="padding:4px 6px;color:var(--text3)">${n.cat||''}${_sinPv(n)?' <b style="color:var(--red-text,#b00)">· sin precio de venta: no se crea</b>':''}</td>
    </tr>`;
  });
  html+='</table>';
  html+='<div style="margin-top:4px;font-size:11px;color:var(--text3)">Si alguno de estos ya existe con otro nombre en el sistema, cancelá y corregí el nombre en el Excel antes de confirmar, para que no se cree un duplicado.</div>';
  wrap.innerHTML=html;
}
// ── v173: columnas por TÍTULO ──
// Busca la fila de títulos (la que tiene una celda "PRODUCTOS") y ahí:
//   • nombre  → "PRODUCTOS"
//   • costo   → título con "COMPRA" o "COSTO" (ej. "PRECIO COMPRA ")
//   • %       → título con "%" o "AUMENTO" (ej. "% DE AUMENTO", celda combinada D:H)
//   • precios → título con "CANTIDAD" o "VENTA" (ej. "CANTIDAD Y PRECIOS", combinada I:M)
// Un título combinado abarca todas sus columnas; si no está combinado, el grupo
// llega hasta el próximo título (máximo 5). Cualquier otro título ("Proveedor",
// "Precio general" de las listas viejas, notas…) se ignora. Si falta alguno de
// los cuatro, no se carga nada.
function _normTituloLP(v){
  return String(v==null?'':v).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
}
function detectarColumnasListaPrecios(ws, rows){
  const ref=ws['!ref']?XLSX.utils.decode_range(ws['!ref']):{s:{r:0,c:0}};
  const r0=ref.s.r, c0=ref.s.c;
  const letra=c=>XLSX.utils.encode_col(c+c0);
  let fila=-1;
  for(let i=0;i<Math.min(15,rows.length);i++){
    if((rows[i]||[]).some(c=>_normTituloLP(c)==='PRODUCTOS')){ fila=i; break; }
  }
  if(fila<0) return {ok:false, mensaje:'No encontré la fila de títulos (una celda que diga "PRODUCTOS") en las primeras 15 filas.'};
  const t=(rows[fila]||[]).map(_normTituloLP);
  const merges=(ws['!merges']||[]).map(m=>({r1:m.s.r-r0,r2:m.e.r-r0,c1:m.s.c-c0,c2:m.e.c-c0}));
  const conTitulo=t.map((x,i)=>x?i:-1).filter(i=>i>=0);
  const grupo=(c)=>{
    const m=merges.find(m=>m.r1<=fila&&m.r2>=fila&&m.c1===c);
    if(m) return Array.from({length:Math.min(5,m.c2-m.c1+1)},(_,k)=>c+k);
    const sig=conTitulo.find(i=>i>c); const fin=Math.min(c+5, sig==null?c+5:sig);
    return Array.from({length:Math.max(1,fin-c)},(_,k)=>c+k);
  };
  const nombre=t.indexOf('PRODUCTOS');
  const costo=t.findIndex(x=>/COMPRA|COSTO/.test(x));
  const pct0=t.findIndex(x=>/%|AUMENTO/.test(x));
  const pv0=t.findIndex(x=>/CANTIDAD|VENTA/.test(x));
  const faltan=[];
  if(costo<0) faltan.push('"PRECIO COMPRA"');
  if(pct0<0) faltan.push('"% DE AUMENTO"');
  if(pv0<0) faltan.push('"CANTIDAD Y PRECIOS"');
  if(faltan.length) return {ok:false, mensaje:'En la fila '+(fila+r0+1)+' de títulos no encontré: '+faltan.join(', ')+'.'};
  const pct=grupo(pct0), pv=grupo(pv0);
  const usadas=[nombre,costo].concat(pct,pv);
  if(new Set(usadas).size!==usadas.length) return {ok:false, mensaje:'Los títulos de la fila '+(fila+r0+1)+' se superponen (revisá las celdas combinadas).'};
  const rango=a=>a.length>1?letra(a[0])+' a '+letra(a[a.length-1]):letra(a[0]);
  const ignoradas=conTitulo.filter(i=>!usadas.includes(i)).map(i=>letra(i)+' ("'+String(rows[fila][i]).trim()+'")');
  return {ok:true, fila, nombre, costo, pct, pv,
    resumen:{filaTitulos:fila+r0+1, nombre:letra(nombre), costo:letra(costo), pct:rango(pct), pv:rango(pv), ignoradas}};
}
function avisarErrorListaPrecios(msg){
  preciosData=[];
  const dz=document.getElementById('drop-zone-precios');
  if(dz) dz.innerHTML='<div style="font-size:24px">⛔</div><div style="font-weight:600;color:var(--red-text,#b00)">'+msg+'</div><div style="font-size:11px;color:var(--text3);margin-top:4px">Cerrá esta ventana y volvé a abrirla para subir otro archivo.</div>';
  const pv=document.getElementById('precios-preview'); if(pv) pv.style.display='none';
  const b=document.getElementById('btn-confirmar-precios'); if(b) b.disabled=true;
  alert(msg);
}
// v173: control antes de guardar. Compara lo que va a quedar con lo que hay hoy.
function revisarCambiosListaPrecios(){
  const av={costoMayor:[], cambioCosto:[], cambioPrecio:[], pierdeVariantes:[], repetidos:[]};
  const pct=(a,b)=>Math.round(Math.abs(a-b)/b*100);
  // v187: dos o más filas del Excel que van al MISMO producto del sistema. Al guardar,
  // la última pisa a la anterior, y en la próxima carga vuelve a salir el aviso de
  // "cambia más de 50%" (por eso se repetía siempre el mismo cartel).
  const porProd={};
  (preciosData||[]).forEach((f,i)=>{ if(!f.nuevo && f.prod){ (porProd[f.prod.id]=porProd[f.prod.id]||[]).push(i); } });
  const idsRepetidos=new Set();
  Object.keys(porProd).forEach(pid=>{
    const idxs=porProd[pid]; if(idxs.length<2) return;
    idsRepetidos.add(+pid);
    const p=preciosData[idxs[0]].prod;
    const norm=normalizarNombreImportPrecios;
    av.repetidos.push({prod:p, filas:idxs.map(i=>{ const f=preciosData[i];
      return {idx:i, nombre:f.nombre, costo:f.costo, porAlias: norm(f.nombre)!==norm(p.nombre)}; })});
  });
  (preciosData||[]).forEach(f=>{
    if(f.nuevo || !f.prod) return;
    if(idsRepetidos.has(f.prod.id)) return; // ya se avisa arriba como "repetido"
    const p=f.prod;
    const vars=parsearVariantesFilaExcel(p.nombre,f.variantesHeader,f.pcts,f.pvs,f.costo);
    const tieneVars=p.variantes&&p.variantes.length;
    let precioPrincipal=0;
    if(tieneVars&&vars.length) precioPrincipal=vars[0].precio;
    else if(!tieneVars) precioPrincipal=f.pv1>0?f.pv1:(f.costo>0&&f.pct1>0?Math.ceil(f.costo*(1+f.pct1/100)/100)*100:0);
    // Costo mayor que TODOS sus precios de venta, y que no pasaba ya en el sistema
    // (hay productos cuyo costo es por bulto y el primer precio por unidad: eso no es un error).
    const maxNuevo=Math.max(precioPrincipal, ...vars.map(v=>v.precio||0));
    const maxViejo=Math.max(p.precio||0, ...((p.variantes||[]).map(v=>v.precio||0)));
    const yaPasaba=(p.costo||0)>0 && maxViejo>0 && p.costo>maxViejo;
    if(f.costo>0 && maxNuevo>0 && f.costo>maxNuevo && !yaPasaba)
      av.costoMayor.push(p.nombre+': compra '+fmt(f.costo)+' / venta más alta '+fmt(maxNuevo));
    if(f.costo>0 && p.costo>0 && pct(f.costo,p.costo)>50)
      av.cambioCosto.push(p.nombre+': '+fmt(p.costo)+' → '+fmt(f.costo));
    if(tieneVars && vars.length){
      vars.forEach(v=>{
        const vieja=p.variantes.find(x=>normVarExcel(x.nombre)===normVarExcel(v.nombre));
        if(vieja && vieja.precio>0 && pct(v.precio,vieja.precio)>50) av.cambioPrecio.push(p.nombre+' ('+v.nombre+'): '+fmt(vieja.precio)+' → '+fmt(v.precio));
      });
      const quedan=p.variantes.filter(x=>!vars.some(v=>normVarExcel(v.nombre)===normVarExcel(x.nombre)));
      if(quedan.length) av.pierdeVariantes.push(p.nombre+': se quita '+quedan.map(x=>x.nombre).join(', '));
    } else if(!tieneVars && precioPrincipal>0 && p.precio>0 && pct(precioPrincipal,p.precio)>50){
      av.cambioPrecio.push(p.nombre+': '+fmt(p.precio)+' → '+fmt(precioPrincipal));
    }
  });
  av.total=av.costoMayor.length+av.cambioCosto.length+av.cambioPrecio.length+av.pierdeVariantes.length+av.repetidos.length;
  return av;
}
function htmlAvisosListaPrecios(av){
  if(!av.total) return '<div style="margin:8px 0;padding:8px 10px;border-radius:var(--radius);background:var(--green-bg,#e8f5e9);color:var(--green-text,#1b5e20);font-size:12px;font-weight:600">✅ Control: ningún costo mayor al precio de venta, ningún cambio de más de 50% y ningún producto pierde variantes.</div>';
  const bloque=(titulo,arr)=>arr.length?'<div style="margin-top:6px"><b>'+titulo+' ('+arr.length+')</b><div style="max-height:110px;overflow:auto;font-size:11px;line-height:1.5">'+arr.slice(0,60).map(x=>'• '+x).join('<br>')+(arr.length>60?'<br>… y '+(arr.length-60)+' más':'')+'</div></div>':'';
  return '<div style="margin:8px 0;padding:8px 10px;border-radius:var(--radius);border:2px solid var(--red-text,#b00);background:var(--red-bg,#fdecea);color:var(--red-text,#b00);font-size:12px">'+
    '<div style="font-weight:700">⚠️ Revisá antes de confirmar: '+av.total+' aviso(s). Si ves muchos, puede que las columnas estén corridas: cancelá y no se guarda nada.</div>'+
    bloque('Costo mayor que el precio de venta',av.costoMayor)+
    bloque('Precio de compra cambia más de 50%',av.cambioCosto)+
    bloque('Precio de venta cambia más de 50%',av.cambioPrecio)+
    bloque('Productos que pierden variantes',av.pierdeVariantes)+htmlRepetidosListaPrecios(av.repetidos)+'</div>';
}
// v187: bloque "dos filas del Excel van al mismo producto" con botón para separar
function htmlRepetidosListaPrecios(rep){
  if(!rep||!rep.length) return '';
  const esc=t=>String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  return '<div style="margin-top:8px"><b>Filas del Excel que van al mismo producto ('+rep.length+')</b>'+
    '<div style="font-size:11px;margin:2px 0 4px">Al guardar, la última fila pisa a la anterior y la próxima vez vuelve a salir este cartel.</div>'+
    rep.map(r=>'<div style="background:#fff;border-radius:6px;padding:6px 8px;margin-top:4px;color:var(--text1,#222)">'+
      '<div style="font-weight:600">'+esc(r.prod.nombre)+' <span style="font-weight:400;color:var(--text3)">(en el sistema)</span> recibe:</div>'+
      r.filas.map(f=>'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:2px 0">'+
        '<span>• Fila del Excel "<b>'+esc(f.nombre)+'</b>" — compra '+fmt(f.costo||0)+'</span>'+
        (f.porAlias?'<button class="btn" style="padding:2px 8px;font-size:11px;white-space:nowrap" onclick="separarFilaRepetidaLP('+f.idx+')" title="Esta fila no es este producto: elegí el correcto abajo">↩️ No es este: elegir otro</button>':'<span style="color:var(--text3);font-size:11px;white-space:nowrap">mismo nombre</span>')+
      '</div>').join('')+
      (r.filas.every(f=>!f.porAlias)?'<div style="font-size:11px;color:var(--text3);margin-top:2px">Está dos veces con el mismo nombre en el Excel: borrá una de las filas en el Excel.</div>':'')+
    '</div>').join('')+'</div>';
}
// "Elegir otro producto": olvida que ese nombre del Excel era este producto y la fila
// pasa a "Requiere revisión", para elegir el producto correcto (o crear uno nuevo).
function separarFilaRepetidaLP(idx){
  const f=preciosData[idx]; if(!f||!f.prod) return;
  const prod=f.prod; const norm=normalizarNombreImportPrecios; const n=norm(f.nombre);
  prod.aliasesExcel=(prod.aliasesExcel||[]).filter(a=>a!==n);
  guardarDB();
  const cand=db.productos.filter(p=>{ const pn=norm(p.nombre); return pn.includes(n)||n.includes(pn)||(prod.cat&&p.cat===prod.cat); });
  if(!cand.some(p=>p.id===prod.id)) cand.unshift(prod);
  preciosData.splice(idx,1);
  if(!preciosData._revision) preciosData._revision=[];
  preciosData._revision.push({nombre:f.nombre,cat:prod.cat||'',costo:f.costo,pct1:f.pct1,pct2:f.pct2,pv1:f.pv1,pv2:f.pv2,pcts:f.pcts,pvs:f.pvs,variantesHeader:f.variantesHeader,
    candidatos:cand.slice(0,12).map(p=>({id:p.id,nombre:p.nombre}))});
  renderRevisionPrecios();
  document.getElementById('btn-confirmar-precios').disabled=preciosData.length===0;
  try{ const w=document.getElementById('revision-wrap'); if(w) w.scrollIntoView({behavior:'smooth',block:'center'}); }catch(e){}
  toast('Elegí abajo a qué producto va "'+f.nombre+'"');
}
function htmlColumnasListaPrecios(r){
  return '<div style="margin-bottom:8px;padding:8px 10px;border-radius:var(--radius);background:var(--bg2);font-size:12px;line-height:1.6">'+
    '<b>📋 Columnas que se usaron</b> (títulos en la fila '+r.filaTitulos+'):<br>'+
    'Producto: <b>'+r.nombre+'</b> · Precio de compra: <b>'+r.costo+'</b> · % de aumento: <b>'+r.pct+'</b> · Precios de venta: <b>'+r.pv+'</b>'+
    (r.ignoradas.length?'<br><span style="color:var(--text3)">No se usan: '+r.ignoradas.join(', ')+'</span>':'')+'</div>';
}
function handleFilePrecios(file){
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=new Uint8Array(e.target.result);
    const wb=XLSX.read(data,{type:'array'});
    // v173: SOLO la hoja de la lista de precios (nunca "Hoja1" ni las de comparación).
    const sheetName=wb.SheetNames.find(s=>s.trim().toUpperCase()==='LISTA DE PRECIOS LR')||
                    wb.SheetNames.find(s=>s.toUpperCase().includes('LISTA DE PRECIOS'));
    if(!sheetName){ avisarErrorListaPrecios('No encontré la hoja "LISTA DE PRECIOS LR" en este archivo (hojas: '+wb.SheetNames.join(', ')+'). No se cargó nada.'); return; }
    const ws=wb.Sheets[sheetName];
    const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:true,blankrows:true});
    // v173: las columnas se buscan por los TÍTULOS de la fila de encabezado, no por posición.
    const cols=detectarColumnasListaPrecios(ws, rows);
    if(!cols.ok){ avisarErrorListaPrecios(cols.mensaje+' No se cargó nada.'); return; }
    console.log('Lista de precios → hoja', sheetName, '| columnas', cols.resumen);
    preciosData=[];
    const matchados=[];
    const noEncontrados=[];
    const revision=[]; // v031 — filas sin match exacto pero con candidatos parciales: requieren confirmación manual
    let catActual='';
    let variantesHeader=['','','','',''];
    rows.forEach((row,ri)=>{
      if(ri<=cols.fila) return; // título del negocio, contacto, leyenda y la fila de títulos
      const num=c=>{ const v=row[c]; return typeof v==='number'&&isFinite(v)?v:(+v||0); };
      const nombre=String(row[cols.nombre]||'').trim();
      const costo=num(cols.costo);
      // Siempre 6 posiciones (el resto del importador las espera así); las que no existen valen 0.
      const pcts=[0,1,2,3,4,5].map(i=>cols.pct[i]!=null?num(cols.pct[i]):0);
      const pvs=[0,1,2,3,4,5].map(i=>cols.pv[i]!=null?num(cols.pv[i]):0);
      const pv1=pvs[0],pv2=pvs[1],pct1=pcts[0],pct2=pcts[1];
      // Fila de ENCABEZADO de bloque: sin costo ni precios numéricos,
      // pero con texto (nombre de variante) en alguna columna J..N —
      // define la categoría y los nombres de variante que van a
      // heredar todas las filas de producto siguientes.
      const nombresVariantesEnFila=[0,1,2,3,4].map(i=>{
        const v=cols.pv[i]!=null?row[cols.pv[i]]:'';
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
          noEncontrados.push({nombre,costo,pct1,pct2,pv1,pv2,pvs,cat:catActual});
        }
      }
    });
    if(!matchados.length && !noEncontrados.length && !revision.length){
      avisarErrorListaPrecios('Encontré los títulos pero ninguna fila con productos y precios debajo.'); return;
    }
    preciosData._columnas=cols.resumen;
    // Preview
    let html=htmlColumnasListaPrecios(cols.resumen)+'<div id="avisos-lp-wrap"></div>';
    html+='<div style="font-weight:600;margin-bottom:8px;color:var(--success)">✅ '+matchados.length+' productos encontrados:</div>';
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
    renderAvisosListaPrecios();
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
    { const _be=document.getElementById('btn-editar-desde-comp'); if(_be) _be.style.display='none'; } // v180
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
  // v173: si el control encontró algo raro, se pide confirmación explícita.
  const avLP=revisarCambiosListaPrecios();
  if(avLP.total && !confirm('⚠️ El control encontró '+avLP.total+' aviso(s):\n'+
      (avLP.costoMayor.length?'• '+avLP.costoMayor.length+' con costo mayor al precio de venta\n':'')+
      (avLP.cambioCosto.length?'• '+avLP.cambioCosto.length+' con el precio de compra cambiando más de 50%\n':'')+
      (avLP.cambioPrecio.length?'• '+avLP.cambioPrecio.length+' con el precio de venta cambiando más de 50%\n':'')+
      (avLP.pierdeVariantes.length?'• '+avLP.pierdeVariantes.length+' que pierden variantes\n':'')+
      (avLP.repetidos.length?'• '+avLP.repetidos.length+' producto(s) que reciben más de una fila del Excel\n':'')+
      '\nSi son muchos, las columnas pueden estar corridas: tocá Cancelar y no se guarda nada.\n¿Guardar igual?')) return;
  let actualizados=0, creados=0;
  const avisos=[];
  const conVariantesCreadas=[];
  const conVariantesEliminadas=[];
  const productosCreados=[];
  const nuevosSinPrecio=[];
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
      // v173: un producto nuevo sin ningún precio de venta no se crea (quedaría a $0).
      if(!(precio>0)){ nuevosSinPrecio.push(nombre); return; }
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
  if(nuevosSinPrecio.length) msg+=` — ⚠️ ${nuevosSinPrecio.length} producto(s) nuevo(s) sin precio de venta NO se crearon: ${nuevosSinPrecio.slice(0,3).join(', ')}${nuevosSinPrecio.length>3?'...':''}`;
  const pendientes=(preciosData._revision||[]).length;
  if(pendientes){
    msg+=` — ⚠️ ${pendientes} fila(s) de "Requiere revisión" quedaron sin resolver, esos productos NO se tocaron.`;
  }
  toast(msg);
}

