import { reporteService } from '../services/reporteService.js';
import { censoService } from '../services/censoService.js';
import { uiLoader } from './loader.js';

let chartBloques = null;
let datosConsolidadoActual = [];

export async function iniciarDashboard() {
    const hoy = new Date().toISOString().split('T')[0];
    const mesActual = hoy.slice(0, 7);

    document.getElementById('dashFecha').value = hoy;
    document.getElementById('dashMes').value = mesActual;

    // Llenar selector de servicios para la Hoja Mensual
    const servicios = await censoService.listarServicios();
    const selServ = document.getElementById('dashServicio');
    selServ.innerHTML = '';
    servicios.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `${s.nombre} (${s.tipo_recurso})`;
        selServ.appendChild(opt);
    });

    document.getElementById('dashFecha').addEventListener('change', cargarVistaDiaria);
    document.getElementById('dashMes').addEventListener('change', cargarVistaMensual);
    document.getElementById('dashServicio').addEventListener('change', cargarVistaMensual);
    document.getElementById('dashBloque').addEventListener('change', cargarVistaMensual);
    document.getElementById('btnExportarExcel')?.addEventListener('click', exportarConsolidadoExcel);
    document.getElementById('btnExportarPDF')?.addEventListener('click', exportarConsolidadoPDF);
    document.getElementById('btnExcelHospi')?.addEventListener('click', () => exportarCuadroMensualExcel('HOSPI'));
    document.getElementById('btnExcelUci')?.addEventListener('click', () => exportarCuadroMensualExcel('UCI'));

    await cargarVistaDiaria();
    await cargarVistaMensual();
}

async function cargarVistaDiaria() {
    const fecha = document.getElementById('dashFecha').value;
    if (!fecha) return;

    uiLoader.show('Procesando...', 'Cargando disponibilidad diaria');
    try {
        datosConsolidadoActual = await reporteService.obtenerConsolidadoDiario(fecha);

        // KPIs Globales
        const totalOper = datosConsolidadoActual.reduce((acc, r) => acc + Number(r.operativas || 0), 0);
        const totalOcup = datosConsolidadoActual.reduce((acc, r) => acc + Number(r.ocupadas || 0), 0);
        const totalLibres = datosConsolidadoActual.reduce((acc, r) => acc + Number(r.libres || 0), 0);
        const criticos = datosConsolidadoActual.filter(r => parseFloat(r.porcentaje) >= 90).length;
        const pctGlobal = totalOper > 0 ? ((totalOcup / totalOper) * 100).toFixed(1) : '0.0';

        document.getElementById('dKpiOcupacion').textContent = `${pctGlobal}%`;
        document.getElementById('dKpiLibres').textContent = totalLibres;
        document.getElementById('dKpiCriticos').textContent = criticos;

        // Agrupar por Bloque para el Gráfico
        const bloquesMap = {};
        datosConsolidadoActual.forEach(r => {
            if (!bloquesMap[r.bloque]) bloquesMap[r.bloque] = { oper: 0, ocup: 0 };
            bloquesMap[r.bloque].oper += Number(r.operativas || 0);
            bloquesMap[r.bloque].ocup += Number(r.ocupadas || 0);
        });

        const etiquetas = Object.keys(bloquesMap);
        const porcentajes = etiquetas.map(b => {
            const { oper, ocup } = bloquesMap[b];
            return oper > 0 ? Number(((ocup / oper) * 100).toFixed(1)) : 0;
        });

        renderizarGrafico(etiquetas, porcentajes);
        renderizarTablaDiaria(datosConsolidadoActual);
    } finally {
        uiLoader.hide(true);
    }
}

function renderizarGrafico(labels, data) {
    const canvas = document.getElementById('graficoBloques');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (chartBloques) chartBloques.destroy();

    chartBloques = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: '% Ocupación por Bloque',
                data,
                backgroundColor: data.map(v => v >= 90 ? '#EF4444' : (v >= 80 ? '#F59E0B' : '#0284C7')),
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            scales: {
                y: { beginAtZero: true, max: 110, ticks: { callback: v => v + '%' } }
            },
            plugins: { legend: { display: false } }
        }
    });
}

function renderizarTablaDiaria(lista) {
    const tbody = document.getElementById('tbodyConsolidado');
    if (!tbody) return;
    tbody.innerHTML = '';

    const grupos = new Map();
    lista.forEach(item => {
        const claveGrupo = item.bloque || 'OTROS';
        if (!grupos.has(claveGrupo)) {
            grupos.set(claveGrupo, []);
        }
        grupos.get(claveGrupo).push(item);
    });

    grupos.forEach((items, nombreGrupo) => {
        const subOper = items.reduce((acc, r) => acc + Number(r.operativas || 0), 0);
        const subOcup = items.reduce((acc, r) => acc + Number(r.ocupadas || 0), 0);
        const subLibre = items.reduce((acc, r) => acc + Number(r.libres || 0), 0);
        const subPct = subOper > 0 ? ((subOcup / subOper) * 100).toFixed(1) : '0.0';

        const trGrupo = document.createElement('tr');
        trGrupo.style.backgroundColor = '#E0F2FE';
        trGrupo.style.borderTop = '2px solid #0284C7';
        trGrupo.style.borderBottom = '1px solid #BAE6FD';
        trGrupo.innerHTML = `
            <td style="color:#0F4C81; font-weight:800; font-size:0.82rem;">
                ▸ ${nombreGrupo} <span style="font-weight:500; color:#475569;">(${items.length})</span>
            </td>
            <td style="text-align:center; font-weight:700; color:#0F4C81;">${subOper}</td>
            <td style="text-align:center; font-weight:800; color:#0F4C81;">${subOcup}</td>
            <td style="text-align:center; font-weight:700; color:#0F4C81;">${subLibre}</td>
            <td style="text-align:center; font-weight:800; color:#0F4C81;">${subPct}%</td>
        `;
        tbody.appendChild(trGrupo);

        items.forEach(r => {
            const pct = parseFloat(r.porcentaje);
            const colorBadge = pct >= 90
                ? '#FEE2E2; color:#991B1B'
                : (pct >= 80 ? '#FEF3C7; color:#92400E' : '#F1F5F9; color:#334155');

            const estadoResp = r.reportado
                ? `<span style="color:#0284C7;">Resp: ${r.responsable}</span>`
                : `<span style="color:#DC2626;">Pendiente</span>`;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="padding-left:0.9rem;">
                    <strong style="font-size:0.84rem;">${r.servicio}</strong><br>
                    <small style="color:#64748B; font-size:0.72rem;">${r.tipo_recurso} · ${estadoResp}</small>
                </td>
                <td style="text-align:center">${r.operativas}</td>
                <td style="text-align:center"><strong>${r.ocupadas}</strong></td>
                <td style="text-align:center">${r.libres}</td>
                <td style="text-align:center">
                    <span style="background:${colorBadge}; padding:2px 7px; border-radius:10px; font-weight:700; font-size:0.76rem;">
                        ${r.porcentaje}%
                    </span>
                </td>
            `;
            tbody.appendChild(tr);
        });
    });
}

async function cargarVistaMensual() {
    const anioMes = document.getElementById('dashMes').value;
    const servicioId = parseInt(document.getElementById('dashServicio').value, 10);
    const bloqueId = parseInt(document.getElementById('dashBloque').value, 10);
    if (!anioMes) return;

    uiLoader.show('Procesando...', 'Calculando indicadores y matriz mensual');
    try {
        if (servicioId) {
            const { indicadores } = await reporteService.obtenerHojaMensualServicio(servicioId, anioMes);
            document.getElementById('indOcupacion').textContent = `${indicadores.porcentaje_ocupacion}%`;
            document.getElementById('indEstancia').textContent = indicadores.promedio_estancia;
            document.getElementById('indRendimiento').textContent = indicadores.rendimiento_cama;
            document.getElementById('indSustitucion').textContent = indicadores.intervalo_sustitucion;
        }

        if (bloqueId) {
            const { dias, promedioMensual } = await reporteService.obtenerMatrizMensualBloque(bloqueId, anioMes);
            document.getElementById('lblPromedioBloque').textContent = `Promedio Mes: ${promedioMensual}%`;

            const tbody = document.getElementById('tbodyMatrizBloque');
            tbody.innerHTML = '';
            dias.forEach(d => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${d.fecha}</td>
                    <td style="text-align:center">${d.ocupadas}</td>
                    <td style="text-align:center">${d.operativas}</td>
                    <td style="text-align:center"><strong>${d.porcentaje}%</strong></td>
                `;
                tbody.appendChild(tr);
            });
        }
    } finally {
        uiLoader.hide(true);
    }
}

async function exportarConsolidadoExcel() {
    if (!datosConsolidadoActual.length) return;

    uiLoader.show('Procesando...', 'Generando Excel Consolidado Diario');
    try {
        const fechaStr = document.getElementById('dashFecha').value;
        const [anio, mes, dia] = fechaStr.split('-');
        const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
        const fechaFormateada = `${dia} DE ${meses[parseInt(mes, 10) - 1]} DEL ${anio}`;

        const workbook = new ExcelJS.Workbook();
        const ws = workbook.addWorksheet('Disponibilidad', {
            pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
        });

        ws.columns = [
            { width: 4.5 },
            { width: 32 },
            { width: 17 },
            { width: 11 },
            { width: 12 },
            { width: 10 },
            { width: 10 },
            { width: 12 },
            { width: 14 },
            { width: 12 }
        ];

        const bordeFino = {
            top: { style: 'thin', color: { argb: 'FF000000' } },
            left: { style: 'thin', color: { argb: 'FF000000' } },
            bottom: { style: 'thin', color: { argb: 'FF000000' } },
            right: { style: 'thin', color: { argb: 'FF000000' } }
        };

        ws.mergeCells('A1:J1');
        const cTitulo = ws.getCell('A1');
        cTitulo.value = 'DISPONIBILIDAD DE CAMAS HOSPITAL REGIONAL DEL CUSCO';
        cTitulo.font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF000000' } };
        cTitulo.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(1).height = 22;

        ws.mergeCells('A2:J2');
        const cSubtitulo = ws.getCell('A2');
        cSubtitulo.value = `DEPARTAMENTO DE ENFERMERIA:                  ${fechaFormateada}`;
        cSubtitulo.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F4C81' } };
        cSubtitulo.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(2).height = 20;

        ws.mergeCells('A4:B5');
        ws.getCell('A4').value = 'SERVICIOS';

        ws.mergeCells('C4:C5');
        ws.getCell('C4').value = 'CAMAS/CUNAS';

        ws.mergeCells('D4:D5');
        ws.getCell('D4').value = 'TOTAL DE\nCAMAS';

        ws.mergeCells('E4:E5');
        ws.getCell('E4').value = 'CAMAS\nOPERATIVAS';

        ws.mergeCells('F4:G4');
        ws.getCell('F4').value = 'CAMAS OCUPADAS';
        ws.getCell('F5').value = 'OCUPADO';
        ws.getCell('G5').value = 'AISLADOS';

        ws.mergeCells('H4:I4');
        ws.getCell('H4').value = 'CAMAS DISPONIBLES';
        ws.getCell('H5').value = 'DISPONIBLES';
        ws.getCell('I5').value = 'AISLADOS';

        ws.mergeCells('J4:J5');
        ws.getCell('J4').value = 'SOBRE\nDEMANDA\nCAMAS';

        [4, 5].forEach(r => {
            ws.getRow(r).height = 22;
            for (let c = 1; c <= 10; c++) {
                const cell = ws.getRow(r).getCell(c);
                cell.font = { name: 'Arial', size: 8.5, bold: true };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                cell.border = bordeFino;
            }
        });

        const configBloques = [
            {
                etiquetaVertical: 'HOSPITALIZACION',
                match: b => b.includes('HOSPITALIZACION'),
                colorFila: 'FFFFFFFF',
                colorLateral: 'FFFFFFFF',
                textoTotal: (oper) => `${oper} camas`
            },
            {
                etiquetaVertical: 'CUIDADOS\nCRITICOS',
                match: b => b.includes('UCI'),
                colorFila: 'FFFFFFFF',
                colorLateral: 'FFFFFFFF',
                textoTotal: (oper) => `${oper} camas`
            },
            {
                etiquetaVertical: 'EMERGENCIA',
                match: b => b.includes('EMERGENCIA'),
                colorFila: 'FFFFFFFF',
                colorLateral: 'FFFFFFFF',
                textoTotal: (oper) => `${Math.max(0, oper - 2)} Camas de observacion/2 Camas traumashock`
            },
            {
                etiquetaVertical: 'ATENCION\nAMBULATORIA',
                match: b => b.includes('AMBULATORIA'),
                colorFila: 'FFFFFFFF',
                colorLateral: 'FFFFFFFF',
                textoTotal: (oper) => `${oper} Sillones de atencion ambulatoria`
            },
            {
                etiquetaVertical: 'CENTRO\nQUIRURGICO Y\nRECUPERACION',
                match: b => b.includes('CENTRO QUIRURGICO'),
                colorFila: 'FFFFFFFF',
                colorLateral: 'FFFFFFFF',
                textoTotal: () => '7 Salas y 8 camillas en URPA'
            }
        ];

        let filaActual = 6;

        configBloques.forEach(bloqueCfg => {
            const items = datosConsolidadoActual.filter(d => bloqueCfg.match(d.bloque));
            if (items.length === 0) return;

            const filaInicioBloque = filaActual;

            items.forEach(item => {
                const row = ws.getRow(filaActual);
                row.height = 17;

                let obsColI = '';
                if (item.motivo_bloqueo) {
                    obsColI = item.motivo_bloqueo;
                } else if (item.bloqueadas > 0) {
                    obsColI = `${item.bloqueadas} bloqueada`;
                }

                row.getCell(2).value = item.servicio;
                row.getCell(3).value = item.tipo_recurso;
                row.getCell(4).value = Number(item.dotacion_fija);
                row.getCell(5).value = Number(item.operativas);
                row.getCell(6).value = Number(item.ocupadas);
                row.getCell(7).value = item.aislados > 0 ? Number(item.aislados) : '';
                row.getCell(8).value = Number(item.libres);
                row.getCell(9).value = obsColI;
                row.getCell(10).value = item.sobre_demanda > 0 ? Number(item.sobre_demanda) : '';

                for (let c = 2; c <= 10; c++) {
                    const cell = row.getCell(c);
                    cell.font = { name: 'Arial', size: 8.5 };
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bloqueCfg.colorFila } };
                    cell.border = bordeFino;
                    cell.alignment = {
                        horizontal: (c === 2 || c === 9) ? 'left' : 'center',
                        vertical: 'middle'
                    };
                }
                filaActual++;
            });

            const filaFinBloque = filaActual - 1;

            ws.mergeCells(`A${filaInicioBloque}:A${filaFinBloque}`);
            const cellLateral = ws.getCell(`A${filaInicioBloque}`);
            cellLateral.value = bloqueCfg.etiquetaVertical;
            cellLateral.font = { name: 'Arial', size: 8, bold: true };
            cellLateral.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bloqueCfg.colorLateral } };
            cellLateral.alignment = { textRotation: 90, horizontal: 'center', vertical: 'middle', wrapText: true };
            for (let r = filaInicioBloque; r <= filaFinBloque; r++) {
                ws.getRow(r).getCell(1).border = bordeFino;
            }

            const rowTotal = ws.getRow(filaActual);
            rowTotal.height = 18;
            const sumaOper = items.reduce((acc, x) => acc + Number(x.operativas), 0);

            ws.mergeCells(`A${filaActual}:B${filaActual}`);
            rowTotal.getCell(1).value = 'TOTAL';
            rowTotal.getCell(3).value = bloqueCfg.textoTotal(sumaOper);
            rowTotal.getCell(4).value = { formula: `SUM(D${filaInicioBloque}:D${filaFinBloque})` };
            rowTotal.getCell(5).value = { formula: `SUM(E${filaInicioBloque}:E${filaFinBloque})` };
            rowTotal.getCell(6).value = { formula: `SUM(F${filaInicioBloque}:F${filaFinBloque})` };
            rowTotal.getCell(7).value = { formula: `SUM(G${filaInicioBloque}:G${filaFinBloque})` };
            rowTotal.getCell(8).value = { formula: `SUM(H${filaInicioBloque}:H${filaFinBloque})` };
            rowTotal.getCell(10).value = { formula: `SUM(J${filaInicioBloque}:J${filaFinBloque})` };

            for (let c = 1; c <= 10; c++) {
                const cell = rowTotal.getCell(c);
                cell.font = { name: 'Arial', size: 8.5, bold: true };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
                cell.border = bordeFino;
                cell.alignment = {
                    horizontal: c === 3 ? 'left' : 'center',
                    vertical: 'middle'
                };
            }
            filaActual++;
        });

        filaActual += 2;
        ws.mergeCells(`G${filaActual}:J${filaActual + 2}`);
        const cellFirma = ws.getCell(`G${filaActual}`);
        cellFirma.value = '_____________________________________\nFIRMA Y SELLO DE SUPERVISORAS';
        cellFirma.font = { name: 'Arial', size: 8.5, bold: true };
        cellFirma.alignment = { horizontal: 'center', vertical: 'bottom', wrapText: true };

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Disponibilidad_Camas_HRC_${fechaStr}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
    } finally {
        uiLoader.hide(true);
    }
}

async function exportarCuadroMensualExcel(tipo) {
    const anioMes = document.getElementById('dashMes').value;
    if (!anioMes) return;

    uiLoader.show('Procesando...', `Generando Cuadro Mensual ${tipo === 'HOSPI' ? 'Hospitalización' : 'UCI / UCIN'}`);
    try {
        const [anio, mes] = anioMes.split('-');
        const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
        const nombreMes = meses[parseInt(mes, 10) - 1];

        const diasMes = await reporteService.obtenerDatosCuadrosMensuales(anioMes);

        const workbook = new ExcelJS.Workbook();
        const ws = workbook.addWorksheet(tipo === 'HOSPI' ? 'HOSPITALIZACION' : 'UCI_UCIN', {
            pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
        });

        const bordeFino = {
            top: { style: 'thin', color: { argb: 'FF000000' } },
            left: { style: 'thin', color: { argb: 'FF000000' } },
            bottom: { style: 'thin', color: { argb: 'FF000000' } },
            right: { style: 'thin', color: { argb: 'FF000000' } }
        };
        const bordeGruesoDer = { ...bordeFino, right: { style: 'medium', color: { argb: 'FF000000' } } };

        const colorCelesteHeader = 'FF00B0F0';
        const colorCremaOper = 'FFFFF2CC';
        const colorRosaLibre = 'FFF4CCCC';
        const colorVerdeOcupa = 'FFD9EAD3';

        ws.mergeCells('A1:A2');
        const cMes = ws.getCell('A1');
        cMes.value = nombreMes;
        cMes.font = { name: 'Arial', size: 12, bold: true };
        cMes.alignment = { horizontal: 'center', vertical: 'middle' };

        ws.getRow(1).height = 22;
        ws.getRow(2).height = 38;

        if (tipo === 'HOSPI') {
            ws.columns = [
                { width: 13 },
                { width: 10 }, { width: 9 }, { width: 10 },
                { width: 10 }, { width: 9 }, { width: 10 },
                { width: 9 },
                { width: 9 },
                { width: 9 },
                { width: 10 }
            ];

            ws.mergeCells('B1:G1');
            const h1 = ws.getCell('B1');
            h1.value = 'HOSPITALIZACIÓN';
            h1.font = { name: 'Arial', size: 11, bold: true };
            h1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorCelesteHeader } };
            h1.alignment = { horizontal: 'center', vertical: 'middle' };
            for (let c = 2; c <= 7; c++) ws.getRow(1).getCell(c).border = bordeFino;

            const subHeaders = [
                '',
                'HOSPI\nADULTO\nOPERATI', 'HOSPI\nADULT\nO', 'HOSPI\nADULTO\nOCUPA',
                'HOSPI\nPEDIA\nOPERAT', 'HOSP\nI\nPEDIA', 'HOSPI\nPEDIA\nOCUPA',
                'Num\nOCUP', 'Den\nOPER', 'TOTAL'
            ];

            subHeaders.forEach((txt, idx) => {
                if (idx === 0) return;
                const cell = ws.getRow(2).getCell(idx + 1);
                cell.value = txt;
                cell.font = { name: 'Arial', size: 8.5, bold: true };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                if (idx >= 2 && idx <= 7) {
                    cell.border = (idx === 4 || idx === 7) ? bordeGruesoDer : bordeFino;
                    const mod = (idx - 2) % 3;
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: mod === 0 ? colorCremaOper : (mod === 1 ? colorRosaLibre : colorVerdeOcupa) }
                    };
                }
            });

            diasMes.forEach((d, i) => {
                const rNum = i + 3;
                const row = ws.getRow(rNum);
                row.height = 17;

                row.getCell(1).value = d.fechaVisual;
                row.getCell(1).font = { name: 'Arial', size: 9 };
                row.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };

                const vals = [
                    d.HOSPI_ADULTO.oper, d.HOSPI_ADULTO.libre, d.HOSPI_ADULTO.ocupa,
                    d.HOSPI_PEDIA.oper, d.HOSPI_PEDIA.libre, d.HOSPI_PEDIA.ocupa
                ];

                vals.forEach((v, idx) => {
                    const cIdx = idx + 2;
                    const cell = row.getCell(cIdx);
                    cell.value = v;
                    const mod = idx % 3;
                    cell.font = { name: 'Arial', size: 9.5, bold: mod === 0 };
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    cell.border = (cIdx === 4 || cIdx === 7) ? bordeGruesoDer : bordeFino;
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: mod === 0 ? colorCremaOper : (mod === 1 ? colorRosaLibre : colorVerdeOcupa) }
                    };
                });

                row.getCell(8).value = { formula: `D${rNum}+G${rNum}` };
                row.getCell(8).font = { name: 'Arial', size: 9.5 };
                row.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };

                row.getCell(9).value = { formula: `B${rNum}+E${rNum}` };
                row.getCell(9).font = { name: 'Arial', size: 9.5 };
                row.getCell(9).alignment = { horizontal: 'right', vertical: 'middle' };

                row.getCell(10).value = { formula: `IF(I${rNum}>0,ROUND((H${rNum}/I${rNum})*100,1),0)` };
                row.getCell(10).font = { name: 'Arial', size: 9.5, bold: true };
                row.getCell(10).numFmt = '0.0';
                row.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
            });

            const filaFin = diasMes.length + 2;
            const cProm = ws.getCell('K18');
            cProm.value = { formula: `ROUND(AVERAGE(J3:J${filaFin}),1)` };
            cProm.font = { name: 'Arial', size: 12, bold: true };
            cProm.numFmt = '0.0';
            cProm.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
            ws.columns = [
                { width: 12 },
                { width: 8 }, { width: 7 }, { width: 8 },
                { width: 8 }, { width: 7 }, { width: 8 },
                { width: 8 }, { width: 7 }, { width: 8 },
                { width: 8 }, { width: 7 }, { width: 8 },
                { width: 8 }, { width: 7 }, { width: 8 },
                { width: 7 },
                { width: 7 },
                { width: 8 },
                { width: 9 }
            ];

            ws.mergeCells('B1:J1');
            const hUci = ws.getCell('B1');
            hUci.value = 'UCI';
            hUci.font = { name: 'Arial', size: 11, bold: true };
            hUci.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorCelesteHeader } };
            hUci.alignment = { horizontal: 'center', vertical: 'middle' };
            for (let c = 2; c <= 10; c++) ws.getRow(1).getCell(c).border = bordeFino;

            ws.mergeCells('K1:P1');
            const hUcin = ws.getCell('K1');
            hUcin.value = 'UCIN';
            hUcin.font = { name: 'Arial', size: 11, bold: true };
            hUcin.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorCelesteHeader } };
            hUcin.alignment = { horizontal: 'center', vertical: 'middle' };
            for (let c = 11; c <= 16; c++) ws.getRow(1).getCell(c).border = bordeFino;

            const subHeadersUci = [
                '',
                'UCI\nADULTO\nOPERATI\nVO', 'UCI\nADULT\nTO\nLIBRE', 'UCI\nADULTO\nOCUPA\nDA',
                'UCI\nPEDIA\nOPERAT\nIVO', 'UCI\nPEDIA\nLIBRE', 'UCI\nPEDIA\nOCUPA\nDA',
                'UCI\nNEONA\nTAL\nOPERA', 'UCI\nNEONAT\nAL\nLIBRE', 'UCI\nNEONAT\nAL\nOCUPAD',
                'UCIN\nADULT\nO\nOPERA', 'UCIN\nADULT\nO\nLIBRE', 'UCIN\nADULTO\nOCUPAD\nA',
                'UCIN\nNEONA\nTAL\nOPERA', 'UCIN\nNEONA\nTAL\nLIBRE', 'UCIN\nNEONAT\nOCUPA\nDA',
                'Num\nOCUP', 'Den\nOPER', 'TOTAL'
            ];

            subHeadersUci.forEach((txt, idx) => {
                if (idx === 0) return;
                const cIdx = idx + 1;
                const cell = ws.getRow(2).getCell(cIdx);
                cell.value = txt;
                cell.font = { name: 'Arial', size: 8, bold: true };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                if (cIdx >= 2 && cIdx <= 16) {
                    const mod = (cIdx - 2) % 3;
                    cell.border = mod === 2 ? bordeGruesoDer : bordeFino;
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: mod === 0 ? colorCremaOper : (mod === 1 ? colorRosaLibre : colorVerdeOcupa) }
                    };
                }
            });

            diasMes.forEach((d, i) => {
                const rNum = i + 3;
                const row = ws.getRow(rNum);
                row.height = 17;

                row.getCell(1).value = d.fechaVisual;
                row.getCell(1).font = { name: 'Arial', size: 9 };
                row.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };

                const vals = [
                    d.UCI_ADULTO.oper, d.UCI_ADULTO.libre, d.UCI_ADULTO.ocupa,
                    d.UCI_PEDIA.oper, d.UCI_PEDIA.libre, d.UCI_PEDIA.ocupa,
                    d.UCI_NEONA.oper, d.UCI_NEONA.libre, d.UCI_NEONA.ocupa,
                    d.UCIN_ADULTO.oper, d.UCIN_ADULTO.libre, d.UCIN_ADULTO.ocupa,
                    d.UCIN_NEONA.oper, d.UCIN_NEONA.libre, d.UCIN_NEONA.ocupa
                ];

                vals.forEach((v, idx) => {
                    const cIdx = idx + 2;
                    const cell = row.getCell(cIdx);
                    cell.value = v;
                    const mod = idx % 3;
                    cell.font = { name: 'Arial', size: 9.5, bold: mod === 0 };
                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                    cell.border = mod === 2 ? bordeGruesoDer : bordeFino;
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: mod === 0 ? colorCremaOper : (mod === 1 ? colorRosaLibre : colorVerdeOcupa) }
                    };
                });

                row.getCell(17).value = { formula: `D${rNum}+G${rNum}+J${rNum}+M${rNum}+P${rNum}` };
                row.getCell(17).font = { name: 'Arial', size: 9.5 };
                row.getCell(17).alignment = { horizontal: 'right', vertical: 'middle' };

                row.getCell(18).value = { formula: `B${rNum}+E${rNum}+H${rNum}+K${rNum}+N${rNum}` };
                row.getCell(18).font = { name: 'Arial', size: 9.5 };
                row.getCell(18).alignment = { horizontal: 'right', vertical: 'middle' };

                row.getCell(19).value = { formula: `IF(R${rNum}>0,ROUND((Q${rNum}/R${rNum})*100,1),0)` };
                row.getCell(19).font = { name: 'Arial', size: 9.5, bold: true };
                row.getCell(19).numFmt = '0.0';
                row.getCell(19).alignment = { horizontal: 'right', vertical: 'middle' };
            });

            const filaFin = diasMes.length + 2;
            const cProm = ws.getCell('T18');
            cProm.value = { formula: `ROUND(AVERAGE(S3:S${filaFin}),1)` };
            cProm.font = { name: 'Arial', size: 12, bold: true };
            cProm.numFmt = '0.0';
            cProm.alignment = { horizontal: 'center', vertical: 'middle' };
        }

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Cuadro_Ocupacion_${tipo}_${nombreMes}_${anio}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
    } finally {
        uiLoader.hide(true);
    }
}

async function exportarConsolidadoPDF() {
    if (!datosConsolidadoActual.length) return;

    const fechaStr = document.getElementById('dashFecha')?.value;
    if (!fechaStr) return;

    uiLoader.show('Procesando...', 'Ajustando PDF a hoja A4 vertical completa');
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        const [anio, mes, dia] = fechaStr.split('-');
        const meses = [
            'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
            'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
        ];
        const idxMes = Math.max(0, Math.min(11, (parseInt(mes, 10) || 1) - 1));
        const fechaFormateada = `${dia} DE ${meses[idxMes]} DEL ${anio}`;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(0, 0, 0);
        doc.text('DISPONIBILIDAD DE CAMAS HOSPITAL REGIONAL DEL CUSCO', 105, 10, { align: 'center' });

        doc.setFontSize(8.5);
        doc.setTextColor(15, 76, 129);
        doc.text(`DEPARTAMENTO DE ENFERMERIA:            ${fechaFormateada}`, 105, 15, { align: 'center' });

        const configBloques = [
            {
                etiqueta: 'HOSPITALIZACION',
                match: b => b.includes('HOSPITALIZACION'),
                textoTotal: (oper) => `${oper} camas`
            },
            {
                etiqueta: 'CUIDADOS CRITICOS',
                match: b => b.includes('UCI'),
                textoTotal: (oper) => `${oper} camas`
            },
            {
                etiqueta: 'EMERGENCIA',
                match: b => b.includes('EMERGENCIA'),
                textoTotal: (oper) => `${Math.max(0, oper - 2)} Obs. / 2 Traumashock`
            },
            {
                etiqueta: 'ATENCION AMBULATORIA',
                match: b => b.includes('AMBULATORIA'),
                textoTotal: (oper) => `${oper} Sillones ambulatorios`
            },
            {
                etiqueta: 'CENTRO QUIRURG.\nY RECUPERACION',
                match: b => b.includes('CENTRO QUIRURGICO'),
                textoTotal: () => '7 Salas y 8 camillas URPA'
            }
        ];

        const cuerpoTabla = [];
        const estiloHeader = {
            fillColor: [217, 225, 242],
            textColor: [0, 0, 0],
            fontStyle: 'bold',
            fontSize: 6.5,
            halign: 'center',
            valign: 'middle'
        };

        cuerpoTabla.push([
            { content: 'BLOQUE', rowSpan: 2, styles: estiloHeader },
            { content: 'SERVICIOS', rowSpan: 2, styles: estiloHeader },
            { content: 'CAMAS/CUNAS', rowSpan: 2, styles: estiloHeader },
            { content: 'TOTAL\nCAMAS', rowSpan: 2, styles: estiloHeader },
            { content: 'CAMAS\nOPERAT.', rowSpan: 2, styles: estiloHeader },
            { content: 'CAMAS OCUPADAS', colSpan: 2, styles: estiloHeader },
            { content: 'CAMAS DISPONIBLES', colSpan: 2, styles: estiloHeader },
            { content: 'SOBRE\nDEM.', rowSpan: 2, styles: estiloHeader }
        ]);

        cuerpoTabla.push([
            { content: 'OCUP.', styles: estiloHeader },
            { content: 'AISL.', styles: estiloHeader },
            { content: 'DISP.', styles: estiloHeader },
            { content: 'AISL. / OBS.', styles: estiloHeader }
        ]);

        configBloques.forEach(bloqueCfg => {
            const items = datosConsolidadoActual.filter(d => bloqueCfg.match(d.bloque));
            if (items.length === 0) return;

            items.forEach((item, idx) => {
                let obsColI = '';
                if (item.motivo_bloqueo) {
                    obsColI = item.motivo_bloqueo;
                } else if (item.bloqueadas > 0) {
                    obsColI = `${item.bloqueadas} bloq.`;
                }

                const fila = [
                    { content: item.servicio, styles: { halign: 'left' } },
                    { content: item.tipo_recurso, styles: { halign: 'center' } },
                    { content: String(Number(item.dotacion_fija || 0)), styles: { halign: 'center' } },
                    { content: String(Number(item.operativas || 0)), styles: { halign: 'center' } },
                    { content: String(Number(item.ocupadas || 0)), styles: { halign: 'center', fontStyle: 'bold' } },
                    { content: item.aislados > 0 ? String(Number(item.aislados)) : '', styles: { halign: 'center' } },
                    { content: String(Number(item.libres || 0)), styles: { halign: 'center' } },
                    { content: obsColI, styles: { halign: 'left' } },
                    { content: item.sobre_demanda > 0 ? String(Number(item.sobre_demanda)) : '', styles: { halign: 'center' } }
                ];

                if (idx === 0) {
                    fila.unshift({
                        content: bloqueCfg.etiqueta,
                        rowSpan: items.length,
                        styles: {
                            halign: 'center',
                            valign: 'middle',
                            fontStyle: 'bold',
                            fontSize: 5.4,
                            fillColor: [248, 250, 252]
                        }
                    });
                }

                cuerpoTabla.push(fila);
            });

            const sumaTotal = items.reduce((acc, x) => acc + Number(x.dotacion_fija || 0), 0);
            const sumaOper = items.reduce((acc, x) => acc + Number(x.operativas || 0), 0);
            const sumaOcup = items.reduce((acc, x) => acc + Number(x.ocupadas || 0), 0);
            const sumaAisl = items.reduce((acc, x) => acc + Number(x.aislados || 0), 0);
            const sumaDisp = items.reduce((acc, x) => acc + Number(x.libres || 0), 0);
            const sumaSobre = items.reduce((acc, x) => acc + Number(x.sobre_demanda || 0), 0);

            const estiloTotal = {
                fillColor: [217, 225, 242],
                textColor: [0, 0, 0],
                fontStyle: 'bold',
                fontSize: 6.2,
                halign: 'center',
                valign: 'middle'
            };

            cuerpoTabla.push([
                { content: 'TOTAL', colSpan: 2, styles: estiloTotal },
                { content: bloqueCfg.textoTotal(sumaOper), styles: { ...estiloTotal, halign: 'left' } },
                { content: String(sumaTotal), styles: estiloTotal },
                { content: String(sumaOper), styles: estiloTotal },
                { content: String(sumaOcup), styles: estiloTotal },
                { content: sumaAisl > 0 ? String(sumaAisl) : '', styles: estiloTotal },
                { content: String(sumaDisp), styles: estiloTotal },
                { content: '', styles: estiloTotal },
                { content: sumaSobre > 0 ? String(sumaSobre) : '', styles: estiloTotal }
            ]);
        });

        const startY = 18;
        const espacioFirmaY = 274;
        const altoDisponibleTabla = espacioFirmaY - startY - 18;
        const totalFilasVisuales = cuerpoTabla.length;
        const altoFilaCalculado = Math.max(3.4, Math.min(7.2, altoDisponibleTabla / totalFilasVisuales));

        doc.autoTable({
            startY,
            body: cuerpoTabla,
            theme: 'grid',
            styles: {
                font: 'helvetica',
                fontSize: 6.2,
                cellPadding: { top: 0.65, right: 0.9, bottom: 0.65, left: 0.9 },
                minCellHeight: altoFilaCalculado,
                lineColor: [0, 0, 0],
                lineWidth: 0.14,
                textColor: [0, 0, 0],
                valign: 'middle',
                overflow: 'ellipsize'
            },
            columnStyles: {
                0: { cellWidth: 14 },
                1: { cellWidth: 43 },
                2: { cellWidth: 28 },
                3: { cellWidth: 12.5 },
                4: { cellWidth: 13.5 },
                5: { cellWidth: 11.5 },
                6: { cellWidth: 11 },
                7: { cellWidth: 12.5 },
                8: { cellWidth: 20 },
                9: { cellWidth: 12 }
            },
            margin: { left: 8.5, right: 8.5, top: 8, bottom: 8 }
        });

        const firmaY = Math.min(doc.lastAutoTable.finalY + 13, 276);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text('_____________________________________', 155, firmaY, { align: 'center' });
        doc.text('FIRMA Y SELLO DE SUPERVISORAS', 155, firmaY + 4, { align: 'center' });

        doc.save(`Disponibilidad_Camas_HRC_${fechaStr}.pdf`);
    } finally {
        uiLoader.hide(true);
    }
}