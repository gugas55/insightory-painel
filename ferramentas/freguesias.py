"""Gera js/freguesias.js: as freguesias de cada concelho, a partir da CAOP (os mesmos ficheiros de mapa.py).

    python3 ferramentas/freguesias.py Continente.gpkg AcoresOcidental.gpkg AcoresCentralOriental.gpkg Madeira.gpkg
"""
import json, os, sqlite3, sys
from collections import defaultdict
import caop

regioes = defaultdict(lambda: defaultdict(set))
for ficheiro in sys.argv[1:]:
    bd = sqlite3.connect(ficheiro)
    (tabela,) = bd.execute("select table_name from gpkg_contents where table_name like '%freguesias'").fetchone()
    for nome, concelho, distrito in bd.execute(f'select freguesia, municipio, distrito_ilha from "{tabela}"'):
        regiao = caop.regiao(distrito)
        # os mesmos nomes de concelho que mapa.py
        regioes[regiao][concelho.replace(" de São Jorge", "") if regiao == "Açores" else concelho].add(nome)

dados = {r: {c: sorted(f) for c, f in sorted(cs.items())} for r, cs in sorted(regioes.items())}
destino = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "js", "freguesias.js")
with open(destino, "w", encoding="utf-8") as f:
    f.write("// Gerado por ferramentas/freguesias.py; não editar à mão. Fonte: CAOP 2025, Direção-Geral do Território (CC BY 4.0).\n")
    f.write("export const FREGUESIAS = " + json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(len(dados), "regiões,", sum(map(len, dados.values())), "concelhos,", sum(len(f) for c in dados.values() for f in c.values()), "freguesias")
