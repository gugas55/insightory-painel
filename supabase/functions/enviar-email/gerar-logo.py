"""Gera o logo.js com os cabeçalhos das duas marcas, em PNG branco e base64.
- Insightory.Lab: recortado de logo-white.png (INSIGHTORY. em Arial, LAB em Arial Black).
- Hotel Solutions.Lab: desenhado aqui com as Arial do macOS (HOTEL em Arial Black, SOLUTIONS.LAB em Arial,
  e por baixo BY INSIGHTORY.LAB), como no logótipo da marca.
    python3 supabase/functions/enviar-email/gerar-logo.py
"""
import base64
import io
import os

from PIL import Image, ImageDraw, ImageFont

AQUI = os.path.dirname(os.path.abspath(__file__))
FONTES = "/System/Library/Fonts/Supplemental/"
ARIAL, ARIAL_BLACK = FONTES + "Arial.ttf", FONTES + "Arial Black.ttf"


def insightory():
    imagem = Image.open(os.path.join(AQUI, "..", "..", "..", "logo-white.png")).convert("RGBA")
    return imagem.crop(imagem.getchannel("A").getbbox())


def linha(desenho, x, base, partes, tamanho):
    """Escreve partes [(texto, fonte)] seguidas na mesma linha de base."""
    for texto, fonte in partes:
        f = ImageFont.truetype(fonte, tamanho)
        desenho.text((x, base), texto, font=f, fill="white", anchor="ls")
        x += f.getlength(texto)


def hotel_solutions():
    grande, pequeno = 600, 128  # proporções do logótipo original: a linha de baixo tem ~1/5 da altura das maiúsculas
    imagem = Image.new("RGBA", (9600, 900), (0, 0, 0, 0))
    d = ImageDraw.Draw(imagem)
    linha(d, 40, 500, [("HOTEL", ARIAL_BLACK), ("SOLUTIONS.LAB", ARIAL)], grande)
    linha(d, 52, 500 + 290, [("BY INSIGHTORY.", ARIAL), ("LAB", ARIAL_BLACK)], pequeno)
    return imagem.crop(imagem.getchannel("A").getbbox())


def png(imagem, altura_exibida):
    """O ficheiro tem o dobro da altura exibida, para ecrãs de alta densidade."""
    altura = altura_exibida * 2
    largura = round(imagem.width * altura / imagem.height)
    saida = io.BytesIO()
    imagem.resize((largura, altura), Image.LANCZOS).save(saida, "PNG", optimize=True)
    return saida.getvalue(), largura // 2


MARCAS = [
    # chave, nome (texto alternativo), cor do cabeçalho, imagem, altura no email em px
    ("insightory", "Insightory.Lab", "#0b0c0f", insightory(), 20),
    ("hotelsolutions", "Hotel Solutions.Lab", "#0b0c0f", hotel_solutions(), 30),
]

with open(os.path.join(AQUI, "logo.js"), "w", encoding="utf-8") as f:
    f.write("// Gerado por gerar-logo.py. Não editar à mão.\n")
    f.write("// Cada marca: o logótipo branco em PNG (base64), o tamanho no email e a cor do cabeçalho e do botão.\n")
    f.write("export const MARCAS = {\n")
    for chave, nome, cor, imagem, altura in MARCAS:
        dados, largura = png(imagem, altura)
        f.write(f'  {chave}: {{ nome: "{nome}", cor: "{cor}", largura: {largura}, altura: {altura}, base64: "{base64.b64encode(dados).decode()}" }},\n')
        print(f"{chave}: {largura}x{altura}px no email, {len(dados)} bytes")
    f.write("};\n")
    f.write('export const MARCA_PADRAO = "insightory";\n')
