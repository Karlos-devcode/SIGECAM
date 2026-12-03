import { authService } from '../services/authService.js';
import { censoService } from '../services/censoService.js';
import { iniciarDashboard } from './dashboardUI.js';
import { uiLoader } from './loader.js';

let perfilUsuario = null;
let listaServicios = [];
const CACHE_SERVICIOS_KEY = 'sigecam_servicios_cache_v1';

const camposNumericos = [
    'saldo_anterior', 'camas_operativas', 'camas_bloqueadas',
    'ingresos_admision', 'ingresos_transferencia',
    'egresos_altas', 'egresos_defunciones', 'egresos_transferencia', 'egresos_referidos',
    'ingresos_egresos_mismo_dia', 'pacientes_aislados', 'camas_aislados_disponibles',
    'sobre_demanda', 'estancias_egresos'
];

function configurarPestanas() {
    const botones = document.querySelectorAll('.tab-btn');
    const vistaRegistro = document.getElementById('vistaRegistro');
    const vistaReportes = document.getElementById('vistaReportes');

    botones.forEach(btn => {
        btn.addEventListener('click', () => {
            botones.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const esRegistro = btn.dataset.tab === 'vistaRegistro';
            if (vistaRegistro) vistaRegistro.style.display = esRegistro ? 'block' : 'none';
            if (vistaReportes) vistaReportes.style.display = esRegistro ? 'none' : 'block';
        });
    });
}

async function obtenerServiciosConCache() {
    try {
        const cached = sessionStorage.getItem(CACHE_SERVICIOS_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
        }
    } catch (_) {
        // Ignora errores de sessionStorage (por ejemplo en modo privado estricto)
    }

    const servicios = await censoService.listarServicios();
    try {
        sessionStorage.setItem(CACHE_SERVICIOS_KEY, JSON.stringify(servicios));
    } catch (_) {
        // Ignora si no se puede escribir en sessionStorage
    }
    return servicios;
}

async function iniciarApp() {
    configurarPestanas();
    configurarEventos();

    const hoy = new Date().toISOString().split('T')[0];
    const inputFecha = document.getElementById('fechaCenso');
    if (inputFecha && !inputFecha.value) {
        inputFecha.value = hoy;
    }

    uiLoader.show('Cargando SIGECAM...', 'Verificando sesión y servicios hospitalarios');

    try {
        perfilUsuario = await authService.obtenerPerfilActual();
        if (!perfilUsuario) {
            uiLoader.hide(true);
            window.location.href = 'index.html';
            return;
        }

        document.getElementById('userInfo').textContent =
            `${perfilUsuario.nombre_completo} (${perfilUsuario.rol})`;

        listaServicios = await obtenerServiciosConCache();

        const selectServicio = document.getElementById('selectServicio');
        selectServicio.innerHTML = '';

        const serviciosPermitidos = (perfilUsuario.rol === 'ENFERMERIA' && perfilUsuario.servicio_id)
            ? listaServicios.filter(s => s.id === perfilUsuario.servicio_id)
            : listaServicios;

        serviciosPermitidos.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.textContent = `${s.nombre} (${s.tipo_recurso})`;
            selectServicio.appendChild(opt);
        });

        await cargarFormularioCenso(false);

        // Carga el dashboard en segundo plano sin retrasar el formulario diario
        iniciarDashboard().catch(dashErr => {
            console.error('Error al cargar dashboard:', dashErr);
        });
    } catch (err) {
        console.error('Error al iniciar aplicación:', err);
        const userInfo = document.getElementById('userInfo');
        if (userInfo) {
            userInfo.textContent = 'Sesión no disponible · Clic en Salir para reingresar';
        }
        const msgError = document.getElementById('msgError');
        if (msgError) {
            msgError.textContent = `No se pudo completar la carga inicial: ${err.message}`;
            msgError.style.display = 'block';
        }
    } finally {
        uiLoader.hide(true);
    }
}

function configurarEventos() {
    const btnLogout = document.getElementById('btnLogout');
    if (btnLogout) {
        btnLogout.addEventListener('click', async () => {
            uiLoader.show('Procesando...', 'Cerrando sesión');
            try {
                sessionStorage.removeItem(CACHE_SERVICIOS_KEY);
            } catch (_) {}
            await authService.logout();
        });
    }

    document.getElementById('fechaCenso')?.addEventListener('change', () => cargarFormularioCenso(true));
    document.getElementById('selectServicio')?.addEventListener('change', () => cargarFormularioCenso(true));

    document.querySelectorAll('.btn-step').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input) return;
            const step = parseInt(btn.dataset.step, 10);
            input.value = Math.max(0, (parseInt(input.value, 10) || 0) + step);
            recalcularEnVivo();
        });
    });

    camposNumericos.forEach(id => {
        document.getElementById(id)?.addEventListener('input', recalcularEnVivo);
    });

    document.getElementById('btnGuardarCenso')?.addEventListener('click', guardarFormulario);
}

async function cargarFormularioCenso(mostrarLoader = true) {
    const servicioId = parseInt(document.getElementById('selectServicio').value, 10);
    const fecha = document.getElementById('fechaCenso').value;
    if (!servicioId || !fecha) return;

    if (mostrarLoader) {
        uiLoader.show('Procesando...', 'Consultando registro del censo');
    }
    try {
        const servicioObj = listaServicios.find(s => s.id === servicioId);
        if (servicioObj) {
            document.getElementById('lblDotacionFija').textContent = `Dotación Base: ${servicioObj.dotacion_fija}`;
        }

        const { esNuevo, registro } = await censoService.obtenerCensoPorFecha(servicioId, fecha);
        document.getElementById('badgeEstado').textContent = esNuevo ? 'Nuevo Registro' : 'Editando Registro';

        camposNumericos.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === 'camas_operativas' && esNuevo) {
                el.value = registro.camas_operativas ?? (servicioObj ? servicioObj.dotacion_fija : 0);
            } else {
                el.value = registro[id] ?? 0;
            }
        });

        document.getElementById('motivo_bloqueo').value = registro.motivo_bloqueo || '';
        document.getElementById('responsable_registro').value = registro.responsable_registro || '';
        recalcularEnVivo();
    } finally {
        if (mostrarLoader) {
            uiLoader.hide();
        }
    }
}

function obtenerValoresFormulario() {
    const datos = {
        fecha: document.getElementById('fechaCenso').value,
        servicio_id: parseInt(document.getElementById('selectServicio').value, 10),
        usuario_id: perfilUsuario?.id || null,
        motivo_bloqueo: document.getElementById('motivo_bloqueo').value.trim(),
        responsable_registro: document.getElementById('responsable_registro').value.trim()
    };
    camposNumericos.forEach(id => {
        datos[id] = Math.max(0, parseInt(document.getElementById(id).value, 10) || 0);
    });
    return datos;
}

function recalcularEnVivo() {
    const datos = obtenerValoresFormulario();
    const calc = censoService.calcularFilaDiaria(datos);

    document.getElementById('lblTotalIngresos').textContent = `Total: ${calc.total_ingresos}`;
    document.getElementById('lblTotalEgresos').textContent = `Total: ${calc.total_egresos}`;
    document.getElementById('kpiSaldoSiguiente').textContent = calc.saldo_siguiente;
    document.getElementById('kpiCamasLibres').textContent = calc.camas_libres;
    document.getElementById('kpiOcupacion').textContent = `${calc.porcentaje_ocupacion}%`;
}

async function guardarFormulario() {
    const btn = document.getElementById('btnGuardarCenso');
    const msgSuccess = document.getElementById('msgSuccess');
    const msgError = document.getElementById('msgError');

    msgSuccess.style.display = 'none';
    msgError.style.display = 'none';

    const datos = obtenerValoresFormulario();
    const calc = censoService.calcularFilaDiaria(datos);

    if (calc.saldo_siguiente < 0) {
        msgError.textContent = 'Error lógico: Los egresos no pueden ser mayores que el saldo anterior más los ingresos.';
        msgError.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    if (!datos.responsable_registro || datos.responsable_registro.length < 5) {
        msgError.textContent = 'Por favor, ingrese el nombre completo de la enfermera(o) responsable del censo.';
        msgError.style.display = 'block';
        document.getElementById('responsable_registro').focus();
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Guardando en Supabase...';
    uiLoader.show('Procesando...', 'Guardando censo diario en la base de datos');

    try {
        await censoService.guardarCenso(datos);
        document.getElementById('badgeEstado').textContent = 'Guardado ✓';
        msgSuccess.textContent = `Censo diario guardado correctamente por ${datos.responsable_registro}.`;
        msgSuccess.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
        msgError.textContent = 'Error al guardar: ' + err.message;
        msgError.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
        uiLoader.hide(true);
        btn.disabled = false;
        btn.textContent = 'Guardar Censo Diario';
    }
}

iniciarApp();