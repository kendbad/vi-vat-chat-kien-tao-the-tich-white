// Wound and hand witnesses do not stand in for one another. The original
// authored surface must actually appear on the one released Worker piece.
export function certifyWoundRelease({match,grip,wounds,gripRequired,canCatch}){
  const held=grip?match(grip):null;
  if(gripRequired)return held?{...held,held:!!canCatch}:null;
  for(const w of wounds??[]){
    const loose=match(w);
    if(loose)return {...(held?.key===loose.key?held:loose),held:!!canCatch&&held?.key===loose.key};
  }
  return null;
}
