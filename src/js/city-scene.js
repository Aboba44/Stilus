'use strict';

// Собираем новый город слоями, от покрытия улиц до коньков и дымников.
// Границы районов и участки берём из карты, детали восстанавливаем по seed.
(() => {
  const { CityQuarters:zones, CityArt:A, CityGardens:G } = globalThis.AF;
  const ground = {
    homes:'#b9aa79', market:'#ceab7c', craft:'#bca06e', port:'#b5a277',
    poor:'#b39b6b', manor:'#a0aa6c', guard:'#ac9f79', abbey:'#adb278', farms:'#b3ab65'
  };

  function surface(c,plan,s,paths) {
    const { footprint, blocks, plaza, groundPath } = paths;
    if (!plan.footprint.length) return;
    c.save();
    c.clip(footprint,'evenodd');
    c.fillStyle='#e3c69a';
    c.fill(footprint,'evenodd');
    if (s>=1.15) {
      c.fillStyle=A.texture(c,'road');
      c.fill(footprint,'evenodd');
    }
    c.fillStyle=s<1?'#f9ebd1':'#e8d8ba';
    c.fill(plaza,'evenodd');
    if (s>=1.1) {
      c.fillStyle=A.texture(c,'stone');
      c.fill(plaza,'evenodd');
      c.strokeStyle='#a5896359'; c.lineWidth=.28; c.stroke(plaza);
    }
    c.lineJoin='round';
    c.strokeStyle='#8e623c36'; c.lineWidth=2.25;
    c.stroke(blocks);
    c.strokeStyle='#feebc548'; c.lineWidth=1.54;
    c.stroke(blocks);
    c.fillStyle=ground.homes; c.fill(blocks,'evenodd');
    c.save();
    c.clip(blocks,'evenodd');
    for (const {kind,rings} of plan.town.wards) {
      c.fillStyle=ground[kind]; c.fill(groundPath(rings),'evenodd');
    }
    if (s>=.85) {
      c.fillStyle=A.texture(c,'earth');
      c.fill(blocks,'evenodd');
    }
    c.strokeStyle='#78633b2c'; c.lineWidth=2.5;
    c.stroke(blocks);
    c.restore();
    c.strokeStyle='#7454369e'; c.lineWidth=.36;
    c.stroke(blocks);
    c.strokeStyle='#76623d99'; c.lineWidth=.8;
    c.stroke(footprint);
    c.restore();
  }

  function viewport(c) {
    const m=c.getTransform().inverse(), {width:w,height:h}=c.canvas;
    const l=m.e, t=m.f, dx=m.a*w, dy=m.d*h, sx=m.c*h, sy=m.b*w;
    const left=l+Math.min(0,dx)+Math.min(0,sx)-5, right=l+Math.max(0,dx)+Math.max(0,sx)+5;
    const top=t+Math.min(0,dy)+Math.min(0,sy)-5, bottom=t+Math.max(0,dy)+Math.max(0,sy)+5;
    const visible=(x,y,r=0) => x+r>=left && x-r<=right && y+r>=top && y-r<=bottom;
    visible.overlaps=r=>r?.length===8 && !(Math.max(r[0],r[2],r[4],r[6])<left ||
      Math.min(r[0],r[2],r[4],r[6])>right || Math.max(r[1],r[3],r[5],r[7])<top ||
      Math.min(r[1],r[3],r[5],r[7])>bottom);
    return visible;
  }

  // Идентификатор привязан к месту в городе. При расширении плана центр
  // и кварталы смещаются вместе. Отбор по плотности не перекрашивает соседей.
  const frames=new WeakMap();
  function resolve(plan,ring) {
    const cached=frames.get(ring);
    if (cached?.town===plan.town && cached.extent===plan.extent) return cached;
    const f=A.box(ring), [x,y]=f.p(.5,.5), mid=plan.extent/2;
    const kind=zones.index(plan.town)(x,y) || 'homes';
    const id=zones.hash(plan.town.seed,x-mid,y-mid);
    const item={f,x,y,id,kind,radius:f.w+f.h,town:plan.town,extent:plan.extent};
    frames.set(ring,item);
    return item;
  }

  const vegetation = new WeakMap();
  // Временная сетка существует только во время выбора мест. Она учитывает
  // фактическую застройку, свободные входы, каменную стену и ручные правки.
  function grove(plan) {
    const old=vegetation.get(plan);
    const { blocks,houses=[],yards=[],objects=[],walls,extent,town }=plan;
    if (old && old.blocks===blocks && old.houses===houses && old.yards===yards &&
        old.objects===objects && old.walls===walls && old.town===town) return old.trees;
    const n=2*Math.ceil(extent/4)+1, cells=new Uint8Array(n*n), step=extent/(n-1);
    const fill=(rings,value)=>globalThis.AF.CityPreview.fillRings(cells,step,rings,value);
    fill(blocks,1);
    globalThis.AF.CityWalls.reserve(cells,walls,step);
    // Обнуляем участки отдельно. Наложение авторских домов не открывает
    // прогалину, как при заливке нескольких колец по правилу чётности.
    function clear(r) {
      if (r.length!==8) { fill([r],0); return; }
      const [ax,ay,bx,by,cx,cy,dx,dy]=r;
      const left=Math.floor(Math.min(ax,bx,cx,dx)/step);
      const right=Math.ceil(Math.max(ax,bx,cx,dx)/step);
      const top=Math.floor(Math.min(ay,by,cy,dy)/step);
      const bottom=Math.ceil(Math.max(ay,by,cy,dy)/step);
      for (let y=top;y<=bottom;y++) cells.fill(0,y*n+left,y*n+right+1);
    }
    function clearDoor(r) {
      if (r.length!==8) return;
      const [ax,ay,bx,by]=r, length=Math.hypot(bx-ax,by-ay);
      if (!length) return;
      for (let d=0;d<5;d+=.5) {
        const x=Math.round((ax+bx)/(2*step)-(by-ay)*d/length);
        const y=Math.round((ay+by)/(2*step)+(bx-ax)*d/length);
        if (x>=0 && x<n && y>=0 && y<n) cells[y*n+x]=0;
      }
    }
    for (const r of houses) { clear(r); clearDoor(r); }
    for (const r of yards) clear(r);
    for (const {ring} of objects) { clear(ring); clearDoor(ring); }

    const chance={homes:.6,farms:.67,poor:.24,guard:.23,market:.22,craft:.34,manor:.85,abbey:.78,port:.26};
    const trees=[], district=zones.index(town), mid=(n-1)/2;
    const around=[1,-1,n,-n,n+1,n-1,1-n,-n-1];
    // Порядок привязан к центру, включая унаследованный старый город.
    for (let y=mid%2+2;y<n-2;y+=2) for (let x=mid%2+2;x<n-2;x+=2) {
      const id=zones.hash(town.seed^93221,x-mid,y-mid);
      const i=x+(id&1),j=y+(id>>1&1),k=i+j*n;
      if (!cells[k]) continue;
      let space=0;
      for (const d of around) if (cells[k+d]) space++;
      if (space<4) continue;
      const xx=i*step, yy=j*step, kind=district(xx,yy) || 'homes';
      const cluster=zones.hash(town.seed,Math.floor((i-mid)/8),Math.floor((j-mid)/8));
      if ((id>>>10)/4194304 > chance[kind]*(.48+(cluster&15)/13)) continue;
      const r = (.57+((id>>>2)&255)/520)*(space===8?3.42:space>=7?2.25:1.27);
      trees.push({x:xx,y:yy,r,id});
    }
    vegetation.set(plan,{blocks,houses,yards,objects,walls,town,trees});
    return trees;
  }
  function planting(c,plan,s,visible,blocks) {
    if (!plan.blocks.length || !plan.town.wards.length || s<.41) return;
    const trees=grove(plan);
    if (s>=1) {
      // Скопления тёплой травы собирают соседние кроны в общую массу.
      c.save();
      c.clip(blocks,'evenodd');
      c.fillStyle='#69743449';
      c.beginPath();
      for (const {x,y,r} of trees) if (visible(x,y,r*1.6)) {
        c.moveTo(x+r*1.53,y);
        c.arc(x,y,r*1.53,0,Math.PI*2);
      }
      c.fill();
      c.restore();
    }
    for (const {x,y,r,id} of trees) if (visible(x,y,r)) G.tree(c,[x,y],r,id,s);
  }

  function draw(c,plan,s,paths,imageFor,drawHouseAsset) {
    c.lineJoin='round';
    c.lineCap='round';
    surface(c,plan,s,paths);
    const visible=viewport(c), homes=[];
    planting(c,plan,s,visible,paths.blocks);
    const houses=plan.houses||[], yards=plan.yards||[];
    for (let i=0;i<houses.length;i++) {
      const ring=houses[i];
      if (ring.length!==8) {
        c.fillStyle=A.ink;
        c.fill(paths.pathFor([ring],ring));
        continue;
      }
      const yard=yards[i], showHouse=visible.overlaps(ring);
      const showYard=s>=.35 && visible.overlaps(yard);
      if (!showHouse && !showYard) continue;
      const entry=resolve(plan,ring);
      const {f,id,kind}=entry;
      if (showHouse) {
        const rel=plan.houseAssets?.[i], img=rel && imageFor?.(rel);
        if (img?.overlay) { /* пользовательский символ поверх кэша окна */ }
        else if (img?.width && img.height) homes.push({img,ring});
        else if (s<.48) {
          A.shape(c,f.pts,kind==='manor'||kind==='abbey'?'#384953':kind==='market'?'#77372b':'#52392b');
        } else homes.push(entry);
      }
      if (showYard) G.yard(c,resolve(plan,yard).f,kind,id,s);
    }
    for (const {f,kind} of homes) if (f)
      A.shadow(c,f.pts,kind==='manor'?3:kind==='poor'?1.35:2.1,s);
    for (const {f,id,kind,img,ring} of homes) {
      if (img) drawHouseAsset(c,ring,img);
      else A.home(c,f,kind,id,s);
    }
    const {hall,landmark,fair}=globalThis.AF.CityLandmarks;
    for (const ring of plan.hall||[]) if (ring.length===8) {
      const entry=resolve(plan,ring);
      if (!visible(entry.x,entry.y,entry.radius+35)) continue;
      fair(c,plan,paths.plaza,entry.f,entry.id,s);
      hall(c,entry,s);
    }
    for (const obj of plan.objects||[]) {
      const entry=resolve(plan,obj.ring);
      if (visible(entry.x,entry.y,entry.radius)) landmark(c,entry,obj.kind,s);
    }
  }

  // Подложка крупного просмотра. Полуклеточная кайма вокруг воды нужна,
  // чтобы изолиния доходила до края участка. Истинная маска остаётся в site.
  function landscape(canvas,site,extent,contours,groundPath) {
    const n=site.n, size=Math.min(1280,Math.max(880,n*3));
    canvas.width=canvas.height=size;
    const c=canvas.getContext('2d'), step=extent/(n-1);
    const span=extent+step;
    c.scale(size/span,size/span);
    const paper=c.createLinearGradient(0,0,span*.58,span);
    paper.addColorStop(0,'#cfcd98');
    paper.addColorStop(.45,'#d9d2a1');
    paper.addColorStop(1,'#b8bf85');
    c.fillStyle=paper; c.fillRect(0,0,span,span);
    // Только реальный рельеф карты. На равнине не придумываем холмы.
    const heights=site.height, base=heights[site.centerIndex];
    if (heights.some(v=>Math.abs(v-base)>1)) {
      const tile=new OffscreenCanvas(n,n), g=tile.getContext('2d');
      const image=g.createImageData(n,n), data=image.data;
      for (let i=0;i<heights.length;i++) {
        const delta=heights[i]-base;
        data[i*4]=delta<0?250:94;
        data[i*4+1]=delta<0?237:92;
        data[i*4+2]=delta<0?172:68;
        data[i*4+3]=Math.min(60,Math.abs(delta)*1.6);
      }
      g.putImageData(image,0,0); c.drawImage(tile,0,0,span,span);
    }
    c.globalAlpha=.55;
    c.fillStyle=A.texture(c,'earth'); c.fillRect(0,0,span,span);
    c.globalAlpha=1;
    if (!site.water?.some(Boolean)) return;
    // Замыкаем выходящие за край русла за пределами видимого листа.
    // Внешний ряд остаётся пустым, прибой внешнего кольца не попадает в кадр.
    const margin=8, width=n+margin*2, flood=new Uint8Array(width*width);
    for (let y=1;y<width-1;y++) {
      const row=Math.max(0,Math.min(n-1,y-margin))*n;
      for (let x=1;x<width-1;x++)
        flood[y*width+x]=site.water[row+Math.max(0,Math.min(n-1,x-margin))]?1:0;
    }
    const sea=groundPath(contours(flood,Boolean));
    c.save();
    c.translate(-step*(margin-.5),-step*(margin-.5));
    c.scale(step/2,step/2);
    c.lineJoin='round';
    c.strokeStyle='#86613842'; c.lineWidth=5.2; c.stroke(sea);
    c.strokeStyle='#dcca99'; c.lineWidth=3.6; c.stroke(sea);
    c.strokeStyle='#96714d'; c.lineWidth=1.5; c.stroke(sea);
    c.clip(sea,'evenodd');
    const water=c.createLinearGradient(0,0,span*.4,span);
    water.addColorStop(0,'#7db4b0'); water.addColorStop(1,'#568ea0');
    c.fillStyle=water; c.fill(sea,'evenodd');
    for (const [w,col] of [[18,'#a9e1cb44'],[9.5,'#a3d9c6a6'],[3.5,'#c8e6c8c7'],[.91,'#fff2ce']]) {
      c.strokeStyle=col;c.lineWidth=w;c.stroke(sea);
    }
    c.setLineDash([6.4,1.4,1.6,6.5,10,16]);
    c.strokeStyle='#fbf6d285'; c.lineWidth=5.7; c.stroke(sea);
    c.setLineDash([]);
    c.translate(2*margin-1,2*margin-1);
    c.fillStyle=A.texture(c,'water'); c.fillRect(0,0,span,span);
    c.restore();
  }

  globalThis.AF.CityScene={draw,landscape};
})();
