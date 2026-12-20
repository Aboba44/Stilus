'use strict';

// Кэш только для интерактивных окон. Печать PNG и сохранение по-прежнему
// используют точную геометрию, независимо от положения камеры.
(() => {
  const cache=new WeakMap(), editorCache=new WeakMap(), recent=new Set();
  const frames=new WeakMap();
  const terrainCache=new WeakMap();
  const budget=8*1024*1024; // 32 МиБ RGBA суммарно на карту и местный редактор
  let pixels=0, next=0, worker=null, busy=null, fallback=false, timer=0, idle=0;
  const queue=new Map(), waiting=[];
  const fields=['footprint','blocks','square','houses','yards','hall','objects','bridge','walls','town','houseAssets'];
  function entry(plan,store=cache) {
    let record=store.get(plan);
    if (!record || record.material!==plan.walls?.material ||
        fields.some((key,i)=>record.refs[i]!==plan[key])) {
      if (record) {
        for (const key of ['base','detail']) if (record[key]) release(record[key]);
        queue.delete(record.id);
        record.expired=true;
      }
      record={id:++next,material:plan.walls?.material,refs:fields.map(key=>plan[key])};
      store.set(plan,record);
    }
    return record;
  }
  // Карта и локальный редактор могут быть открыты одновременно. Лист,
  // с которого ушла камера, не должен задерживать текущую улицу.
  function begin(ctx) { frames.set(ctx,new Set()); }
  function end(ctx) {
    const seen=frames.get(ctx);
    if (!seen) return;
    frames.delete(ctx);
    let changed=false;
    for (const [key,job] of queue) if (job.ctx===ctx && !seen.has(key)) {
      queue.delete(key); changed=true;
    }
    if (busy?.ctx===ctx && !seen.has(busy.record.id)) {
      worker?.terminate(); worker=null;
      busy=null; changed=true;
    }
    if (changed) schedule();
  }
  function release(item) {
    if (!recent.delete(item)) return;
    pixels-=item.w*item.h;
    item.src?.close?.();
    item.src=null;
    const owner=item.owner.deref();
    if (owner?.[item.type]===item) owner[item.type]=null;
  }
  function touch(item) { recent.delete(item); recent.add(item); }
  function keep(record,type,src,x,y,scale) {
    if (record[type]) release(record[type]);
    const item={src,x,y,w:src.width,h:src.height,scale,type,owner:new WeakRef(record)};
    record[type]=item;
    pixels+=item.w*item.h; touch(item);
    for (const old of recent) {
      if (pixels<=budget && recent.size<=96) break;
      if (old===item) continue;
      const owner=old.owner.deref();
      // Если на одном экране много крупных городов, не вытесняем их по
      // кругу в неподвижном кадре. Новый зум или сдвиг даст ещё одну попытку.
      if (owner && old.type==='detail') owner.evicted=owner.pose;
      release(old);
    }
    return item;
  }

  function rings(c,group,fill) {
    if (!group?.length) return;
    c.beginPath();
    for (const r of group) {
      c.moveTo(r[0],r[1]);
      for (let i=2;i<r.length;i+=2) c.lineTo(r[i],r[i+1]);
      c.closePath();
    }
    c.fillStyle=fill; c.fill('evenodd');
  }
  // Для ползунка плотности один раз строим фон и изображение с полной
  // застройкой. У каждого пикселя крыши и двора — порог видимости участка.
  // Это только миниатюра, утверждённый город по-прежнему векторный.
  const drafts=new WeakMap();
  function makePreview(plan,lots) {
    const size=Math.min(512,Math.max(128,Math.round(plan.extent*.62)));
    const scale=size/plan.extent, pad=4, n=size+2*pad;
    const c=new OffscreenCanvas(n,n).getContext('2d',{willReadFrequently:true});
    c.setTransform(scale,0,0,scale,pad,pad);
    drawBase(c,plan);
    const rgba=()=>new Uint32Array(c.getImageData(0,0,n,n).data.buffer);
    const vacant=rgba();
    rings(c,lots.map(l=>l.yard),'#938952');
    rings(c,lots.map(l=>l.corners),'#644132');
    const filled=rgba();
    const groups=Array.from({length:100},()=>[]);
    for(const lot of lots) {
      const parcel=lot.corners.slice(0,4).concat(lot.yard.slice(4));
      groups[Math.min(99,Math.floor(lot.rank*100))].push(parcel);
    }
    c.resetTransform(); c.clearRect(0,0,n,n);
    c.setTransform(scale,0,0,scale,pad,pad);
    groups.forEach((group,i)=>rings(c,group,'rgb('+(2*i+1)+',0,0)'));
    const ids=c.getImageData(0,0,n,n).data;
    const rank=new Uint8Array(n*n);
    for (let i=0;i<rank.length;i++) rank[i]=ids[i*4+3]?Math.min(99,ids[4*i]>>1):100;
    return {n,scale,pad,rank,vacant,filled};
  }

  function acceptPreview(plan,density,data) {
    if (data) {
      const size=data.n;
      const rgba=new ImageData(size,size);
      const canvas=new OffscreenCanvas(size,size);
      drafts.set(plan,{...data,rgba,canvas,buffer:new Uint32Array(rgba.data.buffer)});
    }
    const draft=drafts.get(plan);
    if (draft) draft.density=density;
  }
  function releaseDraft(plan) { drafts.delete(plan); }
  function drawBase(c,plan) {
    rings(c,plan.footprint,'#e3c69a');
    rings(c,plan.square,'#faebcf');
    rings(c,plan.blocks,'#b7a772');
    rings(c,plan.hall,'#aa523a');
    if (plan.objects) rings(c,plan.objects.map(o=>o.ring),'#665041');
    if (plan.bridge) rings(c,[plan.bridge.ring],'#866842');
  }
  function overview(plan,record) {
    if (record.base) { touch(record.base); return record.base; }
    const draft=drafts.get(plan);
    const size=Math.min(512,Math.max(128,Math.round(plan.extent*.62)));
    const scale=size/plan.extent, pad=4;
    const canvas=draft?.canvas || new OffscreenCanvas(size+2*pad,size+2*pad);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.setTransform(scale,0,0,scale,pad,pad);
    if (!plan.town) {
      // Сохранённый внешний вид старых городов, включая квадратные крыши.
      const base=record.assets ? {...plan,houseAssets:plan.houseAssets.map((_,i)=>record.assets.has(i))} : plan;
      window.AF.CityPreview.drawPlan(c,base,plan.extent/2,plan.extent/2,plan.extent,0,()=>({overlay:true}));
      return keep(record,'base',canvas,-pad/scale,-pad/scale,scale);
    }
    if (draft) {
      const {density,buffer,rank,vacant,filled,rgba}=draft;
      for (let i=0;i<rank.length;i++) buffer[i]=rank[i]<density?filled[i]:vacant[i];
      c.putImageData(rgba,0,0);
    } else {
      drawBase(c,plan);
      rings(c,plan.yards,'#938952');
      rings(c,record.assets ? plan.houses.filter((_,i)=>!record.assets.has(i)) : plan.houses,'#644132');
    }
    globalThis.AF.CityWalls.draw(c,plan.walls,scale);
    return keep(record,'base',canvas,-pad/scale,-pad/scale,scale);
  }

  function finish(job,src) {
    if (!job || busy!==job) { src.close?.(); return; }
    const {record,x,y,scale}=job;
    busy=null;
    if (!record.expired) {
      keep(record,'detail',src,x,y,scale);
      const notify=record.refresh;
      record.refresh=null;
      if (notify) requestAnimationFrame(notify);
    } else src.close?.();
    schedule();
  }
  function sync(job) {
    const {plan,w,h,x,y,scale,record}=job;
    const canvas=new OffscreenCanvas(w,h);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.setTransform(scale,0,0,scale,-x*scale,-y*scale);
    const copy=record.assets ? {...plan,houseAssets:plan.houseAssets.map((_,i)=>record.assets.has(i))} : plan;
    window.AF.CityPreview.drawPlan(c,copy,plan.extent/2,plan.extent/2,plan.extent,0,()=>({overlay:true}));
    finish(job,canvas);
  }
  function failure(reason) {
    console.warn('Отрисовка города в рабочем потоке недоступна',reason);
    fallback=true;
    worker?.terminate(); worker=null;
    if (busy) sync(busy);
  }
  function start(job) {
    busy=job;
    clearTimeout(idle);
    if (fallback) { sync(job); return; }
    try {
      if (!worker) {
        worker=new Worker('js/city-paint-worker.js');
        worker.onmessage=({data,target})=>{ if(target===worker)finish(busy,data); else data.close(); };
        worker.onerror=event=>{ if(event.target===worker)failure(event.message); };
      }
      const {record,plan,x,y,w,h,scale}=job;
      // Символы рисует окно поверх готового фона. Потоку достаточно знать,
      // какие крыши пропустить. Пути и пользовательские картинки ему не нужны.
      let copy=worker.current===record.id ? null : plan;
      if (copy?.houseAssets) copy={...copy,houseAssets:copy.houseAssets.map((_,i)=>!!record.assets?.has(i))};
      worker.postMessage({plan:copy,x,y,w,h,scale});
      worker.current=record.id;
    } catch (err) { failure(err); }
  }
  function schedule() {
    if (busy) return;
    clearTimeout(timer);
    if (!queue.size) {
      while (waiting.length) waiting.pop()();
      clearTimeout(idle);
      if (worker) idle=setTimeout(()=>{worker.terminate();worker=null;},30000);
      return;
    }
    let job;
    for (const candidate of queue.values()) if (!job || candidate.due<job.due) job=candidate;
    timer=setTimeout(()=>{
      queue.delete(job.record.id);
      start(job);
    },Math.max(0,job.due-performance.now()));
  }
  function whenReady() {
    return (busy || queue.size)?new Promise(resolve=>waiting.push(resolve)):Promise.resolve();
  }
  function covers(image,l,t,r,b) {
    return image && image.x<=l && image.y<=t &&
      image.x+image.w/image.scale>=r && image.y+image.h/image.scale>=b;
  }
  function stamp(ctx,image) {
    touch(image);
    ctx.drawImage(image.src,image.x,image.y,image.w/image.scale,image.h/image.scale);
  }

  function draw(ctx,plan,x,y,size,selection=0,imageFor,refresh) {
    const m=ctx.getTransform(), extent=plan.extent;
    if ((!plan.town && !(plan.houses?.length>=80)) || m.b || m.c || m.a<=0 || m.a!==m.d || !plan.footprint.length) {
      window.AF.CityPreview.drawPlan(ctx,plan,x,y,size,selection,imageFor);
      return;
    }
    const scale=m.a*size/extent;
    const ox=m.e+m.a*(x-size/2), oy=m.f+m.a*(y-size/2);
    const l=Math.max(-3,-ox/scale), t=Math.max(-3,-oy/scale);
    const r=Math.min(extent+3,(ctx.canvas.width-ox)/scale), b=Math.min(extent+3,(ctx.canvas.height-oy)/scale);
    if (r<=l || b<=t) return;
    const store=extent===size?editorCache:cache;
    let record=entry(plan,store);
    const rels=plan.houseAssets;
    const loaded=[];
    if (rels && imageFor) {
      record.indices ??= rels.map((rel,i)=>rel?i:-1).filter(i=>i>=0);
      for (const i of record.indices) {
        const image=imageFor(rels[i]);
        if (image?.width && image.height) loaded.push([i,image]);
      }
    }
    if (loaded.length!==(record.assets?.size || 0) || loaded.some(([i])=>!record.assets.has(i))) {
      if (record.base || record.detail || record.refresh) {
        record.refs=[];
        record=entry(plan,store);
      }
      record.assets=new Set(loaded.map(([i])=>i));
    }
    const detail=record.detail;
    frames.get(ctx)?.add(record.id);
    record.pose=[scale,ox,oy,ctx.canvas.width,ctx.canvas.height].join();
    ctx.save();
    ctx.setTransform(scale,0,0,scale,ox,oy);
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='low';
    if (!covers(detail,l,t,r,b)) {
      if (detail) {
        ctx.save(); ctx.beginPath();
        ctx.rect(l,t,r-l,b-t);
        ctx.rect(detail.x,detail.y,detail.w/detail.scale,detail.h/detail.scale);
        ctx.clip('evenodd');
      }
      stamp(ctx,overview(plan,record));
      if (detail) ctx.restore();
    }
    if (detail) {
      // В покое запечатлённый фрагмент ложится точно на сетку экранных пикселей.
      if (Math.abs(detail.scale-scale)<1e-6)
        ctx.setTransform(scale,0,0,scale,Math.round(ox),Math.round(oy));
      stamp(ctx,detail);
    }
    for (const [i,image] of loaded) {
      window.AF.CityPreview.drawHouseAsset(ctx,plan.houses[i],image);
    }
    if (selection>0) {
      ctx.strokeStyle='#ffcd64'; ctx.lineWidth=selection*extent/size;
      ctx.stroke(window.AF.CityPreview.outline(plan.footprint));
    }
    ctx.restore();

    // Собираем только окно с запасом для сдвига. Даже у столицы на предельном
    // приближении буфер ограничен площадью видимого окна и четырьмя мегапикселями.
    const sw=(r-l)*scale, sh=(b-t)*scale;
    const border=144;
    const factor=Math.min(1,Math.sqrt(4000000/((sw+2*border)*(sh+2*border))));
    const target=scale*factor;
    const valid=item=>item && Math.abs(item.scale/target-1)<.001 && covers(item,l,t,r,b);
    if (valid(detail) || scale<.30 || record.evicted===record.pose) {
      if (queue.delete(record.id)) schedule();
      return;
    }
    record.refresh=refresh;
    if (busy?.record===record && valid(busy) || valid(queue.get(record.id))) return;
    const left=Math.floor(Math.max(-3*target,l*target-border));
    const top=Math.floor(Math.max(-3*target,t*target-border));
    const w=Math.max(1,Math.ceil(Math.min((extent+3)*target,r*target+border))-left);
    const h=Math.max(1,Math.ceil(Math.min((extent+3)*target,b*target+border))-top);
    const due=performance.now()+(detail?65:36);
    queue.set(record.id,{ctx,plan,record,scale:target,x:left/target,y:top/target,w,h,due});
    schedule();
  }

  function preview(canvas,site,plan) {
    const cp=window.AF.CityPreview;
    let terrain=terrainCache.get(site);
    if (!terrain) {
      terrain=new OffscreenCanvas(site.n,site.n);
      cp.drawTerrain(terrain,site);
      terrainCache.set(site,terrain);
    }
    if (canvas.width!==site.n) canvas.width=canvas.height=site.n;
    canvas.getContext('2d').drawImage(terrain,0,0);
    if (!plan.town) {
      cp.drawPlan(canvas.getContext('2d'),plan,site.n/2,site.n/2,site.n-1);
      return;
    }
    const ctx=canvas.getContext('2d');
    ctx.save();
    ctx.translate(.5,.5);
    ctx.scale((site.n-1)/plan.extent,(site.n-1)/plan.extent);
    stamp(ctx,overview(plan,entry(plan)));
    ctx.restore();
  }

  globalThis.AF.CityScreen={draw,preview,whenReady,begin,end,makePreview,acceptPreview,releaseDraft};
})();
