'use strict';

self.window = self;
importScripts('appearance.js', 'mapdoc.js', 'worldgen.js');

self.onmessage = async ({ data }) => {
  try {
    const world = await self.AF.WorldGen.generate(data);
    self.postMessage({ ok: true, w: world.w, h: world.h, mask: world.mask }, [world.mask.buffer]);
  } catch (err) {
    self.postMessage({ ok: false, error: (err && err.message) || String(err) });
  }
};
