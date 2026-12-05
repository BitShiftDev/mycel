import { describe, expect, it } from 'vitest';
import { allowEs5Subclass } from './es5-subclass';

class Base {
  static label = 'Basis';
  #secret = 'privat';
  constructor(readonly name: string) {}
  greet(): string {
    return `${this.name} ${this.#secret}`;
  }
}

/** Eine Unterklasse, wie TypeScript sie nach ES5 übersetzt. */
function es5Subclass(parent: typeof Base) {
  function Child(this: object, name: string) {
    const self = (parent as unknown as (this: object, name: string) => object).call(this, name);
    return self || this;
  }
  Child.prototype = Object.create(parent.prototype) as object;
  Child.prototype.constructor = Child;
  (Child.prototype as { shout(): string }).shout = function (this: Base) {
    return this.greet().toUpperCase();
  };
  return Child as unknown as new (name: string) => Base & { shout(): string };
}

describe('allowEs5Subclass', () => {
  const Exported = allowEs5Subclass(Base);

  it('lässt nach ES5 übersetzte Plugins erben', () => {
    const Child = es5Subclass(Exported);
    const child = new Child('Kind');
    expect(child.shout()).toBe('KIND PRIVAT');
    expect(child).toBeInstanceOf(Child);
    expect(child).toBeInstanceOf(Base);
    expect(child).toBeInstanceOf(Exported);
  });

  it('verhält sich bei new, extends und statischen Mitgliedern wie die Klasse', () => {
    class Modern extends Exported {}
    expect(new Modern('Neu').greet()).toBe('Neu privat');
    expect(new Exported('Direkt')).toBeInstanceOf(Base);
    expect(Exported.label).toBe('Basis');
    expect(Exported.prototype).toBe(Base.prototype);
    expect(allowEs5Subclass(Base)).toBe(Exported);
  });

  it('wirft beim Aufruf ohne passendes this und lässt andere Werte in Ruhe', () => {
    expect(() => (Exported as unknown as () => void)()).toThrow('new');
    const fn = (): void => undefined;
    expect(allowEs5Subclass(fn)).toBe(fn);
    expect(allowEs5Subclass('1.0')).toBe('1.0');
  });
});
