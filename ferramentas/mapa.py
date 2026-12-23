"""Gera js/mapa-dados.js: distritos e concelhos simplificados, a partir da CAOP.

    python3 ferramentas/mapa.py Continente.gpkg AcoresOcidental.gpkg AcoresCentralOriental.gpkg Madeira.gpkg

Uma unidade do mapa são 50 m no continente. Os arquipélagos ficam em caixas à esquerda, noutra escala.
As fronteiras comuns são simplificadas uma só vez, para os concelhos vizinhos continuarem a encaixar.
"""
import json, math, os, sys
from collections import defaultdict
import caop

UNIDADE = 50.0
TOLERANCIA = 2.2  # em unidades do mapa
MINIMO = 90  # área mínima (unidades²) para um ilhéu aparecer, se não for a única parte do concelho
# canto noroeste, latitude média (para a largura dos graus), escala e posição da caixa no mapa
CAIXAS = {
    "continente": dict(lon0=-9.52, lat0=42.16, meio=39.6, escala=1.0, x=4300, y=60),
    "acores": dict(lon0=-31.4, lat0=39.85, meio=38.4, escala=0.36, x=60, y=5200),
    "madeira": dict(lon0=-17.4, lat0=33.2, meio=32.8, escala=1.05, x=1060, y=8600),
}
KY = 111000.0


def projecao(c):
    kx = 111320.0 * math.cos(math.radians(c["meio"])) / UNIDADE * c["escala"]
    ky = KY / UNIDADE * c["escala"]
    return dict(lon0=c["lon0"], lat0=c["lat0"], kx=round(kx, 4), ky=round(ky, 4), x=c["x"], y=c["y"])


PROJ = {k: projecao(v) for k, v in CAIXAS.items()}


def caixa_de(regiao):
    return {"Madeira": "madeira", "Açores": "acores"}.get(regiao, "continente")


def simplificar(pts, tol):
    """Douglas-Peucker sem recursão; mantém os extremos."""
    fica = [False] * len(pts)
    fica[0] = fica[-1] = True
    pilha = [(0, len(pts) - 1)]
    while pilha:
        a, b = pilha.pop()
        if b - a < 2:
            continue
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy)
        pior, i = -1.0, a
        for j in range(a + 1, b):
            x, y = pts[j]
            d = abs(dx * (y - y1) - dy * (x - x1)) / n if n else math.hypot(x - x1, y - y1)
            if d > pior:
                pior, i = d, j
        if pior > tol:
            fica[i] = True
            pilha += [(a, i), (i, b)]
    return [p for p, f in zip(pts, fica) if f]


def area(anel):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(anel, anel[1:] + anel[:1])) / 2


def caminho(aneis):
    partes = []
    for anel in aneis:
        x, y = anel[0]
        s = f"M{x} {y}l"
        passos = []
        for nx, ny in anel[1:]:
            passos.append(f"{nx - x} {ny - y}")
            x, y = nx, ny
        partes.append(s + " ".join(passos).replace(" -", "-") + "z")
    return "".join(partes)


def caixa(aneis):
    xs, ys = [p[0] for a in aneis for p in a], [p[1] for a in aneis for p in a]
    return [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]


def main(ficheiros):
    concelhos, aneis = [], []  # aneis: (índice do concelho, pontos em décimas de unidade)
    for f in ficheiros:
        for m in caop.ler(f, "municipios"):
            regiao = caop.regiao(m["distrito_ilha"])
            pr = PROJ[caixa_de(regiao)]
            i = len(concelhos)

            def pos(x, y):
                lon, lat = caop.para_graus(m["srs"], x, y)
                return round((pr["x"] + (lon - pr["lon0"]) * pr["kx"]) * 10), round((pr["y"] + (pr["lat0"] - lat) * pr["ky"]) * 10), lat

            centro = pos(*caop.ponto_interior(m["geom"]))
            concelhos.append(dict(nome=m["municipio"].replace(" de São Jorge", "") if regiao == "Açores" else m["municipio"], regiao=regiao, centro=[round(centro[0] / 10), round(centro[1] / 10)]))
            for poligono in m["geom"]:
                for anel in poligono:
                    pts, antes = [], None
                    for x, y in anel:
                        px, py, lat = pos(x, y)
                        if (px, py) != antes:
                            pts.append((px, py))
                            antes = (px, py)
                    if regiao == "Madeira" and lat < 32:  # Selvagens: longe demais para caber na caixa
                        continue
                    if len(pts) > 1 and pts[0] == pts[-1]:
                        pts.pop()
                    if len(pts) > 2:
                        aneis.append((i, pts))

    # nós: pontos onde se juntam mais de duas linhas. Entre nós, cada linha é simplificada uma única vez.
    vizinhos, usos = defaultdict(set), defaultdict(set)
    for i, pts in aneis:
        for a, b in zip(pts, pts[1:] + pts[:1]):
            vizinhos[a].add(b)
            vizinhos[b].add(a)
            usos[(a, b) if a < b else (b, a)].add(i)
    guardados = {}

    def troco(pts):
        chave = (pts[0], pts[-1], pts[1], len(pts)) if (pts[0], pts[1]) <= (pts[-1], pts[-2]) else (pts[-1], pts[0], pts[-2], len(pts))
        if chave not in guardados:
            ida = pts if chave[0] == pts[0] and chave[2] == pts[1] else pts[::-1]
            guardados[chave] = simplificar(ida, TOLERANCIA * 10)
        r = guardados[chave]
        return r if r[0] == pts[0] and (pts[0] != pts[-1] or chave[2] == pts[1]) else r[::-1]

    def reduzir(pts):
        nos = [k for k, p in enumerate(pts) if len(vizinhos[p]) > 2]
        if len(nos) < 2:  # ilha, ou um só nó: divide-se em dois pontos afastados, sempre os mesmos
            k = nos[0] if nos else pts.index(min(pts))
            pts = pts[k:] + pts[:k]
            longe = max(range(len(pts)), key=lambda j: (abs(pts[j][0] - pts[0][0]) + abs(pts[j][1] - pts[0][1]), pts[j]))
            nos = [0, longe]
        else:
            pts, nos = pts[nos[0]:] + pts[:nos[0]], [n - nos[0] for n in nos]
        saida = []
        for a, b in zip(nos, nos[1:] + [len(pts)]):
            saida += troco(pts[a:b + 1] if b < len(pts) else pts[a:] + pts[:1])[:-1]
        final = []
        for x, y in saida:
            p = (round(x / 10), round(y / 10))
            if not final or final[-1] != p:
                final.append(p)
        while len(final) > 1 and final[0] == final[-1]:
            final.pop()
        return final

    por_concelho = defaultdict(list)
    for i, pts in aneis:
        r = reduzir(pts)
        if len(r) > 2:
            por_concelho[i].append(r)
    for i, lista in por_concelho.items():
        lista.sort(key=lambda a: -abs(area(a)))
        por_concelho[i] = [a for k, a in enumerate(lista) if k == 0 or abs(area(a)) >= MINIMO]

    # contorno das regiões: as linhas que não separam dois concelhos da mesma região, cosidas em anéis
    def contorno(regiao):
        seguinte = defaultdict(list)
        lados = defaultdict(int)
        for i, lista in por_concelho.items():
            if concelhos[i]["regiao"] != regiao:
                continue
            for a in lista:
                if area(a) < 0:
                    a = a[::-1]
                for p, q in zip(a, a[1:] + a[:1]):
                    lados[(p, q)] += 1
        for (p, q), n in lados.items():  # desconta-se o sentido contrário: numa ponta fina a mesma linha passa mais do que uma vez
            seguinte[p] += [q] * max(0, n - lados.get((q, p), 0))
        seguinte = defaultdict(list, {p: qs for p, qs in seguinte.items() if qs})
        saida = []
        while seguinte:
            inicio = next(iter(seguinte))
            anel, p = [], inicio
            while True:
                assert p in seguinte, f"contorno de {regiao} por fechar"
                q = seguinte[p].pop()
                if not seguinte[p]:
                    del seguinte[p]
                anel.append(p)
                p = q
                if p == inicio:
                    break
            if len(anel) > 2 and abs(area(anel)) >= MINIMO / 3:
                saida.append(anel)
        return saida

    regioes = []
    for nome in sorted({c["regiao"] for c in concelhos}, key=lambda n: ({"Madeira": 1, "Açores": 2}.get(n, 0), n)):
        volta = contorno(nome)
        filhos = sorted((dict(nome=c["nome"], d=caminho(por_concelho[i]), caixa=caixa(por_concelho[i]), centro=c["centro"])
                         for i, c in enumerate(concelhos) if c["regiao"] == nome), key=lambda c: c["nome"])
        x, y = caop.ponto_interior([[a] for a in volta])
        regioes.append(dict(nome=nome, d=caminho(volta), caixa=caixa(volta), centro=[round(x), round(y)], concelhos=filhos))
    ilhas = {}
    for nome, r in (("acores", "Açores"), ("madeira", "Madeira")):
        x, y, l, a = next(z["caixa"] for z in regioes if z["nome"] == r)
        ilhas[nome] = [x - 150, y - 150, l + 300, a + 300]
    todas = [r["caixa"] for r in regioes] + list(ilhas.values())
    x0, y0 = min(c[0] for c in todas) - 60, min(c[1] for c in todas) - 60
    vista = [x0, y0, max(c[0] + c[2] for c in todas) + 60 - x0, max(c[1] + c[3] for c in todas) + 60 - y0]
    dados = dict(vista=vista, projecao=PROJ, ilhas=ilhas, distritos=regioes)
    destino = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "js", "mapa-dados.js")
    with open(destino, "w", encoding="utf-8") as f:
        f.write("// Gerado por ferramentas/mapa.py; não editar à mão. Limites: CAOP 2025, Direção-Geral do Território (CC BY 4.0), simplificados.\n")
        f.write("export const MAPA = " + json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(len(regioes), "regiões,", len(concelhos), "concelhos,", os.path.getsize(destino) // 1024, "KB; vista", vista, "ilhas", ilhas)


main(sys.argv[1:])
