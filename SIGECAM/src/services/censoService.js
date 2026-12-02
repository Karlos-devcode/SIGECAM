import { supabase } from '../config/supabaseClient.js';

function restarUnDiaISO(fechaISO) {
    const [anio, mes, dia] = fechaISO.split('-').map(Number);
    const utcDate = new Date(Date.UTC(anio, mes - 1, dia - 1));
    return utcDate.toISOString().split('T')[0];
}

export const censoService = {
    // Listar todos los servicios activos ordenados por bloque y nombre
    async listarServicios() {
        const { data, error } = await supabase
            .from('servicios')
            .select(`
                id,
                nombre,
                bloque_id,
                tipo_recurso,
                dotacion_fija,
                bloques_servicios ( id, nombre )
            `)
            .order('id', { ascending: true });

        if (error) throw error;
        return data || [];
    },

    // Obtener censo de un servicio en una fecha (si no existe, arrastra saldo del día anterior)
    async obtenerCensoPorFecha(servicioId, fecha) {
        const fechaAyer = restarUnDiaISO(fecha);

        // Una sola consulta trae el registro de hoy y el de ayer (si existen)
        const { data: filas, error } = await supabase
            .from('censo_diario')
            .select('*')
            .eq('servicio_id', servicioId)
            .gte('fecha', fechaAyer)
            .lte('fecha', fecha);

        if (error) throw error;

        const lista = filas || [];
        const registroHoy = lista.find(r => r.fecha === fecha);
        if (registroHoy) {
            return { esNuevo: false, registro: registroHoy };
        }

        const ayer = lista.find(r => r.fecha === fechaAyer);
        let saldoArrastrado = 0;
        let operativasArrastradas = null;

        if (ayer) {
            const calcAyer = this.calcularFilaDiaria(ayer);
            saldoArrastrado = calcAyer.saldo_siguiente;
            operativasArrastradas = ayer.camas_operativas;
        }

        return {
            esNuevo: true,
            registro: {
                saldo_anterior: saldoArrastrado,
                camas_operativas: operativasArrastradas,
                camas_bloqueadas: 0,
                motivo_bloqueo: '',
                ingresos_admision: 0,
                ingresos_transferencia: 0,
                egresos_altas: 0,
                egresos_defunciones: 0,
                egresos_transferencia: 0,
                egresos_referidos: 0,
                ingresos_egresos_mismo_dia: 0,
                pacientes_aislados: 0,
                camas_aislados_disponibles: 0,
                sobre_demanda: 0,
                estancias_egresos: 0,
                responsable_registro: ''
            }
        };
    },

    // Guardar o actualizar el censo diario de un servicio
    async guardarCenso(datos) {
        const payload = {
            fecha: datos.fecha,
            servicio_id: datos.servicio_id,
            usuario_id: datos.usuario_id,
            saldo_anterior: Number(datos.saldo_anterior || 0),
            camas_operativas: Number(datos.camas_operativas || 0),
            camas_bloqueadas: Number(datos.camas_bloqueadas || 0),
            motivo_bloqueo: datos.motivo_bloqueo || '',
            ingresos_admision: Number(datos.ingresos_admision || 0),
            ingresos_transferencia: Number(datos.ingresos_transferencia || 0),
            egresos_altas: Number(datos.egresos_altas || 0),
            egresos_defunciones: Number(datos.egresos_defunciones || 0),
            egresos_transferencia: Number(datos.egresos_transferencia || 0),
            egresos_referidos: Number(datos.egresos_referidos || 0),
            ingresos_egresos_mismo_dia: Number(datos.ingresos_egresos_mismo_dia || 0),
            pacientes_aislados: Number(datos.pacientes_aislados || 0),
            camas_aislados_disponibles: Number(datos.camas_aislados_disponibles || 0),
            sobre_demanda: Number(datos.sobre_demanda || 0),
            estancias_egresos: Number(datos.estancias_egresos || 0),
            responsable_registro: datos.responsable_registro || ''
        };

        const { data, error } = await supabase
            .from('censo_diario')
            .upsert(payload, { onConflict: 'fecha,servicio_id' })
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    // Cálculos diarios estándar de censo hospitalario
    calcularFilaDiaria(reg) {
        const saldoAnterior = Number(reg.saldo_anterior || 0);
        const camasOperativas = Number(reg.camas_operativas || 0);

        const totalIngresos =
            Number(reg.ingresos_admision || 0) +
            Number(reg.ingresos_transferencia || 0);

        const totalEgresos =
            Number(reg.egresos_altas || 0) +
            Number(reg.egresos_defunciones || 0) +
            Number(reg.egresos_transferencia || 0) +
            Number(reg.egresos_referidos || 0);

        const saldoSiguiente = saldoAnterior + totalIngresos - totalEgresos;
        const camasLibres = Math.max(0, camasOperativas - saldoSiguiente);
        const porcentajeOcupacion = camasOperativas > 0
            ? ((saldoSiguiente / camasOperativas) * 100).toFixed(1)
            : '0.0';

        return {
            total_ingresos: totalIngresos,
            total_egresos: totalEgresos,
            saldo_siguiente: saldoSiguiente,
            camas_libres: camasLibres,
            porcentaje_ocupacion: porcentajeOcupacion
        };
    },

    // Indicadores estadísticos mensuales (Hoja de Trabajo N° 01)
    calcularIndicadoresMensuales(filas = []) {
        if (!filas.length) {
            return {
                porcentaje_ocupacion: '0.0',
                promedio_estancia: '0.0',
                rendimiento_cama: '0.0',
                intervalo_sustitucion: '0.0'
            };
        }

        let sumaCamasDiasOcupadas = 0;
        let sumaCamasDiasDisponibles = 0;
        let sumaDiasCamasOperativas = 0;
        let totalEgresosMes = 0;
        let totalEstanciasEgresos = 0;

        filas.forEach(r => {
            const calc = this.calcularFilaDiaria(r);
            const oper = Number(r.camas_operativas || 0);
            const ocup = Number(calc.saldo_siguiente || 0);
            const libres = Number(calc.camas_libres || 0);

            sumaCamasDiasOcupadas += ocup;
            sumaCamasDiasDisponibles += libres;
            sumaDiasCamasOperativas += oper;
            totalEgresosMes += calc.total_egresos;
            totalEstanciasEgresos += Number(r.estancias_egresos || 0);
        });

        const pctOcupacion = sumaDiasCamasOperativas > 0
            ? ((sumaCamasDiasOcupadas / sumaDiasCamasOperativas) * 100).toFixed(1)
            : '0.0';

        const promedioEstancia = totalEgresosMes > 0
            ? (totalEstanciasEgresos / totalEgresosMes).toFixed(1)
            : '0.0';

        const promedioCamasOperativas = sumaDiasCamasOperativas / filas.length;
        const rendimientoCama = promedioCamasOperativas > 0
            ? (totalEgresosMes / promedioCamasOperativas).toFixed(1)
            : '0.0';

        const intervaloSustitucion = totalEgresosMes > 0
            ? (sumaCamasDiasDisponibles / totalEgresosMes).toFixed(1)
            : '0.0';

        return {
            porcentaje_ocupacion: pctOcupacion,
            promedio_estancia: promedioEstancia,
            rendimiento_cama: rendimientoCama,
            intervalo_sustitucion: intervaloSustitucion
        };
    }
};