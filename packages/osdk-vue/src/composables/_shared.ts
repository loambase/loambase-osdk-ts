import {
  getCurrentScope,
  onScopeDispose,
  toValue,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue';
import type { LoambaseErrorLike } from '@loambase/osdk-app-core';

/**
 * Accepts a plain value, Ref/ShallowRef (including subtype Refs), ComputedRef, or getter function.
 */
export type ReactiveSource<T> = MaybeRefOrGetter<T> | Readonly<Ref<T>>;

export function resolveSource<T>(source: ReactiveSource<T>): T {
  return toValue(source as MaybeRefOrGetter<T>);
}

export function resolveOptionalSource<T>(
  source: ReactiveSource<T | undefined> | undefined,
): T | undefined {
  if (source === undefined) return undefined;
  return toValue(source as MaybeRefOrGetter<T | undefined>);
}

export function isAbortError(err: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message)))
  );
}

export function toLoambaseError(err: unknown): LoambaseErrorLike {
  return (err instanceof Error ? err : new Error(String(err))) as LoambaseErrorLike;
}

export function safeOnScopeDispose(fn: () => void): void {
  if (getCurrentScope()) {
    onScopeDispose(fn);
  }
}
