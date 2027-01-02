# SPDX-License-Identifier: GPL-3.0-or-later
"""python word-deck-audio.py <words.json> <Piper voice .onnx> <recogniser folder> <audio folder>
Reads every pronunciation in words.json with a Piper voice, straight from the CMUdict phonemes, so a word is spoken the
way its card shows it. Every recording is then heard by a phoneme recogniser that is not told the word. It is kept when
no other pronunciation in the decks fits what was heard better and no sound is clearly another one: at most one may be
heard as a close neighbour (NEAR). Otherwise it is read again in another way, and a word that fails every time gets no recording.
Writes <sha256 of the phonemes>.mp3 and one line for each pronunciation in checked.jsonl; a second run goes on from there.
The voice varies from run to run, so the recordings of two runs differ.
<recogniser folder>: model_int8.onnx and vocab.json of onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX.
Needs onnxruntime, numpy and ffmpeg. Nothing is played."""
import argparse
import hashlib
import json
import pathlib
import re
import subprocess

import numpy
import onnxruntime

VOICE_SHA256 = '5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a'
RECOGNISER_SHA256 = '74174710e34035bbb7f611601d016c32fc575de7a6f53b1078107dc10a84e7ae'
# docs/word-decks.md has the numbers this was chosen by
LIMIT = 0.45
RATE = 22050
IPA = dict(AA='ɑː', AE='æ', AH='ʌ', AO='ɔː', AW='aʊ', AY='aɪ', EH='ɛ', ER='ɜː', EY='eɪ', IH='ɪ', IY='iː', OW='oʊ', OY='ɔɪ', UH='ʊ', UW='uː',
           B='b', CH='tʃ', D='d', DH='ð', F='f', G='ɡ', HH='h', JH='dʒ', K='k', L='l', M='m', N='n', NG='ŋ', P='p', R='ɹ', S='s', SH='ʃ',
           T='t', TH='θ', V='v', W='w', Y='j', Z='z', ZH='ʒ', AH0='ə', ER0='ɚ', IY0='i')
# The same sounds as CMUdict and the recogniser write them. AA and AO are one: many American speakers do not tell them apart.
SOUND = dict(AA='A', AO='A', AE='æ', AH='ə', AW='aU', AY='aI', EH='ɛ', ER='ɚ', EY='eI', IH='I', IY='i', OW='oU', OY='OI', UH='U', UW='u',
             B='b', CH='tʃ', D='d', DH='ð', F='f', G='g', HH='h', JH='dʒ', K='k', L='l', M='m', N='n', NG='ŋ', P='p', R='r', S='s', SH='ʃ',
             T='t', TH='θ', V='v', W='w', Y='j', Z='z', ZH='ʒ')
HEARD = {**{one: one for one in 'b d f h k l m n p s t v w j z ð θ ʃ ʒ ŋ r ɚ ə ɛ æ i u'.split()},
         'aɪ': 'aI', 'aʊ': 'aU', 'eɪ': 'eI', 'oʊ': 'oU', 'əʊ': 'oU', 'ɔɪ': 'OI', 'oɪ': 'OI', 'tʃ': 'tʃ', 'dʒ': 'dʒ', 'ɜ': 'ɚ', 'ɐ': 'ə', 'ʌ': 'ə', 'ᵻ': 'I',
         'ɪ': 'I', 'y': 'i', 'e': 'eI', 'a': 'æ', 'ɑ': 'A', 'ɔ': 'A', 'o': 'oU', 'ʊ': 'U', 'ɾ': 'd', 'ɡ': 'g', 'ɹ': 'r', 'ʁ': 'r', 'x': 'h'}
VOWELS = {'A', 'ə', 'æ', 'aU', 'aI', 'ɛ', 'ɚ', 'eI', 'I', 'i', 'oU', 'OI', 'U', 'u'}
NEAR = [set(pair.split()) for pair in ('ə I', 'ə U', 'ə ɛ', 'ə A', 'ə ɚ', 'I i', 'I ɛ', 'U u', 't d', 'A oU', 'æ A', 'æ ɛ', 'r ɚ')]
# alone or after a carrier phrase that is cut off again, then how lively, how slow and how even
TRIES = [(False, .667, 1, .333), (False, .667, 1.1, .5), (True, .667, 1.1, .333), (False, .4, 1.15, .333),
         (True, .667, 1.2, .6), (False, .667, 1, .8), (True, .5, 1, .333), (True, .8, 1.15, .5)]
CARRIERS = ['ðə wˈɜːd ɪz, ', 'ðə nˈɛkst wˈɜːd ɪz, ']


def speakable(phones):
    """The voice was trained on eSpeak's American English, which puts the stress mark right before the vowel."""
    out = []
    for phone in phones.split():
        name, stress = re.fullmatch(r'([A-Z]+)(\d?)', phone).groups()
        out.append({'1': 'ˈ', '2': 'ˌ'}.get(stress, '') + (IPA.get(phone) or IPA[name]))
    return ''.join(out)


def sounds(token):
    token, out, at = re.sub(r'[ː\u0303ʰʲ0-9.ˈˌ]', '', token), [], 0
    while at < len(token):
        size = 2 if token[at:at + 2] in HEARD else 1
        if token[at:at + size] in HEARD:
            out.append(HEARD[token[at:at + size]])
        at += size
    return out


def cost(one, other):
    if one == other:
        return 0
    if {one, other} in NEAR:
        return .4
    return .8 if (one in VOWELS) == (other in VOWELS) else 1.2


class Distances:
    """How far what was heard is from every pronunciation in the decks (weighted edit distance)."""

    def __init__(self, known):
        names = sorted(set(SOUND.values()))
        self.code = {name: at for at, name in enumerate(names)}
        self.table = numpy.array([[cost(a, b) for b in names] for a in names])
        rows = [[self.code[SOUND[phone.rstrip('012')]] for phone in phones.split()] for phones in known]
        self.length = numpy.array([len(row) for row in rows])
        self.longest = max(self.length)
        self.grid = numpy.array([row + [0] * (self.longest - len(row)) for row in rows])

    def __call__(self, heard):
        row = numpy.repeat(numpy.arange(self.longest + 1)[None] * 1.0, len(self.grid), 0)
        for one in heard:
            new = numpy.empty_like(row)
            new[:, 0] = row[:, 0] + 1
            swapped = row[:, :-1] + self.table[self.code[one]][self.grid]
            for at in range(self.longest):
                new[:, at + 1] = numpy.minimum(numpy.minimum(row[:, at + 1] + 1, new[:, at] + 1), swapped[:, at])
            row = new
        return row[numpy.arange(len(self.grid)), self.length]


def session(file, sha256, threads):
    if hashlib.sha256(pathlib.Path(file).read_bytes()).hexdigest() != sha256:
        raise SystemExit(f'{file} is not the registered one')
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = threads
    return onnxruntime.InferenceSession(str(file), options, providers=['CPUExecutionProvider'])


def after_carrier(sound):
    """What follows the longest pause, or None when there is no clear one."""
    step = RATE // 100
    loud = numpy.array([numpy.abs(sound[at:at + step]).max() for at in range(0, len(sound) - step, step)])
    quiet, longest, end, at = loud < 0.02 * loud.max(), 0, 0, 0
    while at < len(quiet):
        stop = at
        while stop < len(quiet) and quiet[stop]:
            stop += 1
        if stop > at > 20 and stop < len(quiet) - 8 and stop - at > longest:
            longest, end = stop - at, stop
        at = max(stop, at + 1)
    return sound[max(0, end * step - RATE // 33):] if longest >= 6 else None


def main():
    parser = argparse.ArgumentParser()
    for name in ('words', 'voice', 'recogniser', 'output'):
        parser.add_argument(name)
    parser.add_argument('--threads', type=int, default=4)
    args = parser.parse_args()
    voice = session(args.voice, VOICE_SHA256, args.threads)
    ids = json.loads(pathlib.Path(args.voice + '.json').read_text(encoding='utf-8'))['phoneme_id_map']
    recogniser = session(pathlib.Path(args.recogniser, 'model_int8.onnx'), RECOGNISER_SHA256, args.threads)
    tokens = {at: token for token, at in json.loads(pathlib.Path(args.recogniser, 'vocab.json').read_text(encoding='utf-8')).items()}
    folder = pathlib.Path(args.output)
    folder.mkdir(parents=True, exist_ok=True)
    known = sorted({word['phones'] for deck in json.loads(pathlib.Path(args.words).read_text(encoding='utf-8')) for word in deck['words'] if word['phones']})
    distances, log = Distances(known), folder / 'checked.jsonl'
    done = {json.loads(line)['phones'] for line in log.read_text(encoding='utf-8').splitlines()} if log.exists() else set()

    def speak(text, lively, slow, even):
        sequence = [*ids['^'], *ids['_'], *(one for mark in text for one in [*ids[mark], *ids['_']]), *ids['$']]
        return voice.run(None, {'input': numpy.array([sequence], numpy.int64), 'input_lengths': numpy.array([len(sequence)], numpy.int64),
                                'scales': numpy.array([lively, slow, even], numpy.float32)})[0].squeeze()

    def hear(sound):
        size = int(len(sound) * 16000 / RATE)
        slow = numpy.fft.irfft(numpy.fft.rfft(sound)[:size // 2 + 1], size)
        slow = numpy.pad((slow - slow.mean()) / (slow.std() + 1e-7), 4000).astype(numpy.float32)
        out, last = [], 0
        for one in recogniser.run(None, {recogniser.get_inputs()[0].name: slow[None]})[0][0].argmax(-1):
            if one != last and one > 3:
                out += sounds(tokens[int(one)])
            last = one
        return out

    with log.open('a', encoding='utf-8') as report:
        for at, phones in enumerate(known):
            if phones in done:
                continue
            best = None
            for turn, (carried, lively, slow, even) in enumerate(TRIES):
                sound = speak((CARRIERS[turn % 2] if carried else '') + speakable(phones) + '.', lively, slow, even)
                sound = after_carrier(sound) if carried else sound
                if sound is None or len(sound) < RATE // 10:
                    continue
                loud = numpy.flatnonzero(numpy.abs(sound) > 0.01 * numpy.abs(sound).max())
                sound = sound[max(0, loud[0] - RATE // 25):loud[-1] + RATE // 8] / max(0.01, numpy.abs(sound).max()) * 0.85
                heard = hear(sound)
                if not heard:
                    continue
                every = distances(heard)
                score = (int((every < every[at] - 1e-9).sum()), round(float(every[at]), 2))
                if best is None or (score[0] > 0, score[1]) < (best[0][0] > 0, best[0][1]):
                    best = score, sound, heard
                if best[0][0] == 0 and best[0][1] <= LIMIT:
                    break
            kept = best is not None and best[0][0] == 0 and best[0][1] <= LIMIT
            if kept:
                file = folder / (hashlib.sha256(phones.encode()).hexdigest()[:16] + '.mp3')
                part = file.with_suffix('.part')
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '40k', '-f', 'mp3', str(part)],
                               input=(best[1] * 32767).astype('<i2').tobytes(), check=True)
                part.replace(file)
            report.write(json.dumps({'phones': phones, 'kept': kept, **({'better': best[0][0], 'off': best[0][1], 'heard': ' '.join(best[2])} if best else {})}, ensure_ascii=False) + '\n')
            report.flush()
    rows = [json.loads(line) for line in log.read_text(encoding='utf-8').splitlines()]
    print(len(rows), 'pronunciations,', sum(row['kept'] for row in rows), 'with a recording')


if __name__ == '__main__':
    main()
