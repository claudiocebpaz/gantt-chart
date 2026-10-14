// Limpieza de los datos del cliente al cerrar sesión: otra cuenta que entra en la misma pestaña no
// tiene que ver, ni por un instante, lo que había cargado la anterior.
import { useHistory } from './history';
import { useMyTasks } from './myTasks';
import { useNotifications } from './notifications';
import { useProject } from './project';
import { useProjects } from './projects';
import { useUsers } from './users';

/**
 * Deja todos los slices de datos en su estado inicial: cierra el proyecto abierto (con su sync
 * engine y sus suscripciones realtime), vacía historial, "Mis tareas", proyectos y usuarios
 * (descartando las cargas en curso) y borra los avisos. La sesión (`useSession`) no se toca.
 *
 * Es sincrónica para el estado: al volver, los stores ya están vacíos. La promesa termina cuando
 * el engine terminó de cerrarse.
 */
export function resetDataStores(): Promise<void> {
  const closing = useProject.getState().close();
  useHistory.getState().reset();
  useMyTasks.getState().reset();
  useProjects.getState().reset();
  useUsers.getState().reset();
  useNotifications.getState().clear();
  return closing;
}
