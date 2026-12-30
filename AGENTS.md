# AGENTS.md — Calculadoras Laborales (`https://laboral.utilhoy.com.es/`)

## Propósito y público
Calculadoras gratuitas para trabajadores por cuenta ajena en España (`es-ES`): finiquito, despido, reconstrucción de nómina desde neto, sueldo neto 2027, auditor de IRPF, coste empresa e IRPF 2 pagadores / SEPE.

## Stack y estructura
- SSG Python 3.12 + Jinja2 (`build.py` -> `dist/`) + Vanilla JS (`static/calculator.js`, `static/nomina.js`, `static/dos_pagadores.js`).
- Datos: `datos/paginas.json` (finiquitos/despidos), `datos/nominas.json` (nóminas/coste empresa), `datos/renta.json` (2 pagadores/SEPE, si ya está creado).
- Plantillas: `plantillas/base.html`, `index.html`, `calculadora.html`, `nomina.html` (y `dos_pagadores.html`).
- Despliegue: solo en `push` a `main` -> `/var/www/laboral.utilhoy.com.es/`.

## Identidad visual (intocable)
- Azul cobalto limpio (`#2563EB`), superficies claras hielo/blanco y panel de resultados oscuro tipo ticket financiero con barra proporcional y exportación a PDF (A4).

## Reglas fiscales y técnicas intocables
- **Algoritmo IRPF Modelo 145 oficial AEAT (2026 y 2027):**
  - `RNT` para reducción Art. 20 LIRPF = `Bruto - Seguridad Social` (**antes** de restar los 2.000 € del Art. 19.2.f).
  - Dos tramos exactos de reducción Art. 20: `7.302 €` (hasta `14.852 €`), pendiente `1,75` hasta `17.673,52 €` y `2.364,34 - 1,14 * (RNT - 17.673,52)` hasta `19.747,50 €`.
  - Reducción SMI 2027 en nómina (`REDUSMI`): `1.033,58 €` hasta `18.004 €` y decreciente `0,20` hasta `23.171,89 €`.
  - Tope del 43% solo hasta `35.200 €` brutos; tipo final **truncado** a 2 decimales.
  - Casos de referencia obligatorios (Sit. 3, 0 hijos, indefinido): 24.000 € (2026 SS 6,50%) = `13,51%`; 30.000 € (2026) = `16,42%`; 30.000 € (2027 SS 6,52%) = `16,41%`; 18.004 € (2027) = `0,00%`.
- No romper los parámetros URL del enlace puente entre `nomina.js` y `calculator.js`.
- Siempre compilar con `python build.py` y validar con `node --check static/*.js`.

## Roles disponibles
Consulta `.agents/seo.md`, `.agents/desarrollo.md`, `.agents/estilos.md`, `.agents/test.md` y `.agents/especialista.md`.
