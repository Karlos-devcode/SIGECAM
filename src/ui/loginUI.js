import { authService } from '../services/authService.js';
import { uiLoader } from './loader.js';

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const msgError = document.getElementById('msgError');
    const btnOlvide = document.getElementById('btnOlvidePassword');

    // 1. Evento de Inicio de Sesión
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (msgError) msgError.style.display = 'none';

            const inputEmail = document.getElementById('email') || document.getElementById('correo') || loginForm.querySelector('input[type="email"]');
            const inputPass = document.getElementById('password') || loginForm.querySelector('input[type="password"]');
            const btnSubmit = loginForm.querySelector('button[type="submit"]');

            const email = inputEmail ? inputEmail.value.trim() : '';
            const password = inputPass ? inputPass.value : '';

            if (btnSubmit) {
                btnSubmit.disabled = true;
                btnSubmit.textContent = 'Verificando...';
            }
            uiLoader.show('Procesando...', 'Validando credenciales en SIGECAM');

            try {
                await authService.login(email, password);
                window.location.href = 'app.html';
            } catch (err) {
                if (msgError) {
                    msgError.textContent = 'Credenciales incorrectas o usuario no autorizado: ' + err.message;
                    msgError.style.display = 'block';
                } else {
                    alert('Error al ingresar: ' + err.message);
                }
                if (btnSubmit) {
                    btnSubmit.disabled = false;
                    btnSubmit.textContent = 'Ingresar al Sistema';
                }
            } finally {
                uiLoader.hide(true);
            }
        });
    }

    // 2. Evento de Recuperación de Contraseña
    if (btnOlvide) {
        btnOlvide.addEventListener('click', async (e) => {
            e.preventDefault();
            if (msgError) msgError.style.display = 'none';

            const inputEmail = document.getElementById('email') || document.getElementById('correo') || document.querySelector('input[type="email"]');
            let correo = inputEmail ? inputEmail.value.trim() : '';

            if (!correo) {
                correo = prompt('Escribe tu correo electrónico registrado para enviarte el enlace de recuperación:');
            }

            if (!correo || !correo.trim()) return;

            btnOlvide.disabled = true;
            const textoOriginal = btnOlvide.textContent;
            btnOlvide.textContent = 'Enviando enlace...';
            uiLoader.show('Procesando...', 'Enviando correo de recuperación');

            try {
                await authService.recuperarPassword(correo.trim());
                alert(`✅ Enlace enviado a ${correo.trim()}.\nRevisa tu bandeja de entrada (o carpeta de Spam) y haz clic en el enlace para cambiar tu contraseña.`);
            } catch (err) {
                alert('❌ Error al enviar el correo: ' + err.message);
            } finally {
                uiLoader.hide(true);
                btnOlvide.disabled = false;
                btnOlvide.textContent = textoOriginal;
            }
        });
    }
});