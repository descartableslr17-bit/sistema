// LR Descartables — encargos
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── BÚSQUEDA DE PRODUCTO EN ENCARGOS ──
function buscarProductoEncargo(){
  const input=document.getElementById('enc-prod-buscar');
  const dd=document.getElementById('enc-prod-dropdown');
  const q=(input.value||'').toLowerCase().trim();
  if(!q){dd.style.display='none';return;}
  // v185: sin límite de 12 y primero los que tienen la palabra en el nombre
  const _n=db.productos.filter(p=>p.nombre.toLowerCase().includes(q));
  const _o=db.productos.filter(p=>!p.nombre.toLowerCase().includes(q)&&((p.cat&&p.cat.toLowerCase().includes(q))||(p.codigo&&p.codigo.toLowerCase().includes(q))));
  const matches=q.length>=2?_n.concat(_o):_n.concat(_o).slice(0,15);
  if(!matches.length){dd.style.display='none';return;}
  dd.innerHTML=matches.map(p=>
    '<div class="prod-dropdown-item" onmousedown="seleccionarProductoEncargo(event,'+p.id+')">'+
      '<span class="prod-nombre">'+p.nombre+'</span>'+
      '<span class="prod-cat">'+(p.cat||'')+'</span>'+
    '</div>'
  ).join('');
  dd.style.display='block';
}
function seleccionarProductoEncargo(e,pid){
  e.preventDefault();
  const p=db.productos.find(function(x){return x.id===pid;});
  if(!p)return;
  document.getElementById('enc-prod-buscar').value=p.nombre;
  document.getElementById('enc-prod-id').value=pid;
  document.getElementById('enc-prod-dropdown').style.display='none';
  // Autocompletar monto con precio del producto si está vacío
  const montoEl=document.getElementById('enc-monto');
  if(!montoEl.value){montoEl.value=p.precio||'';}
}

// ── GUARDAR ENCARGO ──
function guardarEncargo(){
  const clienteId=document.getElementById('enc-cliente').value;
  const prodId=+document.getElementById('enc-prod-id').value||null;
  const prodNombre=document.getElementById('enc-prod-buscar').value.trim();
  if(!prodNombre){alert('Escribí y seleccioná un producto para el encargo.');return;}
  const cantidad=+document.getElementById('enc-cantidad').value||1;
  const monto=+document.getElementById('enc-monto').value||0;
  const pago=document.getElementById('enc-pago').value;
  const vendedor=document.getElementById('enc-vendedor').value.trim();
  const fechaLimite=document.getElementById('enc-fecha-limite').value;
  const notas=document.getElementById('enc-notas').value.trim();
  if(!db.encargos)db.encargos=[];
  if(editEncId){
    const enc=db.encargos.find(function(e){return e.id===editEncId;});
    if(enc){
      enc.clienteId=clienteId?+clienteId:null;
      enc.productoId=prodId;
      enc.productoNombre=prodNombre;
      enc.cantidad=cantidad;
      enc.monto=monto;
      enc.pago=pago;
      enc.vendedor=vendedor;
      enc.fechaLimite=fechaLimite;
      enc.notas=notas;
    }
    toast('Encargo actualizado');
  } else {
    db.encargos.push({
      id:db.next.enc++,
      clienteId:clienteId?+clienteId:null,
      productoId:prodId,
      productoNombre:prodNombre,
      cantidad:cantidad,
      monto:monto,
      pago:pago,
      vendedor:vendedor,
      fechaLimite:fechaLimite,
      notas:notas,
      estado:'pendiente',
      avisado:false,
      fecha:isoHoy()
    });
    toast('Encargo guardado');
  }
  guardarDB();
  cerrarModal('modal-encargo');
  renderEncargos();
  updateInicio();
}

// ── RENDER ENCARGOS ──
function renderEncargos(){
  // Métricas
  const todos=db.encargos||[];
  const mesActual=isoHoy().substring(0,7);
  const elPend=document.getElementById('enc-cant-pend');
  if(!elPend) return; // Sección de Encargos eliminada del menú
  elPend.textContent=todos.filter(function(e){return e.estado==='pendiente';}).length;
  document.getElementById('enc-cant-listo').textContent=todos.filter(function(e){return e.estado==='listo';}).length;
  document.getElementById('enc-cant-entregado').textContent=todos.filter(function(e){return e.estado==='entregado'&&(e.fecha||'').startsWith(mesActual);}).length;
  // Llenar select vendedor
  const vendedores=[...new Set(todos.map(function(e){return e.vendedor;}).filter(Boolean))].sort();
  const selVend=document.getElementById('fenc-vendedor');
  const valVend=selVend.value;
  selVend.innerHTML='<option value="">Todos los vendedores</option>'+vendedores.map(function(v){return'<option value="'+v+'">'+v+'</option>';}).join('');
  selVend.value=valVend;
  // Filtros
  const fe=document.getElementById('fenc-estado').value;
  const fv=selVend.value;
  const ft=(document.getElementById('fenc-texto').value||'').toLowerCase();
  let lista=[...todos].reverse();
  if(fe)lista=lista.filter(function(e){return e.estado===fe;});
  if(fv)lista=lista.filter(function(e){return e.vendedor===fv;});
  if(ft)lista=lista.filter(function(e){
    const cli=db.clientes.find(function(c){return c.id===e.clienteId;});
    return (cli&&cli.nombre.toLowerCase().includes(ft))||(e.productoNombre&&e.productoNombre.toLowerCase().includes(ft));
  });
  const tbody=document.getElementById('tabla-encargos');
  tbody.innerHTML=lista.length?lista.map(function(e){
    const cli=db.clientes.find(function(c){return c.id===e.clienteId;});
    const estadoClass='enc-estado-'+e.estado;
    return'<tr>'+
      '<td style="color:var(--text3);font-family:\'DM Mono\',monospace">#'+e.id+'</td>'+
      '<td style="font-weight:500">'+(cli?cli.nombre:'<span style="color:var(--text3)">Sin cliente</span>')+'</td>'+
      '<td>'+e.productoNombre+'</td>'+
      '<td style="text-align:center">'+e.cantidad+'</td>'+
      '<td style="font-family:\'DM Mono\',monospace;font-weight:600">'+(e.monto?fmt(e.monto):'—')+'</td>'+
      '<td><span class="chip">'+e.pago+'</span></td>'+
      '<td>'+(e.vendedor||'—')+'</td>'+
      '<td><span class="badge '+estadoClass+'">'+e.estado+'</span></td>'+
      '<td style="font-size:12px;color:var(--text2)">'+(e.fechaLimite?isoFecha(e.fechaLimite):'—')+'</td>'+
      '<td style="text-align:center">'+(e.avisado?'<span class="badge badge-ok">✓</span>':'<button class="btn" style="padding:2px 8px;font-size:11px" onclick="marcarAvisadoEnc('+e.id+')">Avisar</button>')+'</td>'+
      '<td style="font-size:12px;color:var(--text2)">'+(e.notas||'')+'</td>'+
      '<td style="display:flex;gap:4px;flex-wrap:wrap">'+
        (e.estado==='pendiente'?'<button class="btn btn-local" style="padding:3px 8px;font-size:11px" onclick="cambiarEstadoEnc('+e.id+',\'listo\')">✓ Listo</button>':'')+
        (e.estado==='listo'?'<button class="btn btn-primary" style="padding:3px 8px;font-size:11px" onclick="cambiarEstadoEnc('+e.id+',\'entregado\')">Entregar</button>':'')+
        '<button class="btn" style="padding:3px 8px;font-size:11px" onclick="abrirModalEncargo('+e.id+')">✏️</button>'+
        '<button class="btn btn-danger" style="padding:3px 8px;font-size:11px" onclick="eliminarEncargo('+e.id+')">✕</button>'+
      '</td>'+
    '</tr>';
  }).join(''):'<tr><td colspan="12" class="empty">Sin encargos</td></tr>';
}
function cambiarEstadoEnc(id,estado){
  const enc=(db.encargos||[]).find(function(e){return e.id===id;});
  if(enc){enc.estado=estado;}
  guardarDB();renderEncargos();updateInicio();
  toast('Encargo marcado como '+estado);
}
function marcarAvisadoEnc(id){
  const enc=(db.encargos||[]).find(function(e){return e.id===id;});
  if(enc){enc.avisado=true;}
  guardarDB();renderEncargos();
  toast('Cliente marcado como avisado');
}
function eliminarEncargo(id){
  if(!confirm('¿Eliminar este encargo?'))return;
  db.encargos=(db.encargos||[]).filter(function(e){return e.id!==id;});
  guardarDB();renderEncargos();updateInicio();
  toast('Encargo eliminado');
}

document.addEventListener('click',function(e){
  // Cerrar dropdown encargo si se hace clic fuera
  if(!e.target.closest('#enc-prod-buscar')&&!e.target.closest('#enc-prod-dropdown')){
    var encDd=document.getElementById('enc-prod-dropdown');
    if(encDd)encDd.style.display='none';
  }
  if(!e.target.classList.contains('prod-buscar'))document.querySelectorAll('.prod-dropdown').forEach(function(d){d.style.display='none';});var dd=document.getElementById('v-cliente-dropdown');if(dd&&!e.target.closest('#v-cliente-buscar'))dd.style.display='none';});

function abrirModalModPrecios(){
  // Llenar categorías
  const cats = [...new Set(db.productos.map(p=>p.cat).filter(Boolean))].sort();
  const sel = document.getElementById('mp-cat');
  sel.innerHTML = '<option value="">Todas las categorías</option>' + cats.map(c=>'<option value="'+c+'">'+c+'</option>').join('');
  document.getElementById('mp-valor').value = '';
  document.getElementById('mp-preview').innerHTML = '';
  document.getElementById('btn-confirmar-mod').disabled = true;
  abrirModal('modal-mod-precios');
}

function previewModPrecios(){
  const cat = document.getElementById('mp-cat').value;
  const tipo = document.getElementById('mp-tipo').value;
  const valor = +document.getElementById('mp-valor').value||0;
  const varIdx = document.getElementById('mp-variante').value;
  const label = document.getElementById('mp-valor-label');
  
  label.textContent = tipo === 'fijo' ? 'Nuevo precio ($)' : 'Porcentaje (%)';
  
  if(!valor){
    document.getElementById('mp-preview').innerHTML = '<div class="empty">Ingresá un valor para ver la vista previa</div>';
    document.getElementById('btn-confirmar-mod').disabled = true;
    return;
  }
  
  const prods = db.productos.filter(p => !cat || p.cat === cat);
  
  function calcNuevo(precioActual){
    if(tipo === 'aumento') return Math.round(precioActual * (1 + valor/100));
    if(tipo === 'descuento') return Math.round(precioActual * (1 - valor/100));
    return valor;
  }
  
  let html = '<div class="table-wrap"><table><thead><tr><th>Producto</th><th>Variante</th><th>Precio actual</th><th>Precio nuevo</th></tr></thead><tbody>';
  
  prods.forEach(p=>{
    if(!p.variantes||!p.variantes.length){
      if(varIdx==='todas'||varIdx==='0'){
        html += '<tr><td>'+p.nombre+'</td><td>Unidad</td><td style="font-family:monospace">'+fmt(p.precio)+'</td><td style="font-family:monospace;color:var(--green-text);font-weight:600">'+fmt(calcNuevo(p.precio))+'</td></tr>';
      }
    } else {
      p.variantes.forEach(function(v,i){
        if(varIdx==='todas'||+varIdx===i){
          html += '<tr><td>'+(i===0?p.nombre:'')+'</td><td>'+v.nombre+'</td><td style="font-family:monospace">'+fmt(v.precio)+'</td><td style="font-family:monospace;color:var(--green-text);font-weight:600">'+fmt(calcNuevo(v.precio))+'</td></tr>';
        }
      });
    }
  });
  
  html += '</tbody></table></div>';
  html += '<div style="font-size:12px;color:var(--text2);margin-top:8px">Se modificarán <strong>'+prods.length+'</strong> productos</div>';
  
  document.getElementById('mp-preview').innerHTML = html;
  document.getElementById('btn-confirmar-mod').disabled = false;
}

function confirmarModPrecios(){
  const cat = document.getElementById('mp-cat').value;
  const tipo = document.getElementById('mp-tipo').value;
  const valor = +document.getElementById('mp-valor').value||0;
  const varIdx = document.getElementById('mp-variante').value;
  if(!valor)return;
  
  function calcNuevo(precioActual){
    if(tipo === 'aumento') return Math.round(precioActual * (1 + valor/100));
    if(tipo === 'descuento') return Math.round(precioActual * (1 - valor/100));
    return valor;
  }
  
  const prods = db.productos.filter(p => !cat || p.cat === cat);
  let modificados = 0;
  
  prods.forEach(p=>{
    if(!p.variantes||!p.variantes.length){
      if(varIdx==='todas'||varIdx==='0'){
        p.precio = calcNuevo(p.precio);
        modificados++;
      }
    } else {
      p.variantes.forEach(function(v,i){
        if(varIdx==='todas'||+varIdx===i){
          v.precio = calcNuevo(v.precio);
          modificados++;
        }
      });
      p.precio = p.variantes[0].precio;
    }
  });
  
  guardarDB();
  cerrarModal('modal-mod-precios');
  renderStock();
  toast('Precios actualizados — '+modificados+' variantes modificadas');
}

