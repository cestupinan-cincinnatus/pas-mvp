import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ETIQUETA_ROL, useAuth } from '../lib/auth.js';
import { supabase } from '../lib/supabase.js';
import { useReportes } from '../lib/reportes.js';
import { useUmbral } from '../lib/umbral.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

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

export default function Admin() {
  const { usuario } = useAuth();
  const reportes = useReportes();
  const [umbral, setUmbral] = useUmbral();

  const [usuarios, setUsuarios] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [nuevo, setNuevo] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const pendientesEdicion = useMemo(
    () => reportes.filter((r) => r.solicitudEdicion === true && !r.pendienteCreacion).length,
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
    cargar();
  }, [cargar]);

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

  return (
    <div className="min-h-dvh bg-pizarra text-humo">
      <header className="border-b border-white/10 bg-pizarra px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LogoPAS tamano={32} />
            <NombrePAS subtitulo={false} />
            <span className="rounded-lg bg-pizarra-700 px-2.5 py-1 text-xs font-bold text-cian-claro">
              Administración
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin/solicitudes" className="btn-primario !min-h-[38px] !px-3 !text-xs sm:!text-sm">
              Solicitudes de edición ({pendientesEdicion})
            </Link>
            <Link to="/dashboard" className="btn-claro !min-h-[38px] !px-3 !text-xs sm:!text-sm">
              ← Volver al monitoreo
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-6 text-pizarra">
        {/* Sección 1: Umbral de alerta de lluvia */}
        <section className="rounded-2xl bg-humo p-5 shadow-xl">
          <h1 className="text-xl font-black">Umbral de alerta de lluvia</h1>
          <p className="mt-1 text-sm text-slate-600">
            Celdas del pronóstico sobre este valor se consideran zona de alerta en el monitoreo y el Hub Ciudadano.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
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
            <span className="w-32 rounded-xl bg-pizarra px-3 py-2 text-center font-bold text-humo">
              {umbral} mm / 3 h
            </span>
          </div>
        </section>

        <hr className="border-white/15" />

        {/* Sección 2: Usuarios autorizados */}
        <section className="rounded-2xl bg-humo p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-black">Usuarios autorizados</h2>
              <p className="text-sm text-slate-600">
                Sesión activa: <b>{usuario?.nombre}</b> ({ETIQUETA_ROL[usuario?.rol]})
              </p>
            </div>
            <button
              type="button"
              onClick={cargar}
              disabled={cargando}
              className="btn-claro !min-h-[36px] !px-3 !text-xs"
            >
              {cargando ? 'Actualizando…' : 'Actualizar lista'}
            </button>
          </div>

          {cargando && (
            <p className="mt-3 text-sm text-slate-600" role="status">
              Cargando usuarios…
            </p>
          )}

          <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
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

          <hr className="my-5 border-slate-200" />

          <h3 className="text-base font-extrabold">Registrar nuevo usuario</h3>
          <form onSubmit={agregar} className="mt-3 grid gap-2.5 sm:grid-cols-2" noValidate>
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
              {enviando ? 'Guardando…' : 'Agregar usuario'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}