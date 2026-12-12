// "Night Shift" — eight bars, 76 BPM. Each tuple is a sixteenth, MIDI
// pitch and velocity. The second answer climbs a third on the alternate pass.
const phrases = [
  [[0,76,.8],[6,71,.52],[11,72,.72],[14,67,.4]],
  [[4,64,.55],[10,71,.7]],
  [[0,69,.9],[3,72,.42],[7,76,.64],[12,79,.62]],
  [[2,76,.53],[6,71,.55],[11,67,.37]],
  [[0,72,.73],[6,71,.52],[10,67,.48],[13,64,.41]],
  [[3,62,.42],[8,67,.64],[14,71,.52]],
  [[0,69,.73],[5,64,.39],[9,72,.53],[12,76,.68]],
  [[2,74,.48],[6,71,.64],[14,64,.45]],
];
const roots = [45,45,41,41,48,43,38,40];
const hz = note => 440 * 2 ** ((note-69)/12);
const step = 60/76/4;

export class Score {
  constructor(ctx, master, verb, noise) {
    this.ctx = ctx;
    this.noise = noise;
    this.fx = ctx.createGain();
    this.music = ctx.createGain();
    this.music.gain.value = .74;
    for (const bus of [this.fx, this.music]) {
      bus.connect(master);
      const send = ctx.createGain();
      send.gain.value = bus === this.music ? .47 : .28;
      bus.connect(send).connect(verb);
    }
    // A dotted eighth echo, losing high frequencies with every repeat.
    this.lead = ctx.createGain();
    this.lead.connect(this.music);
    const feedback = ctx.createGain();
    feedback.gain.value = .29;
    const tape = ctx.createDelay();
    tape.delayTime.value = step*3;
    const low = ctx.createBiquadFilter();
    low.frequency.value = 1750;
    this.lead.connect(tape).connect(low).connect(feedback);
    feedback.connect(tape);
    feedback.connect(this.music);
    this.next = ctx.currentTime + 3.8;
    this.index = 0;
    this.nextDrop = ctx.currentTime + .12;
    this.indoor = false;
    this.foot = 0;
    this.stride = 0;
    this.interval = setInterval(() => this.schedule(), 55);
  }

  envelope(src, t, attack, duration, level, pan, bus) {
    const vol = this.ctx.createGain();
    vol.gain.setValueAtTime(0,t);
    vol.gain.linearRampToValueAtTime(level, t+attack);
    vol.gain.exponentialRampToValueAtTime(.00001, t+duration);
    const stereo = this.ctx.createStereoPanner();
    stereo.pan.value = pan;
    src.connect(vol).connect(stereo).connect(bus);
  }

  tone(t, f, end, duration, level, pan=0, bus=this.fx, attack=.005, shape='sine') {
    const src = this.ctx.createOscillator();
    src.type = shape;
    src.frequency.setValueAtTime(f,t);
    if(f !== end) src.frequency.exponentialRampToValueAtTime(end,t+duration*.58);
    this.envelope(src,t,attack,duration,level,pan,bus);
    src.start(t);
    src.stop(t+duration+.01);
  }

  air(t,f,end,length,volume,pan=0,attack=.005,bus=this.fx) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type='bandpass';
    band.frequency.setValueAtTime(f,t);
    band.frequency.exponentialRampToValueAtTime(end,t+length);
    src.connect(band);
    this.envelope(band,t,attack,length,volume,pan,bus);
    src.start(t, Math.random()*.6);
    src.stop(t+length+.01);
  }

  // A soft mallet plus two short, inharmonic glass partials.
  note(t,f,v,pan,bus=this.lead) {
    this.tone(t,f*1.003,f,2.95,.104*v,pan,bus,.021);
    this.tone(t,f*2.01,f*2,1.52,.042*v,-pan,bus,.014);
    this.tone(t,f*3.98,f*3.99,.39,.021*v,pan,bus,.004);
  }

  schedule() {
    const now = this.ctx.currentTime;
    // Do not play catch-up after background tab throttling.
    if(this.next<now) {
      const missed = Math.ceil((now-this.next)/step);
      this.index+=missed;
      this.next+=missed*step;
    }
    while(this.next < now+.32) {
      const t=this.next, bar=Math.floor(this.index/16)%8, beat=this.index%16;
      const answer = Math.floor(this.index/128)%2;
      for(const [at,n,v] of phrases[bar]) if(beat===at) {
        const pitch=answer && bar===5 ? n+3 : n;
        this.note(t,hz(pitch),v,.39*Math.sin(this.index*.49));
      }
      const root=hz(roots[bar]);
      if(beat===0 || beat===10) {
        this.tone(t,root,root,beat===0?3.5:1.75,.14,0,this.music,.084);
        this.tone(t,root*2,root*2,1.6,.043,0,this.music,.066,'triangle');
      }
      if(beat===0 || (bar%2===0 && beat===7))
        this.tone(t,104, 40,.44,.121,0,this.music);
      if(beat===8) this.air(t,780,180,.28,.066,.24,.01,this.music);
      if(beat%4===2 && bar>1) this.air(t,7100,4400,.17,.011,-.33,.012,this.music);
      this.next+=step;
      this.index++;
    }
    if(this.nextDrop < now+.2) {
      const t=Math.max(now,this.nextDrop), p=Math.random()*2-1;
      const freq=(this.indoor ? 420 : 1230)*(1+Math.random());
      const level=(this.indoor ? .006:.026)*(.5+Math.random());
      this.air(t,freq*2,freq,.13,.09*Math.random()*(this.indoor ? .2:1),p);
      this.tone(t,freq,freq*1.64,.077,level,p);
      this.nextDrop=t+.065+Math.random()*(this.indoor ? .67:.18);
    }
  }

  enter(){
    const t=this.ctx.currentTime;
    this.air(t,2200,105,2.25,.25,-.28,.82);
    this.air(t+.4,3800,290,2.07,.15,.32,.6);
    for(const ratio of [1,1.5,2.003]) this.tone(t+.25,220*ratio,47*ratio,2.96,.14,0,this.fx,.48);
    for(let i=0;i<32;i++) {
      const f=330+Math.random()*490;
      this.tone(t+.75+Math.random()*2.2,f,f*1.54,.15,.061,Math.random()*1.7-.85);
    }
  }

  // Foley follows the actual camera, including slow frames on the first visit.
  walkIn(before, after) {
    const crossed = cue => before < cue && after >= cue;
    if (crossed(.75) || crossed(7.59)) this.door();
    for (let i=0; i<7; i++) {
      if (crossed(2.35 + i*.5)) this.sole(this.ctx.currentTime+.004, false, i<5);
    }
  }

  door(delay=0){
    const t=this.ctx.currentTime+delay;
    this.air(t,1900,420,.15,.26,.24);
    this.tone(t,276,88,.23,.17);
    this.tone(t+.032,88,36,.88,.38);
    this.air(t+.04,334,82,.89,.24,-.12);
  }

  sole(t,soft,wet){
    const side=this.foot++%2 ? .14 : -.14;
    const f=82+Math.random()*14;
    this.tone(t,f,47,.23,soft ? .043:.105,side);
    this.air(t,soft?470:920,180,.127,soft ? .065:.183,side);
    this.air(t+.048,wet?3400:1500,440,.17,wet ? .093:.042,side);
  }

  walk(distance,soft,wet) {
    this.stride+=distance;
    if(this.stride>.91){
      this.stride%=.91;
      this.sole(this.ctx.currentTime+.004,soft,wet);
    }
  }

  cue(notes) {
    notes.forEach((n,i)=>this.note(this.ctx.currentTime+i*.088,hz(n),.68,i*.12-.2,this.fx));
  }
}
