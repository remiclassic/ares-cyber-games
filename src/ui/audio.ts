// Restrained cue sounds synthesised with WebAudio; no audio files to load.
let context: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

type Cue = "deliver" | "block" | "alarm" | "click" | "success" | "setback" | "fail";

const CUES: Record<Cue, [number, number, OscillatorType, number][]> = {
  deliver: [[880, 0.06, "sine", 0.05]],
  block: [[180, 0.09, "triangle", 0.07]],
  alarm: [[520, 0.12, "square", 0.04], [390, 0.14, "square", 0.04]],
  click: [[640, 0.03, "sine", 0.04]],
  success: [[523, 0.1, "sine", 0.06], [659, 0.1, "sine", 0.06], [784, 0.16, "sine", 0.06]],
  setback: [[392, 0.12, "triangle", 0.06], [330, 0.18, "triangle", 0.06]],
  fail: [[260, 0.2, "sawtooth", 0.03]],
};

export function play(cue: Cue): void {
  if (!enabled) return;
  try {
    context ??= new AudioContext();
    let at = context.currentTime;
    for (const [frequency, duration, type, volume] of CUES[cue]) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(gain).connect(context.destination);
      osc.start(at);
      osc.stop(at + duration);
      at += duration * 0.9;
    }
  } catch {
    // Audio is optional.
  }
}

// [start Hz, end Hz, length, onset, volume, waveform]. Filtered noise gives
// mechanisms a short physical attack. Tones carry the meaning of the cue.
type Layer = readonly [number,number,number,number,number,OscillatorType | "noise"];
const effects = {
  install: [[110,42,.28,0,.11,"sine"],[1700,290,.17,0,.12,"noise"],[350,700,.21,.09,.046,"triangle"],[1048,1048,.28,.21,.028,"sine"]],
  sweep: [[240,3300,.46,0,.065,"noise"],[370,1380,.4,0,.034,"sine"],[1510,1410,.22,.41,.028,"sine"]],
  seal: [[170,42,.36,0,.12,"sine"],[3100,120,.21,0,.15,"noise"],[860,320,.11,.09,.03,"triangle"]],
  glide: [[180,1350,.28,0,.085,"noise"],[106,205,.35,.04,.04,"sine"]],
  pin: [[3100,150,.09,0,.13,"noise"],[630,860,.08,0,.04,"triangle"],[1260,1270,.2,.055,.025,"sine"]],
  trace: [[400,520,.11,0,.05,"sine"],[784,988,.14,.07,.035,"triangle"]],
  radio: [[2800,900,.19,0,.08,"noise"],[890,880,.09,.04,.03,"sine"],[1200,1190,.13,.16,.025,"sine"]],
  switch: [[1500,200,.075,0,.17,"noise"],[190,79,.13,0,.085,"triangle"],[1000,370,.08,.12,.1,"noise"]],
} satisfies Record<string,readonly Layer[]>;

export function effect(id:keyof typeof effects,pan=0):void {
  if(!enabled)return;
  try{
    const ctx=context??=new AudioContext();
    if(ctx.state==="suspended")void ctx.resume().catch(()=>{});
    const start=ctx.currentTime;
    const bus=ctx.createStereoPanner();
    bus.pan.value=Math.min(1,Math.max(-1,pan));
    bus.connect(ctx.destination);
    for(const [from,to,duration,delay,volume,kind] of effects[id]){
      const at=start+delay;
      const gain=ctx.createGain();
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(volume,at+.009);
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
      gain.connect(bus);
      if(kind==="noise"){
        const data=ctx.createBuffer(1,Math.ceil(duration*ctx.sampleRate),ctx.sampleRate);
        const values=data.getChannelData(0);
        for(let i=0;i<values.length;i++)values[i]=Math.random()*2-1;
        const noise=ctx.createBufferSource();
        noise.buffer=data;
        const filter=ctx.createBiquadFilter();
        filter.type="bandpass";
        filter.frequency.setValueAtTime(from,at);
        filter.frequency.exponentialRampToValueAtTime(to,at+duration);
        noise.connect(filter).connect(gain);
        noise.start(at);
      } else {
        const osc=ctx.createOscillator();
        osc.type=kind;
        osc.frequency.setValueAtTime(from,at);
        osc.frequency.exponentialRampToValueAtTime(to,at+duration);
        osc.connect(gain);
        osc.start(at);
        osc.stop(at+duration);
      }
    }
  } catch { /* Optional on devices without Web Audio. */ }
}

export function soundSwitch(parent:HTMLElement,save:(enabled:boolean)=>void):()=>void {
  const button=document.createElement("button");
  button.className="help-btn sound-switch";
  button.type="button";
  const sync=()=>{
    button.textContent=enabled?"Sound on":"Sound off";
    button.setAttribute("aria-pressed",String(enabled));
  };
  button.onclick=()=>{
    setSoundEnabled(!enabled);
    save(enabled);
    sync();
    if(enabled)effect("pin");
  };
  parent.append(button);
  sync();
  return sync;
}
