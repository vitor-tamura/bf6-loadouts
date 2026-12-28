/**
 * As mecânicas de cada arma, dos arquivos do jogo para `src/data/mecanicas/`.
 *
 *   npm run catalog:mecanicas
 *   npm run catalog:mecanicas -- --dry-run
 *
 * Roda **depois** de `catalog:sincronizar-analyzer`: as peças aqui são as do
 * cadastro já corrigido por ela, e o casamento com o jogo é o mesmo que ela usa
 * (`configsDeSlot`, `chavesDaPeca`). A sincronização cuida de preço e
 * compatibilidade; este script, do efeito — recuo, dispersão, tempos —, que o
 * cadastro só guarda em porcentagem aproximada.
 *
 * Um arquivo por arma, para a página de cada uma carregar só o dela, e um
 * `_tabelas.json` com as tabelas comuns. Nos degraus, positivo é sempre melhor
 * para o jogador; o Analyzer usa os dois sinais, e a conversão é toda aqui.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attachmentsForWeapon } from '../../src/data/attachments.ts';
import { WEAPONS } from '../../src/data/weapons.ts';
import { SINCRONIA } from '../../src/data/analyzer-sync.ts';
import type { Attachment, Weapon } from '../../src/data/types.ts';
import type { Efeito, GrupoDeDispersao, GrupoDeRecuo, MecanicaDaArma, ModoDeTiro, PontoDeDano, Tabelas } from '../../src/lib/mecanicas.ts';
import { montar } from '../../src/lib/mecanicas.ts';
import { chaveDeNome, chavesDaPeca, casarArmas, casarCarregador, configsDeSlot, dadosDe, lerAnalyzer, papeisNaTela, versaoDeclarada } from './sincronizar-analyzer.ts';
import { ROOT, compareVersions, listVersions, log } from './lib/io.ts';

export const PASTA = join(ROOT, 'src', 'data', 'mecanicas');

type Cru = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const MODOS: Record<string, ModoDeTiro> = { auto: 'auto', burst: 'rajada', semi: 'semi', bolt: 'ferrolho', pump: 'bombeamento' };

/** As vantagens de sim ou não, pelo nome que o Analyzer dá. */
const EXTRAS: Record<string, string> = {
  'Fire while Sprinting': 'atirar-correndo',
  'Reload in ADS': 'recarregar-mirando',
  'Rechamber in ADS': 'ciclar-mirando',
  Flashlight: 'lanterna',
  'Auto-Zeroing': 'telemetro',
};

/** O que o jogo faz diferente do que a peça promete, em português. A chave é a referência do Analyzer. */
const DEFEITOS: Record<string, string> = {
  '13': 'Nesta arma aumenta o recuo um degrau a mais do que nos outros fuzis de ferrolho.',
  '16': 'A redução de balanço prometida não é aplicada nesta arma.',
  '21': 'Nesta arma reduz o recuo um degrau a mais do que nas outras.',
  '25': 'Apoiada, só reduz o recuo; a melhora do tiro sem mirar não é aplicada.',
  '27': 'Também suaviza o recuo, o que a descrição da peça não diz.',
  '29': 'O ganho de recuo no semiautomático não é aplicado nesta arma.',
  '40': 'Apoiada, reduz o recuo menos do que nos outros fuzis de ferrolho.',
};

const arred = (v: number, casas = 5) => Number(v.toFixed(casas));

/** Tira o que não muda nada, para o arquivo dizer só o que a peça faz. */
function enxugar(e: Efeito): Efeito {
  const neutro = (k: string, v: unknown) =>
    v === undefined || v === null || (v === 0 && !['minimapa', 'mundo', 'porTiroMira', 'porTiroQuadril'].includes(k)) || (Array.isArray(v) && !v.length) ||
    (v === 1 && !['pente', 'bagos', 'cabeca', 'membros', 'atravessa', 'recuoMira', 'recuoQuadril', 'variacaoMira', 'variacaoQuadril', 'tempoMira', 'movimentoMira', 'corrida', 'saque', 'dispersaoMovendo', 'dispersaoQuadril', 'regeneracao', 'tirosPorRajada'].includes(k)) ||
    (k === 'laserVisivel' && v === false);
  return Object.fromEntries(Object.entries(e).filter(([k, v]) => !neutro(k, v)).map(([k, v]) => [k, typeof v === 'number' ? arred(v, 6) : v])) as Efeito;
}

const curva = (dmg: { r: number; d: number }[]): PontoDeDano[] => dmg.map(({ r, d }) => ({ r, d: arred(d, 3) }));

function trocaDeDispersao(o: Cru | undefined): Partial<GrupoDeDispersao> | undefined {
  if (!o) return undefined;
  const nomes: Record<string, keyof GrupoDeDispersao> = {
    inc: 'porTiro', firingCoef: 'coefAtirando', firingExp: 'expAtirando', firingOffset: 'fixoAtirando',
    notFiringCoef: 'coefParado', notFiringExp: 'expParado', notFiringOffset: 'fixoParado', distExp: 'distribuicao',
  };
  return Object.fromEntries(Object.entries(o).filter(([k]) => nomes[k]).map(([k, v]) => [nomes[k], v]));
}

/** O negativo, sem produzir `-0`. */
const inverso = (v: number | undefined) => (v ? -v : undefined);

export function efeitoDaPeca(slot: string, item: string, w: string, d: Cru, barrelByRole?: string): Efeito {
  const p = d.pecas;
  const achar = (lista: Cru[]) => lista.find((x) => x.id === (barrelByRole ?? item)) ?? {};
  const defeito = (p.GAME_BUGS ?? []).find(
    (b: Cru) => b.weapons.includes(w) && b.attachments.includes(item) &&
      ({ sight: 'sight', muzzle: 'muzzle', underbarrel: 'grip', ammo: 'ammo', ergonomics: 'ergo' } as Record<string, string>)[slot] === b.slot,
  );
  const comum: Efeito = defeito ? { defeito: DEFEITOS[defeito.ref] ?? undefined } : {};
  const extras = (o: Cru) => Object.keys(o.utilities ?? {}).map((k) => EXTRAS[k]).filter(Boolean);

  switch (slot) {
    case 'sight': {
      const s = achar(p.SIGHTS);
      return { ...comum, movimentoMira: inverso(s.adsMoveSpeedTierShift), balanco: s.weaponSwayMultByWeapon?.[w] };
    }
    case 'muzzle': {
      const base = achar(p.MUZZLES);
      const m = { ...base, ...base.weaponOverrides?.[w] };
      return {
        ...comum,
        recuoMira: m.adsRecoilTierMod, recuoQuadril: m.hipRecoilTierMod,
        variacaoMira: m.adsRecoilVariationTierMod, variacaoQuadril: m.hipRecoilVariationTierMod,
        duracao: m.recoilDurationOverride, retornoMira: m.adsRecoilDecayMult, retornoQuadril: m.hipRecoilDecayMult,
        dispersaoQuadril: inverso(m.hipSpreadTierMod), balanco: m.weaponSwayMult, minimapa: m.minimapSpotMult, mundo: m.worldSpotMult,
        corrida: inverso(m.sprintRecoveryTierShift), saque: inverso(m.deployTimeTierShift),
        fixoMira: 1 + (m.adsSpreadDecayBoost ?? 0),
      };
    }
    case 'barrel': {
      const b = achar(p.BARRELS);
      return {
        ...comum,
        tempoMira: b.adsTimeTierModByWeapon?.[w] ?? 0,
        dispersaoQuadril: inverso(b.hipSpreadTierModByWeapon?.[w] ?? b.hipSpreadTierMod),
        recuoMira: b.adsRecoilTierModByWeapon?.[w] ?? b.adsRecoilTierMod,
        recuoQuadril: b.hipRecoilTierModByWeapon?.[w] ?? b.hipRecoilTierMod,
        dispersaoMovendo: b.movingAdsSpreadTierMod,
        velocidade: (d.balanco.VELOCITY_LADDER as number) ** -(b.velTierMod ?? 0),
        porTiroMira: b.adsSpreadIncMult, coefMira: b.adsSpreadFiringDecCoefMult, fixoMira: b.adsSpreadFiringDecOffsetMult,
        fixoParadoMira: b.adsSpreadNotFiringDecOffsetMult, balanco: b.weaponSwayMultByWeapon?.[w],
        minimapa: b.minimapSpotMult, mundo: b.worldSpotMult,
        corrida: inverso(b.sprintRecoveryTierShift), saque: inverso(b.deployTimeTierShift),
      };
    }
    case 'underbarrel': {
      const base = achar(p.GRIPS);
      const g = { ...base, ...base.frostyModifiers?.[w] };
      const ap = g.deployed;
      return {
        ...comum,
        recuoMira: g.adsRecoilTierMod, recuoQuadril: g.hipRecoilTierMod, variacaoMira: g.adsRecoilVariationTierMod,
        variacaoQuadril: g.hipRecoilVariationTierMod, tempoMira: g.adsTimeTierMod, movimentoMira: inverso(g.adsMoveSpeedTierShift),
        corrida: inverso(g.sprintRecoveryTierShift), saque: inverso(g.deployTimeTierShift), dispersaoMovendo: g.movingAdsSpreadTierMod,
        dispersaoQuadril: inverso(g.hipSpreadTierMod), balanco: g.weaponSwayMult, extras: extras(g),
        apoiado: ap ? { recuo: ap.recoilTierMod ?? 0, dispersaoQuadril: -(ap.hipSpreadTierMod ?? 0) || 0, dispersaoMira: ap.adsSpreadK ?? 1 } : undefined,
      };
    }
    case 'rail': {
      const base = [...p.LASERS, ...p.LIGHTS].find((x: Cru) => x.id === item) ?? {};
      const l = { ...base, ...base.frostyModifiers?.[w] };
      return {
        ...comum,
        dispersaoQuadril: inverso(l.hipSpreadTierMod), dispersaoMovendo: l.movingAdsSpreadTierMod, tempoMira: undefined,
        corrida: inverso(l.sprintRecoveryTierShift), saque: inverso(l.deployTimeTierShift),
        porTiroQuadril: l.hipSpreadIncMult, coefQuadril: l.hipSpreadFiringDecCoefMult, fixoQuadril: l.hipSpreadFiringDecOffsetMult,
        fixoParadoQuadril: l.hipSpreadNotFiringDecOffsetMult, laserVisivel: l.laserVisible ?? undefined, extras: extras(l),
      };
    }
    case 'ergonomics': {
      const base = achar(p.ERGOS);
      const e = { ...base, ...base.weaponOverrides?.[w] };
      const arma = d.armas.find((x: Cru) => x.id === w)!;
      const modo = e.setsFireModeAuto ? 'auto' : e.setsFireModeBurst ? 'rajada' : undefined;
      const rajada = modo === 'rajada' ? arma.fireModes?.burst : undefined;
      // O Gatilho de Precisão só age no semiautomático: vale onde a arma já é semi de fábrica.
      const semi = arma.fireMode === 'semi' && !modo ? (e.semiAuto ?? {}) : {};
      return {
        ...comum,
        recuoMira: (e.adsRecoilTierMod ?? 0) + (semi.adsRecoilTierMod ?? 0), recuoQuadril: (e.hipRecoilTierMod ?? 0) + (semi.hipRecoilTierMod ?? 0),
        variacaoMira: e.adsRecoilVariationTierMod, variacaoQuadril: e.hipRecoilVariationTierMod,
        duracao: e.recoilDurationOverride, duracaoSoma: e.recoilDurationAdd,
        retornoMira: (e.adsRecoilDecayMult ?? 1) * (semi.recoilDecreaseFactorMult ?? 1), retornoQuadril: (e.hipRecoilDecayMult ?? 1) * (semi.recoilDecreaseFactorMult ?? 1),
        fatorRetorno: e.recoilDecreaseFactorOverride, expTempoRetorno: e.recoilDecreaseTimeExponentOverride,
        porTiroMira: semi.spreadIncMult, porTiroQuadril: semi.spreadIncMult,
        dispersaoQuadril: inverso(e.hipSpreadTierMod), dispersaoMiraTroca: trocaDeDispersao(e.adsSpreadDynOverride), dispersaoQuadrilTroca: trocaDeDispersao(e.hipSpreadDynOverride),
        corrida: inverso(e.sprintRecoveryTierShift), saque: inverso(e.deployTimeTierShift), recarga: e.reloadSpeedMult, extras: [...extras(e), ...(e.semiAuto && arma.fireMode !== 'semi' ? ['so-no-semi'] : []), ...(e.visualRecoil ? ['tremor-visual'] : [])],
        modo, rpmDoModo: modo === 'auto' ? e.autoRpm : (e.burstRpm ?? rajada?.rpm ?? (modo ? arma.burstRpm : undefined)),
        tirosPorRajada: e.burstRounds ?? rajada?.burstRounds, rajadasPorMinuto: e.burstBurstsPerMinute ?? rajada?.burstBurstsPerMinute,
      };
    }
    case 'ammo': {
      const daArma = d.municao.WEAPON_AMMO[w];
      const base = d.municao.AMMO.find((x: Cru) => x.id === item) ?? {};
      const a = { ...base, ...daArma?.effectOverrides?.[item] };
      const zona = d.zonas.weapons[w]?.ammo?.[item];
      const troca = daArma?.projectileOverrides?.[item];
      const vel = daArma?.velocityTreatments?.[item];
      const bala = d.balistica.projectiles[d.balistica.weapons[w]?.ammo?.[item]];
      return {
        ...comum,
        recuoMira: a.adsRecoilTierMod, recuoQuadril: a.hipRecoilTierMod, movimentoMira: inverso(a.adsMoveSpeedTierShift),
        dispersaoQuadril: inverso(a.hipSpreadTierMod), dispersaoMiraTroca: trocaDeDispersao(a.adsSpreadDynOverride),
        cabeca: zona?.headshot, membros: zona?.limb, atravessa: d.balanco.COLLATERAL_MULT_OVERRIDE[w]?.[item] ?? base.collateralMult?.[d.armas.find((x: Cru) => x.id === w)!.cls],
        minimapa: a.minimapSpotMult, mundo: a.worldSpotMult, regeneracao: a.healthRegenDelayAddS,
        dano: troca ? curva(troca.dmg) : undefined, bagos: troca?.pellets, arrasto: bala?.dragPerMeter,
        velocidade: vel?.kind === 'subsonic-tier' ? (d.balanco.VELOCITY_LADDER as number) ** vel.subsonicVelocityTier : undefined,
        velocidadeFixa: vel && vel.kind !== 'subsonic-tier' ? vel.subsonicVelocityMps : undefined,
      };
    }
    case 'magazine': {
      const m = d.pecas.WEAPON_MAG[w].mags[item];
      const bala = m.projectileOverride;
      return {
        pente: m.mag, tempoMira: inverso(m.adsTimeTierShift), movimentoMira: inverso(m.adsMoveSpeedTierShift),
        corrida: inverso(m.sprintRecoveryTierShift), saque: inverso(m.deployTimeTierShift), dispersaoMovendo: m.movingAdsSpreadTierMod,
        balanco: m.weaponSwayMult, recargaFixa: m.tacRldOverrideMs ? m.tacRldOverrideMs / 1000 : undefined,
        recarga: m.tacRldOverrideMs ? undefined : d.balanco.RELOAD_SPEED_MULTIPLIERS[m.reloadSpeedTier ?? 0] * (m.reloadSpeedMult ?? 1),
        ...(bala ? { dano: curva(bala.dmg), cabeca: bala.headshot, membros: bala.limb } : {}),
      };
    }
    default:
      return comum;
  }
}

/** O slot do Analyzer de cada peça já casada. */
const SLOT_LA: Record<string, string> = { underbarrel: 'grip', ergonomics: 'ergo', magazine: 'mag', opticAccessory: 'accessory' };

/**
 * O que o jogo exige junto de cada peça.
 *
 * Ele descreve ao contrário do que se espera: não diz "o tambor de 53 não
 * aceita empunhadura", e sim que cada empunhadura exige um dos carregadores
 * comuns. Cada exigência é uma lista de alternativas, e basta uma.
 */
export function exigencias(pares: Map<string, { slot: string; item: string }>, fora: string, d: Cru): Map<string, string[][]> {
  const lasers = new Set(d.pecas.LASERS.map((l: Cru) => l.id));
  const la = (p: { slot: string; item: string }) => (p.slot === 'rail' ? (lasers.has(p.item) ? 'laser' : 'light') : (SLOT_LA[p.slot] ?? p.slot));
  const regras: Cru[] = d.pecas.WEAPON_ATTS[fora]?.dependencies ?? [];
  const lista = new Map<string, string[][]>();
  for (const [id, peca] of pares) {
    const daPeca = regras
      .filter((r) => r.slot === la(peca) && r.attachment === peca.item)
      .map((r) => [...pares].filter(([, o]) => r.requiresAny.some((q: Cru) => q.slot === la(o) && q.attachment === o.item)).map(([outra]) => outra))
      .filter((alternativas) => alternativas.length);
    if (daPeca.length) lista.set(id, daPeca);
  }
  return lista;
}

function grupoDeRecuo(g: Cru, total?: number): GrupoDeRecuo {
  return {
    direcao: arred(-g.dir || 0), forca: arred(total ?? g.amount * g.amountMult ** g.amountExp, 6), variacao: arred(g.dirVar * g.dirVarMult ** g.dirVarExp, 5),
    forcaPorDegrau: g.amountMult, variacaoPorDegrau: g.dirVarMult, duracao: g.duration ?? 0.025, fator: g.decFactor, expTempo: g.decTimeExp, expRecuo: g.decExp,
  };
}

function grupoDeDispersao(g: Cru, porTiro?: number | null): GrupoDeDispersao {
  return {
    porTiro: porTiro ?? g.inc, coefAtirando: g.firingCoef, expAtirando: g.firingExp, fixoAtirando: g.firingOffset,
    coefParado: g.notFiringCoef, expParado: g.notFiringExp, fixoParado: g.notFiringOffset, distribuicao: g.distExp,
  };
}

/** Peça do site → item do jogo, com as mesmas chaves da sincronização. */
export function itensDaArma(arma: Weapon, fora: string, d: Cru): { pares: Map<string, { slot: string; item: string }>; semPar: Attachment[] } {
  const idsDeArma = WEAPONS.map((w) => w.id);
  const origem = new Map<string, string>();
  for (const p of SINCRONIA.pecasNovas) {
    const item = (p as { origem?: { item?: string } }).origem?.item;
    if (item) origem.set(p.id, item);
  }
  const pares = new Map<string, { slot: string; item: string }>();
  const semPar: Attachment[] = [];
  const configs = configsDeSlot(d as never);
  const slots = d.pecas.WEAPON_ATTS[fora];
  const papeis = papeisNaTela(slots?.barrel ?? [], slots?.barrelDef);

  for (const [slot, lista] of attachmentsForWeapon(arma)) {
    for (const peca of lista) {
      let achado: { slot: string; item: string } | null = null;
      if (slot === 'barrel') {
        const papel = papeis?.get(peca.namePerWeapon?.[arma.id] ?? peca.name) ?? (slots?.barrel?.includes(origem.get(peca.id)!) ? origem.get(peca.id) : undefined);
        // Papel sem nome na tela (os canos supressos da VSSM): resta o de fábrica.
        const item = papel ?? (!papeis && (peca.namePerWeapon?.[arma.id] ?? peca.name) === 'Cano Básico' ? slots?.barrelDef : undefined);
        if (item) achado = { slot, item };
      } else if (slot === 'magazine') {
        for (const [id, m] of Object.entries(d.pecas.WEAPON_MAG[fora]?.mags ?? {})) {
          const { escolhidas } = casarCarregador(id, m as never, arma, lista, idsDeArma);
          if (origem.get(peca.id) === id || escolhidas.some((e) => e.id === peca.id)) achado ??= { slot, item: id };
        }
      } else {
        const config = configs.find((c) => c.slots.includes(slot as never))!;
        const chaves = chavesDaPeca(peca, idsDeArma);
        const item = (config.itens(fora) ?? []).find(
          (i) => i.id === origem.get(peca.id) || chaves.includes(`id:${i.id}`) || chaves.includes(`nome:${chaveDeNome(i.nome)}`) || chaves.includes(`grupo:${i.id}`),
        );
        if (item) achado = { slot: config.nome, item: item.id };
      }
      if (achado) pares.set(peca.id, achado);
      else semPar.push(peca);
    }
  }
  return { pares, semPar };
}

export function gerarMecanicas(d: Cru, versao: string | null): { armas: MecanicaDaArma[]; tabelas: Tabelas; tempos: Record<string, { adsMs: number; swapMs: number }>; semPar: { arma: string; pecas: string[] }[] } {
  const { pares } = casarArmas(WEAPONS, d.armas);
  const b = d.balanco;
  const semPar: { arma: string; pecas: string[] }[] = [];
  const armas: MecanicaDaArma[] = [];
  /** O cano de fábrica de cada arma; mira e munição de fábrica não mexem em tempo nenhum. */
  const canoDeFabrica = new Map<string, string>();

  for (const [site, fora] of pares) {
    const arma = WEAPONS.find((w) => w.id === site)!;
    const w = d.armas.find((x: Cru) => x.id === fora)!;
    const pente = d.pecas.WEAPON_MAG[fora];
    const municaoDeSerie = d.municao.WEAPON_AMMO[fora].def;
    const itens = itensDaArma(arma, fora, d);
    if (itens.semPar.length) semPar.push({ arma: site, pecas: itens.semPar.map((p) => p.id) });
    const cano = [...itens.pares].find(([, p]) => p.slot === 'barrel' && p.item === d.pecas.WEAPON_ATTS[fora].barrelDef)?.[0];
    if (cano) canoDeFabrica.set(site, cano);
    const bala = d.balistica.projectiles[d.balistica.weapons[fora].base];
    const zona = d.zonas.weapons[fora];

    const exige = exigencias(itens.pares, fora, d);
    // Um trilho só para laser, lanterna e, em algumas, empunhadura.
    const trilho: string[] | undefined = d.pecas.WEAPON_ATTS[fora]?.slots?.rail?.accepts;

    armas.push({
      id: site, versao,
      disputam: trilho ? (['leftRail', 'rightRail', ...(trilho.includes('grip') ? ['underbarrel'] : [])] as MecanicaDaArma['disputam']) : [],
      dano: curva(w.dmg), bagos: w.pellets ?? 1, aberturaDosBagos: d.atributos.shotgunDispersion[fora] ?? null,
      rpm: arred(w.fireMode === 'burst' && w.burstRpm ? w.burstRpm : w.rpm, 3), modo: MODOS[w.fireMode],
      tirosPorRajada: w.burstRounds ?? null, rajadasPorMinuto: w.burstBurstsPerMinute ?? null,
      velocidade: w.bulletVel, arrasto: bala.dragPerMeter,
      cabeca: zona.headshot, membros: zona.limb, atravessa: b.COLLATERAL_MULT_OVERRIDE[fora]?.[municaoDeSerie] ?? null,
      regeneracao: b.HEALTH_REGEN_DELAY_S, minimapa: w.minimapSpot, mundo: w.worldSpot,
      recarga: w.tacRld, recargaVazia: w.emptyRld, recargaPorCartucho: w.emptyRld === null && arma.category === 'shotgun',
      recuo: { mira: grupoDeRecuo(w.recoil.ads, w.recoilV), quadril: grupoDeRecuo(w.recoil.hip) },
      dispersao: { mira: grupoDeDispersao(w.spreadDyn.ads, w.recoilIncAds), quadril: grupoDeDispersao(w.spreadDyn.hip) },
      cone: { mira: w.spread.adsStand, miraMovendo: w.spread.adsMove, quadril: w.spread.hipStand, quadrilMovendo: w.spread.hipMove },
      base: {
        tempoMira: pente.defAds, movimentoMira: pente.defAms, corrida: pente.sprintRecoveryBaseIndex, saque: pente.deployBaseIndex,
        movendo: b.MOVING_ACC_TIERS.indexOf(w.spread.adsMove[0]), quadril: b.HIP_SPREAD_BASE_INDEX[fora], pistola: pente.deployTimeTable === 'sidearm',
      },
      balanco: w.cls === 'Sniper Rifle' ? b.SOLDIER_EFFECTS.sniperSwayPenalty : 1,
      idDoPenteDeFabrica: [...itens.pares].find(([, p]) => p.slot === 'magazine' && p.item === pente.def)?.[0] ?? null,
      penteDeFabrica: enxugar(efeitoDaPeca('magazine', pente.def, fora, d)),
      pecas: Object.fromEntries([...itens.pares].sort(([a], [z]) => a.localeCompare(z)).map(([id, { slot, item }]) => [id, enxugar({ ...efeitoDaPeca(slot, item, fora, d), exige: exige.get(id) })])),
    });
  }

  const t = b.DRAW_TIME_TABLES;
  const ms = (lista: number[]) => lista.map((v) => Math.round(v));
  const tabelas: Tabelas = {
    tempoMira: ms(b.ADS_SPD_TIERS), movimentoMira: b.ADS_MOVE_TIERS, corrida: ms(t.sprint), saque: ms(t.primary.deploy), guardar: ms(t.primary.undeploy),
    saquePistola: ms(t.sidearm.deploy), guardarPistola: ms(t.sidearm.undeploy), movendo: b.MOVING_ACC_TIERS,
    quadril: b.HIP_SPREAD_TABLE.map((l: Cru) => [l.hipStand, l.hipMove]),
  };
  armas.sort((x, y) => x.id.localeCompare(y.id));
  const tempos = Object.fromEntries(
    armas.map((a) => {
      const pronta = montar(a, tabelas, [canoDeFabrica.get(a.id), a.idDoPenteDeFabrica]);
      return [a.id, { adsMs: pronta.tempoMira, swapMs: pronta.saque }];
    }),
  );
  return { armas, tabelas, tempos, semPar };
}

export function dadosCompletos(arquivos: Record<string, unknown>): Cru {
  return {
    ...dadosDe(arquivos),
    balanco: arquivos['data/balance_tables.json'],
    balistica: arquivos['data/ballistics.json'],
    atributos: arquivos['data/weapon_attributes.json'],
  };
}

async function main(): Promise<void> {
  const seco = process.argv.includes('--dry-run');
  const { arquivos, fonte } = await lerAnalyzer(['balance_tables.json', 'ballistics.json', 'weapon_attributes.json']);
  const versao = versaoDeclarada(arquivos['data/provenance/live-baseline.json']);
  const corrente = listVersions().sort(compareVersions).at(-1) ?? null;
  if (corrente && (!versao || compareVersions(versao, corrente) < 0) && !process.argv.includes('--force')) {
    log('mecânicas: nada gravado', { 'os arquivos do jogo lidos são de': versao ?? 'versão nenhuma', 'o catálogo está em': corrente });
    return;
  }

  const { armas, tabelas, tempos, semPar } = gerarMecanicas(dadosCompletos(arquivos), versao);
  log('mecânicas das armas', {
    commit: fonte.commit?.slice(0, 7) ?? 'desconhecido', versão: versao, armas: armas.length,
    peças: armas.reduce((t, a) => t + Object.keys(a.pecas).length, 0),
    'peças sem par no jogo': semPar.length ? semPar.map((s) => `${s.arma}: ${s.pecas.join(', ')}`) : 'nenhuma',
  });
  if (seco) return log('nada foi gravado (--dry-run)');

  mkdirSync(PASTA, { recursive: true });
  const conteudo = new Map<string, string>([
    ['_tabelas.json', JSON.stringify(tabelas, null, 1) + '\n'],
    // Quem tem ficha, para o navegador saber sem baixar os arquivos.
    // Mira e saque de fábrica, que `weapons.ts` aplica ao cadastro do site inteiro.
    ['_tempos.json', `{\n${Object.entries(tempos).map(([id, t]) => `  ${JSON.stringify(id)}: ${JSON.stringify(t)}`).join(',\n')}\n}\n`],
    ['_indice.json', JSON.stringify(armas.map((a) => a.id)) + '\n'],
  ]);
  for (const a of armas) {
    // Uma linha por peça: o diff mostra qual mudou.
    const { pecas, ...resto } = a;
    const linhas = Object.entries(pecas).map(([id, e]) => `  ${JSON.stringify(id)}: ${JSON.stringify(e)}`).join(',\n');
    conteudo.set(`${a.id}.json`, `${JSON.stringify(resto).slice(0, -1).replace(/,"(recuo|dispersao|cone|base|balanco|idDoPenteDeFabrica|penteDeFabrica)":/g, ',\n"$1":')},\n"pecas": {\n${linhas}\n}}\n`);
  }
  let gravados = 0;
  for (const [nome, texto] of conteudo) {
    const caminho = join(PASTA, nome);
    if (existsSync(caminho) && readFileSync(caminho, 'utf8') === texto) continue;
    writeFileSync(caminho, texto, 'utf8');
    gravados++;
  }
  for (const nome of readdirSync(PASTA)) if (nome.endsWith('.json') && !conteudo.has(nome)) rmSync(join(PASTA, nome));
  log(gravados ? `gravados ${gravados} arquivos em src/data/mecanicas` : 'nada novo');
}

if (process.argv[1]?.endsWith('gerar-mecanicas.ts')) await main();
