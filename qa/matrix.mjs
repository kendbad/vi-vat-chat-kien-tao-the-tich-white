/**
 * Rebuild the independent audit evidence outside the public directory.
 * node qa/matrix.mjs /tmp/matter-validation
 * The one-line result captures signatures for relevant source + geometry.
 * Captures' byte hashes (Mesa-specific) are only compared within one run.
 */
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {ids,modes} from './sample.mjs';
const path=process.argv[2]?resolve(process.argv[2]):mkdtempSync(join(tmpdir(),'vmm-qa-'));
assert(!path.startsWith(resolve('web')+'/')&&path!==resolve('web'),'Keep proof outside the Site');
mkdirSync(path,{recursive:true});
const names=[
 'archive','catalog','dense','edits','engine','fields','forms','generate','geocrystal',
 'geohistory','geomatter','geoskin','geosurface','inspection','living-fibres',
 'living-foliage','living-growth','living-history','living-organs','living-resprout','living-skin','navigation','phases','scrub','studio','wire','worker','vendor/three.module'
].map(name=>'web/'+name+'.js');
const digest=b=>createHash('sha256').update(b).digest('hex');
const sources=()=>Object.fromEntries(names.map(k=>[k,digest(readFileSync(k))]));
const initial=sources();
const fingerprint=digest(JSON.stringify(initial));
console.log('Proof:',path,'source:',fingerprint);
function launch(label,args,direct=false){
  const child=spawnSync(process.execPath,args,{env:{...process.env,MATTER_DIRECT:direct?'1':'0'},encoding:'utf8',maxBuffer:4e6});
  writeFileSync(join(path,label+'.log'),child.stdout+'\n'+child.stderr);
  if(child.error)throw child.error;
  if(child.status!==0)throw Error(label+' failed '+child.stderr);
  console.log(label,'ok');return child.stdout.trim().split('\n');
}
const geometry=launch('geometry',['--expose-gc','qa/geometry.mjs']);
const headline=JSON.parse(geometry.at(-1));
assert.equal(headline.completed,28);assert.equal(headline.failures.length,0);
const specimens={};
for(const line of geometry){
  if(!line.startsWith('geometry '))continue;
  const [,name,seed,raw]=/^geometry (\w+) (\d+) (.*)$/.exec(line);
  const x=JSON.parse(raw);
  specimens[name]??={};
  specimens[name][seed]={shape:x.signature,triangles:x.meshes.reduce((n,y)=>n+y.tris,0),wire:x.wireBytes};
}
launch('worker',['qa/worker.mjs']);
const captures={};
function batch(label,seed,passes,resolution,angle,direct=false){
  const folder=join(path,label),files={};
  const report=launch(label,['qa/render.mjs','all',String(seed),passes.join(','),resolution,'.95',folder,String(angle)],direct);
  for(const id of ids){
    const hashes=new Set();
    for(const pass of passes){
      const filename=[id,seed,pass,angle].join('-')+'.png';
      const image=readFileSync(join(folder,filename));
      assert.equal(image.readUInt32BE(0),0x89504e47);
      assert.equal(image.readUInt32BE(16)+'x'+image.readUInt32BE(20),resolution);
      assert(image.length>2500,'Suspect empty frame '+filename);
      files[filename]=digest(image);
      hashes.add(files[filename]);
    }
    assert.equal(hashes.size,passes.length,'Identical modes '+id);
  }
  captures[label]=files;
  return report;
}
const natural=batch('nominal',1731,[...modes,'edited'],'688x576',0);
batch('direct',1731,['beauty'],'688x576',0,true);
for(const [k,v] of Object.entries(captures.direct))assert.equal(captures.nominal[k],v,'Worker changed pixels '+k);
batch('alt1',9109,['beauty','clay'],'432x420',135);
batch('alt2',32129,['beauty','clay'],'432x420',-103);
const final=sources();
assert.deepEqual(initial,final,'Source changed during run. Re-run after the freeze.');
const proof= {fingerprint,headline,scope:'Offscreen Linux only; no OS browser, UI or iPhone',
  runner:process.version,mesa:natural.slice(0,7).join(' '),specimens,
  shots:Object.fromEntries(Object.entries(captures).map(([k,v])=>[k,Object.keys(v).length]))};
writeFileSync(join(path,'evidence.json'),JSON.stringify({...proof,sources:final,captures},null,2)+'\n');
writeFileSync(join(path,'summary.json'),JSON.stringify(proof,null,2)+'\n');
console.log('Verified',fingerprint,JSON.stringify(proof.shots));
