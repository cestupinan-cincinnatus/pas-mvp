import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

const MIN_CLAVE = 8;

export default function Restablecer() {
  const { recuperando, restablecerClave } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [vencido, setVencido] = useState(params.get('enlace') === 'invalido');
  const [esperando, setEsperando] = useState(!vencido);

  // El intercambio del código es asíncrono: si no llega una sesión de recuperación a tiempo, el enlace no es válido.
  useEffect(() => {
    if (recuperando) { setEsperando(false); return undefined; }
    if (vencido) return undefined;
    const t = setTimeout(() => { setEsperando(false); setVencido(true); }, 4000);
    return () => clearTimeout(t);
  }, [recuperando, vencido]);

  const enviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (clave.length < MIN_CLAVE) return setError(`La contraseña debe tener al menos ${MIN_CLAVE} caracteres.`);
    if (clave !== repetir) return setError('Las contraseñas no coinciden.');
    setEnviando(true);
    setError('');
    const r = await restablecerClave(clave);
    setEnviando(false);
    if (r.ok) return nav('/login', { replace: true, state: { mensaje: 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.' } });
    if (r.vencido) return setVencido(true);
    setError(r.error);
  };

  const enlaceMalo = vencido && !recuperando;

  return (
    <div className="flex min-h-full items-center justify-center bg-humo p-6 text-pizarra">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <LogoPAS tamano={44} />
          <NombrePAS />
        </div>

        {esperando && !enlaceMalo && <p className="text-slate-600">Verificando enlace…</p>}

        {enlaceMalo && (
          <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-critico">
            El enlace venció o no es válido. Solicita uno nuevo desde “¿Olvidaste tu contraseña?”.
            <div className="mt-3">
              <Link to="/login" className="text-cian underline">Ir a iniciar sesión</Link>
            </div>
          </div>
        )}

        {recuperando && !enlaceMalo && (
          <>
            <h2 className="text-3xl font-black">Nueva contraseña</h2>
            <p className="mt-1 text-slate-600">Elige una contraseña de al menos {MIN_CLAVE} caracteres.</p>
            <form onSubmit={enviar} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="nueva" className="etiqueta">Nueva contraseña</label>
                <input id="nueva" type="password" autoComplete="new-password" className="campo" value={clave} onChange={(e) => { setClave(e.target.value); setError(''); }} required />
              </div>
              <div>
                <label htmlFor="repetir" className="etiqueta">Repite la contraseña</label>
                <input id="repetir" type="password" autoComplete="new-password" className="campo" value={repetir} onChange={(e) => { setRepetir(e.target.value); setError(''); }} required />
              </div>
              {error && (
                <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-critico">{error}</div>
              )}
              <button type="submit" disabled={enviando} className="btn-primario w-full disabled:opacity-60">Guardar contraseña</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}