// LR Descartables — conexión con Firebase
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).

const firebaseConfig = {
  apiKey: "AIzaSyC2CuUVBbq2wBa8TZkUmAw0E3N5dygv9v0",
  authDomain: "descartableslr-a614f.firebaseapp.com",
  projectId: "descartableslr-a614f",
  storageBucket: "descartableslr-a614f.firebasestorage.app",
  messagingSenderId: "697840095311",
  appId: "1:697840095311:web:77cbae8472ec2d8736da3a"
};
firebase.initializeApp(firebaseConfig);
const firestore = firebase.firestore();
// v163 — El documento de Firebase real ahora es solo el "principal". FS_DOC (el documento lógico
// completo, principal + fichas de historial) se arma en js/00b-almacenamiento-nube.js.
const FS_DOC_META = firestore.collection('sistema').doc('datos');
// Documento SEPARADO y chico, dedicado únicamente al estado compartido de Caja Local (abierta/cerrada + cajaId) (historial no publicado: 00-firebase.md)
const FS_CAJA_LOCAL_ESTADO = firestore.collection('sistema').doc('cajaLocalEstado');
// Etapa 1 de la migración gradual de Ventas a colecciones reales de Firestore (arquitectura de persistencia segura para uso simultáneo desde varias comp… (historial no publicado: 00-firebase.md)
const FS_CONTADOR_VENTA = firestore.collection('sistema').doc('contadorVenta');
// Protección de idempotencia: un documento por cada intento de crear una venta (id = el propio identificador del intento) (historial no publicado: 00-firebase.md)
const FS_INTENTOS_VENTA = firestore.collection('intentosVentaSeguros');
// Mismo mecanismo que FS_CONTADOR_VENTA, pero para las filas auxiliares que una venta nueva puede generar (deuda de Cta (historial no publicado: 00-firebase.md)
const FS_CONTADORES_AUX = firestore.collection('sistema').doc('contadoresAuxiliares');
// Paso 6: listasPrecios pasa a tener su propio documento chico, separado de sistema/datos, con el mismo criterio ya probado en FS_CAJA_LOCAL_ESTADO — as… (historial no publicado: 00-firebase.md)
const FS_LISTAS_PRECIOS = firestore.collection('sistema').doc('listasPrecios');
// Respaldo de UNA SOLA VEZ, escrito el día de la migración, con cómo
// estaban las listas de precios justo antes de pasarlas a su documento
// propio — independiente de la memoria de cualquier pestaña, para poder
// recuperarlas desde Firebase si algo saliera mal en la migración.
const FS_LISTAS_PRECIOS_BACKUP_PREMIGRACION = firestore.collection('sistema').doc('listasPreciosBackupPreMigracion');
const FS_VENTAS_NUEVAS = firestore.collection('ventasNuevas');
// Remitos en tiempo real (mismo criterio que ventasNuevas arriba)… (historial no publicado: 00-firebase.md)
const FS_REMITOS_NUEVOS = firestore.collection('remitosNuevos');
// Saldo a favor del cliente, FUERA de sistema/datos (historial no publicado: 00-firebase.md)
const FS_SALDOS_FAVOR_MOV = firestore.collection('saldosFavorMov');
const FS_SALDOS_FAVOR_CLI = firestore.collection('saldosFavorClientes');

