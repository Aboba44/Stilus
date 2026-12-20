/* Линии тока для атласа. Геометрия в координатах климатической сетки общая
 * для камеры, чанков и экспорта. При приближении к основным путям добавляются
 * более короткие. Цвет, толщина и лёд относятся только к отрисовке. */
(() => {
  const AF = window.AF, cache = new WeakMap();
  const NEUTRAL = [170, 182, 177], HALO = [31, 49, 56];
  const BLOCK = 32;

  // Нормальная скорость на общей грани одинакова в обеих клетках.
  // Внутри клетки интерполируем каждую компоненту между её двумя гранями.
  function velocity(f, x, y, out, phase = 0) {
    const gx = Math.floor(x), gy = Math.floor(y);
    if (gx < 0 || gy < 0 || gx >= f.gw || gy >= f.gh) return 0;
    const i = gy*f.gw + gx;
    if (!f.kind[i] || f.kind[i] === AF.OceanFlow.LAKE) return 0;
    const west = gx ? f.east[i-1] : 0, north = gy ? f.south[i-f.gw] : 0;
    out.x = west + (x-gx)*(f.east[i]-west);
    out.y = north + (y-gy)*(f.south[i]-north);
    if (phase && f.swing) {
      const w = gx ? f.swing.east[i-1] : 0, n = gy ? f.swing.south[i-f.gw] : 0;
      out.x += phase * (w + (x-gx)*(f.swing.east[i]-w));
      out.y += phase * (n + (y-gy)*(f.swing.south[i]-n));
    }
    return Math.hypot(out.x,out.y);
  }

  // Шаг короче клетки. При пересечении сразу двух граней проверяем их
  // в том порядке, в котором линия дошла до них. Через закрытый угол не идём.
  function connected(f, x, y, nx, ny) {
    const gx = Math.floor(x), gy = Math.floor(y), ex = Math.floor(nx), ey = Math.floor(ny);
    if (ex < 0 || ey < 0 || ex >= f.gw || ey >= f.gh) return false;
    const dx = ex-gx, dy = ey-gy, i = gy*f.gw+gx;
    const right = (j) => f.links[dx > 0 ? j : j-1] & AF.OceanFlow.EAST;
    const down = (j) => f.links[dy > 0 ? j : j-f.gw] & AF.OceanFlow.SOUTH;
    if (!dx) return !dy || down(i);
    if (!dy) return right(i);
    const tx = ((dx > 0 ? ex : gx)-x)/(nx-x), ty = ((dy > 0 ? ey : gy)-y)/(ny-y);
    if (Math.abs(tx-ty) < 1e-8) return right(i) && down(i) && down(i+dx) && right(i+dy*f.gw);
    return tx < ty ? right(i) && down(i+dx) : down(i) && right(i+dy*f.gw);
  }

  function traceHalf(f, x, y, sign, limit, occupied, seen, bin) {
    const out = [], v = {x:0,y:0};
    let previous = bin(x,y);
    const step = 0.62 * sign;
    for (let k = 0; k < limit; k++) {
      const speed = velocity(f,x,y,v);
      if (speed < 0.022) break;
      const mx = x + step*0.5*v.x/speed, my = y + step*0.5*v.y/speed;
      if (!connected(f,x,y,mx,my)) break;
      const mid = velocity(f,mx,my,v);
      if (mid < 0.022) break;
      const nx = x + step*v.x/mid, ny = y + step*v.y/mid;
      if (!connected(f,x,y,nx,ny)) break;
      const b = bin(nx,ny);
      if (b !== previous && (occupied[b] || seen.has(b))) break;
      seen.add(b); previous = b;
      out.push({ x:nx, y:ny, speed:mid });
      x = nx; y = ny;
    }
    return out;
  }

  function addLevel(f, atlas, level) {
    const gap = Math.max(3, atlas.spacing / (1 << level)), binSize = gap * 0.36;
    const cols = Math.ceil(f.gw/binSize), rows = Math.ceil(f.gh/binSize);
    const occupied = new Uint8Array(cols*rows);
    const bin = (x,y) => Math.floor(y/binSize)*cols + Math.floor(x/binSize);
    function reserve(x,y) {
      const cx = Math.floor(x/binSize), cy = Math.floor(y/binSize);
      for (let row=Math.max(0,cy-1); row<=Math.min(rows-1,cy+1); row++)
        occupied.fill(1,row*cols+Math.max(0,cx-1),row*cols+Math.min(cols,cx+2));
    }
    for (const path of atlas.paths) {
      for (let p=0; p<path.length; p+=4) reserve(path[p],path[p+1]);
    }
    // В каждом окне ищем самый сильный свободный участок: узкая прибрежная
    // ветвь должна попадать в обзор даже между узлами регулярной сетки.
    const size = Math.ceil(gap), seeds = [], v = {x:0,y:0};
    const threshold = [0.19, 0.078, 0.026][level];
    for (let y0=0; y0<f.gh; y0+=size) for (let x0=0; x0<f.gw; x0+=size) {
      let best = threshold, seed = null;
      for (let y=y0; y<Math.min(y0+size,f.gh); y++) for (let x=x0; x<Math.min(x0+size,f.gw); x++) {
        if (occupied[bin(x+0.5,y+0.5)]) continue;
        const speed = velocity(f,x+0.5,y+0.5,v);
        if (speed > best) { best=speed; seed={ x:x+0.5, y:y+0.5, speed }; }
      }
      if (seed) seeds.push(seed);
    }
    seeds.sort((a,b) => b.speed-a.speed);
    const limit = Math.ceil(gap * 6);
    for (const seed of seeds) {
      const start = bin(seed.x,seed.y);
      if (occupied[start]) continue;
      const seen = new Set([start]);
      const front = traceHalf(f,seed.x,seed.y,1,limit,occupied,seen,bin);
      const back = traceHalf(f,seed.x,seed.y,-1,limit,occupied,seen,bin);
      const points = back.reverse().concat(seed,front);
      if (points.length < Math.max(5,gap*0.8)) continue;
      const path = new Float32Array(points.length*4);
      let length = 0;
      for (let k=0; k<points.length; k++) {
        const {x,y,speed} = points[k];
        if (k) length += Math.hypot(x-points[k-1].x,y-points[k-1].y);
        path.set([x,y,length,speed],k*4);
        reserve(x,y);
      }
      atlas.paths.push(path);
      // Короткие участки индексируются по мировым блокам. Для тайла или
      // полосы PNG обходятся только участки в его окрестности.
      for (let a=0; a<path.length-4; a+=64) {
        const b = Math.min(a+64,path.length-4);
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
        for (let p=a; p<=b; p+=4) {
          x0=Math.min(x0,path[p]); x1=Math.max(x1,path[p]);
          y0=Math.min(y0,path[p+1]); y1=Math.max(y1,path[p+1]);
        }
        const part = {path,a,b,level,order:atlas.count++};
        for (let y=Math.floor(y0/BLOCK); y<=Math.floor(y1/BLOCK); y++)
          for (let x=Math.floor(x0/BLOCK); x<=Math.floor(x1/BLOCK); x++) {
            const key = y*atlas.cols+x;
            if (!atlas.blocks.has(key)) atlas.blocks.set(key,[]);
            atlas.blocks.get(key).push(part);
          }
      }
    }
  }

  // Та же дискретная шкала нужна тайловому кэшу при увеличении более 100%.
  function pixelSize(stride, screenPx) {
    if (!(screenPx > 0) || screenPx >= 1) return stride;
    return Math.max(0.25, 2 ** Math.ceil(Math.log2(screenPx))) * stride;
  }

  function atlasFor(f, cl) {
    let atlas = cache.get(f);
    if (!atlas) {
      atlas = { spacing:Math.max(8,Math.min(f.gw,f.gh)/10), cols:Math.ceil(f.gw/BLOCK),
        paths:[], blocks:new Map(), levels:0, count:0,
        unrated:f !== cl.ocean && f.kind.some((kind,i) => kind && kind !== AF.OceanFlow.LAKE && (!cl.sst || cl.land[i])) };
      cache.set(f,atlas);
    }
    return atlas;
  }

  function colors(palette) {
    const lightSea = (palette.seaDeep[0]*0.21 + palette.seaDeep[1]*0.72 + palette.seaDeep[2]*0.07)>155;
    const tint = rgb => rgb.map(v => Math.round(lightSea ? v*0.80 : v*0.74+255*0.26));
    return { cold:tint(palette.currentCold), warm:tint(palette.currentWarm), neutral:NEUTRAL };
  }

  function draw(doc, layer, width, height, wx, wy, stride, screenPx) {
    const cl = doc.climate, f = AF.OceanFlow.forMap(doc.oceanSource || doc);
    const atlas = atlasFor(f,cl), inks = colors(doc.colors);
    const ramp = ink => Array.from({length:9}, (_,k) => ink.map((v,c) => NEUTRAL[c]+(v-NEUTRAL[c])*k/8));
    const warm = ramp(inks.warm), cold = ramp(inks.cold);
    const cell = cl.cell, pixel = pixelSize(stride,screenPx), spacing = atlas.spacing*cell/pixel;
    const level = spacing >= 145 ? 2 : spacing >= 65 ? 1 : 0;
    while (atlas.levels <= level) addLevel(f,atlas,atlas.levels++);
    const unit = pixel/stride, pad = 10*pixel + stride;
    const block = cell*BLOCK;
    const parts = new Set();
    for (let y=Math.max(0,Math.floor((wy-pad)/block)); y<=Math.min(Math.ceil(f.gh/BLOCK)-1,Math.floor((wy+height*stride+pad)/block)); y++)
      for (let x=Math.max(0,Math.floor((wx-pad)/block)); x<=Math.min(atlas.cols-1,Math.floor((wx+width*stride+pad)/block)); x++) {
        const bucket = atlas.blocks.get(y*atlas.cols+x);
        if (bucket) for (const p of bucket) if (p.level <= level) parts.add(p);
      }
    let bb = null;
    function stroke(ax,ay,bx,by,r,ink) {
      const dx=bx-ax, dy=by-ay, len2=dx*dx+dy*dy;
      const outer=r+0.85*unit, pad=outer+0.5;
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx)-pad)), x1=Math.min(width-1,Math.floor(Math.max(ax,bx)+pad));
      const y0=Math.max(0,Math.ceil(Math.min(ay,by)-pad)), y1=Math.min(height-1,Math.floor(Math.max(ay,by)+pad));
      if (x0>x1 || y0>y1) return;
      if (!bb) bb={x0,y0,x1:x1+1,y1:y1+1};
      else { bb.x0=Math.min(bb.x0,x0); bb.x1=Math.max(bb.x1,x1+1); bb.y0=Math.min(bb.y0,y0); bb.y1=Math.max(bb.y1,y1+1); }
      for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
        const t=len2 ? Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/len2)) : 0;
        const ex=x-ax-t*dx, ey=y-ay-t*dy, dist=Math.sqrt(ex*ex+ey*ey);
        const inner=Math.max(0,Math.min(1,r+0.5-dist)), edge=Math.max(0,Math.min(1,outer+0.5-dist));
        const alpha=0.96*inner + 0.6*(edge-inner), idx=(y*width+x)*4;
        if (Math.round(alpha*255)<=layer[idx+3]) continue;
        const blend=0.96*inner/alpha;
        for (let c=0;c<3;c++) layer[idx+c]=HALO[c]+(ink[c]-HALO[c])*blend;
        layer[idx+3]=Math.round(alpha*255);
      }
    }
    // Стабильный порядок перекрытия на стыке любых прямоугольников.
    const ordered = [...parts].sort((a,b) => a.order-b.order);
    for (const {path,a,b} of ordered) {
      const pitch = 66*pixel/cell, length=path[path.length-2], first=Math.min(pitch*0.65,length*0.55);
      for (let p=a;p<b;p+=4) {
        const ax=(path[p]*cell-wx)/stride, ay=(path[p+1]*cell-wy)/stride;
        const bx=(path[p+4]*cell-wx)/stride, by=(path[p+5]*cell-wy)/stride;
        if (Math.max(ax,bx)<-10 || Math.max(ay,by)<-10 || Math.min(ax,bx)>width+10 || Math.min(ay,by)>height+10) continue;
        const gx=Math.floor((path[p]+path[p+4])*0.5), gy=Math.floor((path[p+1]+path[p+5])*0.5);
        const i=gy*cl.gw+gx, speed=path[p+3];
        const radius=(0.52+1.7*speed/(speed+0.9))*unit;
        const rated = cl.sst && !cl.land[i];
        let ink=inks.neutral;
        if (rated) {
          const normal=cl.ocean ? AF.Climate.surfaceTemperature(cl,i,-1,true) :
            AF.Climate.seaTempAt(AF.Climate.latitudeAt(gy,cl.gh,cl.equator,cl.band),cl.version>=2 ? cl.heat : 0);
          const anomaly=cl.sst[i]-normal;
          const amount = Math.min(8,Math.max(0,Math.ceil((Math.abs(anomaly)-0.5)*8)));
          if (amount) ink=(anomaly>0 ? warm : cold)[amount];
        }
        const s=path[p+2], end=path[p+6];
        if (rated) stroke(ax,ay,bx,by,radius,ink);
        else {
          const dash = 5*pixel/cell;
          for (let k=Math.floor(s/dash); k*dash<end; k++) {
            if (k%2) continue;
            const lo=Math.max(0,(k*dash-s)/(end-s)), hi=Math.min(1,((k+1)*dash-s)/(end-s));
            stroke(ax+lo*(bx-ax),ay+lo*(by-ay),ax+hi*(bx-ax),ay+hi*(by-ay),radius,ink);
          }
        }
        const marker=first+Math.max(0,Math.ceil((s-first)/pitch))*pitch;
        if (marker>=end || end===s) continue;
        const t=(marker-s)/(end-s), x=ax+t*(bx-ax), y=ay+t*(by-ay);
        const ds=(end-s)*cell/stride, ux=(bx-ax)/ds, uy=(by-ay)/ds;
        const head=4.1*unit+radius;
        for (const sign of [-1,1])
          stroke(x,y,x-head*(ux+sign*0.64*uy),y-head*(uy-sign*0.64*ux),radius*0.8,ink);
      }
    }
    return {layer,bb};
  }
  function hasUnratedWater(doc) {
    return atlasFor(AF.OceanFlow.forMap(doc),doc.climate).unrated;
  }
  function inspect(doc,x,y) {
    const f=AF.OceanFlow.forMap(doc), cell=doc.climate.cell, gx=x/cell, gy=y/cell;
    const vector={x:0,y:0}, speed=velocity(f,gx,gy,vector);
    const path=[];
    if (speed >= 0.025) {
      const bin=(a,b)=>Math.floor(b)*f.gw+Math.floor(a);
      const seen=new Set([bin(gx,gy)]);
      const limit=Math.min(2000,2*Math.max(f.gw,f.gh));
      function half(sign) {
        const result=[];
        let px=x, py=y;
        for (const p of traceHalf(f,gx,gy,sign,limit,[],seen,bin)) {
          const nx=p.x*cell, ny=p.y*cell;
          const steps=Math.max(1,Math.ceil(2*Math.hypot(nx-px,ny-py)));
          for (let j=1;j<=steps;j++) {
            const sx=Math.floor(px+(nx-px)*j/steps), sy=Math.floor(py+(ny-py)*j/steps);
            if (sx<0 || sy<0 || sx>=doc.w || sy>=doc.h || doc.mask[sy*doc.w+sx]>=128) return result;
          }
          result.push([nx,ny]); px=nx; py=ny;
        }
        return result;
      }
      const forward=half(1);
      path.push(...half(-1).reverse(),[x,y],...forward);
    }
    return {vector,speed,path};
  }
  function monthlyCurrent(doc, x, y, month) {
    const f = AF.OceanFlow.forMap(doc), cell = doc.climate.cell;
    if (!f?.swing || month < 0) return null;
    const vector = { x: 0, y: 0 };
    const speed = velocity(f, x / cell, y / cell, vector, AF.Climate.seasonPhase(month));
    return { speed, vector };
  }
  AF.OceanAtlas = { draw, pixelSize, colors, hasUnratedWater, inspect, monthlyCurrent };
})();
