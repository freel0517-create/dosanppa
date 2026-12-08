import numpy as np, wave, sys
SR=44100; DUR=36.0; N=int(SR*DUR)
rng=np.random.default_rng(1)
def midi(m): return 440*2**((m-69)/12)
def env(n,a,d):
    t=np.arange(n)/SR; e=np.minimum(1,t/max(a,1e-4))*np.exp(-t/d); return e
def piano(f,dur,v=1):
    n=int(dur*SR); t=np.arange(n)/SR; s=np.zeros(n)
    for h,a in [(1,1),(2,.5),(3,.25),(4,.12),(5,.06)]:
        s+=a*np.sin(2*np.pi*f*h*t*(1+.0004*h*h))*np.exp(-t*(1.2+h*0.9))
    return v*s*np.minimum(1,t/.004)
def bell(f,dur,v=1):
    n=int(dur*SR); t=np.arange(n)/SR
    s=np.sin(2*np.pi*f*t)+.4*np.sin(2*np.pi*f*2.76*t)*np.exp(-t*3)+.2*np.sin(2*np.pi*f*5.4*t)*np.exp(-t*6)
    return v*s*np.exp(-t*1.5)*np.minimum(1,t/.002)
def string(f,dur,v=1,att=.6):
    n=int(dur*SR); t=np.arange(n)/SR; s=np.zeros(n)
    for d in (-0.004,0,0.005):
        ph=2*np.pi*f*(1+d)*t+0.6*np.sin(2*np.pi*5.2*t)*0.003*f/5.2
        for h in range(1,7): s+=np.sin(h*ph)/h**1.4
    e=np.minimum(1,t/att)*np.minimum(1,(dur-t)/.5).clip(0,1)
    return v*s*e/3
def pluck(f,dur,v=1):
    n=int(dur*SR); t=np.arange(n)/SR; s=np.zeros(n)
    for h in range(1,6): s+=np.sin(2*np.pi*f*h*t)/h**2*np.exp(-t*(6+h*3))
    return v*s
def kick(v=1):
    n=int(.4*SR); t=np.arange(n)/SR; f=45+80*np.exp(-t*30)
    return v*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*9)
def add(buf,x,t0):
    i=int(t0*SR); j=min(N,i+len(x));
    if i<N: buf[i:j]+=x[:j-i]
def lp(x,a): # one-pole
    y=np.empty_like(x); s=0.
    from itertools import accumulate
    # vectorised via cumulative filtering approx using fft
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); X/= (1+1j*f/a); return np.fft.irfft(X,len(x))
def reverb(x,sec=2.2,mix=.3):
    n=int(sec*SR); ir=rng.standard_normal(n)*np.exp(-np.arange(n)/SR*3/sec*2.3)
    ir=lp(ir,3500); L=len(x)+n; F=1<<int(np.ceil(np.log2(L)))
    y=np.fft.irfft(np.fft.rfft(x,F)*np.fft.rfft(ir,F),F)[:len(x)]
    y/=np.max(np.abs(y))+1e-9; return x*(1-mix)+y*mix*np.max(np.abs(x))
LIFT=26.0
def finish(name,mel,pad,perc=None):
    mix=reverb(mel,2.4,.35)+reverb(pad,3.0,.4)
    if perc is not None: mix+=perc
    t=np.arange(N)/SR
    mix*=np.minimum(1,t/1.0)*np.clip((DUR-t)/2.0,0,1)
    mix=np.tanh(mix/np.max(np.abs(mix))*1.2)*0.85
    st=np.stack([mix,np.roll(mix,int(.011*SR))*0.98],1)
    with wave.open(name,'wb') as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((st*32767).astype('<i2').tobytes())
# ---------- 1. 피아노 인스파이어링 (Am F C G -> 26초부터 C G Am F 밝게)
bpm=92; b=60/bpm; bar=4*b
prog_dark=[(57,[0,3,7]),(53,[0,4,7]),(48,[0,4,7]),(55,[0,4,7])]
prog_lift=[(48,[0,4,7]),(55,[0,4,7]),(57,[0,3,7]),(53,[0,4,7])]
mel=np.zeros(N); pad=np.zeros(N); perc=np.zeros(N)
t0=0; k=0
while t0<DUR-1:
    lift=t0>=LIFT-0.01
    root,ch=(prog_lift if lift else prog_dark)[k%4]
    notes=[root+12+c for c in ch]+[root+24]
    for i in range(8):
        n=notes[[0,1,2,3,2,1,2,3][i]]
        add(mel,piano(midi(n),1.6,.35+(.1 if lift else 0)+.15*min(1,t0/LIFT)),t0+i*b/2)
    add(pad,string(midi(root),bar+.6,.25+.35*min(1,t0/LIFT)+(.3 if lift else 0)),t0)
    add(pad,string(midi(root+12+ch[1]),bar+.6,.12+(.25 if lift else 0)),t0)
    if lift:
        for i in range(4): add(perc,kick(.5),t0+i*b)
        for i,m in enumerate([76,74,72,74]): add(mel,bell(midi(m),2,.25),t0+i*b)
    elif t0>=LIFT-bar: # 직전 마디 빌드업
        for i in range(8): add(perc,kick(.12+.04*i),t0+i*b/2)
    t0+=bar;k+=1
finish('/home/claude/bgm3/후보1_피아노_인스파이어링.wav',mel,pad,perc)
# ---------- 2. 시네마틱 펄스 (스트링 8분음 오스티나토, 긴장 → 탄생에서 확 열림)
bpm=100; b=60/bpm; bar=4*b
mel=np.zeros(N); pad=np.zeros(N); perc=np.zeros(N)
roots_d=[45,45,41,43]; roots_l=[48,43,45,41]
t0=0;k=0
while t0<DUR-1:
    lift=t0>=LIFT-0.01
    r=(roots_l if lift else roots_d)[k%4]
    for i in range(8):
        v=.25+.25*min(1,t0/LIFT)
        add(mel,pluck(midi(r+12),.5,v),t0+i*b/2)
        if i%2: add(mel,pluck(midi(r+19),.4,v*.6),t0+i*b/2)
    add(pad,string(midi(r-12),bar+.4,.35+(.3 if lift else 0),att=1.2),t0)
    if lift:
        add(pad,string(midi(r+24+4 if r!=45 else r+24+3),bar+.4,.22,att=.3),t0)
        add(pad,string(midi(r+19),bar+.4,.18,att=.3),t0)
        for i in range(4): add(perc,kick(.6 if i%2==0 else .35),t0+i*b)
    else:
        if k%2==1: add(perc,kick(.25),t0)
    t0+=bar;k+=1
finish('/home/claude/bgm3/후보2_시네마틱_펄스.wav',mel,pad,perc)
# ---------- 3. 잔잔 일본풍 (첼레스타/뮤직박스 + 따뜻한 패드, 탄생에서 멜로디 등장)
bpm=84; b=60/bpm; bar=4*b
mel=np.zeros(N); pad=np.zeros(N)
prog=[(50,[0,5,7]),(52,[0,3,7]),(45,[0,5,7]),(48,[0,4,7])]
melody=[74,76,79,81,79,76,74,72]
t0=0;k=0
while t0<DUR-1:
    lift=t0>=LIFT-0.01
    r,ch=prog[k%4]
    for i,c in enumerate(ch+[12]):
        add(mel,bell(midi(r+24+c),1.8,.22),t0+i*b)
    add(pad,string(midi(r),bar+.8,.3+.2*min(1,t0/LIFT),att=1.5),t0)
    add(pad,string(midi(r+12+ch[1]),bar+.8,.15,att=1.5),t0)
    if lift:
        for i in range(4): add(mel,piano(midi(melody[(k*4+i)%8]),2,.45),t0+i*b+b/2)
        add(pad,string(midi(r+12),bar+.8,.35,att=.4),t0)
    t0+=bar;k+=1
finish('/home/claude/bgm3/후보3_잔잔_일본풍.wav',mel,pad)
print('done')
