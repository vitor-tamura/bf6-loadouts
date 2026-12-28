/**
 * Os números da arma, com nome e explicação para quem não os conhece.
 *
 * Uma lista só para a tela inteira: a ficha técnica, o efeito de cada peça e o
 * placar contra a categoria leem daqui. Assim "recuo por tiro" tem a mesma
 * unidade, a mesma cor de melhora e a mesma explicação em todo lugar.
 */
import { danoDoTiro, tempoParaMatar, tirosParaMatar, type ArmaMontada } from './mecanicas';

export type GrupoDeMetrica = 'dano' | 'recuo' | 'dispersao' | 'agilidade' | 'discricao';

export const GRUPOS_DE_METRICA: { id: GrupoDeMetrica; nome: string }[] = [
  { id: 'dano', nome: 'Dano e bala' },
  { id: 'recuo', nome: 'Recuo' },
  { id: 'dispersao', nome: 'Dispersão' },
  { id: 'agilidade', nome: 'Agilidade' },
  { id: 'discricao', nome: 'Discrição' },
];

export interface Metrica {
  id: string;
  grupo: GrupoDeMetrica;
  nome: string;
  /** Nome para a etiqueta de efeito da peça. */
  curto: string;
  explica: string;
  menorMelhor: boolean;
  /** `null` quando o jogo não informa. */
  valor: (a: ArmaMontada) => number | null;
  texto: (v: number) => string;
  /** Na etiqueta: variação em porcentagem ou na própria unidade. */
  delta: 'porcento' | 'unidade';
}

export const numero = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const graus = (casas = 2) => (v: number) => `${numero(v, casas)}°`;
const ms = (v: number) => `${numero(v)} ms`;
const s = (v: number) => `${numero(v, 2)} s`;
const m = (v: number) => (v < 1 ? 'não aparece' : `${numero(v)} m`);
const vezes = (v: number) => `×${numero(v, 2)}`;
const pct = (v: number) => `${numero(v * 100)}%`;

export const METRICAS: Metrica[] = [
  { id: 'dano', grupo: 'dano', nome: 'Dano de perto', curto: 'Dano de perto', explica: 'Quanto um tiro no peito tira da vida, que é 100.', menorMelhor: false, valor: (a) => danoDoTiro(a, 0), texto: (v) => numero(v, 1), delta: 'unidade' },
  { id: 'danoLonge', grupo: 'dano', nome: 'Dano a 100 m', curto: 'Dano de longe', explica: 'O mesmo tiro, no peito de alguém a 100 metros.', menorMelhor: false, valor: (a) => danoDoTiro(a, 100), texto: (v) => numero(v, 1), delta: 'unidade' },
  { id: 'ttk', grupo: 'dano', nome: 'Tempo para matar de perto', curto: 'Tempo para matar', explica: 'Do primeiro ao último tiro necessário, acertando todos no peito.', menorMelhor: true, valor: (a) => tempoParaMatar(a, tirosParaMatar(danoDoTiro(a, 0))), texto: (v) => (v === 0 ? '1 tiro' : ms(v)), delta: 'unidade' },
  { id: 'cabeca', grupo: 'dano', nome: 'Multiplicador na cabeça', curto: 'Dano na cabeça', explica: 'Por quanto o dano é multiplicado num tiro na cabeça.', menorMelhor: false, valor: (a) => a.cabeca, texto: vezes, delta: 'unidade' },
  { id: 'membros', grupo: 'dano', nome: 'Multiplicador em braço, perna e barriga', curto: 'Dano nos membros', explica: 'Abaixo de 1, acertar o braço ou a perna tira menos vida do que acertar o peito.', menorMelhor: false, valor: (a) => a.membros, texto: vezes, delta: 'unidade' },
  { id: 'atravessa', grupo: 'dano', nome: 'Dano colateral', curto: 'Dano colateral', explica: 'A parte do dano que sobra quando a bala passa por um inimigo e acerta o de trás.', menorMelhor: false, valor: (a) => a.atravessa, texto: pct, delta: 'unidade' },
  { id: 'regeneracao', grupo: 'dano', nome: 'Espera para o inimigo se curar', curto: 'Cura do inimigo atrasa', explica: 'Quanto tempo o inimigo atingido fica sem recuperar vida sozinho.', menorMelhor: false, valor: (a) => a.regeneracao, texto: (v) => `${numero(v)} s`, delta: 'unidade' },
  { id: 'rpm', grupo: 'dano', nome: 'Cadência', curto: 'Cadência', explica: 'Tiros por minuto. Mais cadência mata mais rápido e gasta o pente mais rápido.', menorMelhor: false, valor: (a) => a.rpm, texto: (v) => `${numero(v)} RPM`, delta: 'unidade' },
  { id: 'pente', grupo: 'dano', nome: 'Carregador', curto: 'Balas', explica: 'Tiros antes de recarregar.', menorMelhor: false, valor: (a) => a.pente, texto: (v) => `${numero(v)}`, delta: 'unidade' },
  { id: 'velocidade', grupo: 'dano', nome: 'Velocidade da bala', curto: 'Velocidade da bala', explica: 'Bala mais rápida cai menos e exige mirar menos à frente de quem corre.', menorMelhor: false, valor: (a) => a.velocidade, texto: (v) => `${numero(v)} m/s`, delta: 'porcento' },

  { id: 'recuoMira', grupo: 'recuo', nome: 'Recuo por tiro, mirando', curto: 'Recuo', explica: 'O quanto cada tiro empurra a sua mira. É o que você desconta puxando para baixo.', menorMelhor: true, valor: (a) => a.recuo.mira.forca, texto: graus(), delta: 'porcento' },
  { id: 'variacao', grupo: 'recuo', nome: 'Imprevisibilidade do recuo', curto: 'Recuo imprevisível', explica: 'O quanto a direção do empurrão muda de um tiro para o outro. Essa parte não dá para decorar.', menorMelhor: true, valor: (a) => a.recuo.mira.variacao, texto: (v) => `±${numero(v)}°`, delta: 'porcento' },
  { id: 'retorno', grupo: 'recuo', nome: 'Força de retorno da mira', curto: 'Retorno da mira', explica: 'O quão rápido a mira volta sozinha para o lugar entre um tiro e outro.', menorMelhor: false, valor: (a) => a.recuo.mira.fator, texto: (v) => numero(v, 1), delta: 'porcento' },
  { id: 'suavidade', grupo: 'recuo', nome: 'Duração do empurrão', curto: 'Recuo mais suave', explica: 'Em quanto tempo o empurrão acontece. Mais longo é um movimento mais suave de acompanhar.', menorMelhor: false, valor: (a) => a.recuo.mira.duracao * 1000, texto: (v) => `${numero(v)} ms`, delta: 'porcento' },
  { id: 'recuoQuadril', grupo: 'recuo', nome: 'Recuo por tiro, sem mirar', curto: 'Recuo sem mirar', explica: 'O mesmo empurrão, atirando sem usar a mira.', menorMelhor: true, valor: (a) => a.recuo.quadril.forca, texto: graus(), delta: 'porcento' },
  { id: 'balanco', grupo: 'recuo', nome: 'Balanço da arma', curto: 'Balanço', explica: 'O quanto a arma oscila sozinha enquanto você mira, comparado ao normal do jogo.', menorMelhor: true, valor: (a) => a.balanco, texto: pct, delta: 'porcento' },

  { id: 'coneMira', grupo: 'dispersao', nome: 'Cone mirando, parado', curto: 'Precisão mirando', explica: 'A bala cai num ponto ao acaso dentro desse cone. Quanto menor, mais ela vai onde você mira.', menorMelhor: true, valor: (a) => a.cone.mira[0], texto: graus(), delta: 'porcento' },
  { id: 'coneMovendo', grupo: 'dispersao', nome: 'Cone mirando, andando', curto: 'Precisão andando', explica: 'O mesmo cone enquanto você anda mirando.', menorMelhor: true, valor: (a) => a.cone.miraMovendo[0], texto: graus(), delta: 'porcento' },
  { id: 'coneQuadril', grupo: 'dispersao', nome: 'Cone sem mirar, parado', curto: 'Precisão sem mirar', explica: 'O cone atirando sem usar a mira. É bem maior: só vale de muito perto.', menorMelhor: true, valor: (a) => a.cone.quadril[0], texto: graus(), delta: 'porcento' },
  { id: 'porTiro', grupo: 'dispersao', nome: 'Abertura por tiro, mirando', curto: 'Cone abre por tiro', explica: 'O quanto o cone cresce a cada tiro seguido. Soltar o gatilho fecha de novo.', menorMelhor: true, valor: (a) => a.dispersao.mira.porTiro, texto: graus(), delta: 'porcento' },
  { id: 'porTiroQuadril', grupo: 'dispersao', nome: 'Abertura por tiro, sem mirar', curto: 'Cone abre sem mirar', explica: 'O mesmo crescimento, atirando sem mirar.', menorMelhor: true, valor: (a) => a.dispersao.quadril.porTiro, texto: graus(), delta: 'porcento' },

  { id: 'tempoMira', grupo: 'agilidade', nome: 'Tempo para mirar', curto: 'Mirar', explica: 'Do botão apertado até a mira pronta.', menorMelhor: true, valor: (a) => a.tempoMira, texto: ms, delta: 'unidade' },
  { id: 'corrida', grupo: 'agilidade', nome: 'Da corrida ao tiro', curto: 'Atirar após correr', explica: 'Quanto você espera para poder atirar depois de parar de correr.', menorMelhor: true, valor: (a) => a.corrida, texto: ms, delta: 'unidade' },
  { id: 'saque', grupo: 'agilidade', nome: 'Tempo para sacar', curto: 'Sacar', explica: 'Quanto a arma leva para ficar pronta quando você troca para ela.', menorMelhor: true, valor: (a) => a.saque, texto: ms, delta: 'unidade' },
  { id: 'guardar', grupo: 'agilidade', nome: 'Tempo para guardar', curto: 'Guardar', explica: 'Quanto ela leva para sair da mão quando você troca para outra.', menorMelhor: true, valor: (a) => a.guardar, texto: ms, delta: 'unidade' },
  { id: 'movimentoMira', grupo: 'agilidade', nome: 'Velocidade andando com a mira', curto: 'Andar mirando', explica: 'A parte da sua velocidade normal que sobra enquanto você mira.', menorMelhor: false, valor: (a) => a.movimentoMira, texto: pct, delta: 'porcento' },
  { id: 'recarga', grupo: 'agilidade', nome: 'Recarga', curto: 'Recarregar', explica: 'Com bala ainda na arma.', menorMelhor: true, valor: (a) => a.recarga, texto: s, delta: 'unidade' },
  { id: 'recargaVazia', grupo: 'agilidade', nome: 'Recarga com a arma vazia', curto: 'Recarregar vazia', explica: 'Gastando o pente inteiro, a arma demora mais.', menorMelhor: true, valor: (a) => a.recargaVazia, texto: s, delta: 'unidade' },

  { id: 'minimapa', grupo: 'discricao', nome: 'Aparece no minimapa', curto: 'Aparece no minimapa', explica: 'Até que distância o seu tiro mostra você no minimapa dos inimigos.', menorMelhor: true, valor: (a) => a.minimapa, texto: m, delta: 'unidade' },
  { id: 'mundo', grupo: 'discricao', nome: 'Aparece na tela', curto: 'Aparece na tela', explica: 'Até que distância o seu tiro marca você na tela dos inimigos.', menorMelhor: true, valor: (a) => a.mundo, texto: m, delta: 'unidade' },
];

export const METRICA = new Map(METRICAS.map((x) => [x.id, x]));

export interface Mudanca {
  metrica: Metrica;
  antes: number;
  depois: number;
  melhora: boolean;
  /** "−6%", "−33 ms". */
  texto: string;
}

/** O que muda de uma montagem para a outra, do que mais ajuda ao que mais custa. */
export function mudancas(antes: ArmaMontada, depois: ArmaMontada): Mudanca[] {
  return METRICAS.flatMap((metrica) => {
    const a = metrica.valor(antes);
    const d = metrica.valor(depois);
    if (a === null || d === null || Math.abs(a - d) <= 1e-4 * Math.max(1, Math.abs(a))) return [];
    const sinal = d > a ? '+' : '−';
    const texto =
      metrica.delta === 'porcento' && a !== 0
        ? `${sinal}${numero(Math.abs((d - a) / a) * 100)}%`
        : (metrica.id === 'minimapa' || metrica.id === 'mundo') && d < 1
          ? 'some'
          : metrica.id === 'cabeca' || metrica.id === 'membros'
            ? metrica.texto(d)
            : `${sinal}${metrica.texto(Math.abs(d - a))}`;
    return [{ metrica, antes: a, depois: d, melhora: metrica.menorMelhor ? d < a : d > a, texto }];
  }).sort((x, y) => Number(y.melhora) - Number(x.melhora));
}

/** Vantagens de sim ou não. */
export const EXTRAS: Record<string, { nome: string; bom: boolean }> = {
  'atirar-correndo': { nome: 'Atira correndo', bom: true },
  'recarregar-mirando': { nome: 'Recarrega sem sair da mira', bom: true },
  'ciclar-mirando': { nome: 'Puxa o ferrolho sem sair da mira', bom: true },
  lanterna: { nome: 'Lanterna', bom: true },
  telemetro: { nome: 'Regula a mira pela distância', bom: true },
  'tremor-visual': { nome: 'A tela treme menos', bom: true },
  'so-no-semi': { nome: 'Só ajuda no modo semiautomático', bom: false },
};
