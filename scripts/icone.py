#!/usr/bin/env python3
"""Gera o ícone (bússola branca sobre azul #1F4FE0) em PNG, sem dependências."""
import math, struct, sys, zlib

AZUL = (0x1F, 0x4F, 0xE0)
BRANCO = (255, 255, 255)


def png(caminho, lado, fundo):
    c = lado / 2
    r_ext, r_int = lado * 0.34, lado * 0.29
    linhas = []
    for y in range(lado):
        linha = bytearray([0])
        for x in range(lado):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            d = math.hypot(dx, dy)
            cor = AZUL if fundo else None
            if r_int <= d <= r_ext:
                cor = BRANCO
            # agulha: losango vertical
            if abs(dx) / (lado * 0.07) + abs(dy) / (lado * 0.25) <= 1:
                cor = BRANCO
            if cor is None:
                linha += bytes([0, 0, 0, 0])
            else:
                linha += bytes([*cor, 255])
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
    png(f"{destino}/icone.png", 1024, True)
    png(f"{destino}/icone-adaptativo.png", 1024, False)
    png(f"{destino}/splash.png", 512, False)
