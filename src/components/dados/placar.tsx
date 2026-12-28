import { BOM, RUIM } from './blocos';
import type { Quesito } from '@/lib/mecanicas-dados';

/** Onde a arma fica entre as da categoria: um risco para cada uma, a da página em destaque. */
export function Placar({ quesitos, id, categoria }: { quesitos: Quesito[]; id: string; categoria: string }) {
  // Quesito em que a categoria inteira empata não compara nada: vira uma frase.
  const empata = (q: Quesito) => q.valores.every((v) => Math.abs(v.valor - q.valores[0].valor) <= 1e-6);
  const iguais = quesitos.filter(empata);
  return (
    <>
    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {quesitos.filter((q) => !empata(q)).map((q) => {
        const esta = q.valores.find((v) => v.id === id)!;
        const melhores = q.valores.filter((v) => v.valor < esta.valor - 1e-6).length;
        const empates = q.valores.filter((v) => Math.abs(v.valor - esta.valor) <= 1e-6).length - 1;
        const min = Math.min(...q.valores.map((v) => v.valor));
        const max = Math.max(...q.valores.map((v) => v.valor));
        // Da esquerda (pior) para a direita (melhor).
        const pos = (v: number) => (3 + (1 - (v - min) / (max - min)) * 94);
        const total = q.valores.length;
        const lugar = `${melhores + 1}ª de ${total}${empates ? `, empatada com ${empates}` : ''}`;
        const terco = melhores / total;
        const cor = terco < 1 / 3 ? BOM : terco < 2 / 3 ? 'var(--text)' : RUIM;
        return (
          <div key={q.id}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">{q.nome}</span>
              <span className="shrink-0 text-[13px] tabular-nums" style={{ color: cor }}>{lugar}</span>
            </div>
            <div role="img" aria-label={`${q.nome}: ${esta.texto}. ${lugar} em ${categoria}.`} className="relative my-1 h-4" style={{ background: 'linear-gradient(to right, transparent, var(--border-soft))' }}>
              <span aria-hidden className="absolute inset-x-0 top-1/2 h-px" style={{ background: 'var(--border)' }} />
              {q.valores.filter((v) => v.id !== id).map((v) => (
                <span key={v.id} aria-hidden className="absolute top-1/2 h-2 w-[2px] -translate-x-1/2 -translate-y-1/2" style={{ left: `${pos(v.valor)}%`, background: 'var(--text-dim)' }} />
              ))}
              <span aria-hidden className="absolute top-0 h-4 w-[5px] -translate-x-1/2" style={{ left: `${pos(esta.valor)}%`, background: 'var(--accent)' }} />
            </div>
            <p className="text-[12px] leading-snug" style={{ color: 'var(--text-dim)' }}>
              <span style={{ color: 'var(--text-soft)' }}>{esta.texto}.</span> {q.explica}
            </p>
          </div>
        );
      })}
    </div>
    {iguais.length > 0 && (
      <p className="mt-3 text-[13px]" style={{ color: 'var(--text-soft)' }}>
        Todas empatam em: {iguais.map((q) => `${q.nome.toLowerCase()} (${q.valores[0].texto})`).join(', ')}.
      </p>
    )}
    </>
  );
}
