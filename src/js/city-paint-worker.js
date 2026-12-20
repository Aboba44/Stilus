'use strict';

// Отдельный Canvas для скольжения и приближения карты. На один запрос
// приходится только видимый фрагмент. Геометрию держим лишь для одного города.
self.AF={};
importScripts('city-details.js','city-walls.js','city-riverbank.js','city-quarters.js',
  'city-art.js','city-gardens.js','city-landmarks.js','city-scene.js','city-preview.js');
let current;
self.onmessage=({data:{plan,x,y,w,h,scale}})=>{
  if (plan) current=plan;
  const canvas=new OffscreenCanvas(w,h), c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,-x*scale,-y*scale);
  const size=current.extent;
  self.AF.CityPreview.drawPlan(c,current,size/2,size/2,size,0,()=>({overlay:true}));
  const image=canvas.transferToImageBitmap();
  self.postMessage(image,[image]);
};
