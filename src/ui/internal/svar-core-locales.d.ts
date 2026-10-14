// @svar-ui/core-locales 2.6.1 se publica sin tipos. Forma tomada de `locales/es.js` del paquete.
declare module '@svar-ui/core-locales' {
  export interface SvarCoreLocale {
    lang: string;
    core: Record<string, string>;
    calendar: {
      monthFull: string[];
      monthShort: string[];
      dayFull: string[];
      dayShort: string[];
      hours: string;
      minutes: string;
      done: string;
      clear: string;
      today: string;
      weekStart: number;
      clockFormat: number;
      am?: string[];
      pm?: string[];
    };
    formats: Record<string, string>;
  }

  export const en: SvarCoreLocale;
  export const es: SvarCoreLocale;
}
