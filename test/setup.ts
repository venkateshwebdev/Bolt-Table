// jsdom has no layout engine. Give the scroll container and rows fixed sizes so the
// virtualizer has a viewport to fill.
const dims = (scroll: number, row: number) =>
  function (this: HTMLElement) {
    if (this.hasAttribute?.("data-bt-scroll")) return scroll;
    if (this.hasAttribute?.("data-bt-row")) return row;
    return 0;
  };
Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: dims(1000, 1000) });
Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: dims(600, 40) });
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: dims(1000, 0) });
Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: dims(600, 0) });

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as any).ResizeObserver = ResizeObserverStub;

if (!window.matchMedia) {
  (window as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
}

// jsdom doesn't implement element scrolling.
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = function () {} as typeof Element.prototype.scrollTo;

// jsdom has no PointerEvent; React's pointer handlers need button/pointerType.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  (window as any).PointerEvent = PointerEventPolyfill;
}

// Recent Node versions shadow jsdom's localStorage with an unusable global; install an in-memory one.
{
  let usable = false;
  try {
    usable = typeof localStorage !== "undefined" && localStorage !== null && typeof localStorage.setItem === "function";
  } catch {
    usable = false;
  }
  if (!usable) {
    class MemoryStorage {
      private map = new Map<string, string>();
      get length() {
        return this.map.size;
      }
      key(i: number) {
        return Array.from(this.map.keys())[i] ?? null;
      }
      getItem(k: string) {
        return this.map.has(k) ? this.map.get(k)! : null;
      }
      setItem(k: string, v: string) {
        this.map.set(k, String(v));
      }
      removeItem(k: string) {
        this.map.delete(k);
      }
      clear() {
        this.map.clear();
      }
    }
    (globalThis as any).Storage = MemoryStorage;
    const storage = new MemoryStorage();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
  }
}
