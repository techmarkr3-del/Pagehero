"""Original upbeat electronic track + UI sounds for the explainer. Synthesised here, so nothing to license.
Usage: python3 video/music.py <outDir>"""
import numpy as np, wave, sys
SR=44100; D=45.5; N=int(SR*D); BPM=118; B=60/BPM; BAR=4*B; DROP=8.70; T0=DROP-4*BAR; rng=np.random.default_rng(11)
f=lambda m:440*2**((m-69)/12); tt=lambda d:np.arange(int(d*SR))/SR
Z=lambda:np.zeros((N+SR*4,2)); pump,dry,fx=Z(),Z(),Z()
def put(b,t,x,g=1,pan=0):
    i=int(round(t*SR))
    if i<0: x=x[-i:]; i=0
    x=x[:len(b)-i]; b[i:i+len(x),0]+=x*g*np.cos((pan+1)*np.pi/4)*1.41; b[i:i+len(x),1]+=x*g*np.sin((pan+1)*np.pi/4)*1.41
def filt(x,lo=0,hi=20000,o=4):
    X=np.fft.rfft(x); F=np.fft.rfftfreq(len(x),1/SR)+1e-6; H=1/np.sqrt(1+(F/hi)**(2*o)); 
    if lo: H=H/np.sqrt(1+(lo/F)**(2*o))
    return np.fft.irfft(X*H,len(x))
def saw(h,t,n=18): return sum(np.sin(2*np.pi*h*k*t+k*.7)/k for k in range(1,n) if h*k<14000)
def stab(ms,d,cut,att=.006,dec=5):   # warm detuned chord
    t=tt(d+.25); x=sum(saw(f(m)*(1+e),t) for m in ms for e in(-.004,0,.0045))/len(ms)
    return filt(x,150,cut,2)*np.minimum(1,t/att)*np.exp(-t*dec)*np.clip((d+.25-t)/.2,0,1)
def pluck(m,d=.7,br=1):
    t=tt(d); h=f(m); return (np.sin(2*np.pi*h*t+1.6*br*np.exp(-t*22)*np.sin(2*np.pi*h*2*t))*np.exp(-t*6.5)+.12*np.sin(2*np.pi*h*4*t)*np.exp(-t*20))*np.minimum(1,t/.003)
def bell(m,d=1.6):
    t=tt(d); h=f(m); return sum(a*np.sin(2*np.pi*h*r*t)*np.exp(-t*k) for r,a,k in((1,1,3.2),(2.0,.35,5),(3.01,.16,9)))*np.minimum(1,t/.003)
def sub(m,d):
    t=tt(d); x=np.sin(2*np.pi*f(m)*t); return np.tanh(1.5*x+.22*np.sin(4*np.pi*f(m)*t))*np.minimum(1,t/.008)*np.clip((d-t)/.04,0,1)
def kick():
    t=tt(.34); return np.tanh(1.7*np.sin(2*np.pi*(46*t+6.2*(1-np.exp(-t*38)))))*np.exp(-t*9)+.12*filt(rng.standard_normal(len(t)),2500)*np.exp(-t*220)
def clap():
    t=tt(.3); x=filt(rng.standard_normal(len(t)),900,7500,2); return x*(sum(np.where(t>=o,np.exp(-(t-o)*170),0) for o in(0,.011,.022))+.6*np.where(t>=.03,np.exp(-(t-.03)*20),0))
def hat(d=.05,k=75): t=tt(d); return filt(rng.standard_normal(len(t)),7500)*np.exp(-t*k)
def riser(d):
    t=tt(d); x=rng.standard_normal(len(t)); k=t/d; return (filt(x,500,2200)*(1-k)+filt(x,2600,11000)*k)*k**2.2
def boom():
    t=tt(1.8); return np.sin(2*np.pi*(38*t+4*(1-np.exp(-t*12))))*np.exp(-t*2.6)+.16*filt(rng.standard_normal(len(t)),300,5000,1)*np.exp(-t*3.6)
CH=[(41,[60,64,67,69]),(45,[60,64,67,71]),(48,[59,64,67,71]),(43,[59,62,66,69])]   # Fmaj9  Am9  Cmaj7  Gmaj9
HOOK=[(0,76),(1.5,79),(2,83),(3,81),(4.5,79),(5,76),(6.5,74),(7,71)]
K,CL=kick(),clap(); kicks=[]
def drum(t): kicks.append(t); put(dry,t,K,.62)
for b in range(-1,20):
    t0=T0+b*BAR; root,ch=CH[b%4]; last=b in(11,15,19)
    if b<4:   # intro: filtered chords and plucks that open up
        o=max(0,b)/3
        for i in range(8): put(pump,t0+i*B/2,stab(ch,.2,500+1500*o,dec=9),.10+.05*o)
        for i in range(16):
            if i%4 in(0,3) or(b>1 and i%2==0): put(pump,t0+i*B/4,pluck(ch[(i*3)%4]+12,.4),.085,(-.5,.5)[i%2])
        put(dry,t0,sub(root-12,BAR*.9),.10+.05*o)
        if b>=1:
            for i in range(4): put(dry,t0+(i+.5)*B,hat(),.10,.3)
        if b in(1,2):
            for i in(0,2): drum(t0+i*B)
        if b==3:
            for i in range(4): put(dry,t0+(2+i/2)*B,CL,.10+i*.035)
        continue
    for i in range(4):
        if not(last and i==3): drum(t0+i*B)
    for i in(1,3): put(dry,t0+i*B,CL,.36)
    for i in range(16): put(dry,t0+i*B/4+(.012 if i%2 else 0),hat(.12,26) if i%4==2 else hat(),(.30 if i%4==2 else .10),(.35,-.35)[i%2])
    for i,d in((0,.7),(.75,.7),(1.5,.45),(2,.7),(2.75,.45),(3.5,.45)): put(pump,t0+i*B,sub(root-12 if root>42 else root,d*B),.34)
    for i in(0,.75,1.5,2.5,3.25): put(pump,t0+i*B,stab([m+(12 if j==0 else 0) for j,m in enumerate(ch)],.24,2600+500*(b%4),dec=6),.24)
    for i in range(16):
        if (i*5)%8<5: put(pump,t0+i*B/4,pluck(ch[(i*3)%4]+12,.45,.7),.07,.55*np.sin(i*1.7))
    if b%4>=2 and b>=6:
        for p,m in HOOK:
            if (b%2==0)==(p<4): put(pump,t0+(p%4)*B,bell(m),.12,.15)
    if last:
        for i in range(4): put(dry,t0+(3+i/4)*B,CL,.09+i*.05)
END=DROP+16*BAR
put(dry,DROP-1.9,riser(1.9),.30); put(dry,DROP,boom(),.62); put(dry,DROP+8*BAR-1,riser(1),.13); put(dry,DROP+12*BAR-1.4,riser(1.4),.16); put(dry,END-1.4,riser(1.4),.2)
put(dry,END,boom(),.55); put(dry,END,K,.6); t=tt(4.2); pad=sum(saw(f(m)*(1+e),t,9) for m in(48,55,60,64,67,71,74) for e in(-.003,.003))/7
put(dry,END,filt(pad,120,1700,2)*np.exp(-t*.42),.62)
for i,m in enumerate((72,76,79,83,86,88,91)): put(dry,END+i*B/4,bell(m,3),.26,-.5+i*.16)
# sidechain pump
env=np.ones(len(pump)); s=tt(B*.85); duck=1-.68*np.exp(-s*9.5)
for k in kicks:
    i=int(k*SR)
    if i>=0: env[i:i+len(duck)]=np.minimum(env[i:i+len(duck)],duck[:len(env)-i])
def verb(x,w,d=1.7):
    ir=rng.standard_normal((int(d*SR),2))*np.exp(-tt(d)*4)[:,None]; L=1<<int(np.ceil(np.log2(len(x)+len(ir)))); return x+w*np.stack([np.fft.irfft(np.fft.rfft(filt(x[:,c],250),L)*np.fft.rfft(filt(ir[:,c],300,6500,2),L),L)[:len(x)] for c in(0,1)],1)
mus=verb(pump*env[:,None],.012)+verb(dry,.0035)
# UI sounds, placed in voice time (+0.5 s)
def blip(v,m,g,pan=0): put(fx,v+.5,pluck(m,.3,1.4),g,pan)
def click(v): put(fx,v+.5,filt(rng.standard_normal(900),1800,9000)*np.exp(-np.arange(900)/110),.32); put(fx,v+.515,pluck(91,.12),.10)
def whoosh(v,g=.17,d=.55,pan=0):
    t=tt(d); x=rng.standard_normal(len(t)); e=np.sin(np.pi*(t/d)**.8)**2; put(fx,v+.5-d*.45,(filt(x,350,1600,2)+.5*filt(x,1500,6000,2)*(t/d))*e,g,pan)
for i,v in enumerate((.98,1.3,1.62)): blip(v,76+i*3,.16,(-.4,.4,0)[i])
for i in range(12): blip(2.3+i*.075,67+(i*5)%12,.07,(-.6,.6)[i%2])
for v in(4.15,5.1,6.4,7.95,9.25,11.4,13.5,14.75,17.7,19.6,21.5,24.35,26.75,28.95,30.95,33.45,35.4,36.55,37.9,39.3): whoosh(v)
for i in range(14): blip(5.15+i*.075,84-(i%4)*3,.09,(-.5,.5)[i%2])
for i in range(9): blip(12.4+i*.13,[72,74,76,79,81,84,86,88,91][i],.12,.2)
for i in range(9): blip(14.8+i*.045,72+i*2,.07,(i-4)/6)
for v in(16.98,20.0,21.0,22.0,23.0): click(v)
for i in range(5): blip(17.05+i*.06,[72,76,79,84,88][i],.12,(i-2)/3)
for v,L in((24.77,40),(25.35,47),(25.91,44)):
    for i in range(0,14): put(fx,v+.5+i*.035,filt(rng.standard_normal(500),2500,9000)*np.exp(-np.arange(500)/50),.06)
for i,v in enumerate((25.25,25.8,26.36)): blip(v,[76,79,84][i],.13)
for i in range(3): click(29.97+i*.16); blip(30.02+i*.16,84+i*3,.12)
for i in range(22): blip(31.42+i*.06,72+i,.06,(-.4,.4)[i%2])
for i,m in enumerate((79,84,88,91,96)): put(fx,32.96+.5+i*.045,bell(m,1.2),.13,(i-2)/3)
fx=verb(fx,.006)
fade=np.clip((D-np.arange(N)/SR)/1.5,0,1)[:,None]
mus=mus[:N]; mus=np.tanh(mus/np.percentile(np.abs(mus),99.7)*.95)*fade; fx=fx[:N]/np.abs(fx).max()
for n,x in(('music',mus*.85),('fx',fx*.7)):
    w=wave.open(f'{sys.argv[1]}/{n}.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
