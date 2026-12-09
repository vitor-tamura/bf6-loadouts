import { BUILDER_PATH, LOADOUT_PARAM, decodeLoadout, encodeLoadout } from '@/lib/share';
import { loadoutName, type Loadout } from '@/lib/loadout';

/**
 * Loadouts salvos no navegador ("Meus loadouts").
 *
 * ## Por que guardar o código, e não o loadout
 *
 * O montador tem uma memória só, a URL (ver `useUrlSync` em
 * `src/state/loadout.ts`). Guardar aqui o objeto `Loadout` criaria uma segunda
 * fonte de verdade com outro formato, que envelhece por conta própria quando
 * arma e peça mudam de id. O salvo guarda o mesmo código de `encodeLoadout` que
 * vai no link compartilhado, e abrir um salvo é abrir `/montar/?l=<código>`.
 * Peça que deixou de existir some na leitura (`decodeLoadout` e
 * `stripIncompatible`), exatamente como num link antigo.
 *
 * ## Schema
 *
 * Uma chave só no `localStorage`, `bf6-loadouts:saved:v1`, com:
 *
 *     { "schema": 1, "items": [SavedLoadout, ...] }
 *
 * - `schema` versiona o arquivo. Uma mudança que quebre leitura sobe o número e
 *   ganha um passo em `parseSaved`; versão antiga continua sendo lida.
 * - O código do loadout tem versão própria, o prefixo `1~` de `encodeLoadout`.
 * - Arquivo com `schema` maior que o conhecido (gravado por uma versão mais
 *   nova do site, em outra aba) é lido no que der e fica **só leitura**: gravar
 *   por cima apagaria o que esta versão não entende.
 * - Item malformado é descartado sozinho, sem derrubar a lista.
 *
 * As funções daqui são puras e recebem o `Storage`, para que os testes não
 * precisem de navegador. Quem liga isto ao React é `src/state/saved-loadouts.ts`.
 */

export const STORAGE_KEY = 'bf6-loadouts:saved:v1';
export const SCHEMA = 1;
/** Nome longo quebra a lista no celular, e nenhum nome de build precisa disso. */
export const NAME_MAX_LENGTH = 60;

export interface SavedLoadout {
  id: string;
  name: string;
  /** Saída de `encodeLoadout`: o mesmo código do link compartilhado. */
  code: string;
  /** Versão do jogo quando o loadout foi salvo, ex. "2.1.3.0". Vazia se desconhecida. */
  gameVersion: string;
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601. Muda ao renomear. */
  updatedAt: string;
}

export interface SavedLoadoutsFile {
  schema: number;
  items: SavedLoadout[];
}

export const EMPTY_FILE: SavedLoadoutsFile = { schema: SCHEMA, items: [] };

export type SaveError =
  | 'indisponivel'
  | 'sem-arma'
  | 'nome-vazio'
  | 'nome-em-uso'
  | 'nao-encontrado'
  | 'somente-leitura';

export const SAVE_ERROR_MESSAGES: Record<SaveError, string> = {
  indisponivel: 'Não foi possível salvar neste navegador (armazenamento bloqueado ou cheio).',
  'sem-arma': 'Escolha uma arma antes de salvar o loadout.',
  'nome-vazio': 'Dê um nome ao loadout.',
  'nome-em-uso': 'Já existe um loadout com esse nome.',
  'nao-encontrado': 'Esse loadout não existe mais. A lista foi atualizada.',
  'somente-leitura':
    'Seus loadouts foram salvos por uma versão mais nova do site. Recarregue a página para editá-los.',
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: SaveError };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: SaveError): Result<T> => ({ ok: false, error });

/* ------------------------------------------------------------------ leitura */

export interface ReadResult {
  file: SavedLoadoutsFile;
  /** Verdadeiro quando gravar perderia dados ou não é possível gravar. */
  readOnly: boolean;
  /** O que a interface deve avisar, se algo não saiu como esperado. */
  aviso: 'indisponivel' | 'corrompido' | 'versao-nova' | null;
}

function isSavedLoadout(value: unknown): value is SavedLoadout {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    item.id !== '' &&
    typeof item.name === 'string' &&
    typeof item.code === 'string' &&
    item.code !== '' &&
    typeof item.createdAt === 'string' &&
    typeof item.updatedAt === 'string'
  );
}

/** Lê o texto gravado. Nunca lança: o pior caso é uma lista vazia com aviso. */
export function parseSaved(raw: string | null): ReadResult {
  if (raw == null || raw === '') return { file: EMPTY_FILE, readOnly: false, aviso: null };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    // Texto que não é JSON não tem o que preservar: a próxima gravação o substitui.
    return { file: EMPTY_FILE, readOnly: false, aviso: 'corrompido' };
  }

  if (!data || typeof data !== 'object' || !Array.isArray((data as SavedLoadoutsFile).items)) {
    return { file: EMPTY_FILE, readOnly: false, aviso: 'corrompido' };
  }

  const schema = Number((data as SavedLoadoutsFile).schema);
  const rawItems = (data as SavedLoadoutsFile).items as unknown[];
  const items = rawItems.filter(isSavedLoadout).map((item) => ({
    id: item.id,
    name: item.name,
    code: item.code,
    gameVersion: typeof item.gameVersion === 'string' ? item.gameVersion : '',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));

  if (Number.isFinite(schema) && schema > SCHEMA) {
    return { file: { schema, items }, readOnly: true, aviso: 'versao-nova' };
  }

  return {
    file: { schema: SCHEMA, items },
    readOnly: false,
    aviso: items.length < rawItems.length ? 'corrompido' : null,
  };
}

export function readSaved(storage: Pick<Storage, 'getItem'> | null): ReadResult {
  if (!storage) return { file: EMPTY_FILE, readOnly: true, aviso: 'indisponivel' };
  try {
    return parseSaved(storage.getItem(STORAGE_KEY));
  } catch {
    return { file: EMPTY_FILE, readOnly: true, aviso: 'indisponivel' };
  }
}

export function writeSaved(
  storage: Pick<Storage, 'setItem'> | null,
  file: SavedLoadoutsFile,
): Result<SavedLoadoutsFile> {
  if (!storage) return fail('indisponivel');
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ schema: SCHEMA, items: file.items }));
    return ok(file);
  } catch {
    // Aba anônima do Safari antigo, cota cheia, armazenamento bloqueado.
    return fail('indisponivel');
  }
}

/* ---------------------------------------------------------------- operações */

const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX_LENGTH);
const sameName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/** "Nome" se estiver livre; senão "Nome (2)", "Nome (3)"… */
export function uniqueName(name: string, existing: readonly string[]): string {
  const base = normalizeName(name);
  if (!existing.some((other) => sameName(other, base))) return base;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = `${base.slice(0, NAME_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!existing.some((other) => sameName(other, candidate))) return candidate;
  }
}

export interface Clock {
  now: () => string;
  newId: () => string;
}

/** Mais recente primeiro: é o que se procura logo depois de salvar ou renomear. */
export function sortSaved(items: readonly SavedLoadout[]): SavedLoadout[] {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function addLoadout(
  file: SavedLoadoutsFile,
  input: { loadout: Loadout; name?: string; gameVersion: string },
  clock: Clock,
): Result<{ file: SavedLoadoutsFile; item: SavedLoadout }> {
  if (!input.loadout.weapon) return fail('sem-arma');
  const wanted = normalizeName(input.name ?? '') || loadoutName(input.loadout);
  const at = clock.now();
  const item: SavedLoadout = {
    id: clock.newId(),
    name: uniqueName(wanted, file.items.map((i) => i.name)),
    code: encodeLoadout(input.loadout),
    gameVersion: input.gameVersion,
    createdAt: at,
    updatedAt: at,
  };
  return ok({ file: { ...file, items: [...file.items, item] }, item });
}

export function renameLoadout(
  file: SavedLoadoutsFile,
  id: string,
  name: string,
  clock: Pick<Clock, 'now'>,
): Result<SavedLoadoutsFile> {
  const target = file.items.find((i) => i.id === id);
  if (!target) return fail('nao-encontrado');
  const clean = normalizeName(name);
  if (!clean) return fail('nome-vazio');
  if (file.items.some((i) => i.id !== id && sameName(i.name, clean))) return fail('nome-em-uso');
  if (clean === target.name) return ok(file);
  return ok({
    ...file,
    items: file.items.map((i) => (i.id === id ? { ...i, name: clean, updatedAt: clock.now() } : i)),
  });
}

export function duplicateLoadout(
  file: SavedLoadoutsFile,
  id: string,
  clock: Clock,
): Result<{ file: SavedLoadoutsFile; item: SavedLoadout }> {
  const source = file.items.find((i) => i.id === id);
  if (!source) return fail('nao-encontrado');
  const at = clock.now();
  const item: SavedLoadout = {
    ...source,
    id: clock.newId(),
    name: uniqueName(source.name, file.items.map((i) => i.name)),
    createdAt: at,
    updatedAt: at,
  };
  return ok({ file: { ...file, items: [...file.items, item] }, item });
}

export function deleteLoadout(file: SavedLoadoutsFile, id: string): Result<SavedLoadoutsFile> {
  if (!file.items.some((i) => i.id === id)) return fail('nao-encontrado');
  return ok({ ...file, items: file.items.filter((i) => i.id !== id) });
}

/* ------------------------------------------------------------------- abrir */

/** Endereço relativo do montador com o loadout salvo. */
export function savedLoadoutHref(item: Pick<SavedLoadout, 'code'>): string {
  return `${BUILDER_PATH}?${LOADOUT_PARAM}=${item.code}`;
}

/** O loadout como o montador o veria hoje, ou `null` se o código não abre mais. */
export function decodeSaved(item: Pick<SavedLoadout, 'code'>): Loadout | null {
  return decodeLoadout(item.code);
}
