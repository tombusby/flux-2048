'use strict';
// Hands the five-cell weights to relay-worker.js.
importScripts('wide.js','extendedWeights.js','wideWeights.js');
postMessage(wideWeights,[wideWeights.buffer]);
