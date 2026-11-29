"""Offline-only narration build. Never runs in Next.js or Vercel.

Requires kokoro-onnx==0.6.1, soundfile==0.14.0 and FFmpeg.
Model and voices are supplied as local arguments, not shipped to browsers.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro

ort.disable_telemetry_events()

ROOT = Path(__file__).resolve().parents[1]
REPLACEMENTS = {
    'Suppose P(A)=0.6, P(B)=0.5, and P(A and B)=0.2.':
        'Suppose the chance of A is point six, the chance of B is point five, and the chance of both is point two.',
    'The only way to get no heads is TTT, with chance one eighth.':
        'The only way to get no heads is three tails in a row, with a chance of one eighth.',
    'Let X be uniform between zero and one, and set Y=2X.':
        'Let X be uniform between zero and one. Set Y equal to two times X.',
    'The MGF of X is the expectation of exp(tX).':
        'The moment generating function of X is the expected value of e raised to t times X.',
    'The likelihood is proportional to p to the seventh times (1-p) cubed.':
        'The likelihood is proportional to p to the seventh, times one minus p, cubed.',
    'Start with a Beta(2,2) prior for a coin’s head probability.':
        'Start with a beta prior, with parameters two and two, for the probability that a coin lands on heads.',
    'The posterior is Beta(5,3); its mean, and next-head probability, is five eighths.':
        'The posterior is beta, with parameters five and three. Its mean, and the probability of heads on the next toss, is five eighths.',
    'The best linear predictor uses slope Cov(X,Y) divided by Var(X), if Var(X)>0.':
        'The best linear predictor uses the covariance of X and Y, divided by the variance of X. The variance of X must be positive.',
    'Equivalently, slope is correlation times SD(Y) divided by SD(X).':
        'Equivalently, the slope is correlation times the standard deviation of Y, divided by the standard deviation of X.',
    'Arrange predictors into a vector X with covariance matrix Σ.':
        'Arrange the predictors into a vector X, with covariance matrix sigma.',
    'When Σ is invertible, the best linear slope vector solves Σβ=Cov(X,Y).':
        'When sigma is invertible, the best linear slope vector solves this equation: sigma times beta equals the covariance of X and Y.',
}

def spoken(text):
    text = REPLACEMENTS.get(text, text)
    for old, new in [('MCMC', 'Markov chain Monte Carlo'), ('MGFs', 'moment generating functions'), ('MGF', 'moment generating function'), ('MLE', 'maximum likelihood estimate'), ('population SD', 'population standard deviation'), ('p=0.7', 'p equal to point seven'), ('0.3', 'point three')]:
        text = text.replace(old, new)
    return text.replace('’', "'").replace('−', ' minus ')

def trim(samples, rate):
    # Keep a little room around each complete idea; never split words.
    voiced = np.flatnonzero(np.abs(samples) > .008)
    if not len(voiced):
        raise ValueError('The model produced silent audio')
    margin = int(rate * .06)
    return samples[max(0, voiced[0]-margin):min(len(samples), voiced[-1]+margin)]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', required=True)
    parser.add_argument('--voices', required=True)
    parser.add_argument('--voice', default='af_heart')
    parser.add_argument('--speed', type=float, default=.90)
    parser.add_argument('--limit', type=int)
    args = parser.parse_args()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(args.model, sess_options=options, providers=['CPUExecutionProvider'])
    kokoro = Kokoro.from_session(session, args.voices)
    chapters = json.loads((ROOT/'scripts/curriculum-source.json').read_text())['chapters']
    manifest = {}
    target = ROOT/'public/narration'
    target.mkdir(parents=True, exist_ok=True)
    for chapter in chapters[:args.limit]:
        lesson_id = f"data140-ch{chapter['chapter']:02d}"
        texts = [spoken(chapter['hook'])+' '+spoken(chapter['frames'][0]), *map(spoken, chapter['frames'][1:])]
        audio, segments, offset = [], [], 0
        for index, text in enumerate(texts):
            samples, rate = kokoro.create(text, voice=args.voice, speed=args.speed, lang='en-us')
            samples = trim(samples, rate)
            if index < len(texts)-1:
                samples = np.concatenate([samples, np.zeros(int(rate*.18), dtype=np.float32)])
            segments.append({'start':round(offset/rate, 5), 'end':round((offset+len(samples))/rate, 5)})
            audio.append(samples)
            offset += len(samples)
        fingerprint = hashlib.sha256(json.dumps([texts, args.voice, args.speed], ensure_ascii=False).encode()).hexdigest()[:10]
        filename = f'{lesson_id}-{fingerprint}.mp3'
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp)/'speech.wav'
            sf.write(wav, np.concatenate(audio), rate)
            subprocess.run(['ffmpeg','-y','-hide_banner','-loglevel','error','-i',str(wav),'-af','loudnorm=I=-18:TP=-2:LRA=7','-ar','24000','-ac','1','-codec:a','libmp3lame','-b:a','96k','-metadata','comment=AI-generated narration using Kokoro-82M',str(target/filename)],check=True)
        duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(target/filename)]))
        manifest[lesson_id] = {'src':'/narration/'+filename,'duration':duration,'segments':segments,'source':{'hook':chapter['hook'],'transcript':chapter['frames']},'spoken':texts}
        print(f'{lesson_id}: {duration:.1f}s — {filename}', flush=True)
    (ROOT/'src/lib/narration-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')

if __name__ == '__main__':
    main()
