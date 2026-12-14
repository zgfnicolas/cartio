export class TestClock {
  #current: Date;

  constructor(initial: Date = new Date('2026-01-01T12:00:00.000Z')) {
    this.#current = new Date(initial);
  }

  now(): Date {
    return new Date(this.#current);
  }

  set(value: Date): void {
    this.#current = new Date(value);
  }

  advance(milliseconds: number): void {
    this.#current = new Date(this.#current.getTime() + milliseconds);
  }
}
