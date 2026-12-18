// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页「精选推荐」的排序。游戏、小说、漫画三个分区都调这一份，各自只交进来自己的本地记录和候选作品（2026-12-18 店主）。
   有记录（玩过、读过）时按口味排：
   - 记录里每部作品的类型和题材按投入加权：游戏看游玩时长和读过的字数，书看打开过没有和读到的进度。
   - 候选的类型、题材和这份口味越像越靠前。评分和热度只占三成，口味差不多时分高的在前。
   - 玩过、读过的那部不再推荐，库里有但还没碰过的排到最后。
   没有记录时按评分和热度综合排：评分乘以评分人数的对数。同分时人多的靠前；人很少的高分作品压不过公认的好作品。
   只用本地记录和已经取到的公开数据（VNDB、Bangumi），不发请求，不上传 */

/* records：[{tags:[类型或题材的键], weight:投入}]；返回 Map(键 → 权重) */
export function tasteOf(records){
 const taste=new Map();
 for(const r of records||[]){if(!(r.weight>0))continue;for(const k of new Set(r.tags||[]))taste.set(k,(taste.get(k)||0)+r.weight);}
 return taste;
}

/* list：候选作品（原样返回这些对象，只换顺序、去掉读过的）；
   key、tags、score、votes、owned：怎么从一部作品读出编号、类型题材、评分、人数、在不在库里；taste：tasteOf 的结果；done：玩过、读过的编号 */
export function recommend(list,{key,tags,score,votes,owned,taste=new Map(),done=new Set()}){
 const total=[...taste.values()].reduce((a,b)=>a+b,0);
 const fresh=(list||[]).filter(w=>!done.has(key(w)));
 const popular=w=>{const s=score(w),n=votes(w);return (s>0?s:0)*Math.log10((n>0?n:0)+10);};
 const most=Math.max(0,...fresh.map(popular))||1;
 const fit=w=>[...new Set(tags(w)||[])].reduce((a,k)=>a+(taste.get(k)||0),0)/total;
 const rank=w=>total?fit(w)*.7+popular(w)/most*.3:popular(w)/most;
 return fresh.map((w,i)=>({w,i,r:rank(w),own:owned(w)?1:0})).sort((a,b)=>a.own-b.own||b.r-a.r||a.i-b.i).map(x=>x.w);
}
