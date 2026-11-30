// Cliente Supabase. Solo usa la clave pública (anon); nunca la service_role en el frontend.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // Falla explícita sin imprimir valores: solo indica qué variables faltan.
  const faltan = [!url && 'VITE_SUPABASE_URL', !anonKey && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean).join(', ');
  throw new Error(`Configuración de Supabase incompleta. Define en tu archivo .env: ${faltan}`);
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // PKCE: el enlace de recuperación llega como ?code=... (compatible con HashRouter)
    flowType: 'pkce',
  },
});