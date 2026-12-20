'use strict';

(() => {
  const api = () => window.AF.CityPreview;
  function hit(r, x, y) {
    let inside = false;
    for (let i=0, j=r.length-2; i<r.length; j=i, i+=2) {
      if ((r[i+1]>y) !== (r[j+1]>y) && x < r[j]+(r[i]-r[j])*(y-r[j+1])/(r[i+1]-r[j+1])) inside=!inside;
    }
    return inside;
  }
  const rectangle = (x,y,w,h) => [x,y,x+w,y,x+w,y+h,x,y+h];
  function centre(ring) {
    let x=0, y=0;
    for(let i=0;i<ring.length;i+=2) { x+=ring[i]; y+=ring[i+1]; }
    return {x:2*x/ring.length, y:2*y/ring.length};
  }
  function records(plan) {
    return (plan.houses || []).map((house,i)=>({house, yard:plan.yards?.[i],
      asset:plan.houseAssets?.[i], locked:plan.houseLocks?.[i] || !!plan.houseAssets?.[i]}));
  }
  function housing(plan,rows) {
    const ordered=rows.filter(row=>row.yard).concat(rows.filter(row=>!row.yard));
    const result={...plan,houses:ordered.map(r=>r.house),yards:ordered.filter(r=>r.yard).map(r=>r.yard)};
    if(ordered.some(r=>r.asset)) result.houseAssets=ordered.map(r=>r.asset || null);
    else delete result.houseAssets;
    if(ordered.some(r=>r.locked)) result.houseLocks=ordered.map(r=>!!r.locked);
    else delete result.houseLocks;
    return result;
  }
  function containsLot(area, ring) {
    for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
      const steps=Math.max(1,Math.ceil(Math.hypot(ring[i]-ring[j],ring[i+1]-ring[j+1])/2));
      for(let k=0;k<steps;k++) if(!hit(area,ring[j]+(ring[i]-ring[j])*k/steps,ring[j+1]+(ring[i+1]-ring[j+1])*k/steps))return false;
    }
    return true;
  }
  // При застройке проверяем только соседние владения. Размер ячейки
  // ограничивает число записей и для произвольного масштаба ручной карты.
  function occupancy(extent,used,overlaps) {
    const size=Math.max(14,extent/128), buckets=new Map();
    function visit(box,add) {
      const tx=Math.floor(box.right/size), ty=Math.floor(box.bottom/size);
      for (let j=Math.floor(box.top/size);j<=ty;j++)
        for (let i=Math.floor(box.left/size);i<=tx;i++) {
          const key=j*130+i, group=buckets.get(key);
          if (add) {
            if (group) group.push(box);
            else buckets.set(key,[box]);
          } else if (group) for (const other of group) if (overlaps(box,other)) return true;
        }
      return false;
    }
    for (const other of used) visit(other,true);
    return box=>{
      if (visit(box,false)) return false;
      visit(box,true);
      return true;
    };
  }
  function fill(plan,site,area,seed,density,rebuild,overlaps,shape) {
    const rows=records(plan);
    const kept=rows.filter(r=>!rebuild || r.locked || !containsLot(area,r.house) || (r.yard && !containsLot(area,r.yard)));
    const grid=api().editGrid(plan,site), {cells,step}=grid, n=site.n;
    for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++) {
      const k=y*n+x;
      if(!cells[k] && site.land[k] && hit(area,x*step,y*step))cells[k]=1;
    }
    window.AF.CityWalls.reserve(cells,plan.walls,step);
    const geometry=api().geometry(cells);
    if(step!==2) geometry.blocks=geometry.blocks.map(r=>r.map(v=>v*step/2));
    const lots=api().streetLots({...geometry,town:plan.town,hall:plan.hall},grid,seed);
    const used=[...kept.flatMap(r=>[r.house,r.yard]),...(plan.objects||[]).map(o=>o.ring),
      ...(plan.hall||[]),plan.bridge?.ring,...(plan.reservedLots||[])].filter(Boolean).map(shape);
    const added=[],reserve=occupancy(plan.extent,used,overlaps);
    let random=seed>>>0;
    for(const lot of lots) {
      random=(Math.imul(random,1664525)+1013904223)>>>0;
      if(random/4294967296>=density/100 || !containsLot(area,lot.house) || !containsLot(area,lot.yard))continue;
      const parcel=shape(lot.house.slice(0,4).concat(lot.yard.slice(4)));
      if(reserve(parcel))added.push(lot);
    }
    const keptSet=new Set(kept);
    return {plan:added.length || kept.length!==rows.length ? housing(plan,[...added,...kept]) : plan,
      added:added.map(r=>r.house), removed:rows.filter(r=>!keptSet.has(r)).map(r=>r.house)};
  }
  window.AF.CityDistrict={rectangle,centre,records,housing,hit,fill,occupancy};
})();
