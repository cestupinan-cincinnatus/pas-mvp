import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.js';
import { iniciarSincronizacion } from './lib/reportes.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reportar from './pages/Reportar.jsx';
import PuntosSeguros from './pages/PuntosSeguros.jsx';
import PreAlertas from './pages/PreAlertas.jsx';
import Comunidad from './pages/Comunidad.jsx';
import Restablecer from './pages/Restablecer.jsx';
import Admin from './pages/Admin.jsx';
import SolicitudesEdicion from './pages/SolicitudesEdicion.jsx';
import EmitirReportePreAlerta from './pages/EmitirReportePreAlerta.jsx';
import Seguimiento from './pages/Seguimiento.jsx';
import Entidades from './pages/Entidades.jsx';

function SoloAdmin({ children }) {
  const { usuario, cargando } = useAuth();
  const loc = useLocation();
  if (cargando) return <Cargando />;
  if (!usuario) return <Navigate to="/login" replace state={{ desde: loc.pathname }} />;
  if (usuario.rol !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

const Cargando = () => <div className="p-8 text-center text-slate-500">Cargando…</div>;

function Protegida({ children }) {
  const { usuario, cargando } = useAuth();
  const loc = useLocation();
  if (cargando) return <Cargando />;
  if (!usuario) return <Navigate to="/login" replace state={{ desde: loc.pathname }} />;
  return children;
}

function RedirigirInicio() {
  const { usuario, cargando } = useAuth();
  if (cargando) return <Cargando />;
  return <Navigate to={usuario ? '/dashboard' : '/login'} replace />;
}

function Sincronizador() {
  const { usuario } = useAuth();
  useEffect(() => iniciarSincronizacion(usuario), [usuario]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <Sincronizador />
      <HashRouter>
        <Routes>
          <Route path="/" element={<RedirigirInicio />} />
          <Route path="/login" element={<Login />} />
          <Route path="/restablecer" element={<Restablecer />} />
          <Route path="/dashboard" element={<Protegida><Dashboard /></Protegida>} />
          <Route path="/reportar" element={<Protegida><Reportar /></Protegida>} />
          <Route path="/puntos-seguros" element={<Protegida><PuntosSeguros /></Protegida>} />
          <Route path="/pre-alertas" element={<Protegida><PreAlertas /></Protegida>} />
          <Route path="/pre-alertas/:id/emitir" element={<Protegida><EmitirReportePreAlerta /></Protegida>} />
          <Route path="/comunidad" element={<Comunidad />} />
          <Route path="/admin" element={<SoloAdmin><Admin /></SoloAdmin>} />
          <Route path="/admin/solicitudes" element={<SoloAdmin><SolicitudesEdicion /></SoloAdmin>} />
          <Route path="/seguimiento/:id" element={<Protegida><Seguimiento /></Protegida>} />
          <Route path="/entidades" element={<SoloAdmin><Entidades /></SoloAdmin>} />
          <Route path="*" element={<RedirigirInicio />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}
