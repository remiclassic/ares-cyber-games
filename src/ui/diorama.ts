import * as T from "three";
import "./diorama.css";

export type Model = "initial" | "execution" | "credential" | "lateral" | "impact" | "sensor" | "laptop" | "workstation" | "server" | "critical" | "pad";
export type Site = { x: number; y: number; model: Model; color: number; active?: boolean; shield?: boolean };
export type Route = { from: Site; to: Site; color: number; lit: boolean };
export const cyan = 0x52edff, mint = 0x50ffb8, coral = 0xff5269, gold = 0xffca56, violet = 0xb395ff;
const navy = 0x172846, trim = 0x49618c, steel = 0xa5c8e9, dark = 0x081628;
const shapes = {
  box: new T.BoxGeometry(), hex: new T.CylinderGeometry(.5,.5,1,6),
  tube: new T.CylinderGeometry(.5,.5,1,24), orb: new T.SphereGeometry(.5,24,16),
  gem: new T.OctahedronGeometry(.5), ring: new T.TorusGeometry(.5,.016,5,48),
  shell: new T.SphereGeometry(.5,24,12,0,Math.PI*2,0,Math.PI/2),
};
type Shape = keyof typeof shapes;
const solid = new T.MeshStandardMaterial({roughness:.64,metalness:.28});
const neon = new T.MeshBasicMaterial();
const glass = new T.MeshBasicMaterial({transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide});
const metal = 0x637faa;
const sin = .58, cos = Math.sqrt(1 - sin*sin);

// The camera projects a unit of floor depth to sin pixels. DOM controls and
// depth-tested scenery therefore share the same anchors at every aspect ratio.
class World {
  readonly scene = new T.Scene();
  private batches = new Map<T.Material,Map<Shape,Array<[T.Matrix4,number]>>>();
  private base = new T.Matrix4();
  private meshes: T.InstancedMesh[] = [];

  private part(shape: Shape, x:number,y:number,z:number,w:number,h:number,d:number,color:number,mat:T.Material=solid,rx=0,ry=0,rz=0) {
    const transform = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz));
    transform.scale(new T.Vector3(w,h,d)).setPosition(x,y,z).premultiply(this.base);
    if (!this.batches.has(mat)) this.batches.set(mat,new Map());
    const group = this.batches.get(mat)!;
    if (!group.has(shape)) group.set(shape,[]);
    group.get(shape)!.push([transform,color]);
  }

  private block(x:number,y:number,z:number,w:number,h:number,d:number,c:number,mat=solid as T.Material) {
    this.part("box",x,y,z,w,h,d,c,mat);
  }

  private station(site:Site, size:number, x:number, z:number) {
    const {color:c, model:k} = site;
    const sensor = k === "sensor";
    this.base.makeTranslation(x,0,z).scale(new T.Vector3(size,size,size));
    this.part("tube",0,-.22,0,1.12,.04,1.12,0x050c1c);
    this.part("hex",0,-.12,0,1.15,.2,1.15,navy);
    this.part("hex",0,-.065,0,1.16,.036,1.16,c,neon);
    this.part("hex",0,-.01,0,1.1,.086,1.1,trim);
    this.part("hex",0,.035,0,.96,.028,.96,dark);
    this.part("ring",0,.062,0,.76,.76,.76,c,neon,Math.PI/2);
    if(site.active) {
      this.part("ring",0,.02,0,1.36,1.36,1.36,gold,neon,Math.PI/2);
      this.part("tube",0,.36,0,1.24,.72,1.24,c,glass);
    }
    this.base.multiply(new T.Matrix4().makeRotationY(-.43));
    const box = this.block.bind(this);
    const disk = (y:number,w:number,h:number,color:number,lit=false) => this.part("tube",0,y,0,w,h,w,color,lit?neon:solid);
    const rack = (dx:number,dz:number,height:number,width:number) => {
      box(dx,height/2+.06,dz,width,height,width,metal);
      box(dx,height/2+.06,dz+width*.5,width*.86,height*.9,.013,dark);
      for(let j=0;j<4;j++){
        const v=.12+j*height*.21;
        box(dx,v,dz+width*.52,width*.7,.035,.015,trim);
        box(dx-width*.22,v,dz+width*.56,.04,.018,.016,c,neon);
      }
      box(dx,height+.073,dz,width*.9,.026,width*.9,c,neon);
      box(dx,height+.103,dz,width*.76,.035,width*.76,navy);
    };
    if(k==="initial"){
      for(const side of [-1,1]){
        box(side*.31,.41,0,.17,.73,.33,steel);
        box(side*.31,.38,.178,.11,.56,.04,navy);
        box(side*.31,.41,.21,.038,.4,.024,c,neon);
        box(side*.31,.79,0,.2,.08,.36,trim);
      }
      box(0,.73,0,.57,.14,.22,navy);
      box(0,.74,.116,.39,.045,.02,c,neon);
      for(let j=0;j<6;j++) box(0,.12+j*.09,0,.46,.024,.033,c,neon);
    } else if(k==="laptop" || k==="workstation" || k==="execution"){
      const lap=k==="laptop";
      box(0,.1,.045,.7,.07,.48,steel);
      box(0,.14,.11,.57,.025,.19,dark);
      for(let j=0;j<3;j++)box(0,.154,.05+j*.05,.5,.01,.016,metal);
      const sy=lap ? .37 : .5;
      box(0,.24,-.117,.1,.34,.11,metal);
      box(0,sy,-.12,.76,.5,.08,steel);
      box(0,sy,-.07,.72,.46,.035,navy);
      box(0,sy,-.046,.64,.38,.016,0x123865);
      for(let j=0;j<4;j++)box(-.23+(j%3)*.05,sy+.115-j*.075,-.034,.09+(j%3)*.1,.024,.01,c,neon);
      if(!lap)rack(.34,.17,.34,.19);
    } else if(k==="credential"){
      box(0,.39,0,.72,.68,.49,steel);
      box(0,.39,.26,.64,.59,.045,navy);
      this.part("tube",0,.39,.305,.45,.1,.45,trim,solid,Math.PI/2);
      this.part("ring",0,.39,.365,.38,.38,.38,c,neon);
      for(let j=0;j<3;j++)this.part("box",0,.39,.38,.29,.04,.03,steel,solid,0,0,j*Math.PI/3);
      this.part("orb",0,.39,.41,.13,.13,.13,c,neon);
      box(0,.74,0,.54,.03,.32,dark);
    } else if(k==="impact" || k==="critical"){
      for(let j=0;j<3;j++){
        disk(.17+j*.22,.66,.203,metal);
        disk(.15+j*.22,.68,.078,navy);
        disk(.18+j*.22,.686,.02,c,true);
      }
      disk(.72,.68,.06,steel);disk(.76,.54,.03,dark);
      this.part("gem",0,1,0,.32,.42,.32,c,neon);
    } else if(k==="server"){
      rack(-.15,0,.74,.37);rack(.2,.09,.52,.31);
    } else if(k==="pad"){
      disk(.13,.66,.13,metal);
      disk(.2,.62,.04,c,true);
      disk(.24,.54,.05,dark);
      this.part("ring",0,.28,0,.43,.43,.43,c,neon,Math.PI/2);
    } else if(sensor){
      disk(.13,.66,.13,metal);disk(.2,.52,.04,c,true);disk(.38,.13,.4,steel);
      this.part("tube",0,.6,0,.74,.1,.74,steel,solid,.65);
      this.part("ring",0,.66,.049,.66,.66,.66,c,neon,Math.PI/2+.65);
      this.part("orb",0,.82,.17,.17,.17,.17,c,neon);
      this.part("ring",0,.98,0,.98,.98,.98,c,neon,Math.PI/2);
    } else {
      for(let j=0;j<3;j++){
        box(0,.17+j*.22,0,.7,.18,.53,j===2?steel:metal);
        box(0,.17+j*.22,.275,.62,.12,.02,navy);
        for(let a=0;a<5;a++)box(-.22+a*.11,.17+j*.22,.3,.065,.039,.025,c,neon);
      }
      for(const i of [-1,1]){box(i*.27,.79,-.18,.035,.39,.035,steel);box(i*.27,.98,-.18,.045,.08,.045,c,neon)}
    }
    if(site.shield){
      this.part("shell",0,.08,0,1.38,2.3,1.38,mint,glass);
      this.part("ring",0,.17,0,1.37,1.37,1.37,mint,neon,Math.PI/2);
    }
    this.base.identity();
  }

  constructor(w:number,h:number,sites:Site[],routes:Route[],size:number){
    this.scene.fog = new T.Fog(0x060f24,2800+h*.84,3180+h*.84);
    const sun = new T.DirectionalLight(0xfff2de,2.55);
    sun.position.set(-4,9,5);
    const rim = new T.DirectionalLight(0x62aaff,3.5);
    rim.position.set(4,5,-6);
    this.scene.add(sun,rim,new T.HemisphereLight(0xc4daff,0x8271aa,1.65));
    const x=(s:Site)=>w*(s.x/100-.5), z=(s:Site)=>h*(s.y/100-.5)/sin;
    // The city sits below the network. Keep roofs clear of the playable layer.
    let seed=93;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    for(let i=0;i<Math.ceil(w/37)+2;i++)for(let j=0;j<Math.ceil(h/36)+4;j++){
      const u=i*37-w/2-22+rand()*14, v=(j*36-h/2-52)/sin;
      const top=-30-rand()*48;
      this.base.makeTranslation(u,top,v).multiply(new T.Matrix4().makeRotationY(-.42));
      const width=16+rand()*17;
      this.block(0,-43,0,width,86,width,rand()>.5?0x11243c:0x0d1a30);
      this.block(0,.7,0,width*.82,1.6,width*.82,0x14233d);
      if(rand()>.72)this.block(0,2.2,0,width*.46,2,width*.46,0x243556);
      for(let n=0;n<5;n++)if(rand()>.45)this.block(0,-5-n*6,width/2+.15,width*.75,1.6,.5,rand()>.91?0x946643:0x285582,neon);
      if(rand()<.16) {
        this.block(0,7,0,1,15,1,metal);
        this.part("orb",0,15,0,2.3,2.3,2.3,0xff6b74,neon);
        for(const side of [-1,1])this.block(6*side,2,3,7,3,9,0x223556);
      } else if(rand()<.25) {
        for(let j=-1;j<2;j++)this.block(0,2,j*4,12,1,3,0x315278);
      }
    }
    this.base.identity();
    // A tinted glass deck separates the playable network from the streets.
    this.block(0,-9,0,w+1,.2,h/sin+50,0x042444,glass);
    for(const {from,to,color,lit} of routes){
      const dx=x(to)-x(from),dz=z(to)-z(from),length=Math.hypot(dx,dz);
      this.base.makeTranslation((x(to)+x(from))/2,0,(z(to)+z(from))/2).multiply(new T.Matrix4().makeRotationY(-Math.atan2(dz,dx)));
      this.block(0,-6,0,length,5,lit?13:6,0x273d5f);
      this.block(0,-3,0,length,1.3,lit?4:1.7,color,neon);
      if(lit || from.model!=="sensor"){
        for(const side of [-1,1])this.block(0,-5,side*6,length,2,1.5,trim);
        for(let j=16;j<length-12;j+=36) {
          this.block(j-length/2,-7,0,5,5,16,metal);
          this.block(j-length/2,-4,6,3,1,2,gold,neon);
        }
      }
      if(lit) for(let n=0;n<length/24;n++)this.block(n*24-length/2,-2,0,4,2,8,0xc4faff,neon);
      this.base.identity();
    }
    for(const site of sites)this.station(site,size,x(site),z(site));
    for(const [mat,group] of this.batches)for(const [shape,list] of group){
      const mesh=new T.InstancedMesh(shapes[shape],mat,list.length);
      list.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color))});
      this.meshes.push(mesh); this.scene.add(mesh);
    }
  }
  dispose(){ for(const mesh of this.meshes)mesh.dispose() }
}

let renderer:T.WebGLRenderer | undefined;
let observer:ResizeObserver | undefined;
let unavailable=false;
let lastBoard = "";

// One board per page. Render on state or size changes, leaving the compositor to
// move packets and feedback between turns. No idle WebGL loop on laptops.
export function project(root:HTMLElement,sites:Site[],routes:Route[],scale:(w:number,h:number)=>number) {
  observer?.disconnect();
  if(unavailable)return;
  try {
    renderer ??= new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  } catch { unavailable=true; return }
  const view=renderer;
  view.domElement.className="district";
  view.domElement.setAttribute("aria-hidden","true");
  root.prepend(view.domElement);
  const draw=()=>{
    const w=root.clientWidth,h=root.clientHeight;
    if(!w||!h)return;
    const size=scale(w,h);
    root.style.setProperty("--unit",size+"px");
    const camera=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,1,6000);
    camera.position.set(0,2800*sin,2800*cos);
    camera.lookAt(0,0,0);
    const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(1_800_000 / (w*h)));
    const key = JSON.stringify([w,h,ratio,size,sites,routes]);
    root.classList.add("modeled");
    if (key === lastBoard) return;
    if (view.getPixelRatio() !== ratio) view.setPixelRatio(ratio);
    if (view.domElement.width !== Math.floor(w*ratio) || view.domElement.height !== Math.floor(h*ratio)) {
      view.setSize(w,h,false);
    }
    const world=new World(w,h,sites,routes,size);
    view.render(world.scene,camera);
    world.dispose();
    lastBoard = key;
  };
  observer=new ResizeObserver(draw);
  observer.observe(root);
}
