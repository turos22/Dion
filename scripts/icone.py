#!/usr/bin/env python3
"""Gera o ícone do Dion (caderno branco com uma bússola-lápis sobre azul #1F4FE0) em PNG, só com a stdlib.

Uso: icone.py <pasta-destino>
Saídas: icone.png (1024, fundo azul), icone-adaptativo.png (1024, frente transparente
dentro da zona segura do Android) e splash.png (512, transparente).
"""
import math, struct, sys, zlib

AZUL = (0x1F, 0x4F, 0xE0)
BRANCO = (255, 255, 255)
AMOSTRAS = 3  # supersampling por eixo


def seg(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - ax - t * vx, py - ay - t * vy)


def ret_arred(px, py, x0, y0, x1, y1, r):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    qx = abs(px - cx) - ((x1 - x0) / 2 - r)
    qy = abs(py - cy) - ((y1 - y0) / 2 - r)
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r


# Desenho num quadro de 1024. Bússola em diagonal: corpo no alto à direita, agulha como ponta do lápis.
CORPO = (735, 300, 92)  # cx, cy, raio
ANG = math.atan2(640 - 300, 520 - 735)
PONTA = (520, 640)
TRACO = 30


def agulha(px, py):
    """Distância (com sinal) a um losango alongado do centro da bússola até a ponta."""
    cx, cy, _ = CORPO
    ux, uy = math.cos(ANG), math.sin(ANG)
    comp = math.hypot(PONTA[0] - cx, PONTA[1] - cy)
    # coordenadas locais: s ao longo do eixo, n perpendicular
    dx, dy = px - cx, py - cy
    s, n = dx * ux + dy * uy, -dx * uy + dy * ux
    meia = 46.0
    # losango entre s=-60 (cauda) e s=comp (ponta), mais largo em s=0
    if s >= 0:
        lim = meia * (1 - s / comp)
    else:
        lim = meia * (1 + s / 60.0)
    return abs(n) - lim if -60 <= s <= comp else min(abs(s + 60), abs(s - comp)) + abs(n)


def caderno(px, py):
    d = abs(ret_arred(px, py, 300, 250, 690, 790, 44)) - TRACO / 2
    for y in (430, 520, 610, 700):
        d = min(d, seg(px, py, 390, y, 600, y) - 11)
    for i in range(6):
        cy = 320 + i * 80
        d = min(d, abs(math.hypot(px - 300, py - cy) - 26) - 9)
    return d


def bussola(px, py):
    cx, cy, r = CORPO
    d = abs(math.hypot(px - cx, py - cy) - r) - TRACO / 2
    d = min(d, agulha(px, py))
    d = min(d, seg(px, py, cx, cy - r - 10, cx, cy - r - 44) - 14)  # argola
    return d


def cor(px, py):
    """None = fundo; 1 = traço branco."""
    if math.hypot(px - CORPO[0], py - CORPO[1]) <= 16:  # pino central da bússola
        return None
    if bussola(px, py) <= 0:
        return 1
    if bussola(px, py) <= 26:  # folga azul em volta da bússola, para ela "passar por cima"
        return None
    return 1 if caderno(px, py) <= 0 else None


def png(caminho, lado, fundo, escala):
    k = 1024 / lado
    passo = 1 / AMOSTRAS
    linhas = []
    for y in range(lado):
        linha = bytearray([0])
        for x in range(lado):
            cobre = 0
            for j in range(AMOSTRAS):
                for i in range(AMOSTRAS):
                    qx = (x + (i + 0.5) * passo) * k
                    qy = (y + (j + 0.5) * passo) * k
                    qx = (qx - 512) / escala + 512
                    qy = (qy - 512) / escala + 512
                    if cor(qx, qy):
                        cobre += 1
            a = cobre / (AMOSTRAS * AMOSTRAS)
            if fundo:
                pix = [round(AZUL[c] + (BRANCO[c] - AZUL[c]) * a) for c in range(3)] + [255]
            else:
                pix = [255, 255, 255, round(255 * a)]
            linha += bytes(pix)
        linhas.append(bytes(linha))
    dados = zlib.compress(b"".join(linhas), 9)

    def bloco(tipo, conteudo):
        return struct.pack(">I", len(conteudo)) + tipo + conteudo + struct.pack(">I", zlib.crc32(tipo + conteudo))

    with open(caminho, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(bloco(b"IHDR", struct.pack(">IIBBBBB", lado, lado, 8, 6, 0, 0, 0)))
        f.write(bloco(b"IDAT", dados))
        f.write(bloco(b"IEND", b""))


if __name__ == "__main__":
    destino = sys.argv[1]
    png(f"{destino}/icone.png", 1024, True, 1.0)
    png(f"{destino}/icone-adaptativo.png", 1024, False, 0.72)  # cabe nos 66% da zona segura
    png(f"{destino}/splash.png", 512, False, 0.8)
