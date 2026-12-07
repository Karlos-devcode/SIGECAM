import { supabase } from '../config/supabaseClient.js';
import { censoService } from './censoService.js';

export const reporteService = {
    // 1. Consolidado Diario Institucional (Todos los servicios en una fecha)
    async obtenerConsolidadoDiario(fecha) {
        const servicios = await censoService.listarServicios();
        const { data: censos, error } = await supabase
            .from('censo_diario')
            .select('*')
            .eq('fecha', fecha);

        if (error) throw error;

        const listaCensos = censos || [];
        const mapaCensos = new Map(listaCensos.map(c => [c.servicio_id, c]));

        return servicios.map(s => {
            const dotacion = Number(s.dotacion_fija || 0);
            const reg = mapaCensos.get(s.id);

            if (!reg) {
                return {
                    servicio_id: s.id,
                    servicio: s.nombre,
                    bloque: s.bloques_servicios?.nombre || `BLOQUE ${s.bloque_id || 'OTROS'}`,
                    tipo_recurso: s.tipo_recurso || 'CAMAS',
                    dotacion_fija: dotacion,
                    operativas: dotacion,
                    ocupadas: 0,
                    aislados: 0,
                    libres: dotacion,
                    bloqueadas: 0,
                    motivo_bloqueo: '',
                    sobre_demanda: 0,
                    porcentaje: '0.0',
                    responsable: 'Pendiente',
                    reportado: false
                };
            }

            const calc = censoService.calcularFilaDiaria(reg);
            return {
                servicio_id: s.id,
                servicio: s.nombre,
                bloque: s.bloques_servicios?.nombre || `BLOQUE ${s.bloque_id || 'OTROS'}`,
                tipo_recurso: s.tipo_recurso || 'CAMAS',
                dotacion_fija: dotacion,
                operativas: Number(reg.camas_operativas ?? dotacion),
                ocupadas: calc.saldo_siguiente,
                aislados: Number(reg.pacientes_aislados || 0),
                libres: calc.camas_libres,
                bloqueadas: Number(reg.camas_bloqueadas || 0),
                motivo_bloqueo: reg.motivo_bloqueo || '',
                sobre_demanda: Number(reg.sobre_demanda || 0),
                porcentaje: calc.porcentaje_ocupacion,
                responsable: reg.responsable_registro || 'Sin registrar',
                reportado: true
            };
        });
    },

    // 2. Hoja de Trabajo Mensual de un Servicio (Mes YYYY-MM)
    async obtenerHojaMensualServicio(servicioId, anioMes) {
        const fechaInicio = `${anioMes}-01`;
        const [anio, mes] = anioMes.split('-').map(Number);
        const ultimoDia = new Date(anio, mes, 0).getDate();
        const fechaFin = `${anioMes}-${String(ultimoDia).padStart(2, '0')}`;

        const { data, error } = await supabase
            .from('censo_diario')
            .select('*')
            .eq('servicio_id', servicioId)
            .gte('fecha', fechaInicio)
            .lte('fecha', fechaFin)
            .order('fecha', { ascending: true });

        if (error) throw error;

        const registros = data || [];
        const filas = registros.map(r => ({
            ...r,
            calculado: censoService.calcularFilaDiaria(r)
        }));

        const indicadores = censoService.calcularIndicadoresMensuales(registros);
        return { filas, indicadores };
    },

    // 3. Matriz Mensual por Bloque Gerencial (Réplica de cuadros UCI / Hospitalización)
    async obtenerMatrizMensualBloque(bloqueId, anioMes) {
        const fechaInicio = `${anioMes}-01`;
        const [anio, mes] = anioMes.split('-').map(Number);
        const ultimoDia = new Date(anio, mes, 0).getDate();
        const fechaFin = `${anioMes}-${String(ultimoDia).padStart(2, '0')}`;

        const servicios = await censoService.listarServicios();
        const idsBloque = servicios.filter(s => s.bloque_id === bloqueId).map(s => s.id);

        if (idsBloque.length === 0) return { dias: [], promedioMensual: '0.0' };

        const { data, error } = await supabase
            .from('censo_diario')
            .select('*')
            .in('servicio_id', idsBloque)
            .gte('fecha', fechaInicio)
            .lte('fecha', fechaFin);

        if (error) throw error;

        const porFecha = {};
        (data || []).forEach(r => {
            if (!porFecha[r.fecha]) porFecha[r.fecha] = { ocupadas: 0, operativas: 0 };
            const calc = censoService.calcularFilaDiaria(r);
            porFecha[r.fecha].ocupadas += calc.saldo_siguiente;
            porFecha[r.fecha].operativas += Number(r.camas_operativas || 0);
        });

        const dias = Object.keys(porFecha).sort().map(fecha => {
            const { ocupadas, operativas } = porFecha[fecha];
            const pct = operativas > 0 ? ((ocupadas / operativas) * 100).toFixed(1) : '0.0';
            return { fecha, ocupadas, operativas, porcentaje: pct };
        });

        const sumaPct = dias.reduce((acc, d) => acc + parseFloat(d.porcentaje), 0);
        const promedioMensual = dias.length > 0 ? (sumaPct / dias.length).toFixed(1) : '0.0';

        return { dias, promedioMensual };
    },

    // 4. Datos desglosados día por día (1 al 31) para Cuadros Excel de Hospitalización y UCI/UCIN
    async obtenerDatosCuadrosMensuales(anioMes) {
        const [anio, mes] = anioMes.split('-').map(Number);
        const ultimoDia = new Date(anio, mes, 0).getDate();
        const fechaInicio = `${anioMes}-01`;
        const fechaFin = `${anioMes}-${String(ultimoDia).padStart(2, '0')}`;

        const servicios = await censoService.listarServicios();
        const { data: censos, error } = await supabase
            .from('censo_diario')
            .select('*')
            .gte('fecha', fechaInicio)
            .lte('fecha', fechaFin);

        if (error) throw error;

        const listaCensos = censos || [];

        const clasificarServicio = (s) => {
            const nom = (s.nombre || '').toUpperCase();
            const tipo = (s.tipo_recurso || '').toUpperCase();

            if (nom.includes('INTERMEDIOS NEONATAL') || nom.includes('UCIN NEONATAL')) return 'UCIN_NEONA';
            if (nom.includes('INTERMEDIOS ADULTOS') || nom.includes('QUEMADOS')) return 'UCIN_ADULTO';
            if (nom.includes('UCI NEONATAL')) return 'UCI_NEONA';
            if (nom.includes('UCI PEDIATRICO')) return 'UCI_PEDIA';
            if (nom.includes('UCI ADULTOS')) return 'UCI_ADULTO';

            if (
                nom.includes('PEDIATRIA') ||
                nom.includes('ONCOPEDIATRIA') ||
                tipo.includes('PEDIATRICAS') ||
                tipo === 'CUNAS'
            ) {
                return 'HOSPI_PEDIA';
            }
            return 'HOSPI_ADULTO';
        };

        const mapaServicios = new Map(servicios.map(s => [s.id, clasificarServicio(s)]));

        const diasMes = [];
        for (let d = 1; d <= ultimoDia; d++) {
            const fechaStr = `${anioMes}-${String(d).padStart(2, '0')}`;
            const fechaVisual = `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`;

            const fila = {
                fechaVisual,
                HOSPI_ADULTO: { oper: 0, libre: 0, ocupa: 0 },
                HOSPI_PEDIA:  { oper: 0, libre: 0, ocupa: 0 },
                UCI_ADULTO:   { oper: 0, libre: 0, ocupa: 0 },
                UCI_PEDIA:    { oper: 0, libre: 0, ocupa: 0 },
                UCI_NEONA:    { oper: 0, libre: 0, ocupa: 0 },
                UCIN_ADULTO:  { oper: 0, libre: 0, ocupa: 0 },
                UCIN_NEONA:   { oper: 0, libre: 0, ocupa: 0 }
            };

            const censosDia = listaCensos.filter(c => c.fecha === fechaStr);
            censosDia.forEach(reg => {
                const cat = mapaServicios.get(reg.servicio_id);
                if (!cat) return;
                const calc = censoService.calcularFilaDiaria(reg);
                fila[cat].oper += Number(reg.camas_operativas || 0);
                fila[cat].libre += calc.camas_libres;
                fila[cat].ocupa += calc.saldo_siguiente;
            });

            diasMes.push(fila);
        }

        return diasMes;
    }
};