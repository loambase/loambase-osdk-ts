import {
  computed,
  effectScope,
  getCurrentInstance,
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
  provide,
  ref,
  shallowRef,
  type App,
  type ComputedRef,
  type EffectScope,
  type InjectionKey,
  type Plugin,
} from 'vue';
import {
  LoambaseCache,
  createAutoTransport,
  type DataInvalidatedEvent,
  type LoambaseErrorLike,
  type LoambaseFixtureSet,
  type LoambaseTransport,
} from '@loambase/osdk-app-core';

export interface LoambaseVueOptions {
  /** Explicit transport implementation; defaults to `createAutoTransport({ fixtures })`. */
  transport?: LoambaseTransport;
  /** Offline sandbox fixtures used only when outside a hosted iframe / bridge. */
  fixtures?: LoambaseFixtureSet;
  /** Optional shared `LoambaseCache` instance. */
  cache?: LoambaseCache;
  /** Global error callback invoked whenever any composable reports a transport error. */
  onError?: (error: LoambaseErrorLike) => void;
}

export interface LoambaseVueContext {
  readonly transport: LoambaseTransport;
  readonly cache: LoambaseCache;
  readonly fixtures?: LoambaseFixtureSet;
  readonly lastError: ComputedRef<LoambaseErrorLike | null>;
  readonly lastInvalidation: ComputedRef<DataInvalidatedEvent | null>;
  readonly invalidationCount: ComputedRef<number>;
  readonly reportError: (err: LoambaseErrorLike | null) => void;
  readonly clearError: () => void;
  readonly dispose: () => void;
}

export const LOAMBASE_INJECTION_KEY: InjectionKey<LoambaseVueContext> = Symbol('loambase-osdk');

const scopeContextMap = new WeakMap<EffectScope, LoambaseVueContext>();

function createLoambaseContext(options?: LoambaseVueOptions): LoambaseVueContext {
  const cache = options?.cache ?? new LoambaseCache();
  const transport = options?.transport ?? createAutoTransport({ fixtures: options?.fixtures });
  const fixtures = options?.fixtures;
  const onError = options?.onError;

  const ctxScope = effectScope(true);
  const state = ctxScope.run(() => {
    const _lastError = shallowRef<LoambaseErrorLike | null>(null);
    const _lastInvalidation = shallowRef<DataInvalidatedEvent | null>(null);
    const _invalidationCount = ref<number>(0);

    const lastError = computed(() => _lastError.value);
    const lastInvalidation = computed(() => _lastInvalidation.value);
    const invalidationCount = computed(() => _invalidationCount.value);

    return {
      _lastError,
      _lastInvalidation,
      _invalidationCount,
      lastError,
      lastInvalidation,
      invalidationCount,
    };
  })!;

  let disposed = false;
  let unsubInvalidation: (() => void) | undefined;

  if (transport.onDataInvalidated) {
    unsubInvalidation = transport.onDataInvalidated((evt) => {
      if (disposed) return;
      state._lastInvalidation.value = evt;
      state._invalidationCount.value += 1;
      if (evt.objectNames && evt.objectNames.length > 0) {
        cache.invalidateObjects(evt.objectNames);
      } else {
        cache.invalidateAll();
      }
    });
  }

  const reportError = (err: LoambaseErrorLike | null): void => {
    if (disposed) return;
    state._lastError.value = err;
    if (err && onError) {
      onError(err);
    }
  };

  const clearError = (): void => {
    state._lastError.value = null;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    unsubInvalidation?.();
    unsubInvalidation = undefined;
    ctxScope.stop();
  };

  return {
    transport,
    cache,
    fixtures,
    lastError: state.lastError,
    lastInvalidation: state.lastInvalidation,
    invalidationCount: state.invalidationCount,
    reportError,
    clearError,
    dispose,
  };
}

/**
 * Vue 3 plugin that installs a shared Loambase transport, cache, and error context across the application.
 *
 * Usage: `app.use(createLoambasePlugin({ fixtures }))`
 */
export function createLoambasePlugin(options?: LoambaseVueOptions): Plugin {
  return {
    install(app: App, installOptions?: LoambaseVueOptions) {
      const mergedOptions = installOptions ? { ...options, ...installOptions } : options;
      const ctx = createLoambaseContext(mergedOptions);
      app.provide(LOAMBASE_INJECTION_KEY, ctx);

      const appWithLifecycle = app as App & { onUnmount?: (cleanup: () => void) => void };
      if (typeof appWithLifecycle.onUnmount === 'function') {
        appWithLifecycle.onUnmount(() => {
          ctx.dispose();
        });
      } else if (typeof app.unmount === 'function') {
        const originalUnmount = app.unmount.bind(app);
        app.unmount = () => {
          ctx.dispose();
          return originalUnmount();
        };
      }
    },
  };
}

/**
 * Composition API provider that supplies a Loambase context to the current component subtree
 * or standalone Vue `effectScope`, cleaning up invalidation subscriptions via `onScopeDispose`.
 */
export function provideLoambase(options?: LoambaseVueOptions): LoambaseVueContext {
  const ctx = createLoambaseContext(options);

  if (getCurrentInstance()) {
    provide(LOAMBASE_INJECTION_KEY, ctx);
  }

  const scope = getCurrentScope();
  if (scope) {
    scopeContextMap.set(scope, ctx);
    onScopeDispose(() => {
      scopeContextMap.delete(scope);
      ctx.dispose();
    });
  }

  return ctx;
}

/**
 * Retrieves the nearest Loambase Vue context from the current component tree, `app.use(...)` plugin,
 * or enclosing `effectScope`.
 */
export function useLoambaseContext(): LoambaseVueContext {
  const currentScope = getCurrentScope();
  if (currentScope) {
    const direct = scopeContextMap.get(currentScope);
    if (direct) return direct;
  }

  if (hasInjectionContext()) {
    const injected = inject<LoambaseVueContext | null>(LOAMBASE_INJECTION_KEY, null);
    if (injected) return injected;
  }

  let cursor = (currentScope as (EffectScope & { parent?: EffectScope }) | undefined)?.parent;
  while (cursor) {
    const inherited = scopeContextMap.get(cursor);
    if (inherited) return inherited;
    cursor = (cursor as EffectScope & { parent?: EffectScope }).parent;
  }

  throw new Error(
    'useLoambase* composables must be used inside a Vue app with createLoambasePlugin() or an active scope calling provideLoambase()',
  );
}

export function useLoambaseTransport(): LoambaseTransport {
  return useLoambaseContext().transport;
}

export function useLoambaseCache(): LoambaseCache {
  return useLoambaseContext().cache;
}

export function useLoambaseLastError(): {
  error: ComputedRef<LoambaseErrorLike | null>;
  clearError: () => void;
} {
  const { lastError, clearError } = useLoambaseContext();
  return { error: lastError, clearError };
}
