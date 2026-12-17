// A chordate petiole and a two-sided vaulted blade, both from the same
// growth bud. The two epidermal surfaces meet at a real thin margin. No
// orientation depends on the viewing camera, and no two leaves share a mesh.
import {V,UP,dir,PI,sin,cos,max,min,pow,abs,mix,sat,smooth,rand} from './living-growth.js'
import {blend,tint} from './living-skin.js'

const quad=[[1,0],[0,1],[-1,0],[0,-1]]
const trig=[[1,0],[-.5,.866],[-.5,-.866]]
export function growCanopyBlade(skin,o,a,i,attachment,stats,line){
  const {p:base,outward}=attachment
  const stem=a.p[min(i+1,a.last)].clone().sub(a.p[max(i-1,0)]).normalize()
  const S=a.seed,variant=rand(S,i+518),tipAge=sat((a.last-i)/max(2,a.n*.37))
  const L=o.len*(.91+.29*rand(S,i+467))*(.91+.09*smooth(tipAge*2.3))
  const droop=.14+.35*rand(S,i+166)-.135*sin(variant*PI)
  const referenceWidth=o.w*(.66+.54*rand(S,i+743))*(.79+.21*tipAge)
  const width=referenceWidth*1.16
  const pet=L*(.119+.089*rand(S,i+237)),blade=L-pet
  const az=dir(o.a+(o.phase-.5)*.63),lift=.14+sin(o.turn)*.45+.19*(o.phase-.5)
  const reach=az.clone().multiplyScalar(.72).addScaledVector(outward,.41)
     .addScaledVector(stem,.29+.21*variant).addScaledVector(UP,lift).normalize()
  const sideways=V().crossVectors(UP,reach).normalize(),lean=(o.phase-.5)*.24
  const spring=(variant-.5)*.51,camber=.36+.25*rand(S,i+835)
  // The first tissue emerges normal to the bark. Its bend is continuous
  // with the midrib at the blade base, rather than a broad wedge on a twig.
  const start=base.clone().addScaledVector(outward,-min(a.r[i]*.24,L*.022))
  const root=t=>start.clone().addScaledVector(outward,pet*t*(1-.73*t))
    .addScaledVector(reach,pet*t*t*.76).addScaledVector(UP,pet*.27*sin(t*PI*.66))
  const collar=root(1),launch=root(1.005).sub(root(.995)).normalize()
  const axis=t=>collar.clone().addScaledVector(launch,blade*t*(1-.53*t))
    .addScaledVector(reach,blade*t*t*.50)
    .addScaledVector(UP,blade*(.065*sin(PI*t)-droop*t*t*t))
    .addScaledVector(sideways,blade*t*t*lean)
  const low=blend([.021,.078,.022],[.073,.129,.025],variant)
  const high=blend([.047,.178,.060],[.151,.289,.060],rand(S,i+310)*.73+.27*tipAge)
  const sheath=blend([.074,.096,.029],[.153,.185,.049],variant)
  const under=blend(high,[.141,.217,.100],.28+.27*variant)
  const midY=.31+.32*rand(S,i+107)
  const outlinePower=.76+.43*rand(S,i+159)
  const meristemColour=(.89+.16*(o.tone||0))*(.92+.08*sin(a.p[i].y*.16))
  // Preserve the sampling rails of a wounded blade as it matures. Its
  // positions may grow; an edge address must never become a different rail.
  const captured=o.sections?.[0]?.site.count
  const shoulder=captured?captured===23:variant>.56&&referenceWidth>.30
  const rich=captured?captured===29:variant>.86&&referenceWidth>.38
  const narrow=captured?captured===17:!shoulder&&a.order>=4&&referenceWidth<.39
  let previous
  const cap=skin.add(start,tint(sheath,.79),.68,0,-.18,o.phase)
  function append(ring){
    if(!previous)skin.seal(cap,ring,true);else skin.link(previous,ring)
    previous=ring
  }
  // Maturing petiole section, genuinely distinct from the flat lamina.
  for(const t of [.38,1]){
    const point=root(t), tangent=root(t+.008).sub(root(t-.008)).normalize()
    const u=V().crossVectors(UP,tangent).normalize(),v=tangent.clone().cross(u)
    const thickness=L*(.018-.006*t)*(1+.23*variant)
    append((t<1?trig:quad).map(([q,h])=>skin.add(point.clone().addScaledVector(u,q*thickness)
      .addScaledVector(v,h*thickness*.91),tint(sheath,.83+.12*h),.53,0,-.13*(1.10-t),o.phase)))
  }
  // A closed epidermis bounded by two perimeter rails, one curved midrib
  // rail and an offset lower rail. Different sampling of edge and spine
  // avoids wasting rings in the nearly flat interior. Zipper shorter rails
  // together in growth order, never duplicate the edge or include a flat card.
  const leafPoint=(t,q,h)=>{
    const point=axis(t),tangent=axis(t+.007).sub(axis(t-.007)).normalize()
    let u=V().crossVectors(UP,tangent)
    if(u.lengthSq()<1e-6)u=sideways.clone()
    u.normalize().applyAxisAngle(tangent,spring+.49*sin(t*PI-.51)*(o.phase-.5)-.32*lean*t)
    const v=tangent.clone().cross(u),mean=sin(PI*t)**outlinePower
    const lobe=mean*(.66+.34*(1-abs(t-midY))*1.38)
    // Retain small living margins without polygonal zigzags at macro.
    const W=width*lobe*(1+.035*cos(t*16+variant*7))
    const flesh=blade*(.0022+.0032*(1-t))*lobe
    const edge=abs(q),asym=lean*q*(.71+.52*sin(PI*t))+q*.069*sin(t*11+o.phase*5)
    const flutter=.026*sin(t*13+variant*5)+.032*cos(t*7.7+o.phase*5)
    const lip=(.014+camber*.019+.028*sin(PI*t))*edge**2
    const rib=blade*.0034*(1-edge)**4*(1-t)**.71
    const cupping=W*(lip+edge**1.6*flutter)+rib
    const point3=point.clone().addScaledVector(u,q*W*(1+asym))
      .addScaledVector(v,cupping+h*flesh*(1+.38*(1-edge)))
      .addScaledVector(tangent,-blade*(.012+.024*variant)*q*q)
    const top=blend(low,high,sat(.52+sin(PI*t)*.51-.15*edge+.24*variant))
    const sides=h<0?blend(top,under,.53):top
    const c=tint(sides,meristemColour*(.92+.16*sin(t*PI)+asym*.22))
    return skin.add(point3,o.fresh?tint(c,1.33):c,.276+.136*(1-edge)+.104*(1-t)+.017*h,q,t,o.phase)
  }
  const end=axis(1),tip=skin.add(end,tint(high,1.03),.237,0,1,o.phase)
  const edgeAt=rich?[.104,.277,.462,.651,.83,.936]:
    shoulder?[.127,.317,.548,.764,.891]:
    narrow?[.204,.487,.781]:[.153,.374,.636,.863]
  const xOffset=(.5-variant)*.045
  // Match the two epidermal centre rails exactly. Independently sampled
  // sheets can cut across each other when the curvature exceeds the small
  // thickness; matching the triangulation gives the two sides a true gap.
  const spineAt=rich?[.17,.39,.65,.876]:narrow?[.49]:[.304,.662]
  const rails=[
    edgeAt,
    spineAt,
    edgeAt.map(t=>t+xOffset*sin(t*PI)),
    spineAt
  ].map((stages,k)=>{
    const [q,h]=quad[k]
    return [[0,previous[k]],...stages.map(t=>[t,leafPoint(t,q,h)]),[1,tip]]
  })
  // Appending B advances the clockwise edge, just like Skin.link, but
  // uses the actual sample time because the two rails have unequal spans.
  for(let k=0;k<4;k++){
    const A=rails[k],B=rails[(k+1)%4]
    let j=0,l=0
    for(;;){
      const p=A[j][1],q=B[l][1],u=A[j+1],v=B[l+1]
      if(u[1]===tip&&v[1]===tip){skin.tri(p,q,tip);break}
      if(v[0]<=u[0]){skin.tri(p,q,v[1]);l++}
      else {skin.tri(p,q,u[1]);j++}
    }
  }
  if(o.phase>.73){line(start,collar,[.33,.61,.24]);line(collar,end,[.24,.61,.3])}
  stats.organs++;stats.leaf=(stats.leaf||0)+1
}

