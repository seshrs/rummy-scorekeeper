import type { AppStore } from './store';

/**
 * Late-bound reference to the Redux store. The socket layer needs the store,
 * while the store's slices import the socket emitters; going through this
 * module avoids a circular import at startup.
 */
let storeRef: AppStore | null = null;

export function setStore(store: AppStore) {
  storeRef = store;
}

export function getStore(): AppStore {
  if (!storeRef) throw new Error('store not initialized');
  return storeRef;
}
