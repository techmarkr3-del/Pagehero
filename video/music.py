"""Original background track + soft UI sounds for the explainer. No samples, so nothing to license.
Usage: python3 video/music.py <outDir>"""
import numpy as np, wave, sys
SR=44100; D=45.5; N=int(SR*D); BAR=41.2/19; B=BAR/4; rng=np.random.default_rng(7)
f=lambda m:440*2**((m-69)/12)
mus=np.zeros((N+SR*3,2)); fx=np.zeros_like(mus)
def put(b,t,x,g=1,pan=0):
    i=int(t*SR)
    if i<0 or i>=len(b): return
    x=x[:len(b)-i]; b[i:i+len(x),0]+=x*g*np.sqrt((1-pan)/2)*1.41; b[i:i+len(x),1]+=x*g*np.sqrt((1+pan)/2)*1.41
def lp(x,c):
    X=np.fft.rfft(x); F=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(X/(1+(F/c)**4),len(x))
def pluck(m,d=1.3):   # warm marimba / kalimba
    t=np.arange(int(d*SR))/SR; h=f(m)
    return (np.sin(2*np.pi*h*t)*np.exp(-t*4)+.28*np.sin(2*np.pi*h*3.01*t)*np.exp(-t*13)+.1*np.sin(2*np.pi*h*6.2*t)*np.exp(-t*30))*np.minimum(1,t/.004)
def pad(ms,d):
    t=np.arange(int((d+.8)*SR))/SR; x=sum(np.sin(2*np.pi*f(m)*k*t*(1+e)+m)/k**1.7 for m in ms for k in(1,2,3) for e in(-.0015,.0015))
    return lp(x,1500)*np.minimum(1,t/.5)*np.clip((d+.8-t)/.8,0,1)/len(ms)
def bass(m,d):
    t=np.arange(int(d*SR))/SR; return (np.sin(2*np.pi*f(m)*t)+.25*np.sin(4*np.pi*f(m)*t))*np.minimum(1,t/.01)*np.exp(-t*1.6)*np.clip((d-t)/.05,0,1)
def kick():
    t=np.arange(int(.3*SR))/SR; return np.sin(2*np.pi*(48*t+5*(1-np.exp(-t*32))))*np.exp(-t*13)
def noise(d,lo,dec):
    x=rng.standard_normal(int(d*SR)); t=np.arange(len(x))/SR; return (x-lp(x,lo))*np.exp(-t*dec)
C=[(48,[60,64,67,71]),(45,[60,64,67,69]),(41,[60,65,69,72]),(43,[59,62,67,74])]
arp=[0,2,1,3,2,1,3,2]; mel={0:79,3:76,6:74}
for b in range(19):
    t0=b*BAR; root,ch=C[(b+1)%4] if b<4 else C[b%4]; full=b>=4
    put(mus,t0,pad(ch,BAR),.1 if full else .075)
    for i,a in enumerate(arp):
        if not full and i in(1,4,6): continue
        put(mus,t0+i*B/2+(.018 if i%2 else 0),pluck(ch[a]+12),(.15 if i%4==0 else .1)*(1 if full else .8),(-.35,.35)[i%2])
    if full:
        for i,d,g in((0,1.4,.3),(1.5,.5,.2),(2.5,1.3,.26)): put(mus,t0+i*B,bass(root-(12 if root>45 else 0)+0,d*B),g)
        for i in(0,2)if b<8 else(0,1.5,2): put(mus,t0+i*B,kick(),.33)
        for i in(1,3): put(mus,t0+i*B,noise(.18,1500,30),.05); put(mus,t0+i*B+.008,noise(.12,2500,40),.035,.2)
        for i in range(8): put(mus,t0+i*B/2+(.02 if i%2 else 0),noise(.06,6500,70),.028 if i%2 else .016,.3)
        if b>=8 and b%2==0:
            for i,m in mel.items(): put(mus,t0+i*B/2,pluck(m+(0 if b%4==0 else -2)),.075,.1)
te=19*BAR
put(mus,te,pad([48,55,60,64,67,71],2.6),.2); put(mus,te,bass(36,2.6),.34); put(mus,te,kick(),.33)
for i,m in enumerate([72,76,79,83,84,88]): put(mus,te+i*.085,pluck(m,2.4),.15,-.4+i*.16)
# reverb
ir=rng.standard_normal((int(1.5*SR),2))*np.exp(-np.arange(int(1.5*SR))/SR*4.2)[:,None]
def verb(x,w):
    n=len(x)+len(ir); L=1<<int(np.ceil(np.log2(n))); y=np.stack([np.fft.irfft(np.fft.rfft(x[:,c],L)*np.fft.rfft(lp(ir[:,c],4500),L),L)[:len(x)] for c in(0,1)],1); return x+y*w
# UI sounds, at voice time + 0.5 s
def blip(m,g,v,pan=0): put(fx,v+.5,pluck(m,.35),g,pan)
def swish(v,g=.05):
    d=.5; x=rng.standard_normal(int(d*SR)); x=lp(x,2200)-lp(x,500); put(fx,v+.5,x*np.sin(np.linspace(0,np.pi,len(x)))**2,g)
for i in range(3): blip(76+i*2,.09,2.6+i*.16)
for i in range(10): blip(69+i%3*2,.045,4.5+i*.055,(i-5)/8)
for i in range(8): blip([81,78,83,79][i%4],.075,5.35+i*.12,(-.4,.4)[i%2])
for v in(8.05,16.0,24.1,31.0,33.25,39.3): swish(v)
for i in range(9): blip([72,74,76,79,81,84,86,88,91][i],.085,10.0+i*.33+.42,.3)
for i in range(5): blip([72,76,79,84,88][i],.07,16.3+i*.09,(i-2)/4)
for v in(20.0,21.0,22.12,23.1): put(fx,v+.5,noise(.03,2000,160),.13); blip(88,.03,v+.01)
for i,v in enumerate((24.85,25.4,26.05)): blip([76,79,84][i],.1,v); 
for i in range(3): blip(88+i*2,.06,29.45+i*.14,.3)
for i in range(18): blip(74+i%4*3+i//6*2,.035,31.45+i*.09)
blip(91,.08,33.08)
mus=verb(mus,.018)[:N]; fx=verb(fx,.012)[:N]
fade=np.clip((D-np.arange(N)/SR)/1.6,0,1)[:,None]; mus*=fade
for n,x in(('music',mus/np.abs(mus).max()*.8),('fx',fx/np.abs(fx).max()*.6)):
    w=wave.open(f'{sys.argv[1]}/{n}.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
