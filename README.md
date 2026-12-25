# Calculadoras Laborales España (`laboral.luiscalzadilla.com`)

Suite de calculadoras laborales gratuitas y sin registro para trabajadores en España, construida como un **Sitio Estático Generado (SSG)** con **Python + Jinja2** y **JavaScript Vanilla**, desplegada automáticamente mediante **GitHub Actions** en un VPS Ubuntu con Nginx.

---

## Calculadoras incluidas

* **Finiquito por baja voluntaria:** Cálculo de días trabajados del mes en curso, vacaciones generadas no disfrutadas y parte proporcional de pagas extra.
* **Indemnización por despido improcedente:** 33 días por año trabajado (con tope de 24 mensualidades) y cálculo mixto de 45/33 días para contratos anteriores al 12 de febrero de 2012, aplicando el prorrateo por meses completos del Tribunal Supremo.
* **Indemnización por despido objetivo (ETOP):** 20 días por año trabajado con tope de 12 mensualidades más finiquito.
* **Fin de contrato temporal:** 12 días por año trabajado más liquidación de vacaciones y pagas extra.

---

## Arquitectura y Stack

| Capa | Tecnología |
| :--- | :--- |
| **Generador Estático (SSG)** | Python 3.12 + Jinja2 |
| **Frontend y lógica de cálculo** | HTML5 semántico, CSS3 (modo oscuro), JavaScript Vanilla (ES6+) |
| **SEO Técnico** | URLs limpias, metadatos Open Graph, JSON-LD (`FAQPage`), `robots.txt` y `sitemap.xml` autogenerados |
| **CI/CD y Hosting** | GitHub Actions (`rsync` sobre SSH) → VPS (Ubuntu 24.04 + Nginx + Certbot SSL) |

---

## Estructura del proyecto

```text
calculadoras-laborales/
├── .github/workflows/deploy.yml  # Pipeline CI/CD (compila con Python y sincroniza dist/)
├── datos/paginas.json            # Contenido SEO, parámetros por defecto y FAQs de cada URL
├── plantillas/                   # Plantillas Jinja2 (base.html, index.html, calculadora.html)
├── static/                       # Estilos (styles.css) y motor de cálculo (calculator.js)
├── build.py                      # Script SSG que genera HTML, robots.txt y sitemap.xml en dist/
└── requirements.txt              # Dependencias de Python (Jinja2)
```

---

## Aviso legal

Los resultados mostrados son estimaciones orientativas en bruto basadas en el Estatuto de los Trabajadores. No sustituyen el asesoramiento de un graduado social o abogado laboralista.

---

## Autor

**Luis David Calzadilla Romero**\
Web: [luiscalzadilla.com](https://luiscalzadilla.com) · Herramienta en producción: [laboral.luiscalzadilla.com](https://laboral.luiscalzadilla.com)