/** Auf Android beobachtet `folder-watch.ts` den Vault. */
export default {
  subscribe: () => Promise.reject(new Error('@parcel/watcher: not on Android')),
};
