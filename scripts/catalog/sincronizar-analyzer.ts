#!/usr/bin/env node
/**
 * Os números e as peças do site conferidos contra os arquivos do jogo.
 *
 *   npm run catalog:sincronizar-analyzer               # baixa o Analyzer e grava a correção
 *   ANALYZER_DIR=../BF6-Weapon-Analyzer npm run catalog:sincronizar-analyzer
 *   npm run catalog:sincronizar-analyzer -- --dry-run  # só relata
 *   npm run catalog:sincronizar-analyzer -- --force    # grava mesmo com o Analyzer atrás do catálogo
 *
 * ## Por que existe
 *
 * O cadastro de `src/data/weapons.ts` e `src/data/attachments.ts` foi montado
 * de várias fontes ao longo de cinco temporadas — o catálogo do bf6loadouts,
 * planilhas da comunidade, telas do jogo lidas à mão —, e envelheceu por
 * partes. Em outubro de 2026 a conta era esta: quase toda arma com curva de
 * dano diferente da do jogo (a AK4D com 28 de dano a queima-roupa, quando o
 * jogo dá 35,22), recarga tática no lugar da vazia, pente contando a bala da
 * câmara (PP-19 com 53), custos de peça de uma temporada atrás (a 1P86 LPVO
 * a 25 pontos, quando custa 20) e peças faltando em arma que as aceita.
 *
 * O BF6-Weapon-Analyzer (`numeros_de_simulacao` em
 * `data/sources/registry.json`) lê os arquivos do jogo com o Frosty e declara,
 * em `data/provenance/live-baseline.json`, de que versão é a leitura. Ele
 * enumera, arma por arma, cada slot inteiro com o custo de cada peça naquela
 * arma — e é por isso que a ausência de uma peça na lista dele vale como
 * negativa, o mesmo princípio de `import-analyzer-compat.ts`.
 *
 * ## O que esta rotina faz
 *
 * Compara o Analyzer com o cadastro **antes** de qualquer correção
 * (`WEAPONS_SEM_SINCRONIA`, `ATTACHMENTS_SEM_SINCRONIA`) e grava só a
 * diferença em `src/data/analyzer-sync.json`, que `weapons.ts` e
 * `attachments.ts` aplicam na hora de montar o arsenal (`analyzer-sync.ts`).
 * Nada de código é reescrito: rodar de novo recalcula a mesma diferença, e o
 * JSON só muda quando o Analyzer ou o cadastro mudam.
 *
 * - **Arma:** curva de dano, projéteis por disparo, cadência, velocidade,
 *   pente, recargas, multiplicador na cabeça e modos de tiro. As barras, o
 *   recuo e os tempos de mira e de saque ficam de fora: são a escala deste
 *   site, não números crus do jogo.
 * - **Custo de peça:** o que o jogo cobra naquela arma. Quando a mesma peça
 *   custa diferente numa arma só, ela se divide — nasce uma variante
 *   `<peça>-<arma>` com o preço dela, como o cadastro já fazia à mão
 *   (`sight-iron-sights-interdictor`, `underbarrel-slim-angled-rspr`).
 * - **Compatibilidade:** a lista exata de armas que o Analyzer enumera, slot a
 *   slot — mira, boca, empunhadura, laser e lanterna, ergonomia, acessório de
 *   mira, munição, carregador e cano.
 *
 * ## O que ela não faz
 *
 * **Não apaga peça.** Peça do site que o Analyzer não conhece fica como está e
 * entra no relatório — ela pode ser nome que o casamento não alcançou, e
 * sumir com ela do montador seria pior do que deixá-la sem confirmação.
 *
 * **Não adivinha cano.** O site guarda o cano pelo nome físico (`600mm DMR`) e
 * o Analyzer pelo papel (`heavy_ext`). Onde o conjunto do site e o do jogo não
 * fecham sem escolher qual peça física é qual papel, nada muda e a arma vai
 * para revisão no relatório. Ver `sincronizarCanos`.
 *
 * **Não segue Analyzer atrasado.** Se a versão que ele declara ter lido é
 * anterior à mais recente de `data/versions`, o arquivo fica como está: um
 * patch aplicado hoje pelo `catalog:aplicar-no-site` não pode ser desfeito pelo
 * número de ontem. `--force` passa por cima.
 *
 * ## Saída
 *
 * - `src/data/analyzer-sync.json` — o que o site aplica, com o commit do
 *   Analyzer e, em cada número, o valor que o cadastro mostrava (`antes`) e o
 *   arquivo de onde o novo veio.
 * - `data/validation/analyzer-sync-report.json` — tudo o que mudou e tudo o que
 *   não deu para casar, para quem for curar.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WEAPONS_SEM_SINCRONIA } from '../../src/data/weapons.ts';
import { ATTACHMENTS_SEM_SINCRONIA } from '../../src/data/attachments.ts';
import { siteIdFor } from '../../src/catalog/adapters/renamed-ids.ts';
import { aplicarCompat } from '../../src/data/analyzer-sync.ts';
import type { ArquivoDeSincronia, CampoSincronizado, Correcao, SincroniaDaArma } from '../../src/data/analyzer-sync.ts';
import type { Attachment, SlotId, Weapon } from '../../src/data/types.ts';
import { chave, chaveDePeca, escadaDoJogo, modosDeTiro } from './novidades.ts';
import { fetchJson } from './lib/http.ts';
import { DATA, ROOT, compareVersions, isGameVersion, listVersions, log } from './lib/io.ts';
import { fonteAtiva } from './lib/sources.ts';
import { candidatos, modelosDe, perguntarSemBusca, temAlgumaChave } from '../meta/provedores.mjs';
import { extrairJson } from '../meta/leitura.mjs';

export const ARQUIVO = join(ROOT, 'src', 'data', 'analyzer-sync.json');

/**
 * O que o modelo escreveu para as peças novas que `PECAS_DE_FORA` não traduz.
 *
 * Cada peça é perguntada uma vez só e fica aqui: a rodada seguinte lê o
 * arquivo e não pergunta de novo — o nome não muda de um dia para o outro, e
 * o crédito do Claude não se gasta repetindo a mesma resposta. Para refazer
 * uma, apague a entrada dela; para corrigir, passe a peça para `PECAS_DE_FORA`,
 * que vence o arquivo.
 */
export const TRADUCOES_DA_IA = join(ROOT, 'data', 'entities', 'pecas-traduzidas-pela-ia.json');

/**
 * O cano físico de cada arma e o papel dele, lidos do BattlefieldMeta.
 *
 * O Analyzer só conhece o papel (`basic`, `heavy`…): o arquivo do jogo que ele
 * lê não traz o nome que a tela mostra. O nome físico — "180mm Prototype",
 * "600mm DMR" — foi cadastrado à mão, e em 22 armas o cadastro errou o papel
 * (a PW7A2 tinha dois Canos Básicos e nenhum Pesado) ou trouxe os canos de
 * outra arma (a L85A3 mostrava os 480mm do B36A4). O BattlefieldMeta lista,
 * arma por arma, cada cano com o nome da tela e o papel (`summaryName`), e é
 * dele que sai o par nome → papel. Os papéis que existem continuam vindo do
 * Analyzer; arma em que as duas fontes discordam fica como estava.
 */
export const CANOS_DO_BATTLEFIELDMETA = join(ROOT, 'data', 'sources', 'battlefieldmeta-canos.json');

/** O papel no BattlefieldMeta (`summaryName`) → o papel no Analyzer. */
const PAPEL_NO_BATTLEFIELDMETA: Record<string, string> = {
  BASIC: 'basic',
  SHORT: 'short',
  EXTENDED: 'extended',
  HEAVY: 'heavy',
  'HEAVY EXT.': 'heavy_ext',
  LIGHT: 'light',
  CRYO: 'cryo',
  'EXT. LIGHT': 'ext_light',
  'SHORT LIGHT': 'short_light',
};

/** Cano físico de uma arma: o nome da tela e o papel no Analyzer. */
export type CanosFisicos = Record<string, { nome: string; papel: string }[]>;

/** "600MM CUT" → "600mm Cut", "18\" US-LB" → "18\" US-LB", "200MM CUSTOM-H" → "200mm Custom-H". */
export function nomeDeCano(bruto: string): string {
  // Sigla fica em caixa alta (CQB, LSW, DMR, US-LB); palavra vira Título (Cut, Custom, Boar-F).
  const sigla = (parte: string) => parte.length <= 2 || !/[AEIOU]/i.test(parte) || ['CIV', 'IAR', 'ASM'].includes(parte.toUpperCase());
  return bruto
    .trim()
    .replace(/(\d)\s+MM\b/gi, '$1MM')
    .replace(/"(?=[A-Z])/gi, '" ')
    .replace(/\bCARABINE\b/gi, 'CARBINE')
    .replace(/\bEXTENTED\b/gi, 'EXTENDED')
    .replace(/^(\d{3}) (?=[A-Z])/i, '$1MM ')
    .split(/\s+/)
    .map((palavra) =>
      palavra
        .split('-')
        .map((parte) =>
          /^\d/.test(parte)
            ? parte.replace(/MM$/i, 'mm')
            : sigla(parte)
              ? parte.toUpperCase()
              : parte[0].toUpperCase() + parte.slice(1).toLowerCase(),
        )
        .join('-'),
    )
    .join(' ');
}

/** A resposta de `/api/weapons/<id>/unlocked-attachments`, reduzida aos canos com papel. */
export function canosDaResposta(lista: { slotId?: string; name?: string; summaryName?: string | null }[]): { nome: string; papel: string }[] {
  const porNome = new Map<string, string>();
  for (const peca of lista) {
    if (peca.slotId !== 'barrel' || !peca.name) continue;
    // "EXTENDED", "CRYO": o lugar que o site guarda para o papel quando não cadastrou o cano da arma — não é nome de cano.
    if (PAPEL_NO_BATTLEFIELDMETA[peca.name.trim().toUpperCase()] || /^CRYO$/i.test(peca.name.trim())) continue;
    const papel = PAPEL_NO_BATTLEFIELDMETA[String(peca.summaryName ?? '').trim().toUpperCase()];
    // O site repete o cano (o cadastro dele e o do script); o que tem papel vence o que não tem.
    if (papel && !porNome.has(peca.name)) porNome.set(peca.name, papel);
  }
  return [...porNome].map(([nome, papel]) => ({ nome: nomeDeCano(nome), papel })).sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Os preços que a conferência com o BattlefieldMeta decidiu por ele (`conferir-battlefieldmeta.ts`). */
function precosDoBattlefieldMeta(): { arma: string; peca: string; custo: number }[] {
  const caminho = join(ROOT, 'data', 'sources', 'battlefieldmeta-precos.json');
  if (!existsSync(caminho)) return [];
  try {
    return JSON.parse(readFileSync(caminho, 'utf8')).precos ?? [];
  } catch {
    return [];
  }
}

/** O id da arma no BattlefieldMeta, onde não é o daqui. */
export const ID_NO_BATTLEFIELDMETA: Record<string, string> = { '18-5ks-k': '185ks-k', 'es-57': 'es57' };

async function lerCanosDoBattlefieldMeta(armas: string[]): Promise<CanosFisicos> {
  const anterior: CanosFisicos = existsSync(CANOS_DO_BATTLEFIELDMETA)
    ? (JSON.parse(readFileSync(CANOS_DO_BATTLEFIELDMETA, 'utf8')).armas ?? {})
    : {};
  const lidos: CanosFisicos = { ...anterior };
  let novos = 0;
  for (const arma of armas) {
    try {
      const resposta = await fetchJson<{ data?: unknown[] }>(
        `https://app.battlefieldmeta.gg/api/weapons/${ID_NO_BATTLEFIELDMETA[arma] ?? arma}/unlocked-attachments`,
      );
      const canos = canosDaResposta((resposta.data ?? []) as { slotId?: string; name?: string; summaryName?: string }[]);
      if (canos.length) {
        lidos[arma] = canos;
        novos += 1;
      }
    } catch {
      // Arma que o BattlefieldMeta não lista (ou fora do ar): fica a leitura anterior.
    }
  }
  log('canos do BattlefieldMeta', { lidas: novos, guardadas: Object.keys(lidos).length });
  if (novos) {
    writeFileSync(
      CANOS_DO_BATTLEFIELDMETA,
      jsonLegivel({
        _leiaMe:
          'Escrito por `npm run catalog:sincronizar-analyzer`: o nome físico de cada cano, arma por arma, e o papel dele, de app.battlefieldmeta.gg/api/weapons/<id>/unlocked-attachments. Leitura que falha mantém a anterior.',
        lidoEm: new Date().toISOString().slice(0, 10),
        armas: Object.fromEntries(Object.entries(lidos).sort(([a], [b]) => a.localeCompare(b))),
      }),
      'utf8',
    );
  }
  return lidos;
}

/**
 * As armas que entraram no site pela rotina de novidades (`novidades.ts`), e
 * não pela curadoria.
 *
 * A novidade nasce com os canos da arma gêmea — a NSW4 entrou com os da
 * M417 A2: 12" Assaulter, 13" Commando —, porque no dia em que aparece ninguém
 * sabe o nome físico dos dela. Nessas armas o cano do site não é escolha de
 * ninguém para proteger, e a sincronização refaz o conjunto inteiro pelos
 * papéis do jogo (ver `sincronizarCanos`).
 */
/** As peças que a rotina de novidades cadastrou sozinha (`novidades.json#acessorios`). */
function pecasDaRotinaDeNovidades(): Set<string> {
  try {
    const novidades = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'novidades.json'), 'utf8'));
    return new Set((novidades.acessorios ?? []).map((peca: { id: string }) => peca.id));
  } catch {
    return new Set();
  }
}

function armasDetectadas(): Set<string> {
  try {
    const novidades = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'novidades.json'), 'utf8'));
    return new Set((novidades.armas ?? []).map((arma: { id: string }) => arma.id));
  } catch {
    return new Set();
  }
}
export const RELATORIO = join(DATA, 'validation', 'analyzer-sync-report.json');

/** Os arquivos do Analyzer que esta rotina lê, todos em `data/`. */
const ARQUIVOS_DO_ANALYZER = [
  'weapons.json',
  'attachments.json',
  'ammo.json',
  'hit_zones.json',
  'provenance/live-baseline.json',
] as const;

/* ========================================================================== *
 * O formato do Analyzer, só com o que se usa aqui
 * ========================================================================== */

export interface ArmaDoAnalyzer {
  id: string;
  name: string;
  cls: string;
  rpm: number;
  mag: number;
  tacRld: number | null;
  emptyRld: number | null;
  bulletVel: number;
  pellets?: number;
  fireMode?: string;
  availableFireModes?: string[];
  dmg?: { r: number; d: number }[];
}

export interface PecaDoAnalyzer {
  id: string;
  name: string;
  pts: number;
  velMult?: number;
  /** O jogo renomeia ou reprecifica a peça em algumas armas (`dp_brake` é o Multi-Port Brake da ELR-40). */
  weaponOverrides?: Record<string, { name?: string; pts?: number }>;
}

export interface SlotsDaArma {
  sight?: string[];
  muzzle?: string[];
  barrel?: string[];
  barrelDef?: string;
  grip?: string[];
  laser?: string[];
  light?: string[];
  /** Custo da mira naquela arma, quando difere do geral (`{ iron: 15 }` nos rifles de precisão). */
  sightPoints?: Record<string, number>;
}

export interface CarregadorDoAnalyzer {
  name: string;
  pts: number;
  mag: number;
}

export interface DadosDoAnalyzer {
  armas: ArmaDoAnalyzer[];
  pecas: {
    SIGHTS: PecaDoAnalyzer[];
    MUZZLES: PecaDoAnalyzer[];
    BARRELS: PecaDoAnalyzer[];
    GRIPS: PecaDoAnalyzer[];
    LASERS: PecaDoAnalyzer[];
    LIGHTS: PecaDoAnalyzer[];
    ERGOS: PecaDoAnalyzer[];
    ACCESSORIES: PecaDoAnalyzer[];
    WEAPON_ATTS: Record<string, SlotsDaArma>;
    WEAPON_ERGO: Record<string, { avail?: string[] }>;
    WEAPON_ACCESSORY: Record<string, { avail?: string[] }>;
    WEAPON_MAG: Record<string, { def: string; mags: Record<string, CarregadorDoAnalyzer> }>;
  };
  municao: {
    AMMO: { id: string; name: string }[];
    WEAPON_AMMO: Record<
      string,
      {
        def: string;
        ammo: Record<string, number>;
        /** Munição que fixa a velocidade da bala (a supersônica da NSW4): m/s absolutos. */
        velocityTreatments?: Record<string, { kind?: string; subsonicVelocityMps?: number }>;
        /** Munição que troca o projétil (o #00 das escopetas): bagos e curva de dano. */
        projectileOverrides?: Record<string, { pellets?: number; dmg?: { r: number; d: number }[] }>;
      }
    >;
  };
  zonas: { weapons: Record<string, { headshot?: number }> };
}

/* ========================================================================== *
 * Casar as armas
 * ========================================================================== */

/**
 * Arma do site → arma do Analyzer.
 *
 * Primeiro pela tabela de renomeações que o catálogo já mantém
 * (`renamed-ids.ts`: `18-5ks-k` é o `ks18k` de lá), depois pelo id e pelo nome
 * reduzidos a letra e número — `sor-556-mk2` e `SOR-556 Mk2` dão no mesmo
 * `sor556mk2`. Arma de um lado sem par do outro vai para o relatório; hoje são
 * só as cinco de corpo a corpo, que o Analyzer não modela.
 */
export function casarArmas(
  site: Pick<Weapon, 'id' | 'name'>[],
  analyzer: Pick<ArmaDoAnalyzer, 'id' | 'name'>[],
): { pares: Map<string, string>; siteSemPar: string[]; analyzerSemPar: string[] } {
  const ids = site.map((w) => w.id);
  const pares = new Map<string, string>();
  const usados = new Set<string>();
  for (const fora of analyzer) {
    const porId = siteIdFor(fora.id, ids);
    const alvo = new Set([chave(fora.id), chave(fora.name)]);
    const id =
      // `siteIdFor` devolve a renomeação mesmo quando o site não tem a arma.
      (porId && ids.includes(porId) && !usados.has(porId) ? porId : null) ??
      site.find((w) => !usados.has(w.id) && (alvo.has(chave(w.id)) || alvo.has(chave(w.name))))?.id ??
      null;
    if (!id) continue;
    pares.set(id, fora.id);
    usados.add(id);
  }
  return {
    pares,
    siteSemPar: ids.filter((id) => !pares.has(id)),
    analyzerSemPar: analyzer.map((a) => a.id).filter((id) => ![...pares.values()].includes(id)),
  };
}

/* ========================================================================== *
 * Os números da arma
 * ========================================================================== */

const arredondar = (valor: number, casas: number) => Number(valor.toFixed(casas));

/**
 * A curva do jogo como escada do site, com as casas que o jogo usa.
 *
 * A conversão é a de `escadaDoJogo` (`novidades.ts`), a mesma do cadastro à
 * mão: rampa que sobe vira degrau onde ela chega, rampa que desce vira degrau
 * onde ela começa, salto vertical vira degrau naquela distância, e o primeiro
 * degrau vale desde 0 m mesmo quando a curva do Analyzer começa adiante (a
 * M2010 começa em 54 m). Depois do último ponto, o último valor segue
 * constante — é o caso da M250, cuja curva para em 15 m.
 */
export function curvaDoJogo(pontos: { r: number; d: number }[]): [number, number][] {
  return escadaDoJogo(pontos).map(([dano, distancia]) => [arredondar(dano, 2), arredondar(distancia, 2)]);
}

/**
 * O pente sem a bala na câmara.
 *
 * `weapons.json#mag` conta a da câmara (a AK4D tem 21 lá). O carregador de
 * fábrica em `WEAPON_MAG` dá a capacidade limpa — e acerta onde a conta de
 * menos um erraria: o revólver não tem câmara (M44, 6), e a DB-12 tem dois
 * tubos de sete (14).
 */
export function penteDeFabrica(dados: DadosDoAnalyzer, idNoAnalyzer: string): number | null {
  const pentes = dados.pecas.WEAPON_MAG[idNoAnalyzer];
  const fabrica = pentes?.mags[pentes.def];
  return fabrica?.mag ?? null;
}

export interface Divergencia {
  arma: string;
  campo: CampoSincronizado;
  antes: unknown;
  depois: unknown;
}

const valorDoCadastro = (arma: Weapon, campo: CampoSincronizado): unknown =>
  campo === 'damage' ? arma.damage.map((d) => [d.damage, d.distance]) : arma[campo];

/**
 * O que os arquivos do jogo corrigem numa arma.
 *
 * Escopeta de tubo não tem recarga com a arma vazia no Analyzer
 * (`emptyRld: null`): lá a recarga tática é **um cartucho** com os tempos de
 * início e fim, e a do site é outra medida. Comparar as duas trocaria a
 * unidade sem trocar o nome, então a recarga dessas fica com o cadastro e a
 * arma entra no relatório.
 */
export function corrigirArma(
  arma: Weapon,
  fora: ArmaDoAnalyzer,
  dados: DadosDoAnalyzer,
): { campos: SincroniaDaArma['campos']; divergencias: Divergencia[]; recargaDeTubo: boolean } {
  const novos: Partial<Record<CampoSincronizado, { valor: unknown; fonte: string }>> = {};

  if (fora.dmg?.length) novos.damage = { valor: curvaDoJogo(fora.dmg), fonte: 'data/weapons.json#dmg' };
  if (fora.pellets && fora.pellets > 1) novos.pellets = { valor: fora.pellets, fonte: 'data/weapons.json#pellets' };
  if (fora.rpm) novos.rpm = { valor: Math.round(fora.rpm), fonte: 'data/weapons.json#rpm' };
  if (fora.bulletVel) novos.velocity = { valor: Math.round(fora.bulletVel), fonte: 'data/weapons.json#bulletVel' };

  const pente = penteDeFabrica(dados, fora.id);
  if (pente) novos.magazine = { valor: pente, fonte: 'data/attachments.json#WEAPON_MAG.def' };

  const recargaDeTubo = fora.emptyRld == null;
  if (!recargaDeTubo && fora.tacRld) {
    novos.reload = { valor: arredondar(fora.tacRld, 3), fonte: 'data/weapons.json#tacRld' };
    novos.emptyReload = { valor: arredondar(fora.emptyRld!, 3), fonte: 'data/weapons.json#emptyRld' };
  }

  const cabeca = dados.zonas.weapons[fora.id]?.headshot;
  if (cabeca) novos.headshot = { valor: arredondar(cabeca, 3), fonte: 'data/hit_zones.json#headshot' };

  const modos = modosDeTiro(fora);
  // A ordem dos modos não é informação; só o conjunto.
  if (modos.length && !mesmoConjunto(modos, arma.fireModes)) {
    novos.fireModes = { valor: modos, fonte: 'data/weapons.json#availableFireModes' };
  }

  const campos: SincroniaDaArma['campos'] = {};
  const divergencias: Divergencia[] = [];
  for (const [campo, novo] of Object.entries(novos) as [CampoSincronizado, { valor: unknown; fonte: string }][]) {
    const antes = valorDoCadastro(arma, campo);
    if (JSON.stringify(antes) === JSON.stringify(novo.valor)) continue;
    (campos as Record<string, Correcao<unknown>>)[campo] = { valor: novo.valor, antes, fonte: novo.fonte };
    divergencias.push({ arma: arma.id, campo, antes, depois: novo.valor });
  }
  return { campos, divergencias, recargaDeTubo };
}

const mesmoConjunto = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/* ========================================================================== *
 * Casar as peças
 * ========================================================================== */

/**
 * A chave de nome de peça, igual dos dois lados.
 *
 * Sobre `chaveDePeca` (`novidades.ts`, que já iguala "3.50x" e "3.5x"), três
 * diferenças de escrita entre o site e o Analyzer: o site chama de "Laser/Light
 * Combo" o que lá é "Combo"; o Analyzer põe a faixa de ampliação no nome da
 * luneta variável ("1P86 LPVO 1.5-4.5x", "SM Rifle Variable 2-8x"); e o site
 * escreve "Canted Vertical Grip" onde lá é "Canted Vertical". Parêntese some
 * com o resto da pontuação: "Hybrid Suppressor (L)" é o "Hybrid Suppressor L".
 */
export function chaveDeNome(nome: string): string {
  const limpo = String(nome)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/laser\s*\/?\s*light\s+combo/g, 'combo')
    .replace(/\s+\d+(?:[.,]\d+)?\s*-\s*\d+(?:[.,]\d+)?\s*x\s*$/, '')
    .replace(/\s+grip\s*$/, '')
    // Grafias que não são peças diferentes: o Analyzer escreve "ST Prisim
    // 5.00x" (o jogo, "Prism"), e o site chama de "Taclight - Hipfire" o que lá
    // é "Taclight - Hip".
    .replace(/\bprisim\b/g, 'prism')
    .replace(/\bhipfire\b/g, 'hip')
    // O BattlefieldMeta escreve "14.5\" Carabine" na DRS-IAR e "11\" Extented".
    .replace(/\bcarabine\b/g, 'carbine')
    .replace(/\bextented\b/g, 'extended')
    .trim();
  return chaveDePeca(limpo);
}

/**
 * Peça do site cujo nome não diz qual é a do Analyzer.
 *
 * Fica numa tabela, e não numa regra de nome, porque cada linha é uma decisão:
 * a munição do site usa o nome da tela ("FMJ", "Tungsten Core") e o Analyzer o
 * do arquivo (`standard`, `penetration`); a UMG-40 tem duas alças próprias que
 * no jogo ocupam o papel da alça de ferro.
 */
export const APELIDOS: Record<string, string[]> = {
  'sight-aperture-sights': ['iron'],
  'sight-cqb-sights': ['iron'],
  'opticAccessory-canted-iron-sight': ['canted_irons'],
  'opticAccessory-canted-iron-sights': ['canted_irons'],
  'ammo-fmj': ['standard'],
  'ammo-tungsten-core': ['penetration'],
  'ammo-polymer-case': ['lightweight'],
  'ammo-polymer-links': ['lightweight'],
  'ammo-match-grade': ['long_range'],
  'ammo-synthetic-tip': ['synthetic'],
  'ammo-tungsten-match': ['range_pen'],
  'ammo-subsonic-hp': ['subsonic_hp'],
  'ammo-buckshot': ['buckshot'],
};

/**
 * Peças do site que o Analyzer junta numa só.
 *
 * `secondary_optic` é "Canted Reflex, Piggyback Reflex, G43 Magnifier ou
 * Adjustable Magnification" — mesmo custo, nenhum efeito modelado, uma linha
 * só. A lista dele diz **se** a arma aceita mira secundária, não **qual**.
 * Então o grupo só tira: arma sem `secondary_optic` perde as seis; arma com
 * ele fica com as que o cadastro já dava, e nenhuma é acrescentada.
 */
export const GRUPOS: Record<string, string[]> = {
  secondary_optic: [
    'opticAccessory-canted-reflex',
    'opticAccessory-piggyback-reflex',
    'optic-accessory-magnifier',
    'opticAccessory-adjustable-magnification-2-00x',
    'opticAccessory-adjustable-magnification-3-00x',
    'opticAccessory-adjustable-magnification-4-00x',
  ],
};

/**
 * O que a curadoria sabe e os arquivos do jogo não mostram.
 *
 * O Gatilho continua na EF88 e na BROD 3 dentro do jogo, mas o estúdio o
 * desligou nas duas por comunicado em agosto de 2026, sem linha em changelog
 * (ver o teste "não oferece o Gatilho onde o estúdio o desligou" em
 * `stats.test.ts`). Arquivo de jogo não registra decisão de servidor. A
 * sincronização nunca acrescenta estes pares — nem como variante —, e cada
 * vez que o Analyzer os pede, o relatório diz (`travadas`).
 */
export const TRAVAS_DA_CURADORIA: Record<string, { armas: string[]; motivo: string }> = {
  'ergonomics-match-trigger': {
    armas: ['ef88', 'brod-3'],
    motivo: 'desligado pelo estúdio por comunicado em agosto de 2026; o arquivo do jogo ainda o lista',
  },
};

/**
 * A peça que o jogo tem e o cadastro não.
 *
 * Até a 2.1.2.0 a sincronização só corrigia peças que o site já conhecia: o
 * que o Analyzer listava sem par no cadastro ia para o relatório e parava ali.
 * A NSW4 chegou com a FMJ Supersônica, a PA-SL 2.50x entrou em 63 armas, a
 * Vertical Emborrachada em 53 — e nenhuma aparecia no montador, por mais que
 * o fluxo rodasse.
 *
 * Agora a peça sem par nasce no overlay (`pecasNovas`), com as armas e o custo
 * do jogo. Esta tabela traduz as conhecidas: nome em português, descrição e o
 * efeito na escala do site — copiado da peça do cadastro que tem **o mesmo
 * efeito no arquivo do jogo** (`semente`), ou calculado arma a arma quando o
 * jogo fixa um número absoluto (velocidade da bala, bagos). Peça que não está
 * aqui é perguntada ao modelo — o Claude primeiro —, que escreve nome,
 * descrição e efeito a partir do que o arquivo do jogo diz dela e de pares de
 * peças que existem dos dois lados (`promptDasPecasNovas`); a resposta fica em
 * `TRADUCOES_DA_IA` e não é perguntada de novo. Sem modelo, a peça nasce com o
 * nome do jogo e sem efeito, e o relatório a marca como não traduzida
 * (`pecasCriadas[].traduzida`): aparece no montador no mesmo dia de qualquer
 * jeito, e a curadoria completa depois.
 *
 * Mira de ferro própria de uma arma (Flip-Up Irons da M16A4, Carry Handle da
 * M4A1) não nasce: o site já monta a alça de ferro de série em toda arma, e a
 * peça a mais seria a mesma alça com outro nome.
 */
export interface PecaDeFora {
  name: string;
  description: string;
  /** Slot do site, quando o do Analyzer mora em dois (laser e lanterna). */
  slot?: SlotId;
  /** Peça do cadastro com o mesmo efeito no jogo: o `mods` vem dela. */
  semente?: string;
  mods?: Attachment['mods'];
  magnification?: number;
  /** O efeito numa arma, quando ele depende da arma (velocidade absoluta, bagos). */
  naArma?: (contexto: { fora: string; item: string; dados: DadosDoAnalyzer }) => Partial<Attachment> | null;
}


/** A bala com a velocidade que a munição fixa, como multiplicador sobre a da arma. */
function velocidadeFixa({ fora, item, dados }: { fora: string; item: string; dados: DadosDoAnalyzer }) {
  const alvo = dados.municao.WEAPON_AMMO[fora]?.velocityTreatments?.[item]?.subsonicVelocityMps;
  const base = dados.armas.find((a) => a.id === fora)?.bulletVel;
  if (!alvo || !base) return null;
  return { velocity: { mult: arredondar(alvo / base, 3) } };
}

export const PECAS_DE_FORA: Record<string, PecaDeFora> = {
  pa_sl_2_50x: {
    name: 'PA-SL 2.50x',
    description: 'Mira com ampliação de 2.5×.',
    semente: 'sight-bf-2m-2-50x',
    magnification: 2.5,
  },
  rubberized_vert: {
    // No jogo: os mesmos três degraus de recuo da Vertical Estriada, sem o degrau de dispersão em movimento.
    name: 'Vertical Emborrachada',
    description: 'O controle de recuo da Vertical Estriada, sem perder precisão ao mirar andando.',
    mods: { verticalRecoil: { mult: 0.84 }, control: { add: 7 } },
  },
  hip_taclight: {
    name: 'Lanterna sem Visada',
    description: 'Feixe que acende no tiro sem visada.',
    slot: 'leftRail',
    semente: 'leftRail-taclight-hipfire',
  },
  supersonic: {
    // `velocityTreatments.supersonic` fixa 611 m/s na NSW4, que sai de fábrica subsônica (313 m/s).
    name: 'FMJ Supersônica',
    description: 'Tira a arma do subsônico: bala quase duas vezes mais rápida, um degrau a mais de recuo e o disparo volta a aparecer no minimapa.',
    mods: { verticalRecoil: { mult: 1.06 } },
    naArma: (contexto) => {
      const velocidade = velocidadeFixa(contexto);
      return velocidade ? { mods: { ...velocidade, verticalRecoil: { mult: 1.06 } } } : null;
    },
  },
  subsonic_pen: {
    name: 'Subsônica Perfurante',
    description: 'Subsônica com núcleo de tungstênio: bala lenta, fora do minimapa, e atravessa cobertura como a Penetração.',
    mods: {},
    naArma: (contexto) => {
      const velocidade = velocidadeFixa(contexto);
      return velocidade ? { mods: velocidade } : null;
    },
  },
  buckshot_00: {
    name: 'Chumbo #00',
    description: 'Menos bagos e mais pesados: o mesmo dano no tiro inteiro, que alcança alguns metros mais longe.',
    semente: 'ammo-buckshot',
    naArma: ({ fora, item, dados }) => {
      const troca = dados.municao.WEAPON_AMMO[fora]?.projectileOverrides?.[item];
      const arma = dados.armas.find((a) => a.id === fora);
      const curva = arma?.dmg;
      if (!troca?.pellets || !troca.dmg?.length || !curva?.length) return null;
      const ultimo = (pontos: { r: number }[]) => pontos[pontos.length - 1].r || 1;
      return {
        pelletsOverride: troca.pellets,
        mods: {
          damage: { mult: arredondar(troca.dmg[0].d / curva[0].d, 3) },
          range: { mult: arredondar(ultimo(troca.dmg) / ultimo(curva), 2) },
        },
      };
    },
  },
  fast_deploy: {
    // No jogo é o mesmo efeito da Cobertura de Trilho: um degrau no saque e na volta do sprint.
    name: 'Coldre Rápido',
    description: 'Saca e volta do sprint mais rápido.',
    semente: 'ergonomics-rail-cover',
  },
  fast_deploy_10: {
    // A tela do jogo: "Greatly improves weapon draw speed", com tiro sem visada e mobilidade para cima.
    name: 'Pistoleiro',
    description: 'Saca bem mais rápido, volta do sprint antes e melhora o tiro sem visada.',
    mods: { hipfire: { add: 6 }, mobility: { add: 3 } },
  },
  burst_training: {
    name: 'Treino de Rajada',
    description: 'Põe a arma em rajada: o recuo varia bem menos de um tiro para o outro, e o automático sai.',
    mods: { control: { add: 6 } },
  },
  burst_mode: {
    name: 'Modo Rajada',
    description: 'Põe a arma em rajada: o recuo varia bem menos de um tiro para o outro.',
    mods: { control: { add: 6 } },
  },
  grtbc_burst_mode: {
    name: 'Modo Rajada',
    description: 'Põe a arma em rajada: o recuo varia bem menos de um tiro para o outro, com um degrau a menos de recuo.',
    mods: { control: { add: 6 }, verticalRecoil: { mult: 0.97 } },
  },
};

/** Mira de ferro própria de uma arma: não vira peça (ver `PECAS_DE_FORA`). */
const MIRAS_DE_FERRO = new Set(['flip_up_irons', 'carry_handle_irons', 'cqb_sights', 'iron']);

const slug = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * A peça nova, com as armas e o custo do jogo, e a variante onde o custo ou o
 * efeito muda de arma para arma. Devolve falso quando a peça não deve nascer.
 */
export function criarPecaDeFora(
  config: Pick<ConfigDeSlot, 'nome' | 'slots' | 'fonte'>,
  registro: { item: string; nome: string; armas: string[]; pts: number[] },
  obra: Construcao,
): boolean {
  if (MIRAS_DE_FERRO.has(registro.item) || !obra.dados) return false;
  const traducao = PECAS_DE_FORA[registro.item] ?? obra.traducoes[registro.item];
  const custos = registro.pts.filter(Number.isFinite);
  if (!custos.length) return false;

  const ehLuz = obra.dados.pecas.LIGHTS.some((p) => p.id === registro.item);
  const slot: SlotId = traducao?.slot ?? (config.slots.length > 1 ? (ehLuz ? 'leftRail' : 'rightRail') : config.slots[0]);
  // Dois itens com o mesmo nome no jogo ("Burst Mode" da SL9 e o da GRT-BC) ficam com o id do item.
  const pelo = `${slot}-${slug(registro.nome)}`;
  const id = obra.existe(pelo) ? `${pelo}-${registro.armas.length === 1 ? registro.armas[0] : slug(registro.item)}` : pelo;
  if (obra.existe(id)) return false;

  const semente = traducao?.semente ? obra.peca(traducao.semente) : undefined;
  const geral = moda(custos);
  const fonte = config.fonte;
  const dados = obra.dados;

  // O efeito de cada arma; a peça geral fica com o da primeira, e quem difere ganha variante.
  const efeitos = registro.armas.map((arma) => traducao?.naArma?.({ fora: obra.pares.get(arma)!, item: registro.item, dados }) ?? null);
  const efeitoGeral = efeitos.find(Boolean) ?? null;

  const base: Attachment = {
    id,
    name: traducao?.name ?? registro.nome,
    originalName: registro.nome,
    slot,
    cost: geral,
    description: traducao?.description ?? 'Peça nova nos arquivos do jogo; o efeito ainda não foi traduzido para os números do site.',
    mods: structuredClone(traducao?.mods ?? semente?.mods ?? {}),
    ...(traducao?.magnification ?? semente?.magnification ? { magnification: traducao?.magnification ?? semente?.magnification } : {}),
    ...(efeitoGeral ?? {}),
    compat: { weapons: [] },
    provenance: 'game',
  };

  const naGeral: string[] = [];
  registro.armas.forEach((arma, i) => {
    const pts = registro.pts[i];
    const mesmoEfeito = JSON.stringify(efeitos[i]) === JSON.stringify(efeitoGeral);
    if ((pts === geral || !Number.isFinite(pts)) && mesmoEfeito) {
      naGeral.push(arma);
      obra.escolher(config.nome, arma, registro.item, id);
      return;
    }
    const variante = obra.variante(base, arma, Number.isFinite(pts) ? pts : geral, registro.item, fonte, efeitos[i] ?? {});
    if (variante) obra.escolher(config.nome, arma, registro.item, variante.id);
  });

  base.compat = { weapons: [...new Set(naGeral)].sort() };
  obra.pecasNovas.push({ ...base, origem: { fonte, item: registro.item, criada: true } } as Attachment & { origem: unknown });
  obra.relatorio.pecasCriadas.push({
    id,
    item: registro.item,
    slot: config.nome,
    nome: base.name,
    custo: geral,
    armas: [...registro.armas].sort(),
    traduzida: Boolean(traducao),
    ...(traducao && !PECAS_DE_FORA[registro.item] ? { pelaIa: true } : {}),
  });
  return true;
}

/** A arma de que a peça é variante — `sight-iron-sights-interdictor` é a da Interdictor —, ou nulo. */
export function varianteDe(peca: Pick<Attachment, 'id' | 'compat'>, idsDeArma: string[]): string | null {
  const lista = peca.compat.weapons ?? [];
  const candidatas = idsDeArma
    .filter((w) => peca.id.endsWith(`-${w}`) && lista.length <= 1 && (lista.length === 0 || lista[0] === w))
    .sort((a, b) => b.length - a.length);
  return candidatas[0] ?? null;
}

/** A compatibilidade da peça com a arma, sem olhar se a arma tem o slot — isso é a tela que decide. */
export function cabeNaLista(peca: Pick<Attachment, 'compat'>, arma: Pick<Weapon, 'id' | 'category' | 'archetype'>): boolean {
  const { weapons, except, categories, archetypes, extraWeapons } = peca.compat;
  if (except?.includes(arma.id)) return false;
  if (extraWeapons?.includes(arma.id)) return true;
  if (weapons) return weapons.includes(arma.id);
  if (!categories && !archetypes) return true;
  return Boolean(categories?.includes(arma.category) || archetypes?.includes(arma.archetype));
}

/** Uma peça que o Analyzer lista numa arma, com o nome e o custo que ela tem ali. */
export interface ItemNaArma {
  id: string;
  nome: string;
  pts: number;
}

/** A moda; no empate, o valor preferido, se estiver entre os empatados, senão o menor. */
export function moda(valores: number[], preferido?: number): number {
  const contagem = new Map<number, number>();
  for (const v of valores) contagem.set(v, (contagem.get(v) ?? 0) + 1);
  const maior = Math.max(...contagem.values());
  const empatados = [...contagem].filter(([, n]) => n === maior).map(([v]) => v);
  if (preferido !== undefined && empatados.includes(preferido)) return preferido;
  return Math.min(...empatados);
}

/* ========================================================================== *
 * O resultado em construção
 * ========================================================================== */

interface Atribuicao {
  arma: string;
  pts: number;
  item: string;
}

export interface Relatorio {
  fonte: ArquivoDeSincronia['fonte'];
  /**
   * O último commit do Analyzer que esta rotina leu, aplicado ou não.
   *
   * É o que `bf6-update-check.yml` compara com o `main` de lá. Quando a trava
   * do dataset atrasado segura a gravação, `fonte` (o que o site aplica) fica
   * no commit anterior e só esta linha anda — sem ela, o check dispararia o
   * processamento todo dia até o Analyzer alcançar o patch.
   */
  ultimaLeitura?: (NonNullable<ArquivoDeSincronia['fonte']> & { bloqueada?: string }) | null;
  resumo: Record<string, number>;
  armas: Divergencia[];
  armasSemPar: { site: string[]; analyzer: string[] };
  recargaDeTubo: string[];
  custos: { peca: string; antes: number; depois: number; armas: string[] }[];
  compat: Record<string, { adicionadas: { peca: string; arma: string }[]; removidas: { peca: string; arma: string }[] }>;
  variantes: { id: string; de: string; arma: string; custo: number; item: string }[];
  pecasDoAnalyzerSemPar: { slot: string; item: string; nome: string; armas: string[] }[];
  /** Peça que o jogo tem e o cadastro não tinha, criada pela sincronização (`PECAS_DE_FORA`). */
  pecasCriadas: { id: string; item: string; slot: string; nome: string; custo: number; armas: string[]; traduzida: boolean; pelaIa?: boolean }[];
  pecasDoSiteSemPar: { id: string; slot: SlotId; originalName: string }[];
  /** Peça que, com as correções, não sobra em arma nenhuma do jogo — fica no cadastro, sem aparecer no montador. */
  pecasSemArma: { id: string; slot: SlotId; originalName: string }[];
  /** O que o Analyzer pedia e a curadoria segura (`TRAVAS_DA_CURADORIA`). */
  travadas: { peca: string; arma: string; motivo: string }[];
  /** Arma cuja munição de série não é a regra de `defaultAmmo`, com a peça que a faz. */
  municaoDeSerie: { arma: string; item: string; peca: string | null; nota?: string }[];
  grupos: { grupo: string; arma: string; nota: string }[];
  slotsQueAArmaNaoTem: { arma: string; slot: SlotId; itens: string[] }[];
  carregadores: {
    ambiguos: { arma: string; carregador: string; pecas: string[] }[];
    criados: { id: string; arma: string; carregador: string }[];
  };
  canos: {
    removidos: { peca: string; arma: string; papelNoSite: string }[];
    criados: { id: string; arma: string; papel: string }[];
    revisar: { arma: string; motivo: string; papeisDoJogo: string[]; noSite: { peca: string; papel: string }[] }[];
    duplicados: { arma: string; papel: string; pecas: string[] }[];
    custoPorPapel: { papel: string; site: number | null; jogo: number }[];
    /** O que mudou pelo nome físico do BattlefieldMeta (`CANOS_DO_BATTLEFIELDMETA`). */
    pelosNomes: { arma: string; cano: string; papel: string; acao: 'renomeado' | 'criado' | 'removido'; peca: string }[];
  };
}

/*
  Os campos são declarados e atribuídos um a um, pela mesma razão de
  `FetchFailed` em `lib/http.ts`: o Node em modo strip-only não gera a
  atribuição implícita de `constructor(readonly x)`.
*/
class Construcao {
  pecas: ArquivoDeSincronia['pecas'] = {};
  pecasNovas: ArquivoDeSincronia['pecasNovas'] = [];
  /** A peça do site que ficou com cada peça do Analyzer em cada arma: `slot:arma:item` → id. */
  escolhas = new Map<string, string>();
  relatorio: Relatorio;
  armas: Weapon[];
  pecasDoSite: Attachment[];
  pares: Map<string, string>;
  /** Os dados do Analyzer, para a peça nova calcular o efeito numa arma. */
  dados: DadosDoAnalyzer | null = null;
  /** O que o modelo escreveu para as peças novas fora de `PECAS_DE_FORA` (`TRADUCOES_DA_IA`). */
  traducoes: Record<string, PecaDeFora> = {};
  /** O nome físico de cada cano e o papel dele, arma por arma (`CANOS_DO_BATTLEFIELDMETA`). */
  canosFisicos: CanosFisicos = {};
  private porId: Map<string, Attachment>;

  constructor(armas: Weapon[], pecasDoSite: Attachment[], pares: Map<string, string>) {
    this.armas = armas;
    this.pecasDoSite = pecasDoSite;
    this.pares = pares;
    this.porId = new Map(pecasDoSite.map((p) => [p.id, p]));
    this.relatorio = {
      fonte: null,
      ultimaLeitura: null,
      resumo: {},
      armas: [],
      armasSemPar: { site: [], analyzer: [] },
      recargaDeTubo: [],
      custos: [],
      compat: {},
      variantes: [],
      pecasDoAnalyzerSemPar: [],
      pecasCriadas: [],
      pecasDoSiteSemPar: [],
      pecasSemArma: [],
      travadas: [],
      municaoDeSerie: [],
      grupos: [],
      slotsQueAArmaNaoTem: [],
      carregadores: { ambiguos: [], criados: [] },
      canos: { removidos: [], criados: [], revisar: [], duplicados: [], custoPorPapel: [], pelosNomes: [] },
    };
  }

  arma(id: string): Weapon {
    return this.armas.find((w) => w.id === id)!;
  }

  peca(id: string): Attachment | undefined {
    return this.porId.get(id) ?? this.pecasNovas.find((p) => p.id === id);
  }

  escolher(slot: string, arma: string, item: string, peca: string) {
    const chave = `${slot}:${arma}:${item}`;
    if (!this.escolhas.has(chave)) this.escolhas.set(chave, peca);
  }

  /** A trava da curadoria que segura este par, se houver. */
  private travada(peca: string, arma: string): string | null {
    const base = peca.endsWith(`-${arma}`) ? peca.slice(0, -(arma.length + 1)) : peca;
    const trava = TRAVAS_DA_CURADORIA[base];
    if (!trava?.armas.includes(arma)) return null;
    this.relatorio.travadas.push({ peca: base, arma, motivo: trava.motivo });
    return trava.motivo;
  }

  existe(id: string): boolean {
    return this.porId.has(id) || this.pecasNovas.some((p) => p.id === id);
  }

  private compatDe(peca: string) {
    const entrada = (this.pecas[peca] ??= {});
    return (entrada.compat ??= { fonte: 'data/attachments.json#WEAPON_ATTS' });
  }

  private compatDoRelatorio(slot: string) {
    return (this.relatorio.compat[slot] ??= { adicionadas: [], removidas: [] });
  }

  adicionar(peca: Attachment, arma: string, fonte: string, slot: string) {
    if (this.travada(peca.id, arma)) return;
    const compat = this.compatDe(peca.id);
    compat.fonte = fonte;
    compat.adicionar = [...new Set([...(compat.adicionar ?? []), arma])].sort();
    this.compatDoRelatorio(slot).adicionadas.push({ peca: peca.id, arma });
  }

  remover(peca: Attachment, arma: string, fonte: string, slot: string) {
    const compat = this.compatDe(peca.id);
    compat.fonte = fonte;
    // Tirar o que esta mesma rodada acrescentou é desfazer, não remover.
    if (compat.adicionar?.includes(arma)) {
      compat.adicionar = compat.adicionar.filter((w) => w !== arma);
      const relatorio = this.compatDoRelatorio(slot);
      relatorio.adicionadas = relatorio.adicionadas.filter((a) => !(a.peca === peca.id && a.arma === arma));
      return;
    }
    compat.remover = [...new Set([...(compat.remover ?? []), arma])].sort();
    this.compatDoRelatorio(slot).removidas.push({ peca: peca.id, arma });
  }

  custo(peca: Attachment, valor: number, fonte: string, armas: string[]) {
    if (peca.cost === valor) return;
    (this.pecas[peca.id] ??= {}).custo = { valor, antes: peca.cost, fonte };
    this.relatorio.custos.push({ peca: peca.id, antes: peca.cost, depois: valor, armas: [...armas].sort() });
  }

  /** A variante da peça numa arma, com o custo dela ali — clonada da peça geral. */
  variante(base: Attachment, arma: string, custo: number, item: string, fonte: string, extra: Partial<Attachment> = {}): Attachment | null {
    const id = extra.id ?? `${base.id}-${arma}`;
    if (this.travada(base.id, arma)) return null;
    const nome = base.namePerWeapon?.[arma];
    const nova: Attachment = {
      ...structuredClone(base),
      ...extra,
      id,
      cost: custo,
      compat: { weapons: [arma] },
    };
    delete nova.namePerWeapon;
    delete nova.supersededBy;
    if (nome) nova.name = nome;
    this.pecasNovas.push({ ...nova, origem: { fonte, item, clonadaDe: base.id } } as Attachment & { origem: unknown });
    this.relatorio.variantes.push({ id, de: base.id, arma, custo, item });
    return nova;
  }
}

/* ========================================================================== *
 * Os slots que o Analyzer enumera peça por peça
 * ========================================================================== */

interface ConfigDeSlot {
  /** Nome do slot no relatório. */
  nome: string;
  /** Slots do site em que as peças moram. Laser e lanterna moram nos dois trilhos. */
  slots: SlotId[];
  fonte: string;
  /** As peças do Analyzer naquela arma; `null` quando o slot não é enumerado para ela. */
  itens: (idNoAnalyzer: string) => ItemNaArma[] | null;
  /** Todas as peças que o Analyzer conhece neste slot, para saber se uma peça do site tem par. */
  conhecidas: { id: string; nome: string }[];
}

function itensDaCategoria(
  categoria: PecaDoAnalyzer[],
  lista: string[] | undefined,
  idNoAnalyzer: string,
  custoNaArma?: Record<string, number>,
): ItemNaArma[] | null {
  if (!lista) return null;
  const porId = new Map(categoria.map((p) => [p.id, p]));
  // `none` é o slot vazio, que o Analyzer lista em algumas armas; não é peça.
  return lista.filter((id) => id !== 'none').flatMap((id) => {
    const peca = porId.get(id);
    if (!peca) return [{ id, nome: id, pts: NaN }];
    const ajuste = peca.weaponOverrides?.[idNoAnalyzer];
    return [{ id, nome: ajuste?.name ?? peca.name, pts: custoNaArma?.[id] ?? ajuste?.pts ?? peca.pts }];
  });
}

/** Os nomes que uma peça do Analyzer tem em qualquer arma — o geral e os de `weaponOverrides`. */
const nomesDe = (pecas: PecaDoAnalyzer[]) =>
  pecas.flatMap((p) => [
    { id: p.id, nome: p.name },
    ...Object.values(p.weaponOverrides ?? {})
      .filter((o) => o.name)
      .map((o) => ({ id: p.id, nome: o.name! })),
  ]);

export function configsDeSlot(dados: DadosDoAnalyzer): ConfigDeSlot[] {
  const p = dados.pecas;
  const doSlot = (w: string) => p.WEAPON_ATTS[w];
  const municoes = dados.municao.AMMO;
  return [
    {
      nome: 'sight',
      slots: ['sight'],
      fonte: 'data/attachments.json#WEAPON_ATTS.sight',
      itens: (w) => itensDaCategoria(p.SIGHTS, doSlot(w)?.sight, w, doSlot(w)?.sightPoints),
      conhecidas: nomesDe(p.SIGHTS),
    },
    {
      nome: 'muzzle',
      slots: ['muzzle'],
      fonte: 'data/attachments.json#WEAPON_ATTS.muzzle',
      itens: (w) => itensDaCategoria(p.MUZZLES, doSlot(w)?.muzzle, w),
      conhecidas: nomesDe(p.MUZZLES),
    },
    {
      nome: 'underbarrel',
      slots: ['underbarrel'],
      fonte: 'data/attachments.json#WEAPON_ATTS.grip',
      itens: (w) => itensDaCategoria(p.GRIPS, doSlot(w)?.grip, w),
      conhecidas: nomesDe(p.GRIPS),
    },
    {
      nome: 'rail',
      slots: ['leftRail', 'rightRail'],
      fonte: 'data/attachments.json#WEAPON_ATTS.laser+light',
      itens: (w) => {
        const slots = doSlot(w);
        if (!slots || (!slots.laser && !slots.light)) return null;
        return [
          ...(itensDaCategoria(p.LASERS, slots.laser ?? [], w) ?? []),
          ...(itensDaCategoria(p.LIGHTS, slots.light ?? [], w) ?? []),
        ];
      },
      conhecidas: [...nomesDe(p.LASERS), ...nomesDe(p.LIGHTS)],
    },
    {
      /*
        Arma sem chave em `WEAPON_ERGO` não tem ergonomia nenhuma no jogo — a
        fonte enumera o slot arma por arma, e a ausência ali é evidência
        contrária (ver `import-analyzer-compat.ts`). O mesmo vale para o
        acessório de mira.
      */
      nome: 'ergonomics',
      slots: ['ergonomics'],
      fonte: 'data/attachments.json#WEAPON_ERGO',
      itens: (w) => itensDaCategoria(p.ERGOS, p.WEAPON_ERGO[w]?.avail ?? [], w),
      conhecidas: nomesDe(p.ERGOS),
    },
    {
      nome: 'opticAccessory',
      slots: ['opticAccessory'],
      fonte: 'data/attachments.json#WEAPON_ACCESSORY',
      itens: (w) => itensDaCategoria(p.ACCESSORIES, p.WEAPON_ACCESSORY[w]?.avail ?? [], w),
      conhecidas: nomesDe(p.ACCESSORIES),
    },
    {
      nome: 'ammo',
      slots: ['ammo'],
      fonte: 'data/ammo.json#WEAPON_AMMO',
      itens: (w) => {
        const daArma = dados.municao.WEAPON_AMMO[w];
        if (!daArma) return null;
        return Object.entries(daArma.ammo).map(([id, pts]) => ({
          id,
          nome: municoes.find((m) => m.id === id)?.name ?? id,
          pts,
        }));
      },
      conhecidas: municoes.map((m) => ({ id: m.id, nome: m.name })),
    },
  ];
}

/** As chaves por que uma peça do site é procurada: o apelido, se houver, ou o nome original. */
export function chavesDaPeca(peca: Attachment, idsDeArma: string[]): string[] {
  const arma = varianteDe(peca, idsDeArma);
  const base = arma ? peca.id.slice(0, -(arma.length + 1)) : peca.id;
  const grupo = Object.entries(GRUPOS).find(([, membros]) => membros.includes(base));
  if (grupo) return [`grupo:${grupo[0]}`];
  const apelido = APELIDOS[base];
  if (apelido) return apelido.map((id) => `id:${id}`);
  return [`nome:${chaveDeNome(peca.originalName)}`];
}

/**
 * Um slot inteiro: compatibilidade, custo e variantes.
 *
 * Para cada arma e cada peça que o Analyzer lista nela, a família é o conjunto
 * de peças do site com aquele nome (ou apelido). A peça escolhida é, nesta
 * ordem: a variante daquela arma, se houver; as da família que o cadastro já
 * dá à arma; e, se nenhuma, a geral mais usada, que ganha a arma. Toda peça do
 * site com par no Analyzer perde as armas em que ele não a lista.
 *
 * O custo da peça geral é o que o jogo cobra na maioria das armas que a
 * recebem. A arma em que ela custa outra coisa ganha a variante dela.
 */
export function sincronizarSlot(config: ConfigDeSlot, obra: Construcao): void {
  const idsDeArma = obra.armas.map((w) => w.id);
  const pecas = obra.pecasDoSite.filter((p) => config.slots.includes(p.slot));
  const chaves = new Map(pecas.map((p) => [p.id, chavesDaPeca(p, idsDeArma)]));

  const conhecidas = new Set([
    ...config.conhecidas.map((c) => `id:${c.id}`),
    ...config.conhecidas.map((c) => `nome:${chaveDeNome(c.nome)}`),
    ...Object.keys(GRUPOS).map((g) => `grupo:${g}`),
  ]);
  const comPar = pecas.filter((p) => chaves.get(p.id)!.some((k) => conhecidas.has(k)));
  const daRotina = pecasDaRotinaDeNovidades();
  for (const p of pecas) {
    if (comPar.includes(p)) continue;
    obra.relatorio.pecasDoSiteSemPar.push({ id: p.id, slot: p.slot, originalName: p.originalName });
    /*
      Peça que a rotina de novidades leu do rnkd e o arquivo do jogo não tem: o
      "DVO 5.00x" entrou em onze armas, a escopeta M87A1 e a L110 entre elas, e
      nenhuma outra base (jogo, BattlefieldMeta, wzstats, bf6loadouts) o
      conhece — é o DVO LPVO com outro nome. Peça de curadoria fica; a da rotina
      sai das armas em que o Analyzer enumera o slot.
    */
    if (!daRotina.has(p.id)) continue;
    for (const [site, fora] of obra.pares) {
      if (config.itens(fora) === null || !cabeNaLista(p, obra.arma(site))) continue;
      obra.remover(p, site, `${config.fonte} (a peça não está no arquivo do jogo)`, config.nome);
    }
  }

  const atribuicoes = new Map<string, Atribuicao[]>();
  const enumeradas = new Set<string>();
  const semPar = new Map<string, { slot: string; item: string; nome: string; armas: string[]; pts: number[] }>();

  for (const [site, fora] of obra.pares) {
    const itens = config.itens(fora);
    if (!itens) continue;
    enumeradas.add(site);
    const arma = obra.arma(site);
    if (itens.length && !config.slots.some((s) => arma.slots.includes(s))) {
      obra.relatorio.slotsQueAArmaNaoTem.push({ arma: site, slot: config.slots[0], itens: itens.map((i) => i.id) });
    }

    for (const item of itens) {
      const grupo = Object.keys(GRUPOS).find((g) => g === item.id);
      const alvo = grupo ? [`grupo:${grupo}`] : [`id:${item.id}`, `nome:${chaveDeNome(item.nome)}`];
      const familia = comPar.filter((p) => {
        const dona = varianteDe(p, idsDeArma);
        return (!dona || dona === site) && chaves.get(p.id)!.some((k) => alvo.includes(k));
      });

      if (!familia.length) {
        const k = `${item.id}:${item.nome}`;
        const registro = semPar.get(k) ?? { slot: config.nome, item: item.id, nome: item.nome, armas: [], pts: [] };
        registro.armas.push(site);
        registro.pts.push(item.pts);
        semPar.set(k, registro);
        continue;
      }

      const variantes = familia.filter((p) => varianteDe(p, idsDeArma) === site);
      const naArma = familia.filter((p) => cabeNaLista(p, arma));
      let escolhidas = variantes.length ? variantes : naArma;

      if (!escolhidas.length) {
        if (grupo) {
          obra.relatorio.grupos.push({
            grupo,
            arma: site,
            nota: 'o Analyzer dá mira secundária à arma e o cadastro não dá nenhuma das peças do grupo; qual delas é, a fonte não diz',
          });
          continue;
        }
        const principal = [...familia].sort(
          (a, b) => (b.compat.weapons?.length ?? 999) - (a.compat.weapons?.length ?? 999) || a.id.localeCompare(b.id),
        )[0];
        escolhidas = [principal];
      }

      for (const p of escolhidas) {
        const lista = atribuicoes.get(p.id) ?? [];
        lista.push({ arma: site, pts: item.pts, item: item.id });
        atribuicoes.set(p.id, lista);
      }
    }
  }

  for (const registro of semPar.values()) {
    if (criarPecaDeFora(config, registro, obra)) continue;
    const { slot, item, nome, armas } = registro;
    obra.relatorio.pecasDoAnalyzerSemPar.push({ slot, item, nome, armas });
  }

  for (const p of comPar) {
    const daPeca = atribuicoes.get(p.id) ?? [];
    const armasDaPeca = new Set(daPeca.map((a) => a.arma));

    // Removidas: arma enumerada pelo Analyzer em que a peça não está.
    for (const site of enumeradas) {
      if (cabeNaLista(p, obra.arma(site)) && !armasDaPeca.has(site)) obra.remover(p, site, config.fonte, config.nome);
    }
    if (!daPeca.length) continue;

    const dona = varianteDe(p, idsDeArma);
    const custos = daPeca.map((a) => a.pts).filter(Number.isFinite);
    if (!custos.length) continue;
    const geral = dona ? custos[0] : moda(custos, p.cost);
    obra.custo(p, geral, config.fonte, [...armasDaPeca]);

    for (const a of daPeca) {
      const naLista = cabeNaLista(p, obra.arma(a.arma));
      if (dona || a.pts === geral || !Number.isFinite(a.pts)) {
        if (!naLista) obra.adicionar(p, a.arma, config.fonte, config.nome);
        obra.escolher(config.nome, a.arma, a.item, p.id);
        continue;
      }
      // Custa outra coisa nesta arma: a arma sai da geral e ganha a variante.
      if (naLista) obra.remover(p, a.arma, config.fonte, config.nome);
      const variante = obra.existe(`${p.id}-${a.arma}`) ? `${p.id}-${a.arma}` : obra.variante(p, a.arma, a.pts, a.item, config.fonte)?.id;
      if (variante) obra.escolher(config.nome, a.arma, a.item, variante);
    }
  }
}

/* ========================================================================== *
 * Carregadores
 * ========================================================================== */

export type TipoDeCarregador = 'rapido' | 'agil' | 'comum';

/** O tipo pelo id do Analyzer: `30_fast`, `100_agil`, `30_rnd`. */
export function tipoNoAnalyzer(id: string): TipoDeCarregador {
  if (/_fast$/.test(id)) return 'rapido';
  if (/_agil$/.test(id)) return 'agil';
  return 'comum';
}

/**
 * O tipo pelo nome da peça do site: "30RND Fast Mag", "100 Agil"; o resto —
 * pente, tambor, fita, tubo, speedloader — é comum. O moon clip é o carregador
 * rápido do revólver: na M357 Trait o Analyzer tem `8_rnd` por 5 e `8_fast`
 * por 10, e o site, o speedloader por 5 e o moon clip por 10.
 */
export function tipoNoSite(nome: string): TipoDeCarregador {
  if (/\bfast\b|moon\s*clip/i.test(nome)) return 'rapido';
  if (/\bagil\b/i.test(nome)) return 'agil';
  return 'comum';
}

/** A capacidade da peça do site: `magazineSize`, ou o número do nome ("7 Shell Tube"). */
export function capacidadeNoSite(peca: Pick<Attachment, 'magazineSize' | 'originalName'>): number | null {
  if (peca.magazineSize) return peca.magazineSize;
  if (/single\s*shot/i.test(peca.originalName)) return 1;
  const numero = /(\d+)/.exec(peca.originalName);
  return numero ? Number(numero[1]) : null;
}

/**
 * As capacidades que um carregador do Analyzer pode ter no nome do site.
 *
 * Quase sempre uma só. A DB-12 é a exceção: o carregador `7_rnd` dela tem 14
 * tiros (dois tubos de sete), e o site o chama "7 Shell Dual Tubes".
 */
export function capacidadesNoAnalyzer(id: string, carregador: CarregadorDoAnalyzer): number[] {
  const doId = Number.parseInt(id, 10);
  return [...new Set([carregador.mag, ...(Number.isFinite(doId) ? [doId] : [])])];
}

/**
 * A peça do site para um carregador do Analyzer numa arma.
 *
 * O Analyzer só distingue o carregador comum, o rápido e o ágil; o site
 * separa o comum em pente, tambor, caixa de fita, bolsa, tubo. O casamento é
 * por capacidade e tipo, e quem desempata é o cadastro: se ele já dá à arma
 * uma peça daquela capacidade, é ela — o site sabe que o de cem da M240L é
 * caixa de fita, e o Analyzer não. Duas peças candidatas com o mesmo custo são
 * ambiguidade de verdade e ficam as duas, no relatório.
 */
export function casarCarregador(
  id: string,
  carregador: CarregadorDoAnalyzer,
  arma: Pick<Weapon, 'id' | 'category' | 'archetype'>,
  pecas: Attachment[],
  idsDeArma: string[],
): { escolhidas: Attachment[]; acrescentar: boolean; ambiguo: boolean } {
  const tipo = tipoNoAnalyzer(id);
  const capacidades = capacidadesNoAnalyzer(id, carregador);
  const familia = pecas.filter((p) => {
    const dona = varianteDe(p, idsDeArma);
    const capacidade = capacidadeNoSite(p);
    return (!dona || dona === arma.id) && tipoNoSite(p.originalName) === tipo && capacidade !== null && capacidades.includes(capacidade);
  });
  if (!familia.length) return { escolhidas: [], acrescentar: false, ambiguo: false };

  const preferirCusto = (lista: Attachment[]) => {
    const mesmoCusto = lista.filter((p) => p.cost === carregador.pts);
    return mesmoCusto.length ? mesmoCusto : lista;
  };

  const variantes = familia.filter((p) => varianteDe(p, idsDeArma) === arma.id);
  const naArma = familia.filter((p) => cabeNaLista(p, arma));
  for (const lista of [variantes, naArma]) {
    if (!lista.length) continue;
    const melhores = preferirCusto(lista);
    if (melhores.length === 1) return { escolhidas: melhores, acrescentar: false, ambiguo: false };
    return { escolhidas: melhores, acrescentar: false, ambiguo: true };
  }

  // Nenhuma na arma: a de mesmo custo, de nome genérico ("Magazine", "Fast Mag"), mais usada.
  const generico = (p: Attachment) => /magazine|fast mag/i.test(p.originalName);
  const principal = [...preferirCusto(familia)].sort(
    (a, b) =>
      Number(generico(b)) - Number(generico(a)) ||
      (b.compat.weapons?.length ?? 0) - (a.compat.weapons?.length ?? 0) ||
      a.id.localeCompare(b.id),
  )[0];
  return { escolhidas: [principal], acrescentar: true, ambiguo: false };
}

function sincronizarCarregadores(obra: Construcao, dados: DadosDoAnalyzer): void {
  const fonte = 'data/attachments.json#WEAPON_MAG';
  const idsDeArma = obra.armas.map((w) => w.id);
  const pecas = obra.pecasDoSite.filter((p) => p.slot === 'magazine');
  const atribuicoes = new Map<string, Atribuicao[]>();
  const enumeradas = new Set<string>();
  const ambiguas = new Set<string>();

  for (const [site, fora] of obra.pares) {
    const daArma = dados.pecas.WEAPON_MAG[fora];
    if (!daArma) continue;
    enumeradas.add(site);
    const arma = obra.arma(site);

    for (const [id, carregador] of Object.entries(daArma.mags)) {
      const { escolhidas, ambiguo } = casarCarregador(id, carregador, arma, pecas, idsDeArma);
      if (ambiguo) {
        obra.relatorio.carregadores.ambiguos.push({ arma: site, carregador: `${id} (${carregador.name})`, pecas: escolhidas.map((p) => p.id) });
        for (const p of escolhidas) ambiguas.add(`${p.id}:${site}`);
      }
      if (!escolhidas.length) {
        // Nenhuma peça do site tem essa capacidade e tipo: nasce a variante da arma.
        const criada = criarCarregador(obra, pecas, site, id, carregador, fonte);
        if (criada) obra.relatorio.carregadores.criados.push({ id: criada.id, arma: site, carregador: `${id} (${carregador.name})` });
        continue;
      }
      for (const p of escolhidas) {
        const lista = atribuicoes.get(p.id) ?? [];
        lista.push({ arma: site, pts: carregador.pts, item: id });
        atribuicoes.set(p.id, lista);
      }
    }
  }

  for (const p of pecas) {
    const daPeca = atribuicoes.get(p.id) ?? [];
    const armasDaPeca = new Set(daPeca.map((a) => a.arma));
    for (const site of enumeradas) {
      if (cabeNaLista(p, obra.arma(site)) && !armasDaPeca.has(site)) obra.remover(p, site, fonte, 'magazine');
    }
    if (!daPeca.length) continue;
    const dona = varianteDe(p, idsDeArma);
    // Peça ambígua não ganha preço novo pelo voto de uma arma em que ela pode nem ser a peça certa.
    const votos = daPeca.filter((a) => !ambiguas.has(`${p.id}:${a.arma}`));
    const geral = dona ? daPeca[0].pts : moda((votos.length ? votos : daPeca).map((a) => a.pts), p.cost);
    obra.custo(p, geral, fonte, [...armasDaPeca]);
    for (const a of daPeca) {
      const naLista = cabeNaLista(p, obra.arma(a.arma));
      if (dona || a.pts === geral || ambiguas.has(`${p.id}:${a.arma}`)) {
        if (!naLista) obra.adicionar(p, a.arma, fonte, 'magazine');
        continue;
      }
      if (naLista) obra.remover(p, a.arma, fonte, 'magazine');
      if (!obra.existe(`${p.id}-${a.arma}`)) obra.variante(p, a.arma, a.pts, a.item, fonte);
    }
  }
}

/** O carregador que o site não tem: clonado da peça do mesmo tipo de capacidade mais próxima. */
function criarCarregador(
  obra: Construcao,
  pecas: Attachment[],
  arma: string,
  id: string,
  carregador: CarregadorDoAnalyzer,
  fonte: string,
): Attachment | null {
  const tipo = tipoNoAnalyzer(id);
  const capacidade = carregador.mag;
  const idsDeArma = obra.armas.map((w) => w.id);
  const modelo = [...pecas]
    .filter((p) => tipoNoSite(p.originalName) === tipo && !varianteDe(p, idsDeArma) && p.magazineSize)
    .sort((a, b) => Math.abs(a.magazineSize! - capacidade) - Math.abs(b.magazineSize! - capacidade) || a.id.localeCompare(b.id))[0];
  const rotulo = { rapido: ['Fast Mag', 'Carregador Rápido de'], agil: ['Agil', 'Carregador Ágil de'], comum: ['Magazine', 'Carregador de'] }[tipo];
  const base: Attachment = modelo ?? {
    id: 'magazine',
    name: '',
    originalName: '',
    slot: 'magazine',
    cost: carregador.pts,
    description: '',
    mods: {},
    compat: { weapons: [] },
    provenance: 'curated',
  };
  const semente = { ...base, id: `magazine-${capacidade}rnd-${rotulo[0].toLowerCase().replace(/\s+/g, '-')}` };
  return obra.variante(semente as Attachment, arma, carregador.pts, id, fonte, {
    name: `${rotulo[1]} ${capacidade}`,
    originalName: `${capacidade}RND ${rotulo[0]}`,
    description: tipo === 'comum' ? `Carregador de ${capacidade} tiros.` : base.description,
    magazineSize: capacidade,
    provenance: 'curated',
  });
}

/* ========================================================================== *
 * Canos
 * ========================================================================== */

/** Canos de uma arma só, que guardam o nome mesmo quando são os de fábrica: os da VSSM. */
const PAPEL_PROPRIO: Record<string, string> = {
  vssm_suppressed: 'Cano com Supressor',
  vssm_suppressed_asm: 'Cano com Supressor ASM',
};

/** O papel do cano no Analyzer e o nome que a tela do jogo dá a ele. */
export const PAPEL_DO_CANO: Record<string, string> = {
  basic: 'Cano Básico',
  short: 'Cano Curto',
  extended: 'Cano Estendido',
  heavy: 'Cano Pesado',
  heavy_ext: 'Cano Ext. Pesado',
  light: 'Cano Leve',
  cryo: 'Cano Crio',
  ext_light: 'Cano Estendido Leve',
  short_light: 'Cano Curto Leve',
  ...PAPEL_PROPRIO,
};

/** A mesma tabela de `loadout.ts`, para dizer onde o custo do jogo difere. */
export const CUSTO_DO_CANO_NO_SITE: Record<string, number> = {
  'Cano com Supressor': 30,
  'Cano com Supressor ASM': 20,
  'Cano Estendido': 5,
  'Cano Básico': 10,
  'Cano Pesado': 10,
  'Cano Ext. Pesado': 10,
  'Cano Curto': 15,
  'Cano Leve': 20,
  'Cano Crio': 20,
  'Cano Curto Leve': 25,
  'Cano Estendido Leve': 25,
};

/**
 * O nome que o site dá a cada papel do Analyzer naquela arma.
 *
 * O cano que vem montado é sempre o Básico na tela (ver `defaultBarrel`). Nas
 * metralhadoras de fita o Analyzer diz que ele é o `heavy` (`barrelDef`), e
 * a M240L, a L110 e a Z84M do cadastro já o mostram como Básico — o custo é o
 * mesmo, dez. Os da VSSM têm nome próprio. Papel sem nome na tela volta nulo.
 */
export function papeisNaTela(papeis: string[], padrao: string | undefined): Map<string, string> | null {
  const nomes = new Map<string, string>();
  for (const papel of papeis) {
    const nome = PAPEL_PROPRIO[papel] ?? (papel === padrao ? 'Cano Básico' : PAPEL_DO_CANO[papel]);
    if (!nome || nomes.has(nome)) return null;
    nomes.set(nome, papel);
  }
  return nomes;
}

/**
 * Os canos da arma pelo nome físico, quando o BattlefieldMeta o dá.
 *
 * Cada cano que ele lista para a arma vira o cano dela no site, com o papel
 * dele: o do cadastro com o mesmo nome físico quando existe (renomeado para o
 * papel certo, por variante, quando o cadastro errou), um novo quando não.
 * Cano do cadastro que a lista não traz sai da arma — era de outra. O papel
 * que a lista não cobre (o Crio, quase sempre) segue para a regra de sempre e
 * nasce pelo papel.
 *
 * Só vale quando cada papel da lista existe no Analyzer para a arma: arma em
 * que as duas fontes discordam (a ELR-40, que o BattlefieldMeta lista com os
 * canos de um fuzil) volta nula e fica como estava.
 */
function canosPeloNome(
  obra: Construcao,
  site: string,
  papeisDoJogo: string[],
  padrao: string | undefined,
  noSite: { peca: Attachment; papel: string }[],
  canos: Attachment[],
  daTabela: Map<string, PecaDoAnalyzer & { velMult?: number }>,
  fonte: string,
): { peca: Attachment; papel: string }[] | null {
  const lista = obra.canosFisicos[site];
  if (!lista?.length) return null;
  // Nas metralhadoras de fita o cano de fábrica é o `heavy` (`barrelDef`), e o BattlefieldMeta o chama de BASIC.
  const papelDe = (papel: string) => (papel === 'basic' && !papeisDoJogo.includes('basic') && padrao ? padrao : papel);
  if (!lista.every((c) => papeisDoJogo.includes(papelDe(c.papel)))) return null;

  const naTela = (papel: string) => (PAPEL_PROPRIO[papel] ?? (papel === padrao ? 'Cano Básico' : PAPEL_DO_CANO[papel]));
  const fonteDoNome = `${fonte} + data/sources/battlefieldmeta-canos.json`;
  const resultado: { peca: Attachment; papel: string }[] = [];
  const usados = new Set<string>();

  for (const fisico of lista) {
    const papel = papelDe(fisico.papel);
    const nome = naTela(papel);
    const custo = CUSTO_DO_CANO_NO_SITE[nome] ?? daTabela.get(papel)?.pts ?? 10;
    const doCadastro = noSite.find((c) => chaveDeNome(c.peca.originalName) === chaveDeNome(fisico.nome) && !usados.has(c.peca.id));
    if (doCadastro) {
      usados.add(doCadastro.peca.id);
      if (doCadastro.papel === nome) {
        resultado.push(doCadastro);
        continue;
      }
      // O cadastro deu o papel errado: a arma ganha a variante dele com o papel certo.
      obra.remover(doCadastro.peca, site, fonteDoNome, 'barrel');
      const semNome = { ...doCadastro.peca };
      delete semNome.namePerWeapon;
      const variante = obra.variante(semNome as Attachment, site, custo, papel, fonteDoNome, { name: nome });
      if (variante) {
        resultado.push({ peca: variante, papel: nome });
        obra.relatorio.canos.pelosNomes.push({ arma: site, cano: fisico.nome, papel: nome, acao: 'renomeado', peca: variante.id });
      }
      continue;
    }
    // Cano que o cadastro tem, mas em outras armas: a variante dele para esta.
    const deOutra = canos.find((c) => chaveDeNome(c.originalName) === chaveDeNome(fisico.nome));
    const velocidade = daTabela.get(papel)?.velMult;
    const semente: Attachment = deOutra
      ? (() => {
          const copia = { ...deOutra };
          delete copia.namePerWeapon;
          return copia;
        })()
      : {
          id: `barrel-${slug(fisico.nome)}`,
          name: nome,
          originalName: fisico.nome,
          slot: 'barrel',
          cost: custo,
          description: nome === 'Cano Básico' ? 'Cano de fábrica da arma.' : `${nome} da arma.`,
          mods: velocidade && velocidade !== 1 ? { velocity: { mult: velocidade } } : {},
          compat: { weapons: [] },
          provenance: 'curated',
        };
    if (obra.existe(`${semente.id}-${site}`)) continue;
    const variante = obra.variante(semente, site, custo, papel, fonteDoNome, { name: nome, originalName: fisico.nome });
    if (variante) {
      resultado.push({ peca: variante, papel: nome });
      obra.relatorio.canos.pelosNomes.push({ arma: site, cano: fisico.nome, papel: nome, acao: 'criado', peca: variante.id });
    }
  }

  for (const c of noSite) {
    if (usados.has(c.peca.id)) continue;
    // O Crio do cadastro é um só para todas as armas e o BattlefieldMeta às vezes não o lista: fica, se o jogo tem o papel.
    if (c.papel === 'Cano Crio' && papeisDoJogo.includes('cryo') && !resultado.some((r) => r.papel === 'Cano Crio')) {
      resultado.push(c);
      continue;
    }
    obra.remover(c.peca, site, fonteDoNome, 'barrel');
    obra.relatorio.canos.pelosNomes.push({ arma: site, cano: c.peca.originalName, papel: c.papel, acao: 'removido', peca: c.peca.id });
  }
  return resultado;
}

/**
 * Canos, com a cautela que o nome físico exige.
 *
 * Arma por arma, o conjunto de papéis do site (o nome que cada cano tem nela)
 * contra o do Analyzer:
 *
 * - **bate**: nada a fazer;
 * - **sobra cano no site e não falta papel**: o cano que sobra não corresponde
 *   a papel nenhum do jogo — todo papel já tem o seu —, e sai da arma;
 * - **falta papel e não sobra cano nem há nome repetido**: nasce o cano do
 *   papel (`barrel-<arma>-<papel>`), como os da Mk 24 e da Z84M no cadastro,
 *   sem efeito modelado;
 * - **falta papel e sobra cano, ou há nome repetido**: algum cano do site está
 *   com o papel errado, e qual é qual só a tela do jogo diz. Nada muda; a arma
 *   vai para `canos.revisar`.
 *
 * O custo do cano já sai do papel (`attachmentCost`); aqui só se confere a
 * tabela de `loadout.ts` contra a do jogo.
 */
function sincronizarCanos(obra: Construcao, dados: DadosDoAnalyzer): void {
  const fonte = 'data/attachments.json#WEAPON_ATTS.barrel';
  const canos = obra.pecasDoSite.filter((p) => p.slot === 'barrel');
  const daTabela = new Map(dados.pecas.BARRELS.map((b) => [b.id, b]));
  const detectadas = armasDetectadas();

  for (const [site, fora] of obra.pares) {
    const slots = dados.pecas.WEAPON_ATTS[fora];
    if (!slots?.barrel) continue;
    const arma = obra.arma(site);
    let noSite = canos
      .filter((c) => cabeNaLista(c, arma))
      .map((c) => ({ peca: c, papel: c.namePerWeapon?.[site] ?? c.name }));
    const papeis = papeisNaTela(slots.barrel, slots.barrelDef);
    const fisicos = papeis ? canosPeloNome(obra, site, slots.barrel, slots.barrelDef, noSite, canos, daTabela, fonte) : null;
    if (fisicos) noSite = fisicos;
    const resumo = noSite.map((c) => ({ peca: c.peca.id, papel: c.papel }));

    if (!papeis) {
      obra.relatorio.canos.revisar.push({
        arma: site,
        motivo: 'o Analyzer usa papel sem nome na tela de seleção (ou dois papéis com o mesmo nome)',
        papeisDoJogo: slots.barrel,
        noSite: resumo,
      });
      continue;
    }

    const padrao = papeis.get('Cano Básico');
    const ptsDoPadrao = padrao ? daTabela.get(padrao)?.pts : undefined;
    if (ptsDoPadrao !== undefined && ptsDoPadrao !== CUSTO_DO_CANO_NO_SITE['Cano Básico']) {
      obra.relatorio.canos.revisar.push({
        arma: site,
        motivo: `o cano de fábrica (${padrao}) custa ${ptsDoPadrao} no jogo, e o Básico custa ${CUSTO_DO_CANO_NO_SITE['Cano Básico']} no site`,
        papeisDoJogo: slots.barrel,
        noSite: resumo,
      });
    }

    const porPapel = new Map<string, Attachment[]>();
    for (const c of noSite) porPapel.set(c.papel, [...(porPapel.get(c.papel) ?? []), c.peca]);
    const sobram = noSite.filter((c) => !papeis.has(c.papel));
    const faltam = [...papeis.keys()].filter((nome) => !porPapel.has(nome));
    const repetidos = [...porPapel].filter(([nome, lista]) => papeis.has(nome) && lista.length > 1);
    for (const [papel, lista] of repetidos) {
      obra.relatorio.canos.duplicados.push({ arma: site, papel, pecas: lista.map((p) => p.id) });
    }

    /*
      Arma que veio da rotina de novidades: os canos são os da gêmea, e o
      conflito de papel não é de curadoria nenhuma. Sai o que sobra, nasce o
      que falta — e os canos que ela herdou e servem num papel do jogo ficam.
    */
    if (sobram.length && faltam.length && detectadas.has(site)) {
      for (const c of sobram) {
        obra.remover(c.peca, site, fonte, 'barrel');
        obra.relatorio.canos.removidos.push({ peca: c.peca.id, arma: site, papelNoSite: c.papel });
      }
      sobram.length = 0;
    }

    if (sobram.length && faltam.length) {
      obra.relatorio.canos.revisar.push({
        arma: site,
        motivo: `faltam ${faltam.join(', ')} e sobram ${sobram.map((c) => `${c.peca.originalName} (${c.papel})`).join(', ')} — algum cano está com o papel errado`,
        papeisDoJogo: slots.barrel,
        noSite: resumo,
      });
      continue;
    }
    for (const c of sobram) {
      obra.remover(c.peca, site, fonte, 'barrel');
      obra.relatorio.canos.removidos.push({ peca: c.peca.id, arma: site, papelNoSite: c.papel });
    }
    if (!faltam.length) continue;
    if (repetidos.length) {
      obra.relatorio.canos.revisar.push({
        arma: site,
        motivo: `faltam ${faltam.join(', ')} e há nome repetido (${repetidos.map(([n]) => n).join(', ')}) — um dos repetidos pode ser o papel que falta`,
        papeisDoJogo: slots.barrel,
        noSite: resumo,
      });
      continue;
    }
    for (const nome of faltam) {
      const papel = papeis.get(nome)!;
      // O id segue o dos canos à mão (`barrel-mk-24-basic`): a arma no meio, o papel no fim.
      const id = `barrel-${site}-${papel.replace(/_/g, '-')}`;
      if (obra.existe(id)) continue;
      const doJogo = daTabela.get(papel);
      const custo = CUSTO_DO_CANO_NO_SITE[nome] ?? doJogo?.pts ?? 10;
      const semente: Attachment = {
        id,
        name: nome,
        originalName: doJogo?.name ?? papel,
        slot: 'barrel',
        cost: custo,
        description: nome === 'Cano Básico' ? 'Cano de fábrica da arma.' : `${nome} da arma; o efeito ainda não foi medido.`,
        mods: {},
        compat: { weapons: [] },
        provenance: 'curated',
      };
      obra.variante(semente, site, custo, papel, fonte, { id });
      obra.relatorio.canos.criados.push({ id, arma: site, papel });
    }
  }

  /*
    A tabela de custo por papel é uma só para o jogo todo — o Analyzer guarda
    `pts` no papel, não no par arma-papel —, e a conferência é contra ela.
  */
  for (const cano of dados.pecas.BARRELS) {
    const nome = PAPEL_DO_CANO[cano.id];
    if (!nome) continue;
    obra.relatorio.canos.custoPorPapel.push({ papel: nome, site: CUSTO_DO_CANO_NO_SITE[nome] ?? null, jogo: cano.pts });
  }
}

/* ========================================================================== *
 * Munição de série
 * ========================================================================== */

/**
 * A munição que vem na arma, quando não é a regra de `defaultAmmo`.
 *
 * O site monta encamisada (FMJ) em toda arma de projétil único e chumbo
 * grosso nas escopetas. O Analyzer diz duas exceções: a VSSM sai com a
 * Tungsten Match (`range_pen`), e a GRT-CPS com ponta oca. Sem esta entrada,
 * as duas abririam com uma munição que o jogo não dá a elas.
 *
 * Munição de série não altera número nenhum — os números da arma já foram
 * medidos com ela (ver `defaultAmmo`). Se a peça escolhida tem efeito, a arma
 * ganha a variante dela sem efeito: aplicar o alcance menor da ponta oca sobre
 * uma curva que já é a da ponta oca contaria o efeito duas vezes.
 */
function sincronizarMunicaoDeSerie(obra: Construcao, dados: DadosDoAnalyzer): Record<string, string> {
  const fonte = 'data/ammo.json#WEAPON_AMMO.def';
  const idsDeArma = obra.armas.map((w) => w.id);
  const resultado: Record<string, string> = {};
  for (const [site, fora] of obra.pares) {
    const daArma = dados.municao.WEAPON_AMMO[fora];
    if (!daArma?.def) continue;
    const arma = obra.arma(site);
    const regra = arma.category === 'shotgun' ? 'ammo-buckshot' : 'ammo-fmj';
    const escolhida = obra.escolhas.get(`ammo:${site}:${daArma.def}`);
    if (escolhida === regra) continue;
    if (!escolhida) {
      obra.relatorio.municaoDeSerie.push({ arma: site, item: daArma.def, peca: null, nota: 'o site não tem a peça; vale a regra de defaultAmmo' });
      continue;
    }

    const peca = obra.peca(escolhida)!;
    const temEfeito = (p: Attachment) =>
      Object.keys(p.mods).length > 0 || p.headshotOverride !== undefined || p.pelletsOverride !== undefined;
    let final = escolhida;
    if (temEfeito(peca)) {
      const nova = obra.pecasNovas.find((p) => p.id === escolhida);
      if (nova && varianteDe(nova, idsDeArma) === site) {
        // Variante nascida nesta rodada: ela mesma perde o efeito.
        nova.mods = {};
        delete nova.headshotOverride;
        delete nova.pelletsOverride;
      } else if (varianteDe(peca, idsDeArma) === site) {
        obra.relatorio.municaoDeSerie.push({
          arma: site,
          item: daArma.def,
          peca: escolhida,
          nota: 'a variante do cadastro tem efeito; tirá-lo é curadoria, e a regra de defaultAmmo continua valendo',
        });
        continue;
      } else {
        obra.remover(peca, site, fonte, 'ammo');
        const variante = obra.variante(peca, site, daArma.ammo[daArma.def] ?? peca.cost, daArma.def, fonte, { mods: {} });
        if (!variante) continue;
        const gravada = obra.pecasNovas.find((p) => p.id === variante.id)!;
        delete gravada.headshotOverride;
        delete gravada.pelletsOverride;
        final = variante.id;
      }
    }
    resultado[site] = final;
    obra.relatorio.municaoDeSerie.push({ arma: site, item: daArma.def, peca: final });
  }
  return Object.fromEntries(Object.entries(resultado).sort(([a], [b]) => a.localeCompare(b)));
}

/* ========================================================================== *
 * Tudo junto, sem rede
 * ========================================================================== */

export function sincronizar({
  dados,
  armas,
  pecas,
  traducoes = {},
  canosFisicos = {},
}: {
  dados: DadosDoAnalyzer;
  armas: Weapon[];
  pecas: Attachment[];
  traducoes?: Record<string, PecaDeFora>;
  canosFisicos?: CanosFisicos;
}): { arquivo: Omit<ArquivoDeSincronia, 'fonte' | '_leiaMe'>; relatorio: Relatorio } {
  const { pares, siteSemPar, analyzerSemPar } = casarArmas(armas, dados.armas);
  const obra = new Construcao(armas, pecas, pares);
  obra.dados = dados;
  obra.traducoes = traducoes;
  obra.canosFisicos = canosFisicos;
  obra.relatorio.armasSemPar = { site: siteSemPar, analyzer: analyzerSemPar };

  const armasCorrigidas: ArquivoDeSincronia['armas'] = {};
  for (const [site, fora] of pares) {
    const arma = obra.arma(site);
    const doAnalyzer = dados.armas.find((a) => a.id === fora)!;
    const { campos, divergencias, recargaDeTubo } = corrigirArma(arma, doAnalyzer, dados);
    if (recargaDeTubo) obra.relatorio.recargaDeTubo.push(site);
    if (Object.keys(campos).length) armasCorrigidas[site] = { idNoAnalyzer: fora, campos };
    obra.relatorio.armas.push(...divergencias);
  }

  for (const config of configsDeSlot(dados)) sincronizarSlot(config, obra);
  sincronizarCarregadores(obra, dados);
  sincronizarCanos(obra, dados);
  const municaoDeSerie = sincronizarMunicaoDeSerie(obra, dados);

  const custoDoCano: Record<string, number> = {};
  for (const { papel, site, jogo } of obra.relatorio.canos.custoPorPapel) if (site !== jogo) custoDoCano[papel] = jogo;

  /*
    O preço do BattlefieldMeta onde o arquivo do jogo não precifica a peça
    naquela arma (`conferir-battlefieldmeta.ts`): a arma ganha a variante com
    ele. Onde o jogo dá preço, o do jogo já valeu acima e este não entra.
  */
  for (const { arma, peca, custo } of precosDoBattlefieldMeta()) {
    if (!obra.pares.has(arma)) continue;
    const daArma = obra.pecasNovas.find((p) => p.id === peca && p.compat.weapons?.length === 1 && p.compat.weapons[0] === arma);
    if (daArma) {
      daArma.cost = custo;
      continue;
    }
    const base = obra.peca(peca);
    if (!base || base.cost === custo || !cabeNaLista(base, obra.arma(arma))) continue;
    obra.remover(base, arma, 'data/sources/battlefieldmeta-precos.json', base.slot);
    obra.variante(base, arma, custo, 'battlefieldmeta', 'data/sources/battlefieldmeta-precos.json');
  }

  /*
    Slot que o jogo enumera e o cadastro da arma não declarava: a ES 5.7, a
    GGH-22 e a Vz. 61 têm o Retentor de Carregador no jogo, o M44 o Coldre
    Rápido, a M87A1 a alça inclinada — e o montador não mostrava o slot. A
    arma passa a declará-lo; as peças já chegaram a ela pelo slot acima.
  */
  for (const { arma: site, slot } of obra.relatorio.slotsQueAArmaNaoTem) {
    const arma = obra.arma(site);
    const entrada = (armasCorrigidas[site] ??= { idNoAnalyzer: pares.get(site)!, campos: {} });
    const atuais = entrada.campos.slots?.valor ?? arma.slots;
    if (atuais.includes(slot as SlotId)) continue;
    entrada.campos.slots = { valor: [...atuais, slot as SlotId], antes: arma.slots, fonte: `data/attachments.json#${slot}` };
  }

  // Ordem fixa, para o arquivo só mudar quando o conteúdo muda.
  const ordenado = <T>(registro: Record<string, T>) =>
    Object.fromEntries(Object.entries(registro).sort(([a], [b]) => a.localeCompare(b)));
  obra.pecasNovas.sort((a, b) => a.slot.localeCompare(b.slot) || a.id.localeCompare(b.id));

  const r = obra.relatorio;
  for (const p of pecas) {
    const compat = obra.pecas[p.id]?.compat;
    if (!compat?.remover?.length) continue;
    const final = { ...p, compat: aplicarCompat(p.compat, compat) };
    if (!armas.some((w) => w.category !== 'melee' && cabeNaLista(final, w))) {
      r.pecasSemArma.push({ id: p.id, slot: p.slot, originalName: p.originalName });
    }
  }
  const contar = (lado: 'adicionadas' | 'removidas') =>
    Object.values(r.compat).reduce((total, slot) => total + slot[lado].length, 0);
  r.resumo = {
    armasCorrigidas: Object.keys(armasCorrigidas).length,
    camposDeArmaCorrigidos: r.armas.length,
    custosCorrigidos: r.custos.length,
    compatAdicionadas: contar('adicionadas'),
    compatRemovidas: contar('removidas'),
    variantesNovas: r.variantes.length,
    pecasDoAnalyzerSemPar: r.pecasDoAnalyzerSemPar.length,
    pecasCriadas: r.pecasCriadas.length,
    pecasDoSiteSemPar: r.pecasDoSiteSemPar.length,
    pecasSemArma: r.pecasSemArma.length,
    carregadoresAmbiguos: r.carregadores.ambiguos.length,
    canosParaRevisar: r.canos.revisar.length,
  };

  return {
    arquivo: {
      armas: ordenado(armasCorrigidas),
      pecas: ordenado(obra.pecas),
      pecasNovas: obra.pecasNovas,
      custoDoCano,
      municaoDeSerie,
    },
    relatorio: r,
  };
}

/* ========================================================================== *
 * Ler o Analyzer
 * ========================================================================== */

interface Leitura {
  arquivos: Record<string, unknown>;
  fonte: NonNullable<ArquivoDeSincronia['fonte']>;
}

/**
 * O commit de um clone local.
 *
 * `git log` quando há git; senão, `.git/HEAD` lido à mão (o SHA sai, a data
 * não). `ANALYZER_COMMIT` e `ANALYZER_COMMIT_DATE` sobrescrevem os dois.
 */
function commitLocal(dir: string): { commit: string | null; data: string | null } {
  let commit: string | null = null;
  let data: string | null = null;
  try {
    const [sha, quando] = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%H %cI'], { encoding: 'utf8' }).trim().split(' ');
    commit = sha || null;
    data = quando || null;
  } catch {
    const head = join(dir, '.git', 'HEAD');
    if (existsSync(head)) {
      const conteudo = readFileSync(head, 'utf8').trim();
      const ref = /^ref:\s*(.+)$/.exec(conteudo)?.[1];
      if (!ref) commit = conteudo;
      else if (existsSync(join(dir, '.git', ref))) commit = readFileSync(join(dir, '.git', ref), 'utf8').trim();
      else {
        const empacotados = join(dir, '.git', 'packed-refs');
        if (existsSync(empacotados)) {
          commit = readFileSync(empacotados, 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] ?? null;
        }
      }
    }
  }
  return { commit: process.env.ANALYZER_COMMIT ?? commit, data: process.env.ANALYZER_COMMIT_DATE ?? data };
}

/** `extras`: arquivos de `data/` além dos da sincronização — as mecânicas (`gerar-mecanicas.ts`) usam três a mais. */
export async function lerAnalyzer(extras: string[] = []): Promise<Leitura> {
  const nomes = [...ARQUIVOS_DO_ANALYZER, ...extras];
  const { repo, branch = 'main' } = fonteAtiva('numeros_de_simulacao');
  if (!repo) throw new Error('a fonte de numeros_de_simulacao não declara `repo` em data/sources/registry.json');

  const dir = process.env.ANALYZER_DIR;
  if (dir) {
    const arquivos: Record<string, unknown> = {};
    for (const nome of nomes) {
      arquivos[`data/${nome}`] = JSON.parse(readFileSync(join(dir, 'data', nome), 'utf8'));
    }
    const { commit, data } = commitLocal(dir);
    return { arquivos, fonte: { repo, commit, data, versaoDeclarada: null } };
  }

  /*
    O commit primeiro, os arquivos depois, presos a ele: baixar de `main`
    deixaria o SHA gravado descrever outro conteúdo se o Analyzer publicasse
    no meio da leitura.
  */
  const token = process.env.GITHUB_TOKEN;
  const cabecalhos: Record<string, string> = {
    accept: 'application/vnd.github+json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  const head = await fetchJson<{ sha: string; commit: { committer: { date: string } } }>(
    `https://api.github.com/repos/${repo}/commits/${branch}`,
    cabecalhos,
  );
  if (!head?.sha) throw new Error(`não consegui ler o commit de ${repo}@${branch}`);
  const base = `https://raw.githubusercontent.com/${repo}/${head.sha}/data`;
  const arquivos: Record<string, unknown> = {};
  await Promise.all(
    nomes.map(async (nome) => {
      arquivos[`data/${nome}`] = await fetchJson(`${base}/${nome}`);
    }),
  );
  return { arquivos, fonte: { repo, commit: head.sha, data: head.commit.committer.date, versaoDeclarada: null } };
}

export function dadosDe(arquivos: Record<string, unknown>): DadosDoAnalyzer {
  const armas = arquivos['data/weapons.json'] as ArmaDoAnalyzer[];
  /*
    Lista curta não é "nada mudou": é o arquivo que mudou de forma. Seguir
    adiante leria toda arma como sem par e todas as correções sumiriam.
  */
  if (!Array.isArray(armas) || armas.length < 30) {
    throw new Error(`o weapons.json do Analyzer veio com ${Array.isArray(armas) ? armas.length : 0} armas — o arquivo mudou de forma?`);
  }
  const pecas = arquivos['data/attachments.json'] as DadosDoAnalyzer['pecas'];
  if (!pecas?.WEAPON_ATTS || !pecas.WEAPON_MAG) throw new Error('o attachments.json do Analyzer não tem WEAPON_ATTS e WEAPON_MAG');
  return {
    armas,
    pecas,
    municao: arquivos['data/ammo.json'] as DadosDoAnalyzer['municao'],
    zonas: arquivos['data/hit_zones.json'] as DadosDoAnalyzer['zonas'],
  };
}

/* ========================================================================== *
 * A peça nova pelo modelo
 * ========================================================================== */

/** Os campos de efeito que o site modela, e a faixa em que um modificador é crível. */
const CHAVES_DE_EFEITO = new Set([
  'damage', 'range', 'rpm', 'velocity', 'drag', 'magazine', 'reload', 'adsMs', 'swapMs',
  'accuracy', 'control', 'mobility', 'hipfire', 'verticalRecoil', 'horizontalRecoil', 'headshot',
]);

/** O efeito como o modelo o escreveu, só com o que o site sabe ler e em faixa crível. */
export function efeitoValido(bruto: unknown): Attachment['mods'] {
  const mods: Attachment['mods'] = {};
  if (!bruto || typeof bruto !== 'object') return mods;
  for (const [chave, valor] of Object.entries(bruto as Record<string, unknown>)) {
    if (!CHAVES_DE_EFEITO.has(chave) || !valor || typeof valor !== 'object') continue;
    const { add, mult } = valor as { add?: unknown; mult?: unknown };
    const modificador: { add?: number; mult?: number } = {};
    if (typeof mult === 'number' && Number.isFinite(mult) && mult >= 0.5 && mult <= 2 && mult !== 1) modificador.mult = Math.round(mult * 1000) / 1000;
    if (typeof add === 'number' && Number.isFinite(add) && Math.abs(add) <= 30 && add !== 0) modificador.add = Math.round(add);
    if (Object.keys(modificador).length) (mods as Record<string, unknown>)[chave] = modificador;
  }
  return mods;
}

/** A peça do Analyzer como ele a escreve, sem os mapas por arma que só fazem volume. */
function pecaCrua(dados: DadosDoAnalyzer, item: string): Record<string, unknown> | null {
  const todas = [
    ...Object.entries(dados.pecas)
      .filter(([, v]) => Array.isArray(v))
      .flatMap(([, v]) => v as unknown as Record<string, unknown>[]),
    ...(dados.municao.AMMO as unknown as Record<string, unknown>[]),
  ];
  const peca = todas.find((p) => p.id === item);
  if (!peca) return null;
  return Object.fromEntries(Object.entries(peca).filter(([k]) => !/ByWeapon$|^frostyModifiers$|^weaponOverrides$/.test(k)));
}

/**
 * A pergunta ao modelo: as peças novas, cada uma com o que o arquivo do jogo
 * diz dela, e — para calibrar a escala, que é do site e não do jogo — pares de
 * peças que já existem dos dois lados, no mesmo slot: o efeito cru do Analyzer
 * ao lado do `mods` que o site dá.
 */
export function promptDasPecasNovas(
  pendentes: { item: string; slot: string; nome: string; custo: number; armas: string[] }[],
  dados: DadosDoAnalyzer,
  cadastro: Attachment[],
): string {
  const exemplos = (slot: string) => {
    const slotsDoSite = slot === 'rail' ? ['leftRail', 'rightRail'] : [slot];
    return cadastro
      .filter((p) => slotsDoSite.includes(p.slot) && Object.keys(p.mods).length)
      .map((p) => {
        const crua = [
          ...Object.entries(dados.pecas).filter(([, v]) => Array.isArray(v)).flatMap(([, v]) => v as unknown as PecaDoAnalyzer[]),
          ...(dados.municao.AMMO as PecaDoAnalyzer[]),
        ].find((a) => chaveDeNome(a.name) === chaveDeNome(p.originalName));
        return crua ? { p, crua: pecaCrua(dados, crua.id) } : null;
      })
      .filter(Boolean)
      .slice(0, 8)
      .map((e) => `  - "${e!.p.originalName}" → "${e!.p.name}", "${e!.p.description}"; jogo: ${JSON.stringify(e!.crua)}; site: ${JSON.stringify(e!.p.mods)}`)
      .join('\n');
  };

  const blocos = pendentes.map(
    (p) => `### item "${p.item}" — slot ${p.slot}, "${p.nome}", ${p.custo} pts, em ${p.armas.length} arma(s) (${p.armas.slice(0, 6).join(', ')}${p.armas.length > 6 ? ', …' : ''})
No arquivo do jogo: ${JSON.stringify(pecaCrua(dados, p.item))}
Peças do mesmo slot que o site já tem (nome original → nome no site, descrição; efeito no jogo; efeito no site):
${exemplos(p.slot) || '  (nenhuma com efeito modelado)'}`,
  );

  return `Você cadastra acessórios de Battlefield 6 num site brasileiro de montagens. Os acessórios abaixo existem nos arquivos do jogo e ainda não estão no site. Escreva em português do Brasil.

Para cada um:
- "name": o nome como a localização brasileira do jogo chamaria, no estilo dos exemplos. Modelo de mira, sigla e número não se traduzem ("PA-SL 2,50x").
- "description": uma frase curta dizendo o que a peça faz, sem inventar número.
- "mods": o efeito na escala do site, no formato dos exemplos ({"campo": {"mult": n} ou {"add": n}}). Campos válidos: ${[...CHAVES_DE_EFEITO].join(', ')}. Use os pares de exemplo para converter os degraus do jogo ("TierMod", "Mult") na escala do site: peça com o mesmo efeito no jogo ganha o mesmo efeito aqui. Em "verticalRecoil", "horizontalRecoil", "adsMs", "swapMs" e "reload", mult menor que 1 é melhora. Na dúvida, deixe o campo de fora — efeito vazio é melhor que efeito inventado.
- "magnification": só para mira, o número de ampliação.

${blocos.join('\n\n')}

Responda SOMENTE com este JSON, sem cercas de código:

{"pecas":[{"item":"…","name":"…","description":"…","mods":{},"magnification":null}]}`;
}

export function lerTraducoesDaIa(caminho = TRADUCOES_DA_IA): Record<string, PecaDeFora & { modelo?: string; em?: string }> {
  if (!existsSync(caminho)) return {};
  try {
    return JSON.parse(readFileSync(caminho, 'utf8')).pecas ?? {};
  } catch {
    return {};
  }
}

/**
 * Pergunta ao modelo (o Claude primeiro, os gratuitos de reserva — ver
 * `meta/provedores.mjs`) pelas peças que nasceram sem tradução, e devolve só
 * as respostas que passaram na conferência. Sem chave ou sem resposta, nada:
 * a peça segue com o nome do jogo e sem efeito, como antes.
 */
async function traduzirPecasNovas(
  pendentes: Relatorio['pecasCriadas'],
  dados: DadosDoAnalyzer,
  cadastro: Attachment[],
): Promise<Record<string, PecaDeFora & { modelo: string; em: string }>> {
  if (!pendentes.length || !temAlgumaChave()) return {};
  const prompt = promptDasPecasNovas(pendentes, dados, cadastro);
  for await (const candidato of candidatos(modelosDe(process.env.SINCRONIA_MODELS), { busca: false })) {
    try {
      const lida = await perguntarSemBusca(candidato, prompt, { maxOutputTokens: 6000, tentativas: 2 });
      const resposta = extrairJson(lida.texto) as { pecas?: Record<string, unknown>[] } | null;
      if (!Array.isArray(resposta?.pecas)) continue;
      const em = new Date().toISOString().slice(0, 10);
      const traducoes: Record<string, PecaDeFora & { modelo: string; em: string }> = {};
      for (const r of resposta.pecas) {
        const item = String(r.item ?? '');
        if (!pendentes.some((p) => p.item === item)) continue;
        if (typeof r.name !== 'string' || !r.name.trim() || typeof r.description !== 'string' || !r.description.trim()) continue;
        const ampliacao = typeof r.magnification === 'number' && r.magnification > 0 && r.magnification <= 20 ? r.magnification : undefined;
        traducoes[item] = {
          name: r.name.trim(),
          description: r.description.trim(),
          mods: efeitoValido(r.mods),
          ...(ampliacao ? { magnification: ampliacao } : {}),
          modelo: candidato.modelo,
          em,
        };
      }
      if (Object.keys(traducoes).length) {
        log('peças novas traduzidas', { modelo: candidato.modelo, pecas: Object.keys(traducoes) });
        return traducoes;
      }
    } catch (erro) {
      log('tradução das peças novas falhou', { modelo: candidato.modelo, erro: (erro as Error).message });
    }
  }
  log('peças novas', { aviso: 'nenhum modelo respondeu; seguem com o nome do jogo e sem efeito' });
  return {};
}

/* ========================================================================== *
 * Rodar
 * ========================================================================== */

/**
 * A versão do jogo que o Analyzer declara ter lido.
 *
 * Vem de `data/provenance/live-baseline.json`: a mais nova entre as
 * `sourceVersion` das fontes que ele lista, que é a pergunta que a trava faz —
 * o dataset já alcançou o patch? `import-analyzer.ts` chega lá por
 * `ballistics.json#source`, mas desde o esquema 2 desse arquivo `source` é um
 * objeto, não um ponteiro; o arquivo de proveniência é quem responde direto.
 */
export function versaoDeclarada(linhaDeBase: unknown): string | null {
  const fontes = (linhaDeBase as { sources?: { sourceVersion?: unknown }[] } | null)?.sources ?? [];
  const versoes = fontes
    .map((f) => f.sourceVersion)
    .filter((v): v is string => isGameVersion(v))
    .sort(compareVersions);
  return versoes.at(-1) ?? null;
}

/**
 * JSON com lista curta numa linha só.
 *
 * Com a indentação comum, cada degrau de curva de dano vira quatro linhas e
 * cada lista de armas, sessenta — e o diff da rodada que muda um número fica
 * ilegível. Lista sem objeto nem lista dentro cabe numa linha.
 */
export function jsonLegivel(valor: unknown): string {
  return (
    JSON.stringify(valor, null, 2).replace(/\[\s*([^[\]{}]*?)\s*\]/g, (_, dentro: string) =>
      `[${dentro
        .split(/,\s*\n\s*/)
        .map((item) => item.trim())
        .join(', ')}]`,
    ) + '\n'
  );
}

async function main(): Promise<void> {
  const seco = process.argv.includes('--dry-run');
  const forcar = process.argv.includes('--force');

  const { arquivos, fonte } = await lerAnalyzer();
  const version = versaoDeclarada(arquivos['data/provenance/live-baseline.json']);
  fonte.versaoDeclarada = version;

  /*
    A trava do dataset atrasado, a mesma de `import-analyzer.ts`: se o
    Analyzer descreve um patch anterior ao último do catálogo, o arquivo fica
    como está. O que já estava nele continua valendo onde o cadastro não mudou.
  */
  const corrente = listVersions().sort(compareVersions).at(-1) ?? null;
  if (!forcar && corrente && (!version || compareVersions(version, corrente) < 0)) {
    const motivo = `o Analyzer descreve ${version ?? 'versão nenhuma'} e o catálogo está em ${corrente}`;
    log('sincronização com o Analyzer: nada gravado', {
      'o Analyzer descreve': version ?? 'não declara versão',
      'o catálogo está em': corrente,
      'o que fazer': 'esperar o Analyzer alcançar o patch, ou passar --force',
    });
    if (!seco && existsSync(RELATORIO)) {
      const anterior = JSON.parse(readFileSync(RELATORIO, 'utf8')) as Relatorio;
      anterior.ultimaLeitura = { ...fonte, bloqueada: motivo };
      writeFileSync(RELATORIO, jsonLegivel(anterior), 'utf8');
    }
    return;
  }

  const dados = dadosDe(arquivos);
  const traducoes = lerTraducoesDaIa();
  const canosFisicos = seco
    ? (existsSync(CANOS_DO_BATTLEFIELDMETA) ? JSON.parse(readFileSync(CANOS_DO_BATTLEFIELDMETA, 'utf8')).armas ?? {} : {})
    : await lerCanosDoBattlefieldMeta(WEAPONS_SEM_SINCRONIA.filter((w) => w.category !== 'melee').map((w) => w.id));
  let { arquivo, relatorio } = sincronizar({ dados, armas: WEAPONS_SEM_SINCRONIA, pecas: ATTACHMENTS_SEM_SINCRONIA, traducoes, canosFisicos });

  // Peça nova sem tradução: o modelo escreve nome, descrição e efeito uma vez, e a sincronização refaz com eles.
  const semTraducao = relatorio.pecasCriadas.filter((p) => !p.traduzida);
  if (semTraducao.length && !seco) {
    const novas = await traduzirPecasNovas(semTraducao, dados, ATTACHMENTS_SEM_SINCRONIA);
    if (Object.keys(novas).length) {
      const todas = { ...traducoes, ...novas };
      writeFileSync(
        TRADUCOES_DA_IA,
        jsonLegivel({
          _leiaMe:
            'Escrito por `npm run catalog:sincronizar-analyzer`: nome, descrição e efeito que o modelo deu às peças novas do jogo que PECAS_DE_FORA não traduz. Cada peça é perguntada uma vez. Apague a entrada para perguntar de novo; para corrigir, passe a peça para PECAS_DE_FORA.',
          pecas: Object.fromEntries(Object.entries(todas).sort(([a], [b]) => a.localeCompare(b))),
        }),
        'utf8',
      );
      ({ arquivo, relatorio } = sincronizar({ dados, armas: WEAPONS_SEM_SINCRONIA, pecas: ATTACHMENTS_SEM_SINCRONIA, traducoes: todas, canosFisicos }));
    }
  }
  relatorio.fonte = fonte;
  relatorio.ultimaLeitura = fonte;

  const r = relatorio.resumo;
  log('sincronização com o Analyzer', {
    commit: fonte.commit?.slice(0, 7) ?? 'desconhecido',
    'versão declarada': version,
    'armas corrigidas': `${r.armasCorrigidas} (${r.camposDeArmaCorrigidos} campos)`,
    'custos corrigidos': r.custosCorrigidos,
    'compatibilidade': `+${r.compatAdicionadas} / -${r.compatRemovidas}`,
    'variantes novas': r.variantesNovas,
    'peças do Analyzer sem par no site': r.pecasDoAnalyzerSemPar,
    'peças criadas pela sincronização': relatorio.pecasCriadas.map(
      (p) => `${p.id} (${p.armas.length} armas, ${p.custo} pts${p.pelaIa ? ', traduzida pelo modelo' : p.traduzida ? '' : ', sem tradução'})`,
    ),
    'peças do site sem par no Analyzer': r.pecasDoSiteSemPar,
    'carregadores ambíguos': r.carregadoresAmbiguos,
    'armas com cano para revisar': r.canosParaRevisar,
    'armas sem par': relatorio.armasSemPar.site.length ? relatorio.armasSemPar.site : 'nenhuma',
  });
  for (const [slot, { adicionadas, removidas }] of Object.entries(relatorio.compat)) {
    log(`  ${slot}`, `+${adicionadas.length} / -${removidas.length}`);
  }

  if (seco) {
    log('nada foi gravado (--dry-run)');
    return;
  }

  const novo: ArquivoDeSincronia = {
    _leiaMe:
      'Gerado por `npm run catalog:sincronizar-analyzer` a partir do BF6-Weapon-Analyzer. Não edite à mão: corrija o cadastro em weapons.ts ou attachments.ts e rode o script de novo. Relatório em data/validation/analyzer-sync-report.json.',
    fonte,
    ...arquivo,
  };
  const texto = jsonLegivel(novo);
  if (existsSync(ARQUIVO) && readFileSync(ARQUIVO, 'utf8') === texto) {
    log('nada novo', { arquivo: 'src/data/analyzer-sync.json' });
  } else {
    writeFileSync(ARQUIVO, texto, 'utf8');
    log('gravado', { arquivo: 'src/data/analyzer-sync.json' });
  }
  writeFileSync(RELATORIO, jsonLegivel(relatorio), 'utf8');
  log('relatório', { arquivo: 'data/validation/analyzer-sync-report.json' });
}

if (process.argv[1] && process.argv[1].endsWith('sincronizar-analyzer.ts')) await main();
