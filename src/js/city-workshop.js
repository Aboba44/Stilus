'use strict';

(() => {
  const D = window.AF.CityDistrict, N = window.AF.CityNetwork, city = window.AF.CityPreview;
  const $ = id => document.getElementById('city-' + id);
  const limit = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
  const same = (a,b) => a.kind===b.kind && a.i===b.i;
  const pair = (r,i) => ({x:r[i],y:r[i+1]});
  const uuid = () => crypto.randomUUID();
  function features(plan) {
    return [...(plan.houses||[]).map((ring,i)=>({kind:'house',i,ring})),
      ...(plan.hall||[]).map((ring,i)=>({kind:'hall',i,ring})),
      ...(plan.objects||[]).map((o,i)=>({kind:'object',i,ring:o.ring}))];
  }
  function workshop({session,canvas,ctx,paint,controls,metrics,position,hint,overlaps,shape,imageFor}) {
    let selected=[], past=[], future=[], last, gesture, area, proposal, draft=[], net, focus, animation, frame;
    const tool=()=>$('work-tool').value;
    const tr=k=>window.AF.I18n.t(k);
    const palette=$('palette');
    for(const [value,label] of Object.entries({house:'Дом',...window.AF.CityDetails.names})) {
      const option=new Option(tr(label),value);
      option.dataset.i18n=label;palette.add(option);
    }
    function clearGesture() {gesture=null;proposal=null;draft=[];}
    function stopAnimation() { cancelAnimationFrame(frame); animation=null; }
    function open() {
      clearGesture();stopAnimation();selected=[];past=[];future=[];last=session().plan;
      area=null;net=null;focus=null;$('work-tool').value='select';$('line-tool').value='edit';
      $('fill-seed').value=String(session().original.seed);sync();
    }
    function sync() {
      const e=session(), kind=tool();
      $('object-tools').hidden=!['select','place'].includes(kind);
      $('network-tools').hidden=kind!=='network';$('region-tools').hidden=kind!=='region';
      $('edit-select').parentElement.hidden=$('object-tools').hidden;
      $('edit-select').setAttribute('aria-pressed',String(kind==='select' && !e.adding));
      $('undo').disabled=!past.length;$('redo').disabled=!future.length;
      for(const name of ['spin','resize','copy'])$(name).disabled=!selected.length;
      $('edit-remove').disabled=!selected.length && e.selected<0;
      $('fill-preview').disabled=!area;$('fill-apply').disabled=!proposal || proposal.plan===e.plan;
      $('line-done').disabled=draft.length<($('line-tool').value==='plaza'?3:2);
      $('line-delete').disabled=!focus || !['road','plaza'].includes(focus.kind);
      $('edit-done').disabled=!e.plan.footprint.length && !e.plan.houses?.length && !e.plan.objects?.length;
      if(e.adding)return;
      if(kind==='network') hint($('line-tool').value==='edit'?'Перетащите узел улицы, вершину площади или конец моста.':'Ставьте точки щелчками. Enter завершает, Esc сбрасывает линию.');
      if(kind==='region')hint('Обведите район, выберите плотность и посмотрите результат перед применением.');
      if(kind==='place')hint('Щёлкните для постановки. Выбор рисунка дома доступен после размещения.');
      if(kind==='select'&&!selected.length && e.selected<0)hint('Тяните объекты мышью. Shift добавляет к выбору, Shift с протяжкой выделяет рамкой. Alt отключает сетку.');
      if(selected.length>1) $('edit-hint').textContent=tr('Выбрано объектов')+' · '+selected.length;
    }
    function animate(from,to,landing=false) {
      stopAnimation();
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const before=features(from),after=features(to),a=new Set(before.map(f=>f.ring)),b=new Set(after.map(f=>f.ring));
      const out=before.filter(f=>!b.has(f.ring)),inc=after.filter(f=>!a.has(f.ring));
      if(!out.length&&!inc.length)return;
      const moving=new Set(inc.map(f=>f.ring));
      if(out.length+inc.length>48)return;
      const base={...to,houses:[],yards:[],houseAssets:[],objects:(to.objects||[]).filter(o=>!moving.has(o.ring)),
        hall:(to.hall||[]).filter(r=>!moving.has(r))};
      (to.houses||[]).forEach((r,i)=>{if(!moving.has(r)){
        base.houses.push(r);if(to.yards?.[i])base.yards.push(to.yards[i]);base.houseAssets.push(to.houseAssets?.[i]);
      }});
      const pieces=(list,plan,incoming)=>list.map(f=>({ring:f.ring,centre:D.centre(f.ring),incoming,
        mini:{extent:plan.extent,town:plan.town,footprint:[],blocks:[],square:[],
          yards:f.kind==='house'&&plan.yards?.[f.i]?[plan.yards[f.i]]:[],
          houses:f.kind==='house'?[f.ring]:[],houseAssets:f.kind==='house'?[plan.houseAssets?.[f.i]]:[],
          hall:f.kind==='hall'?[f.ring]:[],objects:f.kind==='object'?[plan.objects[f.i]]:[]}}));
      const movingParts=[...pieces(landing?[]:out,from,false),...pieces(inc,to,true)];
      const stagger=!landing && inc.length>3?140:0;
      animation={base,parts:movingParts,start:performance.now(),stagger,landing};
      const tick=()=>{if(!session()||!animation)return;
        if(performance.now()-animation.start>=180+stagger)animation=null;
        paint();if(animation)frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }
    function observe() {
      const e=session();
      if(last!==e.plan){
        past.push({plan:last,removed:e.previousRemoved||[]});if(past.length>60)past.shift();
        future=[];animate(last,e.plan,!!e.landing);last=e.plan;
        e.previousRemoved=e.removed.slice(); proposal=null;
        if(net!==e.plan.network)net=null;
      }
      sync();
    }
    function choose(items) {
      selected=items;const e=session();
      e.selected=items.length===1 && items[0].kind==='house'?items[0].i:-1;
    }
    function accept(plan,items=[]) {
      const e=session();if(plan===e.plan)return;
      if(plan.network!==e.plan.network || plan.walls!==e.plan.walls){e.grid=city.editGrid(plan,e.site);e.slots=null;}
      e.plan=plan;e.adding=false;choose(items);controls();paint();
    }
    function travel(back) {
      const source=back?past:future, dest=back?future:past,e=session();
      if(!source.length)return;
      clearGesture();focus=null;net=null;const next=source.pop();dest.push({plan:e.plan,removed:e.removed.slice()});
      animate(e.plan,next.plan);e.plan=last=next.plan;e.removed=next.removed.slice();e.previousRemoved=e.removed.slice();
      e.grid=city.editGrid(last,e.site);e.slots=null;e.adding=false;choose([]);controls();paint();
    }
    function legacy() {clearGesture();focus=null;$('work-tool').value='select';choose([]);}
    function legacySelected() {
      const i=session().selected;selected=i>=0?[{kind:'house',i}]:[];sync();
    }
    function changeTool() {
      clearGesture();stopAnimation();focus=null;
      const e=session();e.adding=false;choose([]);
      if(tool()==='network')net=N.extract(e.plan,e.site);
      controls();paint();
    }
    $('work-tool').onchange=changeTool;
    palette.onchange=()=>{$('work-tool').value='place';changeTool();};
    $('undo').onclick=()=>travel(true);$('redo').onclick=()=>travel(false);
    const snap=(p,alt)=>alt?p:{x:Math.round(p.x/2)*2,y:Math.round(p.y/2)*2};
    const bounded=p=>{const e=session().plan.extent;return {x:limit(p.x,1,e-1),y:limit(p.y,1,e-1)};};
    const validRing=(ring,e)=>ring.every(v=>Number.isFinite(v)&&v>=0&&v<=e);
    function transform(plan,items,dx,dy,angle=0,factor=1) {
      const rows=D.records(plan),objects=(plan.objects||[]).slice(),hall=(plan.hall||[]).slice(),part=$('parts').value;
      const rings=items.map(({kind,i})=>kind==='object'?objects[i].ring:kind==='hall'?hall[i]:
        part==='yard'?(rows[i].yard||rows[i].house):rows[i].house);
      const c=D.centre(rings.flat()),cos=Math.cos(angle)*factor,sin=Math.sin(angle)*factor;
      function move(r) {
        const result=[];
        for(let i=0;i<r.length;i+=2){const x=r[i]-c.x,y=r[i+1]-c.y;result.push(c.x+dx+x*cos-y*sin,c.y+dy+x*sin+y*cos);}
        return result;
      }
      const touched=[];
      for(const {kind,i} of items){
        if(kind==='house'){
          if(part!=='yard'){rows[i].house=move(rows[i].house);touched.push(rows[i].house);}
          if(part!=='house'&&rows[i].yard){rows[i].yard=move(rows[i].yard);touched.push(rows[i].yard);}
          rows[i].locked=true;
        }else if(kind==='object'){objects[i]={...objects[i],ring:move(objects[i].ring)};touched.push(objects[i].ring);}
        else {hall[i]=move(hall[i]);touched.push(hall[i]);}
      }
      if(!touched.length || touched.some(r=>!validRing(r,plan.extent)))return plan;
      return {...D.housing(plan,rows),objects,hall};
    }
    function adjust(angle,factor){
      if(selected.length&&Number.isFinite(angle)&&Number.isFinite(factor)&&factor>0)
        accept(transform(session().plan,selected,0,0,angle*Math.PI/180,factor),selected);
    }
    $('spin').onclick=()=>adjust($('angle').valueAsNumber,1);
    $('resize').onclick=()=>adjust(0,limit($('factor').valueAsNumber,.1,10));
    function copy(){
      const p=session().plan,rows=D.records(p),objects=(p.objects||[]).slice(),hall=(p.hall||[]).slice(),keys=[],copies=[];
      if(!selected.length)return;
      const delta=selected.flatMap(f=>features(p).find(g=>same(f,g)).ring).some(v=>v>p.extent-8)?-6:6;
      const shift=r=>r.map(v=>v+delta);
      for(const {kind,i} of selected) {
        if(kind==='house'){const row=rows[i];copies.push({...row,house:shift(row.house),yard:row.yard&&shift(row.yard),locked:true});}
        else if(kind==='hall'){keys.push({kind,i:hall.length});hall.push(shift(hall[i]));}
        else {const o=objects[i];
          keys.push({kind:'object',i:objects.length});objects.push({...o,ring:shift(o.ring)});}
      }
      const next={...D.housing(p,[...copies,...rows]),objects,hall};
      if([...next.houses,...next.yards,...hall,...objects.map(o=>o.ring)].some(r=>!validRing(r,p.extent)))return;
      for(const r of copies)keys.push({kind:'house',i:next.houses.indexOf(r.house)});
      accept(next,keys);
    }
    $('copy').onclick=copy;
    function remove(){
      if(!selected.length)return false;
      const p=session().plan,drop=(kind,i)=>selected.some(k=>k.kind===kind&&k.i===i),rows=D.records(p);
      const reserved=rows.filter((_,i)=>drop('house',i)).flatMap(r=>[r.house,r.yard].filter(Boolean));
      accept({...D.housing(p,rows.filter((_,i)=>!drop('house',i))),objects:(p.objects||[]).filter((_,i)=>!drop('object',i)),
        hall:(p.hall||[]).filter((_,i)=>!drop('hall',i)),reservedLots:[...(p.reservedLots||[]),...reserved]});
      return true;
    }
    function place(point,alt){
      const p=session().plan,kind=palette.value,q=snap(point,alt);
      const x=limit(q.x,5,p.extent-5),y=limit(q.y,5,p.extent-10);
      const ring=D.rectangle(x-4,y-3,8,6);
      if(kind==='house')accept(D.housing(p,[{house:ring,yard:D.rectangle(x-4,y+3,8,6),locked:true},...D.records(p)]),[{kind:'house',i:0}]);
      else {const objects=[...(p.objects||[]),{kind,ring}];accept({...p,objects},[{kind:'object',i:objects.length-1}]);}
    }
    function network(){return net??=N.extract(session().plan,session().site);}
    function nearNode(p,tol,graph=network()){
      let best=null;
      for(const [id,q] of Object.entries(graph.nodes)){const d=N.dist(p,q);if(d<=tol){best=id;tol=d;}}
      return best;
    }
    function nearestRoad(p,tol,graph) {
      let best=null;
      for(const road of graph.roads)for(let i=1;i<road.nodes.length;i++){
        const line=N.segment(graph,road,i);
        for(let j=1;j<line.length;j++){
          const q=N.project(p,line[j-1],line[j]),d=N.dist(p,q);
          if(d<tol){best={road,i,q};tol=d;}
        }
      }
      return best;
    }
    function pickHandle(p) {
      const graph=network(),tol=7/metrics().scale, plan=session().plan;
      const items=[];
      for(const k of graph.bridgeEnds||[])items.push({kind:'node',id:k,p:graph.nodes[k]});
      for(const [kind,lines] of [['gates',plan.walls?.gates],['runs',plan.walls?.runs],['pier',(plan.objects||[]).map(o=>o.kind==='pier'?o.ring:[])]])
        (lines||[]).forEach((r,i)=>{for(let j=0;j<r.length;j+=2)items.push({kind,i,j,p:pair(r,j)});});
      for(const plaza of graph.plazas)for(let j=0;j<plaza.ring.length;j+=2)items.push({kind:'plaza',id:plaza.id,j,p:pair(plaza.ring,j)});
      let best=items.filter(f=>N.dist(p,f.p)<=tol).sort((a,b)=>N.dist(p,a.p)-N.dist(p,b.p))[0];
      if(best)return best;
      const node=nearNode(p,tol);
      if(node)return {kind:'node',id:node,p:graph.nodes[node]};
      const road=nearestRoad(p,tol+1,graph);
      return road?{kind:'road',id:road.road.id}:null;
    }
    function writeNet(graph){const p=session().plan;accept(N.rebuild(p,graph));net=session().plan.network || null;}
    function drawLine(){
      const plaza=$('line-tool').value==='plaza',original=network();
      if(draft.length<(plaza?3:2))return;
      const graph={...original,nodes:{...original.nodes},roads:original.roads.slice(),plazas:original.plazas.slice()};
      const id=uuid();
      if(plaza)graph.plazas.push({id,ring:draft.flatMap(p=>[p.x,p.y])});
      else {
        const ids=draft.map(p=>{
          const match=!p.free && nearNode(p,7/metrics().scale,graph);if(match)return match;
          const road=!p.free && nearestRoad(p,5/metrics().scale,graph),k=uuid();
          graph.nodes[k]=road?road.q:{x:p.x,y:p.y};
          if(road){const r=road.road;graph.roads[graph.roads.indexOf(r)]={...r,
            changed:r.changed || !!r.curved,nodes:r.nodes.toSpliced(road.i,0,k)};}
          return k;
        }).filter((v,i,all)=>!i||v!==all[i-1]);
        if(ids.length<2)return;
        graph.roads.push({id,nodes:ids,width:roadWidth(),curved:$('road-curve').checked,changed:true});
      }
      draft=[];$('line-tool').value='edit';focus={kind:plaza?'plaza':'road',id};writeNet(graph);sync();
    }
    const roadWidth=()=>limit($('road-width').valueAsNumber||6,2,60);
    function styleRoad(){
      if(focus?.kind!=='road')return;const g=network();
      writeNet({...g,roads:g.roads.map(r=>r.id===focus.id?{...r,width:roadWidth(),curved:$('road-curve').checked,changed:true}:r)});
    }
    $('road-width').onchange=$('road-curve').onchange=styleRoad;
    $('line-done').onclick=drawLine;
    $('line-tool').onchange=()=>{draft=[];focus=null;controls();paint();};
    function deleteLine(){
      if(!focus)return;const g=network(),{kind,id}=focus;focus=null;
      if(kind==='road') {
        const roads=g.roads.filter(r=>r.id!==id),used=new Set([...(g.bridgeEnds||[]),...roads.flatMap(r=>r.nodes)]);
        writeNet({...g,roads,nodes:Object.fromEntries(Object.entries(g.nodes).filter(([k])=>used.has(k)))});
      }
      if(kind==='plaza')writeNet({...g,plazas:g.plazas.filter(p=>p.id!==id)});
    }
    $('line-delete').onclick=deleteLine;
    function moveHandle(f,q) {
      const p=session().plan,g=network();
      if(f.kind==='node')writeNet({...g,nodes:{...g.nodes,[f.id]:q},roads:g.roads.map(r=>r.nodes.includes(f.id)?{...r,changed:true}:r)});
      if(f.kind==='plaza')writeNet({...g,plazas:g.plazas.map(s=>s.id===f.id?{...s,ring:s.ring.toSpliced(f.j,2,q.x,q.y)}:s)});
      if(f.kind==='pier')accept({...p,objects:p.objects.map((o,i)=>i===f.i?{...o,ring:o.ring.toSpliced(f.j,2,q.x,q.y)}:o)});
      if(f.kind==='runs'||f.kind==='gates'){
        const walls={...p.walls};
        for(const key of ['runs','gates'])walls[key]=walls[key].map(r=>r.map((v,i)=>r[i-i%2]===f.p.x && r[i-i%2+1]===f.p.y?(i%2?q.y:q.x):v));
        accept({...p,walls});
      }
    }
    function preview(){
      if(!area)return;const e=session();
      proposal=D.fill(e.plan,e.site,area,Number($('fill-seed').value)>>>0,limit(Number($('fill-density').value),0,100),
        $('fill-kind').value==='rebuild',overlaps,shape);
      sync();$('edit-hint').textContent=tr('Предпросмотр')+' · +'+proposal.added.length+' / −'+proposal.removed.length;paint();
    }
    $('fill-preview').onclick=preview;$('fill-apply').onclick=()=>{if(proposal)accept(proposal.plan);};
    for(const name of ['fill-kind','fill-seed','fill-density','area-shape'])$(name).oninput=()=>{proposal=null;sync();paint();};
    function down(ev) {
      const e=session(),p=position(ev),kind=tool();
      if(e.adding || !ev.isPrimary || ev.button!==0)return false;
      const start=(type,extra={})=>{stopAnimation();gesture={type,p,q:p,moved:false,...extra};
        try{canvas.setPointerCapture(ev.pointerId);}catch{}return true;};
      if(kind==='place')return start('place');
      if(kind==='region'){proposal=null;area=null;return start('region',{points:[p.x,p.y]});}
      if(kind==='network'){
        if($('line-tool').value!=='edit')return start('line');
        focus=pickHandle(p);
        if(focus?.kind==='road'){const r=network().roads.find(r=>r.id===focus.id);$('road-width').value=r.width;$('road-curve').checked=!!r.curved;}
        sync();paint();if(focus)return start('handle');
        return false;
      }
      const found=features(e.plan).reverse().find(f=>D.hit(f.ring,p.x,p.y) || (f.kind==='house'&&e.plan.yards?.[f.i]&&D.hit(e.plan.yards[f.i],p.x,p.y)));
      if(found){
        const included=selected.some(k=>same(k,found));
        if(ev.shiftKey)choose(included?selected.filter(k=>!same(k,found)):[...selected,found]);
        else if(!included)choose([found]);
        controls();paint();return start('objects');
      }
      if(ev.shiftKey)return start('box');
      choose([]);controls();paint();return false;
    }
    function move(ev){
      if(!gesture)return false;
      const p=bounded(position(ev)),g=gesture;evolve(g,p,ev);
      if(g.type==='region'&&$('area-shape').value==='lasso' && N.dist(p,pair(g.points,g.points.length-2))*metrics().scale>3)g.points.push(p.x,p.y);
      paint();return true;
    }
    function evolve(g,p,ev){
      g.moved ||= N.dist(g.p,p)*metrics().scale>=3;g.q=p;
      if(g.type==='objects'&&g.moved&&selected.length){
        const d=snap({x:p.x-g.p.x,y:p.y-g.p.y},ev.altKey);
        const source=session().plan;
        if(!g.base){
          // Неподвижная часть имеет одну запись кэша на весь жест.
          // Под указателем меняется только выбранная группа.
          const picked=new Set(selected.map(item=>item.kind+item.i));
          g.base={...D.housing(source,D.records(source).filter((_,i)=>!picked.has('house'+i))),
            hall:(source.hall||[]).filter((_,i)=>!picked.has('hall'+i)),
            objects:(source.objects||[]).filter((_,i)=>!picked.has('object'+i))};
        }
        g.preview=transform(source,selected,d.x,d.y);
      }
    }
    const box=g=>D.rectangle(Math.min(g.p.x,g.q.x),Math.min(g.p.y,g.q.y),Math.abs(g.p.x-g.q.x),Math.abs(g.p.y-g.q.y));
    function up(ev){
      if(!gesture)return false;
      const g=gesture,p=bounded(position(ev));evolve(g,p,ev);gesture=null;
      if(g.type==='place')place(p,ev.altKey);
      if(g.type==='objects'&&g.preview){
        session().landing=true;accept(g.preview,selected);session().landing=false;
      }
      if(g.type==='box'){const r=box(g),items=features(session().plan).filter(f=>{const c=D.centre(f.ring);return D.hit(r,c.x,c.y);});
        choose([...selected,...items.filter(f=>!selected.some(k=>same(k,f)))]);}
      if(g.type==='region'&&g.moved){const r=$('area-shape').value==='lasso'?g.points.concat(p.x,p.y):box(g);area=r.length>=6?r:null;}
      if(g.type==='line'){const q=bounded(snap(p,ev.altKey));if(!draft.length||N.dist(draft.at(-1),q)>0.5)draft.push({...q,free:ev.altKey});}
      if(g.type==='handle'&&g.moved&&focus?.p)moveHandle(focus,bounded(snap(p,ev.altKey)));
      controls();paint();return true;
    }
    function key(ev){
      if(ev.target.tagName==='INPUT'&&ev.key!=='Escape')return false;
      const mod=ev.ctrlKey||ev.metaKey;
      if(mod && ['z','y'].includes(ev.key.toLowerCase()))travel(ev.key.toLowerCase()==='z'&&!ev.shiftKey);
      else if(mod && ev.key.toLowerCase()==='d')copy();
      else if(ev.key==='Enter'&&tool()==='network'&&draft.length)drawLine();
      else if(ev.key==='Escape'&&(gesture||proposal||draft.length)){clearGesture();sync();paint();}
      else if(['Delete','Backspace'].includes(ev.key)&&tool()==='network')deleteLine();
      else return false;
      ev.preventDefault();ev.stopPropagation();return true;
    }
    function display(){return gesture?.base||proposal?.plan||animation?.base||session().plan;}
    function overlay(mark,scale){
      const e=session(),p=e.plan;
      if(animation){
        const elapsed=performance.now()-animation.start;
        animation.parts.forEach((part,i)=>{
          const t=limit((elapsed-animation.stagger*i/animation.parts.length)/180,0,1),v=part.incoming?t:1-t;
          if(v<=0&&!animation.landing)return;
          ctx.save();ctx.globalAlpha=animation.landing?1:v;const c=part.centre;
          const zoom=animation.landing?1+.035*(1-v):.9+.1*v;
          ctx.translate(c.x,c.y-(1-v)*3/scale);ctx.scale(zoom,zoom);ctx.translate(-c.x,-c.y);
          city.drawPlan(ctx,part.mini,p.extent/2,p.extent/2,p.extent,0,imageFor);ctx.restore();
        });
      }
      const stroke=(points,color,width=1)=>{if(!points.length)return;
        ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const q of points.slice(1))ctx.lineTo(q.x,q.y);
        ctx.lineWidth=width/scale;ctx.strokeStyle=color;ctx.stroke();};
      const dot=(q,color,r=3)=>{ctx.beginPath();ctx.arc(q.x,q.y,r/scale,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();};
      if(tool()==='select'||tool()==='place'){
        const current=gesture?.preview||p;
        if(gesture?.preview){
          const mini={extent:p.extent,town:p.town,footprint:[],blocks:[],square:[],
            houses:[],yards:[],houseAssets:[],objects:[],hall:[]};
          for(const {kind,i} of selected){
            if(kind==='house'){
              mini.houses.push(current.houses[i]);
              mini.yards.push(current.yards?.[i]);
              mini.houseAssets.push(current.houseAssets?.[i]);
            }else if(kind==='hall')mini.hall.push(current.hall[i]);
            else mini.objects.push(current.objects[i]);
          }
          city.drawPlan(ctx,mini,p.extent/2,p.extent/2,p.extent,0,imageFor);
        }
        for(const key of selected){
          const ring=key.kind==='house'?current.houses?.[key.i]:key.kind==='object'?current.objects?.[key.i]?.ring:current.hall?.[key.i];
          if(!ring)continue;
          if(gesture?.preview){
            const origin=key.kind==='house'?p.houses[key.i]:key.kind==='object'?p.objects[key.i].ring:p.hall[key.i];
            mark(origin,'transparent','#a59c89');
          }
          const c=D.centre(ring),step=p.extent/(e.site.n-1),water=!e.site.land[Math.round(c.y/step)*e.site.n+Math.round(c.x/step)];
          mark(ring,'transparent',water?'#df7358':'#e7ae43');
          if(key.kind==='house'&&$('parts').value!=='house')mark(current.yards?.[key.i],'rgba(240,181,72,.10)','#ccad6a');
        }
      }
      if(tool()==='network'){
        const g=network(),drag=gesture?.type==='handle'&&gesture.moved&&focus?.p;
        const q=drag?gesture.q:null;
        const graph=q&&focus.kind==='node'?{...g,nodes:{...g.nodes,[focus.id]:q}}:g;
        for(const r of graph.roads)stroke(N.route(graph,r),r.id===focus?.id?'#e29923':'rgba(34,100,99,.55)',r.id===focus?.id?3:1);
        for(const a of Object.values(graph.nodes))dot(a,'#397573',2.3);
        for(const id of graph.bridgeEnds||[])dot(graph.nodes[id],'#b9652b',5);
        for(const plaza of graph.plazas) {mark(plaza.ring,'rgba(227,169,62,.12)','#a77828');
          for(let i=0;i<plaza.ring.length;i+=2)dot(pair(plaza.ring,i),'#a77828',2.6);}
        for(const line of [...(p.walls?.runs||[]),...(p.walls?.gates||[]),...(p.objects||[]).filter(o=>o.kind==='pier').map(o=>o.ring)])
          for(let i=0;i<line.length;i+=2)dot(pair(line,i),'#976545',2.7);
        if(q){stroke([focus.p,q],'#db9232',2);dot(q,'#db9232',4);}
        stroke(draft,'#ae6f20',2);for(const pt of draft)dot(pt,'#ae6f20');
      }
      let region=tool()==='region'?area:null;
      if(gesture?.type==='box'||gesture?.type==='region')region=gesture.points&&$('area-shape').value==='lasso'?gesture.points:box(gesture);
      if(region?.length>=6)mark(region,'rgba(39,133,115,.10)','#287e73');
      if(proposal){for(const r of proposal.added)mark(r,'rgba(78,162,108,.24)','#43805a');
        for(const r of proposal.removed)mark(r,'rgba(182,83,55,.20)','#af543c');}
    }
    return {open,sync,observe,legacy,legacySelected,down,move,up,display,overlay,key,remove,changeTool,
      cancel:()=>{gesture=null;paint();},close:()=>{
        clearGesture();stopAnimation();past=[];future=[];selected=[];net=null;last=null;area=null;focus=null;
      }};
  }
  window.AF.CityWorkshop={workshop};
})();
