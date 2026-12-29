(() => {
  const form = document.getElementById('nomina-form');
  if (!form) return;

  const eur = new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  });

  const SS_PRESETS = {
    indef_2027: {
      year: 2027,
      cc: 4.70, des: 1.55, fp: 0.10, mei: 0.17,
      eCc: 23.60, eDes: 5.50, eFogasa: 0.20, eFp: 0.60, eMei: 0.83,
    },
    temp_2027: {
      year: 2027,
      cc: 4.70, des: 1.60, fp: 0.10, mei: 0.17,
      eCc: 23.60, eDes: 6.70, eFogasa: 0.20, eFp: 0.60, eMei: 0.83,
    },
    indef_2026: {
      year: 2026,
      cc: 4.70, des: 1.55, fp: 0.10, mei: 0.15,
      eCc: 23.60, eDes: 5.50, eFogasa: 0.20, eFp: 0.60, eMei: 0.75,
    },
    temp_2026: {
      year: 2026,
      cc: 4.70, des: 1.60, fp: 0.10, mei: 0.15,
      eCc: 23.60, eDes: 6.70, eFogasa: 0.20, eFp: 0.60, eMei: 0.75,
    },
    sin_desempleo: {
      year: 2027,
      cc: 4.70, des: 0.00, fp: 0.00, mei: 0.17,
      eCc: 23.60, eDes: 0.00, eFogasa: 0.00, eFp: 0.00, eMei: 0.83,
    },
  };

  // Controles del formulario
  const modeIn = document.getElementById('nom-mode');
  const amountIn = document.getElementById('nom-amount');
  const amountLabel = document.getElementById('nom-amount-label');
  const amountHelp = document.getElementById('nom-amount-help');
  const pagasIn = document.getElementById('nom-pagas');
  const irpfManualIn = document.getElementById('nom-irpf-manual');
  const ssPerfilIn = document.getElementById('nom-ss-perfil');
  const atepIn = document.getElementById('nom-atep');
  const topeSsIn = document.getElementById('nom-tope-ss');

  // Controles Modelo 145
  const m145SitIn = document.getElementById('m145-situacion');
  const m145HijosIn = document.getElementById('m145-hijos');
  const m145Sit1Note = document.getElementById('m145-sit1-note');
  const m145HijosExtras = document.getElementById('m145-hijos-extras');
  const m145Menores3In = document.getElementById('m145-menores3');
  const m145PorEnteroWrap = document.getElementById('m145-por-entero-wrap');
  const m145PorEnteroIn = document.getElementById('m145-por-entero');
  const m145EdadIn = document.getElementById('m145-edad');
  const m145DiscapIn = document.getElementById('m145-discapacidad');
  const m145AscIn = document.getElementById('m145-ascendientes');
  const m145TempCortoIn = document.getElementById('m145-temporal-corto');
  const m145MovGeoIn = document.getElementById('m145-movilidad');
  const m145HipotecaIn = document.getElementById('m145-hipoteca');

  // =========================================================
  // 1. MOTOR AEAT 2026 / 2027 (MODELO 145 OFICIAL)
  // =========================================================
  function cuotaEscalaIRPF(base) {
    const tramos = [
      [12450, 0.19],
      [20200, 0.24],
      [35200, 0.30],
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
    for (let i = 0; i < hijos; i++) total += tabla[Math.min(i, 3)];
    total += Math.min(menores3, hijos) * 2800;
    return porEntero ? total : total * 0.5;
  }

  function getM145Config() {
    const sit = parseInt(m145SitIn.value, 10) || 3;
    const hijosRaw = parseInt(m145HijosIn.value, 10) || 0;
    const hijos = sit === 1 ? Math.max(1, hijosRaw) : Math.max(0, hijosRaw);
    const menores3 = Math.min(hijos, Math.max(0, parseInt(m145Menores3In.value, 10) || 0));
    return {
      situacion: sit,
      hijos,
      menores3,
      porEntero: sit === 1 ? true : m145PorEnteroIn.checked,
      edad: m145EdadIn.value,
      discapacidad: m145DiscapIn.value,
      ascendientes: parseInt(m145AscIn.value, 10) || 0,
      temporalCorto: m145TempCortoIn.checked,
      movilidadGeo: m145MovGeoIn.checked,
      hipotecaPre2013: m145HipotecaIn.checked,
    };
  }

  function calcIrpfAeat(grossAnnual, ssRate, topeMensual, m145, ejercicio) {
    if (grossAnnual <= 0) return 0;

    const umbral = umbralExencionArt81(m145.situacion, m145.hijos);
    if (grossAnnual <= umbral) {
      return m145.temporalCorto ? 0.02 : 0;
    }

    const ssAnnual = Math.min(grossAnnual, topeMensual * 12) * ssRate;
    const rnt = Math.max(0, grossAnnual - ssAnnual);

    let reduccion = 0;
    if (rnt <= 14852) {
      reduccion = 7302;
    } else if (rnt <= 17673.52) {
      reduccion = 7302 - 1.75 * (rnt - 14852);
    } else if (rnt <= 19747.5) {
      reduccion = Math.max(0, 2364.34 - 1.14 * (rnt - 17673.52));
    }

    let gastosOtros = 2000;
    if (m145.movilidadGeo) gastosOtros += 2000;
    if (m145.discapacidad === '33a64') gastosOtros += 3500;
    if (m145.discapacidad === '33a64_mov' || m145.discapacidad === '65mas') {
      gastosOtros += 7750;
    }

    const baseRet = Math.max(0, rnt - gastosOtros - reduccion);

    let minPersonal = 5550;
    if (m145.edad === '65a74') minPersonal += 1150;
    if (m145.edad === '75mas') minPersonal += 2550;
    if (m145.discapacidad === '33a64') minPersonal += 3000;
    if (m145.discapacidad === '33a64_mov') minPersonal += 6000;
    if (m145.discapacidad === '65mas') minPersonal += 12000;

    const minTotal =
      minPersonal +
      minimoDescendientes(m145.hijos, m145.menores3, m145.porEntero) +
      m145.ascendientes * 1150;

    let cuotaBase = Math.max(0, cuotaEscalaIRPF(baseRet) - cuotaEscalaIRPF(minTotal));

    if (ejercicio >= 2027) {
      let reduSmi = 0;
      if (grossAnnual <= 18004) {
        reduSmi = 1033.58;
      } else if (grossAnnual < 23171.89) {
        reduSmi = Math.max(0, 1033.58 - 0.2 * (grossAnnual - 18004));
      }
      cuotaBase = Math.max(0, cuotaBase - reduSmi);
    }

    const cuota =
      grossAnnual <= 35200
        ? Math.min(cuotaBase, 0.43 * (grossAnnual - umbral))
        : cuotaBase;

    let ratePct = Math.floor((cuota / grossAnnual) * 10000) / 100;
    if (m145.hipotecaPre2013 && grossAnnual < 33007.2) {
      ratePct = Math.max(0, ratePct - 2);
    }
    if (m145.temporalCorto && ratePct < 2) {
      ratePct = 2;
    }
    return Math.min(47, Math.max(0, ratePct)) / 100;
  }

  function solveGrossFromNet(targetNet, numPagas, ssRate, topeMensual, manualIrpf, m145, ejercicio) {
    let lo = targetNet;
    let hi = targetNet * 2.5 + 150;
    for (let i = 0; i < 45; i++) {
      const mid = (lo + hi) / 2;
      const irpf =
        manualIrpf !== null
          ? manualIrpf
          : calcIrpfAeat(mid * numPagas, ssRate, topeMensual, m145, ejercicio);
      const baseSs = Math.min(mid * (numPagas / 12), topeMensual);
      const net = mid - mid * irpf - baseSs * ssRate;
      if (net < targetNet) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // =========================================================
  // 2. CÁLCULO PRINCIPAL Y AUDITORÍA DE IRPF
  // =========================================================
  function calcular() {
    const errEl = document.getElementById('nom-error');
    errEl.textContent = '';

    const mode = modeIn.value;
    const amount = parseFloat(amountIn.value);
    const numPagas = parseInt(pagasIn.value, 10) || 14;
    const preset = SS_PRESETS[ssPerfilIn.value] || SS_PRESETS.indef_2027;
    const topeMensual = Math.max(1000, parseFloat(topeSsIn.value) || 5101);
    const atepPct = Math.max(0, parseFloat(atepIn.value) || 1.5);

    if (isNaN(amount) || amount <= 0) {
      errEl.textContent = 'Introduce un importe salarial positivo.';
      return;
    }

    const ssTrabPct = preset.cc + preset.des + preset.fp + preset.mei;
    const ssTrabRate = ssTrabPct / 100;
    const ssEmpPct =
      preset.eCc + preset.eDes + preset.eFogasa + preset.eFp + preset.eMei + atepPct;
    const ssEmpRate = ssEmpPct / 100;

    const m145 = getM145Config();
    const irpfRaw = irpfManualIn.value.trim();
    const hasManualIrpf = irpfRaw !== '' && !isNaN(parseFloat(irpfRaw));
    const manualIrpfRate = hasManualIrpf
      ? Math.min(0.47, Math.max(0, parseFloat(irpfRaw) / 100))
      : null;

    // 1. Determinar bruto por paga y bruto anual
    let brutoPaga;
    let brutoAnual;

    if (mode === 'neto') {
      brutoPaga = solveGrossFromNet(
        amount,
        numPagas,
        ssTrabRate,
        topeMensual,
        manualIrpfRate,
        m145,
        preset.year
      );
      brutoAnual = brutoPaga * numPagas;
    } else if (mode === 'bruto_anual') {
      brutoAnual = amount;
      brutoPaga = brutoAnual / numPagas;
    } else {
      brutoPaga = amount;
      brutoAnual = brutoPaga * numPagas;
    }

    // 2. Comparar IRPF de nómina vs mínimo oficial AEAT
    const aeatIrpfRate = calcIrpfAeat(brutoAnual, ssTrabRate, topeMensual, m145, preset.year);
    const irpfAplicado = hasManualIrpf ? manualIrpfRate : aeatIrpfRate;

    // 3. Desglose mensual y anual
    const baseProrrateadaSinTope = brutoPaga * (numPagas / 12);
    const baseSsMes = Math.min(baseProrrateadaSinTope, topeMensual);
    const topeAplicado = baseProrrateadaSinTope > topeMensual;

    const ssTrabMes = baseSsMes * ssTrabRate;
    const irpfMes = brutoPaga * irpfAplicado;
    const netoMesNormal = Math.max(0, brutoPaga - irpfMes - ssTrabMes);

    const pagaExtraNeta = numPagas === 14 ? brutoPaga * (1 - irpfAplicado) : 0;
    const netoAnual = netoMesNormal * 12 + (numPagas === 14 ? pagaExtraNeta * 2 : 0);

    const ssEmpMes = baseSsMes * ssEmpRate;
    const ssEmpAnual = ssEmpMes * 12;
    const costeEmpresaAnual = brutoAnual + ssEmpAnual;
    const costeEmpresaMes = costeEmpresaAnual / 12;

    // 4. Encabezado principal del ticket según enfoque de la página
    const defaultMode = form.dataset.defaultMode;
    const heroEyebrow = document.getElementById('nom-hero-eyebrow');
    const heroBig = document.getElementById('nom-hero-big');

    if (mode === 'neto') {
      heroEyebrow.textContent = 'Salario bruto mensual reconstruido';
      heroBig.textContent = eur.format(brutoPaga);
    } else if (window.location.pathname.includes('coste-empresa')) {
      heroEyebrow.textContent = 'Coste total mensual para la empresa';
      heroBig.textContent = eur.format(costeEmpresaMes);
    } else {
      heroEyebrow.textContent = `Salario neto mensual (${numPagas} pagas)`;
      heroBig.textContent = eur.format(netoMesNormal);
    }

    document.getElementById('nom-bruto-anual').textContent = eur.format(brutoAnual);
    document.getElementById('nom-neto-anual').textContent = eur.format(netoAnual);

    // 5. Auditor de IRPF
    const auditBox = document.getElementById('irpf-audit-box');
    const auditTitle = document.getElementById('audit-title');
    const auditPill = document.getElementById('audit-pill');
    const auditDesc = document.getElementById('audit-desc');

    const aeatPctStr = `${(aeatIrpfRate * 100).toFixed(2)}%`;
    const userPctStr = `${(irpfAplicado * 100).toFixed(2)}%`;

    if (!hasManualIrpf) {
      auditBox.className = 'audit-box audit-info';
      auditTitle.textContent = `Tipo oficial AEAT ${preset.year}: ${aeatPctStr}`;
      auditPill.textContent = `Mod. 145 · Sit. ${m145.situacion}`;
      auditDesc.textContent =
        'Calculado automáticamente con tu Modelo 145. Si escribes arriba el % real de tu nómina, auditamos si te retienen de más o de menos.';
    } else {
      const diffPp = (irpfAplicado - aeatIrpfRate) * 100;
      const diffEurAnual = Math.abs((irpfAplicado - aeatIrpfRate) * brutoAnual);

      if (Math.abs(diffPp) <= 0.35) {
        auditBox.className = 'audit-box audit-ok';
        auditTitle.textContent = 'Retención ajustada al mínimo oficial';
        auditPill.textContent = `AEAT: ${aeatPctStr}`;
        auditDesc.textContent =
          `Tu nómina (${userPctStr}) coincide prácticamente con el tipo oficial AEAT ${preset.year} (${aeatPctStr}) para tu perfil.`;
      } else if (diffPp > 0.35) {
        auditBox.className = 'audit-box audit-high';
        auditTitle.textContent = `+${diffPp.toFixed(2)} puntos sobre el mínimo AEAT (${aeatPctStr})`;
        auditPill.textContent = 'Retención alta';
        auditDesc.textContent =
          `Te retienen unos ${eur.format(diffEurAnual)}/año por encima del mínimo base. Es habitual tras regularizaciones a mitad de año o previsión de variables/pluses; si al cierre anual sobra, Hacienda lo devuelve en la Renta.`;
      } else {
        auditBox.className = 'audit-box audit-low';
        auditTitle.textContent = `${diffPp.toFixed(2)} puntos por debajo del mínimo AEAT (${aeatPctStr})`;
        auditPill.textContent = 'Ojo en la Renta';
        auditDesc.textContent =
          `Te están reteniendo unos ${eur.format(diffEurAnual)}/año menos de lo estimado para tu salario anual. Revisa si hay deducciones familiares en el Modelo 145 o reserva esa diferencia para la Declaración de la Renta.`;
      }
    }

    // 6. Barra proporcional del coste total laboral
    const irpfAnual = brutoAnual * irpfAplicado;
    const ssTrabAnual = ssTrabMes * 12;
    const totalBase = Math.max(0.01, costeEmpresaAnual);

    const pNeto = (netoAnual / totalBase) * 100;
    const pIrpf = (irpfAnual / totalBase) * 100;
    const pSsTrab = (ssTrabAnual / totalBase) * 100;
    const pSsEmp = (ssEmpAnual / totalBase) * 100;

    document.getElementById('nom-seg-neto').style.width = `${pNeto}%`;
    document.getElementById('nom-seg-irpf').style.width = `${pIrpf}%`;
    document.getElementById('nom-seg-sstrab').style.width = `${pSsTrab}%`;
    document.getElementById('nom-seg-ssemp').style.width = `${pSsEmp}%`;

    document.getElementById('pct-neto').textContent = `${pNeto.toFixed(0)}%`;
    document.getElementById('pct-irpf').textContent = `${pIrpf.toFixed(0)}%`;
    document.getElementById('pct-sstrab').textContent = `${pSsTrab.toFixed(0)}%`;
    document.getElementById('pct-ssemp').textContent = `${pSsEmp.toFixed(0)}%`;

    // 7. Desglose nómina y SS trabajador
    document.getElementById('nom-bruto-mes').textContent = eur.format(brutoPaga);
    document.getElementById('nom-base-ss').textContent = eur.format(baseSsMes);
    document.getElementById('nom-irpf-pct').textContent = userPctStr;
    document.getElementById('nom-irpf-mes').textContent = `-${eur.format(irpfMes)}`;
    document.getElementById('nom-ss-pct').textContent = `${ssTrabPct.toFixed(2)}%`;
    document.getElementById('nom-ss-mes').textContent = `-${eur.format(ssTrabMes)}`;

    document.getElementById('det-cc-p').textContent = `${preset.cc.toFixed(2)}%`;
    document.getElementById('det-cc-e').textContent = eur.format(baseSsMes * (preset.cc / 100));
    document.getElementById('det-des-p').textContent = `${preset.des.toFixed(2)}%`;
    document.getElementById('det-des-e').textContent = eur.format(baseSsMes * (preset.des / 100));
    document.getElementById('det-fp-p').textContent = `${preset.fp.toFixed(2)}%`;
    document.getElementById('det-fp-e').textContent = eur.format(baseSsMes * (preset.fp / 100));
    document.getElementById('det-mei-p').textContent = `${preset.mei.toFixed(2)}%`;
    document.getElementById('det-mei-e').textContent = eur.format(baseSsMes * (preset.mei / 100));

    document.getElementById('nom-neto-mes').textContent = eur.format(netoMesNormal);

    const rowExtra = document.getElementById('row-paga-extra');
    rowExtra.hidden = numPagas !== 14;
    document.getElementById('nom-extra-neta').textContent = eur.format(pagaExtraNeta);

    // 8. Bloque coste empresa
    document.getElementById('nom-emp-mes').textContent = `${eur.format(costeEmpresaMes)}/mes`;
    document.getElementById('nom-emp-anual').textContent = eur.format(costeEmpresaAnual);
    document.getElementById('nom-emp-ss-pct').textContent = `${ssEmpPct.toFixed(2)}%`;
    document.getElementById('nom-emp-ss-mes').textContent = `${eur.format(ssEmpMes)}/mes`;
    document.getElementById('nom-tope-note').hidden = !topeAplicado;

    // 9. Enlace puente directo al simulador de finiquito con datos precargados
    const finParams = new URLSearchParams({
      m: 'bruto',
      s: brutoPaga.toFixed(2),
      p: String(numPagas),
      im: 'exacto',
      i: (irpfAplicado * 100).toFixed(2),
      sm: 'perfil',
      sp: ssPerfilIn.value,
    });
    document.getElementById('nom-bridge-finiquito').href =
      `/calculadora-finiquito-baja-voluntaria/?${finParams.toString()}`;

    // 10. Resumen impresión PDF
    const printMeta = document.getElementById('nom-print-meta');
    if (printMeta) {
      printMeta.textContent =
        `Fecha: ${new Date().toLocaleDateString('es-ES')} · Bruto anual: ${eur.format(brutoAnual)} (${numPagas} pagas) · IRPF: ${userPctStr} · SS Trabajador: ${ssTrabPct.toFixed(2)}% · Coste empresa: ${eur.format(costeEmpresaAnual)}/año`;
    }
  }

  // =========================================================
  // 3. EVENTOS DE INTERFAZ Y MODELO 145
  // =========================================================
  function setMode(mode) {
    modeIn.value = mode;
    document.querySelectorAll('[data-nom-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.nomMode === mode);
    });
    if (mode === 'neto') {
      amountLabel.textContent = 'Ingreso mensual neto en tu cuenta (€)';
      amountHelp.textContent = 'Lo que recibes un mes normal (sin contar paga extra).';
    } else if (mode === 'bruto_anual') {
      amountLabel.textContent = 'Salario bruto anual (€/año)';
      amountHelp.textContent = 'Total bruto pactado al año incluyendo pagas extras.';
    } else {
      amountLabel.textContent = 'Salario bruto mensual por paga (€)';
      amountHelp.textContent = 'Casilla "Total devengado" de una nómina ordinaria.';
    }
    calcular();
  }

  document.querySelectorAll('[data-nom-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prevMode = modeIn.value;
      const nextMode = btn.dataset.nomMode;
      if (prevMode !== nextMode) {
        // Ajuste amigable de cifra orientativa al cambiar de escala mensual <-> anual
        const val = parseFloat(amountIn.value) || 0;
        if (nextMode === 'bruto_anual' && val < 6000) amountIn.value = '24000';
        if (nextMode !== 'bruto_anual' && val > 8000) amountIn.value = nextMode === 'neto' ? '1450' : '1800';
      }
      setMode(nextMode);
    });
  });

  function setPagas(val) {
    pagasIn.value = val;
    document.querySelectorAll('[data-nom-pagas]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.nomPagas === String(val));
    });
    calcular();
  }

  document.querySelectorAll('[data-nom-pagas]').forEach((btn) => {
    btn.addEventListener('click', () => setPagas(btn.dataset.nomPagas));
  });

  function syncM145UI() {
    const sit = parseInt(m145SitIn.value, 10) || 3;
    let hijos = parseInt(m145HijosIn.value, 10) || 0;
    const btn0 = document.querySelector('[data-m145-hijos="0"]');

    if (sit === 1) {
      btn0.disabled = true;
      if (hijos < 1) {
        hijos = 1;
        m145HijosIn.value = '1';
      }
      m145Sit1Note.hidden = false;
    } else {
      btn0.disabled = false;
      m145Sit1Note.hidden = true;
    }

    document.querySelectorAll('[data-m145-sit]').forEach((btn) => {
      btn.classList.toggle('is-active', parseInt(btn.dataset.m145Sit, 10) === sit);
    });
    document.querySelectorAll('[data-m145-hijos]').forEach((btn) => {
      btn.classList.toggle('is-active', parseInt(btn.dataset.m145Hijos, 10) === hijos);
    });

    m145HijosExtras.hidden = hijos === 0;
    m145PorEnteroWrap.hidden = sit === 1;

    Array.from(m145Menores3In.options).forEach((opt) => {
      opt.disabled = parseInt(opt.value, 10) > hijos;
    });
    if (parseInt(m145Menores3In.value, 10) > hijos) {
      m145Menores3In.value = String(hijos);
    }
  }

  document.querySelectorAll('[data-m145-sit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      m145SitIn.value = btn.dataset.m145Sit;
      syncM145UI();
      calcular();
    });
  });

  document.querySelectorAll('[data-m145-hijos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      m145HijosIn.value = btn.dataset.m145Hijos;
      syncM145UI();
      calcular();
    });
  });

  // PDF y compartir enlace
  document.getElementById('nom-btn-pdf').addEventListener('click', () => window.print());

  document.getElementById('nom-btn-share').addEventListener('click', async () => {
    const params = new URLSearchParams({
      m: modeIn.value,
      a: amountIn.value,
      p: pagasIn.value,
      sp: ssPerfilIn.value,
      sit: m145SitIn.value,
      h: m145HijosIn.value,
    });
    if (irpfManualIn.value.trim() !== '') params.set('i', irpfManualIn.value.trim());

    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    const fb = document.getElementById('nom-share-fb');
    try {
      await navigator.clipboard.writeText(url);
      fb.textContent = 'Enlace copiado con tus datos (sin guardar nada en el servidor).';
      setTimeout(() => { fb.textContent = ''; }, 3500);
    } catch {
      fb.textContent = url;
    }
  });

  function loadInitialState() {
    const q = new URLSearchParams(window.location.search);
    setMode(q.get('m') || form.dataset.defaultMode || 'neto');
    if (q.has('a')) amountIn.value = q.get('a');
    setPagas(q.get('p') || form.dataset.defaultPagas || '14');
    if (q.has('i')) irpfManualIn.value = q.get('i');
    if (q.has('sp') && SS_PRESETS[q.get('sp')]) ssPerfilIn.value = q.get('sp');
    if (q.has('sit')) m145SitIn.value = q.get('sit');
    if (q.has('h')) m145HijosIn.value = q.get('h');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    calcular();
  });
  form.addEventListener('input', calcular);
  form.addEventListener('change', calcular);

  loadInitialState();
  syncM145UI();
  calcular();
})();
