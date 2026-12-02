// LR Descartables — sincronizar y versiones
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// ── SINCRONIZACIÓN MANUAL ──
// ── VERSIONES ANTERIORES (backup rotativo automático) ──
function abrirModalVersiones(){
  let backups=[];
  try{backups=JSON.parse(localStorage.getItem('lr_v3_backups')||'[]');}catch(e){backups=[];}
  const cont=document.getElementById('lista-versiones');
  if(!backups.length){
    cont.innerHTML='<div style="text-align:center;padding:20px;color:var(--text3);font-size:13px">Todavía no hay versiones guardadas. Se van a ir generando a medida que uses el sistema.</div>';
  } else {
    cont.innerHTML=backups.map(function(b,i){
      const fecha=new Date(b.ts);
      const fechaTxt=fecha.toLocaleDateString('es-AR')+' '+fecha.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius);margin-bottom:8px">'+
        '<div>'+
          '<div style="font-weight:600;font-size:13px">'+fechaTxt+'</div>'+
          '<div style="font-size:11px;color:var(--text3)">'+b.ventas+' ventas · '+b.clientes+' clientes · '+b.productos+' productos</div>'+
        '</div>'+
        '<button class="btn btn-primary" style="font-size:12px;padding:5px 12px" onclick="restaurarVersion('+i+')">Restaurar</button>'+
      '</div>';
    }).join('');
  }
  abrirModal('modal-versiones');
}
function restaurarVersion(idx){
  let backups=[];
  try{backups=JSON.parse(localStorage.getItem('lr_v3_backups')||'[]');}catch(e){backups=[];}
  const b=backups[idx];
  if(!b)return;
  const fecha=new Date(b.ts);
  const fechaTxt=fecha.toLocaleDateString('es-AR')+' '+fecha.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  if(!confirm('¿Restaurar la versión del '+fechaTxt+'?\n\nEsto reemplaza TODO lo que ves ahora (ventas, clientes, productos) por como estaba en ese momento. Lo que tengas ahora se pierde si no lo guardaste aparte.'))return;
  try{
    db=JSON.parse(b.data);
    if(!db.config) db.config={formatoImpresion:'a5doble'};
    db._lastModified=Date.now();
    try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}
    cerrarModal('modal-versiones');
    updateInicio();
    renderStock();
    renderVentas();
    renderClientes();
    renderGastos();
    renderEncargos();
    renderConfig();
    guardarDB();
    toast('✅ Versión restaurada y subida a la nube');
  }catch(e){
    console.error(e);
    alert('Hubo un error restaurando esa versión.');
  }
}

function sincronizarAhora(){
  // v158 — Ya no hace falta elegir entre "traer" o "subir": se combinan los
  // cambios de las dos computadoras sin perder nada.
  var label=document.getElementById('sync-label');
  var btn=document.getElementById('btn-sincronizar');
  if(btn) btn.style.opacity='.6';
  if(label) label.textContent='Sincronizando...';
  FS_DOC.get({source:'server'}).then(function(doc){
    _syncRecibirDeNube(doc.exists ? doc.data() : null);
    _syncPendiente=true;
    _syncProgramarSubida();
    _syncRefrescarPantalla();
    toast('✅ Sincronizado con la nube');
  }).catch(function(e){
    console.warn('Error sincronizando:', e);
    toast('⚠️ No se pudo conectar con la nube. Tus cambios quedan guardados acá y se suben solos al volver internet.');
  }).then(function(){
    if(btn) btn.style.opacity='1';
    if(label) label.textContent='Sincronizar';
  });
}

function importarDatos(input){
  const file = input.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = function(e){
    try {
      const datos = JSON.parse(e.target.result);
      // Validación básica
      if(!datos.productos || !datos.ventas || !datos.clientes){
        alert('❌ El archivo no parece ser un backup válido de LR Descartables.');
        input.value = '';
        return;
      }
      if(!confirm(
        '¿Importar este backup?\n\n' +
        '📦 Productos: '+datos.productos.length+'\n'+
        '🛒 Ventas: '+datos.ventas.length+'\n'+
        '👥 Clientes: '+datos.clientes.length+'\n\n'+
        '⚠️ Esto va a REEMPLAZAR todos los datos actuales.'
      )){
        input.value = '';
        return;
      }
      // Asegurar campos que pueden faltar en backups viejos
      if(!datos.encargos) datos.encargos = [];
      if(!datos.gastos) datos.gastos = [];
      if(!datos.presupuestos) datos.presupuestos = [];
      if(!datos.remitos) datos.remitos = [];
      if(!datos.facturas) datos.facturas = [];
      if(!datos.cuentaCorriente) datos.cuentaCorriente = [];
      if(!datos.pagosCC) datos.pagosCC = [];
      if(!datos.cajas) datos.cajas = {local:[], envios:[]};
      if(!datos.cajaActual) datos.cajaActual = {local:null, envios:null};
      if(!datos.listas) datos.listas = [];
      if(!datos.movimientosCaja) datos.movimientosCaja = [];
      if(!datos.next) datos.next = {p:1,c:1,v:1,f:1,cc:1,pcc:1,pres:1,rem:1,enc:1,gasto:1};
      if(!datos.next.enc) datos.next.enc = (datos.encargos.length||0)+1;
      if(!datos.next.gasto) datos.next.gasto = (datos.gastos.length||0)+1;
      if(!datos.next.mov) datos.next.mov = (datos.movimientosCaja.length||0)+1;

      db = datos;
      guardarDB();

      // Re-renderizar todo
      updateInicio();
      renderStock();
      renderVentas();
      renderClientes();
      renderGastos();
      renderEncargos();
      renderConfig();

      input.value = '';
      toast('✅ Backup importado — '+datos.productos.length+' productos, '+datos.ventas.length+' ventas');
    } catch(err) {
      alert('❌ Error al leer el archivo: '+err.message);
      input.value = '';
    }
  };
  reader.readAsText(file);
}

function resetearDatos(){
  if(!confirm('⚠️ ¿BORRAR TODOS LOS DATOS?\n\nEsto elimina ventas, clientes, stock, caja y todo lo demás.\nEsta acción NO se puede deshacer.\n\n¿Estás seguro?')) return;
  if(!confirm('Segunda confirmación: ¿Borrar todo definitivamente?')) return;
  localStorage.removeItem(KEY);
  location.reload();
}

// Init

updateInicio();

