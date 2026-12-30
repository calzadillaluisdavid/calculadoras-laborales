"""Suite de pruebas automatizadas para Calculadoras Laborales.

Cubre:
1. Integridad y esquema de todos los JSON en datos/ (sin slugs duplicados).
2. Compilación con build.py, salida dist/, robots.txt, sitemap.xml y SEO HTML/JSON-LD.
3. Validación de sintaxis JS (node --check) y blindaje del algoritmo AEAT 2026/2027
   ejecutando las funciones reales de static/calculator.js y static/nomina.js en Node.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "datos"
STATIC_DIR = ROOT_DIR / "static"
DIST_DIR = ROOT_DIR / "dist"
BASE_URL = "https://laboral.utilhoy.com.es"

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

BASE_M145: dict[str, Any] = {
    "situacion": 3,
    "hijos": 0,
    "menores3": 0,
    "porEntero": False,
    "edad": "menor65",
    "discapacidad": "ninguna",
    "ascendientes": 0,
    "temporalCorto": False,
    "movilidadGeo": False,
    "hipotecaPre2013": False,
}

# Script Node que carga en memoria (sin modificar ficheros) las funciones reales
# de static/calculator.js y static/nomina.js y responde peticiones JSON por línea.
NODE_HARNESS = r"""
const fs = require('fs');
const vm = require('vm');
const readline = require('readline');

function loadModule(filePath, exportNames) {
  const src = fs.readFileSync(filePath, 'utf8');
  const marker = 'if (!form) return;';
  if (!src.includes(marker)) {
    throw new Error(`No se encontró el guard inicial en ${filePath}`);
  }
  const patched = src.replace(
    marker,
    `if (!form) return { ${exportNames.join(', ')} };`
  );
  const sandbox = {
    document: { getElementById: () => null },
    Math,
    Number,
    Infinity,
    NaN,
    isNaN,
    parseFloat,
    parseInt,
    Date,
  };
  return vm.runInNewContext(patched, sandbox, { filename: filePath });
}

const calcMod = loadModule(process.argv[1], [
  'calcIrpfM145',
  'solveGrossFromNet',
  'netFromGrossPay',
  'cuotaEscalaIRPF',
  'umbralExencionArt81',
  'minimoDescendientes',
]);

const nomMod = loadModule(process.argv[2], [
  'calcIrpfAeat',
  'solveGrossFromNet',
  'cuotaEscalaIRPF',
  'umbralExencionArt81',
  'minimoDescendientes',
]);

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line);
    let result;
    if (req.op === 'irpf') {
      const ssCfg = {
        rate: req.ssRate,
        pct: req.ssRate * 100,
        topeMensual: req.topeMensual ?? 5101,
        isCustom: false,
      };
      const calcRate = calcMod.calcIrpfM145(
        req.grossAnnual,
        ssCfg,
        req.m145,
        req.ejercicio
      );
      const nomRate = nomMod.calcIrpfAeat(
        req.grossAnnual,
        req.ssRate,
        req.topeMensual ?? 5101,
        req.m145,
        req.ejercicio
      );
      result = {
        calcRate,
        nomRate,
        calcPct: Number((calcRate * 100).toFixed(2)),
        nomPct: Number((nomRate * 100).toFixed(2)),
      };
    } else if (req.op === 'solve_net') {
      const ssCfg = {
        rate: req.ssRate,
        pct: req.ssRate * 100,
        topeMensual: req.topeMensual ?? 5101,
        isCustom: false,
      };
      const calcRes = calcMod.solveGrossFromNet(
        req.targetNet,
        req.numPagas,
        ssCfg,
        req.manualIrpf,
        req.m145,
        req.ejercicio
      );
      const nomGross = nomMod.solveGrossFromNet(
        req.targetNet,
        req.numPagas,
        req.ssRate,
        req.topeMensual ?? 5101,
        req.manualIrpf,
        req.m145,
        req.ejercicio
      );
      const roundTrip = calcMod.netFromGrossPay(
        calcRes.grossPay,
        req.numPagas,
        ssCfg,
        req.manualIrpf,
        req.m145,
        req.ejercicio
      );
      result = {
        calcGross: calcRes.grossPay,
        nomGross,
        roundTripNet: roundTrip.net,
        irpfRate: calcRes.irpfRate,
      };
    } else {
      throw new Error(`Operación desconocida: ${req.op}`);
    }
    process.stdout.write(JSON.stringify({ ok: true, result }) + '\n');
  } catch (err) {
    process.stdout.write(
      JSON.stringify({ ok: false, error: String(err && err.stack ? err.stack : err) }) + '\n'
    );
  }
});
"""


class PageSEOParser(HTMLParser):
    """Extrae etiquetas SEO clave y bloques JSON-LD de un documento HTML."""

    def __init__(self) -> None:
        super().__init__()
        self.h1_texts: list[str] = []
        self.titles: list[str] = []
        self.meta_descriptions: list[str] = []
        self.canonicals: list[str] = []
        self.json_ld_blocks: list[str] = []

        self._in_h1 = False
        self._h1_buf: list[str] = []
        self._in_title = False
        self._title_buf: list[str] = []
        self._in_json_ld = False
        self._json_ld_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if tag_l == "h1":
            self._in_h1 = True
            self._h1_buf = []
        elif tag_l == "title":
            self._in_title = True
            self._title_buf = []
        elif tag_l == "meta" and attr_map.get("name", "").lower() == "description":
            self.meta_descriptions.append(attr_map.get("content", "").strip())
        elif tag_l == "link":
            rel_tokens = attr_map.get("rel", "").lower().split()
            if "canonical" in rel_tokens:
                self.canonicals.append(attr_map.get("href", "").strip())
        elif (
            tag_l == "script"
            and attr_map.get("type", "").lower().strip() == "application/ld+json"
        ):
            self._in_json_ld = True
            self._json_ld_buf = []

    def handle_endtag(self, tag: str) -> None:
        tag_l = tag.lower()
        if tag_l == "h1" and self._in_h1:
            self._in_h1 = False
            self.h1_texts.append("".join(self._h1_buf).strip())
        elif tag_l == "title" and self._in_title:
            self._in_title = False
            self.titles.append("".join(self._title_buf).strip())
        elif tag_l == "script" and self._in_json_ld:
            self._in_json_ld = False
            self.json_ld_blocks.append("".join(self._json_ld_buf).strip())

    def handle_data(self, data: str) -> None:
        if self._in_h1:
            self._h1_buf.append(data)
        if self._in_title:
            self._title_buf.append(data)
        if self._in_json_ld:
            self._json_ld_buf.append(data)


def _load_json(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(data, list) and len(data) > 0, f"{path.name} debe ser una lista no vacía"
    return data


@pytest.fixture(scope="session")
def built_dist() -> Path:
    """Compila el sitio una vez por sesión con build.py y devuelve dist/."""
    proc = subprocess.run(
        [sys.executable, str(ROOT_DIR / "build.py")],
        cwd=str(ROOT_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"build.py falló:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
    assert DIST_DIR.is_dir(), "build.py no generó la carpeta dist/"
    return DIST_DIR


@pytest.fixture(scope="session")
def js_engine():
    """Proceso Node persistente que ejecuta las funciones reales de calculator.js y nomina.js."""
    proc = subprocess.Popen(
        [
            "node",
            "-e",
            NODE_HARNESS,
            str(STATIC_DIR / "calculator.js"),
            str(STATIC_DIR / "nomina.js"),
        ],
        cwd=str(ROOT_DIR),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )

    def call(payload: dict[str, Any]) -> dict[str, Any]:
        assert proc.stdin is not None and proc.stdout is not None
        proc.stdin.write(json.dumps(payload) + "\n")
        proc.stdin.flush()
        raw = proc.stdout.readline()
        if not raw:
            err = proc.stderr.read() if proc.stderr else ""
            pytest.fail(f"El proceso Node terminó inesperadamente. STDERR:\n{err}")
        resp = json.loads(raw)
        assert resp.get("ok"), f"Error en Node harness: {resp.get('error')}"
        return resp["result"]

    try:
        yield call
    finally:
        if proc.stdin:
            proc.stdin.close()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


def _m145(**overrides: Any) -> dict[str, Any]:
    cfg = dict(BASE_M145)
    cfg.update(overrides)
    return cfg


# =============================================================================
# 1. INTEGRIDAD Y ESQUEMA DE LOS JSON EN datos/
# =============================================================================


EXPECTED_JSON_SCHEMAS: dict[str, tuple[str, ...]] = {
    "paginas.json": (
        "slug",
        "titulo_seo",
        "meta_desc",
        "h1",
        "etiqueta",
        "subtitulo",
        "tipo_defecto",
        "resumen_corto",
        "nota_legal_caso",
        "faqs",
    ),
    "nominas.json": (
        "slug",
        "titulo_seo",
        "meta_desc",
        "h1",
        "etiqueta",
        "subtitulo",
        "modo_defecto",
        "importe_defecto",
        "pagas_defecto",
        "resumen_corto",
        "nota_practica",
        "faqs",
    ),
    "renta.json": (
        "slug",
        "titulo_seo",
        "meta_desc",
        "h1",
        "etiqueta",
        "subtitulo",
        "preset",
        "resumen_corto",
        "nota_fiscal",
        "faqs",
    ),
}


def test_datos_json_validos_y_sin_slugs_duplicados() -> None:
    json_files = sorted(DATA_DIR.glob("*.json"))
    assert json_files, "No se encontraron archivos JSON en datos/"

    nombres = {f.name for f in json_files}
    for esperado in EXPECTED_JSON_SCHEMAS:
        assert esperado in nombres, f"Falta el archivo obligatorio datos/{esperado}"

    slugs_globales: dict[str, str] = {}

    for json_file in json_files:
        items = _load_json(json_file)
        required_fields = EXPECTED_JSON_SCHEMAS.get(
            json_file.name, ("slug", "titulo_seo", "meta_desc", "h1", "faqs")
        )
        slugs_archivo: set[str] = set()

        for idx, item in enumerate(items):
            assert isinstance(item, dict), f"{json_file.name}[{idx}] debe ser un objeto JSON"
            for field in required_fields:
                assert field in item, f"{json_file.name}[{idx}] no contiene el campo '{field}'"
                val = item[field]
                if isinstance(val, str):
                    assert val.strip(), f"{json_file.name}[{idx}].{field} está vacío"
                elif isinstance(val, list):
                    assert len(val) > 0, f"{json_file.name}[{idx}].{field} es una lista vacía"
                else:
                    assert val is not None, f"{json_file.name}[{idx}].{field} es nulo"

            slug = item["slug"]
            assert SLUG_RE.match(slug), f"Slug inválido en {json_file.name}: '{slug}'"
            assert slug not in slugs_archivo, f"Slug duplicado en {json_file.name}: '{slug}'"
            assert (
                slug not in slugs_globales
            ), f"Slug '{slug}' duplicado entre {slugs_globales[slug]} y {json_file.name}"
            slugs_archivo.add(slug)
            slugs_globales[slug] = json_file.name

            faqs = item["faqs"]
            assert isinstance(faqs, list) and len(faqs) >= 1
            for f_idx, faq in enumerate(faqs):
                assert isinstance(faq, dict), f"{json_file.name}[{idx}].faqs[{f_idx}] inválido"
                assert faq.get("pregunta", "").strip(), (
                    f"{json_file.name}[{idx}].faqs[{f_idx}].pregunta vacía"
                )
                assert faq.get("respuesta", "").strip(), (
                    f"{json_file.name}[{idx}].faqs[{f_idx}].respuesta vacía"
                )


def test_nominas_valores_por_defecto_coherentes() -> None:
    nominas = _load_json(DATA_DIR / "nominas.json")
    for item in nominas:
        assert item["modo_defecto"] in {"neto", "bruto_anual", "bruto_mensual"}
        assert isinstance(item["importe_defecto"], (int, float)) and item["importe_defecto"] > 0
        assert item["pagas_defecto"] in {12, 14}


# =============================================================================
# 2. BUILD, DIST/, SITEMAP.XML, ROBOTS.TXT Y VERIFICACIÓN HTML / JSON-LD
# =============================================================================


def _expected_slugs() -> list[str]:
    slugs: list[str] = []
    for fname in ("paginas.json", "nominas.json", "renta.json"):
        for item in _load_json(DATA_DIR / fname):
            slugs.append(item["slug"])
    return slugs


def test_build_genera_todas_las_paginas_y_estaticos(built_dist: Path) -> None:
    assert (built_dist / "index.html").is_file()
    assert (built_dist / "robots.txt").is_file()
    assert (built_dist / "sitemap.xml").is_file()

    for static_file in STATIC_DIR.iterdir():
        if static_file.is_file():
            assert (built_dist / "static" / static_file.name).is_file(), (
                f"Falta estático compilado: dist/static/{static_file.name}"
            )

    slugs = _expected_slugs()
    for slug in slugs:
        page_path = built_dist / slug / "index.html"
        assert page_path.is_file() and page_path.stat().st_size > 0, (
            f"Falta página generada: {page_path}"
        )


def test_robots_txt_valido(built_dist: Path) -> None:
    robots = (built_dist / "robots.txt").read_text(encoding="utf-8")
    assert "User-agent: *" in robots
    assert "Allow: /" in robots
    assert f"Sitemap: {BASE_URL}/sitemap.xml" in robots


def test_sitemap_xml_valido_y_completo(built_dist: Path) -> None:
    sitemap_text = (built_dist / "sitemap.xml").read_text(encoding="utf-8")
    root = ET.fromstring(sitemap_text)

    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    assert root.tag == "{http://www.sitemaps.org/schemas/sitemap/0.9}urlset"

    locs = [el.text.strip() for el in root.findall("sm:url/sm:loc", ns) if el.text]
    assert len(locs) == len(set(locs)), "El sitemap.xml contiene URLs duplicadas"

    expected_urls = {f"{BASE_URL}/"} | {f"{BASE_URL}/{slug}/" for slug in _expected_slugs()}
    assert set(locs) == expected_urls, (
        f"Desajuste en sitemap.xml. Faltan: {expected_urls - set(locs)} | "
        f"Sobran: {set(locs) - expected_urls}"
    )


def test_html_generado_seo_y_jsonld(built_dist: Path) -> None:
    html_files = sorted(built_dist.rglob("*.html"))
    expected_count = 1 + len(_expected_slugs())
    assert len(html_files) == expected_count, (
        f"Se esperaban {expected_count} HTML en dist/, se encontraron {len(html_files)}"
    )

    for html_path in html_files:
        rel = html_path.relative_to(built_dist).as_posix()
        parser = PageSEOParser()
        parser.feed(html_path.read_text(encoding="utf-8"))

        # Exactamente un <h1> no vacío
        assert len(parser.h1_texts) == 1, f"{rel} tiene {len(parser.h1_texts)} <h1> (debe ser 1)"
        assert parser.h1_texts[0], f"{rel} tiene <h1> vacío"

        # Exactamente un <title> no vacío
        assert len(parser.titles) == 1 and parser.titles[0], f"{rel} sin <title> válido"

        # Meta description no vacía
        assert len(parser.meta_descriptions) == 1 and parser.meta_descriptions[0], (
            f"{rel} sin <meta name='description'> válido"
        )

        # Canonical único y coherente con la ruta
        assert len(parser.canonicals) == 1, f"{rel} tiene {len(parser.canonicals)} canonicals"
        expected_canonical = (
            f"{BASE_URL}/" if rel == "index.html" else f"{BASE_URL}/{html_path.parent.name}/"
        )
        assert parser.canonicals[0] == expected_canonical, (
            f"{rel}: canonical '{parser.canonicals[0]}' != '{expected_canonical}'"
        )

        # JSON-LD parseable (obligatorio en todas las páginas de calculadora;
        # si existe en portada también se valida)
        if rel != "index.html":
            assert len(parser.json_ld_blocks) >= 1, f"{rel} no contiene bloque JSON-LD"

        for idx, raw_ld in enumerate(parser.json_ld_blocks):
            try:
                parsed = json.loads(raw_ld)
            except json.JSONDecodeError as exc:
                pytest.fail(f"{rel} tiene JSON-LD #{idx} mal formado: {exc}")
            assert isinstance(parsed, dict), f"{rel} JSON-LD #{idx} debe ser un objeto JSON"
            assert "@context" in parsed and "@type" in parsed, (
                f"{rel} JSON-LD #{idx} carece de @context o @type"
            )


# =============================================================================
# 3. SINTAXIS JS Y BLINDAJE DEL ALGORITMO AEAT 2026 / 2027 (JS REAL)
# =============================================================================


def test_sintaxis_js_con_node_check() -> None:
    js_files = sorted(STATIC_DIR.glob("*.js"))
    assert js_files, "No se encontraron ficheros JS en static/"
    for js_file in js_files:
        proc = subprocess.run(
            ["node", "--check", str(js_file)],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"Error de sintaxis en {js_file.name}:\n{proc.stderr}"


@pytest.mark.parametrize(
    ("gross_annual", "ejercicio", "ss_rate", "expected_pct"),
    [
        # Benchmarks oficiales obligatorios de AGENTS.md (Sit. 3, 0 hijos, indefinido)
        (24000, 2026, 0.0650, 13.51),
        (30000, 2026, 0.0650, 16.42),
        (30000, 2027, 0.0652, 16.41),
        (18004, 2027, 0.0652, 0.00),
    ],
    ids=[
        "24000_2026_ss650_13.51pct",
        "30000_2026_ss650_16.42pct",
        "30000_2027_ss652_16.41pct",
        "18004_2027_smi_0.00pct",
    ],
)
def test_benchmarks_oficiales_aeat_2026_2027(
    js_engine,
    gross_annual: float,
    ejercicio: int,
    ss_rate: float,
    expected_pct: float,
) -> None:
    res = js_engine(
        {
            "op": "irpf",
            "grossAnnual": gross_annual,
            "ssRate": ss_rate,
            "ejercicio": ejercicio,
            "m145": _m145(),
        }
    )
    assert res["calcPct"] == expected_pct, (
        f"calculator.js devolvió {res['calcPct']}% en vez de {expected_pct}%"
    )
    assert res["nomPct"] == expected_pct, (
        f"nomina.js devolvió {res['nomPct']}% en vez de {expected_pct}%"
    )
    assert res["calcRate"] == res["nomRate"], "Desincronización entre calculator.js y nomina.js"


def test_tramo_redusmi_18500_2027_vs_2026(js_engine) -> None:
    """Verifica 18.500 € (ROADMAP): zona decreciente REDUSMI 2027 vs 2026 y paridad."""
    res_2027 = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 18500,
            "ssRate": 0.0652,
            "ejercicio": 2027,
            "m145": _m145(),
        }
    )
    res_2026 = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 18500,
            "ssRate": 0.0650,
            "ejercicio": 2026,
            "m145": _m145(),
        }
    )
    assert res_2027["calcRate"] == res_2027["nomRate"]
    assert res_2026["calcRate"] == res_2026["nomRate"]
    # En 2027 la reducción REDUSMI (1.033,58 - 0,20 * 496 = 934,38 €) rebaja
    # sustancialmente la retención frente a 2026 (donde además aplica el tope del 43%:
    # cuotaBase 1.277,77 € topada a 0,43 * (18.500 - 15.876) = 1.128,32 € -> 6,09%).
    assert res_2027["calcPct"] == 1.84
    assert res_2026["calcPct"] == 6.09
    assert res_2027["calcPct"] < res_2026["calcPct"]


@pytest.mark.parametrize(
    ("gross_annual", "ejercicio", "ss_rate", "m145_overrides", "expected_pct"),
    [
        # Salario 0 y negativo
        (0, 2027, 0.0652, {}, 0.00),
        (-5000, 2027, 0.0652, {}, 0.00),
        # Por debajo del umbral Art. 81 (Sit. 3, 0 hijos = 15.876 €)
        (15876, 2026, 0.0650, {}, 0.00),
        # Temporal < 1 año: mínimo obligatorio 2,00% incluso por debajo de umbral y SMI 2027
        (12000, 2027, 0.0657, {"temporalCorto": True}, 2.00),
        (18004, 2027, 0.0657, {"temporalCorto": True}, 2.00),
        (18500, 2027, 0.0657, {"temporalCorto": True}, 2.00),
        # Si el tipo natural ya supera el 2%, temporalCorto no altera el resultado
        (30000, 2027, 0.0657, {"temporalCorto": True}, 16.39),
        # Hipoteca pre-2013 (< 33.007,20 €): resta 2 puntos porcentuales
        (30000, 2026, 0.0650, {"hipotecaPre2013": True}, 14.42),
        # A partir de 33.007,20 € no aplica la deducción de 2 puntos por hipoteca
        (34000, 2026, 0.0650, {"hipotecaPre2013": True}, 17.78),
        (34000, 2026, 0.0650, {}, 17.78),
    ],
)
def test_casos_limite_y_modificadores_m145(
    js_engine,
    gross_annual: float,
    ejercicio: int,
    ss_rate: float,
    m145_overrides: dict[str, Any],
    expected_pct: float,
) -> None:
    res = js_engine(
        {
            "op": "irpf",
            "grossAnnual": gross_annual,
            "ssRate": ss_rate,
            "ejercicio": ejercicio,
            "m145": _m145(**m145_overrides),
        }
    )
    assert res["calcPct"] == expected_pct
    assert res["nomPct"] == expected_pct
    assert res["calcRate"] == res["nomRate"]


def test_saltos_tramo_art20_tope_43_base_maxima_ss_y_monotonia(js_engine) -> None:
    """Comprueba paridad, monotonía y comportamiento en saltos críticos de tramo."""
    salarios = [
        15876,      # Umbral exención Art. 81 Sit. 3
        15900,      # Tope 43% sobre exceso (43% * 24 €)
        17000,      # Art. 20 primer tramo decreciente (RNT ~15.895 €)
        19500,      # Art. 20 segundo tramo decreciente (RNT ~18.232 €)
        21500,      # Fuera de Art. 20 (RNT > 19.747,50 €), dentro de REDUSMI 2027
        23172,      # Fin de REDUSMI 2027
        35200,      # Límite superior tope 43%
        35201,      # Sin tope 43%
        61212,      # Base máxima SS anual (5.101 * 12)
        100000,     # Por encima de base máxima SS
        400000,     # Tramo máximo 47%
    ]

    prev_rate = -1.0
    for bruto in salarios:
        res = js_engine(
            {
                "op": "irpf",
                "grossAnnual": bruto,
                "ssRate": 0.0652,
                "ejercicio": 2027,
                "m145": _m145(),
            }
        )
        assert res["calcRate"] == res["nomRate"], f"Paridad rota en {bruto} €"
        assert 0.0 <= res["calcRate"] <= 0.47, f"Tipo fuera de [0%, 47%] en {bruto} €"
        assert res["calcRate"] >= prev_rate, (
            f"Tipo no monótono en {bruto} €: {res['calcRate']} < {prev_rate}"
        )
        prev_rate = res["calcRate"]

    # En 15.900 € (2026), RNT = 14.866,50 € entra en el 1er tramo Art. 20 -> 0,04%
    res_borde_umbral = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 15900,
            "ssRate": 0.0650,
            "ejercicio": 2026,
            "m145": _m145(),
        }
    )
    assert res_borde_umbral["calcPct"] == 0.04
    assert res_borde_umbral["nomPct"] == 0.04


def test_paridad_situaciones_familiares_y_hijos(js_engine) -> None:
    """Más mínimo familiar (hijos/discapacidad) debe reducir o igualar el IRPF."""
    base = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 30000,
            "ssRate": 0.0652,
            "ejercicio": 2027,
            "m145": _m145(situacion=3, hijos=0),
        }
    )
    con_hijos = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 30000,
            "ssRate": 0.0652,
            "ejercicio": 2027,
            "m145": _m145(situacion=1, hijos=2, menores3=1, porEntero=True),
        }
    )
    con_discap = js_engine(
        {
            "op": "irpf",
            "grossAnnual": 30000,
            "ssRate": 0.0652,
            "ejercicio": 2027,
            "m145": _m145(situacion=3, hijos=0, discapacidad="33a64"),
        }
    )

    for res in (base, con_hijos, con_discap):
        assert res["calcRate"] == res["nomRate"]

    assert con_hijos["calcPct"] < base["calcPct"]
    assert con_discap["calcPct"] < base["calcPct"]


@pytest.mark.parametrize(
    ("target_net", "num_pagas"),
    [(1450, 14), (1800, 12), (2500, 14)],
)
def test_reconstruccion_neto_a_bruto_converge(
    js_engine, target_net: float, num_pagas: int
) -> None:
    """Verifica que solveGrossFromNet converge al neto objetivo en ambos motores."""
    res = js_engine(
        {
            "op": "solve_net",
            "targetNet": target_net,
            "numPagas": num_pagas,
            "ssRate": 0.0652,
            "manualIrpf": None,
            "ejercicio": 2027,
            "m145": _m145(),
        }
    )
    assert abs(res["calcGross"] - res["nomGross"]) < 0.01
    assert abs(res["roundTripNet"] - target_net) < 0.05
