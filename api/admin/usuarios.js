/// Vercel Serverless Function: gestión de usuarios (solo administradores activos).
// Variables de entorno (solo servidor, NUNCA con prefijo VITE_ para la clave):
//   SUPABASE_URL (o VITE_SUPABASE_URL) y SUPABASE_SERVICE_ROLE_KEY.
// GET    -> lista usuarios (perfiles + correo)
// POST   -> crea usuario { nombre, correo, clave, rol? }  (rol por defecto: operador)
// PATCH  -> activa/desactiva { id, activo }               (no permite desactivar admins)
import { createClient } from '@supabase/supabase-js';

const ROLES_PERMITIDOS = ['operador', 'admin'];
const ROL_POR_DEFECTO = 'operador';
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAN_INDEFINIDO = '876000h'; // ~100 años: bloquea login y refresco de token en Supabase Auth

const VENTANA_MS = 60_000;
const MAX_PETICIONES = 45;
const buckets = new Map();

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin =
  url && serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

const fin = (status, body) => ({ status, body });

function obtenerIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'desconocida';
}

function limiteSuperado(clave) {
  const ahora = Date.now();
  const actual = buckets.get(clave);
  if (!actual || ahora > actual.resetAt) {
    buckets.set(clave, { count: 1, resetAt: ahora + VENTANA_MS });
    return false;
  }
  actual.count += 1;
  return actual.count > MAX_PETICIONES;
}

function leerCuerpo(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') {
    try { return JSON.parse(b) || {}; } catch { return {}; }
  }
  return typeof b === 'object' ? b : {};
}

// Valida el JWT con Supabase y exige perfil existente, activo y con rol admin.
async function autenticarAdmin(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (!m) return { ok: false, ...fin(401, { error: 'No autenticado.' }) };

  const { data, error } = await admin.auth.getUser(m[1]);
  if (error || !data?.user) return { ok: false, ...fin(401, { error: 'Sesión inválida o expirada.' }) };

  const { data: perfil, error: ePerfil } = await admin
    .from('perfiles')
    .select('id, rol, activo')
    .eq('id', data.user.id)
    .maybeSingle();
  if (ePerfil) throw ePerfil;
  if (!perfil || perfil.activo !== true || perfil.rol !== 'admin') {
    return { ok: false, ...fin(403, { error: 'No autorizado.' }) };
  }
  return { ok: true };
}

async function listar() {
  const { data: perfiles, error } = await admin
    .from('perfiles')
    .select('id, nombre, rol, activo')
    .order('nombre', { ascending: true });
  if (error) throw error;

  const correos = new Map();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error: eAuth } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (eAuth) throw eAuth;
    data.users.forEach((u) => correos.set(u.id, u.email));
    if (data.users.length < 1000) break;
  }

  return fin(200, {
    usuarios: perfiles.map((p) => ({
      id: p.id,
      nombre: p.nombre ?? '',
      correo: correos.get(p.id) ?? '',
      rol: p.rol,
      activo: p.activo === true,
    })),
  });
}

async function crear(cuerpo) {
  const nombre = String(cuerpo.nombre ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const correo = String(cuerpo.correo ?? '').trim().toLowerCase();
  const clave = typeof cuerpo.clave === 'string' ? cuerpo.clave : '';
  const rolCrudo = cuerpo.rol === undefined || cuerpo.rol === null || cuerpo.rol === '' ? ROL_POR_DEFECTO : cuerpo.rol;
  const rol = typeof rolCrudo === 'string' ? rolCrudo.trim().toLowerCase() : '';

  if (nombre.length < 2 || nombre.length > 100) return fin(400, { error: 'Nombre inválido.' });
  if (correo.length > 254 || !RE_CORREO.test(correo)) return fin(400, { error: 'Correo inválido.' });
  if (clave.length < 8 || clave.length > 72) return fin(400, { error: 'La contraseña temporal debe tener entre 8 y 72 caracteres.' });
  if (!ROLES_PERMITIDOS.includes(rol)) return fin(400, { error: 'Rol no permitido.' });

  // Supabase Auth guarda solo el hash de la contraseña; aquí no se persiste ni se registra.
  const { data, error } = await admin.auth.admin.createUser({
    email: correo,
    password: clave,
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (error) {
    if (error.code === 'email_exists' || (error.status === 422 && /already|registered/i.test(error.message))) {
      return fin(409, { error: 'Ya existe un usuario con ese correo.' });
    }
    if (error.code === 'weak_password') return fin(400, { error: 'La contraseña es demasiado débil.' });
    throw error;
  }

  const id = data.user.id;
  // El trigger on_auth_user_created ya insertó el perfil (rol 'operador'): el upsert fija el nombre y el rol
  // elegidos y, si el trigger no hubiera corrido, crea la fila. Se verifica leyendo lo que quedó guardado.
  const { data: perfil, error: ePerfil } = await admin
    .from('perfiles')
    .upsert({ id, nombre, rol, activo: true }, { onConflict: 'id' })
    .select('id, rol, activo')
    .single();
  if (ePerfil || perfil?.rol !== rol || perfil?.activo !== true) {
    // Sin perfil correcto no puede entrar: se revierte (perfil primero, por si no hay ON DELETE CASCADE).
    await admin.from('perfiles').delete().eq('id', id).then(() => {}, () => {});
    await admin.auth.admin.deleteUser(id).catch(() => {});
    throw ePerfil || new Error('El perfil no quedó con el rol esperado.');
  }

  return fin(201, { usuario: { id, nombre, correo, rol, activo: true } });
}

async function cambiarEstado(cuerpo) {
  const { id, activo } = cuerpo;
  if (typeof id !== 'string' || !RE_UUID.test(id) || typeof activo !== 'boolean') {
    return fin(400, { error: 'Solicitud inválida.' });
  }

  const { data: destino, error } = await admin.from('perfiles').select('id, rol').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!destino) return fin(404, { error: 'Usuario no encontrado.' });
  if (!activo && destino.rol === 'admin') {
    return fin(403, { error: 'No se pueden desactivar cuentas de administrador.' });
  }

  if (activo) {
    // Primero se levanta el bloqueo de Auth; si falla, no se toca el perfil.
    const { error: eBan } = await admin.auth.admin.updateUserById(id, { ban_duration: 'none' });
    if (eBan) throw eBan;
    const { error: eUp } = await admin.from('perfiles').update({ activo: true }).eq('id', id);
    if (eUp) throw eUp;
  } else {
    // El filtro neq('rol','admin') repite la regla de forma atómica en la propia consulta.
    const { data: filas, error: eUp } = await admin
      .from('perfiles')
      .update({ activo: false })
      .eq('id', id)
      .neq('rol', 'admin')
      .select('id');
    if (eUp) throw eUp;
    if (!filas?.length) return fin(403, { error: 'No se pueden desactivar cuentas de administrador.' });
    // Bloquea nuevos logins y refrescos de token; el perfil inactivo ya impide entrar a la app.
    const { error: eBan } = await admin.auth.admin.updateUserById(id, { ban_duration: BAN_INDEFINIDO });
    if (eBan) console.error('[api/admin/usuarios] no se pudo bloquear en Auth:', eBan.message);
  }

  return fin(200, { ok: true, id, activo });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (limiteSuperado(obtenerIp(req))) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' });
  }

  if (!admin) {
    console.error('[api/admin/usuarios] faltan SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY');
    return res.status(500).json({ error: 'Servidor mal configurado.' });
  }

  try {
    const acceso = await autenticarAdmin(req);
    if (!acceso.ok) return res.status(acceso.status).json(acceso.body);

    let r;
    if (req.method === 'GET') r = await listar();
    else if (req.method === 'POST') r = await crear(leerCuerpo(req));
    else if (req.method === 'PATCH') r = await cambiarEstado(leerCuerpo(req));
    else {
      res.setHeader('Allow', 'GET, POST, PATCH');
      return res.status(405).json({ error: 'Método no permitido.' });
    }
    return res.status(r.status).json(r.body);
  } catch (e) {
    console.error('[api/admin/usuarios]', e?.message || e);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
}
