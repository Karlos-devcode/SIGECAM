import { supabase } from '../config/supabaseClient.js';

export const authService = {
    // Iniciar sesión con correo y contraseña
    async login(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password
        });
        if (error) throw new Error('Credenciales incorrectas o usuario no registrado.');
        return data.user;
    },

    // Cerrar sesión
    async logout() {
        await supabase.auth.signOut();
        window.location.href = 'index.html';
    },

    async recuperarPassword(email) {
        const redirectUrl = `${window.location.origin}/SIGECAM/reset-password.html`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: redirectUrl
        });
        if (error) throw error;
    },

    async actualizarPassword(nuevaPassword) {
        const { error } = await supabase.auth.updateUser({
            password: nuevaPassword
        });
        if (error) throw error;
    },

    // Obtener sesión activa y perfil hospitalario (rol y servicio asignado)
    async obtenerPerfilActual() {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return null;

        const { data: perfil, error } = await supabase
            .from('usuarios')
            .select(`
                id,
                nombre_completo,
                rol,
                servicio_id,
                servicios ( id, nombre, dotacion_fija, tipo_recurso )
            `)
            .eq('id', session.user.id)
            .single();

        if (error) throw new Error('No se encontró el perfil asignado en la tabla usuarios.');
        return perfil;
    }
};