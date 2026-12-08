import numpy as np, soundfile as sf
SR=44100; BPM=118; beat=60/BPM; bars=8; L=int(SR*beat*4*bars)
out=np.zeros((L,2))
rng=np.random.default_rng(7)
def add(sig,t,pan=0.0,g=1.0):
    i=int(t*SR); 
    for k,(a) in enumerate([1-max(pan,0),1+min(pan,0)]):
        n=len(sig); j=np.arange(n)+i
        out[j%L,k]+=sig*a*g   # wrap = seamless loop
def env(n,a=0.005,d=0.3):
    t=np.arange(n)/SR; e=np.minimum(t/a,1)*np.exp(-t/d); return e
def note(m): return 440*2**((m-69)/12)
def pluck(f,dur=0.5,bright=1.0):
    n=int(dur*SR); t=np.arange(n)/SR
    s=sum((1/h**1.3)*np.sin(2*np.pi*f*h*t)*np.exp(-t*(3+h*2.5/bright)) for h in range(1,7))
    s+=0.5*np.sin(2*np.pi*f*1.003*t)*np.exp(-t*4)
    return s*env(n,0.002,0.25)
def bell(f,dur=0.8):
    n=int(dur*SR); t=np.arange(n)/SR
    return (np.sin(2*np.pi*f*t+1.5*np.sin(2*np.pi*f*3.5*t)*np.exp(-t*6)))*env(n,0.002,0.35)
def kick():
    n=int(0.35*SR); t=np.arange(n)/SR; f=50+90*np.exp(-t*30)
    return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*9)
def clap():
    n=int(0.2*SR); x=rng.standard_normal(n); 
    x=np.convolve(x,np.ones(6)/6,'same')-np.convolve(x,np.ones(40)/40,'same')
    e=np.exp(-np.arange(n)/SR*25); return x*e
def hat(open_=False):
    n=int((0.12 if open_ else 0.04)*SR); x=rng.standard_normal(n); x=x-np.convolve(x,np.ones(4)/4,'same')
    return x*np.exp(-np.arange(n)/SR*(25 if open_ else 90))
def bass(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR
    s=np.sin(2*np.pi*f*t)+0.3*np.sin(2*np.pi*2*f*t); return s*env(n,0.004,dur*0.7)
# C G Am F  (MIDI)
prog=[[60,64,67,72],[55,59,62,67],[57,60,64,69],[53,57,60,65]]
roots=[36,43,45,41]
mel=[76,74,72,74, 79,77,76,74, 72,74,76,79, 77,76,74,72]  # 2 notes per bar-ish
for b in range(bars):
    t0=b*4*beat; ch=prog[b%4]
    # arp 8ths
    pat=[0,1,2,3,2,1,2,3]
    for k in range(8):
        add(pluck(note(ch[pat[k]]+12),0.45),t0+k*beat/2,pan=(-.35 if k%2 else .35),g=.16)
    # bass: root on 1, offbeat octave
    for k in range(4):
        add(bass(note(roots[b%4]+(12 if k%2 else 0)),beat*0.9),t0+k*beat+(beat/2 if k%2 else 0),g=.32)
    # drums
    for k in range(4):
        add(kick(),t0+k*beat,g=.55)
        if k%2: add(clap(),t0+k*beat,g=.25)
        add(hat(),t0+k*beat+beat/2,pan=.2,g=.12)
        add(hat(),t0+k*beat+beat*0.75,pan=-.2,g=.06)
    if b%2==1: add(hat(True),t0+3.5*beat,g=.1)
    # melody bells in bars 4-7
    if b>=4:
        for k in range(2):
            m=mel[((b-4)*4+k*2)%16]
            add(bell(note(m)),t0+k*2*beat,g=.12); add(bell(note(mel[((b-4)*4+k*2+1)%16])),t0+k*2*beat+beat*1.5,g=.09)
# sidechain pump on everything except kick (approx: duck on beats)
t=(np.arange(L)/SR)%beat
pump=1-0.35*np.exp(-t*14)
out*=pump[:,None]
out/=np.abs(out).max()/0.89
sf.write('/home/claude/bgm/shopping_loop_118bpm.wav',out,SR)
print(L/SR)
