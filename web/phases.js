import {firstPhase,validPhase} from './edits.js';

// View labels only. Persisted dates, model ticks and recorded lineage ids
// are deliberately left in the exact same coordinates as their V9 data.
export const uiPhase=raw=>raw-firstPhase+1;
export const rawPhase=visible=>visible+firstPhase-1;
export const phaseText=raw=>'Mốc '+uiPhase(raw);
export const timelinePosition=(phase,end)=>end<=firstPhase?0:
  Math.max(0,Math.min(100,100*(phase-firstPhase)/(end-firstPhase)));
export function timelineExtent(shown,stats,edits){
  const start=firstPhase,current=validPhase(shown)?shown:start;
  const modelEnd=validPhase(stats?.evolutionEnd)?stats.evolutionEnd:null;
  let nextEvent=null,reachableEnd=modelEnd??start;
  const notice=phase=>{
    if(!validPhase(phase))return;
    reachableEnd=Math.max(reachableEnd,phase);
    if(phase>current&&(nextEvent===null||phase<nextEvent))nextEvent=phase;
  };
  for(const edit of edits??[])notice(edit.at);
  if(stats?.naturalState!=='skipped'&&stats?.naturalState!=='not-scheduled')notice(stats?.naturalAt);
  // Show an already opened older cursor without granting arbitrary idle
  // steps past it. Only the model or a real archived mark opens the future.
  return {start,end:Math.max(current,reachableEnd),modelEnd,reachableEnd,nextEvent,
    settled:modelEnd!==null&&current>=modelEnd&&nextEvent===null};
}

// A stored adult model can be needed for historically accurate geometry.
// It can never grant an unbounded calendar; the next reachable endpoint
// always needs a proven physical change or a saved action.
export const clockExtent=(phase,stats,marks)=>timelineExtent(Math.floor(phase),stats,marks);

// Display names describe each sample's development. Coordinates stay local
// to a family: a stone phase is not the same amount of time as a tree phase.
const stages={
  tree:[[27,'Mầm và rễ đầu'],[54,'Cây non'],[83,'Trưởng thành'],[100,'Cổ thụ'],[140,'Cổ thụ tiếp diễn']],
  plant:[[26,'Chồi non'],[58,'Mở lá'],[80,'Lên nụ'],[100,'Nở hoa'],[140,'Mô tiếp diễn']],
  fantasy:[[28,'Mầm sinh cơ'],[61,'Phân phiến'],[83,'Xòe mang lọc'],[100,'Kỳ trưởng thành'],[140,'Mô tiếp diễn']],
  rock:[[30,'Tầng trầm tích'],[55,'Nén và uốn'],[78,'Lộ khe đá'],[100,'Phong hóa sâu']],
  mineral:[[27,'Mầm khoáng'],[51,'Tăng trưởng mặt'],[80,'Cụm tinh thể'],[100,'Kết tinh muộn']],
  cliff:[[29,'Lớp đá mới'],[55,'Nâng và uốn'],[78,'Tách thớ vách'],[100,'Xói lở vách']],
  dense:[[27,'Mầm bám'],[52,'Rêu lan nền'],[78,'Lá và nấm'],[100,'Thảm nhiều tầng']]
};
export function phaseName(id,point,stats,original=false){
  if(id==='tree'){
    if(Number.isInteger(stats?.growthHaltedAt))return 'Mất rễ sống · ngừng lớn';
    if(stats?.replacements&&stats.leaderMaturity>=.999&&stats.leaderBoughs>=3)return 'Thân mới trưởng thành';
    if(stats?.replacements&&stats.leaderBoughs>=5)return 'Tán mới định hình';
    if(stats?.replacements&&stats.leaderInternodes>39)return 'Thân mới lớn dần';
    if(stats?.crosscuts&&stats?.shoots)return 'Tái sinh từ gốc';
    if(stats?.crosscuts)return 'Gốc còn dấu cắt';
    if(stats?.throughBores)return 'Gỗ quanh lỗ';
    if(stats?.hollows)return 'Thân có hốc';
    if(stats?.lateralShoots)return stats.lateralMaturity>=.999?'Chồi cành đã định hình':'Chồi bên đang lớn trên cành';
    if(stats?.renewalPending)return 'Mắt ngủ dưới vết tỉa';
    if(original&&point<=27)return 'Cây non đã bén rễ';
  }
  if(stats?.renewalBlooms)return 'Hoa mới sau vết tỉa';
  if(stats?.renewalFins)return 'Phiến mới sau vết tỉa';
  if(id==='plant'&&stats?.renewalAwaitingRoot)return 'Mắt ngủ · chờ rễ bám';
  if(stats?.renewalPending)return 'Mắt sống chưa nhú chồi';
  if(Number.isInteger(stats?.adultHaltedAt))return 'Mất mô sống · ngừng lớn';
  if(stats?.adultAge>0)return 'Mô trưởng thành theo lịch cũ';
  if(id==='dense'&&stats?.adultOrgans>0)return 'Thảm sống thay lứa';
  if(typeof stats?.evolution==='string'&&stats.evolution.length<=28)return stats.evolution;
  const family=stages[id];
  return family?.find(([end])=>point<=end)?.[1]??family?.at(-1)?.[1]??'Diễn hóa';
}
export const toolNames={matter:'Đục hốc','bore-through':'Đục xuyên',crosscut:'Cắt ngang'};
export const operationName=(id,tool)=>toolNames[tool]||(['tree','plant','fantasy'].includes(id)?'Tỉa mạch':'Đục mẫu');
export function timeMarks(edits,naturalAt){
  const marks=new Map();
  if(validPhase(naturalAt))marks.set(naturalAt,{phase:naturalAt,natural:true,count:0});
  for(const e of edits){
    if(!validPhase(e.at))continue;
    const item=marks.get(e.at)??{phase:e.at,natural:false,count:0};
    item.count++;
    marks.set(e.at,item);
  }
  return [...marks.values()].sort((a,b)=>a.phase-b.phase);
}
