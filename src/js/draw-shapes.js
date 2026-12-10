'use strict';

// Кисть для векторных областей: объединение круглых мазков и готовых контуров.
// Временная сетка ограничена размером; в документ уходят только мировые точки.
(() => {
  const AF = window.AF;
  const area = p => p.reduce((s, b, i) => { const a = p[(i + p.length - 1) % p.length]; return s + a[0]*b[1]-b[0]*a[1]; }, 0) / 2;
  const key = p => p[0] + ',' + p[1];
  function trace(edges) {
    const starts = new Map();
    edges.forEach((e, i) => { const k = key(e[0]); if (!starts.has(k)) starts.set(k, []); starts.get(k).push(i); });
    const used = new Set(), loops = [];
    edges.forEach((edge, i) => {
      if (used.has(i)) return;
      const loop = [], first = key(edge[0]); let current = i;
      while (!used.has(current)) {
        used.add(current); const [a, b] = edges[current]; loop.push(a);
        if (key(b) === first) { if (loop.length >= 3) loops.push(loop); break; }
        const options = (starts.get(key(b)) || []).filter(j => !used.has(j));
        if (!options.length) break;
        // Правый поворот отделяет касающиеся по диагонали компоненты.
        options.sort((u, v) => {
          const turn = j => { const c = edges[j][1]; return (Math.atan2(c[1]-b[1], c[0]-b[0])-Math.atan2(b[1]-a[1], b[0]-a[0])+Math.PI*2) % (Math.PI*2); };
          return turn(u)-turn(v);
        });
        current = options[0];
      }
    });
    return loops;
  }

  // Двойной мост соединяет дырку с внешним контуром без изменения заливки.
  // Обычные массивы точек остаются совместимы с существующими .wmap.
  function joinHole(outer, hole) {
    let hi = 0;
    for (let i = 1; i < hole.length; i++) if (hole[i][0] < hole[hi][0]) hi = i;
    const h = hole[hi]; let best = -Infinity, edge = -1;
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i], b = outer[(i+1)%outer.length];
      if ((a[1] > h[1]) === (b[1] > h[1])) continue;
      const x = a[0] + (h[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]);
      if (x <= h[0] && x > best) { best = x; edge = i; }
    }
    if (edge < 0) return outer;
    const p = [+best.toFixed(1), h[1]], ring = hole.slice(hi).concat(hole.slice(0, hi));
    return outer.slice(0, edge+1).concat([p], ring, [h, p], outer.slice(edge+1));
  }

  function stroke(points, radius, w, h, options = {}) {
    if (!points.length || !(radius > 0)) return [];
    const old = options.parts || [], all = points.concat(...old);
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for (const [x,y] of all) { minX=Math.min(minX,x); minY=Math.min(minY,y); maxX=Math.max(maxX,x); maxY=Math.max(maxY,y); }
    const x0 = Math.max(0, Math.floor(minX-radius)), y0 = Math.max(0, Math.floor(minY-radius));
    const x1 = Math.min(w, Math.ceil(maxX+radius)), y1 = Math.min(h, Math.ceil(maxY+radius));
    const step = Math.max(.5, Math.min(2, radius/12), Math.sqrt((x1-x0)*(y1-y0)/500000));
    const gw = Math.ceil((x1-x0)/step), gh = Math.ceil((y1-y0)/step);
    if (gw <= 0 || gh <= 0) return [];
    const grid = new Uint8Array(gw*gh);
    for (const part of old) for (let y=0; y<gh; y++) {
      const wy=y0+(y+.5)*step, xs=[];
      for (let i=0,j=part.length-1;i<part.length;j=i++) {
        const a=part[i],b=part[j];
        if ((a[1]>wy)!==(b[1]>wy)) xs.push(a[0]+(wy-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      xs.sort((a,b)=>a-b);
      for(let i=0;i+1<xs.length;i+=2) {
        const left=Math.min(gw,Math.max(0,Math.ceil((xs[i]-x0)/step-.5)));
        const right=Math.max(0,Math.min(gw,Math.ceil((xs[i+1]-x0)/step-.5)));
        if (right>left) grid.fill(1,y*gw+left,y*gw+right);
      }
    }
    for (let k=0; k<points.length; k++) {
      const a=points[k], b=points[k+1] || a, dx=b[0]-a[0], dy=b[1]-a[1], len=dx*dx+dy*dy;
      for (let y=Math.max(0,Math.floor((Math.min(a[1],b[1])-radius-y0)/step)); y<gh && y0+y*step<=Math.max(a[1],b[1])+radius; y++)
        for (let x=Math.max(0,Math.floor((Math.min(a[0],b[0])-radius-x0)/step)); x<gw && x0+x*step<=Math.max(a[0],b[0])+radius; x++) {
          const wx=x0+(x+.5)*step, wy=y0+(y+.5)*step;
          const t=len ? Math.max(0,Math.min(1,((wx-a[0])*dx+(wy-a[1])*dy)/len)) : 0;
          if ((wx-a[0]-t*dx)**2+(wy-a[1]-t*dy)**2<=radius*radius) grid[y*gw+x]=1;
        }
    }
    if (options.mask) for (let y=0; y<gh; y++) for (let x=0; x<gw; x++) {
      const wx=Math.min(w-1,Math.floor(x0+(x+.5)*step)), wy=Math.min(h-1,Math.floor(y0+(y+.5)*step));
      if (options.mask[wy*w+wx]<128) grid[y*gw+x]=0;
    }
    const edges=[], at=(x,y)=>x>=0&&y>=0&&x<gw&&y<gh&&grid[y*gw+x];
    for (let y=0; y<gh; y++) for (let x=0; x<gw; x++) if (at(x,y)) {
      if (!at(x,y-1)) edges.push([[x,y],[x+1,y]]);
      if (!at(x+1,y)) edges.push([[x+1,y],[x+1,y+1]]);
      if (!at(x,y+1)) edges.push([[x+1,y+1],[x,y+1]]);
      if (!at(x-1,y)) edges.push([[x,y+1],[x,y]]);
    }
    let loops=trace(edges).map(p=>p.map(([x,y])=>[+Math.min(w,x0+x*step).toFixed(1),+Math.min(h,y0+y*step).toFixed(1)]));
    let tolerance=step*.35;
    do {
      loops=loops.map(p=>AF.Countries.simplifyClosed(p,tolerance)); tolerance*=2;
    } while (loops.reduce((n,p)=>n+p.length,0)>1800 && tolerance<radius*2);
    const outers=loops.filter(p=>area(p)>0), holes=loops.filter(p=>area(p)<0);
    return outers.map(p=> {
      for (const hole of holes) if (AF.Region.pointInPoly(p,hole[0][0],hole[0][1])) p=joinHole(p,hole);
      return p;
    });
  }

  // Для обводки моста нет: остаются отдельные внешняя и внутренние кромки.
  function boundaries(points) {
    const edges=points.map((a,i)=>[a,points[(i+1)%points.length]]), keys=new Set(edges.map(([a,b])=>key(a)+'/'+key(b)));
    const boundary=edges.filter(([a,b])=>!keys.has(key(b)+'/'+key(a)));
    return boundary.length===edges.length ? [points] : trace(boundary);
  }
  AF.DrawShapes={ stroke, boundaries };
})();
