import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.js';
import { iniciarSincronizacion } from './lib/reportes.js';
import { iniciarSincronizacionExpedientes } from './lib/expedientes.js';
import AvisoSesionActiva from './components/AvisoSesionActiva.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reportar from './pages/Reportar.jsx';
import PuntosSeguros from './pages/PuntosSeguros.jsx';
import PreAlertas from './pages/PreAlertas.jsx';
import PreAmenazas from './pages/PreAmenazas.jsx';
import Restablecer from './pages/Restablecer.jsx';
import Admin from './pages/Admin.jsx';
import SolicitudesEdicion from './pages/SolicitudesEdicion.jsx';
import EmitirReportePreAlerta from './pages/EmitirReportePreAlerta.jsx';
import Seguimiento from './pages/Seguimiento.jsx';
import ExpedienteFamiliar from './pages/ExpedienteFamiliar.jsx';
import Entidades from './pages/Entidades.jsx';
import Landing from './pages/Landing.jsx';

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

function Sincronizador() {
  const { usuario } = useAuth();
  useEffect(() => {
    const limpiarReportes = iniciarSincronizacion(usuario);
    const limpiarExpedientes = iniciarSincronizacionExpedientes(usuario);
    return () => {
      limpiarReportes?.();
      limpiarExpedientes?.();
    };
  }, [usuario]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <Sincronizador />
      <HashRouter>
        <AvisoSesionActiva />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/restablecer" element={<Restablecer />} />
          <Route path="/dashboard" element={<Protegida><Dashboard /></Protegida>} />
          <Route path="/reportar" element={<Protegida><Reportar /></Protegida>} />
          <Route path="/puntos-seguros" element={<Protegida><PuntosSeguros /></Protegida>} />
          <Route path="/pre-alertas" element={<Protegida><PreAlertas /></Protegida>} />
          <Route path="/pre-amenazas" element={<Protegida><PreAmenazas /></Protegida>} />
          <Route path="/pre-alertas/:id/emitir" element={<Protegida><EmitirReportePreAlerta /></Protegida>} />
          <Route path="/admin" element={<SoloAdmin><Admin /></SoloAdmin>} />
          <Route path="/admin/solicitudes" element={<SoloAdmin><SolicitudesEdicion /></SoloAdmin>} />
          <Route path="/seguimiento/:id" element={<Protegida><Seguimiento /></Protegida>} />
          <Route path="/expediente-familiar/:reporteId" element={<Protegida><ExpedienteFamiliar /></Protegida>} />
          <Route path="/entidades" element={<SoloAdmin><Entidades /></SoloAdmin>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}


