"""Lê o Excel dos empreendimentos (RNET) e prepara as unidades para a base de dados do painel.

    python3 ferramentas/unidades.py registo.xlsx saida/ Continente.gpkg [Madeira.gpkg AcoresOcidental.gpkg AcoresCentralOriental.gpkg]

Com --ligar=RNET:id-do-cliente,… a unidade junta-se a uma ficha que já existe no painel, em vez de criar outra.
Escreve em saida/ os ficheiros carregar-NN.sql e unidades.json. Têm contactos: NUNCA os guardar neste repositório, que é público.
Cada ponto é confirmado contra o concelho da morada; se cair fora, a unidade fica no centro da freguesia (ou do concelho)
e marcada como localização aproximada.
"""
import json, math, os, re, sys, unicodedata, uuid, zipfile, datetime
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
import caop

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
ESPACO = uuid.UUID("5b0a7c3e-52b1-4c56-9d55-8d1f6f1f2a10")  # ids sempre iguais para o mesmo RNET: repetir não duplica
MARGEM = 1500  # metros: pontos na costa ou em cima da fronteira do concelho não são erro
LOTE = 300
# só formas jurídicas inequívocas; o resto fica "por definir" e o painel avisa antes de enviar emails
EMPRESA = re.compile(r"(\blda\b|\blimitada\b|\bs\.\s?a\b|,?\s\bsa\b\.?$|\bunipessoal\b|\bsgps\b|\bs\.?\s?l\.?\s?u?\.?$|\bcrl\b|c\.r\.l|\bltd\b|\bgmbh\b|\bsociedade\b|c[âa]mara municipal|munic[ií]pio|junta de freguesia|\bfunda[cç][aã]o\b|\bassocia[cç][aã]o\b|\bcooperativa\b|santa casa|\binatel\b|\be\.\s?m\b)", re.I)


def ler_excel(ficheiro):
    z = zipfile.ZipFile(ficheiro)
    comuns = []
    if "xl/sharedStrings.xml" in z.namelist():  # se o ficheiro foi gravado pelo Excel, os textos estão à parte
        comuns = ["".join(t.text or "" for t in si.iter(NS + "t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
    linhas = []
    for r in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).find(NS + "sheetData"):
        linha = {}
        for c in r:
            v, tipo = c.findtext(NS + "v"), c.get("t")
            if tipo == "inlineStr":
                v = "".join(t.text or "" for t in c.iter(NS + "t"))
            elif tipo == "s":
                v = comuns[int(v)]
            linha[re.sub(r"\d", "", c.get("r"))] = v
        linhas.append(linha)
    titulos = linhas[0]
    return [{titulos[k]: (v.strip() or None) if isinstance(v, str) else v for k, v in l.items() if k in titulos} for l in linhas[1:] if l]


def chave(t):
    t = unicodedata.normalize("NFD", (t or "").lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"^(uniao das freguesias|freguesia) (de|do|da|dos|das) ", "", t)).strip()


def metros(a, b):
    return math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians((a[1] + b[1]) / 2)), (a[1] - b[1]) * 111000)


def ler_limites(ficheiros):
    concelhos, freguesias, por_nome = {}, {}, {}
    for f in ficheiros:
        for camada, destino in (("municipios", concelhos), ("freguesias", freguesias)):
            for m in caop.ler(f, camada):
                x, y = caop.ponto_interior(m["geom"])
                centro = caop.para_graus(m["srs"], x, y)
                # um vértice em cada 6 chega para saber de que lado está um ponto
                geom = [[[caop.para_graus(m["srs"], *p) for p in (a[::6] if len(a) > 60 else a)] for a in pol] for pol in m["geom"]]
                pts = [p for pol in geom for p in pol[0]]
                limites = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
                reg = dict(regiao=caop.regiao(m["distrito_ilha"]), municipio=m["municipio"], centro=centro, geom=geom, limites=limites)
                if camada == "municipios":
                    concelhos[(reg["regiao"], chave(m["municipio"]))] = reg
                else:
                    reg["nome"] = m["freguesia"]
                    freguesias[m["dtmnfr"]] = reg
                    por_nome[(reg["regiao"], chave(m["municipio"]), chave(m["freguesia"]))] = reg
    return concelhos, freguesias, por_nome


def no_concelho(c, p):
    """0 dentro; senão, a distância em metros ao vértice mais próximo do limite."""
    x0, y0, x1, y1 = c["limites"]
    if x0 <= p[0] <= x1 and y0 <= p[1] <= y1 and caop.dentro(c["geom"], *p):
        return 0
    return min(metros(p, v) for pol in c["geom"] for a in pol for v in a)


def inteiro(v):
    return int(float(v)) if v not in (None, "") else None


def sim(v):
    return {"Sim": True, "Não": False}.get(v)


def preparar(linhas, limites, ligar):
    concelhos, freguesias, por_nome = limites
    saida, contas, exemplos = [], Counter(), defaultdict(list)
    for l in linhas:
        rnet = int(float(l["Nº RNET"]))
        c = concelhos.get((l.get("Distrito"), chave(l.get("Concelho"))))
        if not c:  # distrito trocado na fonte: vale o do concelho, quando só há um concelho com esse nome
            iguais = [k for k in concelhos if k[1] == chave(l.get("Concelho"))]
            if len(iguais) == 1:
                contas["distrito corrigido pelo concelho"] += 1
                exemplos["distrito corrigido"].append((rnet, l["Nome"], l.get("Concelho"), l.get("Distrito"), "→", iguais[0][0]))
                c, l["Distrito"] = concelhos[iguais[0]], iguais[0][0]
        if not c:
            contas["concelho desconhecido"] += 1
            exemplos["concelho desconhecido"].append((rnet, l.get("Distrito"), l.get("Concelho")))
        lat, lon = l.get("Latitude"), l.get("Longitude")
        ponto = (float(lon), float(lat)) if lat and lon else None
        motivo = None
        if not ponto:
            motivo = "sem coordenadas"
        elif c:
            d = no_concelho(c, ponto)
            if d == 0:
                contas["dentro do concelho"] += 1
            elif d <= MARGEM:
                contas["na margem do concelho"] += 1
            else:
                motivo = "fora do concelho"
                exemplos[motivo].append((rnet, l["Nome"], l.get("Concelho"), round(d / 1000)))
        if motivo and c:
            f = freguesias.get((l.get("Código da freguesia (DTMNFR)") or "").zfill(6))
            if not f or f["regiao"] != l.get("Distrito") or chave(f["municipio"]) != chave(l["Concelho"]):
                f = por_nome.get((l["Distrito"], chave(l["Concelho"]), chave(l.get("Freguesia"))))
            ponto = (f or c)["centro"]
            contas[motivo + (": centro da freguesia" if f else ": centro do concelho")] += 1
        site = l.get("Website")
        if site and not re.match(r"https?://", site, re.I):
            site = "http://" + site if re.match(r"^[\w-]+(\.[\w-]+)+(/\S*)?$", site) else site
        dono = l.get("Entidade exploradora") or l.get("Entidade proprietária")
        aberta = inteiro(l.get("Data de abertura"))
        cid = ligar.get(rnet) or str(uuid.uuid5(ESPACO, f"cliente-{rnet}"))
        saida.append(dict(
            cliente=dict(id=cid, nome=l["Nome"], website=site, entidade="empresa" if dono and EMPRESA.search(dono) else None),
            contacto=dict(id=str(uuid.uuid5(ESPACO, f"contacto-{rnet}")), cliente_id=cid, nome=dono or l["Nome"], cargo="Entidade exploradora" if l.get("Entidade exploradora") else None, email=(l.get("Email") or "").lower() or None),
            unidade=dict(
                cliente_id=cid, rnet=rnet, tipo=l.get("Tipologia"), categoria=l.get("Categoria"),
                proprietaria=l.get("Entidade proprietária"), exploradora=l.get("Entidade exploradora"),
                morada=l.get("Morada"), codigo_postal=l.get("Código postal"), localidade=l.get("Localidade"),
                freguesia=l.get("Freguesia"), concelho=c["municipio"] if c else l.get("Concelho"), distrito=l.get("Distrito"),
                regiao_turismo=l.get("Entidade Regional de Turismo"),
                alojamentos=inteiro(l.get("Unidades de alojamento")), camas=inteiro(l.get("Camas fixas / utentes")), quartos=inteiro(l.get("Quartos")),
                suites=inteiro(l.get("Suites")), apartamentos=inteiro(l.get("Apartamentos")), moradias=inteiro(l.get("Moradias")), campistas=inteiro(l.get("Campistas / caravanistas")),
                abertura=(datetime.date(1899, 12, 30) + datetime.timedelta(days=aberta)).isoformat() if aberta else None,
                classificacao=l.get("Classificado pelo Turismo de Portugal"), imovel_classificado=l.get("Imóvel classificado"),
                conjunto_turistico=l.get("Conjunto turístico"), golfe=sim(l.get("Campo de golfe")), salas_reuniao=sim(l.get("Salas de reuniões")),
                salas_capacidade=inteiro(l.get("Capacidade das salas")), spa=sim(l.get("SPA")), outros_equipamentos=l.get("Outros equipamentos"),
                clean_safe=sim(l.get("Selo Clean & Safe")),
                latitude=round(ponto[1], 6) if ponto else None, longitude=round(ponto[0], 6) if ponto else None,
                localizacao_aproximada=bool(motivo)),
        ))
    return saida, contas, exemplos


def sql(lote):
    corpo = json.dumps(lote, ensure_ascii=False, separators=(",", ":"))
    assert "$rnet$" not in corpo
    # em cada ficheiro, tudo ou nada; o que já existe (mesmo RNET) fica como está
    return f"""begin;
create temp table lote on commit drop as select value as v from jsonb_array_elements($rnet${corpo}$rnet$::jsonb);
insert into public.painel_clientes (id, nome, estado, website, origem, entidade, tipologia)
  select (v->'cliente'->>'id')::uuid, v->'cliente'->>'nome', 'potencial', v->'cliente'->>'website', 'Registo Nacional de Turismo', v->'cliente'->>'entidade', 'Unidade Hoteleira'
  from lote where not exists (select 1 from public.painel_unidades u where u.rnet = (v->'unidade'->>'rnet')::int)
  on conflict (id) do nothing;
-- fichas que já existiam e ganham agora os dados do registo: só se preenche o que está vazio
update public.painel_clientes c set tipologia = coalesce(c.tipologia, 'Unidade Hoteleira'), website = coalesce(c.website, v->'cliente'->>'website')
  from lote where c.id = (v->'cliente'->>'id')::uuid and not exists (select 1 from public.painel_unidades u where u.rnet = (v->'unidade'->>'rnet')::int);
insert into public.painel_contactos (id, cliente_id, nome, cargo, email, principal)
  select (v->'contacto'->>'id')::uuid, (v->'contacto'->>'cliente_id')::uuid, v->'contacto'->>'nome', v->'contacto'->>'cargo', v->'contacto'->>'email',
    not exists (select 1 from public.painel_contactos k where k.cliente_id = (v->'contacto'->>'cliente_id')::uuid and k.principal)
  from lote where not exists (select 1 from public.painel_unidades u where u.rnet = (v->'unidade'->>'rnet')::int)
  on conflict (id) do nothing;
insert into public.painel_unidades
  select u.* from lote, jsonb_populate_record(null::public.painel_unidades, v->'unidade') u
  on conflict do nothing;
commit;
"""


if __name__ == "__main__":
    ligar = {int(p.split(":")[0]): str(uuid.UUID(p.split(":")[1])) for a in sys.argv[1:] if a.startswith("--ligar=") for p in a[8:].split(",")}
    excel, pasta, *gpkg = [a for a in sys.argv[1:] if not a.startswith("--ligar=")]
    unidades, contas, exemplos = preparar(ler_excel(excel), ler_limites(gpkg), ligar)
    os.makedirs(pasta, exist_ok=True)
    json.dump(unidades, open(os.path.join(pasta, "unidades.json"), "w"), ensure_ascii=False)
    for i in range(0, len(unidades), LOTE):
        with open(os.path.join(pasta, f"carregar-{i // LOTE + 1:02d}.sql"), "w", encoding="utf-8") as f:
            f.write(sql(unidades[i:i + LOTE]))
    print(len(unidades), "unidades;", dict(contas))
    print("empresas", sum(u["cliente"]["entidade"] == "empresa" for u in unidades), "por definir", sum(u["cliente"]["entidade"] is None for u in unidades))
    for k, v in exemplos.items():
        print(k, len(v), v[:12])
