'use strict';

// Вид сверху. Все размеры в единицах плана. Свет падает слева сверху,
// контуры и мелочи не зависят от порядка вывода домов и номера чанка.
(() => {
  const tau = Math.PI * 2;
  const ink = '#49382e';
  // Тень, полутон, свет и блик. Палитра общая для малых крыш и зданий.
  const materials = {
    tile:   ['#713a31','#aa5035','#da7750','#ffd094'],
    clay:   ['#784233','#af6344','#de9056','#ffdaa0'],
    timber: ['#5e4536','#8b6546','#ae8359','#e0bc7d'],
    straw:  ['#8a6038','#bf8b48','#e2b263','#ffe29a'],
    slate:  ['#344354','#526275','#79899a','#c9ced0'],
    copper: ['#275254','#427970','#6ea795','#c7dfb6']
  };
  function dice(value) {
    return () => {
      value = (Math.imul(value,1664525)+1013904223) >>> 0;
      return value/4294967296;
    };
  }

  function line(c,a,b,color,width) {
    c.beginPath(); c.moveTo(a[0],a[1]); c.lineTo(b[0],b[1]);
    c.lineWidth = width; c.strokeStyle = color; c.stroke();
  }
  function shape(c,pts,fill,stroke,width) {
    c.beginPath();
    for (let i=0; i<pts.length; i++) {
      const p = pts[i];
      if (!i) c.moveTo(p[0],p[1]);
      else c.lineTo(p[0],p[1]);
    }
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }
  function dot(c,p,r,fill,stroke,width) {
    c.beginPath(); c.arc(p[0],p[1],r,0,tau);
    c.fillStyle = fill; c.fill();
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }
  function offset(p,x,y) { return [p[0]+x,p[1]+y]; }
  function dist(a,b) { return Math.hypot(a[0]-b[0],a[1]-b[1]); }
  function mix(a,b,t) { return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t]; }
  // Билинейные координаты сохраняют косые межи. Фасад идёт от (0,0) к (1,0).
  function frame(pts) {
    const [a,b,d,e] = pts;
    function p(u,v) {
      const u1 = 1-u, v1 = 1-v;
      return [v1*(a[0]*u1+b[0]*u)+v*(e[0]*u1+d[0]*u),
        v1*(a[1]*u1+b[1]*u)+v*(e[1]*u1+d[1]*u)];
    }
    function rect(x,y,w,h) { return [p(x,y),p(x+w,y),p(x+w,y+h),p(x,y+h)]; }
    const w = (dist(a,b)+dist(d,e))*.5, h = (dist(a,e)+dist(b,d))*.5;
    return { pts, p, rect, w, h, side:Math.min(w,h) };
  }
  function box(r) { return frame([[r[0],r[1]],[r[2],r[3]],[r[4],r[5]],[r[6],r[7]]]); }

  // Один узор на материал. Рисунок ориентирован по скату. Одна и та же
  // черепица видна и при приближении в редакторе, и на общем плане.
  const textures = new Map();
  function texture(c,kind,angle=0) {
    let item = textures.get(kind);
    if (!item) {
      const canvas = new OffscreenCanvas(256,256);
      const b = canvas.getContext('2d'), rand = dice(520+kind.length);
      let units = 10;
      const earth = kind === 'earth' || kind === 'road';
      if (kind==='water') {
        units=28;
        b.lineCap='round';
        for(let i=0;i<84;i++) {
          const x=rand()*256,y=rand()*256,w=3+rand()*22;
          for (const dx of x+w>256?[-256,0]:[0]) {
            line(b,[x+dx,y],[x+dx+w,y-.5],i%4?'#ecf7d94c':'#3a737c45',.9+rand()*1.2);
            if (i%4===0) line(b,[x+dx+1,y+2],[x+dx+w*.6,y+2],'#eef8d85c',1.1);
          }
        }
      } else if (earth) {
        units = 31;
        // Лессировка, каменная крошка, мелкие травинки.
        for (let i=0; i<2500; i++) {
          const x=rand()*256, y=rand()*256, r=i<155?5+rand()*21:.35+rand()*2.25;
          b.fillStyle = rand()<.46?'#fff3bc':'#604324';
          b.globalAlpha = i<155?.028:.06+rand()*.12;
          for (const dx of x-r<0?[0,256]:x+r>256?[0,-256]:[0])
            for (const dy of y-r<0?[0,256]:y+r>256?[0,-256]:[0]) {
              b.beginPath(); b.ellipse(x+dx,y+dy,r,r*.63,rand()*.5,0,tau); b.fill();
            }
        }
        b.globalAlpha = 1;
        if (kind === 'earth') for (let i=0;i<130;i++) {
          const x=rand()*256,y=rand()*256;
          line(b,[x,y],[x+2,y-3],'#45562840',.9);
          line(b,[x,y],[x-1,y-2],'#4556284a',.8);
        }
      } else if (kind === 'straw') {
        for (let i=0; i<2200; i++) {
          const x=rand()*256,y=rand()*256;
          line(b,[x,y],[x+rand()*3-1.5,y+4+rand()*20],rand()<.5?'#fff1b04d':'#583c2240',.5+rand()*2.2);
        }
      } else {
        const stone = kind === 'stone', wood = kind === 'timber';
        const rows=stone?16:wood?4:24, cols=stone?10:wood?15:18;
        if (stone) units = 12.8;
        const w=256/cols, h=256/rows;
        for (let row=0; row<rows; row++) for (let i=-1; i<cols; i++) {
          const x=(i+(row%2)*.5)*w, y=row*h;
          b.fillStyle=rand()<.53?'#fff4bf':'#492113';
          b.globalAlpha=.02+rand()*(stone?.078:.135);
          b.fillRect(x,y,w,h);
          b.globalAlpha=1;
          b.lineWidth=stone?1.25:1.5;
          b.strokeStyle=stone?'#8b715b60':'#391f1b70';
          b.beginPath(); b.moveTo(x,y);
          if (wood || stone || kind==='copper') b.lineTo(x,y+h);
          else b.lineTo(x,y+h-2);
          b.quadraticCurveTo(x+w/2,y+h+1,x+w,y+h-(stone?0:1.8));
          b.stroke();
          line(b,[x+1,y+1.75],[x+w-2,y+1.75],'#ffedb34f',1.3);
          if (wood) line(b,[x+w*.4,y+8],[x+w*.5,y+h-8],'#3e291f47',.9);
        }
      }
      item = { pat:c.createPattern(canvas,'repeat'), scale:units/256 };
      textures.set(kind,item);
    }
    const {pat,scale}=item;
    const x=Math.cos(angle)*scale, y=Math.sin(angle)*scale;
    pat.setTransform({a:x,b:y,c:-y,d:x,e:0,f:0});
    return pat;
  }

  function shadow(c,pts,z,s) {
    // Контактная тень и удалённая тень разной плотности, без дорогого фильтра blur.
    if (s >= 1.5) {
      shape(c,pts.map(p=>offset(p,z*.46,z*.63)),'#31273336','#3a292624',z*.62);
      shape(c,pts.map(p=>offset(p,z*.28,z*.32)),'#30222366','#35252a45',z*.34);
    } else shape(c,pts.map(p=>offset(p,z*.47,z*.56)),'#34262c70');
  }
  function stack(c,p,r,scale) {
    const [x,y] = p;
    c.fillStyle='#34233172'; c.fillRect(x-r*.32,y-r*.11,r*2,r*2.15);
    c.fillStyle='#563529'; c.fillRect(x-r,y-r,2*r,2*r);
    c.fillStyle='#e5ba8c'; c.fillRect(x-r*.93,y-r*.94,r*1.72,r*1.72);
    c.fillStyle='#35292b'; c.fillRect(x-r*.53,y-r*.54,r*.98,r*.98);
    if (r*scale>3) line(c,[x-r,y-r],[x+r,y-r],'#fff1c0',r*.22);
  }
  function spire(c,point,r,mat,scale,spireTop=true) {
    const roof=materials[mat], a=point;
    const count=8, pts=[];
    for (let i=0;i<count;i++) {
      const t=tau*(i+.5)/count;
      pts.push(offset(a,r*Math.cos(t),r*Math.sin(t)));
    }
    if (scale*r>=3) shadow(c,pts,r*1.6,scale);
    shape(c,pts,ink,ink,.23);
    for (let i=0;i<count;i++) {
      const col=roof[[1,0,1,2,2,2,1,0][i]];
      shape(c,[a,pts[i],pts[(i+1)%count]],col);
      if (scale*r>8) line(c,a,pts[i],roof[3]+'99',r*.047);
    }
    if (spireTop) dot(c,a,r*.145,'#f3c66c',ink,.11);
  }

  function roof(c,f,mat,seed,s,hip=true,decor=true) {
    let {pts,w,h} = f;
    if (Math.min(w,h) < .1) return;
    const pal=materials[mat];
    if (f.side*s<4.5) { shape(c,pts,pal[0]); return; }
    // Конёк вдоль длинной стороны, иногда поперёк для ряда узких фронтонов.
    if (h>w*1.06 || h>w*.8 && seed%5===0) {
      pts=[pts[1],pts[2],pts[3],pts[0]];
      [w,h]=[h,w];
    }
    const [a,b,d,e]=pts;
    const x=mix(a,e,.5), y=mix(b,d,.5);
    const setback = hip?Math.min(.34,.44*h/w):0;
    const l=mix(x,y,setback), r=mix(y,x,setback);
    const size=s*f.side;
    const outline=Math.min(.31,Math.max(.155,.78/s));
    shape(c,pts,pal[1]);
    const face = (i,j,end,start) => {
      const side=mix(i,j,.5), apex=mix(end,start,.5);
      const light = (side[0]-apex[0])*.57+(side[1]-apex[1])*.82;
      const level = light < -.17 ? 2 : light < .38 ? 1 : 0;
      const poly=end===start?[i,j,end]:[i,j,end,start];
      shape(c,poly,pal[level]);
      if (size < 15) return;
      const gradient=c.createLinearGradient(...side,...apex);
      gradient.addColorStop(0,'#280f2440');
      gradient.addColorStop(.43,'#53201a09');
      gradient.addColorStop(1,level===2?'#ffe3a643':'#f5ad6423');
      c.fillStyle = gradient; c.fill();
      if (s>=2.75) {
        c.fillStyle=texture(c,mat,Math.atan2(j[1]-i[1],j[0]-i[0]));
        c.fill();
      }
    };
    face(a,b,r,l); face(d,e,l,r);
    if (hip) { face(b,d,r,r); face(e,a,l,l); }
    // Небольшой разброс обжига черепицы.
    if (size>9) shape(c,pts,(seed & 64)?'#ffdc8014':'#78273a16');
    if (size>14 && hip) {
      const edge=pal[3]+'ab';
      for (const p of [a,e]) line(c,p,l,edge,.09);
      for (const p of [b,d]) line(c,p,r,edge,.09);
    }
    shape(c,pts,null,ink,outline);
    line(c,l,r,'#392633a0',outline*1.98);
    line(c,l,r,pal[3],outline*.94);
    if (size<17 || !decor) return;
    const strip=frame(pts);
    if (size>=30 && seed%4===0 && mat!=='straw' && mat!=='timber') {
      for (const u of w>=9?[.34,.66]:[.5]) {
        const at=strip.p(u,.21);
        const aa=strip.p(u-.73/w,.12), bb=strip.p(u+.73/w,.12), tip=strip.p(u,.41);
        shape(c,[aa,bb,tip,strip.p(u-.85/w,.22)],pal[0],ink,.145);
        shape(c,[aa,tip,strip.p(u,.13)],pal[2]);
        line(c,tip,at,pal[3],.13);
        line(c,aa,bb,'#f5d8a2',.17);
      }
    }
    if (seed%5!==3 && mat!=='straw')
      stack(c,strip.p(seed%2?.24:.76,seed%3?.67:.31),Math.min(.46,f.side*.085),s);
  }

  function awning(c,f,seed,scale,large=false) {
    const {rect,p}=f;
    const count=large?9:5;
    const col=['#b53532','#426b77','#bc682e','#647a3e'][(seed>>>3)%4];
    shadow(c,f.pts,.76,scale);
    shape(c,f.pts,col,ink,.23);
    for (let i=0;i<count;i++) {
      shape(c,rect(i/count,0,1/count,1),i%2?'#ffebbc':col);
      if (scale>2.2) {
        const low=p((i+.5)/count,.93);
        dot(c,low,Math.min(.43,f.w/count*.47),i%2?'#dec793':col);
      }
    }
    shape(c,rect(0,0,1,.37),'#4a233040');
    line(c,p(0,.4),p(1,.4),'#ffecbb82',.16);
  }

  function home(c,f,kind,seed,s) {
    const profile = globalThis.AF.CityQuarters.profiles[kind];
    const mat=profile.roofs[(seed>>>5)%profile.roofs.length];
    const {rect,p}=f;
    if (f.side*s<=7) { roof(c,f,mat,seed,s,false,false); return; }
    const part=(x,y,w,h,m=mat,k=seed)=>roof(c,frame(rect(x,y,w,h)),m,k,s,k%3!==2);
    if (kind==='manor' || kind==='abbey') {
      shape(c,rect(.08,.08,.84,.84),'#d3b98f');
      part(.05,.02,.90,.58);
      part(.01,.14,.3,.85,mat,seed+1);
      part(.69,.14,.30,seed%4?.85:.65,mat,seed+2);
      const radius=f.side*.153;
      if (seed%3 || kind==='abbey') spire(c,p(.5,.29),radius,seed%2?'copper':'slate',s);
      if (s>3) line(c,p(.35,.03),p(.65,.03),'#fce2ae',.22);
    } else if (kind==='market' && seed%4!==1) {
      part(.02,.16,.96,.83);
      awning(c,frame(rect(.10,.02,.8,.25)),seed,s);
    } else if (kind==='poor') {
      roof(c,f,mat,seed,s,false);
      if (seed%4===1) part(.03,.55,.49,.43,'timber',seed+1);
      else if (seed%3===0 && s>2) shape(c,rect(.65,.24,.22,.17),'#c59b6c',ink,.09);
    } else if ((kind==='craft' || kind==='port' || seed%5===0) && f.side>4.8) {
      shape(c,rect(.03,.07,.94,.86),'#ad8d63');
      part(.01,.02,.98,.67);
      part(seed%2?.01:.53,.41,.46,.57,seed%4?mat:'timber',seed+2);
      if (s>2 && kind==='craft') stack(c,p(.29,.29),.54,s);
    } else roof(c,f,mat,seed,s,mat!=='straw' && seed%3!==0);
  }
  globalThis.AF.CityArt = { dice, ink, line, shape, dot, offset, mix, dist, frame, box, texture,
    shadow, stack, spire, roof, awning, home };
})();
