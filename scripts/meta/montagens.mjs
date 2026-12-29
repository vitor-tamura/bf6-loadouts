/**
 * O material das montagens, baixado pelo próprio script.
 *
 * É o mesmo desenho de `paginas.mjs`, que tirou a busca da leitura do trending:
 * o script abre as páginas, e um modelo gratuito do OpenRouter só lê o que
 * recebeu. A varredura de montagens perguntava a um modelo com busca, lote por
 * lote — onze buscas por dia, que no OpenRouter são cobradas por consulta até
 * em modelo gratuito e que no Gemini dependiam de uma cota que já zerou no meio
 * da varredura.
 *
 * A página que responde "o que se monta nesta arma" tem endereço fixo: o
 * wzstats publica uma por arma, em `/battlefield-6/best-loadouts/<arma>`, e a
 * página de meta do multiplayer aponta para todas. Cada uma traz as montagens
 * por modo — Battle Royale, Ranqueado, mapa grande, mapa pequeno — com a peça
 * de cada slot. Só as duas últimas são do multiplayer; as outras são REDSEC e
 * ficam de fora do recorte, antes de o modelo ver o texto.
 *
 * Nada aqui é garantido: o site muda de layout quando quer. Cada função
 * devolve o que conseguiu, e arma sem material volta para a pergunta com busca.
 */

import { readFileSync } from 'node:fs';
import { attachmentsForWeapon } from '../../src/data/attachments.ts';
import { SLOTS_BY_ID } from '../../src/data/classes.ts';
import { WEAPONS } from '../../src/data/weapons.ts';
import { htmlToText } from '../catalog/lib/http.ts';
import { chave } from './leitura.mjs';

const USER_AGENT =
  'bf6-loadouts-catalog/1.0 (+https://github.com/vitor-tamura/bf6-loadouts) leitura diária das montagens';

/** A página que lista todas as armas do multiplayer, com o link de montagem de cada uma. */
export const PAGINA_DO_META = 'https://wzstats.gg/battlefield-6/multiplayer/meta';
const BASE_DAS_MONTAGENS = 'https://wzstats.gg/battlefield-6/best-loadouts';

/** Quantas páginas abrir ao mesmo tempo. Baixo de propósito: é o site de outra pessoa. */
const EM_PARALELO = 4;

/** Quanto de cada montagem vai para o prompt. Uma montagem são sete slots e o cabeçalho. */
const MAX_POR_MONTAGEM = 700;
const MAX_POR_ARMA = 1600;

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `/battlefield-6/best-loadouts/kord-6p67` → a arma do arsenal, pelo slug.
 *
 * O slug segue o nome — "kord-6p67", "pp-19" —, e por isso a comparação é pela
 * mesma chave sem pontuação que casa nomes no resto da leitura: contra o id e
 * contra o nome.
 */
export function linksDeMontagem(html, armas = WEAPONS) {
  const porChave = new Map();
  for (const arma of armas) {
    porChave.set(chave(arma.id), arma);
    porChave.set(chave(arma.name), arma);
  }

  const links = new Map();
  for (const [, slug] of String(html ?? '').matchAll(/\/battlefield-6\/best-loadouts\/([a-z0-9-]+)/gi)) {
    const arma = porChave.get(chave(slug));
    if (arma && !links.has(arma.id)) links.set(arma.id, `${BASE_DAS_MONTAGENS}/${slug}`);
  }
  return links;
}

/** O endereço que a página teria se seguir o padrão — para arma que a página de meta não listou. */
export const enderecoPresumido = (arma) => `${BASE_DAS_MONTAGENS}/${arma.id}`;

/**
 * Os cabeçalhos de montagem, como o wzstats os escreve:
 * "Best M16A4 Loadout for Battlefield 6 Big Maps in Season 1".
 */
const CABECALHO = /Best .{1,40}? Loadout for Battlefield 6 (.{1,30}?) in Season \d+/gi;

/** O modo do cabeçalho é do multiplayer? Battle Royale e Ranqueado são REDSEC. */
export const ehModoDoMultiplayer = (modo) => !/battle royale|ranked|redsec|resurgence|gauntlet/i.test(modo);

/**
 * As montagens do multiplayer de uma página, em texto.
 *
 * Corta a página nos cabeçalhos de montagem e fica só com os de modo do
 * multiplayer. Página sem cabeçalho nenhum — layout novo, página de erro com
 * status 200 — devolve lista vazia: sem o cabeçalho não há como saber de que
 * modo a montagem é, e montagem de battle royale lida como de multiplayer é
 * exatamente o erro que as travas do meta existem para impedir.
 */
export function recortarMontagens(textoDaPagina) {
  const texto = String(textoDaPagina ?? '').replace(/\s+/g, ' ').trim();
  const cabecalhos = [...texto.matchAll(CABECALHO)];

  return cabecalhos
    .map((achado, i) => {
      const fim = cabecalhos[i + 1]?.index ?? Math.min(texto.length, achado.index + MAX_POR_MONTAGEM);
      return { modo: achado[1].trim(), texto: texto.slice(achado.index, fim).slice(0, MAX_POR_MONTAGEM).trim() };
    })
    .filter(({ modo }) => ehModoDoMultiplayer(modo));
}

/** O slot como a página o escreve → o nosso. */
const SLOT_DA_PAGINA = {
  Barrel: 'barrel',
  Muzzle: 'muzzle',
  Underbarrel: 'underbarrel',
  Magazine: 'magazine',
  Ammunition: 'ammo',
  Ergonomics: 'ergonomics',
  Scope: 'sight',
  'Optic Accessory': 'opticAccessory',
  'Left Accessory': 'leftRail',
  'Right Accessory': 'rightRail',
  'Top Accessory': 'rightRail',
};

const nomesDoJogo = JSON.parse(readFileSync(new URL('../../src/data/nomes-do-jogo.json', import.meta.url), 'utf8'));

/**
 * O nome da peça, do jeito que serve para comparar.
 *
 * A página escreve "HYBRID SUPPRESSOR [S]", "30RND FAST MAG" e `8.37" LONG`; o
 * catálogo, "Hybrid Suppressor (S)" e "30rnd Fast Mag". Sem caixa e sem
 * pontuação são a mesma peça. O ponto entre números fica: `1.00X` e `10.0X`
 * são miras diferentes.
 */
export const chaveDaPeca = (nome) =>
  String(nome ?? '')
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1_$2')
    .replace(/[^a-z0-9_]/g, '');

/** Erros de digitação que a página repete em toda arma. */
const GRAFIAS = [
  [/extented/i, 'extended'],
  [/prisim/i, 'prism'],
  [/reciever/i, 'receiver'],
];

/**
 * A peça do catálogo com aquele nome, naquele slot daquela arma.
 *
 * Devolve a peça ou `null`: em dúvida entre duas, nenhuma serve.
 */
function pecaPorNome(arma, slot, escrito) {
  const nome = GRAFIAS.reduce((texto, [errado, certo]) => texto.replace(errado, certo), String(escrito ?? ''));
  const procurada = chaveDaPeca(nome);
  const porSlot = attachmentsForWeapon(arma);
  const nomes = (peca) => [
    nomesDoJogo.porArma[arma.id]?.[peca.id],
    nomesDoJogo.geral[peca.id],
    peca.originalName,
  ];
  // O nome desta arma manda sobre o geral: o mesmo cano muda de nome entre elas.
  const unica = (pecas) => {
    for (const qual of [0, 1, 2]) {
      const achadas = pecas.filter((peca) => chaveDaPeca(nomes(peca)[qual]) === procurada);
      if (achadas.length === 1) return achadas[0];
    }
    return null;
  };

  const doSlot = porSlot.get(slot) ?? [];
  const exata = unica(doSlot);
  if (exata) return exata;

  // "36 RND" e "20 FAST": o carregador abreviado, que é o comum ou o rápido.
  const abreviado = slot === 'magazine' && nome.match(/^(\d+) ?(RND|FAST)$/i);
  if (abreviado) {
    const rapido = /fast/i.test(abreviado[2]);
    const achadas = doSlot.filter((peca) => {
      const chave = chaveDaPeca(nomes(peca).find(Boolean));
      return chave.startsWith(`${abreviado[1]}rnd`) && /fast/.test(chave) === rapido;
    });
    if (achadas.length === 1) return achadas[0];
  }

  // "BASIC" numa arma de um cano só é aquele cano.
  if (slot === 'barrel' && doSlot.length === 1) return doSlot[0];

  // O laser aparece como "Top", "Left" e até "Underbarrel" conforme a arma;
  // aqui ele mora sempre no mesmo trilho, e o nome basta para achá-lo.
  return unica([...porSlot.values()].flat());
}

/**
 * As montagens do multiplayer, peça por peça, com os ids do nosso catálogo.
 *
 * É a parte que não precisa de modelo nenhum. A página já lista a peça de cada
 * slot pelo nome que o jogo usa, e casar nome com nome é conta exata. Pedir a
 * um modelo que lesse o texto e outro que escolhesse as peças de novo devolvia
 * uma montagem parecida, e não a da página: para a B36A4 a comunidade usa o
 * cano 510mm DMR, e o botão montava o 480mm MG.
 *
 * Montagem com peça que não casou fica com `fora` preenchido. Quem chama decide;
 * aqui ninguém troca uma peça desconhecida pela mais parecida.
 */
export function lerPecas(html, arma) {
  const linhas = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((linha) => linha.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const montagens = [];
  let atual = null;

  for (const [i, linha] of linhas.entries()) {
    const cabecalho = linha.match(/^Best .{1,40}? Loadout for Battlefield 6 (.{1,30}?) in Season \d+$/i);
    if (cabecalho) {
      const mapa = /big/i.test(cabecalho[1]) ? 'grande' : /small/i.test(cabecalho[1]) ? 'pequeno' : null;
      atual = mapa && ehModoDoMultiplayer(cabecalho[1]) ? { mapa, pecas: {}, fora: [] } : null;
      if (atual) montagens.push(atual);
      continue;
    }
    // Depois das montagens vêm a posição da arma e a lista de todas as peças.
    if (/^(Ranking|Stats) of the /i.test(linha)) atual = null;
    // Nome, slot, custo: é o custo em seguida que distingue a peça montada de um título.
    if (!atual || !/^\d+$/.test(linhas[i + 1] ?? '') || !SLOT_DA_PAGINA[linha]) continue;

    const peca = pecaPorNome(arma, SLOT_DA_PAGINA[linha], linhas[i - 1]);
    if (peca) atual.pecas[peca.slot] = peca.id;
    else atual.fora.push(`${linhas[i - 1]} (${SLOTS_BY_ID.get(SLOT_DA_PAGINA[linha]).name})`);
  }

  return montagens.filter((montagem) => Object.keys(montagem.pecas).length > 0);
}

async function baixar(url) {
  const resposta = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!resposta.ok) throw new Error(`${resposta.status} ${resposta.statusText}`);
  return resposta.text();
}

/**
 * As montagens do multiplayer de cada arma pedida, por id.
 *
 * Arma cuja página não abriu, ou abriu sem montagem do multiplayer, fica fora
 * do mapa — e quem chama a manda para a pergunta com busca.
 */
export async function lerMontagens(armas, { hoje }) {
  let links = new Map();
  try {
    links = linksDeMontagem(await baixar(PAGINA_DO_META));
  } catch (erro) {
    console.warn(`[builds] página de meta fora — ${erro.message}; vale o endereço presumido.`);
  }

  const material = new Map();
  for (let i = 0; i < armas.length; i += EM_PARALELO) {
    await Promise.all(
      armas.slice(i, i + EM_PARALELO).map(async (arma) => {
        const url = links.get(arma.id) ?? enderecoPresumido(arma);
        try {
          const html = await baixar(url);
          const montagens = recortarMontagens(htmlToText(html));
          if (!montagens.length) throw new Error('nenhuma montagem do multiplayer na página');
          const texto = montagens.map((m) => m.texto).join('\n').slice(0, MAX_POR_ARMA);
          material.set(arma.id, { url, name: `wzstats.gg — montagens da ${arma.name}`, date: hoje, texto, pecas: lerPecas(html, arma) });
        } catch (erro) {
          console.warn(`[builds] sem material para ${arma.name} — ${url}: ${erro.message}`);
        }
      }),
    );
    // Um respiro entre as levas, para não martelar o site.
    if (i + EM_PARALELO < armas.length) await esperar(400);
  }

  return material;
}

/** De quantos em quantos dias a montagem tirada de texto é refeita. */
const VALIDADE_DO_TEXTO = 14;

/**
 * As armas que têm leitura em texto e nenhuma página com as peças.
 *
 * É a arma recém-lançada: a comunidade já escreve sobre ela e a página de
 * montagem ainda não saiu. A que já foi tirada do texto só volta à lista depois
 * de duas semanas — o texto muda de palavras a cada leitura, e refazer sempre
 * trocaria a montagem do botão sem a comunidade ter mudado de ideia.
 */
export function armasSoComTexto(armas, builds, montagens, hoje) {
  const dias = (de) => (Date.parse(hoje) - Date.parse(de)) / 86_400_000;
  return armas.flatMap((arma) => {
    const atual = montagens[arma.id];
    if (atual && !(atual.doTexto && dias(atual.lidaEm) >= VALIDADE_DO_TEXTO)) return [];
    const leitura = builds.find((item) => item.weapon === arma.id);
    return leitura?.source ? [{ arma, leitura }] : [];
  });
}

/**
 * Pede ao modelo que troque o texto pelos nomes do catálogo — e só isso.
 *
 * As peças vão da mais usada nas outras armas para a menos: quando o texto diz
 * só "mira de 1,75x" e há três, a primeira da lista é a que a comunidade monta.
 */
export function promptDoTexto(arma, texto, montagens = {}) {
  const uso = new Map();
  for (const { opcoes } of Object.values(montagens)) {
    for (const id of opcoes.flatMap((opcao) => Object.values(opcao.pecas))) uso.set(id, (uso.get(id) ?? 0) + 1);
  }
  const cardapio = [...attachmentsForWeapon(arma)].map(([slot, pecas]) => {
    const porUso = [...pecas].sort((a, b) => (uso.get(b.id) ?? 0) - (uso.get(a.id) ?? 0));
    const nomes = porUso.map((peca) => nomesDoJogo.porArma[arma.id]?.[peca.id] ?? nomesDoJogo.geral[peca.id] ?? peca.originalName);
    return `- ${slot} (${SLOTS_BY_ID.get(slot).name}): ${[...new Set(nomes)].join(' | ')}`;
  });

  return `Abaixo está o que a comunidade de Battlefield 6 escreve sobre a montagem da ${arma.name}. Troque cada peça citada pelo nome dela no catálogo.

## Texto
"""
${texto}
"""

## Catálogo, no formato "slot (nome): peças"
${cardapio.join('\n')}

## Regras
- Se o texto traz mais de uma montagem, use a primeira, que é a principal.
- Só entra peça que o texto cita. Slot de que ele não fala fica fora: não complete a montagem por conta própria.
- Uma peça por slot, com o nome copiado exatamente do catálogo.
- Se o texto cita só o tipo ("mira de 1,75x") e o catálogo tem várias iguais, escolha a primeira da lista.

Responda SOMENTE com este JSON, sem cercas de código:

{"pecas":{"slot":"NOME DO CATÁLOGO"}}`;
}

/** Menos que isto não é uma montagem: é uma peça solta citada de passagem. */
const MINIMO_DO_TEXTO = 3;

/** A resposta conferida contra o catálogo; `null` quando sobra pouco para chamar de montagem. */
export function pecasDoTexto(arma, escolhas) {
  const pecas = {};
  for (const [slot, nome] of Object.entries(escolhas ?? {})) {
    const peca = arma.slots.includes(slot) && typeof nome === 'string' ? pecaPorNome(arma, slot, nome) : null;
    if (peca) pecas[peca.slot] = peca.id;
  }
  return Object.keys(pecas).length >= MINIMO_DO_TEXTO ? pecas : null;
}

/**
 * As montagens da rodada por cima das anteriores.
 *
 * Arma cuja página não abriu hoje fica com a de ontem. `lidaEm` só anda quando a
 * montagem muda, para o arquivo não ganhar 69 linhas de diferença por dia.
 */
export function juntarMontagens(anteriores, material) {
  const juntas = { ...anteriores };
  for (const [id, { url, name, date, pecas }] of material) {
    if (!pecas?.length) continue;
    const nova = { url, nome: name, opcoes: pecas };
    const { lidaEm, ...velha } = juntas[id] ?? {};
    for (const { mapa, fora } of pecas) {
      if (fora.length) console.warn(`[builds] ${id} (${mapa}): fora do catálogo — ${fora.join(', ')}`);
    }
    juntas[id] = JSON.stringify(velha) === JSON.stringify(nova) ? { ...nova, lidaEm } : { ...nova, lidaEm: date };
  }
  return Object.fromEntries(Object.entries(juntas).sort(([a], [b]) => a.localeCompare(b)));
}
