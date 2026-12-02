let contadorPeticiones = 0;
let timeoutSeguridad = null;

function asegurarElementoLoader() {
    let backdrop = document.getElementById('sigecamLoader');
    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'sigecamLoader';
        backdrop.innerHTML = `
            <div id="sigecamLoaderBox" role="status" aria-live="polite" style="
                background: #FFFFFF;
                padding: 1.25rem 1.75rem;
                border-radius: 14px;
                box-shadow: 0 12px 30px rgba(15, 23, 42, 0.25);
                text-align: center;
                min-width: 240px;
                border: 1px solid #E2E8F0;
                font-family: system-ui, -apple-system, sans-serif;
            ">
                <div style="
                    width: 34px;
                    height: 34px;
                    margin: 0 auto 0.75rem;
                    border: 3.5px solid #E0F2FE;
                    border-top-color: #0F4C81;
                    border-radius: 50%;
                    animation: sigecamSpin 0.8s linear infinite;
                "></div>
                <div id="sigecamLoaderMsg" style="font-weight: 700; font-size: 0.95rem; color: #0F4C81;">Procesando...</div>
                <div id="sigecamLoaderSub" style="font-size: 0.8rem; color: #64748B; margin-top: 0.25rem;">SIGECAM · Hospital Regional del Cusco</div>
            </div>
        `;
        document.body.appendChild(backdrop);

        if (!document.getElementById('sigecamSpinKeyframes')) {
            const style = document.createElement('style');
            style.id = 'sigecamSpinKeyframes';
            style.textContent = `@keyframes sigecamSpin { to { transform: rotate(360deg); } }`;
            document.head.appendChild(style);
        }
    }

    backdrop.style.position = 'fixed';
    backdrop.style.inset = '0';
    backdrop.style.zIndex = '9999';
    backdrop.style.alignItems = 'center';
    backdrop.style.justifyContent = 'center';
    backdrop.style.background = 'rgba(15, 23, 42, 0.45)';
    backdrop.style.backdropFilter = 'blur(2px)';

    return backdrop;
}

export const uiLoader = {
    show(mensaje = 'Procesando...', subtitulo = 'Por favor espere un momento') {
        contadorPeticiones++;
        const backdrop = asegurarElementoLoader();
        const msgEl = document.getElementById('sigecamLoaderMsg');
        const subEl = document.getElementById('sigecamLoaderSub');
        if (msgEl) msgEl.textContent = mensaje;
        if (subEl) subEl.textContent = subtitulo;
        backdrop.style.display = 'flex';

        clearTimeout(timeoutSeguridad);
        timeoutSeguridad = setTimeout(() => {
            this.hide(true);
        }, 8000);
    },

    hide(forzar = false) {
        if (forzar) {
            contadorPeticiones = 0;
        } else {
            contadorPeticiones = Math.max(0, contadorPeticiones - 1);
        }

        if (contadorPeticiones === 0) {
            clearTimeout(timeoutSeguridad);
            const backdrop = document.getElementById('sigecamLoader');
            if (backdrop) {
                backdrop.style.display = 'none';
            }
        }
    }
};