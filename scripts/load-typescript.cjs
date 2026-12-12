const fs = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');

module.exports = function load(file, imports = {}) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const target = { exports: {} };
  compileFunction(source, ['require', 'module', 'exports'], {
    filename: path.resolve(file),
  })(
    (id) => (id in imports ? imports[id] : require(id)),
    target,
    target.exports,
  );
  return target.exports;
};
