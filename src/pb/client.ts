// PROVISORIO (Fase 4): la Fase 3 es dueña de este archivo y en el merge gana su versión.
// Tiene exactamente la forma acordada para que el store de la Fase 4 pueda importar el singleton.
import PocketBase from 'pocketbase';

export const pb = new PocketBase('/');
