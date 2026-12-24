// LR Descartables — datos y arranque
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

const KEY='lr_v3';
const fmt=n=>'$'+Math.round(n).toLocaleString('es-AR');
const fmtN=n=>Math.round(n).toLocaleString('es-AR');
const hoy=()=>new Date().toLocaleDateString('es-AR');
const hora=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
// Fecha en formato AAAA-MM-DD según la hora de la compu (Argentina), no la hora universal.
// Antes usaba toISOString(), que después de las 21 hs ya daba el día siguiente.
const isoLocal=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const isoHoy=()=>isoLocal(new Date());
const isoFecha=s=>s?new Date(s+'T00:00:00').toLocaleDateString('es-AR'):'—';

let db=cargarDB();
if(!db.movimientosCaja) db.movimientosCaja=[];
if(!db.next) db.next={};
if(!db.next.mov) db.next.mov=(db.movimientosCaja.length||0)+1;
let ventaCanal='local';
const FILAS_PRODUCTO_INICIALES=1; // v044 — 1 fila inicial; Enter agrega las siguientes automáticamente
let clienteOrigenVenta=false; // v043 — true si "Nuevo cliente" se abrió desde Nueva Venta

// Sincronizar con Firebase al cargar
// v159 — Arranca cuando ya cargaron TODOS los archivos del sistema (ahora son varios).
// Antes corría en medio de la carga y podía tocar PERFILES antes de que existiera.
function sincronizarFirebase(){
  var overlay=document.createElement('div');
  overlay.id='fb-loading';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(255,255,255,.92);z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:DM Sans,sans-serif;gap:16px';
  overlay.innerHTML='<div style="font-size:32px">☁️</div><div style="font-size:16px;font-weight:600">Sincronizando datos...</div><div style="font-size:13px;color:#888">Conectando con la nube</div>';
  document.body.appendChild(overlay);

  // Aplicar color guardado
  if(db.config&&db.config.colorAccent){
    document.documentElement.style.setProperty('--accent', db.config.colorAccent);
  }
  // Aplicar nav local guardado
  if(db.config&&db.config.navLocal){
    PERFILES.local.nav=db.config.navLocal;
    if(Array.isArray(PERFILES.local.nav) && !PERFILES.local.nav.includes('pendientes')) PERFILES.local.nav=PERFILES.local.nav.concat(['pendientes']); // v176
  }
  if(db.config&&db.config.passAdmin){
    PERFILES.admin.pass=db.config.passAdmin;
  }

  FS_DOC.get().then(function(doc){
    if(doc.exists){
      var remoto=doc.data();
      // Comparamos por fecha de última modificación si la tenemos; si no, caemos al método viejo (cantidad de ventas)
      var localTs=db._lastModified||0;
      var remotoTs=remoto._lastModified||0;
      var localVentas=(db.ventas||[]).length;
      var remotoVentas=(remoto.ventas||[]).length;
      // v158 — Si esta computadora tiene una base de sincronización válida, se
      // conservan sus datos locales (incluye cambios hechos sin internet) y el
      // oyente en vivo los combina con la nube. Si no, se toma la nube.
      var usarRemoto=!_syncCargarBaseGuardada();
      if(usarRemoto){
        db=remoto;
        // Asegurar config
        if(!db.config) db.config={formatoImpresion:'a5doble'};
        try{localStorage.setItem('lr_v3',JSON.stringify(db));}catch(e){}
      }
    }
    repararDatos();
    document.body.removeChild(overlay);
    actualizarBadgeEncargos();
    if(typeof iniciarListenerCajaLocal==='function') iniciarListenerCajaLocal();
    if(typeof iniciarPendientes==='function') iniciarPendientes();
    if(typeof migrarListasPreciosSiHaceFalta==='function'){
      migrarListasPreciosSiHaceFalta().then(function(resultadoMigracion){
        // Si la migración no se pudo confirmar (ej (historial no publicado: 02-datos-y-arranque.md)
        if(!resultadoMigracion || !resultadoMigracion.ok){
          console.warn('⚠️ No se pudo confirmar la migración de listas de precios al arrancar (revisar conexión). Las listas de precios no se actualizarán en esta pestaña hasta que se confirme.');
        }
        if(typeof iniciarListenerListasPrecios==='function') iniciarListenerListasPrecios();
      });
    } else if(typeof iniciarListenerListasPrecios==='function'){
      iniciarListenerListasPrecios();
    }
    if(typeof iniciarListenerDatosCompartidos==='function') iniciarListenerDatosCompartidos();
    // Etapa A: "congelar" la foto de ventas históricas de sistema/datos ANTES de que el listener de ventasNuevas empiece a agregar ventas nuevas al mismo ar… (historial no publicado: 02-datos-y-arranque.md)
    ventasHistoricas = db.ventas.slice();
    if(typeof iniciarListenerVentas==='function') iniciarListenerVentas();
    // Mismo criterio: congelar ANTES de que el listener de remitosNuevos empiece a agregar remitos nuevos al mismo array… (historial no publicado: 02-datos-y-arranque.md)
    remitosHistoricos = (db.remitos||[]).slice();
    if(typeof iniciarListenerRemitos==='function') iniciarListenerRemitos();
    if(typeof iniciarListenerSaldosFavor==='function') iniciarListenerSaldosFavor();
  }).catch(function(e){
    console.warn('Firebase offline, usando datos locales:', e);
    repararDatos();
    document.body.removeChild(overlay);
    actualizarBadgeEncargos();
    if(typeof iniciarListenerCajaLocal==='function') iniciarListenerCajaLocal();
    if(typeof iniciarPendientes==='function') iniciarPendientes();
    if(typeof migrarListasPreciosSiHaceFalta==='function'){
      migrarListasPreciosSiHaceFalta().then(function(resultadoMigracion){
        // Si la migración no se pudo confirmar (ej (historial no publicado: 02-datos-y-arranque.md)
        if(!resultadoMigracion || !resultadoMigracion.ok){
          console.warn('⚠️ No se pudo confirmar la migración de listas de precios al arrancar (revisar conexión). Las listas de precios no se actualizarán en esta pestaña hasta que se confirme.');
        }
        if(typeof iniciarListenerListasPrecios==='function') iniciarListenerListasPrecios();
      });
    } else if(typeof iniciarListenerListasPrecios==='function'){
      iniciarListenerListasPrecios();
    }
    if(typeof iniciarListenerDatosCompartidos==='function') iniciarListenerDatosCompartidos();
    ventasHistoricas = db.ventas.slice();
    if(typeof iniciarListenerVentas==='function') iniciarListenerVentas();
    // Mismo criterio: congelar ANTES de que el listener de remitosNuevos empiece a agregar remitos nuevos al mismo array… (historial no publicado: 02-datos-y-arranque.md)
    remitosHistoricos = (db.remitos||[]).slice();
    if(typeof iniciarListenerRemitos==='function') iniciarListenerRemitos();
    if(typeof iniciarListenerSaldosFavor==='function') iniciarListenerSaldosFavor();
  });
}
// v170: primero se inicia sesión en la nube (js/00c-sesion.js), después se conecta a los datos
document.addEventListener('DOMContentLoaded', function(){ esperarSesion().then(function(){ sincronizarFirebase(); }); });
// ── REPARACIÓN AUTOMÁTICA DE DATOS ──
// Corrige registros de Cuenta Corriente a los que les falte el campo "pagado"
// (esto causaba que el Total Adeudado mostrara $NaN)
function repararDatos(){
  var cambios=false;
  (db.cuentaCorriente||[]).forEach(function(c){
    if(c.pagado===undefined||c.pagado===null||isNaN(c.pagado)){
      c.pagado=0;
      cambios=true;
    }
    if(c.monto===undefined||c.monto===null||isNaN(c.monto)){
      c.monto=0;
      cambios=true;
    }
  });
  if(cambios){
    try{guardarDB();}catch(e){console.warn('No se pudo guardar la reparación automática:',e);}
  }
  // acá existía un bloque que reconstruía db.deudasProveedor a partir de gastos viejos con cat "Compra a proveedor" en_deuda (historial no publicado: 02-datos-y-arranque.md)
  if(typeof inicializarSaldosCuentas==='function') inicializarSaldosCuentas();
  if(typeof inicializarEsquemaFinanciero==='function') inicializarEsquemaFinanciero();
  if(typeof migrarCuentaCajaGeneral==='function') migrarCuentaCajaGeneral();
  if(typeof inicializarSaldosCuentasSeparadas==='function') inicializarSaldosCuentasSeparadas();
}
let ventaEditId=null;
// Distingue, DENTRO de una apertura del modal de venta, si las filas de producto trabajan con la lógica NUEVA (cantidad = unidades reales, precio unitar… (historial no publicado: 02-datos-y-arranque.md)
let modalVentaLogicaNueva=true;
// En la pantalla de venta el renglón trabaja en PAQUETES de la variante elegida: cantidad = cuántos paquetes y "Precio unit." = el precio de la variante… (historial no publicado: 02-datos-y-arranque.md)
function ventaModoPaquetes(){ return !!modalVentaLogicaNueva && listaIdVentaActual()!==null; }
function precioUnitDeVariante(opt){
  if(!opt) return '';
  if(!modalVentaLogicaNueva || ventaModoPaquetes()) return opt.dataset.precio;
  return Math.round((+opt.dataset.precio/(+opt.dataset.unidades||1))*100)/100;
}
function aUnidadesVenta(cantPaq, precioConDesc, unidades){
  const u=unidades>0?unidades:1;
  return {
    cant: Math.round(cantPaq*u*100)/100,
    precio: u>1 ? Math.round((precioConDesc/u)*100)/100 : Math.round(precioConDesc)
  };
}
// Si no es null, esta apertura del modal de venta viene de "Convertir en venta" de un presupuesto: recién si la venta se guarda con éxito, ese presupues… (historial no publicado: 02-datos-y-arranque.md)
let ventaDesdePresupuestoId=null;

// VENTAS MINIMIZADAS (solo Venta Local por ahora) Permite tener 2+ ventas cargándose en simultáneo: "Minimizar" guarda un borrador completo del modal en… (historial no publicado: 02-datos-y-arranque.md)
const VENTAS_EN_CURSO_KEY='lr_v3_ventas_en_curso';
function cargarVentasEnCursoStorage(){
  try{const s=localStorage.getItem(VENTAS_EN_CURSO_KEY); if(s) return JSON.parse(s)||[];}catch(e){}
  return [];
}
function guardarVentasEnCursoStorage(){
  try{localStorage.setItem(VENTAS_EN_CURSO_KEY, JSON.stringify(ventasEnCurso));}catch(e){console.warn('No se pudo guardar el borrador de venta en localStorage:',e);}
}
let ventasEnCurso=cargarVentasEnCursoStorage();

// Lee TODO lo cargado en el modal de venta actual a un objeto plano.
function serializarVentaActual(){
  const items=Array.from(document.querySelectorAll('#v-items .venta-item-row')).map(row=>{
    const selVar=row.querySelector('.sel-variante');
    const opt=selVar?selVar.options[selVar.selectedIndex]:null;
    return {
      pid:+row.querySelector('.sel-producto').value||0,
      prodNombre:row.querySelector('.prod-buscar').value||'',
      varNombre:opt?opt.textContent.split('—')[0].trim():'',
      varValue:selVar?selVar.value:'',
      cant:row.querySelector('.input-cant').value,
      precioUnit:row.querySelector('.input-precio-unit').value,
      descuento:row.querySelector('.input-descuento-item').value
    };
  }).filter(i=>i.pid); // filas vacías (sin producto elegido) no se guardan

  const splitRows=Array.from(document.querySelectorAll('#v-pago-split-extra > .v-pago-split-row')).map(row=>({
    tipo:row.querySelector('.v-pago-split-tipo').value,
    cuenta:row.querySelector('.v-pago-split-cuenta').value,
    monto:row.querySelector('.v-pago-split-monto').value
  }));

  const panelDeudaAbierto=document.getElementById('v-deuda-anterior-panel').style.display==='block';

  return {
    borradorId:'b'+Date.now()+Math.random().toString(36).slice(2,7),
    canal:ventaCanal,
    ventaEditId:ventaEditId,
    modalVentaLogicaNueva:modalVentaLogicaNueva,
    packUi:ventaModoPaquetes(), // v155: true solo si los renglones están en paquetes (lista especial)
    clienteId:document.getElementById('v-cliente').value,
    clienteNombre:document.getElementById('v-cliente-buscar').value,
    listaPrecios:document.getElementById('v-lista-precios').value,
    fecha:document.getElementById('v-fecha-venta').value,
    items,
    descuentoGeneral:document.getElementById('v-descuento-general').value,
    estadoPago:document.getElementById('v-estado-pago').value,
    pagoTipo:document.getElementById('v-pago-tipo').value,
    pagoCuenta:document.getElementById('v-pago-cuenta').value,
    montoRecibido:document.getElementById('v-monto-recibido')?document.getElementById('v-monto-recibido').value:'',
    splitRows,
    panelDeudaAbierto,
    deudaAnteriorId:panelDeudaAbierto?document.getElementById('v-deuda-anterior-id').value:'',
    deudaAnteriorMonto:panelDeudaAbierto?document.getElementById('v-deuda-anterior-monto').value:'',
    generarRemitoLocal:document.getElementById('v-generar-remito')?document.getElementById('v-generar-remito').checked:false,
    envioDir:document.getElementById('v-envio-dir')?document.getElementById('v-envio-dir').value:'',
    fechaEnvio:document.getElementById('v-fecha-envio')?document.getElementById('v-fecha-envio').value:'',
    minimizadoEn:hora(),
    minimizadoFecha:isoHoy()
  };
}

// Reconstruye el modal a partir de un borrador. Reusa las mismas
// funciones que ya usa abrirEditarVenta() para poblar pagos/cuentas —
// no crea un circuito paralelo. Se llama SIEMPRE después de
// abrirModalVenta('local'), que ya dejó el modal en su estado base.
function aplicarBorradorAlModal(borrador){
  ventaEditId=borrador.ventaEditId||null;
  modalVentaLogicaNueva=!!borrador.modalVentaLogicaNueva;
  document.getElementById('mv-titulo').textContent = ventaEditId
    ? 'Editar venta #'+ventaEditId+' (borrador recuperado)'
    : 'Nueva venta — '+(borrador.canal==='envios'?'Envíos':'Local')+' (borrador recuperado)';
  const btnConf=document.getElementById('btn-confirmar-venta');
  if(btnConf) btnConf.textContent = ventaEditId ? 'Guardar cambios' : 'Confirmar venta';

  // Cliente + lista de precios — seteados directo (sin
  // seleccionarClienteVentaPorId) para no disparar su efecto de
  // "sacar del carrito los productos que no pertenezcan a la lista
  // nueva", que acá no aplica: los items se reconstruyen recién
  // después, ya consistentes con esta lista.
  document.getElementById('v-cliente-buscar').value=borrador.clienteNombre||'';
  document.getElementById('v-cliente').value=borrador.clienteId||'';
  const selLista=document.getElementById('v-lista-precios');
  if(selLista && borrador.listaPrecios) selLista.value=borrador.listaPrecios;
  if(borrador.fecha) document.getElementById('v-fecha-venta').value=borrador.fecha;
  chequearDeudaAnteriorVenta(); // restaura el botón "también cobrar" si corresponde a este cliente

  // Ítems — mismo patrón que abrirEditarVenta(), pero resolviendo la
  // variante por su NOMBRE guardado (varNombre), ya que un borrador
  // puede haber quedado armado con una lista de precios cuyas
  // variantes/ids no son las del catálogo general.
  document.getElementById('v-items').innerHTML='';
  (borrador.items||[]).forEach(function(i){
    const p=db.productos.find(function(x){return x.id===i.pid;});
    if(!p) return; // producto borrado entre que se minimizó y ahora: se omite esa fila, el resto se recupera igual
    addItem();
    const rows=document.querySelectorAll('#v-items .venta-item-row');
    const row=rows[rows.length-1];
    row.querySelector('.prod-buscar').value=i.prodNombre||p.nombre;
    row.querySelector('.sel-producto').value=p.id;
    const selVar=row.querySelector('.sel-variante');
    let varOpts='';
    if(!p.variantes||!p.variantes.length){
      varOpts='<option value="base" data-unidades="1" data-precio="'+p.precio+'" selected>Unidad</option>';
    } else {
      varOpts=p.variantes.map(function(v2){
        var sel=v2.nombre===i.varNombre?' selected':'';
        return '<option value="'+v2.id+'" data-unidades="'+(v2.unidades||1)+'" data-precio="'+v2.precio+'"'+sel+'>'+v2.nombre+'</option>';
      }).join('');
    }
    selVar.innerHTML=varOpts;
    row.querySelector('.input-cant').value=i.cant;
    const precioUnitInp=row.querySelector('.input-precio-unit');
    if(precioUnitInp){ precioUnitInp.value=i.precioUnit; precioUnitInp.dataset.fromVariant='0'; }
    // borrador viejo (o desde presupuesto) en UNIDADES: pasarlo a paquetes para esta pantalla… (historial no publicado: 02-datos-y-arranque.md)
    if(modalVentaLogicaNueva && !!borrador.packUi!==ventaModoPaquetes()){ // v155: convertir solo si el modo del borrador no coincide con el de la lista actual
      const _o=selVar.options[selVar.selectedIndex]; const _u=_o?(+_o.dataset.unidades||1):1;
      if(_u>1 && +i.cant>0){
        if(ventaModoPaquetes()){
          row.querySelector('.input-cant').value=Math.round((+i.cant/_u)*10000)/10000;
          if(precioUnitInp&&i.precioUnit!==''&&i.precioUnit!=null) precioUnitInp.value=Math.round((+i.precioUnit*_u)*100)/100;
        } else {
          row.querySelector('.input-cant').value=Math.round((+i.cant*_u)*100)/100;
          if(precioUnitInp&&i.precioUnit!==''&&i.precioUnit!=null) precioUnitInp.value=Math.round((+i.precioUnit/_u)*100)/100;
        }
      }
    }
    const descInp=row.querySelector('.input-descuento-item');
    if(descInp) descInp.value=i.descuento||'';
  });
  actualizarBloqueoListaVenta();

  if(borrador.descuentoGeneral) document.getElementById('v-descuento-general').value=borrador.descuentoGeneral;

  // Estado de pago / forma de pago / cuenta / pagos combinados.
  document.getElementById('v-estado-pago').value=borrador.estadoPago||'cobrada';
  onCambioEstadoPagoVenta();
  if(borrador.estadoPago==='cobrada'){
    poblarFormaPagoTipoVenta(borrador.pagoTipo||null);
    if(borrador.pagoTipo){
      onCambioFormaPagoVenta();
      if(borrador.pagoCuenta) document.getElementById('v-pago-cuenta').value=borrador.pagoCuenta;
    }
    (borrador.splitRows||[]).forEach(function(r){ agregarFormaPagoVenta(r.monto, r.tipo, r.cuenta); });
    if(document.getElementById('v-monto-recibido') && borrador.montoRecibido!=='') document.getElementById('v-monto-recibido').value=borrador.montoRecibido;
  }

  // Deuda anterior (si el borrador la había dejado abierta).
  // ETAPA 1 (PRUEBA) — el panel rediseñado ya no tiene forma de
  // pago/cuenta/canal propios (ver toggleDeudaAnteriorVenta), así que el
  // borrador sólo necesita restaurar qué deuda y cuánto monto.
  if(borrador.panelDeudaAbierto){
    toggleDeudaAnteriorVenta(true);
    if(borrador.deudaAnteriorId) document.getElementById('v-deuda-anterior-id').value=borrador.deudaAnteriorId;
    if(borrador.deudaAnteriorMonto) document.getElementById('v-deuda-anterior-monto').value=borrador.deudaAnteriorMonto;
  }

  // Remito local (checkbox "generar remito" propio de Venta Local).
  const remitoCheck=document.getElementById('v-generar-remito');
  if(remitoCheck && borrador.generarRemitoLocal){
    remitoCheck.checked=true;
    toggleRemitoLocal(remitoCheck);
    if(borrador.envioDir) document.getElementById('v-envio-dir').value=borrador.envioDir;
  }
  // Borrador de una venta de Envíos: se restauran dirección y fecha de envío… (historial no publicado: 02-datos-y-arranque.md)
  if(borrador.canal==='envios'){
    if(borrador.envioDir) document.getElementById('v-envio-dir').value=borrador.envioDir;
    if(borrador.fechaEnvio) document.getElementById('v-fecha-envio').value=borrador.fechaEnvio;
  }

  recalcTotal();
}

function minimizarVentaActual(){
  if(ventaCanal!=='local' && ventaCanal!=='envios'){
    alert('Minimizar ventas solo está disponible en Venta Local y Envíos.');
    return;
  }
  const borrador=serializarVentaActual();
  ventasEnCurso.push(borrador);
  guardarVentasEnCursoStorage();
  cerrarModal('modal-venta');
  renderBarraVentasMinimizadas();
  toast('Venta minimizada — la encontrás en la barra de abajo');
}

function reabrirVentaMinimizada(borradorId){
  const idx=ventasEnCurso.findIndex(b=>b.borradorId===borradorId);
  if(idx<0) return;
  const borrador=ventasEnCurso[idx];
  // Se saca de la lista de minimizadas apenas se reabre — mientras está
  // en el modal activo, no está "minimizada" (si se vuelve a minimizar
  // o se cierra la pestaña sin guardar, entra al modal-abierto o se
  // pierde como cualquier venta nueva sin confirmar, nunca como una
  // minimizada fantasma duplicada).
  ventasEnCurso.splice(idx,1);
  guardarVentasEnCursoStorage();
  abrirModalVenta(borrador.canal||'local');
  aplicarBorradorAlModal(borrador);
  renderBarraVentasMinimizadas();
}

function cancelarVentaMinimizada(borradorId,ev){
  if(ev) ev.stopPropagation();
  if(!confirm('¿Descartar esta venta minimizada?\n\nSe va a perder todo lo que tenía cargado (cliente, productos, cantidades, etc.). No afecta stock, caja ni Cuenta Corriente porque esta venta nunca se confirmó.')) return;
  ventasEnCurso=ventasEnCurso.filter(b=>b.borradorId!==borradorId);
  guardarVentasEnCursoStorage();
  renderBarraVentasMinimizadas();
}

// Cancelar el modal de venta (botón "Cancelar", distinto de Minimizar
// y de Confirmar): si hay algo cargado, confirma antes de descartar —
// nunca se pierde una venta con datos por un clic sin querer.
function cancelarModalVenta(){
  const hayCliente=!!document.getElementById('v-cliente').value;
  const hayItems=document.querySelectorAll('#v-items .venta-item-row .sel-producto').length &&
    Array.from(document.querySelectorAll('#v-items .venta-item-row .sel-producto')).some(inp=>+inp.value>0);
  if((hayCliente||hayItems) && !confirm('¿Cancelar esta venta?\n\nSe va a perder todo lo cargado. Si preferís seguir más tarde sin perderlo, usá "Minimizar" en vez de Cancelar.')) return;
  cerrarModal('modal-venta');
}

function renderBarraVentasMinimizadas(){
  const barra=document.getElementById('barra-ventas-minimizadas');
  if(!barra) return;
  if(!ventasEnCurso.length){ barra.style.display='none'; barra.innerHTML=''; return; }
  barra.style.display='flex';
  barra.innerHTML='<span style="font-size:11px;color:var(--text3);font-weight:600;margin-right:4px">VENTAS MINIMIZADAS:</span>'+
    ventasEnCurso.map(b=>{
      const totalItems=(b.items||[]).length;
      const label=(b.clienteNombre||'Sin cliente')+' — '+totalItems+' prod.';
      return '<span class="btn" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 10px" onclick="reabrirVentaMinimizada(\''+b.borradorId+'\')">'
        +'🛒 '+label
        +'<span onclick="cancelarVentaMinimizada(\''+b.borradorId+'\',event)" title="Descartar" style="color:var(--red-text);font-weight:700;padding:0 2px">✕</span>'
        +'</span>';
    }).join('');
}
// Se renderiza apenas carga el script (recupera lo que había quedado en
// localStorage de una sesión anterior — protección contra recarga o
// cierre accidental de la pestaña, ver punto 8 de las pruebas pedidas).
renderBarraVentasMinimizadas();
let tabVentas='todas';
let tabCaja='local';
let importData=[];
let importHeaders=[];
let editProdId=null;
let editPresId=null;
// ── Etapa 1: estado de edición (borrador) de Cuentas y formas de cobro ──
// Los cambios viven acá en memoria hasta que se presiona "Guardar cambios".
// No se toca db.cuentas / db.formasPago hasta ese momento.
let cfgCuentasDraft=null;
let cfgFormasPagoDraft=null;
let cfgCuentaDefaultDraft=null; // v033 — borrador de db.config.cuentaDefaultPorFormaPago
let cfgCuentasOriginalNombres=null; // {id: nombreAlEntrarALaSolapa} — usado solo para distinguir cuentas nuevas de existentes (el nombre ya no se puede editar en esta etapa)
let cfgCuentasDirty=false;

function cargarDB(){
  try{const s=localStorage.getItem(KEY);if(s)return JSON.parse(s);}catch(e){}
  return{
    productos:PRODUCTOS_BASE.map(function(p){return JSON.parse(JSON.stringify(p));}), // v159 — antes acá había una segunda copia entera del catálogo
    clientes:[
      {id:1,nombre:'María González',tel:'351-4567890',email:'maria@mail.com',cuit:'',canal:'local',dir:'Av. Colón 1234',obs:''},
      {id:2,nombre:'Restaurante El Fogón',tel:'351-9876543',email:'',cuit:'30-12345678-9',canal:'envios',dir:'Bv. San Juan 456',obs:''},
    ],
    ventas:[],
    cuentaCorriente:[],
    pagosCC:[],
    presupuestos:[],
    remitos:[],
    facturas:[],
    cajas:{local:[],envios:[]},
    cajaActual:{local:null,envios:null},
    movimientosCaja:[],
    next:{p:499,c:3,v:1,f:1,cc:1,pcc:1,pres:1,rem:1,enc:1,dp:1,mov:1,compra:1},encargos:[],
    compras:[],
    config:{formatoImpresion:'a5doble'},
    listasPrecios:[]
  };
}
