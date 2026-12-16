import { FramePacer } from "./framePacer";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import "./flight.css";

type Role = "scout" | "intruder" | "courier" | "analyst";
type Mood = "idle" | "scan" | "win" | "miss";
const paint = {scout:0x9968ff,intruder:0xef284d,courier:0xffa927,analyst:0x36d6d2};
const signal = {idle:0x83edff,scan:0xffca48,win:0x4fffc1,miss:0xff526a};

// A single articulated rig and small WebGL buffer per game. Mirror one render
// into the overlapping lanes instead of creating a new WebGL context per unit.
function makeRig() {
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1.65,1.65,1.65,-1.65,.1,30);
  camera.position.set(0,1.5,8);
  camera.lookAt(0,0,0);
  const sun=new T.DirectionalLight(0xfff1da,2.4);
  sun.position.set(-4,5,5);
  const rim=new T.DirectionalLight(0x88cdff,3.4);
  rim.position.set(2,3,-4);
  const hull=new T.Group(),head=new T.Group();
  scene.add(hull,sun,rim,new T.HemisphereLight(0xe4faff,0x595faa,1.8));
  hull.add(head);
  head.position.y=.23;
  const material=(color:number)=>new T.MeshStandardMaterial({color,roughness:.37,metalness:.24});
  const enamel=material(0xdceaff), accent=material(0x49baff), dark=material(0x162141);
  const light=new T.MeshBasicMaterial({color:0x85f9ff});
  const part=(parent:T.Object3D,geo:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number)=>{
    const m=new T.Mesh(geo,mat);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  };
  const box=(parent:T.Object3D,w:number,h:number,d:number,r:number,mat:T.Material,x:number,y:number,z:number)=>
    part(parent,new RoundedBoxGeometry(w,h,d,2,r),mat,x,y,z);
  box(head,1.57,1.07,1.15,.33,enamel,0,0,0);
  box(head,1.46,.82,.52,.23,dark,0,.01,.4);
  box(head,.42,.06,.72,.03,accent,0,.524,-.04);
  box(hull,1,.62,.83,.25,accent,0,-.54,0);
  box(hull,.55,.17,.15,.07,dark,0,-.5,.36);
  box(hull,.31,.055,.04,.02,light,0,-.5,.443);
  const thruster=part(hull,new T.CylinderGeometry(.36,.29,.21,18),dark,0,-.84,0);
  const exhaust=part(thruster,new T.ConeGeometry(.23,.46,18),light,0,-.25,0);
  exhaust.rotation.z=Math.PI;
  const antenna=new T.Group();
  antenna.position.set(.45,.43,-.14);
  head.add(antenna);
  box(antenna,.05,.39,.05,.02,dark,0,.16,0);
  part(antenna,new T.SphereGeometry(.09,12,10),light,0,.36,0);
  const sides=[-1,1].map(sign=>{
    const eye=box(head,.16,.32,.045,.022,light,.295*sign,.04,.67);
    const ear=part(head,new T.CylinderGeometry(.27,.27,.18,20),accent,.77*sign,0,0);
    ear.rotation.z=Math.PI/2;
    part(ear,new T.CylinderGeometry(.15,.15,.19,18),dark,0,0,0);
    part(ear,new T.CylinderGeometry(.09,.09,.2,16),light,0,0,0);
    const arm=new T.Group();
    arm.position.set(sign*.57,-.36,0);
    hull.add(arm);
    box(arm,.23,.62,.26,.1,dark,0,-.19,0);
    box(arm,.36,.5,.46,.17,enamel,0,-.39,.02);
    box(arm,.37,.1,.47,.04,accent,0,-.39,.02);
    const wing=box(hull,.68,.09,.52,.045,accent,sign*.84,-.38,-.09);
    wing.rotation.z=sign*.18;
    return {sign,arm,eye,wing};
  });
  const render = (role:Role,mood:Mood,t:number,age:number,look:number)=>{
    const hostile=role==="intruder", wave=mood==="win", scan=mood==="scan";
    const bounce=Math.sin(t*3.8);
    const reaction=Math.exp(-age*2.8)*Math.sin(age*13);
    accent.color.setHex(paint[role]);
    light.color.setHex(hostile?0xffaf68:signal[mood]);
    hull.position.y=.082*bounce+reaction*.14;
    hull.rotation.set(hostile ? .22:0,hostile ? .65:.17*Math.sin(t*1.5),-.055*bounce);
    head.rotation.y=look*.52+Math.sin(t*2)*.1;
    head.rotation.x=(scan ? .25:mood==="miss" ? .33:0)+reaction*.34;
    antenna.rotation.z=-.32+.18*Math.sin(t*4);
    exhaust.scale.y=.66+.22*Math.sin(t*21);
    for(const {sign,arm,eye,wing} of sides){
      const salute=wave && sign===1;
      arm.rotation.z=sign*(salute?2.18+.36*Math.sin(10*t):.59+.15*bounce);
      arm.rotation.x=scan?-.98:-.23;
      wing.visible=role!=="analyst";
      wing.rotation.z=sign*(.2+.12*Math.sin(t*8));
      eye.scale.y=t%3.45<.1 ? .08:wave ? .52:1;
      eye.rotation.z=sign*(hostile ? .48:mood==="miss"?-.4:0);
    }
    renderer.render(scene,camera);
  };
  return { canvas, render, resize: (size:number) => renderer.setSize(size,size,false) };
}

let rig:ReturnType<typeof makeRig>|undefined;
let stop: (() => void) | undefined;
let failed = false;
let look = 0;

export function fly(root: HTMLElement, role: Role, mood: Mood = "idle") {
  stop?.();
  const sockets = [...root.querySelectorAll<HTMLElement>(".flight-unit")];
  if (!sockets.length || failed) return;
  const first = sockets[0];
  const pace = new FramePacer();
  const media = matchMedia("(prefers-reduced-motion:reduce)");
  const start = performance.now();
  let raf = 0;
  let visible = false;
  let width = 0;
  let mirrors: CanvasRenderingContext2D[] = [];

  function draw(now: number) {
    raf = 0;
    if (!first.isConnected || root.closest("[hidden]")) return;
    if (!visible || document.hidden || !width) return;
    const still = document.documentElement.classList.contains("reduce-motion") || media.matches;
    if (!still) raf = requestAnimationFrame(draw);
    if (!still && !pace.ready(now, 20)) return;
    try { rig ??= makeRig(); }
    catch { failed = true; stop?.(); return; }

    // Present WebGL directly. Only additional attack lanes need a copy.
    if (rig.canvas.parentElement !== first) {
      first.replaceChildren(rig.canvas);
      mirrors = sockets.slice(1).map(el => {
        const canvas = document.createElement("canvas");
        el.replaceChildren(canvas);
        return canvas.getContext("2d")!;
      });
    }
    const size = Math.min(220, Math.max(80, Math.ceil(width * Math.max(1.4, devicePixelRatio))));
    if (rig.canvas.width !== size) rig.resize(size);
    rig.render(role, mood, still ? 1 : now / 1000, still ? 10 : (now - start) / 1000, still ? 0 : look);
    for (const ctx of mirrors) {
      if (ctx.canvas.width !== size) ctx.canvas.width = ctx.canvas.height = size;
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(rig.canvas, 0, 0);
    }
  }
  const wake = () => {
    pace.reset();
    if (!raf && visible && width && !document.hidden) raf = requestAnimationFrame(draw);
  };
  const sizeObserver = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    wake();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  const point = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    if (r.width) look = Math.max(-1, Math.min(1, 2 * (e.clientX - r.left) / r.width - 1));
  };
  root.addEventListener("pointermove", point);
  document.addEventListener("visibilitychange", wake);
  media.addEventListener("change", wake);
  sizeObserver.observe(first);
  visibility.observe(root);
  stop = () => {
    cancelAnimationFrame(raf);
    sizeObserver.disconnect();
    visibility.disconnect();
    root.removeEventListener("pointermove", point);
    document.removeEventListener("visibilitychange", wake);
    media.removeEventListener("change", wake);
    stop = undefined;
  };
}
