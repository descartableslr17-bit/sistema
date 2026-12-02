// LR Descartables — inicio de sesión en la nube (v170)
// Parte del sistema: se carga desde index.html en orden (ver la lista de <script> al final de index.html).
//
// Antes de conectarse a los datos, cada dispositivo inicia sesión con el usuario de Firebase
// (mail + contraseña, uno solo compartido). La sesión queda guardada en el dispositivo.
// Cuando las reglas de Firestore exigen sesión (paso final de seguridad), sin esto la nube
// no entrega ni acepta nada. Después de entrar se elige Local / Administrativo como siempre.

const auth = firebase.auth();
let _sesionLista = null;

function esperarSesion(){
  if(_sesionLista) return _sesionLista;
  _sesionLista = new Promise(function(resolver){
    let resuelto=false;
    auth.onAuthStateChanged(function(usuario){
      if(usuario){
        const ov=document.getElementById('sesion-nube'); if(ov) ov.remove();
        if(!resuelto){ resuelto=true; resolver(usuario); }
      } else if(!resuelto){
        mostrarIngresoNube();
      } else {
        // se cerró la sesión con el sistema abierto: se recarga para volver a pedirla
        location.reload();
      }
    });
  });
  return _sesionLista;
}

function mostrarIngresoNube(){
  if(document.getElementById('sesion-nube')) return;
  const ov=document.createElement('div'); ov.id='sesion-nube';
  ov.style.cssText='position:fixed;inset:0;z-index:100000;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto';
  ov.innerHTML=`<form id="sesion-form" style="width:100%;max-width:360px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-xl);padding:28px 22px" onsubmit="event.preventDefault();entrarNube()">
      <div style="text-align:center;margin-bottom:22px">
        <div style="font-size:44px;font-weight:800;line-height:1">LR</div>
        <div style="font-size:13px;font-weight:600;letter-spacing:3px;color:var(--text3);margin-top:4px">DESCARTABLES</div>
      </div>
      <label style="font-size:12px;color:var(--text2);font-weight:600">Correo</label>
      <input type="email" id="sesion-mail" autocomplete="username" required style="width:100%;margin:6px 0 14px;padding:11px;font-size:16px">
      <label style="font-size:12px;color:var(--text2);font-weight:600">Contraseña</label>
      <input type="password" id="sesion-pass" autocomplete="current-password" required style="width:100%;margin:6px 0 8px;padding:11px;font-size:16px">
      <div id="sesion-error" style="display:none;color:var(--red-text);font-size:13px;margin:6px 0"></div>
      <button type="submit" id="sesion-btn" class="btn btn-primary" style="width:100%;justify-content:center;padding:13px;font-size:15px;margin-top:10px">Entrar</button>
      <div style="font-size:11px;color:var(--text3);text-align:center;margin-top:14px">La sesión queda guardada en este dispositivo.</div>
    </form>`;
  document.body.appendChild(ov);
  setTimeout(function(){ const m=document.getElementById('sesion-mail'); if(m) m.focus(); }, 50);
}

async function entrarNube(){
  const mail=(document.getElementById('sesion-mail').value||'').trim();
  const pass=document.getElementById('sesion-pass').value||'';
  const err=document.getElementById('sesion-error'); const btn=document.getElementById('sesion-btn');
  err.style.display='none'; btn.disabled=true; btn.textContent='Entrando...';
  try{
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    await auth.signInWithEmailAndPassword(mail, pass);
  }catch(e){
    const c=e&&e.code||'';
    const msg = /wrong-password|invalid-credential|invalid-login|user-not-found|invalid-email/.test(c) ? 'El correo o la contraseña no son correctos.'
      : /too-many-requests/.test(c) ? 'Demasiados intentos. Esperá unos minutos y probá de nuevo.'
      : /network/.test(c) ? 'No hay conexión a internet.'
      : /operation-not-allowed/.test(c) ? 'Falta activar "Correo electrónico/contraseña" en Firebase (Authentication → Método de acceso).'
      : 'No se pudo entrar ('+(c||e.message)+').';
    err.textContent=msg; err.style.display='block';
    btn.disabled=false; btn.textContent='Entrar';
  }
}

function cerrarSesionNube(){
  if(!confirm('¿Cerrar la sesión en este dispositivo? Para volver a entrar vas a necesitar el correo y la contraseña.')) return;
  auth.signOut();
}

// Para que el celular ofrezca instalarlo como app (solo cuando está publicado en una dirección web)
if('serviceWorker' in navigator && /^https?:/.test(location.protocol)){
  window.addEventListener('load', function(){ navigator.serviceWorker.register('sw.js').catch(function(e){ console.warn('No se pudo registrar sw.js', e); }); });
}
