// Node before 26 has no Temporal: the published CLI runs on Node 20+, so load the polyfill there.
if (!globalThis.Temporal) {
  const { Temporal } = await import("temporal-polyfill");
  Object.assign(globalThis, { Temporal });
}
