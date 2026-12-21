// ANTLR requires a callable CommonJS assert. Quint also imports assert.strict.
function assert(condition, message = "Quint assertion failed") {
  if (!condition) throw new Error(message);
}

module.exports = Object.assign(assert, {
  strict: assert,
  fail(message) {
    throw new Error(message);
  },
  inspect: { custom: Symbol.for("nodejs.util.inspect.custom") },
  isDeepStrictEqual: require("lodash/isEqual"),
  Presets: { rect: {} },
  SingleBar: class {
    start() {}
    update() {}
    stop() {}
  },
});
