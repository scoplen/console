// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, test as vitestTest, vi } from "vitest";

interface MethodHandle {
  mock: {
    restore(): void;
  };
}

function findDescriptor(
  obj: object,
  key: PropertyKey,
): { owner: object; desc: PropertyDescriptor } | undefined {
  let cur: object | null = obj;
  while (cur) {
    const desc = Object.getOwnPropertyDescriptor(cur, key);
    if (desc) return { owner: cur, desc };
    cur = Object.getPrototypeOf(cur);
  }
  return undefined;
}

export function createMockScope() {
  const restores: (() => void)[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function method<T extends object, K extends keyof T>(
    target: T,
    key: K,
    implementation: (...args: any[]) => any,
  ): MethodHandle {
    const hadOwn = Object.prototype.hasOwnProperty.call(target, key);
    const ownDesc = Object.getOwnPropertyDescriptor(target, key);
    const inherited = findDescriptor(target, key);
    Object.defineProperty(target, key, {
      value: implementation,
      configurable: true,
      writable: true,
      enumerable: ownDesc?.enumerable ?? inherited?.desc.enumerable ?? true,
    });

    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      if (hadOwn && ownDesc) {
        Object.defineProperty(target, key, ownDesc);
      } else {
        Reflect.deleteProperty(target, key);
      }
    };
    restores.push(restore);
    return { mock: { restore } };
  }

  function restoreAll() {
    while (restores.length > 0) {
      const fn = restores.pop();
      fn?.();
    }
    vi.useRealTimers();
  }

  const timers = {
    enable(options?: { apis?: string[]; now?: number }) {
      vi.useFakeTimers({
        toFake: (options?.apis ?? ["Date"]) as never,
        now: options?.now,
      });
    },
    tick(ms: number) {
      vi.advanceTimersByTime(ms);
    },
    reset() {
      vi.useRealTimers();
    },
  };

  return { method, restoreAll, timers };
}

export const mock = createMockScope();
export { afterEach, beforeEach };

export function test(
  name: string,
  fn: (t: { mock: ReturnType<typeof createMockScope> }) => void | Promise<void>,
) {
  vitestTest(name, async () => {
    const scope = createMockScope();
    try {
      await fn({ mock: scope });
    } finally {
      scope.restoreAll();
    }
  });
}
