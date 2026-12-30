import json
import shutil
from datetime import date
from pathlib import Path
from jinja2 import Environment, FileSystemLoader

BASE_URL = "https://laboral.utilhoy.com.es"
ROOT_DIR = Path(__file__).parent
DATA_FILE = ROOT_DIR / "datos" / "paginas.json"
RENTA_FILE = ROOT_DIR / "datos" / "renta.json"
NOMINAS_FILE = ROOT_DIR / "datos" / "nominas.json"
TEMPLATES_DIR = ROOT_DIR / "plantillas"
STATIC_DIR = ROOT_DIR / "static"
DIST_DIR = ROOT_DIR / "dist"


def build() -> None:
    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    DIST_DIR.mkdir(parents=True)

    shutil.copytree(STATIC_DIR, DIST_DIR / "static")

    paginas = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    renta = json.loads(RENTA_FILE.read_text(encoding="utf-8"))
    nominas = json.loads(NOMINAS_FILE.read_text(encoding="utf-8"))
    hoy = date.today().isoformat()

    env = Environment(
        loader=FileSystemLoader(str(TEMPLATES_DIR)),
        autoescape=True,
    )

    # 1. Portada principal (/index.html)
    html_index = env.get_template("index.html").render(
        base_url=BASE_URL,
        paginas=paginas,
        renta=renta,
        nominas=nominas,
        anio=date.today().year,
    )
    (DIST_DIR / "index.html").write_text(html_index, encoding="utf-8")

    urls_sitemap = [f"{BASE_URL}/"]

    # 2. Calculadoras de finiquito e indemnización (12)
    tpl_calc = env.get_template("calculadora.html")
    for idx, pagina in enumerate(paginas):
        out_dir = DIST_DIR / pagina["slug"]
        out_dir.mkdir(parents=True, exist_ok=True)
        otras = paginas[idx + 1:] + paginas[:idx]
        relacionadas = otras[:4] + nominas[:2]
        html_page = tpl_calc.render(
            base_url=BASE_URL,
            pagina=pagina,
            paginas=paginas,
            relacionadas=relacionadas,
            anio=date.today().year,
        )
        (out_dir / "index.html").write_text(html_page, encoding="utf-8")
        urls_sitemap.append(f"{BASE_URL}/{pagina['slug']}/")

    # 3. Calculadoras de nómina, IRPF y coste empresa (4)
    tpl_nom = env.get_template("nomina.html")
    for idx, pagina in enumerate(nominas):
        out_dir = DIST_DIR / pagina["slug"]
        out_dir.mkdir(parents=True, exist_ok=True)
        otras_nom = nominas[idx + 1:] + nominas[:idx]
        relacionadas = otras_nom + paginas[:3]
        html_page = tpl_nom.render(
            base_url=BASE_URL,
            pagina=pagina,
            relacionadas=relacionadas,
            anio=date.today().year,
        )
        (out_dir / "index.html").write_text(html_page, encoding="utf-8")
        urls_sitemap.append(f"{BASE_URL}/{pagina['slug']}/")
        
    # 3B. Calculadoras de IRPF 2 pagadores y Renta (2)
    tpl_dp = env.get_template("dos_pagadores.html")
    for idx, pagina in enumerate(renta):
        out_dir = DIST_DIR / pagina["slug"]
        out_dir.mkdir(parents=True, exist_ok=True)
        otras_renta = renta[idx + 1:] + renta[:idx]
        relacionadas = otras_renta + nominas[:3] + paginas[:2]
        html_page = tpl_dp.render(
            base_url=BASE_URL,
            pagina=pagina,
            relacionadas=relacionadas,
            anio=date.today().year,
        )
        (out_dir / "index.html").write_text(html_page, encoding="utf-8")
        urls_sitemap.append(f"{BASE_URL}/{pagina['slug']}/")


    # 4. robots.txt
    robots = f"User-agent: *\nAllow: /\n\nSitemap: {BASE_URL}/sitemap.xml\n"
    (DIST_DIR / "robots.txt").write_text(robots, encoding="utf-8")

    # 5. sitemap.xml
    items = "\n".join(
        f"  <url>\n"
        f"    <loc>{url}</loc>\n"
        f"    <lastmod>{hoy}</lastmod>\n"
        f"    <changefreq>monthly</changefreq>\n"
        f"    <priority>{'1.0' if url == f'{BASE_URL}/' else '0.9'}</priority>\n"
        f"  </url>"
        for url in urls_sitemap
    )
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{items}\n"
        "</urlset>\n"
    )
    (DIST_DIR / "sitemap.xml").write_text(sitemap, encoding="utf-8")

    print(
        f"Build completado: {len(paginas)} finiquitos + {len(nominas)} nóminas + portada en {DIST_DIR}"
    )


if __name__ == "__main__":
    build()
