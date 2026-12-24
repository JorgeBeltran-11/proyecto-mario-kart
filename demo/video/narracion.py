"""Crea el audio del video: narración en español y música de fondo original.

    pip install piper-tts numpy
    python -m piper.download_voices --data-dir voces es_MX-ald-medium
    python narracion.py voces/es_MX-ald-medium.onnx audio.wav
    ffmpeg -i video-mudo.mp4 -i audio.wav -c:v copy -c:a aac -b:a 160k -shortest video.mp4

La voz se genera en el propio PC con Piper (voz "ald", dominio público).
La música la calcula este programa: no usa grabaciones ni melodías de nadie.
Los nombres técnicos van escritos como suenan para que la voz los diga bien.
"""
import sys
import wave

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

# (segundo en que empieza, segundo límite, texto)
GUION = [
    (0.4, 6.0, "Bienvenidos a Turbo Ráli, un juego de trineos que funciona sin conexión."),
    (6.6, 27.4, "La aplicación está hecha en Fláter. Hay seis competidores, cada uno con su color y su gorro, y cinco circuitos: "
                "Volcán Cuyabeno. Bahía de Neón. Mercado Flotante. Glaciar Aurora. Y Páramo Helado. "
                "Los trineos se modelaron en Blénder."),
    (28.0, 55.0, "Ahora activamos el modo avión. El juego va dentro de la aplicación, así que se puede correr sin internet. "
                 "El trineo se maneja con el yóistic. Para la demostración, el cronómetro corre diez veces más rápido. "
                 "Registramos dos vueltas, y cada una se guarda al instante en el teléfono."),
    (55.5, 65.5, "Probamos también un tiempo inválido, de menos de cuarenta segundos. La aplicación avisa, pero decide el servidor."),
    (66.1, 73.4, "Las tres vueltas quedan pendientes, cada una con su propio identificador único."),
    (73.9, 79.2, "Sin red, el envío falla, pero no se pierde nada."),
    (79.7, 86.8, "Vuelve la conexión y sincronizamos. El servidor acepta dos vueltas y rechaza la inválida."),
    (87.3, 92.8, "En la base de datos, solamente aparecen las dos vueltas válidas."),
    (93.3, 98.0, "Si sincronizamos otra vez, no se envía nada."),
    (98.5, 107.4, "Aquí se comprueba que repetir una vuelta no la duplica, y que un tiempo inválido se rechaza."),
    (108.0, 125.6, "El servidor está hecho en Rast, con tres capas: presentación, negocio y persistencia. "
                   "Las reglas viven en la capa de negocio y se prueban sin base de datos. Las veintidós pruebas pasan."),
    (126.2, 136.4, "Para la validación usamos el repositorio que pidió el profesor. El primer informe encontró un riesgo crítico, y otros cinco de nivel alto."),
    (136.9, 146.6, "Después corregimos la privacidad, la declaración sobre el uso de cifrado, y la optimización para Ándroid."),
    (147.2, 169.6, "Ejecutamos la validación de nuevo, en vivo. La herramienta revisa el código de Ándroid, de aifon y de la versión web, "
                   "y busca motivos por los que las tiendas podrían rechazar la aplicación."),
    (170.4, 178.8, "Resultado: ningún riesgo crítico ni alto. Quedan dos avisos, que son trámites de las tiendas."),
    (179.3, 183.4, "Y así funciona Turbo Ráli. Muchas gracias."),
]
DURACION = 183.48
SR = 22050


def decir(voz, texto, escala):
    partes = [t.audio_float_array for t in voz.synthesize(texto, SynthesisConfig(length_scale=escala))]
    a = np.concatenate(partes)
    fuerte = np.flatnonzero(np.abs(a) > 0.01)
    return a[max(0, fuerte[0] - 400): fuerte[-1] + 1500]


def narrar(voz):
    pista = np.zeros(int(DURACION * SR))
    for ini, fin, texto in GUION:
        # Se habla pausado; si la frase no cabe en su sección, un poco más rápido, sin cortarla.
        a = decir(voz, texto, 1.2)
        if len(a) / SR > fin - ini:
            a = decir(voz, texto, 1.2 * (fin - ini) / (len(a) / SR) * 0.97)
        dur = len(a) / SR
        print(f"{ini:6.1f}s  dura {dur:5.1f} de {fin - ini:5.1f}  {'OK' if dur <= fin - ini + 0.05 else 'NO CABE'}")
        i = int(ini * SR)
        a = a[: len(pista) - i]
        pista[i: i + len(a)] += a / np.abs(a).max() * 0.8
    return pista


def musica():
    """Acordes suaves y campanitas con notas elegidas al azar dentro de cada acorde."""
    azar = np.random.default_rng(23)
    n = int(DURACION * SR)
    m = np.zeros(n + SR * 6)
    hz = lambda nota: 440 * 2 ** ((nota - 69) / 12)
    acordes = [(50, 57, 62, 66, 69), (47, 54, 59, 62, 69), (43, 55, 59, 62, 66), (45, 52, 57, 61, 64)]
    compas = 4.8
    for c in range(int(DURACION / compas) + 1):
        notas, i = acordes[c % 4], int(c * compas * SR)
        t = np.arange(int((compas + 1.6) * SR)) / SR
        env = np.minimum(1, t / 1.4) * np.minimum(1, (t[-1] - t) / 1.6)
        for k in notas:
            m[i: i + len(t)] += 0.05 * env * (np.sin(2 * np.pi * hz(k) * t) + 0.4 * np.sin(2 * np.pi * hz(k) * 1.003 * t))
        for paso in range(8):
            if azar.random() < 0.3:
                continue
            f, tb = hz(azar.choice(notas[1:]) + 12), np.arange(int(1.5 * SR)) / SR
            j = i + int(paso * compas / 8 * SR)
            m[j: j + len(tb)] += azar.uniform(0.04, 0.08) * np.exp(-3.6 * tb) * (np.sin(2 * np.pi * f * tb) + 0.3 * np.sin(2 * np.pi * 2.76 * f * tb) * np.exp(-6 * tb))
    m = m[:n] / np.abs(m).max()
    t = np.arange(n) / SR
    return m * np.minimum(1, t / 1.5) * np.minimum(1, (DURACION - t) / 3)


def main(modelo, salida):
    voz = PiperVoice.load(modelo)
    assert voz.config.sample_rate == SR
    v = narrar(voz)
    # La música baja sola mientras alguien habla.
    hay_voz = np.convolve((np.abs(v[::100]) > 0.02).astype(float), np.ones(110) / 110, "same")
    volumen = 0.28 - 0.21 * np.interp(np.arange(len(v)), np.arange(len(hay_voz)) * 100, np.clip(hay_voz * 2.5, 0, 1))
    mezcla = v + musica() * volumen
    mezcla *= 0.89 / np.abs(mezcla).max()
    with wave.open(salida, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mezcla * 32767).astype("<i2").tobytes())


main(*sys.argv[1:3])
