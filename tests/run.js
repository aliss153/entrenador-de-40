'use strict';
// Ejecuta todas las pruebas: node tests/run.js [filtro]
const fs = require('fs');
const path = require('path');
const h = require('./harness');

fs.readdirSync(__dirname).filter(f => /\.test\.js$/.test(f)).sort().forEach(f => {
  console.log('\n# ' + f);
  require(path.join(__dirname, f));
});
const res = h.run(process.argv[2]);
process.exit(res.fail ? 1 : 0);
