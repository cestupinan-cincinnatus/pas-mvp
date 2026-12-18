import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// origen: 'pre_alerta' | 'reporte'
// tipo: 'foto' | 'video' | null (auto)
export default function ModalEvidencia({
  titulo,
  id,
  origen = 'pre_alerta',
  tipo = null,
  onCerrar,
}) {
  const [estado, setEstado] = useState({ cargando: true, url: null, tipo: null, error: null });

  useEffect(() => {
    let url = null;
    let cancelado = false;
    (async () => {
      setEstado({ cargando: true, url: null, tipo: null, error: null });
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) throw new Error('Sin sesión activa.');

        const params = new URLSearchParams({ id: String(id) });
        if (tipo) params.set('tipo', tipo);

        const endpoint =
          origen === 'reporte'
            ? `/api/telegram/evidencia-reporte?${params.toString()}`
            : origen === 'pre_amenaza'
              ? `/api/telegram/evidencia-amenaza?${params.toString()}`
              : `/api/telegram/evidencia?${params.toString()}`;

        const res = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const j = await res.json().catch(() => null);
          throw new Error(j?.error || `Error ${res.status}`);
        }
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        if (!cancelado) {
          setEstado({
            cargando: false,
            url,
            tipo: blob.type.startsWith('video/') ? 'video' : 'foto',
            error: null,
          });
        }
      } catch (err) {
        if (!cancelado) {
          setEstado({
            cargando: false,
            url: null,
            tipo: null,
            error: err?.message || 'No se pudo cargar la evidencia.',
          });
        }
      }
    })();
    return () => {
      cancelado = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, origen, tipo]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCerrar]);

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/80 p-3 sm:p-4"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-black text-pizarra">{titulo}</h3>
          <button
            type="button"
            onClick={onCerrar}
            className="min-h-[36px] rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
          >
            Cerrar ✕
          </button>
        </div>
        <div className="flex min-h-[220px] items-center justify-center rounded-xl bg-slate-100 p-2">
          {estado.cargando && <p className="text-sm font-bold text-slate-600">Cargando evidencia…</p>}
          {estado.error && <p className="p-4 text-sm font-bold text-red-700">{estado.error}</p>}
          {estado.url && estado.tipo === 'foto' && (
            <img
              src={estado.url}
              alt="Evidencia"
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          )}
          {estado.url && estado.tipo === 'video' && (
            <video
              src={estado.url}
              controls
              playsInline
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
          )}
        </div>
      </div>
    </div>
  );
}
