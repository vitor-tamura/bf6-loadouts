import { describe, expect, it } from 'vitest';
import { WEAPONS_BY_ID } from '@/data/weapons';
import { EMPTY_LOADOUT, factoryAttachments, stripIncompatible, type Loadout } from './loadout';
import { encodeLoadout } from './share';
import {
  EMPTY_FILE,
  NAME_MAX_LENGTH,
  SCHEMA,
  STORAGE_KEY,
  addLoadout,
  decodeSaved,
  deleteLoadout,
  duplicateLoadout,
  parseSaved,
  readSaved,
  renameLoadout,
  savedLoadoutHref,
  sortSaved,
  uniqueName,
  writeSaved,
  type Clock,
  type SavedLoadoutsFile,
} from './saved-loadouts';

/* ----------------------------------------------------------------- apoios */

/** `Storage` em memória: o que o navegador faria, sem navegador. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const broken = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

/** Relógio que anda um minuto por chamada e ids em sequência: resultados previsíveis. */
function fakeClock(): Clock {
  let minute = 0;
  let id = 0;
  return {
    now: () => new Date(Date.UTC(2026, 11, 9, 12, minute++)).toISOString(),
    newId: () => `id-${++id}`,
  };
}

const serie = (id: string) => factoryAttachments(WEAPONS_BY_ID.get(id)!);

const ak4d: Loadout = {
  playerClass: 'assault',
  weapon: 'ak4d',
  attachments: {
    sight: 'sight-iron-sights',
    muzzle: 'muzzle-compensated-brake',
    barrel: 'barrel-600mm-dmr-ak4d',
    underbarrel: 'underbarrel-classic-vertical',
    ammo: 'ammo-fmj',
  },
  sidearm: 'm44',
  sidearmAttachments: { ...serie('m44'), sight: 'sight-iron-sights', ammo: 'ammo-fmj' },
  gadget1: 'qlink-6',
  gadget2: 'tarantula-alx',
  throwable: 'm67-frag',
};

const kv9: Loadout = { ...EMPTY_LOADOUT, weapon: 'kv9' };

function add(file: SavedLoadoutsFile, loadout: Loadout, clock: Clock, name?: string) {
  const result = addLoadout(file, { loadout, name, gameVersion: '2.1.3.0' }, clock);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

/* ------------------------------------------------------------------ schema */

describe('schema do loadout salvo', () => {
  it('guarda o código do link, a versão do jogo e as datas', () => {
    const clock = fakeClock();
    const { item } = add(EMPTY_FILE, ak4d, clock);
    expect(item).toEqual({
      id: 'id-1',
      name: WEAPONS_BY_ID.get('ak4d')!.name,
      code: encodeLoadout(ak4d),
      gameVersion: '2.1.3.0',
      createdAt: '2026-12-09T12:00:00.000Z',
      updatedAt: '2026-12-09T12:00:00.000Z',
    });
  });

  it('o código salvo abre o mesmo loadout que o link compartilhado', () => {
    const { item } = add(EMPTY_FILE, ak4d, fakeClock());
    expect(decodeSaved(item)).toEqual(ak4d);
    expect(savedLoadoutHref(item)).toBe(`/montar/?l=${encodeLoadout(ak4d)}`);
  });

  it('peça que deixou de existir some na leitura, como num link antigo', () => {
    const comPecaSumida: Loadout = { ...kv9, attachments: { muzzle: 'peca-que-nao-existe' } };
    const { item } = add(EMPTY_FILE, comPecaSumida, fakeClock());
    expect(decodeSaved(item)).toEqual(stripIncompatible(kv9));
  });
});

/* ------------------------------------------------------------- persistência */

describe('gravar e ler', () => {
  it('persiste entre leituras, como depois de recarregar a página', () => {
    const storage = memoryStorage();
    const { file } = add(EMPTY_FILE, ak4d, fakeClock(), 'Assalto de médio alcance');
    expect(writeSaved(storage, file).ok).toBe(true);

    const reread = readSaved(storage);
    expect(reread.aviso).toBeNull();
    expect(reread.readOnly).toBe(false);
    expect(reread.file.items).toEqual(file.items);
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!).schema).toBe(SCHEMA);
  });

  it('sem nada gravado, a lista começa vazia e editável', () => {
    expect(readSaved(memoryStorage())).toEqual({ file: EMPTY_FILE, readOnly: false, aviso: null });
  });

  it('armazenamento bloqueado não quebra: lê vazio e só leitura, e gravar devolve erro', () => {
    expect(readSaved(broken)).toMatchObject({ readOnly: true, aviso: 'indisponivel' });
    expect(readSaved(null)).toMatchObject({ readOnly: true, aviso: 'indisponivel' });
    expect(writeSaved(broken, EMPTY_FILE)).toEqual({ ok: false, error: 'indisponivel' });
  });

  it('JSON corrompido vira lista vazia com aviso, e pode ser sobrescrito', () => {
    const result = parseSaved('{isto não é json');
    expect(result).toEqual({ file: EMPTY_FILE, readOnly: false, aviso: 'corrompido' });
    expect(parseSaved('[]').aviso).toBe('corrompido');
  });

  it('item malformado é descartado sem derrubar os outros', () => {
    const { file } = add(EMPTY_FILE, ak4d, fakeClock());
    const raw = JSON.stringify({ schema: 1, items: [...file.items, { id: 'x' }, null, 'lixo'] });
    const result = parseSaved(raw);
    expect(result.file.items).toEqual(file.items);
    expect(result.aviso).toBe('corrompido');
  });

  it('item de antes do campo gameVersion é lido com versão vazia', () => {
    const { item } = add(EMPTY_FILE, kv9, fakeClock());
    const semVersao: Partial<typeof item> = { ...item };
    delete semVersao.gameVersion;
    const result = parseSaved(JSON.stringify({ schema: 1, items: [semVersao] }));
    expect(result.file.items).toEqual([{ ...item, gameVersion: '' }]);
  });

  it('schema mais novo que o conhecido fica só leitura, para não apagar dados', () => {
    const { file } = add(EMPTY_FILE, kv9, fakeClock());
    const result = parseSaved(JSON.stringify({ schema: SCHEMA + 1, items: file.items }));
    expect(result.readOnly).toBe(true);
    expect(result.aviso).toBe('versao-nova');
    expect(result.file.items).toEqual(file.items);
  });
});

/* ---------------------------------------------------------------- operações */

describe('salvar', () => {
  it('não salva sem arma', () => {
    const result = addLoadout(EMPTY_FILE, { loadout: EMPTY_LOADOUT, gameVersion: '' }, fakeClock());
    expect(result).toEqual({ ok: false, error: 'sem-arma' });
  });

  it('nome em branco usa o nome da arma', () => {
    const { item } = add(EMPTY_FILE, kv9, fakeClock(), '   ');
    expect(item.name).toBe(WEAPONS_BY_ID.get('kv9')!.name);
  });

  it('nome repetido ganha número, sem diferenciar maiúsculas e acentos', () => {
    const clock = fakeClock();
    let file = add(EMPTY_FILE, kv9, clock, 'Médio').file;
    file = add(file, kv9, clock, 'medio').file;
    file = add(file, kv9, clock, 'MÉDIO').file;
    expect(file.items.map((i) => i.name)).toEqual(['Médio', 'medio (2)', 'MÉDIO (3)']);
  });

  it('corta espaços extras e nomes longos demais', () => {
    const { item } = add(EMPTY_FILE, kv9, fakeClock(), `  Um   nome ${'x'.repeat(200)}`);
    expect(item.name.startsWith('Um nome x')).toBe(true);
    expect(item.name.length).toBe(NAME_MAX_LENGTH);
  });
});

describe('uniqueName', () => {
  it('mantém o nome livre e numera o ocupado', () => {
    expect(uniqueName('A', [])).toBe('A');
    expect(uniqueName('A', ['A', 'A (2)'])).toBe('A (3)');
  });

  it('o sufixo cabe no limite de tamanho', () => {
    const long = 'x'.repeat(NAME_MAX_LENGTH);
    expect(uniqueName(long, [long]).length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
    expect(uniqueName(long, [long]).endsWith(' (2)')).toBe(true);
  });
});

describe('renomear', () => {
  it('troca o nome e a data de atualização', () => {
    const clock = fakeClock();
    const { file, item } = add(EMPTY_FILE, kv9, clock);
    const result = renameLoadout(file, item.id, 'Curta distância', clock);
    expect(result.ok && result.value.items[0]).toMatchObject({
      name: 'Curta distância',
      createdAt: item.createdAt,
      updatedAt: '2026-12-09T12:01:00.000Z',
    });
  });

  it('recusa nome vazio, nome de outro loadout e id que não existe', () => {
    const clock = fakeClock();
    let file = add(EMPTY_FILE, kv9, clock, 'A').file;
    file = add(file, kv9, clock, 'B').file;
    const [a] = file.items;
    expect(renameLoadout(file, a.id, '  ', clock)).toEqual({ ok: false, error: 'nome-vazio' });
    expect(renameLoadout(file, a.id, 'b', clock)).toEqual({ ok: false, error: 'nome-em-uso' });
    expect(renameLoadout(file, 'nao-existe', 'C', clock)).toEqual({ ok: false, error: 'nao-encontrado' });
  });

  it('renomear para o próprio nome não é erro e não muda nada', () => {
    const clock = fakeClock();
    const { file, item } = add(EMPTY_FILE, kv9, clock, 'A');
    expect(renameLoadout(file, item.id, ' A ', clock)).toEqual({ ok: true, value: file });
  });
});

describe('duplicar e excluir', () => {
  it('duplicar copia o loadout com id e nome novos', () => {
    const clock = fakeClock();
    const { file, item } = add(EMPTY_FILE, ak4d, clock, 'Principal');
    const result = duplicateLoadout(file, item.id, clock);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.item).toMatchObject({ id: 'id-2', name: 'Principal (2)', code: item.code });
    expect(result.value.file.items).toHaveLength(2);
  });

  it('excluir tira só o escolhido', () => {
    const clock = fakeClock();
    let file = add(EMPTY_FILE, kv9, clock, 'A').file;
    file = add(file, kv9, clock, 'B').file;
    const result = deleteLoadout(file, file.items[0].id);
    expect(result.ok && result.value.items.map((i) => i.name)).toEqual(['B']);
    expect(deleteLoadout(file, 'nao-existe')).toEqual({ ok: false, error: 'nao-encontrado' });
  });

  it('nenhuma operação altera o arquivo recebido', () => {
    const clock = fakeClock();
    const { file, item } = add(EMPTY_FILE, kv9, clock, 'A');
    const before = JSON.stringify(file);
    renameLoadout(file, item.id, 'B', clock);
    duplicateLoadout(file, item.id, clock);
    deleteLoadout(file, item.id);
    expect(JSON.stringify(file)).toBe(before);
    expect(EMPTY_FILE.items).toEqual([]);
  });
});

describe('fluxo completo', () => {
  it('salvar, listar, renomear, duplicar, excluir e recarregar', () => {
    const storage = memoryStorage();
    const clock = fakeClock();
    const persist = (file: SavedLoadoutsFile) => {
      expect(writeSaved(storage, file).ok).toBe(true);
      return readSaved(storage).file;
    };

    let file = persist(add(readSaved(storage).file, ak4d, clock, 'Assalto').file);
    file = persist(add(file, kv9, clock).file);
    const [assalto] = file.items;

    const renamed = renameLoadout(file, assalto.id, 'Assalto longo', clock);
    if (!renamed.ok) throw new Error(renamed.error);
    file = persist(renamed.value);

    const copy = duplicateLoadout(file, assalto.id, clock);
    if (!copy.ok) throw new Error(copy.error);
    file = persist(copy.value.file);

    const removed = deleteLoadout(file, assalto.id);
    if (!removed.ok) throw new Error(removed.error);
    file = persist(removed.value);

    expect(sortSaved(file.items).map((i) => i.name)).toEqual([
      'Assalto longo (2)',
      WEAPONS_BY_ID.get('kv9')!.name,
    ]);
    expect(decodeSaved(file.items.find((i) => i.name === 'Assalto longo (2)')!)).toEqual(ak4d);
  });
});
