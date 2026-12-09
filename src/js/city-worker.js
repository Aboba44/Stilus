'use strict';

self.AF = {};
importScripts('city-details.js', 'city-walls.js', 'city-riverbank.js', 'city-preview.js');
self.onmessage = ({ data }) => {
  const { plan, lots } = self.AF.CityPreview.buildDistricts(data.site, data.form, data.seed, data.rotation, data.character);
  self.postMessage({ plan, lots });
};
