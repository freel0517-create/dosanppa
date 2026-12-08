import numpy as np, soundfile as sf
SR=44100
rng=np.random.default_rng(3)
def note(m): return 440*2**((m-69)/12)
def env(n,a=0.005,d=0.3,sus=0.0):
    t=np.arange(n)/SR; return np.minimum(t/a,1)*(sus+(1-sus)*np.exp(-t/d))
def lp(x,k): return np.convolve(x,np.ones(k)/k,'same')
class Track:
    def __init__(s,bpm,bars): s.beat=60/bpm; s.L=int(SR*s.beat*4*bars); s.o=np.zeros((s.L,2))
    def add(s,sig,t,pan=0,g=1):
        i=int(t*SR); j=(np.arange(len(sig))+i)%s.L
        s.o[j,0]+=sig*g*(1-max(pan,0)); s.o[j,1]+=sig*g*(1+min(pan,0))
    def save(s,path,pump=0):
        o=s.o
        if pump: t=(np.arange(s.L)/SR)%s.beat; o=o*(1-pump*np.exp(-t*10))[:,None]
        o=o/np.abs(o).max()*0.89; sf.write(path,o,SR)
def epiano(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR
    s=np.sin(2*np.pi*f*t+0.8*np.exp(-t*3)*np.sin(2*np.pi*f*t))*(1+0.15*np.sin(2*np.pi*4.5*t))
    return s*env(n,0.004,1.2,0.15)*np.minimum(1,(n/SR-t)*8)
def pad(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR
    s=sum(np.sin(2*np.pi*f*d*t+rng.random()*6) for d in (0.995,1.0,1.006))
    a=np.minimum(t/0.8,1)*np.minimum(1,(dur-t)/0.8); return s*a/3
def softkick():
    n=int(.3*SR); t=np.arange(n)/SR; f=45+60*np.exp(-t*25)
    return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*10)
def snare_soft():
    n=int(.25*SR); x=lp(rng.standard_normal(n),8); return x*np.exp(-np.arange(n)/SR*18)
def hat(dec=80):
    n=int(.06*SR); x=rng.standard_normal(n); x=x-lp(x,3); return x*np.exp(-np.arange(n)/SR*dec)
def koto(f,dur=1.2):
    n=int(dur*SR); t=np.arange(n)/SR
    s=sum((1/h**1.6)*np.sin(2*np.pi*f*h*1.002**h*t)*np.exp(-t*(2+h*1.8)) for h in range(1,8))
    return s*env(n,0.001,0.6)
def bassS(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR; return np.sin(2*np.pi*f*t)*env(n,0.01,dur*.8,0.3)

# A. 로파이 (82 BPM, Fmaj7-Em7-Dm7-Cmaj7, 스윙 비트, 바이닐 노이즈)
A=Track(82,8); b=A.beat
ch=[[53,57,60,64],[52,55,59,62],[50,53,57,60],[48,52,55,59]]
for bar in range(8):
    t0=bar*4*b; c=ch[bar%4]
    for k,m in enumerate(c): A.add(epiano(note(m+12),b*3.8),t0+k*0.02,pan=(k-1.5)*.15,g=.13)
    A.add(epiano(note(c[2]+12),b*1.5),t0+2.5*b,g=.07)
    A.add(bassS(note(c[0]-12),b*1.8),t0,g=.35); A.add(bassS(note(c[0]-12),b*1.2),t0+2.5*b,g=.28)
    A.add(softkick(),t0,g=.45); A.add(softkick(),t0+2.66*b,g=.3)
    A.add(snare_soft(),t0+b,g=.18); A.add(snare_soft(),t0+3*b,g=.18)
    for k in range(4):
        A.add(hat(60),t0+k*b,g=.05); A.add(hat(90),t0+k*b+b*0.66,g=.035)   # swing
vin=lp(rng.standard_normal(A.L),20)*0.012; crack=(rng.random(A.L)>0.9996)*rng.standard_normal(A.L)*0.15
A.o+= (vin+crack)[:,None]
A.save('/home/claude/bgm/A_lofi_82bpm.wav',pump=0.12)

# B. 다큐 긴장감 → 빌드 (100 BPM, Am 패드 + 16분 펄스 + 시계 틱)
B=Track(100,8); b=B.beat
roots=[45,45,41,43, 45,45,41,43]
for bar in range(8):
    t0=bar*4*b; r=roots[bar]
    B.add(pad(note(r+12),b*4)+pad(note(r+19),b*4)*.6+pad(note(r+24),b*4)*.4,t0,g=.09)
    B.add(bassS(note(r-12),b*4),t0,g=.25)
    for k in range(16):
        f=note(r+24+(7 if k%4==2 else 0)); n=int(.12*SR); tt=np.arange(n)/SR
        sig=np.sign(np.sin(2*np.pi*f*tt))*np.exp(-tt*30); sig=lp(sig,6)
        B.add(sig,t0+k*b/4,pan=(.3 if k%2 else -.3),g=.05+.03*(bar>=4))
    for k in range(4): B.add(hat(120),t0+k*b,g=.08)   # tick
    if bar>=4:
        for k in range(4): B.add(softkick(),t0+k*b,g=.4)
        B.add(snare_soft(),t0+b,g=.15); B.add(snare_soft(),t0+3*b,g=.15)
B.save('/home/claude/bgm/B_docu_100bpm.wav',pump=0.1)

# C. 일본풍 잔잔 (90 BPM, 미야코부시 느낌 아닌 밝은 요나누키 장음계 + 코토 + 부드러운 비트)
C=Track(90,8); b=C.beat
scale=[62,64,66,69,71,74,76,78,81]   # D 요나누키(펜타)
mel=[4,3,2,3, 5,4,3,1, 2,3,4,6, 5,3,2,0]
chordroots=[50,47,43,45]
for bar in range(8):
    t0=bar*4*b
    C.add(pad(note(chordroots[bar%4]+12),b*4)*.8+pad(note(chordroots[bar%4]+19),b*4)*.5,t0,g=.07)
    C.add(bassS(note(chordroots[bar%4]-12),b*3.5),t0,g=.28)
    for k in range(4):
        m=scale[mel[(bar*2+k//2)%16]] if k%2==0 else scale[max(0,mel[(bar*2+k//2)%16]-1)]
        C.add(koto(note(m)),t0+k*b,pan=(-.25 if k%2 else .25),g=.16)
        C.add(hat(70),t0+k*b+b/2,g=.04)
    C.add(softkick(),t0,g=.35); C.add(softkick(),t0+2*b,g=.25); C.add(snare_soft(),t0+3*b,g=.1)
C.save('/home/claude/bgm/C_japan_90bpm.wav',pump=0.08)
