import { useCallback, useEffect, useMemo, useState } from 'react';
import { ETIQUETA_ROL } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';
import {
  aprobarEdicion,
  etiquetaReporte,
  rechazarEdicion,
  useReportes,
} from '../lib/reportes.js';

const API = '/api/admin/usuarios';
const FORM_VACIO = { nombre: '', correo: '', clave: '', rol: 'operador' };

async function llamarApi(metodo, cuerpo) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
  let res;
  try {
    res = await fetch(API, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'Tu sesión expiró. Vuelve a iniciar sesión.'
        : json.error || 'No se pudo completar la operación.'
    );
  }
  return json;
}

export default function PanelAdmin({ abierto, onCerrar, umbral, setUmbral }) {
  const reportes = useReportes();
  const [usuarios, setUsuarios] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [nuevo, setNuevo] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [procesandoId, setProcesandoId] = useState(null);

  const solicitudesPendientes = useMemo(
    () => reportes.filter((r) => r.solicitudEdicion === true && !r.pendienteCreacion),
    [reportes]
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await llamarApi('GET');
      setUsuarios(r.usuarios || []);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (abierto) {
      setAviso('');
      cargar();
    }
  }, [abierto, cargar]);

  if (!abierto) return null;

  const agregar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (!nuevo.nombre.trim() || !nuevo.correo.includes('@') || nuevo.clave.length < 8) {
      setError('Completa nombre, un correo válido y una contraseña temporal de al menos 8 caracteres.');
      return;
    }
    setEnviando(true);
    setError('');
    setAviso('');
    try {
      const r = await llamarApi('POST', {
        nombre: nuevo.nombre.trim(),
        correo: nuevo.correo.trim(),
        clave: nuevo.clave,
        rol: nuevo.rol,
      });
      setUsuarios((l) => [...l, r.usuario]);
      setNuevo(FORM_VACIO);
      setAviso('Usuario autorizado creado correctamente.');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const alternar = async (u) => {
    setError('');
    setAviso('');
    try {
      await llamarApi('PATCH', { id: u.id, activo: !u.activo });
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, activo: !u.activo } : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  const resolverSolicitud = async (r, aprobar) => {
    if (procesandoId === r.id) return;
    setProcesandoId(r.id);
    setError('');
    setAviso('');
    try {
      const res = aprobar ? await aprobarEdicion(r.id) : await rechazarEdicion(r.id);
      if (!res?.ok) {
        setError(res?.error || 'No se pudo procesar la solicitud.');
      } else {
        setAviso(
          aprobar
            ? `Se otorgó 1 edición extra para ${etiquetaReporte(r)}.`
            : `Se rechazó la solicitud de ${etiquetaReporte(r)}.`
        );
      }
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Administración"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-humo p-5 text-pizarra shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black">Administración</h2>
          <button
            type="button"
            onClick={onCerrar}
            className="btn-claro !min-h-[40px] !px-3 !py-1"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        <section className="mt-5">
          <h3 className="text-lg font-bold">Solicitudes de edición de reportes</h3>
          <p className="text-sm text-slate-600">
            Aprobar habilita el reporte y otorga exactamente 1 edición adicional al operador.
          </p>

          {solicitudesPendientes.length === 0 ? (
            <p className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">
              No hay solicitudes de edición pendientes.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {solicitudesPendientes.map((r) => {
                const ocupado = procesandoId === r.id;
                return (
                  <li key={r.id} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black">
                        {etiquetaReporte(r)} · {r.canton} ({r.sector})
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        Usadas: {r.edicionesRealizadas ?? 0}/{r.edicionesPermitidas ?? 3}
                      </span>
                    </div>
                    <p className="rounded-lg bg-slate-50 p-2.5 text-sm text-slate-700">
                      <b>Motivo:</b> {r.solicitudMotivo || 'Sin motivo especificado'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => resolverSolicitud(r, true)}
                        className="min-h-[40px] rounded-lg bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {ocupado ? 'Procesando…' : 'Aprobar (+1 edición)'}
                      </button>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => resolverSolicitud(r, false)}
                        className="min-h-[40px] rounded-lg bg-slate-200 px-3 text-sm font-bold text-slate-800 hover:bg-slate-300 disabled:opacity-60"
                      >
                        Rechazar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-6">
          <h3 className="text-lg font-bold">Umbral de alerta de lluvia</h3>
          <p className="text-sm text-slate-600">
            Celdas del pronóstico sobre este valor se consideran zona de alerta en el Hub Ciudadano.
          </p>
          <div className="mt-2 flex items-center gap-4">
            <input
              type="range"
              min={5}
              max={40}
              step={1}
              value={umbral}
              onChange={(e) => setUmbral(Number(e.target.value))}
              className="h-2 flex-1 accent-sky-600"
              aria-label="Umbral de alerta en milímetros por 3 horas"
            />
            <span className="w-28 rounded-lg bg-pizarra px-3 py-2 text-center font-bold text-humo">
              {umbral} mm / 3 h
            </span>
          </div>
        </section>

        <section className="mt-6">
          <h3 className="text-lg font-bold">Usuarios autorizados</h3>
          {cargando && (
            <p className="mt-2 text-sm text-slate-600" role="status">
              Cargando usuarios…
            </p>
          )}
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {usuarios.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{u.nombre}</div>
                  <div className="truncate text-sm text-slate-600">
                    {u.correo} · {ETIQUETA_ROL[u.rol]}
                  </div>
                </div>
                {u.rol === 'admin' ? (
                  <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-bold">Fijo</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => alternar(u)}
                    className={`min-h-[40px] rounded-lg px-3 text-sm font-bold ${
                      u.activo ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {u.activo ? 'Activo' : 'Inactivo'}
                  </button>
                )}
              </li>
            ))}
          </ul>

          <form onSubmit={agregar} className="mt-3 grid gap-2 sm:grid-cols-2" noValidate>
            <input
              className="campo"
              placeholder="Nombre completo"
              value={nuevo.nombre}
              onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
              aria-label="Nombre"
            />
            <input
              className="campo"
              type="email"
              placeholder="Correo"
              value={nuevo.correo}
              onChange={(e) => setNuevo({ ...nuevo, correo: e.target.value })}
              aria-label="Correo"
            />
            <input
              className="campo"
              type="password"
              autoComplete="new-password"
              placeholder="Contraseña temporal (mín. 8)"
              value={nuevo.clave}
              onChange={(e) => setNuevo({ ...nuevo, clave: e.target.value })}
              aria-label="Contraseña"
            />
            <select
              className="campo"
              value={nuevo.rol}
              onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value })}
              aria-label="Rol"
            >
              <option value="operador">Operador de Monitoreo</option>
              <option value="admin">Administrador</option>
            </select>
            {aviso && (
              <div role="status" className="text-sm font-semibold text-emerald-700 sm:col-span-2">
                {aviso}
              </div>
            )}
            {error && (
              <div role="alert" className="text-sm font-semibold text-critico sm:col-span-2">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={enviando}
              className="btn-primario disabled:opacity-60 sm:col-span-2"
            >
              Agregar usuario
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
