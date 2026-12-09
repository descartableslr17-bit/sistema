// LR Descartables — almacenamiento en la nube dividido en fichas (v163)
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).
//
// ══════════════════════════════════════════════════════════════════
// POR QUÉ EXISTE ESTE ARCHIVO
// Firebase no acepta documentos de más de 1 MB, y antes TODO el sistema
// vivía en uno solo (sistema/datos). Con unas semanas de ventas reales se
// llenaba y la nube dejaba de guardar.
//
// CÓMO FUNCIONA
// • sistema/datos  → "documento principal": productos, clientes, config,
//   saldos, contadores... (lo que no crece sin límite).
// • datosHistorial/f0001, f0002... → "fichas": las listas que crecen todos
//   los días (CAMPOS_HISTORIAL). Cada ficha tiene hasta ~200 KB; cuando la
//   última se llena se abre otra. El documento principal guarda la lista de
//   fichas en _fragmentos.
// • FS_DOC ya NO es un documento de Firebase: es un "documento lógico" que
//   junta el principal + todas las fichas, con la misma forma de siempre.
//   El resto del sistema (get, onSnapshot, update y las transacciones) lo usa
//   igual que antes, sin saber que por dentro está dividido.
// • Dentro de una transacción se leen de verdad solo el principal y la ficha
//   abierta (la última). Las fichas viejas se toman de lo último recibido en
//   vivo; si hay que escribir una, se relee antes de escribir y, si cambió,
//   la transacción se repite con lo nuevo.
// • LR_FV.increment / arrayUnion / delete y LR_Ruta reemplazan a los de
//   Firebase cuando el destino es FS_DOC (Firebase no sabe aplicarlos sobre
//   un documento lógico).
// • La primera vez que una computadora con esta versión ve el formato viejo
//   (todo en sistema/datos), lo pasa a fichas en una sola transacción y antes
//   guarda una copia completa en sistema/respaldoAntesDeDividir.
// ══════════════════════════════════════════════════════════════════
const CAMPOS_HISTORIAL = ['ventas','cuentaCorriente','pagosCC','cobrosCC','movimientosCaja','gastos','gastosVida',
  'presupuestos','remitos','compras','encargos','facturas','deudasProveedor','cajas.local','cajas.envios'];
const FICHA_TAMANIO_MAX = 200*1024;      // bytes aprox. por ficha abierta
const FICHA_TAMANIO_DURO = 900*1024;     // ninguna ficha pasa de esto (límite de Firebase: 1 MB)
const FS_FICHAS = firestore.collection('datosHistorial');
const FS_RESPALDO_PREVIO = firestore.collection('sistema').doc('respaldoAntesDeDividir');

// ── Marcadores propios (en lugar de firebase.firestore.FieldValue / FieldPath) ──
function _LRMarca(op, valor){ this.__lrOp=op; this.valor=valor; }
const LR_FV = {
  increment: function(n){ return new _LRMarca('inc', n); },
  arrayUnion: function(){ return new _LRMarca('union', Array.prototype.slice.call(arguments)); },
  delete: function(){ return new _LRMarca('del'); }
};
function LR_Ruta(){ this.segmentos=Array.prototype.slice.call(arguments); }
const _FV_REAL = firebase.firestore.FieldValue;
function _lrAReal(v){ // por si alguna vez un marcador va a un documento común de Firebase
  if(v instanceof _LRMarca){
    if(v.__lrOp==='inc') return _FV_REAL.increment(v.valor);
    if(v.__lrOp==='union') return _FV_REAL.arrayUnion.apply(null, v.valor);
    if(v.__lrOp==='del') return _FV_REAL.delete();
  }
  if(v && typeof v==='object' && !Array.isArray(v) && Object.getPrototypeOf(v)===Object.prototype){
    const o={}; Object.keys(v).forEach(function(k){ o[k]=_lrAReal(v[k]); }); return o;
  }
  return v;
}

// ── Utilidades ──
const _lrClon = x => x===undefined ? undefined : JSON.parse(JSON.stringify(x));
const _lrTam = x => { try{ return JSON.stringify(x).length; }catch(e){ return 0; } };
const _lrCampoFicha = c => c.replace('.', '__');           // 'cajas.local' → 'cajas__local'
function _lrLeerRuta(obj, campo){ const p=campo.split('.'); let c=obj; for(const s of p){ if(!c||typeof c!=='object') return undefined; c=c[s]; } return c; }
function _lrEscribirRuta(obj, campo, valor){ const p=campo.split('.'); let c=obj; for(let i=0;i<p.length-1;i++){ if(!c[p[i]]||typeof c[p[i]]!=='object') c[p[i]]={}; c=c[p[i]]; } c[p[p.length-1]]=valor; }
function _lrHash(s){ let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return (h>>>0).toString(36); }
function _lrClaveItem(it){ return (it && typeof it==='object' && it.id!==undefined && it.id!==null) ? 'id:'+String(it.id) : 'h:'+_lrHash(JSON.stringify(it)); }
// claves únicas dentro de una lista (dos registros iguales sin id no chocan)
function _lrClaves(arr){ const vistas={}; return (arr||[]).map(function(it){ const k=_lrClaveItem(it); vistas[k]=(vistas[k]||0)+1; return vistas[k]>1 ? k+'#'+vistas[k] : k; }); }
function _lrIgual(a,b){ return JSON.stringify(a)===JSON.stringify(b); }
function _lrNombreFicha(n){ return 'f'+String(n).padStart(4,'0'); }

// ── Estado conocido de las fichas (lo último que llegó en vivo o se leyó) ──
const _lrFichasCache = new Map();   // id → datos de la ficha
let _lrMigracionEnCurso = null;

// Arma el documento lógico a partir del principal + fichas (+ restos del formato viejo)
function _lrArmar(meta, fichasPorId){
  if(!meta) return null;
  const out={};
  Object.keys(meta).forEach(function(k){ if(k!=='_fragmentos' && k!=='_formato') out[k]=_lrClon(meta[k]); });
  const ids=meta._fragmentos||[];
  CAMPOS_HISTORIAL.forEach(function(campo){
    let lista=[];
    ids.forEach(function(id){ const f=fichasPorId.get(id); const arr=f && f[_lrCampoFicha(campo)]; if(Array.isArray(arr)) lista=lista.concat(_lrClon(arr)); });
    // Formato viejo (o una computadora sin actualizar que escribió en el principal): se suma lo que no esté ya
    const viejo=_lrLeerRuta(meta, campo);
    if(Array.isArray(viejo) && viejo.length){
      const claves=new Set(_lrClaves(lista));
      const clavesV=_lrClaves(viejo);
      viejo.forEach(function(it,i){
        if(!claves.has(clavesV[i])) lista.push(_lrClon(it));
        else { const j=_lrClaves(lista).indexOf(clavesV[i]); if(j>=0) lista[j]=_lrClon(it); } // el del principal es más nuevo
      });
    }
    // siempre presente (aunque esté vacía): el sistema espera encontrar todas sus listas
    _lrEscribirRuta(out, campo, lista);
  });
  return out;
}

// Aplica un payload de update() (con rutas "a.b" o LR_Ruta, y marcadores) sobre un objeto lógico
function _lrAplicarPayload(obj, pares){
  pares.forEach(function(par){
    const segs=par[0], v=par[1];
    let c=obj; for(let i=0;i<segs.length-1;i++){ if(!c[segs[i]]||typeof c[segs[i]]!=='object') c[segs[i]]={}; c=c[segs[i]]; }
    const k=segs[segs.length-1];
    if(v instanceof _LRMarca){
      if(v.__lrOp==='del') delete c[k];
      else if(v.__lrOp==='inc') c[k]=Math.round(((typeof c[k]==='number'?c[k]:0)+v.valor)*1e6)/1e6;
      else if(v.__lrOp==='union'){ const arr=Array.isArray(c[k])?c[k]:[]; v.valor.forEach(function(x){ if(!arr.some(function(y){ return _lrIgual(x,y); })) arr.push(_lrClon(x)); }); c[k]=arr; }
    } else c[k]=_lrClon(v);
  });
}
function _lrParesDeArgs(args){
  // update(objeto) o update(ruta, valor, ruta, valor, ...)
  if(args.length===1){ const o=args[0]; return Object.keys(o).map(function(k){ return [k.split('.'), o[k]]; }); }
  const pares=[];
  for(let i=0;i<args.length;i+=2){ const r=args[i]; pares.push([r instanceof LR_Ruta ? r.segmentos : String(r).split('.'), args[i+1]]); }
  return pares;
}
const _lrEsHistorial = segs => CAMPOS_HISTORIAL.some(function(c){ const cs=c.split('.'); return cs.every(function(s,i){ return segs[i]===s; }) || (segs.length<cs.length && segs.every(function(s,i){ return cs[i]===s; })); });

// Reparte el estado lógico nuevo en principal + fichas. Devuelve lo que hay que escribir.
// metaLeida: principal tal como está en la nube; fichas: Map id→datos (las usadas para armar)
function _lrRepartir(metaLeida, fichas, logicoNuevo){
  const ids=(metaLeida._fragmentos||[]).slice();
  const nuevasFichas=new Map(); ids.forEach(function(id){ nuevasFichas.set(id, _lrClon(fichas.get(id)||{})); });
  const fichasTocadas=new Set();
  const metaPayload={};
  // 1) Campos del principal (todo lo que no es historial): campo de primer nivel entero
  const metaNueva={};
  Object.keys(logicoNuevo).forEach(function(k){ metaNueva[k]=_lrClon(logicoNuevo[k]); });
  CAMPOS_HISTORIAL.forEach(function(campo){
    const p=campo.split('.');
    if(p.length===1) delete metaNueva[p[0]];
    else if(metaNueva[p[0]] && typeof metaNueva[p[0]]==='object'){ delete metaNueva[p[0]][p[1]]; if(!Object.keys(metaNueva[p[0]]).length) delete metaNueva[p[0]]; }
  });
  // cada campo de primer nivel del principal se escribe entero si cambió (así nunca hay rutas con punto);
  // lo que quedaba del formato viejo (listas de historial dentro del principal) se borra de ahí
  const clavesMeta=new Set(Object.keys(metaNueva).concat(Object.keys(metaLeida)));
  clavesMeta.forEach(function(k){
    if(k==='_fragmentos' || k==='_formato') return;
    const actual=metaLeida[k], deseado=metaNueva[k];
    if(deseado===undefined){ if(actual!==undefined) metaPayload[k]=LR_FV.delete(); }
    else if(!_lrIgual(actual, deseado)) metaPayload[k]=deseado;
  });
  // 2) Campos de historial: cada registro queda en la ficha donde ya estaba; los nuevos van a la abierta
  CAMPOS_HISTORIAL.forEach(function(campo){
    const cf=_lrCampoFicha(campo);
    const nueva=_lrLeerRuta(logicoNuevo, campo);
    const lista=Array.isArray(nueva)?nueva:[];
    // dónde está cada registro hoy
    const lugar=new Map();
    ids.forEach(function(id){ const arr=(fichas.get(id)||{})[cf]; if(Array.isArray(arr)) _lrClaves(arr).forEach(function(k){ if(!lugar.has(k)) lugar.set(k,id); }); });
    const porFicha=new Map(); ids.forEach(function(id){ porFicha.set(id, []); });
    const sinLugar=[];
    _lrClaves(lista).forEach(function(k,i){ const id=lugar.get(k); if(id) porFicha.get(id).push(lista[i]); else sinLugar.push(lista[i]); });
    ids.forEach(function(id){
      const ficha=nuevasFichas.get(id); const antes=ficha[cf]||[];
      const ahora=porFicha.get(id);
      if(!_lrIgual(antes, ahora)){ if(ahora.length) ficha[cf]=_lrClon(ahora); else delete ficha[cf]; fichasTocadas.add(id); }
    });
    // registros nuevos → ficha abierta (la última); si se llena, se abre otra
    sinLugar.forEach(function(it){
      let abierta=ids[ids.length-1];
      if(!abierta || _lrTam(nuevasFichas.get(abierta)) + _lrTam(it) > FICHA_TAMANIO_MAX){
        abierta=_lrNombreFicha(ids.length ? (+ids[ids.length-1].slice(1))+1 : 1);
        ids.push(abierta); nuevasFichas.set(abierta, {});
      }
      const f=nuevasFichas.get(abierta);
      f[cf]=(f[cf]||[]).concat([_lrClon(it)]);
      fichasTocadas.add(abierta);
    });
  });
  // 3) Ninguna ficha puede pasar el límite duro: se mueven sus últimos registros a una ficha nueva
  Array.from(fichasTocadas).forEach(function(id){
    let f=nuevasFichas.get(id), guard=0;
    while(_lrTam(f)>FICHA_TAMANIO_DURO && guard++<10000){
      const campoMayor=Object.keys(f).filter(function(k){ return Array.isArray(f[k]) && f[k].length; }).sort(function(a,b){ return _lrTam(f[b])-_lrTam(f[a]); })[0];
      if(!campoMayor) break;
      const it=f[campoMayor].pop();
      let destino=ids[ids.length-1];
      if(destino===id || _lrTam(nuevasFichas.get(destino))+_lrTam(it)>FICHA_TAMANIO_MAX){ destino=_lrNombreFicha((+ids[ids.length-1].slice(1))+1); ids.push(destino); nuevasFichas.set(destino,{}); }
      const d=nuevasFichas.get(destino); d[campoMayor]=(d[campoMayor]||[]).concat([it]); fichasTocadas.add(destino);
    }
  });
  if(!_lrIgual(ids, metaLeida._fragmentos||[])) metaPayload._fragmentos=ids;
  if(metaLeida._formato!==2) metaPayload._formato=2;
  return {metaPayload, fichasAEscribir:Array.from(fichasTocadas).map(function(id){ return {id, datos:nuevasFichas.get(id)}; }), ids};
}
function _lrMetaPayloadReal(p){ const o={}; Object.keys(p).forEach(function(k){ o[k]=_lrAReal(p[k]); }); return o; }

// ── Transacciones ──
const _lrRunTxReal = firestore.runTransaction.bind(firestore);
function _LRTxProxy(tx){
  this.tx=tx; this.ops=[]; this.leido=null; // {meta, fichas(Map), usadasDeCache:Set, logico}
  this.logico=null; this.tocoDoc=false;
}
_LRTxProxy.prototype.get=async function(ref){
  if(ref!==FS_DOC) return this.tx.get(ref);
  if(!this.leido){
    const dm=await this.tx.get(FS_DOC_META);
    const meta=dm.exists?dm.data():null;
    const fichas=new Map(), deCache=new Set();
    const ids=(meta&&meta._fragmentos)||[];
    for(let i=0;i<ids.length;i++){
      const id=ids[i], esAbierta=(i===ids.length-1);
      if(!esAbierta && _lrFichasCache.has(id)){ fichas.set(id, _lrFichasCache.get(id)); deCache.add(id); continue; }
      const df=await this.tx.get(FS_FICHAS.doc(id));
      const datos=df.exists?df.data():{};
      fichas.set(id, datos); _lrFichasCache.set(id, datos);
    }
    this.leido={meta, fichas, deCache};
    this.logico=meta ? _lrArmar(meta, fichas) : null;
  }
  const logico=this.logico;
  return {exists:!!logico, id:'datos', ref:FS_DOC, data:function(){ return _lrClon(logico); }, metadata:{hasPendingWrites:false, fromCache:false}};
};
_LRTxProxy.prototype.update=function(ref){
  const args=Array.prototype.slice.call(arguments,1);
  if(ref!==FS_DOC){ this.ops.push(['update', ref, args.map(_lrAReal)]); return this; }
  const pares=_lrParesDeArgs(args);
  if(!this.leido){
    // Sin leer antes: solo se permite tocar campos del principal (se manda directo)
    if(pares.some(function(p){ return _lrEsHistorial(p[0]); })) throw new Error('LR: update() del historial sin leer FS_DOC antes en la transacción');
    this.ops.push(['metaDirecto', pares]); return this;
  }
  if(!this.logico) throw new Error('No existe el documento principal (sistema/datos)');
  _lrAplicarPayload(this.logico, pares); this.tocoDoc=true; return this;
};
_LRTxProxy.prototype.set=function(ref, datos, opciones){
  if(ref!==FS_DOC){ this.ops.push(['set', ref, [_lrAReal(datos)].concat(opciones?[opciones]:[])]); return this; }
  if(!this.leido) throw new Error('LR: set() de FS_DOC sin leerlo antes en la transacción');
  if(opciones && opciones.merge){ if(!this.logico) this.logico={}; _lrAplicarPayload(this.logico, _lrParesDeArgs([datos])); }
  else this.logico=_lrClon(datos);
  this.tocoDoc=true; return this;
};
_LRTxProxy.prototype.delete=function(ref){ if(ref===FS_DOC) throw new Error('LR: no se puede borrar FS_DOC'); this.ops.push(['delete', ref, []]); return this; };
_LRTxProxy.prototype._escribir=async function(){
  const tx=this.tx;
  let escrituraDoc=null;
  if(this.tocoDoc){
    const metaLeida=this.leido.meta || {};
    const rep=_lrRepartir(metaLeida, this.leido.fichas, this.logico||{});
    // fichas viejas que se van a escribir y se habían tomado de lo recibido en vivo: releer y comprobar
    for(const f of rep.fichasAEscribir){
      if(this.leido.deCache.has(f.id)){
        const df=await tx.get(FS_FICHAS.doc(f.id));
        const real=df.exists?df.data():{};
        if(!_lrIgual(real, this.leido.fichas.get(f.id))){
          _lrFichasCache.set(f.id, real);
          const e=new Error('LR: una ficha cambió en la nube mientras se preparaba el guardado'); e.code='lr-ficha-cambio'; throw e;
        }
      }
    }
    escrituraDoc=rep;
  }
  // recién ahora, todas las escrituras (Firebase exige leer todo antes de escribir)
  this.ops.forEach(function(op){
    if(op[0]==='metaDirecto'){ const o={}; op[1].forEach(function(p){ o[p[0].join('.')]=_lrAReal(p[1]); }); tx.update(FS_DOC_META, o); }
    else tx[op[0]].apply(tx, [op[1]].concat(op[2]));
  });
  if(escrituraDoc){
    escrituraDoc.fichasAEscribir.forEach(function(f){ tx.set(FS_FICHAS.doc(f.id), f.datos); });
    const mp=_lrMetaPayloadReal(escrituraDoc.metaPayload);
    if(Object.keys(mp).length){
      if(this.leido.meta) tx.update(FS_DOC_META, mp);
      else { const sinDel={}; Object.keys(mp).forEach(function(k){ if(!(escrituraDoc.metaPayload[k] instanceof _LRMarca)) sinDel[k]=mp[k]; }); tx.set(FS_DOC_META, sinDel); }
    }
    this.escritas=escrituraDoc.fichasAEscribir;
  }
};
async function _lrRunTransaction(fn){
  if(_lrMigracionEnCurso) { try{ await _lrMigracionEnCurso; }catch(e){} }
  for(let intento=0; intento<4; intento++){
    let proxyFinal=null;
    try{
      const res=await _lrRunTxReal(async function(tx){
        const proxy=new _LRTxProxy(tx);
        const r=await fn(proxy);
        await proxy._escribir();
        proxyFinal=proxy;
        return r;
      });
      // lo que se escribió ya es lo último conocido de esas fichas
      if(proxyFinal && proxyFinal.escritas) proxyFinal.escritas.forEach(function(f){ _lrFichasCache.set(f.id, _lrClon(f.datos)); });
      return res;
    }catch(e){
      if(e && e.code==='lr-ficha-cambio' && intento<3) continue;
      throw e;
    }
  }
}
firestore.runTransaction = _lrRunTransaction;

// ── Lectura fuera de transacciones ──
async function _lrLeerTodo(opciones){
  const dm=await FS_DOC_META.get(opciones);
  if(!dm.exists) return null;
  const meta=dm.data();
  const ids=meta._fragmentos||[];
  const fichas=new Map();
  const docs=await Promise.all(ids.map(function(id){ return FS_FICHAS.doc(id).get(opciones); }));
  docs.forEach(function(d,i){ const datos=d.exists?d.data():{}; fichas.set(ids[i], datos); _lrFichasCache.set(ids[i], datos); });
  return {meta, fichas};
}

// ── Pase del formato viejo (todo en sistema/datos) al nuevo, una sola vez ──
function _lrHaceFaltaMigrar(meta){
  if(!meta) return false;
  return CAMPOS_HISTORIAL.some(function(c){ const v=_lrLeerRuta(meta,c); return Array.isArray(v) && v.length; });
}
async function _lrMigrarSiHaceFalta(meta){
  if(!_lrHaceFaltaMigrar(meta)) return false;
  if(_lrMigracionEnCurso) return _lrMigracionEnCurso;
  _lrMigracionEnCurso=(async function(){
    // 1) copia completa de respaldo (solo la primera vez)
    try{
      const r=await FS_RESPALDO_PREVIO.get();
      if(!r.exists && meta._formato!==2){
        await FS_RESPALDO_PREVIO.set({copiaDe:'sistema/datos', fecha:new Date().toISOString(), datosJSON: JSON.stringify(meta)});
      }
    }catch(e){ console.warn('No se pudo guardar el respaldo previo a dividir los datos:', e); throw e; }
    // 2) mover el historial a fichas, en una sola transacción
    await _lrRunTxReal(async function(tx){
      const proxy=new _LRTxProxy(tx);
      const d=await proxy.get(FS_DOC);
      if(!d.exists) return;
      if(!_lrHaceFaltaMigrar(proxy.leido.meta)) return;   // otra computadora ya lo hizo
      proxy.tocoDoc=true;                                   // repartir todo tal cual está
      await proxy._escribir();
    });
    console.log('✅ Datos de la nube pasados al formato dividido en fichas.');
    return true;
  })();
  try{ return await _lrMigracionEnCurso; } finally { _lrMigracionEnCurso=null; }
}

// ── El documento lógico ──
const FS_DOC = {
  id:'datos', path:'sistema/datos (lógico)',
  get: async function(opciones){
    let todo=await _lrLeerTodo(opciones);
    if(todo && _lrHaceFaltaMigrar(todo.meta)){ try{ await _lrMigrarSiHaceFalta(todo.meta); todo=await _lrLeerTodo(opciones); }catch(e){ console.warn('No se pudo dividir los datos todavía (se reintenta en la próxima carga):', e); } }
    const logico=todo ? _lrArmar(todo.meta, todo.fichas) : null;
    return {exists:!!logico, id:'datos', ref:FS_DOC, data:function(){ return _lrClon(logico); }, metadata:{hasPendingWrites:false, fromCache:false}};
  },
  update: function(){
    const args=Array.prototype.slice.call(arguments);
    return firestore.runTransaction(async function(tx){ await tx.get(FS_DOC); tx.update.apply(tx, [FS_DOC].concat(args)); });
  },
  set: function(datos, opciones){
    return firestore.runTransaction(async function(tx){ await tx.get(FS_DOC); tx.set(FS_DOC, datos, opciones); });
  },
  onSnapshot: function(alCambiar, alError){
    let meta=null, metaLlego=false, cancelado=false;
    const subs=new Map(); const llegaron=new Set();
    const emitir=function(){
      if(cancelado || !metaLlego) return;
      if(!meta){ alCambiar({exists:false, id:'datos', data:function(){ return undefined; }, metadata:{}}); return; }
      const ids=meta._fragmentos||[];
      if(!ids.every(function(id){ return llegaron.has(id); })) return; // esperar a que lleguen todas
      const logico=_lrArmar(meta, _lrFichasCache);
      alCambiar({exists:true, id:'datos', ref:FS_DOC, data:function(){ return _lrClon(logico); }, metadata:{hasPendingWrites:false}});
    };
    const unsubMeta=FS_DOC_META.onSnapshot(function(d){
      // v171: "no existe" sacado de la memoria del navegador (sin haber hablado con la nube) no cuenta
      if(!d.exists && d.metadata && d.metadata.fromCache) return;
      meta=d.exists?d.data():null; metaLlego=true;
      if(meta && _lrHaceFaltaMigrar(meta) && !_lrMigracionEnCurso){
        _lrMigrarSiHaceFalta(meta).catch(function(e){ console.warn('No se pudo dividir los datos todavía:', e); });
      }
      const ids=(meta&&meta._fragmentos)||[];
      ids.forEach(function(id){
        if(subs.has(id)) return;
        subs.set(id, FS_FICHAS.doc(id).onSnapshot(function(df){
          _lrFichasCache.set(id, df.exists?df.data():{}); llegaron.add(id); emitir();
        }, function(e){ if(alError) alError(e); }));
      });
      emitir();
    }, function(e){ if(alError) alError(e); });
    return function(){ cancelado=true; unsubMeta(); subs.forEach(function(u){ u(); }); };
  }
};
