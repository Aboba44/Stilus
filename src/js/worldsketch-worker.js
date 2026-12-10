'use strict';

// Модули генератора привязываются к AF и в окне, и в рабочем потоке.
self.window = self;
importScripts('appearance.js', 'mapdoc.js', 'worldsketch.js');

self.onmessage = ({ data }) => {
  const mask = self.AF.WorldSketch.refine(data);
  self.postMessage(mask, [mask.buffer]);
};
