/** Turn three.js' CommonJS build into a script that defines `window.THREE` inside the sandbox. */
export function wrapThreeCjs(cjs: string): string {
  return `(function(){var module={exports:{}};var exports=module.exports;${cjs}\nwindow.THREE=module.exports;})();`;
}
