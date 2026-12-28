(() => {
  const form = document.getElementById("calc-form");
  if (!form) return;

  const eur = new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  });

  // Controles básicos
  const salaryModeIn = document.getElementById("salary-mode");
  const salaryInput = document.getElementById("salario-mensual");
  const salaryLabel = document.getElementById("salario-label");
  const salaryHelp = document.getElementById("salario-help");
  const numPagasIn = document.getElementById("num-pagas");
  const pagasHint = document.getElementById("pagas-hint");
  const tipoSelect = document.getElementById("tipo-extincion");
  const altaIn = document.getElementById("fecha-alta");
  const bajaIn = document.getElementById("fecha-baja");
  const precisePanel = document.getElementById("precise-panel");

  // Controles IRPF (Exacto + Modelo 145)
  const irpfModeIn = document.getElementById("irpf-mode");
  const irpfExactBox = document.getElementById("irpf-exact-box");
  const irpfM145Box = document.getElementById("irpf-m145-box");
  const irpfManualIn = document.getElementById("irpf-manual");
  const m145SitIn = document.getElementById("m145-situacion");
  const m145HijosIn = document.getElementById("m145-hijos");
  const m145Sit1Note = document.getElementById("m145-sit1-note");
  const m145HijosExtras = document.getElementById("m145-hijos-extras");
  const m145Menores3In = document.getElementById("m145-menores3");
  const m145PorEnteroWrap = document.getElementById("m145-por-entero-wrap");
  const m145PorEnteroIn = document.getElementById("m145-por-entero");
  const m145EdadIn = document.getElementById("m145-edad");
  const m145DiscapIn = document.getElementById("m145-discapacidad");
  const m145AscIn = document.getElementById("m145-ascendientes");
  const m145TempCortoIn = document.getElementById("m145-temporal-corto");
  const m145MovGeoIn = document.getElementById("m145-movilidad");
  const m145HipotecaIn = document.getElementById("m145-hipoteca");

  // Controles Seguridad Social (Perfiles + Desglose + Exacto)
  const ssModeIn = document.getElementById("ss-mode");
  const ssPerfilBox = document.getElementById("ss-perfil-box");
  const ssExactBox = document.getElementById("ss-exact-box");
  const ssPerfilIn = document.getElementById("ss-perfil");
  const ssCcIn = document.getElementById("ss-cc");
  const ssDesempleoIn = document.getElementById("ss-desempleo");
  const ssFpIn = document.getElementById("ss-fp");
  const ssMeiIn = document.getElementById("ss-mei");
  const ssTopeIn = document.getElementById("ss-tope");
  const ssBreakdownTotal = document.getElementById("ss-breakdown-total");
  const ssManualIn = document.getElementById("ss-manual");

  // Otros ajustes
  const vacDisfrutadasIn = document.getElementById("vacaciones-disfrutadas");
  const diasMesIn = document.getElementById("dias-mes");
  const devengoExtrasIn = document.getElementById("devengo-extras");
  const complementosIn = document.getElementById("complementos-fijos");
  const preavisoWrap = document.getElementById("preaviso-wrapper");
  const diasPreavisoIn = document.getElementById("dias-preaviso");

  const SS_PRESETS = {
    indef_2027: { cc: 4.7, desempleo: 1.55, fp: 0.1, mei: 0.17, tope: 5101 },
    temp_2027: { cc: 4.7, desempleo: 1.6, fp: 0.1, mei: 0.17, tope: 5101 },
    indef_2026: { cc: 4.7, desempleo: 1.55, fp: 0.1, mei: 0.15, tope: 5101 },
    temp_2026: { cc: 4.7, desempleo: 1.6, fp: 0.1, mei: 0.15, tope: 5101 },
    sin_desempleo: { cc: 4.7, desempleo: 0.0, fp: 0.0, mei: 0.17, tope: 5101 },
    exento: { cc: 0.0, desempleo: 0.0, fp: 0.0, mei: 0.0, tope: 5101 },
  };

  const defaultType = form.dataset.defaultType;
  if (defaultType) tipoSelect.value = defaultType;

  let pagasUnknown = false;
  let currentStep = 1;
  const totalSteps = 4;

  // =========================================================
  // 1. MOTOR IRPF MODELO 145 Y SEGURIDAD SOCIAL
  // =========================================================
  function getSsConfig() {
    const ssMode = ssModeIn.value;
    const topeMensual = Math.max(1000, parseFloat(ssTopeIn.value) || 5101);
    if (ssMode === "exacto") {
      const pct = Math.min(25, Math.max(0, parseFloat(ssManualIn.value) || 0));
      return { rate: pct / 100, pct, topeMensual, isCustom: true };
    }
    const cc = Math.max(0, parseFloat(ssCcIn.value) || 0);
    const des = Math.max(0, parseFloat(ssDesempleoIn.value) || 0);
    const fp = Math.max(0, parseFloat(ssFpIn.value) || 0);
    const mei = Math.max(0, parseFloat(ssMeiIn.value) || 0);
    const pct = cc + des + fp + mei;
    ssBreakdownTotal.textContent = `${pct.toFixed(2).replace(".", ",")}%`;
    return { rate: pct / 100, pct, topeMensual, isCustom: false };
  }

  function getM145Config() {
    const sit = parseInt(m145SitIn.value, 10) || 3;
    const hijosRaw = parseInt(m145HijosIn.value, 10) || 0;
    const hijos = sit === 1 ? Math.max(1, hijosRaw) : Math.max(0, hijosRaw);
    const menores3 = Math.min(
      hijos,
      Math.max(0, parseInt(m145Menores3In.value, 10) || 0),
    );
    const porEntero = sit === 1 ? true : m145PorEnteroIn.checked;

    return {
      situacion: sit,
      hijos,
      menores3,
      porEntero,
      edad: m145EdadIn.value,
      discapacidad: m145DiscapIn.value,
      ascendientes: parseInt(m145AscIn.value, 10) || 0,
      temporalCorto: m145TempCortoIn.checked,
      movilidadGeo: m145MovGeoIn.checked,
      hipotecaPre2013: m145HipotecaIn.checked,
    };
  }

  function cuotaEscalaIRPF(base) {
    const tramos = [
      [12450, 0.19],
      [20200, 0.24],
      [35200, 0.3],
      [60000, 0.37],
      [300000, 0.45],
      [Infinity, 0.47],
    ];
    let tax = 0;
    let prev = 0;
    for (const [limit, rate] of tramos) {
      if (base > prev) {
        tax += (Math.min(base, limit) - prev) * rate;
        prev = limit;
      } else {
        break;
      }
    }
    return tax;
  }

  function umbralExencionArt81(sit, hijos) {
    const h = Math.min(hijos, 2);
    if (sit === 1) return h <= 1 ? 17644 : 18694;
    if (sit === 2) return [17197, 18130, 19262][h];
    return [15876, 16342, 16867][h];
  }

  function minimoDescendientes(hijos, menores3, porEntero) {
    if (hijos <= 0) return 0;
    const tabla = [2400, 2700, 4000, 4500];
    let total = 0;
    for (let i = 0; i < hijos; i++) {
      total += tabla[Math.min(i, 3)];
    }
    total += Math.min(menores3, hijos) * 2800;
    return porEntero ? total : total * 0.5;
  }

    function calcIrpfM145(grossAnnual, ssCfg, m145, ejercicio) {
    if (grossAnnual <= 0) return 0;

    const umbral = umbralExencionArt81(m145.situacion, m145.hijos);
    if (grossAnnual <= umbral) {
      return m145.temporalCorto ? 0.02 : 0;
    }

    // 1. RNT para reducción Art. 20 LIRPF = Bruto - Cotizaciones SS (antes de otros gastos)
    const ssAnnual = Math.min(grossAnnual, ssCfg.topeMensual * 12) * ssCfg.rate;
    const rnt = Math.max(0, grossAnnual - ssAnnual);

    // 2. Reducción Art. 20 LIRPF con los dos tramos oficiales
    let reduccion = 0;
    if (rnt <= 14852) {
      reduccion = 7302;
    } else if (rnt <= 17673.52) {
      reduccion = 7302 - 1.75 * (rnt - 14852);
    } else if (rnt <= 19747.5) {
      reduccion = Math.max(0, 2364.34 - 1.14 * (rnt - 17673.52));
    }

    // 3. Otros gastos deducibles (Art. 19.2.f LIRPF) restados después del Art. 20
    let gastosOtros = 2000;
    if (m145.movilidadGeo) gastosOtros += 2000;
    if (m145.discapacidad === '33a64') gastosOtros += 3500;
    if (m145.discapacidad === '33a64_mov' || m145.discapacidad === '65mas') {
      gastosOtros += 7750;
    }

    const baseRet = Math.max(0, rnt - gastosOtros - reduccion);

    // 4. Mínimo personal y familiar (Arts. 57–60 LIRPF)
    let minPersonal = 5550;
    if (m145.edad === '65a74') minPersonal += 1150;
    if (m145.edad === '75mas') minPersonal += 2550;

    if (m145.discapacidad === '33a64') minPersonal += 3000;
    if (m145.discapacidad === '33a64_mov') minPersonal += 6000;
    if (m145.discapacidad === '65mas') minPersonal += 12000;

    const minDesc = minimoDescendientes(m145.hijos, m145.menores3, m145.porEntero);
    const minAsc = m145.ascendientes * 1150;
    const minTotal = minPersonal + minDesc + minAsc;

    let cuotaBase = Math.max(0, cuotaEscalaIRPF(baseRet) - cuotaEscalaIRPF(minTotal));

    // 5. Reducción SMI en retenciones de nómina 2027 (Art. 85.3 RIRPF / RDL 38/2026)
    if (ejercicio >= 2027) {
      let reduSmi = 0;
      if (grossAnnual <= 18004) {
        reduSmi = 1033.58;
      } else if (grossAnnual < 23171.89) {
        reduSmi = Math.max(0, 1033.58 - 0.2 * (grossAnnual - 18004));
      }
      cuotaBase = Math.max(0, cuotaBase - reduSmi);
    }

    // 6. Tope legal del 43% (solo aplicable hasta 35.200 € brutos)
    const cuota =
      grossAnnual <= 35200
        ? Math.min(cuotaBase, 0.43 * (grossAnnual - umbral))
        : cuotaBase;

    // Truncado oficial a 2 decimales de la AEAT
    let ratePct = Math.floor((cuota / grossAnnual) * 10000) / 100;

    if (m145.hipotecaPre2013 && grossAnnual < 33007.2) {
      ratePct = Math.max(0, ratePct - 2);
    }
    if (m145.temporalCorto && ratePct < 2) {
      ratePct = 2;
    }
    return Math.min(47, Math.max(0, ratePct)) / 100;
  }

  function netFromGrossPay(grossPay, numPagas, ssCfg, manualIrpfRate, m145, ejercicio) {
    const annual = grossPay * numPagas;
    const irpfRate =
      manualIrpfRate !== null ? manualIrpfRate : calcIrpfM145(annual, ssCfg, m145, ejercicio);
    const ssBaseMonth = Math.min(grossPay * (numPagas / 12), ssCfg.topeMensual);
    const net = grossPay - grossPay * irpfRate - ssBaseMonth * ssCfg.rate;
    return { net, irpfRate };
  }

  function solveGrossFromNet(targetNet, numPagas, ssCfg, manualIrpfRate, m145, ejercicio) {
    let lo = targetNet;
    let hi = targetNet * 2.5 + 150;
    for (let i = 0; i < 45; i++) {
      const mid = (lo + hi) / 2;
      const { net } = netFromGrossPay(mid, numPagas, ssCfg, manualIrpfRate, m145, ejercicio);
      if (net < targetNet) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const grossPay = (lo + hi) / 2;
    const { irpfRate } = netFromGrossPay(grossPay, numPagas, ssCfg, manualIrpfRate, m145, ejercicio);
    return { grossPay, irpfRate };
  }


  // =========================================================
  // 2. FECHAS E INDEMNIZACIÓN
  // =========================================================
  function parseLocalDate(str) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function mesesProrrateados(inicio, fin) {
    if (fin < inicio) return 0;
    let meses =
      (fin.getFullYear() - inicio.getFullYear()) * 12 +
      (fin.getMonth() - inicio.getMonth());
    if (fin.getDate() >= inicio.getDate()) meses += 1;
    return Math.max(1, meses);
  }

  function diasEntre(inicio, fin) {
    const msPorDia = 1000 * 60 * 60 * 24;
    return Math.max(0, Math.round((fin - inicio) / msPorDia) + 1);
  }

  function calcularDiasIndemnizacion(tipo, alta, baja) {
    if (
      tipo === "baja_voluntaria" ||
      tipo === "disciplinario" ||
      tipo === "periodo_prueba"
    )
      return 0;
    const mesesTotales = mesesProrrateados(alta, baja);

    if (tipo === "fin_temporal") return (mesesTotales / 12) * 12;
    if (tipo === "objetivo") return Math.min((mesesTotales / 12) * 20, 360);

    if (tipo === "improcedente") {
      const fechaReforma = new Date(2012, 1, 12);
      if (alta >= fechaReforma) {
        return Math.min((mesesTotales / 12) * 33, 720);
      }
      const finTramo1 = new Date(2012, 1, 11);
      const mesesTramo1 = mesesProrrateados(
        alta,
        baja < finTramo1 ? baja : finTramo1,
      );
      const diasTramo1 = (mesesTramo1 / 12) * 45;

      if (baja <= finTramo1) return Math.min(diasTramo1, 1260);
      if (diasTramo1 >= 720) return Math.min(diasTramo1, 1260);

      const mesesTramo2 = mesesProrrateados(fechaReforma, baja);
      const diasTramo2 = (mesesTramo2 / 12) * 33;
      return Math.min(diasTramo1 + diasTramo2, 720);
    }
    return 0;
  }

  // =========================================================
  // 3. INDICADOR DE PRECISIÓN PROGRESIVA
  // =========================================================
  function actualizarPrecision(
    mode,
    irpfConfigured,
    isPagasKnown,
    hasExtraRefinement,
  ) {
    let level = 1;
    let label = "Baja (estimación rápida)";
    let tip =
      "Indica si tienes 12 o 14 pagas y tu IRPF (exacto o Modelo 145) para afinar el cálculo.";
    let tone = "lvl-1";

    if (mode === "bruto") {
      level = irpfConfigured ? 4 : 3;
      label = level === 4 ? "Muy alta" : "Alta";
      tip =
        level === 4
          ? "Usando salario bruto real e IRPF configurado."
          : "Con salario bruto la base ya es sólida; configura el IRPF o Modelo 145 para clavar el neto.";
      tone = level === 4 ? "lvl-4" : "lvl-3";
    } else {
      if (irpfConfigured && isPagasKnown && hasExtraRefinement) {
        level = 4;
        label = "Muy alta";
        tip =
          "Reconstrucción con neto, pagas, IRPF configurado y ajustes adicionales.";
        tone = "lvl-4";
      } else if (irpfConfigured && isPagasKnown) {
        level = 3;
        label = "Alta";
        tip =
          "Buena precisión; puedes ajustar Seguridad Social, vacaciones disfrutadas o complementos.";
        tone = "lvl-3";
      } else if (isPagasKnown) {
        level = 2;
        label = "Media";
        tip =
          'Abre "Afinar precisión" para poner tu % de IRPF o rellenar el Modelo 145 y subir a Alta.';
        tone = "lvl-2";
      }
    }

    const box = document.getElementById("precision-box");
    box.className = `precision-box ${tone}`;
    document.getElementById("precision-label").textContent = label;
    document.getElementById("precision-score").textContent = `${level}/4`;
    document.getElementById("precision-tip").textContent = tip;

    document.querySelectorAll("#precision-bars span").forEach((bar, idx) => {
      bar.classList.toggle("filled", idx < level);
    });
  }

  // =========================================================
  // 4. CÁLCULO PRINCIPAL
  // =========================================================
  function calcular() {
    const errorEl = document.getElementById("form-error");
    errorEl.textContent = "";

    const mode = salaryModeIn.value;
    const numPagas = parseInt(numPagasIn.value, 10) || 12;
    const tipo = tipoSelect.value;
    const altaStr = altaIn.value;
    const bajaStr = bajaIn.value;
    const salarioIntroducido = parseFloat(salaryInput.value);

    preavisoWrap.hidden = tipo !== "baja_voluntaria";

    if (
      !altaStr ||
      !bajaStr ||
      isNaN(salarioIntroducido) ||
      salarioIntroducido <= 0
    ) {
      errorEl.textContent =
        "Introduce fechas válidas y un importe salarial positivo.";
      return;
    }

    const alta = parseLocalDate(altaStr);
    const baja = parseLocalDate(bajaStr);
    if (baja < alta) {
      errorEl.textContent =
        "La fecha de baja no puede ser anterior a la fecha de inicio.";
      return;
    }

    const ssCfg = getSsConfig();
    const irpfMode = irpfModeIn.value;
    const m145 = getM145Config();

    const irpfRaw = irpfManualIn.value.trim();
    const useExactIrpf =
      irpfMode === "exacto" && irpfRaw !== "" && !isNaN(parseFloat(irpfRaw));
    const manualIrpfRate = useExactIrpf
      ? Math.min(0.47, Math.max(0, parseFloat(irpfRaw) / 100))
      : null;

    // Perfil base si está en modo exacto con casilla vacía
    const activeM145 =
      irpfMode === "m145"
        ? m145
        : {
            situacion: 3,
            hijos: 0,
            menores3: 0,
            porEntero: false,
            edad: "menor65",
            discapacidad: "ninguna",
            ascendientes: 0,
            temporalCorto: false,
            movilidadGeo: false,
            hipotecaPre2013: false,
          };

    const vacDisfrutadas = Math.max(0, parseFloat(vacDisfrutadasIn.value) || 0);
    const diasMesRaw = diasMesIn.value.trim();
    const devengoExtras = devengoExtrasIn.value;
    const complementosMensuales = Math.max(
      0,
      parseFloat(complementosIn.value) || 0,
    );
    const diasPreaviso =
      tipo === "baja_voluntaria"
        ? Math.max(0, parseFloat(diasPreavisoIn.value) || 0)
        : 0;

    const usaPerfil2026 =
      ssModeIn.value === 'perfil' && ssPerfilIn.value.endsWith('_2026');
    const ejercicio =
      usaPerfil2026 || baja.getFullYear() <= 2026 ? 2026 : 2027;


    // 1. Bruto mensual por paga e IRPF aplicado
    let brutoPaga;
    let irpfAplicado;

    if (mode === "neto") {
      const res = solveGrossFromNet(
        salarioIntroducido,
        numPagas,
        ssCfg,
        manualIrpfRate,
        activeM145,
        ejercicio
      );
      brutoPaga = res.grossPay;
      irpfAplicado = res.irpfRate;
      document.getElementById("meta-bruto-label").textContent =
        "Bruto mensual reconstruido";
    } else {
      brutoPaga = salarioIntroducido;
      const annualBase = brutoPaga * numPagas + complementosMensuales * 12;
      irpfAplicado =
        manualIrpfRate !== null
          ? manualIrpfRate
          : calcIrpfM145(annualBase, ssCfg, activeM145, ejercicio);
      document.getElementById("meta-bruto-label").textContent =
        "Bruto mensual introducido";
    }

    const salarioAnual = brutoPaga * numPagas + complementosMensuales * 12;
    const salarioDiario = salarioAnual / 365;
    const brutoMesConComplementos = brutoPaga + complementosMensuales;

    // 2. Salario del último mes
    const diasMes =
      diasMesRaw !== ""
        ? Math.max(0, parseFloat(diasMesRaw))
        : Math.min(baja.getDate(), 30);
    const importeMesBruto = (brutoMesConComplementos / 30) * diasMes;

    // 3. Vacaciones no disfrutadas
    const inicioAnio = new Date(baja.getFullYear(), 0, 1);
    const inicioDevengoVac = alta > inicioAnio ? alta : inicioAnio;
    const diasTrabajadosAnio = diasEntre(inicioDevengoVac, baja);
    const vacGeneradas = (diasTrabajadosAnio / 365) * 30;
    const vacPendientes = Math.max(0, vacGeneradas - vacDisfrutadas);
    const importeVacBruto = vacPendientes * salarioDiario;

    // 4. Pagas extra pendientes (14 pagas)
    let importeExtrasBruto = 0;
    if (numPagas === 14) {
      if (devengoExtras === "anual") {
        const iniNav = new Date(baja.getFullYear(), 0, 1);
        const iniVer =
          baja.getMonth() >= 6
            ? new Date(baja.getFullYear(), 6, 1)
            : new Date(baja.getFullYear() - 1, 6, 1);
        const dNav = diasEntre(alta > iniNav ? alta : iniNav, baja);
        const dVer = diasEntre(alta > iniVer ? alta : iniVer, baja);
        importeExtrasBruto =
          (Math.min(dNav, 365) / 365) * brutoPaga +
          (Math.min(dVer, 365) / 365) * brutoPaga;
      } else {
        const inicioSemestre =
          baja.getMonth() < 6
            ? new Date(baja.getFullYear(), 0, 1)
            : new Date(baja.getFullYear(), 6, 1);
        const inicioDevengoExtra =
          alta > inicioSemestre ? alta : inicioSemestre;
        const diasSemestre = diasEntre(inicioDevengoExtra, baja);
        importeExtrasBruto =
          (Math.min(diasSemestre, 182.5) / 182.5) * brutoPaga;
      }
    }

    // 5. Descuento preaviso incumplido
    const descuentoPreaviso = diasPreaviso * salarioDiario;
    document.getElementById("row-preaviso").hidden = descuentoPreaviso <= 0;
    document.getElementById("res-preaviso").textContent =
      `-${eur.format(descuentoPreaviso)}`;

    const finiquitoBruto = Math.max(
      0,
      importeMesBruto +
        importeVacBruto +
        importeExtrasBruto -
        descuentoPreaviso,
    );

    const baseSsMesProporcional = Math.min(
      importeMesBruto * (numPagas / 12),
      (ssCfg.topeMensual / 30) * diasMes,
    );
    const ssSobreMes = baseSsMesProporcional * ssCfg.rate;
    const ssSobreVac = importeVacBruto * ssCfg.rate;
    const irpfSobreFiniquito = finiquitoBruto * irpfAplicado;
    const deduccionesFiniquito = Math.min(
      finiquitoBruto,
      ssSobreMes + ssSobreVac + irpfSobreFiniquito,
    );
    const finiquitoNeto = Math.max(0, finiquitoBruto - deduccionesFiniquito);

    // 6. Indemnización
    const diasIndemnizacion = calcularDiasIndemnizacion(tipo, alta, baja);
    const indemnizacionBruto = diasIndemnizacion * salarioDiario;
    let indemnizacionNeto = indemnizacionBruto;
    let indemTaxText = "No aplica en baja voluntaria";

    if (tipo === "improcedente" || tipo === "objetivo") {
      const exento = Math.min(indemnizacionBruto, 180000);
      const exceso = Math.max(0, indemnizacionBruto - 180000);
      indemnizacionNeto = exento + exceso * (1 - irpfAplicado);
      indemTaxText =
        exceso > 0
          ? "Exenta hasta 180.000 € (exceso tributa IRPF)"
          : "Exenta de IRPF* (en conciliación/juzgado)";
    } else if (tipo === "fin_temporal") {
      indemnizacionNeto = indemnizacionBruto * (1 - irpfAplicado);
      indemTaxText = "Tributa en IRPF (sin cotización SS)";
    } else if (tipo === "disciplinario") {
      indemTaxText =
        "0 € si es procedente (33/45 días si se impugna y declara improcedente)";
    } else if (tipo === "periodo_prueba") {
      indemTaxText =
        "Sin indemnización legal en periodo de prueba (sí finiquito completo)";
    }

    const totalBruto = finiquitoBruto + indemnizacionBruto;
    const totalNeto = finiquitoNeto + indemnizacionNeto;

    const meses = mesesProrrateados(alta, baja);
    const anios = Math.floor(meses / 12);
    const mesesResto = meses % 12;

    // 7. Precisión
    const irpfConfigured = useExactIrpf || irpfMode === "m145";
    const hasExtraRefinement =
      ssCfg.isCustom ||
      vacDisfrutadas > 0 ||
      diasMesRaw !== "" ||
      complementosMensuales > 0;
    actualizarPrecision(
      mode,
      irpfConfigured,
      !pagasUnknown,
      hasExtraRefinement,
    );

    // 8. Barra proporcional
    const sumaPositiva = Math.max(
      0.01,
      importeMesBruto +
        importeVacBruto +
        importeExtrasBruto +
        indemnizacionBruto,
    );
    document.getElementById("seg-mes").style.width =
      `${(importeMesBruto / sumaPositiva) * 100}%`;
    document.getElementById("seg-vac").style.width =
      `${(importeVacBruto / sumaPositiva) * 100}%`;
    document.getElementById("seg-ext").style.width =
      `${(importeExtrasBruto / sumaPositiva) * 100}%`;
    document.getElementById("seg-ind").style.width =
      `${(indemnizacionBruto / sumaPositiva) * 100}%`;

    // 9. Pintar ticket
    document.getElementById("res-total-neto").textContent =
      eur.format(totalNeto);
    document.getElementById("res-total-bruto").textContent =
      eur.format(totalBruto);
    document.getElementById("res-antiguedad").textContent =
      `Antigüedad computada: ${anios} año(s) y ${mesesResto} mes(es)`;

    document.getElementById("res-salario-mes").textContent =
      eur.format(importeMesBruto);
    document.getElementById("res-vac-dias").textContent =
      vacPendientes.toFixed(1);
    document.getElementById("res-vacaciones").textContent =
      eur.format(importeVacBruto);
    document.getElementById("res-pagas-extra").textContent =
      eur.format(importeExtrasBruto);
    document.getElementById("res-finiquito-bruto").textContent =
      eur.format(finiquitoBruto);
    document.getElementById("res-finiquito-deduc").textContent =
      `-${eur.format(deduccionesFiniquito)}`;
    document.getElementById("res-finiquito-neto").textContent =
      eur.format(finiquitoNeto);

    document.getElementById("res-indem-dias").textContent =
      diasIndemnizacion.toFixed(1);
    document.getElementById("res-indem-tax").textContent = indemTaxText;
    document.getElementById("res-indemnizacion-neto").textContent =
      eur.format(indemnizacionNeto);

    document.getElementById("res-bruto-mes").textContent =
      eur.format(brutoPaga);
    document.getElementById("res-anual").textContent = eur.format(salarioAnual);
    document.getElementById("res-diario").textContent =
      `${eur.format(salarioDiario)}/día`;

    const irpfSourceTag = useExactIrpf
      ? "nómina"
      : irpfMode === "m145"
        ? `Mod. 145 · Sit. ${m145.situacion}`
        : "est.";
    document.getElementById("res-irpf-usado").textContent =
      `${(irpfAplicado * 100).toFixed(2)}% (${irpfSourceTag})`;
    document.getElementById("res-ss-usado").textContent =
      `${ssCfg.pct.toFixed(2)}%`;

    document.getElementById("irpf-auto-hint").textContent = useExactIrpf
      ? "Aplicando tu porcentaje exacto de nómina."
      : `Estimado automáticamente: ${(irpfAplicado * 100).toFixed(2)}% (cambia a "Modelo 145" para ajustarlo).`;

    const printMeta = document.getElementById("print-summary-meta");
    if (printMeta) {
      const modoTexto = mode === "neto" ? "Neto mensual" : "Bruto mensual";
      printMeta.textContent = `Fecha: ${new Date().toLocaleDateString("es-ES")} · ${modoTexto}: ${eur.format(salarioIntroducido)} (${numPagas} pagas) · IRPF: ${(irpfAplicado * 100).toFixed(2)}% · SS: ${ssCfg.pct.toFixed(2)}%`;
    }
  }

  // =========================================================
  // 5. EVENTOS DE INTERFAZ (MODO DUAL, MODELO 145, SS Y WIZARD)
  // =========================================================
  function setSalaryMode(mode) {
    salaryModeIn.value = mode;
    document.querySelectorAll("[data-salary-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.salaryMode === mode);
    });
    if (mode === "neto") {
      salaryLabel.textContent = "Ingreso mensual habitual en tu cuenta (€)";
      salaryHelp.textContent =
        "Pon lo que recibes un mes normal (sin contar si un mes cobraste paga extra).";
    } else {
      salaryLabel.textContent = "Salario bruto mensual (€)";
      salaryHelp.textContent =
        "Importe bruto de una nómina ordinaria (sin incluir las extras si cobras 14 pagas).";
    }
    calcular();
  }

  document.querySelectorAll("[data-salary-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setSalaryMode(btn.dataset.salaryMode));
  });

  function setPagasOption(val) {
    document.querySelectorAll("[data-pagas]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.pagas === val);
    });
    if (val === "unknown") {
      pagasUnknown = true;
      numPagasIn.value = "12";
      pagasHint.hidden = false;
    } else {
      pagasUnknown = false;
      numPagasIn.value = val;
      pagasHint.hidden = true;
    }
    calcular();
  }

  document.querySelectorAll("[data-pagas]").forEach((btn) => {
    btn.addEventListener("click", () => setPagasOption(btn.dataset.pagas));
  });

  // Switch IRPF: % exacto vs Modelo 145
  function setIrpfMode(mode) {
    irpfModeIn.value = mode;
    document.querySelectorAll("[data-irpf-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.irpfMode === mode);
    });
    irpfExactBox.hidden = mode !== "exacto";
    irpfM145Box.hidden = mode !== "m145";
    calcular();
  }

  document.querySelectorAll("[data-irpf-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setIrpfMode(btn.dataset.irpfMode));
  });

  // Modelo 145: Situación familiar e hijos dinámicos
  function syncM145UI() {
    const sit = parseInt(m145SitIn.value, 10) || 3;
    let hijos = parseInt(m145HijosIn.value, 10) || 0;

    // En Situación 1 siempre hay al menos 1 hijo a cargo
    const btnHijo0 = document.querySelector('[data-m145-hijos="0"]');
    if (sit === 1) {
      btnHijo0.disabled = true;
      if (hijos < 1) {
        hijos = 1;
        m145HijosIn.value = "1";
      }
      m145Sit1Note.hidden = false;
    } else {
      btnHijo0.disabled = false;
      m145Sit1Note.hidden = true;
    }

    document.querySelectorAll("[data-m145-sit]").forEach((btn) => {
      btn.classList.toggle(
        "is-active",
        parseInt(btn.dataset.m145Sit, 10) === sit,
      );
    });
    document.querySelectorAll("[data-m145-hijos]").forEach((btn) => {
      btn.classList.toggle(
        "is-active",
        parseInt(btn.dataset.m145Hijos, 10) === hijos,
      );
    });

    m145HijosExtras.hidden = hijos === 0;
    m145PorEnteroWrap.hidden = sit === 1;

    // Limitar opción de menores de 3 años al número total de hijos
    Array.from(m145Menores3In.options).forEach((opt) => {
      opt.disabled = parseInt(opt.value, 10) > hijos;
    });
    if (parseInt(m145Menores3In.value, 10) > hijos) {
      m145Menores3In.value = String(hijos);
    }
  }

  document.querySelectorAll("[data-m145-sit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      m145SitIn.value = btn.dataset.m145Sit;
      syncM145UI();
      calcular();
    });
  });

  document.querySelectorAll("[data-m145-hijos]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      m145HijosIn.value = btn.dataset.m145Hijos;
      syncM145UI();
      calcular();
    });
  });

  // Switch Seguridad Social: Por contrato vs % exacto
  function setSsMode(mode) {
    ssModeIn.value = mode;
    document.querySelectorAll("[data-ss-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ssMode === mode);
    });
    ssPerfilBox.hidden = mode !== "perfil";
    ssExactBox.hidden = mode !== "exacto";
    calcular();
  }

  document.querySelectorAll("[data-ss-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setSsMode(btn.dataset.ssMode));
  });

  ssPerfilIn.addEventListener("change", () => {
    const p = SS_PRESETS[ssPerfilIn.value];
    if (p) {
      ssCcIn.value = p.cc.toFixed(2);
      ssDesempleoIn.value = p.desempleo.toFixed(2);
      ssFpIn.value = p.fp.toFixed(2);
      ssMeiIn.value = p.mei.toFixed(2);
      ssTopeIn.value = p.tope;
      ssManualIn.value = (p.cc + p.desempleo + p.fp + p.mei).toFixed(2);
    }
    calcular();
  });

  // Modo Asistente paso a paso
  const steps = Array.from(document.querySelectorAll(".calc-step"));
  const wizPrev = document.getElementById("wiz-prev");
  const wizNext = document.getElementById("wiz-next");
  const stepLabel = document.getElementById("wizard-step-label");
  const stepPct = document.getElementById("wizard-step-pct");
  const barFill = document.getElementById("wizard-bar-fill");

  function renderWizardStep() {
    steps.forEach((el) => {
      el.classList.toggle(
        "active-step",
        parseInt(el.dataset.step, 10) === currentStep,
      );
    });
    const activeEl = steps[currentStep - 1];
    const pct = Math.round((currentStep / totalSteps) * 100);
    stepLabel.textContent = `Paso ${currentStep} de ${totalSteps} · ${activeEl.dataset.stepTitle}`;
    stepPct.textContent = `${pct}%`;
    barFill.style.width = `${pct}%`;
    wizPrev.disabled = currentStep === 1;
    wizNext.textContent =
      currentStep === totalSteps ? "Ver resumen final ✓" : "Siguiente →";
    if (currentStep === 4) precisePanel.open = true;
  }

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".mode-btn")
        .forEach((b) => b.classList.toggle("is-active", b === btn));
      if (btn.dataset.view === "wizard") {
        form.classList.add("is-wizard");
        currentStep = 1;
        renderWizardStep();
      } else {
        form.classList.remove("is-wizard");
        precisePanel.open = false;
      }
    });
  });

  wizPrev.addEventListener("click", () => {
    if (currentStep > 1) {
      currentStep -= 1;
      renderWizardStep();
    }
  });

  wizNext.addEventListener("click", () => {
    if (currentStep < totalSteps) {
      currentStep += 1;
      renderWizardStep();
    } else {
      document
        .querySelector(".result-card")
        .scrollIntoView({ behavior: "smooth" });
    }
  });

  // =========================================================
  // 6. PDF Y ENLACE COMPARTIBLE
  // =========================================================
  document
    .getElementById("btn-print-pdf")
    .addEventListener("click", () => window.print());

  document
    .getElementById("btn-share-link")
    .addEventListener("click", async () => {
      const params = new URLSearchParams({
        m: salaryModeIn.value,
        s: salaryInput.value,
        p: pagasUnknown ? "unknown" : numPagasIn.value,
        t: tipoSelect.value,
        a: altaIn.value,
        b: bajaIn.value,
        im: irpfModeIn.value,
        sm: ssModeIn.value,
      });
      if (irpfModeIn.value === "exacto" && irpfManualIn.value.trim() !== "") {
        params.set("i", irpfManualIn.value.trim());
      } else if (irpfModeIn.value === "m145") {
        params.set("sit", m145SitIn.value);
        params.set("h", m145HijosIn.value);
        if (parseInt(m145Menores3In.value, 10) > 0)
          params.set("m3", m145Menores3In.value);
      }
      if (ssModeIn.value === "exacto") {
        params.set("ss", ssManualIn.value);
      } else {
        params.set("sp", ssPerfilIn.value);
      }
      if (parseFloat(vacDisfrutadasIn.value) > 0)
        params.set("v", vacDisfrutadasIn.value);

      const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
      const fb = document.getElementById("share-feedback");
      try {
        await navigator.clipboard.writeText(url);
        fb.textContent =
          "Enlace copiado con tus datos (sin guardar nada en el servidor).";
        setTimeout(() => {
          fb.textContent = "";
        }, 3500);
      } catch {
        fb.textContent = url;
      }
    });

  function loadFromQuery() {
    const q = new URLSearchParams(window.location.search);
    if (q.get("m") === "neto" || q.get("m") === "bruto")
      setSalaryMode(q.get("m"));
    if (q.has("s")) salaryInput.value = q.get("s");
    if (q.has("p")) setPagasOption(q.get("p"));
    if (q.has("t")) tipoSelect.value = q.get("t");
    if (q.has("a")) altaIn.value = q.get("a");
    if (q.has("b")) bajaIn.value = q.get("b");
    if (q.get("im") === "m145" || q.get("im") === "exacto")
      setIrpfMode(q.get("im"));
    if (q.has("i")) irpfManualIn.value = q.get("i");
    if (q.has("sit")) m145SitIn.value = q.get("sit");
    if (q.has("h")) m145HijosIn.value = q.get("h");
    if (q.has("m3")) m145Menores3In.value = q.get("m3");
    if (q.get("sm") === "exacto" || q.get("sm") === "perfil")
      setSsMode(q.get("sm"));
    if (q.has("ss")) ssManualIn.value = q.get("ss");
    if (q.has("sp") && SS_PRESETS[q.get("sp")]) {
      ssPerfilIn.value = q.get("sp");
      ssPerfilIn.dispatchEvent(new Event("change"));
    }
    if (q.has("v")) vacDisfrutadasIn.value = q.get("v");
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    calcular();
  });
  form.addEventListener("input", calcular);
  form.addEventListener("change", calcular);

  loadFromQuery();
  syncM145UI();
  calcular();
})();
