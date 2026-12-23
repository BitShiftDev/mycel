import { t } from '@mycel/i18n';

/**
 * Plugins, die ihr Bundler nach ES5 übersetzt hat, erben noch mit Funktionen:
 * `Base.call(this, app, manifest) || this`. Eine ES6-Klasse lässt sich so nicht aufrufen
 * („Class constructor cannot be invoked without 'new'“), und das Plugin lädt gar nicht (im Korpus
 * Mind Map und Note Refactor; Bauplan 6.2).
 *
 * {@link allowEs5Subclass} gibt deshalb jede Klasse des Moduls `obsidian` als Stellvertreter
 * heraus, der auch ohne `new` funktioniert: Er baut das Objekt mit `Reflect.construct` für die
 * Unterklasse und gibt es zurück, womit der übersetzte Code anstelle von `this` weiterarbeitet.
 * `new`, `extends`, `instanceof` und statische Mitglieder verhalten sich wie bei der Klasse selbst.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClass = abstract new (...args: any[]) => unknown;

const proxies = new WeakMap<AnyClass, AnyClass>();

function isClass(value: unknown): value is AnyClass {
  return typeof value === 'function' && /^class\b/.test(Function.prototype.toString.call(value));
}

/** Der Stellvertreter einer Klasse; andere Werte kommen unverändert zurück. */
export function allowEs5Subclass<T>(value: T): T {
  if (!isClass(value)) return value;
  let proxy = proxies.get(value);
  if (!proxy) {
    proxy = new Proxy(value, {
      apply(target, thisArg: unknown, args: unknown[]) {
        const subclass = (thisArg as { constructor?: unknown } | null | undefined)?.constructor;
        if (typeof subclass !== 'function' || !(thisArg instanceof target)) {
          throw new TypeError(t('pluginErrors.needsNew', { name: target.name }));
        }
        return Reflect.construct(target, args, subclass) as unknown;
      },
    });
    proxies.set(value, proxy);
  }
  return proxy as T;
}
