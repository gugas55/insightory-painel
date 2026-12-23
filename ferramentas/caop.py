"""Lê os limites oficiais (CAOP, Direção-Geral do Território, CC BY 4.0) dos ficheiros .gpkg, sem bibliotecas.

Descarregar de https://geo2.dgterritorio.gov.pt/caop/ (Continente, RAA e RAM) e extrair os .gpkg.
"""
import math, sqlite3, struct

A, F = 6378137.0, 1 / 298.257222101
E2 = F * (2 - F)
EP2 = E2 / (1 - E2)
# sistema: meridiano central, latitude de origem, fator de escala, falso este
SISTEMAS = {3763: (-8.133108333333334, 39.66825833333333, 1.0, 0.0), 5014: (-33, 0, 0.9996, 500000.0),
            5015: (-27, 0, 0.9996, 500000.0), 5016: (-15, 0, 0.9996, 500000.0)}


def _arco(lat):
    e4, e6 = E2 ** 2, E2 ** 3
    return A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * lat - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * lat)
                + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * lat) - (35 * e6 / 3072) * math.sin(6 * lat))


def para_graus(srs, x, y):
    """Transversa de Mercator inversa (Snyder): metros para (longitude, latitude)."""
    lon0, lat0, k, fe = SISTEMAS[srs]
    m = _arco(math.radians(lat0)) + y / k
    mu = m / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - E2)) / (1 + math.sqrt(1 - E2))
    p = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu) + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
    s, c, t = math.sin(p), math.cos(p), math.tan(p) ** 2
    cc = EP2 * c * c
    n = A / math.sqrt(1 - E2 * s * s)
    r = A * (1 - E2) / (1 - E2 * s * s) ** 1.5
    d = (x - fe) / (n * k)
    lat = p - (n * math.tan(p) / r) * (d * d / 2 - (5 + 3 * t + 10 * cc - 4 * cc * cc - 9 * EP2) * d ** 4 / 24)
    lon = (d - (1 + 2 * t + cc) * d ** 3 / 6 + (5 - 2 * cc + 28 * t - 3 * cc * cc + 8 * EP2 + 24 * t * t) * d ** 5 / 120) / c
    return lon0 + math.degrees(lon), math.degrees(lat)


def _aneis(blob):
    """Geometria GeoPackage (MultiPolygon ou Polygon, 2D) → lista de polígonos, cada um com os seus anéis."""
    envelope = [0, 32, 48, 48, 64][(blob[3] >> 1) & 7]
    pos = 8 + envelope

    def poligono(pos):
        (n,), pos = struct.unpack_from("<I", blob, pos), pos + 4
        aneis = []
        for _ in range(n):
            (k,), pos = struct.unpack_from("<I", blob, pos), pos + 4
            v = struct.unpack_from(f"<{2 * k}d", blob, pos)
            pos += 16 * k
            aneis.append(list(zip(v[0::2], v[1::2])))
        return aneis, pos

    tipo, pos = struct.unpack_from("<I", blob, pos + 1)[0], pos + 5
    if tipo == 3:
        return [poligono(pos)[0]]
    assert tipo == 6, f"geometria inesperada: {tipo}"
    (n,), pos = struct.unpack_from("<I", blob, pos), pos + 4
    lista = []
    for _ in range(n):
        p, pos = poligono(pos + 5)
        lista.append(p)
    return lista


def ler(ficheiro, camada):
    """Linhas da camada cujo nome acaba em `camada` ("municipios", "freguesias"): dicionários com `geom` e `srs`."""
    bd = sqlite3.connect(ficheiro)
    bd.row_factory = sqlite3.Row
    tabela, srs = bd.execute("select table_name, srs_id from gpkg_contents where table_name like ?", (f"%\\_{camada}".replace("\\", ""),)).fetchone()
    for linha in bd.execute(f'select * from "{tabela}"'):
        d = dict(linha)
        d["geom"], d["srs"] = _aneis(d["geom"]), srs
        yield d


def regiao(distrito_ilha):
    """Os distritos do continente; os arquipélagos contam como uma região cada."""
    if not distrito_ilha.startswith("Ilha"):
        return distrito_ilha
    return "Madeira" if distrito_ilha in ("Ilha da Madeira", "Ilha de Porto Santo") else "Açores"


def dentro(poligonos, x, y):
    for aneis in poligonos:
        sim = False
        for anel in aneis:
            x1, y1 = anel[-1]
            for x2, y2 in anel:
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    sim = not sim
                x1, y1 = x2, y2
        if sim:
            return True
    return False


def _area(anel):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(anel, anel[1:] + anel[:1])) / 2


def ponto_interior(poligonos):
    """Um ponto garantidamente dentro do maior polígono: o centroide, ou o meio do troço mais largo à mesma altura."""
    aneis = max(poligonos, key=lambda p: abs(_area(p[0])))
    ox, oy = aneis[0][0]
    anel = [(x - ox, y - oy) for x, y in aneis[0]]
    area = _area(anel)
    cx = sum((a[0] + b[0]) * (a[0] * b[1] - b[0] * a[1]) for a, b in zip(anel, anel[1:] + anel[:1])) / (6 * area) + ox
    cy = sum((a[1] + b[1]) * (a[0] * b[1] - b[0] * a[1]) for a, b in zip(anel, anel[1:] + anel[:1])) / (6 * area) + oy
    if dentro([aneis], cx, cy):
        return cx, cy
    cortes = sorted((x2 - x1) * (cy - y1) / (y2 - y1) + x1 for r in aneis for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]) if (y1 > cy) != (y2 > cy))
    a, b = max(zip(cortes[0::2], cortes[1::2]), key=lambda t: t[1] - t[0])
    return (a + b) / 2, cy
