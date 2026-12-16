// One current-time model request. Evidence of viable tissue does not
// create a new age regime: only recorded archival options may replay one.
export async function loadAdultFrame({q,request}){
  return {options:q,result:await request(q)};
}
