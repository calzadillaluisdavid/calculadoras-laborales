(() => {
  const form = document.getElementById('dp-form');
  if (!form) return;

  const eur = new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  });

  const payersContainer = document.getElementById('payers-container');
  const yearIn = document.getElementById('dp-year');
  const hijosIn = document.getElementById('dp-hijos');
  const hijosExtras = document.getElementById('dp-hijos-extras');
  const menores3In = document.getElementById('dp-menores3');
  const porEnteroIn = document.getElementById('dp-por-entero');
  const edadIn = document.getElementById('dp-edad');
  const discapIn = document.getElementById('dp-discapacidad');
  const ascIn = document.getElementById('dp-ascendientes');
  const movIn = document.getElementById('dp-movilidad');

  const PRESETS = {
    cambio_trabajo: [
      { nombre: 'Empresa 1 (inicio de año)', tipo: 'empresa', bruto: 12000, retMode: 'pct', retVal: 6, ssCustom: 0 },
      { nombre: 'Empresa 2 (nuevo empleo)', tipo: 'empresa', bruto: 14000, retMode: 'pct', retVal: 8, ssCustom: 0 },
    ],
    trabajo_paro: [
      { nombre: 'Empresa anterior', tipo: 'empresa', bruto: 16000, retMode: 'pct', retVal: 10, ssCustom: 0 },
      { nombre: 'SEPE (Prestación por desempleo)', tipo: 'sepe', bruto: 5000, retMode: 'pct', retVal: 0, ssCustom: 0 },
    ],
  };

  let payers = [];
  let nextId = 1;

  // =========================================================
  // 1. RENDERIZADO DINÁMICO DE TARJETAS DE PAGADORES
  // =========================================================
  function ssRateForType(tipo, year) {
    if (tipo === 'sepe') return 0.047;
    if (tipo === 'empresa') return year >= 2027 ? 0.0652 : 0.065;
    return 0;
  }

  function renderPayers() {
    const year = parseInt(yearIn.value, 10) || 2026;
    payersContainer.innerHTML = payers
      .map((p, idx) => {
        const ssAuto = p.bruto * ssRateForType(p.tipo, year);
        const canRemove = payers.length > 2;
        return `
        <div class="payer-card" data-payer-id="${p.id}">
          <div class="payer-head">
            <span class="payer-num">Pagador ${idx + 1}</span>
            <input type="text" class="payer-name-in" data-field="nombre" value="${p.nombre.replace(/"/g, '"')}" aria-label="Nombre del pagador ${idx + 1}">
            ${canRemove ? `<button type="button" class="btn-remove-payer" data-remove="${p.id}" title="Eliminar pagador">✕</button>` : ''}
          </div>

          <div class="field-row">
            <div class="field">
              <label>Tipo de pagador</label>
              <select data-field="tipo">
                <option value="empresa" ${p.tipo === 'empresa' ? 'selected' : ''}>Empresa / Nómina (SS ~${year >= 2027 ? '6,52%' : '6,50%'})</option>
                <option value="sepe" ${p.tipo === 'sepe' ? 'selected' : ''}>SEPE / Paro (SS ~4,70%)</option>
                <option value="custom" ${p.tipo === 'custom' ? 'selected' : ''}>Certificado exacto (SS manual €)</option>
              </select>
            </div>
            <div class="field">
              <label>Total bruto cobrado (€)</label>
              <input type="number" min="0" step="50" data-field="bruto" value="${p.bruto}">
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>IRPF ya retenido (${p.retMode === 'pct' ? '%' : '€'})</label>
              <div class="ret-input-group">
                <input type="number" min="0" max="${p.retMode === 'pct' ? '47' : '250000'}" step="${p.retMode === 'pct' ? '0.1' : '10'}" data-field="retVal" value="${p.retVal}">
                <div class="ret-unit-switch" role="group" aria-label="Unidad de retención">
                  <button type="button" class="${p.retMode === 'pct' ? 'is-active' : ''}" data-ret-mode="pct">%</button>
                  <button type="button" class="${p.retMode === 'eur' ? 'is-active' : ''}" data-ret-mode="eur">€</button>
                </div>
              </div>
              <small class="payer-ret-hint" data-ret-hint="${p.id}"></small>
            </div>

            <div class="field" ${p.tipo === 'custom' ? '' : 'hidden'}>
              <label>Seguridad Social pagada (€)</label>
              <input type="number" min="0" step="10" data-field="ssCustom" value="${p.ssCustom || Math.round(ssAuto)}">
            </div>
            <div class="field ss-auto-note" ${p.tipo === 'custom' ? 'hidden' : ''}>
              <label>SS deducible estimada</label>
              <strong data-ss-hint="${p.id}">${eur.format(ssAuto)}</strong>
            </div>
          </div>
        </div>`;
      })
      .join('');
    calcular();
  }

  // =========================================================
  // 2. MOTOR FISCAL IRPF ANUAL (RENTA 2026 Y 2027)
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
    for (const [lim, r] of tramos) {
      if (base > prev) {
        tax += (Math.min(base, lim) - prev) * r;
        prev = lim;
      } else break;
    }
    return tax;
  }

  function minimoDescendientes(hijos, menores3, porEntero) {
    if (hijos <= 0) return 0;
    const tabla = [2400, 2700, 4000, 4500];
    let total = 0;
    for (let i = 0; i < hijos; i++) total += tabla[Math.min(i, 3)];
    total += Math.min(menores3, hijos) * 2800;
    return porEntero ? total : total * 0.5;
  }

  function calcular() {
    const errEl = document.getElementById('dp-error');
    errEl.textContent = '';

    const year = parseInt(yearIn.value, 10) || 2026;
    let brutoTotal = 0;
    let ssTotal = 0;
    let retTotal = 0;
    const brutosValidos = [];

    payers.forEach((p) => {
      const b = Math.max(0, parseFloat(p.bruto) || 0);
      const ss =
        p.tipo === 'custom'
          ? Math.max(0, parseFloat(p.ssCustom) || 0)
          : Math.min(b, 5101 * 12) * ssRateForType(p.tipo, year);
      const retVal = Math.max(0, parseFloat(p.retVal) || 0);
      const retEur = p.retMode === 'pct' ? b * Math.min(0.47, retVal / 100) : Math.min(b, retVal);

      brutoTotal += b;
      ssTotal += ss;
      retTotal += retEur;
      if (b > 0) brutosValidos.push(b);

      const retHint = document.querySelector(`[data-ret-hint="${p.id}"]`);
      if (retHint) {
        retHint.textContent =
          p.retMode === 'pct'
            ? `Equivale a ${eur.format(retEur)} retenidos.`
            : b > 0
            ? `Equivale al ${((retEur / b) * 100).toFixed(2)}% de retención.`
            : '';
      }
      const ssHint = document.querySelector(`[data-ss-hint="${p.id}"]`);
      if (ssHint) ssHint.textContent = eur.format(ss);
    });

    if (brutoTotal <= 0) {
      errEl.textContent = 'Introduce al menos un importe bruto positivo.';
      return;
    }

    // 1. Rendimiento Neto del Trabajo previo y Reducción Art. 20 LIRPF
    const rntPrevio = Math.max(0, brutoTotal - ssTotal);
    let redArt20 = 0;
    if (rntPrevio <= 14852) {
      redArt20 = 7302;
    } else if (rntPrevio <= 17673.52) {
      redArt20 = 7302 - 1.75 * (rntPrevio - 14852);
    } else if (rntPrevio <= 19747.5) {
      redArt20 = Math.max(0, 2364.34 - 1.14 * (rntPrevio - 17673.52));
    }

    // 2. Otros gastos deducibles Art. 19.2.f LIRPF
    let otrosGastos = 2000;
    if (movIn.checked) otrosGastos += 2000;
    const discap = discapIn.value;
    if (discap === '33a64') otrosGastos += 3500;
    if (discap === '33a64_mov' || discap === '65mas') otrosGastos += 7750;

    const gastosYRed = Math.min(rntPrevio, otrosGastos + redArt20);
    const baseLiquidable = Math.max(0, rntPrevio - gastosYRed);

    // 3. Mínimo personal y familiar
    let minPers = 5550;
    if (edadIn.value === '65a74') minPers += 1150;
    if (edadIn.value === '75mas') minPers += 2550;
    if (discap === '33a64') minPers += 3000;
    if (discap === '33a64_mov') minPers += 6000;
    if (discap === '65mas') minPers += 12000;

    const hijos = parseInt(hijosIn.value, 10) || 0;
    const menores3 = Math.min(hijos, parseInt(menores3In.value, 10) || 0);
    const minTotal =
      minPers +
      minimoDescendientes(hijos, menores3, porEnteroIn.checked) +
      (parseInt(ascIn.value, 10) || 0) * 1150;

    const cuotaIntegra = Math.max(0, cuotaEscalaIRPF(baseLiquidable) - cuotaEscalaIRPF(minTotal));

    // 4. Deducción SMI estatal en Renta (2026 vs 2027)
    let deducSmi = 0;
    if (year === 2026) {
      if (brutoTotal <= 17094) deducSmi = 590.89;
      else if (brutoTotal < 20048.45) deducSmi = Math.max(0, 590.89 - 0.2 * (brutoTotal - 17094));
    } else {
      if (brutoTotal <= 18004) deducSmi = 1033.58;
      else if (brutoTotal < 23171.89) deducSmi = Math.max(0, 1033.58 - 0.2 * (brutoTotal - 18004));
    }

    const cuotaLiquida = Math.max(0, cuotaIntegra - deducSmi);
    const resultado = cuotaLiquida - retTotal; // >0 a pagar, <0 a devolver

    // 5. Obligación legal de declarar (Art. 96 LIRPF vigente: 2º+ pagadores > 2.500 € -> umbral 15.876 €)
    brutosValidos.sort((a, b) => b - a);
    const sumaResto = brutosValidos.length > 1 ? brutosValidos.slice(1).reduce((acc, v) => acc + v, 0) : 0;
    const superaSegundo = brutosValidos.length > 1 && sumaResto > 2500;
    const umbralDecl = superaSegundo ? 15876 : 22000;
    const obligado = brutoTotal > umbralDecl;

    // 6. Pintar resultado principal
    const eyebrow = document.getElementById('dp-res-eyebrow');
    const big = document.getElementById('dp-res-big');
    const verdictLine = document.getElementById('dp-res-verdict-line');
    const finalLbl = document.getElementById('dp-final-label');
    const finalAmt = document.getElementById('dp-final-amount');

    if (resultado > 0.5) {
      eyebrow.textContent = `Estimación Renta ${year} · A PAGAR a Hacienda`;
      big.textContent = `+${eur.format(resultado)}`;
      big.className = 'big-total tone-pay';
      verdictLine.textContent = obligado
        ? 'Saldo pendiente por retenciones bajas durante el año.'
        : 'Aunque sale a pagar, NO estás obligado a presentar la Renta.';
      finalLbl.textContent = 'Resultado estimado (A pagar)';
      finalAmt.textContent = `+${eur.format(resultado)}`;
    } else if (resultado < -0.5) {
      eyebrow.textContent = `Estimación Renta ${year} · A DEVOLVER a tu favor`;
      big.textContent = eur.format(Math.abs(resultado));
      big.className = 'big-total tone-refund';
      verdictLine.textContent = 'Te retuvieron de más durante el año: Hacienda te lo devuelve.';
      finalLbl.textContent = 'Resultado estimado (A devolver)';
      finalAmt.textContent = `-${eur.format(Math.abs(resultado))}`;
    } else {
      eyebrow.textContent = `Estimación Renta ${year} · Resultado neutro`;
      big.textContent = '0,00 €';
      big.className = 'big-total';
      verdictLine.textContent = 'Tus retenciones coinciden casi al euro con tu cuota anual.';
      finalLbl.textContent = 'Resultado estimado';
      finalAmt.textContent = '0,00 €';
    }

    // 7. Semáforo legal de obligación de declarar
    const obBox = document.getElementById('dp-oblig-box');
    const obTitle = document.getElementById('dp-oblig-title');
    const obPill = document.getElementById('dp-oblig-pill');
    const obDesc = document.getElementById('dp-oblig-desc');

    if (obligado) {
      obBox.className = resultado > 0.5 ? 'audit-box audit-low' : 'audit-box audit-ok';
      obTitle.textContent = 'Sí estás obligado a presentar la Renta';
      obPill.textContent = 'Obligatorio';
      obDesc.textContent = superaSegundo
        ? `Tu 2º y restantes pagadores suman ${eur.format(sumaResto)} (> 2.500 €), por lo que el límite baja a 15.876 € y tus ${eur.format(brutoTotal)} lo superan.`
        : `Tus ingresos anuales (${eur.format(brutoTotal)}) superan el umbral general de 22.000 €.`;
    } else {
      if (resultado < -0.5) {
        obBox.className = 'audit-box audit-ok';
        obTitle.textContent = 'No estás obligado, pero TE CONVIENE declarar';
        obPill.textContent = 'A devolver';
        obDesc.textContent = `No superas el límite legal (${eur.format(umbralDecl)}), pero si presentas la Renta podrás recuperar unos ${eur.format(Math.abs(resultado))} retenidos.`;
      } else {
        obBox.className = 'audit-box audit-info';
        obTitle.textContent = 'No estás obligado a presentar la Renta';
        obPill.textContent = 'Exento';
        obDesc.textContent = superaSegundo
          ? `Aunque el 2º pagador supera 2.500 €, tu bruto anual (${eur.format(brutoTotal)}) no llega a 15.876 €: no tienes que presentarla ni pagar esa diferencia.`
          : `La suma del 2º y restantes pagadores (${eur.format(sumaResto)}) no supera 2.500 € y tu bruto no llega a 22.000 €: no estás obligado a declarar.`;
      }
    }

    // 8. Barra visual de cobertura de retenciones
    const refMax = Math.max(0.01, cuotaLiquida, retTotal);
    const pctRet = Math.min(100, (retTotal / refMax) * 100);
    const pctGap = Math.max(0, 100 - pctRet);
    document.getElementById('dp-bar-ret').style.width = `${pctRet}%`;
    document.getElementById('dp-bar-gap').style.width = `${pctGap}%`;
    document.getElementById('dp-pct-ret').textContent = `${Math.round(pctRet)}%`;
    document.getElementById('dp-pct-gap').textContent = `${Math.round(pctGap)}%`;
    document.getElementById('dp-lbl-gap').textContent = resultado >= 0 ? 'Falta por pagar' : 'Exceso a devolver';

    // 9. Desglose contable y desmitificador
    const tipoReal = (cuotaLiquida / brutoTotal) * 100;
    const tipoRet = (retTotal / brutoTotal) * 100;

    document.getElementById('dp-bruto-total').textContent = eur.format(brutoTotal);
    document.getElementById('dp-resto-pagadores').textContent = eur.format(sumaResto);
    document.getElementById('dp-ss-total').textContent = `-${eur.format(ssTotal)}`;
    document.getElementById('dp-gastos-red').textContent = `-${eur.format(gastosYRed)}`;
    document.getElementById('dp-tipo-real').textContent = `${tipoReal.toFixed(2)}%`;
    document.getElementById('dp-cuota-real').textContent = eur.format(cuotaLiquida);
    document.getElementById('dp-tipo-ret').textContent = `${tipoRet.toFixed(2)}%`;
    document.getElementById('dp-ret-total').textContent = `-${eur.format(retTotal)}`;

    document.getElementById('dp-myth-cuota').textContent = eur.format(cuotaLiquida);
    document.getElementById('dp-myth-copy').textContent =
      `Si hubieras cobrado ${eur.format(brutoTotal)} de una sola empresa, pagarías exactamente los mismos ${eur.format(cuotaLiquida)} (${tipoReal.toFixed(2)}%). La diferencia es solo el ajuste respecto al ${tipoRet.toFixed(2)}% medio que te retuvieron.`;

    const pm = document.getElementById('dp-print-meta');
    if (pm) {
      pm.textContent = `Ejercicio Renta ${year} · ${payers.length} pagadores · Bruto total: ${eur.format(brutoTotal)} · Cuota estimada: ${eur.format(cuotaLiquida)} · Retenido: ${eur.format(retTotal)}`;
    }
  }

  // =========================================================
  // 3. EVENTOS
  // =========================================================
  payersContainer.addEventListener('input', (e) => {
    const card = e.target.closest('.payer-card');
    if (!card) return;
    const p = payers.find((x) => x.id === Number(card.dataset.payerId));
    if (!p) return;
    const field = e.target.dataset.field;
    if (!field) return;
    p[field] = field === 'nombre' || field === 'tipo' ? e.target.value : parseFloat(e.target.value) || 0;
    calcular();
  });

  payersContainer.addEventListener('change', (e) => {
    const card = e.target.closest('.payer-card');
    if (!card) return;
    const p = payers.find((x) => x.id === Number(card.dataset.payerId));
    if (!p) return;
    if (e.target.dataset.field === 'tipo') {
      p.tipo = e.target.value;
      renderPayers();
    }
  });

  payersContainer.addEventListener('click', (e) => {
    const remBtn = e.target.closest('[data-remove]');
    if (remBtn) {
      const id = Number(remBtn.dataset.remove);
      payers = payers.filter((x) => x.id !== id);
      renderPayers();
      return;
    }
    const modeBtn = e.target.closest('[data-ret-mode]');
    if (modeBtn) {
      const card = modeBtn.closest('.payer-card');
      const p = payers.find((x) => x.id === Number(card.dataset.payerId));
      if (!p) return;
      const nextMode = modeBtn.dataset.retMode;
      if (p.retMode !== nextMode) {
        const b = Math.max(0, parseFloat(p.bruto) || 0);
        if (nextMode === 'eur') {
          p.retVal = Math.round(b * ((parseFloat(p.retVal) || 0) / 100));
        } else {
          p.retVal = b > 0 ? Number((((parseFloat(p.retVal) || 0) / b) * 100).toFixed(1)) : 0;
        }
        p.retMode = nextMode;
        renderPayers();
      }
    }
  });

  document.getElementById('btn-add-payer').addEventListener('click', () => {
    if (payers.length >= 6) return;
    payers.push({
      id: nextId++,
      nombre: `Pagador ${payers.length + 1}`,
      tipo: 'empresa',
      bruto: 3000,
      retMode: 'pct',
      retVal: 2,
      ssCustom: 0,
    });
    renderPayers();
  });

  document.querySelectorAll('[data-dp-year]').forEach((btn) => {
    btn.addEventListener('click', () => {
      yearIn.value = btn.dataset.dpYear;
      document.querySelectorAll('[data-dp-year]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      renderPayers();
    });
  });

  document.querySelectorAll('[data-dp-hijos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = parseInt(btn.dataset.dpHijos, 10) || 0;
      hijosIn.value = String(h);
      document.querySelectorAll('[data-dp-hijos]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      hijosExtras.hidden = h === 0;
      Array.from(menores3In.options).forEach((opt) => {
        opt.disabled = parseInt(opt.value, 10) > h;
      });
      if (parseInt(menores3In.value, 10) > h) menores3In.value = String(h);
      calcular();
    });
  });

  document.getElementById('dp-btn-pdf').addEventListener('click', () => window.print());

  document.getElementById('dp-btn-share').addEventListener('click', async () => {
    const encoded = payers
      .map((p) => `${p.tipo}:${p.bruto}:${p.retMode}:${p.retVal}`)
      .join('|');
    const q = new URLSearchParams({ y: yearIn.value, h: hijosIn.value, p: encoded });
    const url = `${window.location.origin}${window.location.pathname}?${q.toString()}`;
    const fb = document.getElementById('dp-share-fb');
    try {
      await navigator.clipboard.writeText(url);
      fb.textContent = 'Enlace copiado con tus datos (sin guardar nada en el servidor).';
      setTimeout(() => { fb.textContent = ''; }, 3500);
    } catch {
      fb.textContent = url;
    }
  });

  form.addEventListener('submit', (e) => { e.preventDefault(); calcular(); });
  form.addEventListener('change', (e) => {
    if (!e.target.closest('.payer-card')) calcular();
  });

  // Inicialización desde URL o preset de página
  const q = new URLSearchParams(window.location.search);
  if (q.get('y') === '2027') {
    yearIn.value = '2027';
    document.querySelectorAll('[data-dp-year]').forEach((b) =>
      b.classList.toggle('is-active', b.dataset.dpYear === '2027')
    );
  }

  const presetKey = form.dataset.preset || 'cambio_trabajo';
  if (q.has('p')) {
    const parsed = q.get('p').split('|').slice(0, 6).map((chunk, i) => {
      const [tipo, bruto, retMode, retVal] = chunk.split(':');
      return {
        id: nextId++,
        nombre: tipo === 'sepe' ? 'SEPE (Paro)' : `Pagador ${i + 1}`,
        tipo: ['empresa', 'sepe', 'custom'].includes(tipo) ? tipo : 'empresa',
        bruto: parseFloat(bruto) || 0,
        retMode: retMode === 'eur' ? 'eur' : 'pct',
        retVal: parseFloat(retVal) || 0,
        ssCustom: 0,
      };
    });
    payers = parsed.length >= 2 ? parsed : (PRESETS[presetKey] || PRESETS.cambio_trabajo).map((x) => ({ ...x, id: nextId++ }));
  } else {
    payers = (PRESETS[presetKey] || PRESETS.cambio_trabajo).map((x) => ({ ...x, id: nextId++ }));
  }

  renderPayers();
})();
