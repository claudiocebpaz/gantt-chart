// El paquete no trae tipos: la declaración ambiental se referencia acá para que la vean todos los tsconfig
// (app y tests) que importan este archivo.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./internal/svar-core-locales.d.ts" />
/**
 * Textos en español para SVAR Core (calendario, botones de modal, listas vacías).
 * Base: el paquete `es` de @svar-ui/core-locales, con ajustes de vocabulario (docs/ui-ux.md §9).
 * Los textos de Gantt y Grid los agrega la Fase 5 con otro <Locale>.
 */
import { es } from '@svar-ui/core-locales';

export const esCoreWords = {
  ...es,
  lang: 'es-AR',
  core: {
    ...es.core,
    ok: 'Aceptar',
    cancel: 'Cancelar',
    'No data': 'Sin resultados',
  },
  calendar: {
    ...es.calendar,
    // "Reinicio" en el paquete original.
    clear: 'Borrar',
    today: 'Hoy',
    done: 'Listo',
  },
  formats: {
    ...es.formats,
    dateFormat: '%d/%m/%Y',
  },
};
