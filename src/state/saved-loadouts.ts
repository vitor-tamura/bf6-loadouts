'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { GAME_VERSION } from '@/data/build';
import type { Loadout } from '@/lib/loadout';
import {
  EMPTY_FILE,
  STORAGE_KEY,
  addLoadout,
  deleteLoadout,
  duplicateLoadout,
  readSaved,
  renameLoadout,
  writeSaved,
  type Clock,
  type ReadResult,
  type Result,
  type SavedLoadout,
  type SavedLoadoutsFile,
} from '@/lib/saved-loadouts';

/**
 * "Meus loadouts" no React.
 *
 * As regras ficam em `src/lib/saved-loadouts.ts`; aqui só se decide de onde vem
 * o `Storage` e quando ler. A lista é lida depois da montagem, nunca no render:
 * as páginas são geradas no build, e o servidor não tem `localStorage`.
 *
 * Cada ação lê o arquivo de novo antes de mudar, e só atualiza a tela depois
 * que a gravação deu certo. Assim uma alteração feita em outra aba não é
 * atropelada, e a tela nunca mostra algo que não ficou salvo.
 */

/** `window.localStorage` pode lançar só de ser acessado (cookies bloqueados). */
function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

const clock: Clock = {
  now: () => new Date().toISOString(),
  newId: () =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
};

interface SavedLoadoutsState {
  items: SavedLoadout[];
  loaded: boolean;
  readOnly: boolean;
  aviso: ReadResult['aviso'];

  reload: () => void;
  save: (loadout: Loadout, name?: string) => Result<SavedLoadout>;
  rename: (id: string, name: string) => Result<void>;
  duplicate: (id: string) => Result<SavedLoadout>;
  remove: (id: string) => Result<void>;
}

export const useSavedLoadouts = create<SavedLoadoutsState>((set) => {
  function apply(read: ReadResult) {
    set({ items: read.file.items, loaded: true, readOnly: read.readOnly, aviso: read.aviso });
  }

  /**
   * Lê o arquivo atual, aplica a mudança e grava. Erro de regra ou de gravação
   * não muda a tela; erro de "não encontrado" relê, porque a lista estava velha.
   */
  function mutate<T>(change: (file: SavedLoadoutsFile) => Result<{ file: SavedLoadoutsFile; value: T }>): Result<T> {
    const storage = browserStorage();
    const current = readSaved(storage);
    if (current.readOnly) {
      apply(current);
      return { ok: false, error: current.aviso === 'versao-nova' ? 'somente-leitura' : 'indisponivel' };
    }

    const changed = change(current.file);
    if (!changed.ok) {
      if (changed.error === 'nao-encontrado') apply(current);
      return changed;
    }

    const written = writeSaved(storage, changed.value.file);
    if (!written.ok) return written;
    apply({ file: changed.value.file, readOnly: false, aviso: null });
    return { ok: true, value: changed.value.value };
  }

  return {
    items: EMPTY_FILE.items,
    loaded: false,
    readOnly: false,
    aviso: null,

    reload: () => apply(readSaved(browserStorage())),

    save: (loadout, name) =>
      mutate((file) => {
        const r = addLoadout(file, { loadout, name, gameVersion: GAME_VERSION }, clock);
        return r.ok ? { ok: true, value: { file: r.value.file, value: r.value.item } } : r;
      }),

    rename: (id, name) =>
      mutate((file) => {
        const r = renameLoadout(file, id, name, clock);
        return r.ok ? { ok: true, value: { file: r.value, value: undefined } } : r;
      }),

    duplicate: (id) =>
      mutate((file) => {
        const r = duplicateLoadout(file, id, clock);
        return r.ok ? { ok: true, value: { file: r.value.file, value: r.value.item } } : r;
      }),

    remove: (id) =>
      mutate((file) => {
        const r = deleteLoadout(file, id);
        return r.ok ? { ok: true, value: { file: r.value, value: undefined } } : r;
      }),
  };
});

/**
 * Lê a lista ao montar e acompanha as outras abas.
 *
 * O evento `storage` só dispara nas abas que não fizeram a gravação, e é
 * exatamente o que falta: a aba que gravou já atualizou a própria tela.
 */
export function useSavedLoadoutsSync() {
  const reload = useSavedLoadouts((s) => s.reload);
  useEffect(() => {
    reload();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [reload]);
}
