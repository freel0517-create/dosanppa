"""쿠루토가 쇼츠 최종 합성 (PC에서 실행)
필요: ffmpeg(PATH), python numpy, soundfile
사용: python compose.py --vo D:/shorts-pipeline/kurutoga_vo --sfx D:/shorts-pipeline/kurutoga_sfx --out D:/shorts-pipeline/kurutoga_out
clips.json 의 file/start(초)는 실사 구간에 쓸 공식 영상과 시작 지점.
"""
import argparse, json, os, subprocess, tempfile
import numpy as np, soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 48000

def run(cmd):
    print(' '.join(str(c) for c in cmd)[:300]); subprocess.run(cmd, check=True)

def load48(path, tmp):
    o = os.path.join(tmp, os.path.basename(path) + '.48k.wav')
    if not os.path.exists(o):
        run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), o])
    a, _ = sf.read(o, dtype='float32'); return a

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vo', required=True); ap.add_argument('--sfx', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--clips', default=os.path.join(HERE, 'clips.json'))
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    ev = json.load(open(os.path.join(HERE, 'events.json'), encoding='utf-8'))
    clips = json.load(open(a.clips, encoding='utf-8'))
    tmp = tempfile.mkdtemp()
    total = ev['total']; n = int(total * SR) + SR

    # ---------- 오디오 ----------
    vo = np.zeros(n, np.float32); sfx = np.zeros(n, np.float32)
    for l in ev['lines']:
        x = load48(os.path.join(a.vo, l['id'] + '.wav'), tmp); i = int(l['s'] * SR)
        vo[i:i + len(x)] += x[:n - i]
    for e in ev['sfx']:
        p = os.path.join(a.sfx, e['s'] + '.wav')
        if not os.path.exists(p): continue
        x = load48(p, tmp)
        if e.get('cut'):
            k = int(e['cut'] * SR); x = x[:k].copy(); f = min(len(x), int(.08 * SR)); x[-f:] *= np.linspace(1, 0, f)
        x = x * (10 ** (e['g'] / 20)); i = max(0, int(e['t'] * SR))
        sfx[i:i + len(x)] += x[:n - i]
    # 덕킹: 나레이션 나오는 동안 효과음 -5dB
    env = np.convolve(np.abs(vo), np.ones(2400) / 2400, mode='same') > 0.01
    env = np.convolve(env.astype(np.float32), np.ones(4800) / 4800, mode='same')
    sfx *= (1 - 0.44 * env)
    for name, mix in [('mix', vo + sfx), ('vo_only', vo)]:
        mix = mix / max(1e-6, np.abs(mix).max()) * 0.95
        sf.write(os.path.join(tmp, name + '.wav'), mix[:int(total * SR)], SR)

    # ---------- 비디오 ----------
    inputs = ['-i', os.path.join(HERE, 'main_1080.mp4')]; fc = []; last = '0:v'; idx = 1
    for c in ev['clips']:
        cfg = clips[c['slot']]; d = c['e'] - c['s']
        inputs += ['-ss', str(cfg['start']), '-t', f'{d:.3f}', '-i', cfg['file'],
                   '-i', os.path.join(HERE, f"ovl_{c['slot']}.mov")]
        v, o = idx, idx + 1; idx += 2; s = c['slot']
        fc += [f"[{v}:v]fps=30,split[{s}a][{s}b]",
               f"[{s}a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=28:2,eq=brightness=-0.12[{s}bg]",
               f"[{s}b]scale=1080:-2,setsar=1[{s}fg]",
               f"[{s}bg][{s}fg]overlay=0:(H-h)/2-100[{s}c]",
               f"[{s}c][{o}:v]overlay=0:0,setpts=PTS-STARTPTS+{c['s']}/TB[{s}x]",
               f"[{last}][{s}x]overlay=0:0:enable='between(t,{c['s']},{c['e']})':eof_action=pass[{s}o]"]
        last = f'{s}o'
    for name in ['mix', 'vo_only']:
        out = os.path.join(a.out, 'kurutoga_final.mp4' if name == 'mix' else 'kurutoga_no_sfx.mp4')
        run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-i', os.path.join(tmp, name + '.wav'),
             '-filter_complex', ';'.join(fc) + f';[{idx}:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]',
             '-map', f'[{last}]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
             '-c:a', 'aac', '-b:a', '192k', '-t', f'{total:.3f}', '-movflags', '+faststart', out])
        print('->', out)

if __name__ == '__main__':
    main()
