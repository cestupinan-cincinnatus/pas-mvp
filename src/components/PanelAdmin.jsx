import { useCallback, useEffect, useState } from 'react';
import { ETIQUETA_ROL } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';
import { restablecerDemo } from '../lib/reportes.js';

const API = '/api/admin/usuarios';
const FORM_VACIO = { nombre: '', correo: '', clave: '', rol: 'operador' };

// Llama al endpoint protegido con el token de la sesión actual (la service_role vive solo en el servidor).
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
    throw new Error(res.status === 401 ? 'Tu sesión expiró. Vuelve a iniciar sesión.' : json.error || 'No se pudo completar la operación.');
  }
  return json;
}

// Panel exclusivo del rol Administrador: gestión de usuarios y umbral de alerta de lluvia.
export default function PanelAdmin({ abierto, onCerrar, umbral, setUmbral }) {
  const [usuarios, setUsuarios] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [nuevo, setNuevo] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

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

  useEffect(() => { if (abierto) cargar(); }, [abierto, cargar]);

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
    try {
      const r = await llamarApi('POST', { nombre: nuevo.nombre.trim(), correo: nuevo.correo.trim(), clave: nuevo.clave, rol: nuevo.rol });
      setUsuarios((l) => [...l, r.usuario]);
      setNuevo(FORM_VACIO);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const alternar = async (u) => {
    setError('');
    try {
      await llamarApi('PATCH', { id: u.id, activo: !u.activo });
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, activo: !u.activo } : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Administración">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-humo p-5 text-pizarra shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black">Administración</h2>
          <button type="button" onClick={onCerrar} className="btn-claro !min-h-[40px] !px-3 !py-1" aria-label="Cerrar">✕</button>
        </div>

        <section className="mt-5">
          <h3 className="text-lg font-bold">Umbral de alerta de lluvia</h3>
          <p className="text-sm text-slate-600">Celdas del pronóstico sobre este valor se consideran zona de alerta en el Hub Ciudadano.</p>
          <div className="mt-2 flex items-center gap-4">
            <input type="range" min={5} max={40} step={1} value={umbral} onChange={(e) => setUmbral(Number(e.target.value))} className="h-2 flex-1 accent-sky-600" aria-label="Umbral de alerta en milímetros por 3 horas" />
            <span className="w-28 rounded-lg bg-pizarra px-3 py-2 text-center font-bold text-humo">{umbral} mm / 3 h</span>
          </div>
        </section>

        <section className="mt-6">
          <h3 className="text-lg font-bold">Usuarios autorizados</h3>
          {cargando && <p className="mt-2 text-sm text-slate-600" role="status">Cargando usuarios…</p>}
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {usuarios.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="truncate font-bold">{u.nombre}</div>
                  <div className="truncate text-sm text-slate-600">{u.correo} · {ETIQUETA_ROL[u.rol]}</div>
                </div>
                {u.rol === 'admin' ? (
                  <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-bold">Fijo</span>
                ) : (
                  <button type="button" onClick={() => alternar(u)} className={`min-h-[40px] rounded-lg px-3 text-sm font-bold ${u.activo ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {u.activo ? 'Activo' : 'Inactivo'}
                  </button>
                )}
              </li>
            ))}
          </ul>

          <form onSubmit={agregar} className="mt-3 grid gap-2 sm:grid-cols-2" noValidate>
            <input className="campo" placeholder="Nombre completo" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} aria-label="Nombre" />
            <input className="campo" type="email" placeholder="Correo" value={nuevo.correo} onChange={(e) => setNuevo({ ...nuevo, correo: e.target.value })} aria-label="Correo" />
            <input className="campo" type="password" autoComplete="new-password" placeholder="Contraseña temporal (mín. 8)" value={nuevo.clave} onChange={(e) => setNuevo({ ...nuevo, clave: e.target.value })} aria-label="Contraseña" />
            <select className="campo" value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value })} aria-label="Rol">
              <option value="operador">Operador de Monitoreo</option>
              <option value="admin">Administrador</option>
            </select>
            {error && <div role="alert" className="text-sm font-semibold text-critico sm:col-span-2">{error}</div>}
            <button type="submit" disabled={enviando} className="btn-primario disabled:opacity-60 sm:col-span-2">Agregar usuario</button>
          </form>
        </section>

        <section className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="text-lg font-bold">Datos de demostración</h3>
          <button type="button" onClick={() => { if (window.confirm('¿Restablecer los 6 casos de demostración? Se perderán los reportes nuevos.')) restablecerDemo(); }} className="btn-claro mt-2">Restablecer casos de demostración</button>
        </section>
      </div>
    </div>
  );
}