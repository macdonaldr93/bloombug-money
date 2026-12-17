/**
 * A bounded cache that keeps what's in use. Entries live in two maps: a hit
 * in `recent` is one lookup, a hit in `old` moves the entry to `recent`, and
 * when `recent` holds `max` it becomes `old`, dropping only entries not used
 * since the last swap. So the `max` most recently used entries are always
 * kept, and it never holds more than twice `max`.
 * @internal Not exported from the package.
 */
export class Lru<K, V> {
  #recent = new Map<K, V>();
  #old = new Map<K, V>();
  readonly #max: number;

  constructor(max: number) {
    this.#max = max;
  }

  get size(): number {
    return this.#recent.size + this.#old.size;
  }

  get(key: K): V | undefined {
    const value = this.#recent.get(key);
    if (value !== undefined) return value;
    const old = this.#old.get(key);
    if (old !== undefined) {
      this.#old.delete(key);
      this.#add(key, old);
    }
    return old;
  }

  set(key: K, value: V): void {
    if (this.#recent.has(key)) {
      this.#recent.set(key, value);
    } else {
      this.#old.delete(key);
      this.#add(key, value);
    }
  }

  delete(key: K): void {
    this.#recent.delete(key);
    this.#old.delete(key);
  }

  #add(key: K, value: V): void {
    if (this.#recent.size >= this.#max) {
      this.#old = this.#recent;
      this.#recent = new Map();
    }
    this.#recent.set(key, value);
  }
}
