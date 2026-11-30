import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reportar from './pages/Reportar.jsx';
import Comunidad from './pages/Comunidad.jsx';
import Restablecer from './pages/Restablecer.jsx';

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

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<RedirigirInicio />} />
          <Route path="/login" element={<Login />} />
          <Route path="/restablecer" element={<Restablecer />} />
          <Route path="/dashboard" element={<Protegida><Dashboard /></Protegida>} />
          {/* /reportar: accesible por enlace directo (voluntarios en campo) y desde el dashboard */}
          <Route path="/reportar" element={<Reportar />} />
          {/* /comunidad: público, sin login */}
          <Route path="/comunidad" element={<Comunidad />} />
          <Route path="*" element={<RedirigirInicio />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}