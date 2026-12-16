import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readdirSync,readFileSync,existsSync,mkdirSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {resolve,relative,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const pkg=JSON.parse(readFileSync('package.json','utf8'));
function files(dir){
  return readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
    .flatMap(f=>{
      if(f.isSymbolicLink()||f.name.startsWith('.'))throw Error('Không đóng gói '+dir+'/'+f.name);
      return f.isDirectory()?files(dir+'/'+f.name):[dir+'/'+f.name];
    });
}
const paths=files('web');
for(const f of ['index.html','app.js','style.css','vendor/THREE-LICENSE.txt','vendor/three.module.js']){
  if(!paths.includes('web/'+f))throw Error('Thiếu '+f);
}
const hash=createHash('sha256');
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(digest('web/vendor/three.module.js')!==pkg.vendor.three.sha256)throw Error('Sai SHA-256 của Three.js');
for(const f of [...paths,'package.json','tools/build.mjs']){
  if(/\.js$/.test(f))execFileSync(process.execPath,['--check',f]);
  hash.update(f+'\0'+digest(f)+'\n');
}
const source=hash.digest('hex');
let commit=process.env.SITE_COMMIT||'';
if(!commit&&existsSync('.git')){
  try{
    const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    if(git('status','--porcelain','--','web','package.json','tools/build.mjs')==='')commit=git('rev-parse','HEAD');
  }catch{}
}
if(commit&&!/^[0-9a-f]{40,64}$/.test(commit))throw Error('Cần SHA đầy đủ của commit đã kiểm');
const out='dist.new';
for(const f of paths){
  const to=out+'/'+relative('web',f);
  mkdirSync(dirname(to),{recursive:true});
  let data=readFileSync(f);
  if(f==='version.js' || f==='web/version.js')data=data.toString().replace('__COMMIT__',commit).replace('__PAYLOAD__',source);
  writeFileSync(to,data);
}
// Only disposable, ignored build outputs are touched by this step.
if(existsSync('dist'))rmSync('dist',{recursive:true,force:true});
renameSync(out,'dist');
console.log(JSON.stringify({files:paths.length,sha256:source,commit,three:pkg.vendor.three.version}));

