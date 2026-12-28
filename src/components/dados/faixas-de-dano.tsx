import type { Faixa } from '@/lib/mecanicas';
import { numero } from '@/lib/metricas';

/*
 * A régua de distância.
 *
 * O eixo é a raiz quadrada da distância: a briga acontece quase toda nos
 * primeiros trinta metros, e numa escala comum eles ficariam espremidos num
 * canto enquanto cem metros vazios tomariam a tela.
 */
const posicao = (metros: number, maximo: number) => Math.sqrt(Math.min(metros, maximo) / maximo) * 100;

/** Quanto menos tiros, mais forte a cor; a letra troca para continuar legível. */
function corDaFaixa(tiros: number, menor: number, maior: number) {
  const forca = maior === menor ? 1 : 1 - (tiros - menor) / (maior - menor);
  const mistura = Math.round(16 + forca * 74);
  return { fundo: `color-mix(in oklab, var(--accent) ${mistura}%, var(--surface-raised))`, letra: mistura > 58 ? '#0b0b0e' : 'var(--text)' };
}

export function FaixasDeDano({ faixas, maximo, distancia, compacta = false }: { faixas: Faixa[]; maximo: number; distancia?: number; compacta?: boolean }) {
  const visiveis = faixas.filter((f) => f.de < maximo);
  const menor = Math.min(...visiveis.map((f) => f.tiros));
  const maior = Math.max(...visiveis.map((f) => f.tiros));
  const descricao = visiveis
    .map((f) => `${f.ate === null || f.ate >= maximo ? `a partir de ${f.de} metros` : `de ${f.de} a ${f.ate} metros`}, ${f.tiros} ${f.tiros === 1 ? 'tiro' : 'tiros'}`)
    .join('; ');

  return (
    <div role="img" aria-label={`Tiros para matar: ${descricao}.`} className="relative">
      <div className={`flex w-full gap-[2px] ${compacta ? 'h-9' : 'h-[72px]'}`}>
        {/* A `key` é a posição: a faixa que muda de tamanho estica, em vez de dar lugar a outra. */}
        {visiveis.map((f, i) => {
          const ate = Math.min(f.ate ?? maximo, maximo);
          const largura = posicao(ate, maximo) - posicao(f.de, maximo);
          const cor = corDaFaixa(f.tiros, menor, maior);
          return (
            <div key={i} className="faixa-viva flex min-w-0 flex-col items-center justify-center overflow-hidden px-0.5 text-center" style={{ width: `${largura}%`, background: cor.fundo, color: cor.letra }}>
              <span className={`font-display leading-none font-bold tabular-nums ${compacta ? 'text-base' : 'text-2xl'}`}>{f.tiros}</span>
              {!compacta && largura > 11 && (
                <span className="mt-0.5 truncate text-[12px] leading-tight tabular-nums">{f.tiros === 1 ? 'na hora' : `${numero(f.ttk)} ms`}</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="relative mt-1 h-4 text-[11px] tabular-nums" style={{ color: 'var(--text-dim)' }}>
        {[...new Set([0, ...visiveis.slice(1).map((f) => f.de), maximo])]
          // Marca colada na anterior não se lê; a do fim da régua tem preferência.
          .filter((m, i, todas) => m === 0 || m === maximo || (posicao(m, maximo) < (compacta ? 86 : 94) && posicao(m, maximo) - posicao(todas[i - 1] ?? 0, maximo) > (compacta ? 9 : 5)))
          .map((m) => (
            <span key={m} className="absolute" style={m === 0 ? { left: 0 } : m === maximo ? { right: 0 } : { left: `${posicao(m, maximo)}%`, transform: 'translateX(-50%)' }}>
              {m}{m === maximo ? ' m' : ''}
            </span>
          ))}
      </div>

      {distancia !== undefined && (
        <span aria-hidden className="faixa-viva pointer-events-none absolute -top-1 w-[2px]" style={{ left: `${posicao(distancia, maximo)}%`, height: 80, background: 'var(--text)', boxShadow: '0 0 0 1px rgb(0 0 0 / 0.5)' }} />
      )}
    </div>
  );
}
