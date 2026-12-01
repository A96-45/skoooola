type Listener<T = any> = (payload: T) => void;

class LocalEventBus {
  private listeners: Record<string, Set<Listener>> = {};

  on(event: string, listener: Listener) {
    if (!this.listeners[event]) {
      this.listeners[event] = new Set();
    }
    this.listeners[event].add(listener);
  }

  off(event: string, listener: Listener) {
    this.listeners[event]?.delete(listener);
  }

  emit(event: string, payload: any) {
    this.listeners[event]?.forEach((listener) => listener(payload));
  }

}

export const realtime = new LocalEventBus();
