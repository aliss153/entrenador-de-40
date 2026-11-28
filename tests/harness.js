'use strict';
// Mini arnés de pruebas sin dependencias externas (solo Node.js).
const assert = require('assert');
const tests = [];

function test(name, fn) { tests.push({ name, fn }); }

function run(filter) {
  let pass = 0, fail = 0;
  const failures = [];
  const list = filter ? tests.filter(t => t.name.indexOf(filter) >= 0) : tests;
  list.forEach(t => {
    try { t.fn(); pass++; console.log('  ✔ ' + t.name); }
    catch (e) { fail++; failures.push({ name: t.name, error: e }); console.log('  ✘ ' + t.name + '\n      ' + String(e && e.message).split('\n').join('\n      ')); }
  });
  console.log('\n' + pass + ' pasaron, ' + fail + ' fallaron, ' + list.length + ' en total.');
  return { pass, fail, failures };
}

module.exports = { test, run, assert };
