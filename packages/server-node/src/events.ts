// In-process fan-out of DeviceEvents to SSE subscribers.
import type {DeviceEvent, DeviceEventMap, DeviceEventName} from '@luach/contract';

type Listener = (e: DeviceEvent) => void;

export class EventHub {
  private readonly listeners = new Set<Listener>();
  private readonly closers = new Set<() => void>();

  get size(): number {
    return this.listeners.size;
  }

  emit<K extends DeviceEventName>(type: K, data: DeviceEventMap[K]): void {
    const e = {type, data} as DeviceEvent;
    for (const l of this.listeners) {
      try {
        l(e);
      } catch {
        // a broken subscriber must not affect the others
      }
    }
  }

  /** Returns an unsubscribe function. `onClose` runs when the hub shuts down. */
  subscribe(l: Listener, onClose: () => void): () => void {
    this.listeners.add(l);
    this.closers.add(onClose);
    return () => {
      this.listeners.delete(l);
      this.closers.delete(onClose);
    };
  }

  closeAll(): void {
    for (const c of [...this.closers]) c();
    this.listeners.clear();
    this.closers.clear();
  }
}
