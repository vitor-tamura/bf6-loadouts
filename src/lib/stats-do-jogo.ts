import type { ArmaMontada, PontoDeDano } from './mecanicas';
import type { EffectiveStats } from './stats';

/**
 * A escada de dano do painel, a partir da curva do jogo.
 *
 * `null` quando a curva tem rampa de verdade (os rifles de precisão, que ficam
 * mais fortes numa faixa): a escada do cadastro já a aproxima, e trocá-la por
 * dois degraus mentiria no meio. Rampa de até dois metros é degrau.
 */
function emDegraus(dano: PontoDeDano[]): EffectiveStats['damage'] | null {
  const degraus = [{ damage: dano[0].d, distance: 0 }];
  for (let i = 1; i < dano.length; i++) {
    if (dano[i].d === dano[i - 1].d) continue;
    if (dano[i].r - dano[i - 1].r > 2) return null;
    degraus.push({ damage: dano[i].d, distance: dano[i].r });
  }
  return degraus;
}

/**
 * Os números do montador, com o que o jogo informa no lugar do estimado.
 *
 * `stats.ts` aplica porcentagens aproximadas a cada peça. Onde a mecânica da
 * arma foi lida, tempos, velocidade, recarga e dano saem dela, e o recuo muda na
 * proporção exata. As barras de 0 a 100 continuam as do cadastro.
 */
export function comNumerosDoJogo(stats: EffectiveStats, referencia: EffectiveStats, montada: ArmaMontada, fabrica: ArmaMontada): EffectiveStats {
  const recuo = montada.recuo.mira;
  const deFabrica = fabrica.recuo.mira;
  const forca = recuo.forca / deFabrica.forca;
  return {
    ...stats,
    damage: emDegraus(montada.dano) ?? stats.damage,
    pellets: montada.bagos,
    rpm: Math.round(montada.rpm),
    velocity: montada.velocidade,
    headshot: montada.cabeca,
    magazine: montada.pente,
    reload: montada.recarga ?? stats.reload,
    emptyReload: montada.recargaVazia ?? stats.emptyReload,
    adsMs: montada.tempoMira,
    swapMs: montada.saque,
    verticalRecoil: referencia.verticalRecoil * forca,
    horizontalRecoil: referencia.horizontalRecoil * forca * (recuo.variacao / deFabrica.variacao),
  };
}
