// Stable identity of real closed Bích Tuyền organs, not of the fused
// limestone / moss substrate. Face intervals are index-buffer offsets and
// are carried as ordinary mesh metadata across the Worker wire.
const keyPattern=/^(?:(?:frond|curl|blade|cup|renew):\d+:\d+|sprout:(?:old|new):\d+:\d+|runner:\d+)$/;
export const validDenseOrganKey=key=>typeof key==='string'&&key.length<=64&&keyPattern.exec(key)?.[0]===key;
export function denseOrganAtHit(hit){
  const face=hit?.faceIndex,mesh=hit?.object,ranges=mesh?.userData?.denseOrgans;
  if(!Number.isSafeInteger(face)||face<0||!mesh?.isMesh||!mesh.geometry?.index||
     !Array.isArray(ranges)||3*face>=mesh.geometry.index.count)return null;
  const offset=3*face;
  let lo=0,hi=ranges.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1,[from,to,key]=ranges[mid];
    if(offset<from)hi=mid;
    else if(offset>=to)lo=mid+1;
    else return validDenseOrganKey(key)?key:null;
  }
  return null;
}
