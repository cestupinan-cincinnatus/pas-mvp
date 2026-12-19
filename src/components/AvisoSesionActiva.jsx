import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';

export default function AvisoSesionActiva() {
  const { usuario, requiereConfirmacion, confirmarContinuidad, cerrarSesion } = useAuth();
  const nav = useNavigate();

  if (!usuario || !requiereConfirmacion) return null;

  const continuar = async () => {
    confirmarContinuidad();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      await supabase.auth.refreshSession();
    } catch {
      // Sin red o fallo transitorio: no corta la sesión ni limpia colas.
    }
  };

  const salir = async () => {
    await cerrarSesion();
    nav('/login', { replace: true });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-confirmar-sesion-global"
      className="fixed inset-0 z-[1400] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl bg-humo p-5 text-pizarra shadow-2xl">
        <h2 id="titulo-confirmar-sesion-global" className="text-lg font-black">
          Confirmar sesión activa
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          Se detectó inactividad en el equipo. Confirma para continuar trabajando como{' '}
          <b>{usuario?.nombre}</b>. Tus reportes y expedientes pendientes en cola se conservan
          intactos, tengas o no señal.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={salir}
            className="min-h-[40px] rounded-xl bg-slate-200 px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-pizarra active:scale-[0.98]"
          >
            Cerrar sesión
          </button>
          <button
            type="button"
            onClick={continuar}
            className="btn-primario !min-h-[40px] !px-4 !text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cian active:scale-[0.98]"
          >
            Continuar sesión
          </button>
        </div>
      </div>
    </div>
  );
}
