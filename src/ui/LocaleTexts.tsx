import { Locale } from '@svar-ui/react-core';
import type { ReactNode } from 'react';

/** Textos traducidos por grupo: `{ grupo: { 'Texto original': 'Traducción' } }`. */
export type LocaleTextGroups = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface LocaleTextsProps {
  /** Textos para el subárbol. Pasá una constante de módulo: un objeto nuevo en cada render re-calcula el locale. */
  texts: LocaleTextGroups;
  children: ReactNode;
}

/**
 * Suma textos traducidos de un componente de la librería de abajo para un subárbol, sobre el locale `es` de
 * `AppProviders` (lo que no se pasa sigue igual). Lo usa `/src/gantt` para los textos del Gantt y la grilla.
 */
export function LocaleTexts({ texts, children }: LocaleTextsProps) {
  return <Locale words={texts}>{children}</Locale>;
}
