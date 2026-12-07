/* Сгенерировано train_ranker.js. Не редактировать вручную. */
(function (global) {
  'use strict';
  global.BOT_RANKER_WEIGHTS = [-4.0143,1.25,0.6936,0.4902,1.4105,0.4902,0.8996,-1.4713,-2.1293,-0.523,-0.1745,4.6386,0.599];
  global.BOT_RANKER_META = {
  "features": [
    "bias",
    "maxExampleSim",
    "top3ExampleSim",
    "tokenCoverage",
    "idfCoverage",
    "synonymCoverage",
    "exactExample",
    "lengthRatio",
    "intentPrior",
    "queryLength",
    "intentTokens",
    "bigramSim",
    "orderedCoverage"
  ],
  "trainedAt": "2026-11-07T18:21:32.679Z",
  "trainSamples": 52464,
  "validation": {
    "total": 274,
    "correct": 271,
    "unknown": 0,
    "accuracy": 0.9890510948905109
  },
  "golden": {
    "total": 73,
    "correct": 73,
    "unknown": 0,
    "accuracy": 1
  }
};
})(typeof window !== 'undefined' ? window : globalThis);
