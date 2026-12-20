'use strict';

// Общественные здания и рыночная площадь. Тот же масштаб и материалы,
// что у соседних домов. Для старых планов остаются прежние значки.
(() => {
  const {CityArt:A, CityGardens:G}=globalThis.AF;
  const {dot, shape, line, offset, shadow, spire, frame, roof, awning, ink, mix}=A;
  const tau = 2*Math.PI;

  function basin(c,p,r,s,well=false) {
    dot(c,offset(p,r*.23,r*.29),r*1.03,'#382b2366');
    dot(c,p,r,'#ac9070','#705341',.16);
    dot(c,p,r*.91,'#edd5a9','#ffeac0',.16);
    if (s*r>6) {
      const count=well?10:16;
      for (let i=0;i<count;i++) {
        const a=tau*i/count, dx=Math.cos(a)*r, dy=Math.sin(a)*r;
        line(c,offset(p,.66*dx,.66*dy),offset(p,.97*dx,.97*dy),'#80604096',.105);
      }
    }
    dot(c,p,r*.72,'#345e65','#71503a',.16);
    dot(c,offset(p,.043*r,.06*r),r*.61,well?'#477079':'#65a7a6');
    if (well) {
      line(c,offset(p,-r,.14*r),offset(p,r,.14*r),'#36221cad',r*.26);
      line(c,offset(p,-r,0),offset(p,r,0),ink,r*.21);
      line(c,offset(p,-r,-.045*r),offset(p,r,-.045*r),'#bf8b53',r*.09);
      for (const sign of [-1,1]) dot(c,offset(p,.88*sign*r,0),r*.135,'#b8854c',ink,.115);
      dot(c,offset(p,-r*.2,.29*r),r*.18,'#705233','#e1bf86',.13);
    } else {
      for (let i=0;i<8;i++) {
        const a=tau*i/8;
        const end=offset(p,.5*r*Math.cos(a),.5*r*Math.sin(a));
        line(c,p,end,'#f7fffbaa',.1);
        dot(c,end,.08*r,'#a7e3d9');
      }
      dot(c,offset(p,r*.08,r*.1),.27*r,'#26536388');
      dot(c,p,.25*r,'#e4c999','#875f42',.11);
      dot(c,p,.12*r,'#568b8c');
      dot(c,offset(p,-.035*r,-.03*r),.06*r,'#faf3c9');
    }
  }
  function boat(c,f,s) {
    const {p}=f;
    const pts=[p(.5,0),p(.86,.24),p(.98,.48),p(.88,.87),p(.65,.99),p(.35,.99),p(.12,.87),p(.02,.48),p(.14,.24)];
    shadow(c,pts,.7,s);
    shape(c,pts,'#845735',ink,.22);
    shape(c,[p(.5,.1),p(.8,.34),p(.77,.82),p(.53,.94),p(.22,.82),p(.21,.35)],'#b28050','#dcb177',.16);
    for (const v of [.35,.52,.69]) line(c,p(.14,v),p(.86,v),'#654427',.25);
    line(c,p(.05,.81),p(.93,.26),'#e8c58c',.13);
  }
  function pier(c,f,s) {
    const {p,rect}=f;
    for (const [x,y,w,h,count] of [[.12,0,.31,.91,13],[.025,.82,.95,.16,3]]) {
      const pts=rect(x,y,w,h);
      shadow(c,pts,1.2,s);
      shape(c,pts,'#684a34',ink,.19);
      for (let i=0;i<count;i++) shape(c,rect(x,y+i*h/count,w,.86*h/count),['#b78b58','#c69d6b','#d1a576'][i%3]);
    }
    for (const y of [.07,.31,.59,.86]) for (const x of [.15,.41]) {
      dot(c,p(x,y),.43,'#ba8654',ink,.16);
      if (s>2) dot(c,p(x,y),.24,'#975e38');
    }
    line(c,p(.41,.31),p(.73,.17),'#654630',.15);
    boat(c,frame(rect(.50,.17,.46,.55)),s);
    if (s>1.5) G.crate(c,frame(rect(.59,.83,.21,.13)));
  }
  function goods(c,f,id,s) {
    const {p,pts}=f;
    shape(c,pts,'#815633',ink,.16);
    const palette=['#a73924','#df9130','#ffcb4c','#83a23f'];
    for (let i=0;i<5;i++) {
      dot(c,p(.14+.18*i,.44),Math.min(.31,f.w*.082),palette[(i+id)%4]);
      dot(c,p(.18+.17*i,.67),Math.min(.26,f.w*.075),palette[(i+id+1)%4]);
    }
  }
  function market(c,f,id,s) {
    const {rect}=f;
    const part=(...v)=>frame(rect(...v));
    for (const y of [.08,.56]) {
      awning(c,part(.055,y,.89,.26),id+Math.round(y*86),s,true);
      if (s>1.3) {
        goods(c,part(.11,y+.265,.37,.10),id,s);
        goods(c,part(.51,y+.265,.37,.10),id+2,s);
      }
    }
  }

  function landmark(c,entry,kind,s) {
    const { f,id }=entry, {p,rect,side,pts}=f;
    if (side<.04) return;
    if (kind==='pier') { pier(c,f,s); return; }
    if (s*side<2.7) {
      shape(c,pts,kind==='garden'?'#5a753d':'#625043');
      return;
    }
    const part=(...args)=>frame(rect(...args));
    const build=(x,y,w,h,mat,level=1.65,decor=true)=>{
      const span=part(x,y,w,h);
      shadow(c,span.pts,level,s);
      roof(c,span,mat,id+Math.floor(x*50),s,true,decor);
    };
    shape(c,pts,kind==='garden'?'#859752':'#c3a474','#775432a8',.19);
    if (s>2) { c.fillStyle=A.texture(c,'earth'); c.fill(); }
    const root=p(.5,.5), r=side*.32;
    switch (kind) {
      case 'garden':
        G.garden(c,f,id,s);
        G.fence(c,f,s,true);
        break;
      case 'well':
        dot(c,root,r*1.34,'#d9c5a2','#8c765b',.15);
        basin(c,root,Math.min(2.64,r),s,true);
        if (side>6) G.tree(c,p(.19,.79),side*.17,id,s);
        break;
      case 'stalls':
        market(c,f,id,s);
        break;
      case 'fishMarket':
        build(.07,.055,.86,.45,'copper');
        awning(c,part(.12,.42,.76,.18),10,s);
        for (const x of [.12,.4,.68]) {
          G.crate(c,part(x,.67,.22,.23));
          line(c,p(x+.06,.85),p(x+.15,.7),'#bcddd3',.32);
        }
        break;
      case 'inn':
        build(.53,.19,.43,.78,'timber');
        build(.025,.025,.95,.48,'tile',2.2);
        awning(c,part(.12,.42,.31,.17),19,s);
        for (const u of [.18,.39]) G.cask(c,p(u,.78),.61,'#bf9256',s);
        break;
      case 'stable':
        G.fence(c,f,s,false);
        for (const u of [.3,.5,.7]) line(c,p(u,.52),p(u,.92),ink,.21);
        build(.02,.02,.96,.5,'straw');
        break;
      case 'warehouse':
      case 'boatShed':
        build(.03,.03,.94,.58,kind==='warehouse'?'slate':'timber',2);
        G.crate(c,part(.06,.67,.22,.27));
        if (kind==='boatShed') boat(c,frame([p(.93,.78),p(.93,.62),p(.37,.62),p(.37,.94)]),s);
        else {
          G.timber(c,part(.33,.67,.33,.23),s);
          G.cask(c,p(.82,.76),side*.108,null,s);
          G.cask(c,p(.69,.86),side*.068,null,s);
        }
        break;
      case 'exchange':
      case 'townHall':
        for (const x of [.08,.87]) shape(c,rect(x,.09,.05,.82),'#ebd3a7','#857253',.1);
        for (const v of [.13,.81]) shape(c,rect(.16,v,.68,.06),'#efdeb6','#876b45',.1);
        build(.04,.23,.92,.54,kind==='exchange'?'tile':'slate',2.8,false);
        if (kind==='townHall') spire(c,root,r*.69,'copper',s);
        else for (let i=0;i<5;i++) dot(c,p(.18+.16*i,.19),.39,'#f3dcaf','#735238',.14);
        break;
      case 'pottery':
      case 'smithy':
      case 'dyer':
        build(.035,.03,.93,.5,kind==='dyer'?'tile':'clay');
        if (kind==='dyer') {
          for (const [x,col] of [[.2,'#92403f'],[.5,'#445d7d'],[.8,'#bd752e']])
            G.cask(c,p(x,.77),side*.136,col,s);
          line(c,p(.12,.59),p(.88,.59),ink,.1);
        } else {
          const kiln=p(.32,.72), radius=side*.18;
          dot(c,offset(kiln,.54,.56),radius,'#4321297f');
          dot(c,kiln,radius,'#ae5a36',ink,.21);
          dot(c,kiln,radius*.68,'#642f25','#ee9961',.16);
          dot(c,kiln,radius*.41,kind==='smithy'?'#ffb540':'#44271b');
          if (kind==='smithy') {
            A.stack(c,p(.28,.26),Math.min(.82,r*.43),s);
            G.timber(c,part(.61,.57,.32,.32),s);
          } else for (const x of [.63,.82]) {
            G.cask(c,p(x,.67),side*.089,'#b65435',s);
            G.cask(c,p(x-.1,.84),side*.071,'#c17045',s);
          }
        }
        break;
      case 'watchtower':
        shape(c,rect(.11,.1,.78,.8),'#b1a184','#62573f',.27);
        for (const u of [.14,.84]) for (const v of [.14,.84]) {
          dot(c,p(u,v),side*.114,'#d3bf98',ink,.19);
          dot(c,p(u,v),side*.068,'#967e60');
        }
        spire(c,root,side*.405,'slate',s);
        break;
      case 'barracks':
        build(.07,.055,.86,.31,'slate');
        build(.07,.63,.86,.31,'slate');
        for (const x of [.13,.86]) G.crate(c,part(x-.07,.41,.14,.16));
        break;
      case 'chapel':
        G.fence(c,f,s,true);
        build(.25,.045,.5,.90,'slate',2.8,false);
        build(.045,.32,.91,.32,'slate',2.5,false);
        spire(c,p(.5,.48),r*.72,'copper',s);
        if (s*side>15) {
          line(c,p(.5,.38),p(.5,.58),'#ffd582',.26);
          line(c,p(.39,.48),p(.61,.48),'#ffd582',.26);
        }
        break;
    }
  }

  function hall(c,{f,id},s) {
    const {p,rect,side}=f;
    shadow(c,f.pts,3.3,s);
    roof(c,f,'tile',id,s,true,false);
    if (s*side<5) return;
    if (s*side>16) {
      for (const u of [.19,.31,.69,.81]) {
        for (const v of [.02,.74]) {
          const dormer=frame(rect(u-.043,v,.086,.24));
          shadow(c,dormer.pts,.62,s);
          roof(c,dormer,'slate',id,s,false,false);
        }
      }
      for (const u of [.12,.88]) {
        line(c,p(u,.47),p(u,.53),'#4b3027',.66);
        dot(c,p(u,.50),.25,'#f8dc84');
      }
    }
    spire(c,p(.5,.5),side*.213,'copper',s);
  }

  const squares=new WeakMap();
  // Перед открытым фасадом зала остаётся проход. Фонтан и лёгкие лотки
  // допускаются только внутри площади, включая отступ со всех четырёх сторон.
  function fair(c,plan,plaza,f,id,s) {
    if (s<.58 || !plan.square.length || plan.hall.length!==1 || f.side<5) return;
    let layout=squares.get(plan.hall);
    if (!layout || layout.square!==plan.square || layout.houses!==plan.houses ||
        layout.objects!==plan.objects) {
      const centre=plan.extent/2, [x,y]=f.p(.5,.5);
      if (Math.hypot(x-centre,y-centre)>25) return;
      const a=f.pts[0], b=f.pts[1], length=A.dist(a,b);
      const tx=(b[0]-a[0])/length, ty=(b[1]-a[1])/length;
      const sign=(centre-y)*tx-(centre-x)*ty>=0?1:-1;
      const pt=(u,v)=>[x+u*tx-sign*ty*v,y+u*ty+sign*tx*v];
      layout={square:plan.square,houses:plan.houses,objects:plan.objects,stands:[]};
      const taken=[];
      for (const group of [plan.houses,plan.yards,plan.objects]) for (const o of group||[]) {
        const r=o.ring||o;
        if (Math.abs(r[0]-x)<60 && Math.abs(r[1]-y)<60 && r.length===8) {
          const t=A.box(r);
          taken.push([...t.p(.5,.5),Math.hypot(t.w,t.h)/2]);
        }
      }
      c.save();
      c.resetTransform();
      const fits=(u,v,w,h)=>{
        const [px,py]=pt(u,v);
        if (taken.some(([a,b,r])=>Math.hypot(a-px,b-py)<r+Math.max(w,h)*.46)) return false;
        for (const i of [-.5,0,.5]) for (const j of [-.5,0,.5]) {
          if (!c.isPointInPath(plaza,...pt(u+i*w,v+j*h),'evenodd')) return false;
        }
        return true;
      };
      const d=f.h/2+7.2;
      if (fits(0,d,9,9)) layout.water=pt(0,d);
      for (const k of [-1,1]) for (const v of [d-1,d+6]) {
        for (const u of [k*10.9,k*18.5]) {
          if (fits(u,v,7.2,5.6))
            layout.stands.push(frame([pt(u-2.85,v-1.8),pt(u+2.85,v-1.8),pt(u+2.85,v+1.8),pt(u-2.85,v+1.8)]));
        }
      }
      c.restore();
      squares.set(plan.hall,layout);
    }
    if (layout.water) {
      const p=layout.water;
      dot(c,p,4.1,'#b19b78','#947854',.18);
      dot(c,p,3.8,'#e5d4ab','#f8e7bb',.23);
      basin(c,p,2.9,s);
    }
    layout.stands.forEach(({rect},i)=>{
      awning(c,frame(rect(0,0,1,.79)),id+i*9,s);
      if (s>=1.45) {
        goods(c,frame(rect(.04,.77,.41,.22)),id+i,s);
        goods(c,frame(rect(.54,.77,.41,.22)),id+i+1,s);
      }
    });
  }

  function crossings(c,plan,s) {
    const {walls,bridge}=plan;
    if (walls) {
      const stone=walls.material==='stone';
      if (s>.65) {
        c.save();
        c.translate(1.05,1.62);
        c.beginPath();
        for (const run of walls.runs) {
          c.moveTo(run[0],run[1]);
          for(let i=2;i<run.length;i+=2)c.lineTo(run[i],run[i+1]);
        }
        c.strokeStyle='#352a2766';c.lineWidth=stone?4.4:3;c.stroke();
        c.restore();
      }
      globalThis.AF.CityWalls.draw(c,walls,s);
      if (s>1.25 && stone) for(const gate of walls.gates) {
        const a=[gate[0],gate[1]], b=[gate[2],gate[3]], d=A.dist(a,b);
        if (d<1) continue;
        for (const p of [mix(a,b,-.9/d),mix(b,a,-.9/d)]) spire(c,p,1.52,'slate',s);
      }
    }
    if (!bridge) return;
    const f=A.box(bridge.ring), {pts,p,rect}=f, stone=bridge.kind==='road';
    shadow(c,pts,2.2,s);
    shape(c,pts,stone?'#a99574':'#866446','#4e4137',.23);
    shape(c,rect(.11,0,.78,1),stone?'#d4bb96':'#bd8b58');
    if (s<.8) return;
    const steps=Math.max(3,Math.round(f.h/(stone?1.86:1.12)));
    for (let i=0;i<steps;i++) {
      const y=i/steps;
      line(c,p(.09,y),p(.91,y),stone?'#866946a6':'#734630',.15);
      line(c,p(.14,y+.22/steps),p(.86,y+.22/steps),'#ffe6b57d',.16);
      if(stone) for(const x of i%2?[.34,.7]:[.53])
        line(c,p(x,y),p(x,(i+1)/steps),'#947253b3',.11);
    }
    for(const x of [.065,.935]) {
      line(c,p(x,0),p(x,1),ink,.71);
      line(c,p(x,0),p(x,1),stone?'#ead3a4':'#c68f55',.44);
      for (const y of [.045,.33,.67,.955]) {
        dot(c,p(x,y),stone?.54:.43,stone?'#dcc69e':'#bc8955',ink,.18);
        if (stone) dot(c,p(x,y),.32,'#fff1c5');
      }
    }
  }
  globalThis.AF.CityLandmarks={hall,landmark,fair,crossings};
})();
