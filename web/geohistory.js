// Resolve sub-cell saddles during packing, not by punching arbitrary holes
// in a finished render mesh. Weakest two-way grain cohesion erodes first.
// All probes read the resulting phase field, including removed material.
export function disambiguate(data,cells) {
  const [nx,ny,nz]=cells,row=nx+1,slab=row*(ny+1);
  let lost=0;
  function remove(a,b){
    const i=data[a]<data[b]?a:b;
    data[i]=-data[i];lost++;
    queue.push(i);
  }
  const queue=[];
  function face(p,a,b){
    const side=data[p]>0;
    if((data[p+a]>0)===side||(data[p+b]>0)===side||(data[p+a+b]>0)!==side)return;
    if(side)remove(p,p+a+b);else remove(p+a,p+b);
  }
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const p=x+y*row+z*slab;
    const side=data[p]>0;
    if(side!==(data[p+1]>0)){face(p,1,row);face(p,1,slab);}
    if(side!==(data[p+row]>0))face(p,row,slab);
  }
  for(let i=0;i<queue.length;i++){
    const p=queue[i];
    for(let a=-1;a<=1;a+=2)for(let b=-1;b<=1;b+=2){
      face(p,a,b*row);face(p,a,b*slab);face(p,a*row,b*slab);
    }
  }
  return lost;
}

// A mined crystal or shale shelf cannot hover once its last solid bond
// breaks. Keep the largest bonded phase; count detached matter separately.
export function connected(data,cells) {
  const [nx,ny]=cells,row=nx+1,slab=row*(ny+1),n=data.length;
  const seen=new Uint8Array(n),q=new Int32Array(n);
  let head=0,tail=0,maxCount=0,start=0;
  function add(i){
    if(data[i]>0&&!seen[i]){seen[i]=1;q[tail++]=i;}
  }
  for(let i=0;i<n;i++)if(data[i]>0&&!seen[i]){
    const base=tail;add(i);
    while(head<tail){
      const p=q[head++];add(p+1);add(p-1);add(p+row);add(p-row);add(p+slab);add(p-slab);
    }
    if(tail-base>maxCount){maxCount=tail-base;start=base;}
  }
  for(let i=0;i<start;i++)data[q[i]]*=-1;
  for(let i=start+maxCount;i<tail;i++)data[q[i]]*=-1;
  return tail-maxCount;
}


// Aerial erosion at the scale of a ridge strips needles, suspended slivers
// and bridges thinner than a load-bearing cross. No matter is added back:
// the opening is restricted to the original positive material. This is
// performed before net extraction so a probe cannot hit an orphaned spur.
export function spall(data,cells) {
  const [nx,ny]=cells,row=nx+1,slab=row*(ny+1);
  const support=new Uint8Array(data.length);
  const N=data.length-slab;
  for(let p=slab;p<N;p++) {
    if(data[p]>0&&data[p-1]>0&&data[p+1]>0&&data[p-row]>0&&
       data[p+row]>0&&data[p-slab]>0&&data[p+slab]>0) {
      support[p]=support[p+1]=support[p-1]=support[p-row]=
        support[p+row]=support[p-slab]=support[p+slab]=1;
    }
  }
  let loss=0;
  for(let i=0;i<data.length;i++)if(data[i]>0&&!support[i]){data[i]*=-1;loss++}
  return loss;
}
