import { authService } from '../services/authService.js';

const form = document.getElementById('formReset');
const msgError = document.getElementById('msgError');
const msgSuccess = document.getElementById('msgSuccess');
const btn = document.getElementById('btnGuardarPass');

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msgError.style.display = 'none';
    msgSuccess.style.display = 'none';

    const p1 = document.getElementById('nuevaPassword').value;
    const p2 = document.getElementById('confirmarPassword').value;

    if (p1.length < 6) {
        msgError.textContent = 'La contraseña debe tener al menos 6 caracteres.';
        msgError.style.display = 'block';
        return;
    }

    if (p1 !== p2) {
        msgError.textContent = 'Las contraseñas no coinciden.';
        msgError.style.display = 'block';
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Actualizando...';

    try {
        await authService.actualizarPassword(p1);
        msgSuccess.textContent = 'Contraseña actualizada con éxito. Redirigiendo al inicio de sesión...';
        msgSuccess.style.display = 'block';
        setTimeout(() => {
            window.location.href = 'index.html';
        }, 1800);
    } catch (err) {
        msgError.textContent = 'Error al actualizar: ' + err.message;
        msgError.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'Actualizar contraseña';
    }
});