/**
 * LR Descartables — "Clientes (sistema)"
 *
 * Trae de la nube del sistema lo que debe cada cliente y lo escribe en la
 * hoja "Clientes (sistema)" de esta planilla. SOLO LEE el sistema: nunca
 * escribe ni borra nada allá.
 *
 * Cálculo: el mismo que usa el sistema en Clientes (listaDeudasPendientesReales):
 *   - cada venta "pendiente" con cliente: total − pagos vinculados a esa venta
 *   - cada deuda cargada a mano (sin venta, no anulada): monto − sus pagos
 *
 * Instalación (una sola vez): ver instrucciones en el chat.
 *   1) Pegar este archivo como un archivo NUEVO en Extensiones → Apps Script.
 *   2) Elegir la función lrClientes_instalar y tocar ▶ Ejecutar.
 *   3) Volver a la planilla → menú "Clientes del sistema" → "Configurar usuario".
 */

var LRC_API_KEY = 'AIzaSyC2CuUVBbq2wBa8TZkUmAw0E3N5dygv9v0';
var LRC_PROYECTO = 'descartableslr-a614f';
var LRC_HOJA = 'Clientes (sistema)';
var LRC_BASE = 'https://firestore.googleapis.com/v1/projects/' + LRC_PROYECTO + '/databases/(default)/documents';

/* ───────────────────────── Instalación y menú ───────────────────────── */

// Se ejecuta UNA vez desde el editor. Crea el menú (sin pisar el de otros
// archivos) y la actualización automática cada hora.
function lrClientes_instalar() {
  var ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'lrClientes_menu' || f === 'lrClientes_actualizar') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('lrClientes_menu').forSpreadsheet(ss).onOpen().create();
  ScriptApp.newTrigger('lrClientes_actualizar').timeBased().everyHours(1).create();
  Logger.log('Listo. Volvé a la planilla, recargala y usá el menú "Clientes del sistema".');
}

function lrClientes_menu() {
  SpreadsheetApp.getUi().createMenu('Clientes del sistema')
    .addItem('Actualizar ahora', 'lrClientes_actualizarDesdeMenu')
    .addItem('Configurar usuario', 'lrClientes_configurar')
    .addToUi();
}

function lrClientes_configurar() {
  var ui = SpreadsheetApp.getUi();
  var r1 = ui.prompt('Usuario del sistema', 'Escribí el email con el que entrás al sistema:', ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  var r2 = ui.prompt('Contraseña del sistema', 'Escribí la contraseña (queda guardada solo para tu usuario de Google):', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  var props = PropertiesService.getUserProperties();
  props.setProperty('LRC_EMAIL', r1.getResponseText().trim());
  props.setProperty('LRC_CLAVE', r2.getResponseText());
  try {
    lrClientes_actualizar();
    ui.alert('¡Listo! Se actualizó la hoja "' + LRC_HOJA + '". De ahora en más se actualiza sola cada hora.');
  } catch (e) {
    ui.alert('No se pudo actualizar: ' + e.message);
  }
}

function lrClientes_actualizarDesdeMenu() {
  try {
    lrClientes_actualizar();
    SpreadsheetApp.getActive().toast('Clientes actualizados', 'Sistema LR', 4);
  } catch (e) {
    SpreadsheetApp.getUi().alert('No se pudo actualizar: ' + e.message);
  }
}

/* ───────────────────────── Lectura del sistema ───────────────────────── */

function lrc_token_() {
  var props = PropertiesService.getUserProperties();
  var email = props.getProperty('LRC_EMAIL'), clave = props.getProperty('LRC_CLAVE');
  if (!email || !clave) throw new Error('Falta configurar el usuario (menú Clientes del sistema → Configurar usuario).');
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + LRC_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ email: email, password: clave, returnSecureToken: true })
  });
  if (r.getResponseCode() !== 200) throw new Error('El usuario o la contraseña del sistema no son correctos.');
  return JSON.parse(r.getContentText()).idToken;
}

function lrc_get_(token, ruta) {
  var r = UrlFetchApp.fetch(LRC_BASE + '/' + ruta, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error('La nube respondió ' + r.getResponseCode() + ' al leer ' + ruta);
  return lrc_doc_(JSON.parse(r.getContentText()));
}

function lrc_ventasPendientes_(token) {
  var r = UrlFetchApp.fetch(LRC_BASE + ':runQuery', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'ventasNuevas' }],
      where: { fieldFilter: { field: { fieldPath: 'estado' }, op: 'EQUAL', value: { stringValue: 'pendiente' } } }
    } })
  });
  if (r.getResponseCode() !== 200) throw new Error('La nube respondió ' + r.getResponseCode() + ' al leer las ventas');
  return JSON.parse(r.getContentText()).filter(function (x) { return x.document; }).map(function (x) { return lrc_doc_(x.document); });
}

function lrc_val_(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; for (var k in f) o[k] = lrc_val_(f[k]); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(lrc_val_);
  return null;
}
function lrc_doc_(d) { var o = {}, f = d.fields || {}; for (var k in f) o[k] = lrc_val_(f[k]); return o; }

// Junta el documento lógico: sistema/datos + sus fichas de historial.
function lrc_leerTodo_() {
  var token = lrc_token_();
  var meta = lrc_get_(token, 'sistema/datos');
  if (!meta || !Array.isArray(meta.clientes) || !meta.clientes.length) throw new Error('La nube no devolvió clientes; no se toca la hoja.');
  var datos = { clientes: meta.clientes, ventas: [], cuentaCorriente: [], pagosCC: [] };
  (meta._fragmentos || []).forEach(function (id) {
    var f = lrc_get_(token, 'datosHistorial/' + id) || {};
    ['ventas', 'cuentaCorriente', 'pagosCC'].forEach(function (k) { if (Array.isArray(f[k])) datos[k] = datos[k].concat(f[k]); });
  });
  var nuevas = lrc_ventasPendientes_(token), ids = {};
  nuevas.forEach(function (v) { ids[v.id] = true; });
  // Las ventas nuevas mandan; las del historial con el mismo número se ignoran.
  datos.ventas = datos.ventas.filter(function (v) { return v && !ids[v.id]; }).concat(nuevas);
  return datos;
}

/* ───────────────────────── Cálculo (igual que el sistema) ───────────────────────── */

function lrc_calcular_(datos) {
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var cc = datos.cuentaCorriente || [], pagos = datos.pagosCC || [];
  var items = [];
  (datos.ventas || []).filter(function (v) { return v && v.estado === 'pendiente' && v.clienteId && !v.anulada; }).forEach(function (v) {
    var d = cc.filter(function (x) { return x.ventaId === v.id; })[0];
    var pagado = pagos.filter(function (p) { return p.ventaId === v.id || (d && p.deudaId === d.id); }).reduce(function (a, p) { return a + (p.monto || 0); }, 0);
    var falta = Math.max(0, r2(v.total - pagado));
    if (falta > 0) items.push({ clienteId: v.clienteId, fecha: v.fecha || '', concepto: 'Venta #' + v.id + (v.canal === 'envios' ? ' (envío)' : ''), total: v.total, pagado: r2(pagado), falta: falta });
  });
  cc.filter(function (d) { return !d.ventaId && !d.anulada; }).forEach(function (d) {
    var pagado = pagos.filter(function (p) { return p.deudaId === d.id; }).reduce(function (a, p) { return a + (p.monto || 0); }, 0);
    var falta = Math.max(0, r2(d.monto - pagado));
    if (falta > 0) items.push({ clienteId: d.clienteId, fecha: d.fecha || '', concepto: d.obs || d.concepto || 'Deuda cargada a mano', total: d.monto, pagado: r2(pagado), falta: falta });
  });
  var porCliente = {};
  (datos.clientes || []).forEach(function (c) { porCliente[c.id] = { nombre: c.nombre, tel: c.tel || '', debe: 0, cant: 0, masVieja: '', ultimoPago: '' }; });
  items.forEach(function (it) {
    var c = porCliente[it.clienteId] || (porCliente[it.clienteId] = { nombre: 'Cliente #' + it.clienteId, tel: '', debe: 0, cant: 0, masVieja: '', ultimoPago: '' });
    c.debe = r2(c.debe + it.falta); c.cant++;
    if (it.fecha && (!c.masVieja || it.fecha < c.masVieja)) c.masVieja = it.fecha;
    it.nombre = c.nombre;
  });
  pagos.forEach(function (p) { var c = porCliente[p.clienteId]; if (c && p.fecha && p.fecha > c.ultimoPago) c.ultimoPago = p.fecha; });
  var clientes = Object.keys(porCliente).map(function (k) { return porCliente[k]; }).filter(function (c) { return c.debe > 0; })
    .sort(function (a, b) { return b.debe - a.debe; });
  items.sort(function (a, b) { return a.nombre.localeCompare(b.nombre) || a.fecha.localeCompare(b.fecha); });
  return { clientes: clientes, items: items, total: r2(clientes.reduce(function (a, c) { return a + c.debe; }, 0)) };
}

/* ───────────────────────── Escritura en la hoja ───────────────────────── */

function lrClientes_actualizar() {
  var res = lrc_calcular_(lrc_leerTodo_());
  var ss = SpreadsheetApp.getActive();
  var h = ss.getSheetByName(LRC_HOJA) || ss.insertSheet(LRC_HOJA);
  var fecha = function (s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); };
  var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var dias = function (s) { if (!s) return ''; return Math.round((hoy - fecha(s)) / 86400000); };

  h.clear();
  h.setHiddenGridlines(true);
  h.getRange('A1').setValue('Clientes del sistema · lo que debe cada uno').setFontSize(16).setFontWeight('bold');
  h.getRange('A2').setValue('Se actualiza sola cada hora desde el sistema (o menú Clientes del sistema → Actualizar ahora). No escribas acá: se borra y se vuelve a llenar. Última vez: ' +
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')).setFontColor('#666666');
  h.getRange('A3').setValue('Te deben en total:').setFontWeight('bold');
  h.getRange('B3').setValue(res.total).setNumberFormat('$ #,##0').setFontWeight('bold').setFontSize(13);

  // Tabla 1: saldo por cliente
  var t1 = [['Cliente', 'Debe', 'Ventas / deudas sin pagar', 'Más vieja sin pagar', 'Días', 'Último pago', 'Teléfono']];
  res.clientes.forEach(function (c) { t1.push([c.nombre, c.debe, c.cant, fecha(c.masVieja), dias(c.masVieja), fecha(c.ultimoPago), c.tel]); });
  h.getRange(5, 1, t1.length, 7).setValues(t1);
  h.getRange(5, 1, 1, 7).setFontWeight('bold').setBackground('#1f1f1f').setFontColor('#ffffff');
  if (t1.length > 1) {
    h.getRange(6, 2, t1.length - 1, 1).setNumberFormat('$ #,##0');
    h.getRange(6, 4, t1.length - 1, 1).setNumberFormat('dd/MM/yyyy');
    h.getRange(6, 6, t1.length - 1, 1).setNumberFormat('dd/MM/yyyy');
  }

  // Tabla 2: detalle (columna I en adelante)
  var t2 = [['Cliente', 'Fecha', 'Qué es', 'Total', 'Pagado', 'Falta']];
  res.items.forEach(function (it) { t2.push([it.nombre, fecha(it.fecha), it.concepto, it.total, it.pagado, it.falta]); });
  h.getRange(4, 9).setValue('DETALLE · cada venta o deuda sin pagar').setFontWeight('bold');
  h.getRange(5, 9, t2.length, 6).setValues(t2);
  h.getRange(5, 9, 1, 6).setFontWeight('bold').setBackground('#1f1f1f').setFontColor('#ffffff');
  if (t2.length > 1) {
    h.getRange(6, 10, t2.length - 1, 1).setNumberFormat('dd/MM/yyyy');
    h.getRange(6, 12, t2.length - 1, 3).setNumberFormat('$ #,##0');
  }
  h.setFrozenRows(5);
  h.autoResizeColumns(1, 14);
}
