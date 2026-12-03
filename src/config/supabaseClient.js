// Importamos el cliente oficial de Supabase desde CDN (sin necesidad de instalar Node.js)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// REEMPLAZA ESTOS DOS VALORES CON LOS DE TU PROYECTO SUPABASE
const SUPABASE_URL = 'https://lwcdjxjxsibfgjgnmglg.supabase.co';
const SUPABASE_KEY = 'sb_publishable_8QXnUrULrEjIQyF_nzMYhA_ZoDzugQ6';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);