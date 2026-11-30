// Autenticación con Supabase Auth. El rol y el estado activo se leen de public.perfiles.
import { createContext, useContext, useState, useCallback, useEffect, useRef, createElement } from 'react';
import { supabase } from './supabase.js';

// Claves locales heredadas del MVP: se purgan siempre para no arrastrar datos de otra sesión.
const CLAVES_LOCALES_RESIDUALES = ['pas.sesion.v1', 'pas.usuarios.v1'];

export const MSG_LOGIN_ERROR = 'Email o contraseña incorrectos.';
export const MSG_RECUPERACION = 'Si el correo está registrado, recibirás un enlace temporal para restablecer tu contraseña.';

function limpiarLocal() {
  for (const k of CLAVES_LOCALES_RESIDUALES) {
    try { sessionStorage.removeItem(k); } catch { /* ignora */ }
    try { localStorage.removeItem(k); } catch { /* ignora */ }
  }
}

async function revocarSesion() {
  try {
    await supabase.auth.signOut({ scope: 'global' });
  } catch {
    // Sin red u otro fallo: al menos cierra la sesión local.
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignora */ }
  }
  limpiarLocal();
}

// Devuelve la sesión de la app o null si no hay perfil o está inactivo. Lanza si la consulta falla (red/servidor).
async function cargarPerfil(user) {
  const { data, error } = await supabase.from('perfiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  if (!data || data.activo !== true) return null;
  return { id: user.id, nombre: data.nombre ?? user.email, correo: user.email, rol: data.rol };
}

// Enlaces de recuperación vencidos/inválidos llegan con error_code en query o hash.
function enlaceConError() {
  const crudo = `${window.location.search}&${window.location.hash}`;
  return /error_code=|error=access_denied/.test(crudo);
}

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [recuperando, setRecuperando] = useState(false);
  const recuperandoRef = useRef(false);

  const marcarRecuperando = useCallback((v) => {
    recuperandoRef.current = v;
    setRecuperando(v);
  }, []);

  useEffect(() => {
    let vivo = true;

    if (enlaceConError()) {
      window.history.replaceState(null, '', window.location.pathname);
      window.location.hash = '#/restablecer?enlace=invalido';
    }

    const sincronizar = async (session) => {
      if (!session?.user) {
        limpiarLocal();
        if (vivo) setUsuario(null);
        return;
      }
      let ses;
      try {
        ses = await cargarPerfil(session.user);
      } catch {
        return; // fallo de red/servidor: no se cierra la sesión por un error transitorio
      }
      if (!vivo || recuperandoRef.current) return; // sesión de recuperación: no abre el dashboard
      if (!ses) {
        await revocarSesion(); // sin perfil o inactivo
        if (vivo) setUsuario(null);
        return;
      }
      setUsuario(ses);
    };

    const { data } = supabase.auth.onAuthStateChange((evento, session) => {
      if (evento === 'PASSWORD_RECOVERY') {
        marcarRecuperando(true);
        setUsuario(null);
        setCargando(false);
        window.location.hash = '#/restablecer';
        return;
      }
      if (evento === 'SIGNED_OUT') marcarRecuperando(false);
      // No se hacen llamadas a Supabase dentro del callback: se difieren para evitar bloqueos.
      setTimeout(async () => {
        await sincronizar(session);
        if (vivo) setCargando(false);
      }, 0);
    });

    // Revalida el perfil cada 5 min y al volver a la pestaña: un usuario desactivado pierde acceso
    // sin esperar a que expire su token.
    const revalidar = async () => {
      if (recuperandoRef.current) return;
      const { data: s } = await supabase.auth.getSession();
      if (s?.session) await sincronizar(s.session);
    };
    const intervalo = setInterval(revalidar, 5 * 60 * 1000);
    window.addEventListener('focus', revalidar);

    return () => {
      vivo = false;
      clearInterval(intervalo);
      window.removeEventListener('focus', revalidar);
      data.subscription.unsubscribe();
    };
  }, [marcarRecuperando]);

  const iniciarSesion = useCallback(async (correo, clave) => {
    const generico = { ok: false, error: MSG_LOGIN_ERROR };
    try {
      limpiarLocal();
      const { data, error } = await supabase.auth.signInWithPassword({ email: String(correo).trim(), password: clave });
      if (error || !data?.user) return generico;
      const ses = await cargarPerfil(data.user);
      if (!ses) {
        await revocarSesion();
        return generico;
      }
      setUsuario(ses);
      return { ok: true };
    } catch {
      await revocarSesion(); // p. ej. falló la consulta del perfil tras abrir sesión
      return generico;
    }
  }, []);

  const cerrarSesion = useCallback(async () => {
    await revocarSesion();
    marcarRecuperando(false);
    setUsuario(null);
  }, [marcarRecuperando]);

  // Siempre responde igual, exista o no el correo.
  const solicitarRecuperacion = useCallback(async (correo) => {
    try {
      await supabase.auth.resetPasswordForEmail(String(correo).trim(), {
        redirectTo: `${window.location.origin}${window.location.pathname}`,
      });
    } catch { /* ignora: no se revela nada */ }
    return { ok: true, mensaje: MSG_RECUPERACION };
  }, []);

  const restablecerClave = useCallback(async (password) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      const vencido = error.status === 401 || error.status === 403 || /session|expired|jwt|token/i.test(error.message);
      return { ok: false, vencido, error: 'No se pudo actualizar la contraseña. Verifica que cumpla los requisitos e inténtalo de nuevo.' };
    }
    await revocarSesion(); // obliga a iniciar sesión con la nueva contraseña
    marcarRecuperando(false);
    setUsuario(null);
    return { ok: true };
  }, [marcarRecuperando]);

  return createElement(
    AuthCtx.Provider,
    { value: { usuario, cargando, recuperando, iniciarSesion, cerrarSesion, solicitarRecuperacion, restablecerClave } },
    children
  );
}

export const useAuth = () => useContext(AuthCtx);

export const ETIQUETA_ROL = { admin: 'Administrador', operador: 'Operador de Monitoreo' };
