import { useSyncExternalStore } from 'react';

/**
 * State that outlives the screens, because Android creates them again when the
 * text size changes.
 */
export function createStore<State>(initial: State) {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const get = () => state;
  return {
    get,
    set(next: State | ((current: State) => State)) {
      const value =
        typeof next === 'function'
          ? (next as (current: State) => State)(state)
          : next;
      if (value === state) return;
      state = value;
      listeners.forEach(listener => listener());
    },
    reset() {
      this.set(initial);
    },
    use: () => useSyncExternalStore(subscribe, get),
  };
}
