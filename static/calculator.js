(() => {
  const form = document.getElementById('calc-form');
  if (!form) return;

  const eur = new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  });

  const tipoSelect = document.getElementById('tipo-extincion');
  const defaultType = form.dataset.defaultType;
  if (defaultType) {
    tipoSelect.value = defaultType;
  }

  // Parsea YYYY-MM-DD como fecha local (evita desfases de zona horaria UTC)
  function parseLocalDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  // Cómputo de meses según doctrina del Tribunal Supremo: fracción de mes = mes completo
  function mesesProrrateados(inicio, fin) {
    if (fin < inicio) return 0;
    let meses =
      (fin.getFullYear() - inicio.getFullYear()) * 12 +
      (fin.getMonth() - inicio.getMonth());
    if (fin.getDate() >= inicio.getDate()) {
      meses += 1;
    }
    return Math.max(1, meses);
  }

  function diasEntre(inicio, fin) {
    const msPorDia = 1000 * 60 * 60 * 24;
    return Math.max(0, Math.round((fin - inicio) / msPorDia) + 1);
  }

  function calcularDiasIndemnizacion(tipo, alta, baja) {
    if (tipo === 'baja_voluntaria') return 0;

    const mesesTotales = mesesProrrateados(alta, baja);

    if (tipo === 'fin_temporal') {
      return (mesesTotales / 12) * 12;
    }

    if (tipo === 'objetivo') {
      return Math.min((mesesTotales / 12) * 20, 360); // tope 12 mensualidades (360 días)
    }

    if (tipo === 'improcedente') {
      const fechaReforma = new Date(2012, 1, 12); // 12 febrero 2012
      if (alta >= fechaReforma) {
        return Math.min((mesesTotales / 12) * 33, 720); // tope 24 mensualidades
      }

      // Contrato anterior a la reforma laboral de 2012 (doble tramo 45 + 33)
      const finTramo1 = new Date(2012, 1, 11);
      const mesesTramo1 = mesesProrrateados(alta, baja < finTramo1 ? baja : finTramo1);
      const diasTramo1 = (mesesTramo1 / 12) * 45;

      if (baja <= finTramo1) {
        return Math.min(diasTramo1, 1260); // tope 42 mensualidades
      }
      if (diasTramo1 >= 720) {
        return Math.min(diasTramo1, 1260);
      }

      const mesesTramo2 = mesesProrrateados(fechaReforma, baja);
      const diasTramo2 = (mesesTramo2 / 12) * 33;
      return Math.min(diasTramo1 + diasTramo2, 720);
    }

    return 0;
  }

  function calcular() {
    const errorEl = document.getElementById('form-error');
    errorEl.textContent = '';

    const tipo = tipoSelect.value;
    const altaStr = document.getElementById('fecha-alta').value;
    const bajaStr = document.getElementById('fecha-baja').value;
    const salarioMensual = parseFloat(document.getElementById('salario-mensual').value);
    const numPagas = parseInt(document.getElementById('num-pagas').value, 10);
    const vacDisfrutadas = parseFloat(document.getElementById('vacaciones-disfrutadas').value) || 0;
    const diasMesInput = document.getElementById('dias-mes').value;

    if (!altaStr || !bajaStr || isNaN(salarioMensual) || salarioMensual <= 0) {
      errorEl.textContent = 'Introduce fechas válidas y un salario bruto positivo.';
      return;
    }

    const alta = parseLocalDate(altaStr);
    const baja = parseLocalDate(bajaStr);

    if (baja < alta) {
      errorEl.textContent = 'La fecha de baja no puede ser anterior a la fecha de inicio.';
      return;
    }

    // 1. Bases salariales
    const salarioAnual = salarioMensual * numPagas;
    const salarioDiario = salarioAnual / 365;

    // 2. Salario del último mes
    const diasMes = diasMesInput !== '' ? parseFloat(diasMesInput) : Math.min(baja.getDate(), 30);
    const importeMes = (salarioMensual / 30) * Math.max(0, diasMes);

    // 3. Vacaciones no disfrutadas del año en curso (30 días naturales / año)
    const inicioAnio = new Date(baja.getFullYear(), 0, 1);
    const inicioDevengoVac = alta > inicioAnio ? alta : inicioAnio;
    const diasTrabajadosAnio = diasEntre(inicioDevengoVac, baja);
    const vacGeneradas = (diasTrabajadosAnio / 365) * 30;
    const vacPendientes = Math.max(0, vacGeneradas - vacDisfrutadas);
    const importeVacaciones = vacPendientes * salarioDiario;

    // 4. Pagas extra devengadas (devengo semestral estándar si cobra 14 pagas)
    let importePagasExtra = 0;
    if (numPagas === 14) {
      const inicioSemestre =
        baja.getMonth() < 6
          ? new Date(baja.getFullYear(), 0, 1)
          : new Date(baja.getFullYear(), 6, 1);
      const inicioDevengoExtra = alta > inicioSemestre ? alta : inicioSemestre;
      const diasSemestre = diasEntre(inicioDevengoExtra, baja);
      importePagasExtra = (Math.min(diasSemestre, 182.5) / 182.5) * salarioMensual;
    }

    const subtotalFiniquito = importeMes + importeVacaciones + importePagasExtra;

    // 5. Indemnización
    const diasIndemnizacion = calcularDiasIndemnizacion(tipo, alta, baja);
    const importeIndemnizacion = diasIndemnizacion * salarioDiario;

    const totalBruto = subtotalFiniquito + importeIndemnizacion;
    const meses = mesesProrrateados(alta, baja);
    const anios = Math.floor(meses / 12);
    const mesesResto = meses % 12;

    // Pintar resultados
    document.getElementById('res-total').textContent = eur.format(totalBruto);
    document.getElementById('res-antiguedad').textContent =
      `Antigüedad computada: ${anios} año(s) y ${mesesResto} mes(es)`;
    document.getElementById('res-salario-mes').textContent = eur.format(importeMes);
    document.getElementById('res-vac-dias').textContent = vacPendientes.toFixed(1);
    document.getElementById('res-vacaciones').textContent = eur.format(importeVacaciones);
    document.getElementById('res-pagas-extra').textContent = eur.format(importePagasExtra);
    document.getElementById('res-finiquito').textContent = eur.format(subtotalFiniquito);
    document.getElementById('res-indem-dias').textContent = diasIndemnizacion.toFixed(1);
    document.getElementById('res-indemnizacion').textContent = eur.format(importeIndemnizacion);
    document.getElementById('res-anual').textContent = eur.format(salarioAnual);
    document.getElementById('res-diario').textContent = `${eur.format(salarioDiario)}/día`;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    calcular();
  });

  form.addEventListener('input', calcular);
  calcular();
})();
