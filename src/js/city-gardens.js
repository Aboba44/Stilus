'use strict';

(() => {
  const { dice, line, dot, shape, frame, shadow, offset, roof, ink, mix, dist } = globalThis.AF.CityArt;

  // У деревьев общий источник света с домами. Сложные кроны рисуются один
  // раз. В кэше не более 20 небольших прозрачных оттисков, без ссылок на город.
  const crowns = new Map();
  function crown(id) {
    if (crowns.has(id)) return crowns.get(id);
    const palette = [
      ['#324834','#4d663b','#778c46','#aaba5e','#cfce77'],
      ['#2d483e','#41613f','#5a7b43','#84a451','#bac971'],
      ['#334b31','#55693b','#829143','#b4b94e','#e7ce6d'],
      ['#374834','#616b3b','#a29243','#d7a64b','#f8d374'],
      ['#294435','#45613e','#5c7d4c','#7c9a5b','#bdc97b']
    ][id%5];
    const canvas = new OffscreenCanvas(128,128), b=canvas.getContext('2d');
    const rand=dice(263+id*3723), tau=2*Math.PI;
    b.lineJoin='round';
    function tuft(cx,cy,r,color,stroke) {
      const pts = [];
      for (let i=0;i<18;i++) {
        const a = i*tau/18, radius = (.76+rand()*.3)*r;
        pts.push([cx+Math.cos(a)*radius,cy+Math.sin(a)*radius]);
      }
      shape(b,pts,color,stroke,2.1);
    }
    const lobes = Array.from({length:12},(_,i)=>{
      const a=i*2.399, d=Math.sqrt(i)*10.2;
      return [63+Math.cos(a)*d,62+Math.sin(a)*d,14+rand()*10];
    }).sort((a,b)=>b[0]+b[1]-a[0]-a[1]);
    tuft(63,64,52,palette[0],palette[0]);
    for (const [x,y,r] of lobes) tuft(x,y,r+2,palette[0],palette[0]);
    for (const [x,y,r] of lobes) {
      const lit=x*.56+y*.83<90;
      tuft(x,y,r,palette[1]);
      tuft(x-r*.16,y-r*.24,r*.83,palette[2]);
      if (lit) tuft(x-r*.27,y-r*.42,r*.62,palette[3]);
      for (let j=0;j<10;j++) {
        const a=rand()*tau, d=rand()*r*.8;
        const xx=x+Math.cos(a)*d, yy=y+Math.sin(a)*d;
        const light=xx+yy < x+y;
        dot(b,[xx,yy],1.5+rand()*2.8,palette[light?lit?4:3:rand()<.5?2:1]);
      }
    }
    crowns.set(id,canvas);
    return canvas;
  }
  function tree(c,p,r,id,s) {
    if (r<.2) return;
    const rad=r*s;
    if (rad<1.7) {
      dot(c,p,r*.97,id%2?'#657946':'#74834b');
      return;
    }
    dot(c,offset(p,r*.42,r*.61),r*.97,'#27283747');
    if (rad>4) dot(c,offset(p,r*.28,r*.38),r*.94,'#282b2166');
    c.drawImage(crown(id%20),p[0]-r*1.13,p[1]-r*1.13,r*2.26,r*2.26);
  }
  const colors = {
    beds:['#a29a60','#9d985f','#afa46a'], work:['#ac8c62','#b89a6d','#9e835d'],
    garden:['#79905b','#879a59','#99a765'], farm:['#aba057','#a49c5d','#959859'],
    shack:['#a38b61','#937d58','#b09867'], stall:['#c5a578','#bc9d76','#bf9765'],
    drill:['#bb9f73','#bea77e','#b59572']
  };
  function cask(c,p,r,v,s) {
    const wood=v||'#ab743b';
    dot(c,offset(p,r*.34,r*.44),r,'#291a1a76');
    dot(c,p,r,wood,'#594432',Math.min(.24,r*.32));
    if (s*r>2.3) {
      dot(c,p,r*.7,wood,'#e0b475',r*.16);
      line(c,offset(p,-r*.38,r*.42),offset(p,r*.53,-r*.31),'#573526aa',r*.13);
    }
  }
  function crate(c,f) {
    const {p,pts,rect} = f;
    shadow(c,pts,f.side*.33,1);
    shape(c,pts,'#ae7c45',ink,.14);
    shape(c,rect(.14,.14,.72,.72),'#8e6236','#dcb077',.13);
    line(c,p(.16,.15),p(.83,.86),'#d4a562',.13);
  }
  function timber(c,f,s) {
    const {p,rect} = f;
    shadow(c,f.pts,.8,s);
    shape(c,f.pts,'#533c2a',ink,.1);
    for (let i=0;i<5;i++) {
      const y=i*.18+.04;
      shape(c,rect(.04+i%2*.04,y,.88,.16),i%2?'#9d6a40':'#c28f52');
      line(c,p(.05,y),p(.91,y),'#f1c888',.09);
    }
    for (const t of [.23,.77]) shape(c,rect(t,.03,.05,.91),'#69422e');
  }
  function hedge(c,f) {
    const {rect,pts} = f;
    shape(c,pts,'#435435','#39452e',.14);
    shape(c,rect(.08,.11,.76,.68),'#7c903e');
    shape(c,rect(.09,.13,.8,.15),'#a1ac4e');
  }
  function garden(c,f,id,s) {
    const {p,rect,w,h} = f;
    shape(c,rect(.44,0,.12,1),'#e1c593');
    shape(c,rect(.03,.44,.94,.12),'#dbc18c');
    for (const u of [.09,.615]) for (const v of [.08,.61]) {
      hedge(c,frame(rect(u,v,.29,.31)));
      const r=Math.min(w,h)*.146;
      if ((id+Math.round(v*10))%4!==2) tree(c,p(u+.14,v+.15),r,id+Math.round(u*10+v*15),s);
      else if (s>=2) for (let i=0;i<5;i++) {
        const a=i*1.257;
        dot(c,p(u+.145+.075*Math.cos(a),v+.145+.072*Math.sin(a)),r*.18,i%2?'#e79e77':'#f6d985');
      }
    }
    if (f.side>6) {
      dot(c,p(.5,.5),.83,'#e4cf9e','#866e4c',.14);
      dot(c,p(.5,.5),.55,'#59959a','#c3a672',.11);
      dot(c,p(.48,.48),.16,'#f8edbb');
    }
  }

  function plots(c,f,id,s) {
    const {rect,p,w,h} = f;
    const count = Math.max(2,Math.min(7,Math.floor(w/1.42)));
    for (let i=0;i<count;i++) {
      const u=i/count;
      shape(c,rect(u+.04/count,.09,.82/count,.82),'#795836','#6e573b',.08);
      shape(c,rect(u+.13/count,.11,.66/count,.78),['#72813a','#938735','#aab253','#617537'][(i+id)%4]);
      if (s>2) {
        const rows=Math.min(18,Math.max(3,Math.floor(h)));
        for (let j=0;j<rows;j++) {
          const v=.16+.72*j/(rows-1);
          line(c,p(u+.24/count,v),p(u+.66/count,v-.018),i%2?'#bdc461':'#d3c360',.21);
        }
      }
    }
  }
  function fence(c,f,s,stone) {
    const {p}=f, post=stone?.18:.13;
    const pts=[p(.025,.025),p(.025,.944),p(.39,.944),p(.61,.944),p(.975,.944),p(.975,.025)];
    for (let i=0;i<5;i++) {
      if (i===2) continue;
      const a=pts[i], b=pts[i+1];
      line(c,offset(a,.15,.2),offset(b,.15,.2),'#2c25205e',post*2.8);
      line(c,a,b,stone?'#686654':'#755136',post*2.45);
      if (s>=2.5) {
        line(c,a,b,stone?'#e0c698':'#cca16e',post*1.3);
        const steps=Math.ceil(dist(a,b)/2.6);
        for (let j=0;j<=steps;j++) {
          const pos=mix(a,b,j/steps);
          dot(c,pos,post*1.42,'#654b36');
          dot(c,offset(pos,-.03,-.03),post*(stone?1.22:.94),stone?'#ebd7a7':'#d6b381');
        }
      }
    }
  }
  function yard(c,f,kind,id,s) {
    const {p,rect,side,pts}=f;
    if (side<.18) return;
    const type=globalThis.AF.CityQuarters.profiles[kind].yard;
    shape(c,pts,colors[type][id%3]);
    if (side*s<2.6) return;
    const part=(...args)=>frame(rect(...args));
    const pick = (id>>>12)%6;
    const green=(u,v,r)=>tree(c,p(u,v),r*side,id,s);
    if (type==='garden') garden(c,f,id,s);
    else if (type==='farm' || type==='beds') {
      if (pick===1 || type==='farm' && pick%2===0) plots(c,part(.06,.06,.88,.86),id,s);
      else {
        plots(c,part(.06,.06,.42,.86),id,s);
        green(.72,.49,.31);
        if (pick>3) green(.83,.68,.18);
      }
    } else if (type==='work' || type==='stall') {
      if (pick%2) timber(c,part(.07,.19,.43,.6),s);
      else crate(c,part(.08,.13,.31,.61));
      cask(c,p(.74,.36),Math.min(.83,side*.20),null,s);
      if (pick>1) cask(c,p(.65,.68),Math.min(.6,side*.16),pick%2?'#90624a':'#b78154',s);
    } else if (type==='shack') {
      if (pick%3===0) roof(c,part(.09,.07,.52,.72),'timber',id,s,false,false);
      else if (pick>=4) green(.31,.52,.35);
      else timber(c,part(.47,.25,.45,.54),s);
    } else {
      shape(c,rect(.1,.16,.8,.69),'#d3b580');
      crate(c,part(.13,.17,.22,.47));
      crate(c,part(.61,.37,.21,.41));
    }
    if (s>=1.45) fence(c,f,s,type==='garden' || type==='drill');
  }

  globalThis.AF.CityGardens = { tree, yard, crate, cask, garden, plots, timber, fence };
})();
