import { computed, shallowRef, type ComputedRef, type ShallowRef } from 'vue';
import type { HostContext } from '@loambase/osdk-app-core';
import { useLoambaseContext } from '../plugin.js';
import { safeOnScopeDispose } from './_shared.js';

export interface UseHostContextReturn {
  context: ShallowRef<HostContext | null>;
  theme: ComputedRef<'light' | 'dark'>;
  embed: ComputedRef<boolean>;
  isDraft: ComputedRef<boolean>;
  shadowMode: ComputedRef<boolean>;
  caseId: ComputedRef<string | undefined>;
  launchParams: ComputedRef<Record<string, unknown>>;
  capabilities: ComputedRef<string[]>;
  urlState: ComputedRef<Record<string, string>>;
  transportMode: 'bridge' | 'http' | 'fixture';
}

export interface UseLaunchParamsReturn<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  launchParams: ComputedRef<Partial<T>>;
  caseId: ComputedRef<string | undefined>;
  shadowMode: ComputedRef<boolean>;
}

export function useHostContext(): UseHostContextReturn {
  const { transport } = useLoambaseContext();
  const context = shallowRef<HostContext | null>(null);

  let active = true;
  void transport
    .getContext()
    .then((ctx) => {
      if (active) context.value = ctx;
    })
    .catch(() => {
      // Leave null if host context is unavailable
    });

  const unsub = transport.onContextChange((ctx) => {
    if (active) context.value = ctx;
  });

  safeOnScopeDispose(() => {
    active = false;
    unsub();
  });

  return {
    context,
    theme: computed(() => context.value?.theme || 'light'),
    embed: computed(() => context.value?.embed === true),
    isDraft: computed(() => context.value?.definitionRef === 'draft'),
    shadowMode: computed(() => context.value?.shadowMode === true),
    caseId: computed(() => context.value?.caseId),
    launchParams: computed(() => context.value?.launchParams ?? {}),
    capabilities: computed(() => context.value?.capabilities ?? []),
    urlState: computed(() => context.value?.urlState ?? {}),
    transportMode: transport.mode,
  };
}

/**
 * Convenience composable for reading host-injected launch parameters (reacts to live context switches).
 */
export function useLaunchParams<
  T extends Record<string, unknown> = Record<string, unknown>,
>(): UseLaunchParamsReturn<T> {
  const { launchParams, caseId, shadowMode } = useHostContext();
  return {
    launchParams: computed(() => launchParams.value as Partial<T>),
    caseId,
    shadowMode,
  };
}
