'use client';

import { useEffect, useState } from 'react';
import tabelas from '@/data/mecanicas/_tabelas.json';
import type { MecanicaDaArma, Tabelas } from './mecanicas';

export const TABELAS = tabelas as unknown as Tabelas;

/** A mecânica da arma escolhida, baixada só quando ela é escolhida. */
export function useMecanica(id: string | null): MecanicaDaArma | null {
  const [lida, setLida] = useState<MecanicaDaArma | null>(null);
  useEffect(() => {
    if (!id) return;
    let vale = true;
    import(`@/data/mecanicas/${id}.json`)
      .then((m) => vale && setLida(m.default as unknown as MecanicaDaArma))
      // Arma nova sem mecânica lida: o montador segue com os números do cadastro.
      .catch(() => undefined);
    return () => {
      vale = false;
    };
  }, [id]);
  return lida?.id === id ? lida : null;
}
