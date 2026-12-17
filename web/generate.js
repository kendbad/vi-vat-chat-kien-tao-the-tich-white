// The same pure generators run in the module worker or the main-thread
// fallback; no view-dependent generation paths, levels or hand-painted assets.
import { makeField } from './fields.js';
import { makeForm } from './forms.js';
import { generateDense } from './dense.js';
export function generate(id,options,frames){
  if(id==='dense')return generateDense(options);
  const start=performance.now();
  const live=['tree','plant','fantasy'].includes(id);
  const method=live?0:id==='mineral'?2:1;
  const result=(live?makeForm:makeField)(id,{...options,method},frames);
  const elapsed=performance.now()-start;
  result.profile={formMs:elapsed,totalMs:elapsed};
  return result;
}
