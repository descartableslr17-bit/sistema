// LR Descartables — sincronizacion nube
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

// v158 — SINCRONIZACIÓN POR COMBINACIÓN (reemplaza al guardarDB de v055/v062)
//
// Antes: cada guardado subía el documento ENTERO. Si otra computadora había
// guardado algo en el medio, el guardado se FRENABA (cartel rojo) y, al
// "Actualizar", lo que esta computadora tenía sin subir se descartaba.
// Además, el oyente en vivo solo traía productos/clientes/cta.cte., así que
// casi cualquier cambio de la otra computadora dejaba a esta "desactualizada".
//
// Ahora:
//  • Esta computadora recuerda la última versión de la nube que conoce
//    (_syncBase). Al guardar, calcula SOLO lo que cambió acá (campo por
//    campo, y en las listas registro por registro, por id) y lo aplica sobre
//    lo que hay en la nube en ese momento, dentro de una transacción.
//    Lo que cambió la otra computadora se conserva.
//  • El oyente en vivo trae TODO el documento y lo combina con lo local sin
//    pisar lo que todavía no se subió.
//  • Si las dos computadoras crean un registro con el mismo número al mismo
//    tiempo, el de esta computadora se renumera (nunca se pisa al otro).
//  • Contadores (db.next): nunca retroceden (se queda el mayor).
//  • Si no hay internet, queda pendiente y se sube solo al volver.
// ══════════════════════════════════════════════════════════════════
const SYNC_EXCLUIDOS = {_lastModified:1, _selloLocal:1, listasPrecios:1, saldosAFavor:1};
const SYNC_BASE_KEY = 'lr_v3_sync_base';
let _syncBase = null;          // última versión de la nube conocida (vista sincronizable)
let _syncListo = false;        // true cuando ya se recibió la nube al menos una vez
let _syncSubiendo = false;
let _syncOtraVez = false;
let _syncPendiente = false;    // hay cambios locales sin subir
let _syncReintento = null;

function _syncClon(x){ return x===undefined ? undefined : JSON.parse(JSON.stringify(x)); }
function _syncEsObj(x){ return x!==null && typeof x==='object' && !Array.isArray(x); }
function _syncIgual(a,b){
  if(a===b) return true;
  if(a===null || b===null || typeof a!=='object' || typeof b!=='object') return false;
  if(Array.isArray(a)!==Array.isArray(b)) return false;
  if(Array.isArray(a)){
    if(a.length!==b.length) return false;
    for(let i=0;i<a.length;i++) if(!_syncIgual(a[i],b[i])) return false;
    return true;
  }
  const ka=Object.keys(a).filter(k=>a[k]!==undefined), kb=Object.keys(b).filter(k=>b[k]!==undefined);
  if(ka.length!==kb.length) return false;
  for(const k of ka){ if(b[k]===undefined || !_syncIgual(a[k],b[k])) return false; }
  return true;
}
function _syncArrConIds(a){
  if(!Array.isArray(a)) return false;
  const vistos=new Set();
  for(const x of a){
    if(!_syncEsObj(x) || x.id===undefined || x.id===null) return false;
    const k=String(x.id);
    if(vistos.has(k)) return false;
    vistos.add(k);
  }
  return true;
}
// Lo que se sincroniza por sistema/datos: todo db menos lo que vive en otros
// documentos/colecciones (mismo criterio que el guardarDB anterior).
function _syncVista(obj){
  const v={};
  Object.keys(obj||{}).forEach(function(k){ if(!SYNC_EXCLUIDOS[k]) v[k]=obj[k]; });
  try{
    if(Array.isArray(v.ventas)) v.ventas=v.ventas.filter(function(x){ return !(x && ventasNuevasPorId.has(x.id)); });
    if(Array.isArray(v.remitos)) v.remitos=v.remitos.filter(function(x){ return !(x && remitosNuevosPorId.has(x.id)); });
  }catch(e){}
  return _syncClon(v);
}
// Diferencia a → b como lista de operaciones. Rutas: claves (texto) o {id}
// para un registro dentro de una lista.
function _syncDif(a,b,ruta,ops){
  if(_syncIgual(a,b)) return;
  if(_syncEsObj(a) && _syncEsObj(b)){
    const claves=new Set(Object.keys(a).concat(Object.keys(b)));
    claves.forEach(function(k){
      const va=a[k], vb=b[k];
      if(vb===undefined){ if(va!==undefined) ops.push({t:'del', p:ruta.concat([k])}); }
      else if(va===undefined) ops.push({t:'set', p:ruta.concat([k]), v:_syncClon(vb)});
      else _syncDif(va, vb, ruta.concat([k]), ops);
    });
    return;
  }
  if(Array.isArray(a) && Array.isArray(b) && (a.length||b.length) && _syncArrConIds(a) && _syncArrConIds(b)){
    const ma=new Map(a.map(function(x){ return [String(x.id),x]; }));
    const mb=new Map(b.map(function(x){ return [String(x.id),x]; }));
    a.forEach(function(x){ if(!mb.has(String(x.id))) ops.push({t:'del', p:ruta.concat([{id:x.id}])}); });
    const primerComun=b.findIndex(function(x){ return ma.has(String(x.id)); });
    b.forEach(function(x,i){
      const k=String(x.id);
      if(!ma.has(k)) ops.push({t:'add', p:ruta, v:_syncClon(x), inicio:(primerComun>=0 && i<primerComun)});
      else _syncDif(ma.get(k), x, ruta.concat([{id:x.id}]), ops);
    });
    return;
  }
  ops.push({t:'set', p:ruta, v:_syncClon(b)});
}
function _syncNav(raiz, segs, crear){
  let cur=raiz;
  for(let i=0;i<segs.length;i++){
    const s=segs[i];
    if(cur===null || typeof cur!=='object') return undefined;
    if(typeof s==='object'){
      if(!Array.isArray(cur)) return undefined;
      cur=cur.find(function(x){ return x && String(x.id)===String(s.id); });
    } else {
      if((cur[s]===undefined || cur[s]===null) && crear) cur[s]={};
      cur=cur[s];
    }
  }
  return cur;
}
// Aplica operaciones sobre raiz (modifica en el lugar). Devuelve los altas
// que chocaron con un registro distinto que ya tenía el mismo id.
function _syncAplicar(raiz, ops){
  const choques=[], insertadosAlInicio=new Map();
  ops.forEach(function(op){
    const p=op.p;
    if(op.t==='add'){
      const padre=_syncNav(raiz, p.slice(0,-1), true);
      const ult=p[p.length-1];
      if(!padre || typeof padre!=='object' || typeof ult==='object') return;
      if(!Array.isArray(padre[ult])) padre[ult]=[];
      const arr=padre[ult];
      const existente=arr.find(function(x){ return x && String(x.id)===String(op.v.id); });
      if(existente){ if(!_syncIgual(existente, op.v)) choques.push({p:p, item:op.v, arr:arr, inicio:op.inicio}); return; }
      if(op.inicio){ const pos=insertadosAlInicio.get(arr)||0; arr.splice(pos,0,_syncClon(op.v)); insertadosAlInicio.set(arr,pos+1); }
      else arr.push(_syncClon(op.v));
      return;
    }
    const ult=p[p.length-1];
    const padre=_syncNav(raiz, p.slice(0,-1), op.t==='set');
    if(!padre || typeof padre!=='object') return; // el registro ya no existe: gana el borrado
    if(op.t==='del'){
      if(typeof ult==='object'){
        if(!Array.isArray(padre)) return;
        const i=padre.findIndex(function(x){ return x && String(x.id)===String(ult.id); });
        if(i>=0) padre.splice(i,1);
      } else delete padre[ult];
      return;
    }
    // set
    if(typeof ult==='object'){
      if(!Array.isArray(padre)) return;
      const i=padre.findIndex(function(x){ return x && String(x.id)===String(ult.id); });
      if(i>=0) padre[i]=_syncClon(op.v);
      return;
    }
    if(p.length===2 && p[0]==='next' && typeof padre[ult]==='number' && typeof op.v==='number'){
      padre[ult]=Math.max(padre[ult], op.v); // los contadores nunca retroceden
    } else {
      padre[ult]=_syncClon(op.v);
    }
  });
  return choques;
}
function _syncIdLibre(arr, extra){
  const ids=arr.map(function(x){ return x && x.id; }).concat(extra||[]);
  if(ids.every(function(id){ return typeof id==='number'; })){
    return Math.max.apply(null, [0].concat(ids)) + 1;
  }
  return String(ids[0]===undefined?'id':ids[0]).split('-r')[0]+'-r'+Date.now().toString(36);
}
// Tras renumerar #viejo → #nuevo, los contadores (db.next) que quedaron en
// ese rango se adelantan, para que el próximo registro no repita número.
function _syncAvanzarContadores(raiz, viejo, nuevo){
  if(typeof viejo!=='number' || typeof nuevo!=='number' || !raiz || !_syncEsObj(raiz.next)) return;
  Object.keys(raiz.next).forEach(function(k){
    const v=raiz.next[k];
    if(typeof v==='number' && v>viejo && v<=nuevo) raiz.next[k]=nuevo+1;
  });
}
// v164 — Cuando un registro se renumera (choque de números entre las dos computadoras),
// también hay que actualizar lo que lo menciona: antes quedaban pagos apuntando a la
// deuda de otro cliente (caso un cliente / otro cliente). Se actualiza una referencia
// solo si es de esta computadora: el registro que la tiene es nuevo (no estaba en la
// nube) o es del mismo cliente que el renumerado y no del cliente del otro registro.
const SYNC_REFERENCIAS = {
  cuentaCorriente: [['pagosCC','deudaId']],
  ventas: [['cuentaCorriente','ventaId'],['pagosCC','ventaId'],['remitos','ventaId']],
  clientes: [['ventas','clienteId'],['cuentaCorriente','clienteId'],['pagosCC','clienteId'],['presupuestos','clienteId'],['remitos','clienteId'],['encargos','clienteId'],['cobrosCC','clienteId']],
  cobrosCC: [['pagosCC','cobroId']],
  compras: [['gastos','compraId']]
};
function _syncActualizarReferencias(raiz, base, local, coleccion, viejo, nuevo, nuestro, otro){
  (SYNC_REFERENCIAS[coleccion]||[]).forEach(function(rel){
    const arr=raiz && raiz[rel[0]]; if(!Array.isArray(arr)) return;
    const idsBase=new Set((((base||{})[rel[0]])||[]).map(function(x){ return x && String(x.id); }));
    const idsLocal=new Set((((local||{})[rel[0]])||[]).map(function(x){ return x && String(x.id); }));
    arr.forEach(function(r){
      if(!r || r[rel[1]]===undefined || String(r[rel[1]])!==String(viejo)) return;
      if(!idsLocal.has(String(r.id))) return;            // viene de la otra computadora: no es nuestro
      const esNuevo=!idsBase.has(String(r.id));
      const mismoCliente = nuestro && otro && r.clienteId!==undefined && nuestro.clienteId!==undefined
        && String(r.clienteId)===String(nuestro.clienteId) && String(otro.clienteId)!==String(nuestro.clienteId);
      if(esNuevo || mismoCliente){ r[rel[1]]=nuevo; console.warn('Sincronización: '+rel[0]+' #'+r.id+'.'+rel[1]+' '+viejo+' → '+nuevo); }
    });
  });
}
// v167 — "una venta, una deuda": dos deudas iguales (salvo el número) de la misma venta son la misma
// deuda creada dos veces (una acá antes de que llegara la de la nube). Se saca la que NO está en la nube
// (nubeArr), solo si ningún pago la usa, y los pagos nuevos que la mencionaban pasan a la que queda.
function _syncUnaVentaUnaDeuda(arr, nubeArr, raiz){
  const enNube=new Set((nubeArr||[]).map(function(b){ return b && String(b.id); }));
  const sinId=function(o){ const c=Object.assign({},o); delete c.id; return c; };
  const porVenta=new Map(); const sacadas=[];
  arr.slice().forEach(function(d){
    if(!d || d.ventaId==null || d.anulada) return;
    const otra=porVenta.get(d.ventaId);
    if(!otra){ porVenta.set(d.ventaId,d); return; }
    if(!_syncIgual(sinId(otra), sinId(d))) return;
    const dEnNube=enNube.has(String(d.id)), oEnNube=enNube.has(String(otra.id));
    if(dEnNube && oEnNube) return;                 // las dos ya están en la nube: lo resuelve "Ordenar"
    if(!dEnNube && !oEnNube) return;               // ninguna está: no se sabe cuál es la buena
    const sacar=dEnNube?otra:d, queda=dEnNube?d:otra;
    const pagos=(raiz&&raiz.pagosCC)||[];
    pagos.forEach(function(p){ if(p && p.deudaId===sacar.id) p.deudaId=queda.id; });
    const i=arr.indexOf(sacar); if(i>=0) arr.splice(i,1);
    porVenta.set(d.ventaId, queda); sacadas.push({sacada:sacar.id, queda:queda.id});
    console.warn('Sincronización: deuda repetida de la venta #'+d.ventaId+' (#'+sacar.id+'), queda la #'+queda.id);
  });
  return sacadas;
}
// Red de seguridad: si en una lista de db quedaron dos registros con el
// mismo número, se renumera el que no es el que ya estaba en la nube.
function _syncRepararDuplicados(obj, base, nivel){
  nivel=nivel||0;
  Object.keys(obj||{}).forEach(function(k){
    if(nivel===0 && SYNC_EXCLUIDOS[k]) return;
    const v=obj[k];
    if(Array.isArray(v) && v.length && v.every(function(x){ return _syncEsObj(x) && x.id!==undefined && x.id!==null; })){
      const baseArr=(base && Array.isArray(base[k])) ? base[k] : [];
      const vistos=new Map(); const copias=[];
      v.forEach(function(x){
        const key=String(x.id);
        if(!vistos.has(key)){ vistos.set(key,x); return; }
        const primero=vistos.get(key);
        // v166: si son idénticos es el MISMO registro agregado dos veces (no un choque): se saca la copia.
        // Antes se renumeraba y se subía como deuda nueva (deudas duplicadas de ventas a cuenta corriente).
        if(_syncIgual(primero, x)){ copias.push(x); console.warn('Sincronización: copia repetida de '+k+' #'+key+' (se deja una sola)'); return; }
        const enBase=baseArr.find(function(b){ return b && String(b.id)===key; });
        let mover=x;
        if(enBase && _syncIgual(x,enBase) && !_syncIgual(primero,enBase)){ mover=primero; vistos.set(key,x); }
        const viejo=mover.id, nuevo=_syncIdLibre(v);
        const otroDup = mover===x ? primero : x;
        mover.id=nuevo;
        _syncAvanzarContadores(db, viejo, nuevo);
        if(nivel===0) _syncActualizarReferencias(obj, base, obj, k, viejo, nuevo, mover, otroDup);
        console.warn('Sincronización: número repetido en '+k+' (#'+viejo+'), se renumeró a #'+nuevo);
      });
      copias.forEach(function(c){ const i=v.lastIndexOf(c); if(i>=0) v.splice(i,1); });
      if(nivel===0 && k==='cuentaCorriente') _syncUnaVentaUnaDeuda(v, baseArr, obj);
    } else if(_syncEsObj(v) && nivel<1){
      _syncRepararDuplicados(v, base && base[k], nivel+1);
    }
  });
}
// Aplica lo que cambió esta computadora (base → local) sobre la versión de la
// nube. Devuelve la versión combinada y los registros que hubo que renumerar.
function _syncCombinar(servidor, local, base){
  const ops=[];
  _syncDif(base, local, [], ops);
  const combinado=_syncClon(servidor);
  const choques=_syncAplicar(combinado, ops);
  const renumerados=[];
  choques.forEach(function(c){
    const nuevoId=_syncIdLibre(c.arr);
    const item=_syncClon(c.item); item.id=nuevoId;
    if(c.inicio) c.arr.unshift(item); else c.arr.push(item);
    renumerados.push({p:c.p, viejo:c.item.id, nuevo:nuevoId, item:c.item});
    _syncAvanzarContadores(combinado, c.item.id, nuevoId);
    if(c.p.length===1){
      const otro=c.arr.find(function(x){ return x && String(x.id)===String(c.item.id); });
      _syncActualizarReferencias(combinado, base, local, c.p[0], c.item.id, nuevoId, c.item, otro);
    }
  });
  if(Array.isArray(combinado.cuentaCorriente)) _syncUnaVentaUnaDeuda(combinado.cuentaCorriente, servidor.cuentaCorriente, combinado);
  return {combinado:combinado, renumerados:renumerados, huboCambiosLocales:ops.length>0};
}
// Renombra en db los registros propios que chocaron con uno de la otra
// computadora (mismo id). raizExtra: otra copia donde aplicar lo mismo.
function _syncRenumerarLocal(renumerados, raizExtra){
  (renumerados||[]).forEach(function(r){
    [db, raizExtra].forEach(function(raiz, i){
      if(!raiz) return;
      const arr=_syncNav(raiz, r.p, false);
      if(!Array.isArray(arr)) return;
      // Se busca por número Y contenido: si ya llegó el registro de la otra
      // computadora con ese número, no hay que tocarlo a ese.
      const sinId=function(o){ const c=_syncClon(o); if(c) delete c.id; return c; };
      const ref=sinId(r.item);
      const it=arr.find(function(x){ return x && String(x.id)===String(r.viejo) && _syncIgual(sinId(x), ref); });
      if(!it) return;
      it.id=r.nuevo;
      _syncAvanzarContadores(raiz, r.viejo, r.nuevo);
      if(i===0){
        console.warn('Sincronización: '+r.p.join('.')+' #'+r.viejo+' se renumeró a #'+r.nuevo+' (la otra computadora creó uno con el mismo número).');
        try{ toast('ℹ️ Se renumeró un registro ('+r.p.join('.')+') #'+r.viejo+' → #'+r.nuevo+' porque la otra computadora creó uno con el mismo número'); }catch(e){}
      }
    });
  });
}
// Lleva db (en el lugar, para no romper referencias abiertas en pantalla) a
// la versión indicada. Devuelve true si algo cambió.
function _syncLlevarLocalA(objetivo){
  const ops=[];
  _syncDif(_syncVista(db), objetivo, [], ops);
  if(ops.length) _syncAplicar(db, ops);
  _syncDespuesDeCambioLocal();
  return ops.length>0;
}
// Mantiene al día las copias auxiliares que el resto del sistema usa.
function _syncDespuesDeCambioLocal(){
  try{
    if(Array.isArray(db.ventas)) ventasHistoricas=db.ventas.filter(function(v){ return !(v && ventasNuevasPorId.has(v.id)); });
    if(Array.isArray(db.remitos)) remitosHistoricos=db.remitos.filter(function(r){ return !(r && remitosNuevosPorId.has(r.id)); });
  }catch(e){}
  try{
    if(db.config){
      if(db.config.colorAccent) document.documentElement.style.setProperty('--accent', db.config.colorAccent);
      if(db.config.navLocal) PERFILES.local.nav=db.config.navLocal;
      if(Array.isArray(PERFILES.local.nav) && !PERFILES.local.nav.includes('pendientes')) PERFILES.local.nav=PERFILES.local.nav.concat(['pendientes']); // v176
      PERFILES.admin.pass=db.config.passAdmin||null;
    }
  }catch(e){}
}
function _syncGuardarBase(){
  // Se guarda la base junto con un sello que también va en db: si al
  // reabrir no coinciden (p.ej. no hubo espacio para guardar db), la base
  // se descarta y se toma la nube tal cual — nunca se combina con datos
  // locales que no corresponden.
  const sello=Date.now()+'-'+Math.random().toString(36).slice(2,8);
  db._selloLocal=sello;
  const ok=guardarEstadoLocalConEspacio();
  if(!ok){ try{ localStorage.removeItem(SYNC_BASE_KEY); }catch(e){} return; }
  try{ localStorage.setItem(SYNC_BASE_KEY, JSON.stringify({sello:sello, datos:_syncBase})); }
  catch(e){ try{ localStorage.removeItem(SYNC_BASE_KEY); }catch(e2){} }
}
function _syncCargarBaseGuardada(){
  try{
    if(!localStorage.getItem(KEY)) return null;
    const b=JSON.parse(localStorage.getItem(SYNC_BASE_KEY)||'null');
    if(b && b.datos && b.sello && b.sello===db._selloLocal) return b.datos;
  }catch(e){}
  return null;
}
function _syncRefrescarPantalla(){
  try{
    const activa=document.querySelector('.section.active');
    const id=activa ? activa.id.replace('s-','') : '';
    const renders={
      inicio:function(){ updateInicio(); },
      ventas:function(){ renderVentas(); },
      envios:function(){ renderEnvios(); },
      stock:function(){ renderStock(); },
      clientes:function(){ renderClientes(); },
      presupuestos:function(){ renderPresupuestos(); },
      encargos:function(){ renderEncargos(); },
      gastos:function(){ renderGastos(); },
      finanzas:function(){ renderFinanzas(); },
      cajalocal:function(){ renderPanelCaja('local'); }
    };
    if(renders[id]) renders[id]();
  }catch(e){ console.warn('No se pudo redibujar tras sincronizar:', e); }
  try{ actualizarBadgeEncargos(); }catch(e){}
}
// v162 — Frenos para no gastar el cupo diario de Firebase (plan gratis: ~50.000 lecturas
// y 20.000 escrituras por día). Cada subida es una transacción = 1 lectura (+1 escritura).
//  • Los guardados seguidos se juntan: se sube 1 segundo después del último.
//  • Nunca más de una subida por segundo.
//  • Si sin que el usuario cambie nada se repiten subidas (algo que no termina de
//    coincidir con la nube), se corta a las 3 vueltas, se avisa y se anota el motivo
//    en _syncDiagnostico (y en la consola) para poder arreglarlo.
//  • Si Firebase dice "cupo agotado", se espera 10 minutos antes de reintentar.
const _syncStats={desde:Date.now(), transacciones:0, escrituras:0, lecturasOyente:0, cortes:0};
let _syncVueltasSolas=0;      // subidas seguidas sin un guardarDB() del usuario en el medio
let _syncFrenado=false;       // se cortó por repetición: espera al próximo cambio del usuario
let _syncTimerSubida=null;
let _syncUltimaTx=0;
let _syncDiagnostico=null;
// v162 — "¿Hay algo para subir?" Se decide con las MISMAS reglas que arman la subida (registro por
// registro, por id), no comparando las listas en orden. Antes, dos listas con los mismos registros en
// distinto orden se veían "distintas" para siempre, y la v161 reintentaba sin parar (gastaba el cupo).
// v171 — Freno: un guardado nunca puede borrar de golpe la mayor parte de los datos.
function _syncBorradoMasivo(antes, despues){
  const largo=x=>Array.isArray(x)?x.length:0;
  for(const k of ['clientes','productos']){ const a=largo(antes[k]), d=largo(despues[k]); if(a>=10 && d<a*0.5) return k+': '+a+' → '+d; }
  for(const k of ['ventas','cuentaCorriente','pagosCC','movimientosCaja','presupuestos']){ const a=largo(antes[k]), d=largo(despues[k]); if(a>=10 && d<a*0.5) return k+': '+a+' → '+d; }
  const cajaA=largo((antes.cajas||{}).local), cajaD=largo((despues.cajas||{}).local); if(cajaA>=10 && cajaD<cajaA*0.5) return 'cajas: '+cajaA+' → '+cajaD;
  return null;
}
function _syncMismo(a,b){ const ops=[]; _syncDif(a,b,[],ops); return ops.length===0; }
function _syncResumenOps(a,b){
  const ops=[]; _syncDif(a,b,[],ops);
  return ops.slice(0,15).map(function(o){ return o.t+' '+o.p.map(function(x){ return typeof x==='object'?'#'+x.id:x; }).join('.'); });
}
function _syncIndicador(estado){
  const el=document.getElementById('sync-estado');
  if(!el) return;
  const estados={
    ok:['☁️ Guardado','Todo está guardado en la nube'],
    subiendo:['⏳ Guardando…','Subiendo cambios a la nube'],
    pendiente:['⚠️ Sin conexión','Hay cambios guardados en esta computadora que se van a subir solos cuando vuelva internet'],
    conectando:['… Conectando','Conectando con la nube'],
    cupo:['⛔ Límite de la nube','Se alcanzó el límite diario gratuito de Firebase. Los cambios quedan guardados en esta computadora; se reintenta cada 10 minutos (el límite se renueva a las 5 de la mañana).'],
    frenado:['⚠️ Sincronización frenada','La sincronización se frenó para no gastar el cupo de la nube (había algo que no terminaba de coincidir). Lo que cargues se sigue guardando acá; al hacer un cambio se vuelve a intentar.']
  };
  const e=estados[estado]||estados.ok;
  const min=Math.max(1,Math.round((Date.now()-_syncStats.desde)/60000));
  el.textContent=e[0];
  el.title=e[1]+'\n\nDesde que se abrió (hace '+min+' min): '+_syncStats.transacciones+' subidas, '+_syncStats.escrituras+' escrituras, '+_syncStats.lecturasOyente+' avisos recibidos de la nube.';
  el.style.background = (estado==='pendiente'||estado==='cupo'||estado==='frenado') ? '#b91c1c' : 'rgba(255,255,255,.1)';
}

function guardarDB(){
  guardarEstadoLocalConEspacio();
  guardarBackupRotativo();
  setTimeout(actualizarBadgeEncargos,0);
  _syncRepararDuplicados(db, _syncBase);
  _syncDespuesDeCambioLocal();
  _syncPendiente=true;
  _syncVueltasSolas=0;          // un cambio real del usuario: se permite volver a intentar
  _syncFrenado=false;
  _syncProgramarSubida();
}
function _syncProgramarSubida(){
  if(!_syncListo){ _syncIndicador('conectando'); return; } // al recibir la nube, el oyente combina y sube
  if(_syncFrenado) return;
  if(_syncSubiendo){ _syncOtraVez=true; return; }
  // juntar guardados seguidos y nunca más de una subida por segundo
  clearTimeout(_syncTimerSubida);
  const espera=Math.max(1000, 1000-(Date.now()-_syncUltimaTx));
  _syncIndicador('subiendo');
  _syncTimerSubida=setTimeout(_syncSubir, espera);
}
async function _syncSubir(){
  if(_syncSubiendo || _syncFrenado) return;
  _syncSubiendo=true; _syncOtraVez=false;
  if(_syncReintento){ clearTimeout(_syncReintento); _syncReintento=null; }
  _syncIndicador('subiendo');
  _syncUltimaTx=Date.now();
  let resultado=null;
  try{
    _syncStats.transacciones++;
    resultado=await firestore.runTransaction(async function(tx){
      const doc=await tx.get(FS_DOC);
      const servidor=_syncVista(doc.exists ? doc.data() : {});
      _syncRepararDuplicados(db, _syncBase);
      const local=_syncVista(db);
      const base=_syncBase || servidor;
      const r=_syncCombinar(servidor, local, base);
      const peligro=_syncBorradoMasivo(servidor, r.combinado);
      if(peligro){ const e=new Error(peligro); e.code='lr-borrado-masivo'; throw e; }
      const dif=calcularCamposModificados(servidor, r.combinado);
      const lm=Date.now();
      const escribe=Object.keys(dif.payload).length>0 || !doc.exists;
      if(escribe){
        if(doc.exists) tx.update(FS_DOC, Object.assign({}, dif.payload, {_lastModified:lm}));
        else tx.set(FS_DOC, Object.assign({}, r.combinado, {_lastModified:lm}));
      }
      return {combinado:r.combinado, renumerados:r.renumerados, local:local, lm:lm, escribe:escribe, base:base};
    });
  }catch(e){
    _syncSubiendo=false;
    if(e && e.code==='lr-borrado-masivo'){ _syncFrenar(e.message); try{ alert('⚠️ El sistema frenó un guardado que iba a borrar muchos datos de la nube ('+e.message+'). No se guardó nada. Avisale a Claude.'); }catch(e2){} return; }
    const cupo = e && (e.code==='resource-exhausted' || /quota|exhausted/i.test(e.message||''));
    console.warn(cupo?'Firebase: límite diario alcanzado (se reintenta en 10 minutos).':'No se pudo subir a la nube (queda pendiente, se reintenta solo):', e);
    _syncIndicador(cupo?'cupo':'pendiente');
    _syncReintento=setTimeout(_syncProgramarSubida, cupo?600000:15000);
    return;
  }
  if(resultado.escribe) _syncStats.escrituras++;
  if(resultado.escribe) _syncBase=resultado.combinado;
  else _syncBase=_syncVista(resultado.combinado); // la nube ya estaba igual
  if(resultado.escribe) db._lastModified=resultado.lm;
  // Lo que se tocó acá MIENTRAS se subía (local actual vs. lo que se subió)
  // se conserva encima de la versión combinada; se sube en la próxima vuelta.
  _syncRenumerarLocal(resultado.renumerados, resultado.local);
  const r2=_syncCombinar(resultado.combinado, _syncVista(db), resultado.local);
  _syncRenumerarLocal(r2.renumerados);
  const cambioLocal=_syncLlevarLocalA(r2.combinado);
  _syncGuardarBase();
  if(cambioLocal) _syncRefrescarPantalla();
  _syncSubiendo=false;
  const quedaDistinto=!_syncMismo(_syncVista(db), _syncBase);
  if(_syncOtraVez){ _syncProgramarSubida(); return; }      // el usuario cambió algo mientras se subía
  if(quedaDistinto){
    _syncVueltasSolas++;
    // Si la transacción ni siquiera escribió y sigue distinto, no tiene sentido repetir.
    if(_syncVueltasSolas>=3 || !resultado.escribe){ _syncFrenar('después de subir, esta computadora sigue distinta de la nube'); return; }
    _syncProgramarSubida(); return;
  }
  _syncVueltasSolas=0;
  _syncPendiente=false;
  ocultarBannerDesactualizada();
  _syncIndicador('ok');
}
function _syncFrenar(motivo){
  _syncFrenado=true; _syncStats.cortes++;
  _syncDiagnostico={cuando:new Date().toISOString(), motivo:motivo, diferencias:_syncResumenOps(_syncBase, _syncVista(db))};
  console.error('⚠️ Sincronización frenada para no gastar el cupo de Firebase:', _syncDiagnostico);
  try{ localStorage.setItem('lr_v3_sync_diagnostico', JSON.stringify(_syncDiagnostico)); }catch(e){}
  _syncIndicador('frenado');
}
// Llamada por el oyente en vivo y por "Sincronizar": combina lo que llegó de
// la nube con lo local sin perder lo que esta computadora todavía no subió.
function _syncRecibirDeNube(datosNube){
  _syncStats.lecturasOyente++;
  // datosNube === null: el documento todavía no existe en la nube (primera
  // vez). En ese caso lo local se sube entero, no se borra.
  // v171 — CORRECCIÓN GRAVE: antes, "no existe el documento" (que Firebase también responde cuando NO
  // PUDO leer, p.ej. sin cupo o sin conexión en un dispositivo nuevo) se tomaba como "nube vacía" y se
  // subían los datos de ejemplo encima de los reales (pérdida del 9/12/2026). Ahora no se hace nada.
  if(datosNube===null || datosNube===undefined){ console.warn('Sincronización: la nube no devolvió datos; no se hace nada.'); return; }
  const nube=_syncVista(datosNube||{});
  if(!_syncBase){
    _syncBase=_syncCargarBaseGuardada();
    if(_syncBase) console.log('Sincronización: se encontraron cambios locales de la sesión anterior; se combinan con la nube.');
  }
  if(_syncBase) _syncRepararDuplicados(db, _syncBase);
  let cambioLocal;
  if(!_syncBase){
    // Primera vez con este sistema en esta computadora: se toma la nube tal cual.
    _syncBase=nube;
    cambioLocal=_syncLlevarLocalA(nube);
  } else {
    const r=_syncCombinar(nube, _syncVista(db), _syncBase);
    _syncBase=nube;
    _syncRenumerarLocal(r.renumerados);
    cambioLocal=_syncLlevarLocalA(r.combinado);
  }
  if(datosNube && datosNube._lastModified) db._lastModified=datosNube._lastModified;
  _syncGuardarBase();
  if(cambioLocal) _syncRefrescarPantalla();
  const primeraVez=!_syncListo;
  _syncListo=true;
  if(!_syncMismo(_syncVista(db), _syncBase)){
    _syncPendiente=true;
    if(!_syncSubiendo && !_syncOtraVez){
      _syncVueltasSolas++;
      if(_syncVueltasSolas>3){ _syncFrenar('al recibir datos de la nube, esta computadora queda distinta una y otra vez'); return; }
    }
    _syncProgramarSubida();
  }
  else if(!_syncSubiendo){ _syncPendiente=false; _syncVueltasSolas=0; _syncIndicador(_syncFrenado?'frenado':'ok'); }
  if(primeraVez) ocultarBannerDesactualizada();
}
window.addEventListener('online', function(){ if(_syncPendiente) _syncProgramarSubida(); });
window.addEventListener('beforeunload', function(e){
  if(_syncPendiente || _syncSubiendo){ e.preventDefault(); e.returnValue='Hay cambios que todavía no se subieron a la nube.'; return e.returnValue; }
});

