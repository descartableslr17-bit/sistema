// LR Descartables — listas de precios
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── MENU PRODUCTOS ──
function toggleMenuProductos(e){
  e.stopPropagation();
  var m=document.getElementById('menu-productos');
  if(m.style.display==='none'||!m.style.display){
    var r=document.getElementById('btn-menu-productos').getBoundingClientRect();
    m.style.top=(r.bottom+4)+'px';
    m.style.left=r.left+'px';
    m.style.display='block';
  } else {
    m.style.display='none';
  }
}
function cerrarMenuProductos(){
  var m=document.getElementById('menu-productos');
  if(m) m.style.display='none';
}
document.addEventListener('click',function(e){
  var w=document.querySelector('.dropdown-wrapper');
  if(w&&!w.contains(e.target)) cerrarMenuProductos();
});

// ── GUARDAR CAMBIOS ──
function guardarCambios(){
  try{
    var data=JSON.stringify(db,null,2);
    var blob=new Blob([data],{type:'application/json'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    var d=new Date();
    var fecha=d.getFullYear()+''+(d.getMonth()+1+'').padStart(2,'0')+''+( d.getDate()+'').padStart(2,'0');
    a.href=url;a.download='LR_datos_'+fecha+'.json';
    document.body.appendChild(a);a.click();
    document.body.removeChild(a);URL.revokeObjectURL(url);
    toast('✅ Datos guardados como archivo JSON');
  }catch(e){toast('Error al guardar');}
}

// ── LISTAS DE PRECIOS ──
var _ovMousedownTarget=null;

var listaEditando=null;
var listaStep=1; // 1=info, 2=seleccionar productos, 3=editar precios

function abrirModalListasPrecios(){
  // Resetear siempre al abrir para que no quede en estado inconsistente
  listaEditando=null;
  listaStep=1;
  var panel=document.getElementById('listas-panel');
  var wrap=document.getElementById('listas-lista-wrap');
  if(panel) panel.style.display='none';
  if(wrap) wrap.style.display='block';
  renderListasPrecios();
  document.getElementById('modal-listas-precios').style.display='flex';
  // Se suma a los overlays 'open' para que Escape lo encuentre (manejarEscapeGlobal) (historial no publicado: 03-listas-de-precios.md)
  document.getElementById('modal-listas-precios').classList.add('open');
}
function cerrarModalListasPrecios(){
  document.getElementById('modal-listas-precios').style.display='none';
  document.getElementById('modal-listas-precios').classList.remove('open'); // v106
  listaEditando=null;
  listaStep=1;
}

function renderListasPrecios(){
  // Filtro defensivo: si quedó alguna entrada null/corrupta de un guardado fallido anterior,
  // la sacamos acá para que nunca vuelva a romper el modal.
  db.listasPrecios=(db.listasPrecios||[]).filter(function(l){return l&&typeof l==='object'&&l.nombre;});
  var listas=db.listasPrecios;
  var html='';
  if(!listas.length){
    html='<div class="empty" style="padding:20px 0">No hay listas creadas todavía</div>';
  } else {
    html='<table style="width:100%;border-collapse:collapse;font-size:13px">';
    html+='<thead><tr style="background:var(--bg2)"><th style="padding:8px;text-align:left">Nombre</th><th style="padding:8px;text-align:center">Productos</th><th style="padding:8px;text-align:center">Acciones</th></tr></thead><tbody>';
    listas.forEach(function(l){
      html+='<tr style="border-bottom:1px solid var(--border)">';
      html+='<td style="padding:8px;font-weight:500">'+l.nombre+'</td>';
      html+='<td style="padding:8px;text-align:center">'+( l.items||[]).length+' productos</td>';
      html+='<td style="padding:8px;text-align:center;display:flex;gap:6px;justify-content:center">';
      html+='<button class="btn btn-primary" style="font-size:11px;padding:3px 10px;height:26px" onclick="editarLista('+l.id+')">Editar</button>';
      html+='<button class="btn" style="font-size:11px;padding:3px 10px;height:26px" onclick="verLista('+l.id+')" title="Ver vista previa de la lista">👁 Ver</button>';
      html+='<button class="btn btn-danger" style="font-size:11px;padding:3px 10px;height:26px" onclick="eliminarLista('+l.id+')">Eliminar</button>';
      html+='</td></tr>';
    });
    html+='</tbody></table>';
  }
  document.getElementById('listas-lista').innerHTML=html;
}

function nuevaLista(){
  listaEditando={id:Date.now(),nombre:'',items:[]};
  listaStep=1;
  mostrarStepLista();
  document.getElementById('listas-panel').style.display='block';
  document.getElementById('listas-lista-wrap').style.display='none';
}

function editarLista(id){
  var l=(db.listasPrecios||[]).find(function(x){return x.id===id;});
  if(!l) return;
  listaEditando=JSON.parse(JSON.stringify(l));
  listaStep=2;
  mostrarStepLista();
  document.getElementById('listas-panel').style.display='block';
  document.getElementById('listas-lista-wrap').style.display='none';
}

function volverAListas(){
  listaEditando=null;
  listaStep=1;
  // Si mientras estábamos editando llegó una versión más nueva de listasPrecios desde otra computadora, recién ahora (que ya no hay ninguna edición en cur… (historial no publicado: 03-listas-de-precios.md)
  if(_listasPreciosRemotoPendiente){
    db.listasPrecios = _listasPreciosRemotoPendiente;
    _listasPreciosRemotoPendiente = null;
  }
  document.getElementById('listas-panel').style.display='none';
  document.getElementById('listas-lista-wrap').style.display='block';
  renderListasPrecios();
}

function mostrarStepLista(){
  document.getElementById('lista-step1').style.display=listaStep===1?'block':'none';
  document.getElementById('lista-step2').style.display=listaStep===2?'block':'none';
  document.getElementById('lista-step3').style.display=listaStep===3?'block':'none';
  if(listaStep===1){
    document.getElementById('lista-nombre-input').value=listaEditando?listaEditando.nombre:'';
  }
  if(listaStep===2){
    renderSeleccionProductos();
    // Foco una sola vez al entrar al paso, no en cada render… (historial no publicado: 03-listas-de-precios.md)
    var inpBuscar=document.getElementById('lista-buscar-prod');
    if(inpBuscar) setTimeout(function(){inpBuscar.focus();},50);
  }
  if(listaStep===3) renderEditarPrecios();
}

function avanzarStep1(){
  var nombre=document.getElementById('lista-nombre-input').value.trim();
  if(!nombre){alert('Ingresá un nombre para la lista');return;}
  listaEditando.nombre=nombre;
  listaStep=2;
  mostrarStepLista();
}

// Ya no genera el <input> de búsqueda (vive fijo en el HTML de la página, ver lista-step2 más arriba) (historial no publicado: 03-listas-de-precios.md)
function renderSeleccionProductos(mantenerScroll){
  var busca=(document.getElementById('lista-buscar-prod')||{value:''}).value.toLowerCase();
  // Guardar posición del scroll antes de re-renderizar
  var scrollDiv=document.getElementById('lista-scroll-prods');
  var scrollPos=mantenerScroll&&scrollDiv?scrollDiv.scrollTop:0;

  var prods=db.productos.filter(function(p){
    return !busca||p.nombre.toLowerCase().includes(busca)||p.cat.toLowerCase().includes(busca);
  });
  var selIds=(listaEditando.items||[]).map(function(i){return i.pid;});
  var contador=document.getElementById('lista-step2-contador');
  if(contador) contador.textContent=selIds.length+' producto(s) seleccionados';
  var html='<div id="lista-scroll-prods" style="max-height:320px;overflow-y:auto">';
  // Agrupar por categoría
  var cats=[...new Set(prods.map(function(p){return p.cat;}))];
  cats.forEach(function(cat){
    var catProds=prods.filter(function(p){return p.cat===cat;});
    html+='<div style="font-size:11px;font-weight:600;color:var(--text3);padding:6px 0 2px;text-transform:uppercase;letter-spacing:.5px">'+cat+'</div>';
    catProds.forEach(function(p){
      var checked=selIds.includes(p.id);
      html+='<label style="display:flex;align-items:center;gap:8px;padding:5px 4px;cursor:pointer;border-radius:4px">';
      html+='<input type="checkbox" '+(checked?'checked':'')+ ' onchange="toggleProdLista('+p.id+')" style="width:14px;height:14px">';
      html+='<span style="font-size:12px">'+p.nombre+'</span>';
      html+='</label>';
    });
  });
  html+='</div>';
  document.getElementById('lista-step2-body').innerHTML=html;

  // Restaurar posición del scroll
  if(scrollPos>0){
    var newDiv=document.getElementById('lista-scroll-prods');
    if(newDiv) newDiv.scrollTop=scrollPos;
  }
}
// Pausa antes de filtrar mientras se escribe (debounce), para no reconstruir la grilla completa en cada tecla (historial no publicado: 03-listas-de-precios.md)
var _listaBuscarProdTimer=null;
function onBuscarProdListaInput(){
  clearTimeout(_listaBuscarProdTimer);
  _listaBuscarProdTimer=setTimeout(function(){
    renderSeleccionProductos(false);
  },180);
}
// Escape con el foco en el buscador NUNCA cierra ni descarta Lista de Precios: primero borra el texto (y vuelve a mostrar la lista completa; lo tildado… (historial no publicado: 03-listas-de-precios.md)
function onKeydownBuscarProdLista(e,input){
  if(e.key!=='Escape') return;
  e.preventDefault();
  e.stopPropagation();
  if(input.value){
    input.value='';
    clearTimeout(_listaBuscarProdTimer); // por si había un filtrado pendiente
    renderSeleccionProductos(false);
  } else {
    input.blur();
  }
}

function toggleProdLista(pid){
  if(!listaEditando.items) listaEditando.items=[];
  var idx=listaEditando.items.findIndex(function(i){return i.pid===pid;});
  if(idx>=0){
    listaEditando.items.splice(idx,1);
  } else {
    var prod=db.productos.find(function(p){return p.id===pid;});
    if(!prod) return;
    var item={pid:pid,nombre:prod.nombre,variantes:[]};
    (prod.variantes||[]).forEach(function(v){
      item.variantes.push({vid:v.id,nombre:v.nombre,precioBase:v.precio,precio:v.precio});
    });
    listaEditando.items.push(item);
  }
  // Pasar true para mantener el scroll al mismo lugar
  renderSeleccionProductos(true);
}

function avanzarStep2(){
  if(!(listaEditando.items||[]).length){alert('Seleccioná al menos un producto');return;}
  listaStep=3;
  mostrarStepLista();
}

function renderEditarPrecios(){
  var fmt=function(n){return '$'+Math.round(n).toLocaleString('es-AR');};
  // Guardar posición del scroll antes de re-renderizar
  var scrollWrap=document.getElementById('lista-step3-body');
  var scrollDiv=scrollWrap?scrollWrap.querySelector('div'):null;
  var scrollPos=scrollDiv?scrollDiv.scrollTop:0;

  var html='<div id="lista-precios-scroll" style="max-height:380px;overflow-y:auto">';
  html+='<table style="width:100%;border-collapse:collapse;font-size:12px">';
  html+='<thead><tr style="background:var(--bg2);position:sticky;top:0"><th style="padding:6px;text-align:left">Producto / Variante</th><th style="padding:6px;text-align:right">Precio lista</th><th style="padding:6px;text-align:right">Precio especial</th><th style="padding:6px;text-align:center"></th></tr></thead><tbody>';
  (listaEditando.items||[]).forEach(function(item){
    item.variantes.forEach(function(v,vi){
      html+='<tr style="border-bottom:1px solid var(--border)">';
      if(vi===0){
        html+='<td style="padding:6px;font-weight:500" rowspan="'+item.variantes.length+'">'+item.nombre+'</td>';
      }
      html+='<td style="padding:6px;text-align:right;color:var(--text3)">'+v.nombre+': '+fmt(v.precioBase)+'</td>';
      // onkeydown: bloquear Enter para que no cierre el modal ni haga submit
      html+='<td style="padding:6px"><input type="number" min="0" value="'+v.precio+'" onchange="actualizarPrecioLista('+item.pid+','+v.vid+',this.value)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();}" style="width:100%;padding:3px 6px;border:1px solid var(--border);border-radius:4px;background:var(--bg2);color:var(--text1);text-align:right"></td>';
      html+='<td style="padding:6px;text-align:center"><span onclick="eliminarVarianteLista('+item.pid+','+v.vid+')" style="cursor:pointer;color:var(--danger,#dc3545);font-weight:700;padding:2px 6px" title="Quitar esta variante de la lista">✕</span></td>';
      html+='</tr>';
    });
  });
  html+='</tbody></table></div>';
  document.getElementById('lista-step3-body').innerHTML=html;

  // Restaurar scroll
  var newDiv=document.getElementById('lista-precios-scroll');
  if(newDiv&&scrollPos>0) newDiv.scrollTop=scrollPos;
}

function eliminarVarianteLista(pid,vid){
  var item=(listaEditando.items||[]).find(function(i){return i.pid===pid;});
  if(!item) return;
  item.variantes=item.variantes.filter(function(v){return v.vid!==vid;});
  // Si el producto se quedó sin variantes, sacamos el producto entero de la lista
  if(!item.variantes.length){
    listaEditando.items=listaEditando.items.filter(function(i){return i.pid!==pid;});
  }
  renderEditarPrecios();
}

// ── VER LISTA (vista previa antes de decidir si descargar la imagen) ──
var verListaIdActual=null;
// Arma el HTML de la tabla de una lista (producto/variante/precio, agrupado
// por categoría). Reutilizada por verLista() y por la pestaña de solo
// lectura "Precios" del cliente (v028), para no duplicar el armado.
function renderTablaListaPrecios(lista){
  if(!lista||!lista.items||!lista.items.length){
    return '<div class="empty" style="padding:20px 0">Esta lista todavía no tiene productos.</div>';
  }
  var fmtLocal=function(n){return '$'+Math.round(n).toLocaleString('es-AR');};
  // Agrupar por categoría, igual criterio que usa descargarImagenLista() —
  // no se toca esa función, solo se reutiliza la misma idea de agrupación
  // acá para que la vista previa se vea igual que la imagen que se genera.
  var grupos={};
  lista.items.forEach(function(item){
    var prod=db.productos.find(function(p){return p.id===item.pid;});
    var cat=(prod&&prod.cat)||'PRODUCTOS';
    if(!grupos[cat]) grupos[cat]=[];
    grupos[cat].push(item);
  });
  var html='';
  Object.keys(grupos).sort().forEach(function(cat){
    html+='<div style="font-size:12px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.5px;margin:14px 0 6px;border-bottom:1px solid var(--border);padding-bottom:4px">'+cat+'</div>';
    html+='<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:4px">';
    grupos[cat].forEach(function(item){
      html+='<tr style="border-bottom:1px solid var(--border)">';
      html+='<td style="padding:6px 4px;font-weight:500">'+item.nombre+'</td>';
      html+='<td style="padding:6px 4px;text-align:right">'+item.variantes.map(function(v){
        return '<span style="margin-left:12px"><span style="color:var(--text3)">'+v.nombre+':</span> <strong>'+fmtLocal(v.precio)+'</strong></span>';
      }).join('')+'</td>';
      html+='</tr>';
    });
    html+='</table>';
  });
  return html;
}
function verLista(listaId){
  var lista=(db.listasPrecios||[]).find(function(l){return l.id===listaId;});
  if(!lista){alert('No se encontró la lista.');return;}
  verListaIdActual=listaId;
  document.getElementById('ver-lista-titulo').textContent='🏷️ Lista de precios — '+lista.nombre;
  document.getElementById('ver-lista-body').innerHTML=renderTablaListaPrecios(lista);
  document.getElementById('modal-ver-lista').style.display='flex';
  document.getElementById('modal-ver-lista').classList.add('open'); // v106 (ver abrirModalListasPrecios)
}
function cerrarModalVerLista(){
  document.getElementById('modal-ver-lista').style.display='none';
  document.getElementById('modal-ver-lista').classList.remove('open'); // v106
  verListaIdActual=null;
}

// ── DESCARGAR LISTA DE PRECIOS COMO IMAGEN ──
function descargarImagenLista(listaId){
  var lista=(db.listasPrecios||[]).find(function(l){return l.id===listaId;});
  // Si estamos editando una lista nueva (todavía sin guardar) usamos listaEditando directamente
  if(!lista && listaEditando && listaEditando.id===listaId) lista=listaEditando;
  if(!lista || !lista.items || !lista.items.length){
    alert('Esta lista todavía no tiene productos para exportar.');
    return;
  }
  if(typeof html2canvas==='undefined'){
    alert('No se pudo cargar la herramienta de imágenes. Revisá tu conexión a internet e intentá de nuevo.');
    return;
  }
  toast('Generando imagen...');
  var fmt=function(n){return '$'+Math.round(n).toLocaleString('es-AR');};
  var cfg=db.config||{};
  var nombreNeg=cfg.negNombre||'DESCARTABLES LR';
  var dirNeg=cfg.negDir||'';
  var wpNeg=cfg.negWp||'';
  var colorPrim=cfg.listaColorPrimario||'#16a34a';
  var colorTexto=cfg.listaColorTexto||'#222222';
  var logo=cfg.listaLogo||'';
  var mostrarDir=cfg.listaMostrarDireccion!==false;
  var mostrarWp=cfg.listaMostrarWp!==false;
  var mostrarFecha=cfg.listaMostrarFecha!==false;

  // Agrupar por categoría del producto si la tenemos, si no todo en un bloque
  var grupos={};
  lista.items.forEach(function(item){
    var prod=db.productos.find(function(p){return p.id===item.pid;});
    var cat=(prod&&prod.cat)||'PRODUCTOS';
    if(!grupos[cat]) grupos[cat]=[];
    grupos[cat].push(item);
  });

  var bodyHtml='';
  Object.keys(grupos).sort().forEach(function(cat){
    bodyHtml+='<div style="font-size:13px;font-weight:700;color:'+colorPrim+';text-transform:uppercase;letter-spacing:.5px;margin:14px 0 6px;border-bottom:2px solid '+colorPrim+';padding-bottom:3px">'+cat+'</div>';
    grupos[cat].forEach(function(item){
      bodyHtml+='<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 0;border-bottom:1px dashed #ddd">';
      bodyHtml+='<div style="font-size:13px;color:'+colorTexto+';max-width:60%">'+item.nombre+'</div>';
      bodyHtml+='<div style="font-size:12px;color:#555;text-align:right">'+item.variantes.map(function(v){
        return '<span style="margin-left:10px"><b style="color:'+colorPrim+'">'+v.nombre+':</b> '+fmt(v.precio)+'</span>';
      }).join('')+'</div>';
      bodyHtml+='</div>';
    });
  });

  var infoLinea=[mostrarDir&&dirNeg?dirNeg:null, mostrarWp&&wpNeg?'WhatsApp: '+wpNeg:null].filter(Boolean).join(' · ');

  var wrap=document.createElement('div');
  wrap.style.position='fixed';
  wrap.style.left='-9999px';
  wrap.style.top='0';
  wrap.style.width='760px';
  wrap.style.background='#ffffff';
  wrap.style.fontFamily="'DM Sans', Arial, sans-serif";
  wrap.style.padding='28px';
  wrap.innerHTML=
    '<div style="text-align:center;margin-bottom:18px">'+
      (logo?'<img src="'+logo+'" style="max-height:70px;max-width:200px;object-fit:contain;margin-bottom:8px">':'')+
      '<div style="font-size:24px;font-weight:800;color:'+colorPrim+'">'+nombreNeg+'</div>'+
      (infoLinea?'<div style="font-size:12px;color:#777;margin-top:2px">'+infoLinea+'</div>':'')+
      '<div style="font-size:15px;font-weight:600;margin-top:10px;color:'+colorTexto+'">Lista de precios — '+lista.nombre+'</div>'+
      (mostrarFecha?'<div style="font-size:11px;color:#999">Vigente al '+new Date().toLocaleDateString('es-AR')+'</div>':'')+
    '</div>'+
    bodyHtml+
    '<div style="text-align:center;margin-top:20px;font-size:11px;color:#999">Precios sujetos a cambio sin previo aviso · Gracias por elegirnos</div>';

  document.body.appendChild(wrap);
  html2canvas(wrap,{scale:2,backgroundColor:'#ffffff'}).then(function(canvas){
    document.body.removeChild(wrap);
    var nombreArchivo='Lista_'+lista.nombre.replace(/[^a-z0-9]/gi,'_')+'.png';
    var link=document.createElement('a');
    link.download=nombreArchivo;
    link.href=canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast('✅ Imagen descargada');
  }).catch(function(e){
    document.body.removeChild(wrap);
    console.error(e);
    alert('Hubo un error generando la imagen.');
  });
}

// "Copiar imagen" del comprobante (menú Imprimir ▾) (historial no publicado: 03-listas-de-precios.md)
// v186: se le puede pasar el id de otro contenido (ej. el presupuesto: 'pres-preview-content')
function copiarComprobanteComoImagen(idContenido){
  var contenidoTermico=document.getElementById('comprobante-termico-content');
  var contenidoNormal=document.getElementById('comprobante-venta-content');
  var contenido=idContenido ? document.getElementById(idContenido) : ((contenidoTermico && contenidoTermico.style.display!=='none') ? contenidoTermico : contenidoNormal);
  if(!contenido || !contenido.innerHTML.trim()){
    alert('No hay un comprobante abierto para copiar.');
    return;
  }
  if(typeof html2canvas==='undefined'){
    alert('No se pudo cargar la herramienta de imágenes. Revisá tu conexión a internet e intentá de nuevo.');
    return;
  }
  var promesa=_lrCapturarComprobante(idContenido);
  var fallo=function(e){
    console.error(e);
    alert('Hubo un error generando la imagen del comprobante.');
  };
  if(navigator.clipboard && typeof ClipboardItem!=='undefined'){
    toast('⏳ Copiando imagen…');
    // v172: se le pasa al portapapeles la imagen "en camino" (promesa) dentro del mismo
    // clic; Chrome la escribe apenas está lista y el ✅ sale recién cuando ya se puede pegar.
    var escribir;
    try{ escribir=navigator.clipboard.write([new ClipboardItem({'image/png':promesa})]); }
    catch(e){ escribir=promesa.then(function(blob){ return navigator.clipboard.write([new ClipboardItem({'image/png':blob})]); }); }
    escribir.then(function(){
      toast('✅ Imagen copiada — ya podés pegarla con Ctrl+V');
    }).catch(function(e){
      promesa.then(function(blob){
        console.warn('No se pudo copiar la imagen del comprobante al portapapeles, se descarga como respaldo:',e);
        descargarBlobComprobante(blob);
        toast('No se pudo copiar directo — se descargó la imagen');
      }).catch(fallo);
    });
  } else {
    promesa.then(function(blob){
      descargarBlobComprobante(blob);
      toast('Este navegador no admite copiar imágenes — se descargó en su lugar');
    }).catch(fallo);
  }
}
// v172: arma la imagen del comprobante abierto. Es mucho más rápida que antes porque
// html2canvas ya no copia toda la pantalla del sistema (miles de elementos ocultos):
// solo el comprobante y lo que lo contiene. Si el comprobante no cambió, reusa la
// imagen ya preparada (se empieza a preparar al abrir el menú Imprimir).
var _lrCapturaCache=null;
function _lrCapturarComprobante(idContenido){
  var termico=document.getElementById('comprobante-termico-content');
  var normal=document.getElementById('comprobante-venta-content');
  var el=idContenido ? document.getElementById(idContenido) : ((termico && termico.style.display!=='none') ? termico : normal);
  if(!el || !el.innerHTML.trim()) return Promise.reject(new Error('No hay comprobante abierto'));
  if(typeof html2canvas==='undefined') return Promise.reject(new Error('html2canvas no cargó'));
  var clave=el.id+'|'+el.innerHTML;
  if(_lrCapturaCache && _lrCapturaCache.clave===clave) return _lrCapturaCache.promesa;
  var promesa=html2canvas(el,{scale:2, backgroundColor:'#ffffff', logging:false,
    ignoreElements:function(n){
      if(n===el || n.contains(el) || el.contains(n)) return false;
      return !(n.closest && n.closest('head'));
    }
  }).then(function(canvas){
    return new Promise(function(res,rej){ canvas.toBlob(function(b){ b?res(b):rej(new Error('No se pudo armar la imagen')); },'image/png'); });
  });
  _lrCapturaCache={clave:clave, promesa:promesa};
  promesa.catch(function(){ if(_lrCapturaCache && _lrCapturaCache.promesa===promesa) _lrCapturaCache=null; });
  return promesa;
}
function descargarBlobComprobante(blob){
  var url=URL.createObjectURL(blob);
  var link=document.createElement('a');
  link.download='Comprobante_'+(_verComprobanteActual?_verComprobanteActual.id:Date.now())+'.png';
  link.href=url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function actualizarPrecioLista(pid,vid,val){
  var item=(listaEditando.items||[]).find(function(i){return i.pid===pid;});
  if(!item) return;
  var v=item.variantes.find(function(x){return x.vid===vid;});
  if(v) v.precio=+val||0;
}

// Paso 6: listasPrecios migrado a su propio documento en Firestore (FS_LISTAS_PRECIOS), separado de sistema/datos, con el mismo patrón ya probado en FS_… (historial no publicado: 03-listas-de-precios.md)
async function migrarListasPreciosSiHaceFalta(){
  try{
    let resultado;
    await firestore.runTransaction(async function(transaction){
      const doc = await transaction.get(FS_LISTAS_PRECIOS);
      if(doc.exists){
        // Ya migrado antes (por esta computadora o cualquier otra) — no
        // se toca nada, ni siquiera el respaldo (que es de una sola vez).
        resultado = {ok:true, yaEstaba:true};
        return;
      }
      // Antes de escribir el respaldo, hay que comprobar si YA EXISTE uno (caso excepcional: el documento nuevo no está, pero el respaldo de una migración ant… (historial no publicado: 03-listas-de-precios.md)
      const docBackupExistente = await transaction.get(FS_LISTAS_PRECIOS_BACKUP_PREMIGRACION);
      if(docBackupExistente.exists){
        resultado = {ok:false, motivo:'RESPALDO_YA_EXISTE_SIN_DOCUMENTO_NUEVO'};
        return;
      }
      const docPrincipal = await transaction.get(FS_DOC);
      // Antes esto convertía CUALQUIER fuente ausente o con forma rara en "cero listas" (el "...: []" de abajo) y seguía migrando igual (historial no publicado: 03-listas-de-precios.md)
      if(!docPrincipal.exists){
        resultado = {ok:false, motivo:'SISTEMA_DATOS_NO_EXISTE'};
        return;
      }
      const dataPrincipal = docPrincipal.data();
      if(!Array.isArray(dataPrincipal.listasPrecios)){
        resultado = {ok:false, motivo:'CAMPO_LISTASPRECIOS_AUSENTE_O_INVALIDO'};
        return;
      }
      const listasActuales = dataPrincipal.listasPrecios; // array confirmado — puede ser [] de forma legítima
      const ahora = Date.now();
      transaction.set(FS_LISTAS_PRECIOS_BACKUP_PREMIGRACION, {
        listasPrecios: listasActuales,
        _fechaBackup: ahora
      });
      transaction.set(FS_LISTAS_PRECIOS, {
        listas: listasActuales,
        _lastModified: ahora
      });
      resultado = {ok:true, yaEstaba:false, cantidadListas:listasActuales.length};
    });
    if(resultado && resultado.ok && !resultado.yaEstaba){
      console.log('Migración de listas de precios completada: '+resultado.cantidadListas+' listas copiadas a su documento propio (con respaldo guardado en Firebase).');
    } else if(resultado && !resultado.ok && resultado.motivo==='RESPALDO_YA_EXISTE_SIN_DOCUMENTO_NUEVO'){
      console.warn('⚠️ Migración de listas de precios DETENIDA: existe un respaldo de una migración anterior pero no el documento nuevo. No se tocó nada (ni el respaldo ni se creó un documento nuevo) para no arriesgar esos datos. Esto necesita revisión manual.');
    } else if(resultado && !resultado.ok && resultado.motivo==='SISTEMA_DATOS_NO_EXISTE'){
      console.warn('⚠️ Migración de listas de precios DETENIDA: no existe el documento principal (sistema/datos). No se tocó nada. Esto necesita revisión manual.');
    } else if(resultado && !resultado.ok && resultado.motivo==='CAMPO_LISTASPRECIOS_AUSENTE_O_INVALIDO'){
      console.warn('⚠️ Migración de listas de precios DETENIDA: el campo listasPrecios de sistema/datos no está presente como un array. No se tocó nada, para no arriesgar confundir una fuente incompleta con "cero listas". Esto necesita revisión manual.');
    }
    return resultado;
  }catch(e){
    console.warn('No se pudo migrar listas de precios a su documento propio:', e);
    return {ok:false};
  }
}

// Corrección de un hueco de seguridad en el Paso 6: antes, el resultado de migrarListasPreciosSiHaceFalta() se descartaba, y si el documento FS_LISTAS_P… (historial no publicado: 03-listas-de-precios.md)
async function guardarListaEnFirestore(lista){
  const migracion = await migrarListasPreciosSiHaceFalta();
  if(!migracion || !migracion.ok){
    throw new Error('No se pudo confirmar el documento de listas de precios (¿sin conexión?). No se guardó nada, para no arriesgar las demás listas.');
  }
  const nuevoLastModified = Date.now();
  await firestore.runTransaction(async function(transaction){
    const doc = await transaction.get(FS_LISTAS_PRECIOS);
    if(!doc.exists || !Array.isArray(doc.data().listas)){
      throw new Error('El documento de listas de precios no está disponible todavía. No se guardó nada, para no arriesgar las demás listas.');
    }
    const listas = doc.data().listas.slice();
    const idx = listas.findIndex(function(l){ return l.id===lista.id; });
    if(idx>=0) listas[idx]=lista; else listas.push(lista);
    transaction.set(FS_LISTAS_PRECIOS, {listas: listas, _lastModified: nuevoLastModified});
  });
  // Reflejamos el mismo cambio en la memoria de esta pestaña y en su copia
  // local, para que la pantalla quede consistente sin esperar al oyente.
  // (Solo se llega hasta acá si la escritura de arriba salió bien.)
  db.listasPrecios = db.listasPrecios || [];
  const idxLocal = db.listasPrecios.findIndex(function(l){ return l.id===lista.id; });
  if(idxLocal>=0) db.listasPrecios[idxLocal]=lista; else db.listasPrecios.push(lista);
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
}

async function eliminarListaEnFirestore(id){
  const migracion = await migrarListasPreciosSiHaceFalta();
  if(!migracion || !migracion.ok){
    throw new Error('No se pudo confirmar el documento de listas de precios (¿sin conexión?). No se eliminó nada, para no arriesgar las demás listas.');
  }
  const nuevoLastModified = Date.now();
  await firestore.runTransaction(async function(transaction){
    const doc = await transaction.get(FS_LISTAS_PRECIOS);
    if(!doc.exists || !Array.isArray(doc.data().listas)){
      throw new Error('El documento de listas de precios no está disponible todavía. No se eliminó nada, para no arriesgar las demás listas.');
    }
    const listas = doc.data().listas.slice();
    const filtradas = listas.filter(function(l){ return l.id!==id; });
    transaction.set(FS_LISTAS_PRECIOS, {listas: filtradas, _lastModified: nuevoLastModified});
  });
  db.listasPrecios = (db.listasPrecios||[]).filter(function(l){ return l.id!==id; });
  try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
}

function guardarLista(){
  const lista = listaEditando;
  guardarListaEnFirestore(lista).then(function(){
    toast('Lista "'+lista.nombre+'" guardada ✅');
    volverAListas();
  }).catch(function(e){
    console.warn('No se pudo guardar la lista de precios:', e);
    alert('No se pudo guardar la lista "'+lista.nombre+'".\n\nNo se perdió nada: tu edición sigue abierta en pantalla. Revisá tu conexión e intentá guardar de nuevo.');
  });
}

function eliminarLista(id){
  if(!confirm('¿Eliminar esta lista de precios?')) return;
  eliminarListaEnFirestore(id).then(function(){
    // Quitar referencia de clientes — esto sigue viviendo en sistema/datos,
    // así que acá sí corresponde el guardado general.
    (db.clientes||[]).forEach(function(c){if(c.listaId===id) delete c.listaId;});
    guardarDB();
    renderListasPrecios();
    toast('Lista eliminada');
  }).catch(function(e){
    console.warn('No se pudo eliminar la lista de precios:', e);
    alert('No se pudo eliminar la lista. Revisá tu conexión e intentá de nuevo.');
  });
}

function actualizarBadgeEncargos(){
  var pendientes=(db.encargos||[]).filter(function(e){return e.estado==='pendiente'||e.estado==='listo';}).length;
  var badge=document.getElementById('badge-encargos');
  if(!badge) return;
  if(pendientes>0){
    badge.textContent=pendientes;
    badge.style.display='inline';
  } else {
    badge.style.display='none';
  }
}

let _ultimoBackupRotativo=0;
// Antes: si el navegador se quedaba sin espacio (QuotaExceededError), el backup nuevo NO se guardaba y los viejos quedaban ahí para siempre (en una comp… (historial no publicado: 03-listas-de-precios.md)
function _esErrorDeEspacioLocal(e){
  return !!e && (e.name==='QuotaExceededError' || e.name==='NS_ERROR_DOM_QUOTA_REACHED' || e.code===22 || e.code===1014 || /quota/i.test(e.message||''));
}
let _avisoEspacioLocalMostrado=false;
function _avisarEspacioLocalUnaVez(texto){
  if(_avisoEspacioLocalMostrado) return;
  _avisoEspacioLocalMostrado=true;
  try{ toast(texto); }catch(e){}
}
function guardarBackupRotativo(){
  try{
    const ahora=Date.now();
    // Throttle: como mucho un snapshot cada 3 minutos, para no saturar el localStorage
    if(ahora-_ultimoBackupRotativo<3*60*1000) return;
    _ultimoBackupRotativo=ahora;
    let backups=[];
    try{backups=JSON.parse(localStorage.getItem('lr_v3_backups')||'[]');}catch(e){backups=[];}
    backups.unshift({
      ts:new Date().toISOString(),
      ventas:(db.ventas||[]).length,
      clientes:(db.clientes||[]).length,
      productos:(db.productos||[]).length,
      data:JSON.stringify(db)
    });
    backups=backups.slice(0,5);
    while(true){
      try{
        localStorage.setItem('lr_v3_backups',JSON.stringify(backups));
        if(backups.length<5) console.warn('Backups locales: hay poco espacio, se conservan '+backups.length+' copia(s) en lugar de 5.');
        return;
      }catch(e){
        if(!_esErrorDeEspacioLocal(e)) throw e;
        if(backups.length>1){ backups.pop(); continue; } // se descarta la copia más vieja y se reintenta
        // Ni siquiera una sola copia entra: se liberan las copias locales para no ocupar el espacio de los datos.
        try{localStorage.removeItem('lr_v3_backups');}catch(e2){}
        console.warn('Backups locales: no hay espacio ni para una copia.');
        _avisarEspacioLocalUnaVez('⚠️ Poco espacio en esta computadora: no se pueden guardar copias de respaldo locales. Tus datos siguen en la nube.');
        return;
      }
    }
  }catch(e){console.warn('No se pudo guardar backup rotativo:',e);}
}
// Guarda el estado principal en localStorage; si no hay espacio, libera las copias de respaldo viejas y reintenta… (historial no publicado: 03-listas-de-precios.md)
function guardarEstadoLocalConEspacio(){
  try{ localStorage.setItem(KEY,JSON.stringify(db)); return true; }
  catch(e){
    if(!_esErrorDeEspacioLocal(e)) return false;
    try{
      localStorage.removeItem('lr_v3_backups');
      localStorage.setItem(KEY,JSON.stringify(db));
      console.warn('Espacio local lleno: se liberaron las copias de respaldo para poder guardar los datos.');
      return true;
    }catch(e2){
      console.warn('No se pudo guardar el estado local por falta de espacio:',e2);
      _avisarEspacioLocalUnaVez('⚠️ Poco espacio en esta computadora: no se pudo guardar una copia local de los datos. La nube sigue funcionando.');
      return false;
    }
  }
}
// Etapa 3: arma el objeto que se guarda en el documento GRANDE de Firestore, excluyendo las ventas que ya viven en la colección nueva (marcadas con _ori… (historial no publicado: 03-listas-de-precios.md)
function mostrarBannerDesactualizada(){
  if(document.getElementById('banner-desactualizada')) return;
  const d=document.createElement('div');
  d.id='banner-desactualizada';
  d.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#b91c1c;color:#fff;padding:12px 16px;display:flex;gap:14px;align-items:center;justify-content:center;flex-wrap:wrap;font-size:14px;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,.35)';
  d.innerHTML='<span>⚠️ Esta computadora está desactualizada. Tu último cambio NO se guardó en la nube.</span>'
    +'<button id="btn-actualizar-ahora" style="background:#fff;color:#b91c1c;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer">Actualizar ahora</button>'
    +'<span style="font-weight:400;font-size:12px;opacity:.9">Antes se guarda una copia de lo que no se subió.</span>';
  document.body.appendChild(d);
  document.getElementById('btn-actualizar-ahora').onclick=actualizarAhoraDesdeBanner;
}
function ocultarBannerDesactualizada(){
  const d=document.getElementById('banner-desactualizada'); if(d&&d.parentNode) d.parentNode.removeChild(d);
}
// Guarda una copia de los datos locales (archivo descargable + localStorage). Devuelve true si al menos una de las dos salió bien.
function guardarCopiaDeLoQueNoSeSubio(){
  let okCopia=false, nombre=null;
  const fecha=new Date(); const pad=function(n){return String(n).padStart(2,'0');};
  const sello=fecha.getFullYear()+'-'+pad(fecha.getMonth()+1)+'-'+pad(fecha.getDate())+'_'+pad(fecha.getHours())+'-'+pad(fecha.getMinutes())+'-'+pad(fecha.getSeconds());
  let json=null;
  try{ json=JSON.stringify(db); }catch(e){ return {ok:false,nombre:null}; }
  try{ localStorage.setItem('lr_v3_copia_sin_subir', json); localStorage.setItem('lr_v3_copia_sin_subir_fecha', sello); okCopia=true; }catch(e){}
  try{
    const blob=new Blob([json],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; nombre='LR_copia_sin_subir_'+sello+'.json'; a.download=nombre;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){URL.revokeObjectURL(url);},4000);
    okCopia=true;
  }catch(e){}
  return {ok:okCopia,nombre:nombre};
}
function actualizarAhoraDesdeBanner(){
  const btn=document.getElementById('btn-actualizar-ahora');
  if(btn&&btn.disabled) return;
  if(btn){ btn.disabled=true; btn.textContent='Guardando copia...'; }
  const copia=guardarCopiaDeLoQueNoSeSubio();
  if(!copia.ok){
    // Sin copia no se trae nada: es lo único que protege lo que esta computadora tenía sin subir.
    if(btn){ btn.disabled=false; btn.textContent='Actualizar ahora'; }
    alert('No se pudo guardar la copia de seguridad, así que NO se actualizó nada. Avisá antes de seguir cargando datos.');
    return;
  }
  if(btn) btn.textContent='Actualizando...';
  FS_DOC.get().then(function(doc){
    if(!doc.exists){ throw new Error('no hay datos en la nube'); }
    const remoto=doc.data();
    var _listasPrevias=db.listasPrecios, _saldosPrevios=db.saldosAFavor;
    db=remoto;
    if(!db.config) db.config={formatoImpresion:'a5doble'};
    if(_listasPrevias) db.listasPrecios=_listasPrevias;
    if(_saldosPrevios) db.saldosAFavor=_saldosPrevios;
    if(!Array.isArray(db.ventas)) db.ventas=[];
    if(!Array.isArray(db.remitos)) db.remitos=[];
    ventasHistoricas=db.ventas.slice();
    remitosHistoricos=db.remitos.slice();
    reconstruirVentasUnificadas();
    reconstruirRemitosUnificados();
    try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
    ocultarBannerDesactualizada();
    try{ updateInicio(); renderStock(); renderVentas(); renderClientes(); renderGastos(); renderEncargos(); renderConfig(); }catch(e){ console.warn('Error al redibujar tras actualizar:',e); }
    toast('✅ Computadora actualizada. Copia guardada'+(copia.nombre?' ('+copia.nombre+')':'')+'.');
  }).catch(function(e){
    console.warn('No se pudo actualizar desde la nube:',e);
    if(btn){ btn.disabled=false; btn.textContent='Actualizar ahora'; }
    alert('No se pudo traer la información de la nube (revisá tu conexión). Esta computadora no cambió nada. Podés volver a intentar.');
  });
}
// ══════════════════════════════════════════════════════════════════
