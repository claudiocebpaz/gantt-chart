// AGENTS §8.2, escalón 5: las clases internas de SVAR (`.wx-…`) se tocan solo en `src/gantt/overrides.css`, registradas
// en EXTENSIONS.md. El resto del CSS de `src/gantt` usa variables y clases propias. Los temas (`.wx-willow-theme`,
// `.wx-willow-dark-theme`) son el contenedor documentado de las variables, no una clase interna.
import { describe, expect, it } from 'vitest';

const sheets = import.meta.glob<string>('/src/gantt/**/*.css', { query: '?raw', import: 'default', eager: true });

/** Clases `.wx-…` usadas como selector (fuera de comentarios), sin las de tema. */
function internalClasses(css: string): string[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = code.match(/\.wx-[a-z0-9-]+/g) ?? [];
  return [...new Set(found.filter((c) => !/^\.wx-willow(-dark)?-theme$/.test(c)))];
}

describe('CSS sobre SVAR', () => {
  it('hay hojas que revisar (el glob encuentra el CSS de src/gantt)', () => {
    expect(Object.keys(sheets)).toContain('/src/gantt/overrides.css');
    expect(Object.keys(sheets)).toContain('/src/gantt/gantt.css');
  });

  it('las clases internas de SVAR viven solo en src/gantt/overrides.css', () => {
    const outside = Object.entries(sheets)
      .filter(([path]) => path !== '/src/gantt/overrides.css')
      .map(([path, css]) => ({ path, classes: internalClasses(css) }))
      .filter((s) => s.classes.length > 0);
    expect(outside).toEqual([]);
  });
});
