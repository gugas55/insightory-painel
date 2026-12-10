"""Gera o logo.js a partir do logótipo branco do painel: recorta a margem transparente e guarda em base64.
O PNG original (1920x400) tem muita margem à volta; recortado e reduzido fica com poucos KB.
    python3 supabase/functions/enviar-email/gerar-logo.py
"""
import base64
import io
import os

from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
ORIGEM = os.path.join(AQUI, "..", "..", "..", "logo-white.png")
ALTURA_EXIBIDA = 28  # px no email; o ficheiro tem o dobro, para ecrãs de alta densidade

imagem = Image.open(ORIGEM).convert("RGBA")
imagem = imagem.crop(imagem.getchannel("A").getbbox())
altura = ALTURA_EXIBIDA * 2
largura = round(imagem.width * altura / imagem.height)
imagem = imagem.resize((largura, altura), Image.LANCZOS)
saida = io.BytesIO()
imagem.save(saida, "PNG", optimize=True)

with open(os.path.join(AQUI, "logo.js"), "w", encoding="utf-8") as f:
    f.write("// Gerado por gerar-logo.py a partir de logo-white.png. Não editar à mão.\n")
    f.write(f'export const LOGO_BASE64 = "{base64.b64encode(saida.getvalue()).decode()}";\n')
    f.write(f"export const LOGO_LARGURA = {largura // 2};\n")
    f.write(f"export const LOGO_ALTURA = {ALTURA_EXIBIDA};\n")
print(f"logo.js gerado: {largura}x{altura}px, {len(saida.getvalue())} bytes")
