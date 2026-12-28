/**
 * O comportamento da arma, com os números dos arquivos do jogo.
 *
 * `stats.ts` resume a arma em barras de 0 a 100 e em porcentagens. Este arquivo
 * responde à pergunta seguinte — o que a mira faz a cada tiro, onde a bala pode
 * cair, quanto cada peça muda de verdade — e para isso usa o que o jogo guarda:
 * recuo em graus, cone de dispersão, tabelas de tempo por degrau.
 *
 * Os dados de cada arma ficam em `src/data/mecanicas/<id>.json`, escritos por
 * `npm run catalog:mecanicas`. As tabelas vêm do jogo; as equações de recuperação
 * entre um tiro e outro são modelo (o jogo não as publica), e a tela avisa.
 *
 * Sem dependência de React nem do cadastro: roda no build, no navegador e nos
 * testes.
 */

import type { SlotId } from '@/data/types';

/* ========================================================================== *
 * Os dados
 * ========================================================================== */

export interface PontoDeDano {
  /** Distância em metros. */
  r: number;
  d: number;
}

export interface GrupoDeRecuo {
  /** Graus a partir da vertical; positivo é para a direita. */
  direcao: number;
  /** Graus por tiro, antes dos acessórios. */
  forca: number;
  /** A direção sorteada a cada tiro, em ± graus. */
  variacao: number;
  /** Quanto a força muda por degrau de acessório (0,94 = −6%). */
  forcaPorDegrau: number;
  variacaoPorDegrau: number;
  duracao: number;
  fator: number;
  expTempo: number;
  expRecuo: number;
}

export interface GrupoDeDispersao {
  porTiro: number;
  coefAtirando: number;
  expAtirando: number;
  fixoAtirando: number;
  coefParado: number;
  expParado: number;
  fixoParado: number;
  distribuicao: number;
}

export type ModoDeTiro = 'auto' | 'rajada' | 'semi' | 'ferrolho' | 'bombeamento';

/**
 * O que uma peça muda, em degraus das tabelas do jogo ou em multiplicadores.
 *
 * Em todo degrau, **positivo é melhor** para o jogador. Campo ausente é "não
 * mexe". Multiplicador é escrito como o jogo o aplica.
 */
export interface Efeito {
  recuoMira?: number;
  recuoQuadril?: number;
  variacaoMira?: number;
  variacaoQuadril?: number;
  duracao?: number;
  duracaoSoma?: number;
  retornoMira?: number;
  retornoQuadril?: number;
  fatorRetorno?: number;
  expTempoRetorno?: number;
  tempoMira?: number;
  movimentoMira?: number;
  corrida?: number;
  saque?: number;
  dispersaoMovendo?: number;
  dispersaoQuadril?: number;
  porTiroMira?: number;
  porTiroQuadril?: number;
  coefMira?: number;
  fixoMira?: number;
  fixoParadoMira?: number;
  coefQuadril?: number;
  fixoQuadril?: number;
  fixoParadoQuadril?: number;
  dispersaoMiraTroca?: Partial<GrupoDeDispersao>;
  dispersaoQuadrilTroca?: Partial<GrupoDeDispersao>;
  balanco?: number;
  velocidade?: number;
  velocidadeFixa?: number;
  minimapa?: number;
  mundo?: number;
  regeneracao?: number;
  cabeca?: number;
  membros?: number;
  atravessa?: number;
  arrasto?: number;
  bagos?: number;
  dano?: PontoDeDano[];
  recarga?: number;
  recargaFixa?: number;
  pente?: number;
  modo?: 'auto' | 'rajada';
  rpmDoModo?: number;
  tirosPorRajada?: number;
  rajadasPorMinuto?: number;
  laserVisivel?: boolean;
  /** Vantagens de sim ou não: `correrAtirando`, `lanterna`… */
  extras?: string[];
  /** O que muda com o bipé apoiado. */
  apoiado?: { recuo: number; dispersaoQuadril: number; dispersaoMira: number };
  /** Só encaixa junto de uma destas; cada lista é uma exigência, e basta uma peça dela. */
  exige?: string[][];
  /** O efeito que a peça tem no jogo e que contraria a descrição dela. */
  defeito?: string;
}

export interface MecanicaDaArma {
  id: string;
  versao: string | null;
  /** Slots que dividem um encaixe só: ocupar um esvazia os outros. */
  disputam: SlotId[];
  dano: PontoDeDano[];
  bagos: number;
  aberturaDosBagos: number | null;
  rpm: number;
  modo: ModoDeTiro;
  tirosPorRajada: number | null;
  rajadasPorMinuto: number | null;
  velocidade: number;
  arrasto: number;
  cabeca: number;
  membros: number;
  atravessa: number | null;
  regeneracao: number;
  minimapa: number;
  mundo: number;
  recarga: number | null;
  recargaVazia: number | null;
  /** Escopeta de tubo: `recarga` é o tempo de um cartucho. */
  recargaPorCartucho: boolean;
  recuo: { mira: GrupoDeRecuo; quadril: GrupoDeRecuo };
  dispersao: { mira: GrupoDeDispersao; quadril: GrupoDeDispersao };
  /** [mínimo, máximo] do cone, em graus. */
  cone: { mira: [number, number]; miraMovendo: [number, number]; quadril: [number, number]; quadrilMovendo: [number, number] };
  /** Posição da arma em cada tabela do jogo. */
  base: { tempoMira: number; movimentoMira: number; corrida: number; saque: number; movendo: number; quadril: number; pistola: boolean };
  /** Peso extra da mira nos fuzis de precisão. */
  balanco: number;
  /** A peça do site que é o carregador de fábrica. */
  idDoPenteDeFabrica: string | null;
  /** O que o carregador de fábrica já faz, quando nenhum foi escolhido. */
  penteDeFabrica: Efeito;
  /** Peça do site → efeito dela nesta arma. */
  pecas: Record<string, Efeito>;
}

/** As tabelas comuns a todas as armas (`_tabelas.json`). */
export interface Tabelas {
  tempoMira: number[];
  movimentoMira: number[];
  corrida: number[];
  saque: number[];
  guardar: number[];
  saquePistola: number[];
  guardarPistola: number[];
  movendo: number[];
  quadril: [number, number][];
}

/* ========================================================================== *
 * A arma montada
 * ========================================================================== */

export interface ArmaMontada {
  id: string;
  dano: PontoDeDano[];
  bagos: number;
  aberturaDosBagos: number;
  rpm: number;
  modo: ModoDeTiro;
  tirosPorRajada: number;
  rajadasPorMinuto: number;
  velocidade: number;
  arrasto: number;
  cabeca: number;
  membros: number;
  atravessa: number | null;
  regeneracao: number;
  minimapa: number;
  mundo: number;
  pente: number;
  recarga: number | null;
  recargaVazia: number | null;
  tempoMira: number;
  movimentoMira: number;
  corrida: number;
  saque: number;
  guardar: number;
  balanco: number;
  recuo: { mira: GrupoDeRecuo; quadril: GrupoDeRecuo };
  dispersao: { mira: GrupoDeDispersao; quadril: GrupoDeDispersao };
  cone: MecanicaDaArma['cone'];
  laserVisivel: boolean;
  extras: string[];
  temApoio: boolean;
  apoiada: boolean;
}

const limitar = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const daTabela = (tabela: number[], i: number) => tabela[limitar(i, 0, tabela.length - 1)];

export function montar(
  arma: MecanicaDaArma,
  tabelas: Tabelas,
  ids: (string | null | undefined)[],
  { apoiada = false }: { apoiada?: boolean } = {},
): ArmaMontada {
  const pecas = ids.flatMap((id) => (id && arma.pecas[id] ? [arma.pecas[id]] : []));
  if (!pecas.some((p) => p.pente !== undefined)) pecas.push(arma.penteDeFabrica);
  // O carregador por último: o de tiro único da ELR-40 dispara outra bala, e ela vence a munição.
  pecas.sort((a, b) => Number(a.pente !== undefined) - Number(b.pente !== undefined));

  type Numerico = { [K in keyof Efeito]-?: Efeito[K] extends number | undefined ? K : never }[keyof Efeito];
  const soma = (k: Numerico) => pecas.reduce((t, p) => t + (p[k] ?? 0), 0);
  const produto = (k: Numerico) => pecas.reduce((t, p) => t * (p[k] ?? 1), 1);
  const ultimo = <K extends keyof Efeito>(k: K): Efeito[K] => pecas.findLast((p) => p[k] !== undefined)?.[k];

  const apoio = pecas.find((p) => p.apoiado)?.apoiado;
  const comApoio = apoiada && apoio ? apoio : null;

  const recuo = (grupo: GrupoDeRecuo, degraus: number, variacao: number, retorno: number): GrupoDeRecuo => ({
    ...grupo,
    forca: grupo.forca * grupo.forcaPorDegrau ** (degraus + (comApoio?.recuo ?? 0)),
    variacao: grupo.variacao * grupo.variacaoPorDegrau ** variacao,
    duracao: Math.max(0, (ultimo('duracao') ?? grupo.duracao) + soma('duracaoSoma')) || 0.025,
    fator: (ultimo('fatorRetorno') ?? grupo.fator) * retorno,
    expTempo: ultimo('expTempoRetorno') ?? grupo.expTempo,
  });

  const k = comApoio?.dispersaoMira ?? 1;
  const mira: GrupoDeDispersao = { ...arma.dispersao.mira, ...ultimo('dispersaoMiraTroca') };
  mira.porTiro *= produto('porTiroMira') * k;
  mira.coefAtirando *= produto('coefMira') * k ** -1.5;
  mira.fixoAtirando *= produto('fixoMira') * k;
  mira.fixoParado *= produto('fixoParadoMira') * k;
  const quadril: GrupoDeDispersao = { ...arma.dispersao.quadril, ...ultimo('dispersaoQuadrilTroca') };
  quadril.porTiro *= produto('porTiroQuadril');
  quadril.coefAtirando *= produto('coefQuadril');
  quadril.fixoAtirando *= produto('fixoQuadril');
  quadril.fixoParado *= produto('fixoParadoQuadril');

  const linhaDoQuadril =
    tabelas.quadril[limitar(arma.base.quadril + soma('dispersaoQuadril') + (comApoio?.dispersaoQuadril ?? 0), 0, tabelas.quadril.length - 1)];
  const movendo = soma('dispersaoMovendo');

  const modo = ultimo('modo') ?? arma.modo;
  const rajada = modo === 'rajada';
  const recarga = produto('recarga');
  const recargaFixa = ultimo('recargaFixa');
  const { pistola } = arma.base;
  const indiceDoSaque = arma.base.saque + soma('saque');

  return {
    id: arma.id,
    dano: ultimo('dano') ?? arma.dano,
    bagos: ultimo('bagos') ?? arma.bagos,
    aberturaDosBagos: arma.aberturaDosBagos ?? 0,
    rpm: ultimo('rpmDoModo') ?? arma.rpm,
    modo,
    tirosPorRajada: rajada ? (ultimo('tirosPorRajada') ?? arma.tirosPorRajada ?? 1) : modo === 'bombeamento' ? (arma.tirosPorRajada ?? 1) : 1,
    rajadasPorMinuto: rajada || modo === 'bombeamento' ? (ultimo('rajadasPorMinuto') ?? arma.rajadasPorMinuto ?? 0) : 0,
    velocidade: (ultimo('velocidadeFixa') ?? arma.velocidade) * produto('velocidade'),
    arrasto: ultimo('arrasto') ?? arma.arrasto,
    cabeca: ultimo('cabeca') ?? arma.cabeca,
    membros: ultimo('membros') ?? arma.membros,
    atravessa: ultimo('atravessa') ?? arma.atravessa,
    regeneracao: arma.regeneracao + soma('regeneracao'),
    minimapa: arma.minimapa * produto('minimapa'),
    mundo: arma.mundo * produto('mundo'),
    pente: ultimo('pente') ?? 1,
    recarga: recargaFixa ? recargaFixa / recarga : arma.recarga ? arma.recarga / recarga : null,
    // Carregador com animação própria: o jogo não diz a recarga dele com a arma vazia.
    recargaVazia: recargaFixa || !arma.recargaVazia ? null : arma.recargaVazia / recarga,
    tempoMira: daTabela(tabelas.tempoMira, arma.base.tempoMira + soma('tempoMira')),
    movimentoMira: daTabela(tabelas.movimentoMira, arma.base.movimentoMira + soma('movimentoMira')),
    corrida: daTabela(tabelas.corrida, arma.base.corrida + soma('corrida')),
    saque: daTabela(pistola ? tabelas.saquePistola : tabelas.saque, indiceDoSaque),
    guardar: daTabela(pistola ? tabelas.guardarPistola : tabelas.guardar, indiceDoSaque),
    balanco: arma.balanco * produto('balanco'),
    recuo: {
      mira: recuo(arma.recuo.mira, soma('recuoMira'), soma('variacaoMira'), produto('retornoMira')),
      quadril: recuo(arma.recuo.quadril, soma('recuoQuadril'), soma('variacaoQuadril'), produto('retornoQuadril')),
    },
    dispersao: { mira, quadril },
    cone: {
      mira: arma.cone.mira,
      miraMovendo:
        movendo && arma.base.movendo >= 0
          ? [daTabela(tabelas.movendo, arma.base.movendo + movendo), arma.cone.miraMovendo[1]]
          : arma.cone.miraMovendo,
      quadril: [linhaDoQuadril[0], arma.cone.quadril[1]],
      quadrilMovendo: [linhaDoQuadril[1], arma.cone.quadrilMovendo[1]],
    },
    laserVisivel: pecas.some((p) => p.laserVisivel),
    extras: [...new Set(pecas.flatMap((p) => p.extras ?? []))],
    temApoio: Boolean(apoio),
    apoiada: Boolean(comApoio),
  };
}

type Montagem = Partial<Record<SlotId, string>>;

/**
 * As exigências da peça que a montagem ainda não atende.
 *
 * Carregador não escolhido é o de fábrica, que a arma traz de qualquer jeito —
 * o montador deixa o slot vazio até alguém trocar.
 */
export function faltaPara(arma: MecanicaDaArma, id: string, montagem: Montagem): string[][] {
  const montadas = [...Object.values(montagem), ...(montagem.magazine ? [] : [arma.idDoPenteDeFabrica])];
  return (arma.pecas[id]?.exige ?? []).filter((alternativas) => !alternativas.some((a) => montadas.includes(a)));
}

/** Troca uma peça e tira o que ela deixou sem encaixe. */
export function encaixar(arma: MecanicaDaArma, montagem: Montagem, slot: SlotId, id: string | null): { montagem: Montagem; sairam: string[] } {
  const nova: Montagem = { ...montagem };
  const sairam: string[] = [];
  if (id) nova[slot] = id;
  else delete nova[slot];
  if (id && arma.disputam.includes(slot)) {
    for (const outro of arma.disputam) {
      if (outro === slot || !nova[outro]) continue;
      sairam.push(nova[outro]);
      delete nova[outro];
    }
  }
  // Tirar uma peça pode deixar outra sem par; repete até assentar.
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const [s, outra] of Object.entries(nova) as [SlotId, string][]) {
      if (outra === id || !faltaPara(arma, outra, nova).length) continue;
      sairam.push(outra);
      delete nova[s];
      mudou = true;
    }
  }
  return { montagem: nova, sairam };
}

/**
 * A montagem sem as peças que o jogo não deixaria juntas.
 *
 * Para o que não nasceu de um clique: link compartilhado, loadout salvo e
 * sugestão pronta. Sai sempre a peça que depende, nunca a exigida; no trilho
 * disputado, fica a primeira.
 */
export function soltarIncompativeis(arma: MecanicaDaArma, montagem: Montagem): { montagem: Montagem; sairam: string[] } {
  const nova: Montagem = { ...montagem };
  const sairam: string[] = [];
  const tirar = (slot: SlotId) => {
    sairam.push(nova[slot]!);
    delete nova[slot];
  };
  arma.disputam.filter((s) => nova[s]).slice(1).forEach(tirar);
  for (let mudou = true; mudou; ) {
    const solta = (Object.entries(nova) as [SlotId, string][]).find(([, id]) => faltaPara(arma, id, nova).length);
    mudou = Boolean(solta);
    if (solta) tirar(solta[0]);
  }
  return { montagem: nova, sairam };
}

/* ========================================================================== *
 * Dano
 * ========================================================================== */

export const VIDA = 100;
const FOLGA = 1e-6;

/** Dano de um projétil: degrau onde a distância se repete, rampa onde não. */
export function danoDoProjetil(dano: PontoDeDano[], distancia: number): number {
  if (distancia <= dano[0].r) return dano[0].d;
  for (let i = 1; i < dano.length; i++) {
    const antes = dano[i - 1];
    const ponto = dano[i];
    if (distancia > ponto.r) continue;
    if (ponto.r === antes.r) return antes.d;
    return antes.d + (ponto.d - antes.d) * ((distancia - antes.r) / (ponto.r - antes.r));
  }
  return dano[dano.length - 1].d;
}

/** Dano do tiro inteiro — nas escopetas, com todos os bagos acertando. */
export const danoDoTiro = (a: Pick<ArmaMontada, 'dano' | 'bagos'>, distancia: number) => danoDoProjetil(a.dano, distancia) * a.bagos;

export const tirosParaMatar = (dano: number) => Math.max(1, Math.ceil(VIDA / dano - FOLGA));

/** Segundos até o tiro seguinte ao de número `tiro` (a contar de 1). */
export function intervaloDepoisDe(a: ArmaMontada, tiro: number): number {
  const normal = 60 / a.rpm;
  if (a.tirosPorRajada <= 1 || a.rajadasPorMinuto <= 0) return normal;
  if ((tiro - 1) % a.tirosPorRajada < a.tirosPorRajada - 1) return normal;
  return Math.max(normal, 60 / a.rajadasPorMinuto - (a.tirosPorRajada - 1) * normal);
}

/** Do primeiro ao último tiro necessário, em milissegundos. */
export function tempoParaMatar(a: ArmaMontada, tiros: number): number {
  let total = 0;
  for (let i = 1; i < tiros; i++) total += intervaloDepoisDe(a, i);
  return total * 1000;
}

export interface Faixa {
  de: number;
  /** `null` é "em diante". */
  ate: number | null;
  danoDe: number;
  danoAte: number;
  tiros: number;
  ttk: number;
  /** Quantos tiros na cabeça poupam um tiro; `null` quando nem todos poupam. */
  cabecasParaPoupar: number | null;
  /** Quantos tiros em braço, perna ou barriga custam um a mais. */
  membrosQueCustam: number | null;
}

/** As faixas de distância em que o número de tiros não muda. */
export function faixas(a: ArmaMontada, maximo = 200): Faixa[] {
  const lista: Faixa[] = [];
  let atual: Faixa | null = null;
  for (let m = 0; m <= maximo; m++) {
    const dano = danoDoTiro(a, m === 0 ? 0 : m);
    const tiros = tirosParaMatar(dano);
    if (atual && atual.tiros === tiros) {
      atual.danoAte = dano;
      continue;
    }
    // A distância do degrau ainda é da faixa de trás; a nova começa logo depois.
    if (atual) atual.ate = m - 1;
    const poupar: number | undefined = Array.from({ length: tiros }, (_, i) => i + 1).find(
      (n) => n * dano * a.cabeca + (tiros - 1 - n) * dano >= VIDA - FOLGA && n <= tiros - 1,
    );
    const custar: number | undefined = Array.from({ length: tiros }, (_, i) => i + 1).find(
      (n) => n * dano * a.membros + (tiros - n) * dano < VIDA - FOLGA,
    );
    atual = {
      de: m === 0 ? 0 : m - 1,
      ate: null,
      danoDe: dano,
      danoAte: dano,
      tiros,
      ttk: tempoParaMatar(a, tiros),
      cabecasParaPoupar: poupar ?? null,
      membrosQueCustam: custar ?? null,
    };
    lista.push(atual);
  }
  return lista;
}

/** Tempo de voo em segundos, com o arrasto do jogo. */
export const tempoDeVoo = (a: Pick<ArmaMontada, 'velocidade' | 'arrasto'>, metros: number) =>
  a.arrasto > 0 ? Math.expm1(a.arrasto * metros) / (a.arrasto * a.velocidade) : metros / a.velocidade;

/** Quanto a bala cai até lá, em centímetros, sem regulagem de mira. */
export const quedaEmCm = (a: Pick<ArmaMontada, 'velocidade' | 'arrasto'>, metros: number) => 0.5 * 9.81 * tempoDeVoo(a, metros) ** 2 * 100;

/* ========================================================================== *
 * Recuo e dispersão, tiro a tiro
 * ========================================================================== */

export type Postura = 'mira' | 'quadril';

export interface Ponto {
  x: number;
  y: number;
}

/** Centímetros no alvo para um ângulo em graus. */
export const emCm = (graus: number, metros: number) => Math.tan((graus * Math.PI) / 180) * metros * 100;

/**
 * Escala da recuperação do recuo.
 *
 * O fator do jogo devolve a mira mais rápido do que se vê nas gravações; 0,865
 * é o ajuste medido em marcas de bala de quatro armas.
 */
const ESCALA_DA_RECUPERACAO = 0.865;
const PASSO = 0.001;

/** Sorteio com semente, para o mesmo desenho sair sempre igual. */
export function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pesoDaRecuperacao = (fator: number, expoente: number, t: number, passo: number) =>
  (fator * ((t + passo) ** (expoente + 1) - t ** (expoente + 1))) / (expoente + 1);

function recuperar(valor: number, expoente: number, peso: number): number {
  const m = Math.abs(valor);
  if (m === 0) return 0;
  const resta = expoente === 1 ? m * Math.exp(-peso) : m - m ** expoente * peso;
  return Math.sign(valor) * Math.max(0, resta);
}

/**
 * Onde a mira está no instante de cada tiro, em graus.
 *
 * Cada tiro empurra a mira durante `duracao`, e ela volta ao mesmo tempo, mais
 * depressa quanto mais tempo passa desde o último tiro. `controle` é a parte do
 * empurrão médio que o jogador desconta puxando a mira (0 a 1): o que ele não
 * consegue descontar é o sorteio da direção.
 */
export function caminhoDaMira(
  a: ArmaMontada,
  postura: Postura,
  tiros: number,
  { controle = 0, rng }: { controle?: number; rng?: () => number } = {},
): Ponto[] {
  const g = a.recuo[postura];
  const fator = g.fator * ESCALA_DA_RECUPERACAO;
  const direcao = (g.direcao * Math.PI) / 180;
  const abertura = (g.variacao * Math.PI) / 180;
  // Sem sorteio, o empurrão é o médio: a parte que os lados não anulam.
  const media = abertura > 0 ? Math.sin(abertura) / abertura : 1;
  const pontos: Ponto[] = [{ x: 0, y: 0 }];
  const pendentes: { fim: number; vx: number; vy: number }[] = [];
  let x = 0;
  let y = 0;
  let agora = 0;

  for (let i = 1; i < tiros; i++) {
    const angulo = rng ? direcao + (rng() * 2 - 1) * abertura : direcao;
    const forca = rng ? g.forca : g.forca * media;
    const dx = Math.sin(angulo) * forca - Math.sin(direcao) * g.forca * media * controle;
    const dy = Math.cos(angulo) * forca - Math.cos(direcao) * g.forca * media * controle;
    pendentes.push({ fim: agora + g.duracao, vx: dx / g.duracao, vy: dy / g.duracao });

    const fim = agora + intervaloDepoisDe(a, i);
    let desde = 0;
    while (agora < fim - 1e-12) {
      while (pendentes.length && pendentes[0].fim <= agora + 1e-12) pendentes.shift();
      const empurrando = pendentes.length > 0;
      // Sem empurrão e com expoente 1 a conta fecha de uma vez; senão, passo curto.
      const passo = empurrando
        ? Math.min(PASSO, fim - agora, pendentes[0].fim - agora)
        : g.expRecuo === 1
          ? fim - agora
          : Math.min(PASSO, fim - agora);
      let vx = 0;
      let vy = 0;
      for (const p of pendentes) {
        vx += p.vx;
        vy += p.vy;
      }
      const peso = pesoDaRecuperacao(fator, g.expTempo, desde, passo);
      x = recuperar(x + (vx * passo) / 2, g.expRecuo, peso) + (vx * passo) / 2;
      y = recuperar(y + (vy * passo) / 2, g.expRecuo, peso) + (vy * passo) / 2;
      agora += passo;
      desde += passo;
    }
    agora = fim;
    pontos.push({ x, y });
  }
  return pontos;
}

/** Quantos milissegundos a mira leva para voltar `parte` do caminho depois de soltar o gatilho. */
export function tempoDeRetorno(a: ArmaMontada, postura: Postura, deslocamento: number, parte = 0.9): number {
  const g = a.recuo[postura];
  const alvo = deslocamento * (1 - parte);
  let y = deslocamento;
  let t = 0;
  while (y > alvo && t < 3) {
    y = recuperar(y, g.expRecuo, pesoDaRecuperacao(g.fator * ESCALA_DA_RECUPERACAO, g.expTempo, t, PASSO));
    t += PASSO;
  }
  return t * 1000;
}

/** O raio do cone no instante de cada tiro, em graus. */
export function coneDeCadaTiro(a: ArmaMontada, postura: Postura, movendo: boolean, tiros: number): number[] {
  const [minimo, maximo] = a.cone[postura === 'mira' ? (movendo ? 'miraMovendo' : 'mira') : movendo ? 'quadrilMovendo' : 'quadril'];
  const g = a.dispersao[postura];
  const fechar = (raio: number, segundos: number, coef: number, exp: number, fixo: number) => {
    for (let resta = segundos; resta > 1e-12; resta -= PASSO) {
      const passo = Math.min(PASSO, resta);
      const sobra = Math.max(raio - minimo, 0);
      raio = limitar(raio - passo * (coef * sobra ** exp + fixo), minimo, maximo);
    }
    return raio;
  };
  const lista: number[] = [];
  let raio = minimo;
  for (let i = 1; i <= tiros; i++) {
    lista.push(raio);
    if (g.porTiro === 0) continue;
    raio = limitar(raio + g.porTiro, minimo, maximo);
    const intervalo = intervaloDepoisDe(a, i);
    const atirando = Math.min(60 / a.rpm, intervalo);
    raio = fechar(raio, atirando, g.coefAtirando, g.expAtirando, g.fixoAtirando);
    if (intervalo > atirando) raio = fechar(raio, intervalo - atirando, g.coefParado, g.expParado, g.fixoParado);
  }
  return lista;
}

/* ========================================================================== *
 * Alvo de treino
 * ========================================================================== */

export type Parte = 'cabeca' | 'tronco' | 'membros' | 'fora';

/** O soldado do alvo, em centímetros, com o peito na origem e `y` para cima. */
export const ALVO = {
  cabeca: { y: 42, raio: 14 },
  tronco: { meiaLargura: 22, de: -14, ate: 27 },
  barriga: { meiaLargura: 19, de: -42, ate: -14 },
  bracos: { de: 22, ate: 34, baixo: -36, cima: 24 },
  pernas: { meiaLargura: 20, vao: 3, de: -128, ate: -42 },
} as const;

export function parteAtingida(x: number, y: number): Parte {
  if (Math.hypot(x, y - ALVO.cabeca.y) <= ALVO.cabeca.raio) return 'cabeca';
  const l = Math.abs(x);
  if (l <= ALVO.tronco.meiaLargura && y >= ALVO.tronco.de && y <= ALVO.tronco.ate) return 'tronco';
  if (l <= ALVO.barriga.meiaLargura && y >= ALVO.barriga.de && y < ALVO.barriga.ate) return 'membros';
  if (l >= ALVO.bracos.de && l <= ALVO.bracos.ate && y >= ALVO.bracos.baixo && y <= ALVO.bracos.cima) return 'membros';
  if (l >= ALVO.pernas.vao && l <= ALVO.pernas.meiaLargura && y >= ALVO.pernas.de && y < ALVO.pernas.ate) return 'membros';
  return 'fora';
}

export interface Impacto extends Ponto {
  tiro: number;
  parte: Parte;
}

export interface Treino {
  /** Um por projétil: na escopeta, um por bago. */
  impactos: Impacto[];
  /** Onde a mira estava em cada tiro, em centímetros. */
  mira: Ponto[];
  acertos: number;
  disparados: number;
  /** O tiro que mata, ou `null` se o pente não bastou. */
  matouNoTiro: number | null;
}

/** Um pente no alvo, com a mira no peito. */
export function treinar(
  a: ArmaMontada,
  { postura, movendo, distancia, controle, tiros, semente }: {
    postura: Postura;
    movendo: boolean;
    distancia: number;
    controle: number;
    tiros: number;
    semente: number;
  },
): Treino {
  const rng = sorteio(semente);
  const caminho = caminhoDaMira(a, postura, tiros, { controle, rng });
  const cones = coneDeCadaTiro(a, postura, movendo, tiros);
  const dano = danoDoProjetil(a.dano, distancia);
  const impactos: Impacto[] = [];
  let acumulado = 0;
  let matouNoTiro: number | null = null;
  for (let i = 0; i < tiros; i++) {
    const raio = cones[i] * rng() ** a.dispersao[postura].distribuicao;
    const volta = rng() * Math.PI * 2;
    const cx = caminho[i].x + raio * Math.cos(volta);
    const cy = caminho[i].y + raio * Math.sin(volta);
    for (let b = 0; b < a.bagos; b++) {
      const abertura = a.bagos > 1 ? a.aberturaDosBagos * rng() : 0;
      const giro = a.bagos > 1 ? rng() * Math.PI * 2 : 0;
      const x = emCm(cx + abertura * Math.cos(giro), distancia);
      const y = emCm(cy + abertura * Math.sin(giro), distancia);
      const parte = parteAtingida(x, y);
      impactos.push({ x, y, tiro: i + 1, parte });
      acumulado += parte === 'fora' ? 0 : dano * (parte === 'cabeca' ? a.cabeca : parte === 'membros' ? a.membros : 1);
    }
    if (matouNoTiro === null && acumulado >= VIDA - FOLGA) matouNoTiro = i + 1;
  }
  return {
    impactos,
    mira: caminho.map((p) => ({ x: emCm(p.x, distancia), y: emCm(p.y, distancia) })),
    acertos: impactos.filter((i) => i.parte !== 'fora').length,
    disparados: impactos.length,
    matouNoTiro,
  };
}
