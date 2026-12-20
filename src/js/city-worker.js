'use strict';

self.AF = {};
importScripts('city-details.js', 'city-walls.js', 'city-riverbank.js', 'city-quarters.js', 'city-screen.js', 'city-preview.js');
self.onmessage = ({ data }) => {
  const built = self.AF.CityPreview.buildDistricts(data.site, data.form, data.seed, data.rotation, data.character);
  if (!built) { self.postMessage(null); return; }
  const {plan,lots}=built;
  const {material}=data;
  if (plan.walls) plan.walls.material=material;
  if (data.site.n>=401 && typeof OffscreenCanvas==='function') {
    const preview=self.AF.CityScreen.makePreview(plan,lots);
    self.postMessage({plan,lots,preview},[preview.vacant.buffer,preview.filled.buffer,preview.rank.buffer]);
  } else self.postMessage({plan,lots});
};
