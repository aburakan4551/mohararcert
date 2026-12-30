// The engine (src/services/providers/local.provider.js) reads and writes localStorage. On the
// server that is this memory, filled from and saved to the trial database around each request.
// Imported before the engine.
export const memory = new Map()
const session = new Map()

const storageOver = (map) => ({
  getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
  setItem: (key, value) => { map.set(String(key), String(value)) },
  removeItem: (key) => { map.delete(String(key)) },
  clear: () => map.clear()
})

for (const [name, map] of [['localStorage', memory], ['sessionStorage', session]]) {
  Object.defineProperty(globalThis, name, { value: storageOver(map), configurable: true, writable: true })
}
