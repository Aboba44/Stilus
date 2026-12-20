'use strict';

// У старых городов сохранены площадные контуры. При первой правке дороги
// восстанавливаем оси и принадлежность клеток. Исходный план остаётся основой.
(() => {
  const id = () => crypto.randomUUID();
  const api = () => (typeof window === 'undefined' ? self : window).AF.CityPreview;
  const point = (x, y) => ({ x, y });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function project(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy || 1)));
    return point(a.x + t*dx, a.y + t*dy);
  }
  function thin(mask, n) {
    const offsets = [-n, 1-n, 1, n+1, n, n-1, -1, -n-1];
    let changed;
    do {
      changed = false;
      for (const pass of [0, 1]) {
        const drop = [];
        for (let k = n+1; k < mask.length-n-1; k++) {
          if (!mask[k]) continue;
          const s = offsets.map(d => mask[k+d]);
          const count = s.reduce((a,b) => a+b, 0);
          if (count < 2 || count > 6 || s.filter((v,i) => !v && s[(i+1)%8]).length !== 1) continue;
          const [a,b,c,d] = [s[0],s[2],s[4],s[6]];
          if (pass ? (a*b*d || a*c*d) : (a*b*c || b*c*d)) continue;
          drop.push(k);
        }
        if (drop.length) changed = true;
        for (const k of drop) mask[k] = 0;
      }
    } while (changed);
  }

  function extract(plan, site) {
    if (plan.network) return plan.network;
    const { n } = site, step = plan.extent/(n-1);
    const base = { footprint: plan.footprint, blocks: plan.blocks, square: plan.square };
    const { cells } = api().editGrid({ ...base, extent: plan.extent }, site);
    const mask = Uint8Array.from(cells, v => Number(v === 2));
    mask.fill(0,0,n);mask.fill(0,mask.length-n);
    for(let y=1;y<n-1;y++){mask[y*n]=0;mask[y*n+n-1]=0;}
    const width = Uint16Array.from(mask, v => v ? n : 0);
    for (let i=n; i<cells.length; i++) if (width[i]) width[i]=1+Math.min(width[i-1],width[i-n]);
    for (let i=cells.length-n-1; i>=0; i--) if (width[i]) width[i]=Math.min(width[i],width[i+1]+1,width[i+n]+1);
    thin(mask,n);
    const links = new Map();
    for (let k=n+1;k<mask.length-n-1;k++) if(mask[k]) {
      const adj = [-1,1,-n,n].filter(d => mask[k+d]).map(d => k+d);
      for(const y of [-n,n]) for(const x of [-1,1]) if(mask[k+x+y] && !mask[k+x] && !mask[k+y]) adj.push(k+x+y);
      links.set(k,adj);
    }
    const nodes = {}, roads = [], beds = {}, visited = new Set();
    const owner = new Int32Array(cells.length), queue = [];
    const key = (a,b) => Math.min(a,b)*cells.length+Math.max(a,b);
    const pos = k => point((k%n)*step,Math.floor(k/n)*step);
    function trace(a,b) {
      if(visited.has(key(a,b))) return;
      const chain=[a];
      let last=a, k=b;
      while(!visited.has(key(last,k))) {
        visited.add(key(last,k)); chain.push(k);
        const next=links.get(k);
        if(next.length!==2 || k===a) break;
        const following=next.find(v=>v!==last); last=k; k=following;
      }
      const path=[chain[0]];
      let first=0;
      for(let i=2;i<chain.length;i++){
        const start=pos(chain[first]), end=pos(chain[i]);
        if(dist(start,end)>18 || chain.slice(first+1,i).some(q=>dist(pos(q),project(pos(q),start,end))>1.3)){
          path.push(chain[i-1]); first=i-1;
        }
      }
      path.push(chain.at(-1));
      const name='r'+roads.length;
      const sizes=chain.map(q=>width[q]).sort((a,b)=>a-b);
      roads.push({id:name, nodes:path.map(q=>{const name='n'+q; nodes[name]??=pos(q); return name;}),
        width:Math.min(40,Math.max(2,(2*sizes[Math.floor(sizes.length/2)]-1)*step))});
      beds[name]=[];
      for(const q of chain) if(!owner[q]) {owner[q]=roads.length;queue.push(q);}
    }
    for(const [k,adj] of links) if(adj.length!==2) for(const b of adj) trace(k,b);
    for(const [k,adj] of links) for(const b of adj) trace(k,b);
    for(let i=0;i<queue.length;i++) for(const d of [-1,1,-n,n]){
      const k=queue[i]+d;
      if(cells[k]===2 && !owner[k]) {owner[k]=owner[queue[i]];queue.push(k);}
    }
    for(let k=0;k<owner.length;k++){
      if(!owner[k]) continue;
      const start=k, index=owner[k];
      while(k+1<owner.length && owner[k+1]===index) k++;
      beds[roads[index-1].id].push(start,k+1);
    }
    const plazas=plan.square.map((ring,i)=>({id:'p'+i,ring}));
    const net={n,base,nodes,roads,beds,plazas};
    if(plan.bridge) {
      const ring=plan.bridge.ring;
      net.bridgeWidth=Math.hypot(ring[0]-ring[2],ring[1]-ring[3]);
      const initial=Object.entries(nodes);
      net.bridgeEnds=[0,4].map(i=>{
        const p=point((ring[i]+ring[i+2])/2,(ring[i+1]+ring[i+3])/2);
        const name=id();nodes[name]=p;
        const near=initial.filter(([,q])=>dist(p,q)<20 && [0.25,.5,.75,1].every(t=>
          site.land[Math.round((p.y+(q.y-p.y)*t)/step)*n+Math.round((p.x+(q.x-p.x)*t)/step)]))
          .sort((a,b)=>dist(p,a[1])-dist(p,b[1]))[0];
        if(near) roads.push({id:id(),nodes:[name,near[0]],width:net.bridgeWidth,approach:true});
        return name;
      });
    }
    return net;
  }
  // Все оси проходят через общие узлы, включая внутренние узлы плавных улиц.
  function segment(net,road,i) {
    const at=k=>net.nodes[road.nodes[Math.max(0,Math.min(road.nodes.length-1,k))]];
    const a=at(i-1), b=at(i);
    if(!road.curved || road.nodes.length<3)return [a,b];
    const prev=at(i-2),next=at(i+1),out=[a];
    const steps=Math.max(3,Math.min(24,Math.ceil(dist(a,b)/4)));
    for(let k=1;k<steps;k++){
      const t=k/steps,u=1-t;
      const value=axis=>a[axis]*u*u*(1+2*t)+b[axis]*t*t*(3-2*t)
        +(b[axis]-prev[axis])*u*u*t/2-(next[axis]-a[axis])*u*t*t/2;
      out.push(point(value('x'),value('y')));
    }
    out.push(b);return out;
  }
  function route(net,road) {
    const path=[net.nodes[road.nodes[0]]];
    for(let i=1;i<road.nodes.length;i++) path.push(...segment(net,road,i).slice(1));
    return path;
  }
  function bridgeRing(net) {
    const [a,b]=net.bridgeEnds.map(k=>net.nodes[k]), len=dist(a,b);
    if(len<1) return null;
    const dx=(b.y-a.y)*net.bridgeWidth/(2*len),dy=(a.x-b.x)*net.bridgeWidth/(2*len);
    return [a.x+dx,a.y+dy,a.x-dx,a.y-dy,b.x-dx,b.y-dy,b.x+dx,b.y+dy];
  }
  function rebuild(plan,net) {
    const n=net.n, extent=plan.extent, step=extent/(n-1);
    const site={n,land:new Uint8Array(n*n).fill(1)};
    const {cells}=api().editGrid({...net.base,extent},site);
    const live=new Map(net.roads.map(r=>[r.id,r]));
    for(const [id,spans] of Object.entries(net.beds)) {
      if(live.has(id) && !live.get(id).changed) continue;
      for(let i=0;i<spans.length;i+=2) cells.fill(1,spans[i],spans[i+1]);
    }
    for(let i=0;i<cells.length;i++) if(cells[i]===3) cells[i]=1;
    for(const road of net.roads) {
      if(!road.changed && (net.beds[road.id] || road.approach)) continue;
      const line=route(net,road), rad=road.width/2;
      for(let j=1;j<line.length;j++){
        const a=line[j-1], b=line[j];
        const left=Math.max(1,Math.floor((Math.min(a.x,b.x)-rad)/step));
        const right=Math.min(n-2,Math.ceil((Math.max(a.x,b.x)+rad)/step));
        const top=Math.max(1,Math.floor((Math.min(a.y,b.y)-rad)/step));
        const bottom=Math.min(n-2,Math.ceil((Math.max(a.y,b.y)+rad)/step));
        for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++){
          const p=point(x*step,y*step);
          if(dist(p,project(p,a,b))<=rad) cells[y*n+x]=2;
        }
      }
    }
    const square=net.plazas.map(p=>p.ring);
    const fill=api().editGrid({extent,footprint:[],blocks:[],square},site).cells;
    for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++)if(fill[y*n+x])cells[y*n+x]=3;
    const baked=api().geometry(cells);
    const scaled=rings=>step===2?rings:rings.map(r=>r.map(v=>v*step/2));
    const result={...plan,footprint:scaled(baked.footprint),blocks:scaled(baked.blocks),extent,square,network:net};
    if(net.bridgeEnds && plan.bridge) {
      const ring=bridgeRing(net);
      if(!ring || ring.some(v=>v<0 || v>extent)) return plan;
      result.bridge={...plan.bridge,ring};
    }
    return result;
  }
  function valid(net,e) {
    if(net===undefined)return true;
    const coord=v=>Number.isFinite(v)&&v>=0&&v<=e;
    const ring=r=>Array.isArray(r)&&r.length>=6&&r.length%2===0&&r.every(coord);
    const name=s=>typeof s==='string'&&/^[\w-]{1,80}$/.test(s)&&!Object.hasOwn(Object.prototype,s);
    if(!net||!Number.isInteger(net.n)||net.n<3||net.n>801||!net.base||
      ![net.base.footprint,net.base.blocks,net.base.square].every(list=>Array.isArray(list)&&list.every(ring))||
      !net.nodes||!Object.entries(net.nodes).every(([k,p])=>name(k)&&p&&coord(p.x)&&coord(p.y)))return false;
    const node=k=>name(k)&&Object.hasOwn(net.nodes,k);
    return Array.isArray(net.roads)&&net.roads.every(r=>r&&name(r.id)&&Array.isArray(r.nodes)&&r.nodes.length>=2&&r.nodes.every(node)&&
      Number.isFinite(r.width)&&r.width>=1&&r.width<=60)&&new Set(net.roads.map(r=>r.id)).size===net.roads.length&&
      net.beds&&Object.entries(net.beds).every(([k,s])=>name(k)&&Array.isArray(s)&&s.length%2===0&&
        s.every((v,i)=>Number.isInteger(v)&&v>=0&&v<=net.n**2&&(!i||v>=s[i-1])))&&
      Array.isArray(net.plazas)&&net.plazas.every(p=>p&&name(p.id)&&ring(p.ring))&&
      (!net.bridgeEnds||(Array.isArray(net.bridgeEnds)&&net.bridgeEnds.length===2&&net.bridgeEnds.every(node)&&
        Number.isFinite(net.bridgeWidth)&&net.bridgeWidth>0&&net.bridgeWidth<=60));
  }
  const apiCityNetwork = {extract,rebuild,project,dist,route,segment,bridgeRing,valid};
  if (typeof window !== 'undefined') window.AF.CityNetwork = apiCityNetwork;
  else if (typeof module !== 'undefined') module.exports = apiCityNetwork;
  else self.AF.CityNetwork = apiCityNetwork;
})();
