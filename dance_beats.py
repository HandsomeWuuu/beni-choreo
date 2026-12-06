# /// script
# requires-python = ">=3.11,<3.12"
# dependencies = ["beat-this==1.1.0", "scipy"]
# ///
"""Offline Beat This! bar positions and multiband SuperFlux action accents."""
import json
import sys
import wave

import numpy as np
import torch
from beat_this.inference import Audio2Beats
from scipy.ndimage import maximum_filter1d, median_filter
from scipy.signal import find_peaks, stft


def superflux(samples, rate):
    # Log-spaced triangular filterbank, logarithmic compression, then positive
    # spectral differences against a frequency-max-filtered earlier frame.
    edges = np.geomspace(45, rate * .48, 86)
    hz = np.fft.rfftfreq(2048, 1 / rate)
    bank = []
    for left, center, right in zip(edges, edges[1:], edges[2:]):
        band = np.maximum(0, np.minimum((hz-left)/(center-left), (right-hz)/(right-center)))
        if not band.any():
            band[np.abs(hz-center).argmin()] = 1
        bank.append(band / band.sum())
    bank = np.asarray(bank, dtype=np.float32)
    curves = []
    # Overlap FFT windows at chunk boundaries. The frame clock is 100 Hz.
    padded = np.pad(samples, (1024, 1024))
    hop = round(rate * .01)
    for start in range(0, len(samples), hop*1200):
        chunk = padded[start:start+hop*1199+2048]
        if len(chunk)<2048:
            break
        _, _, spec = stft(chunk, rate, nperseg=2048, noverlap=2048-hop, boundary=None, padded=False)
        curves.append(np.log1p(1000 * (bank @ np.abs(spec))))
    bands = np.concatenate(curves, axis=1)
    diff = np.zeros_like(bands)
    diff[:, 2:] = np.maximum(0, bands[:, 2:] - maximum_filter1d(bands[:, :-2], 3, axis=0))
    evidence = []
    for region in np.split(diff, np.searchsorted(edges[1:-1], [190, 2200])):
        curve = region.mean(axis=0)
        novelty = np.maximum(0, curve-median_filter(curve, 31))
        scale = max(.015, float(np.quantile(novelty, .95)))
        evidence.append(novelty / scale)
    pooled = np.max(evidence, axis=0) + .35*np.mean(evidence, axis=0)
    peaks, _ = find_peaks(np.pad(pooled, (1,1)), height=.25, prominence=.18, distance=6)
    return [(float((i-1)*hop/rate), float(pooled[i-1])) for i in peaks if (i-1)*hop<len(samples)]


def accents(peaks, beat):
    # Rank by audible local contrast. Beat duration controls spacing only.
    ranked = sorted(peaks, key=lambda p: -p[1])
    picked = {}
    for name, threshold, spacing in [('sparse', 1.15, max(.36,1.45*beat)),
                                      ('detail', .55, max(.17,.65*beat))]:
        for t, strength in ranked:
            if strength < threshold:
                break
            if all(abs(t-other)>=spacing for other in picked):
                picked[t]=round(100*strength/(strength+1))
        yield name, [[round(t,4), picked[t]] for t in sorted(picked)]


def main(path):
    with wave.open(path,'rb') as wav:
        rate = wav.getframerate()
        if wav.getnchannels()!=1 or wav.getsampwidth()!=2 or rate!=22050:
            raise ValueError("需要 22050 Hz 单声道 PCM")
        samples = np.frombuffer(wav.readframes(wav.getnframes()), '<i2').astype(np.float32)/32768
    if len(samples)<int(rate*.09):
        raise ValueError("选区过短")
    torch.set_num_threads(4)
    # Padding lets short selections pass through the frontend and model.
    signal = np.pad(samples, (0,max(0,rate*3-len(samples))))
    with torch.inference_mode():
        beats, bars = Audio2Beats("small0", device="cpu")(signal,rate)
    duration = len(samples)/rate
    def times(seq):
        return [round(float(t),4) for t in seq if 0<=t<duration]
    beats,bars=times(beats),times(bars)
    period = float(np.median(np.diff(beats))) if len(beats)>=3 else .5
    print(json.dumps(dict(beats=beats,downbeats=bars,**dict(accents(superflux(samples,rate),period)))))


if __name__ == '__main__':
    main(sys.argv[1])
