import { Link } from '@tanstack/react-router';
import { useId, useMemo } from 'react';
import type { ProjectSummary } from '@/store/projects';
import { AvatarGroup, avatarColor, Menu, Tag, type MenuEntry } from '@/ui';

export type ProjectAction = 'edit' | 'members' | 'archive' | 'unarchive';

export interface ProjectCardProps {
  project: ProjectSummary;
  /** Solo admins: menú "…" con Editar, Miembros y Archivar/Desarchivar. */
  onAction?: (action: ProjectAction, project: ProjectSummary) => void;
}

export function membersLabel(count: number): string {
  if (count === 0) return 'Sin miembros';
  return count === 1 ? '1 miembro' : `${count} miembros`;
}

/** Inicial del nombre para la marca de color de la tarjeta. */
function initial(name: string): string {
  const first = name.trim().codePointAt(0);
  return first === undefined ? '?' : String.fromCodePoint(first).toLocaleUpperCase('es');
}

/**
 * Tarjeta de proyecto (docs/ui-ux.md §6.5). Toda la tarjeta es el link al proyecto (el link del título se estira sobre
 * la tarjeta) y el menú de admin queda por encima, así no hay un botón dentro de un link.
 */
export function ProjectCard({ project, onAction }: ProjectCardProps) {
  const titleId = `${useId()}-title`;
  const items = useMemo<MenuEntry[]>(
    () => [
      { id: 'edit', label: 'Editar' },
      { id: 'members', label: 'Miembros' },
      { type: 'separator' },
      project.archived ? { id: 'unarchive', label: 'Desarchivar' } : { id: 'archive', label: 'Archivar' },
    ],
    [project.archived],
  );

  return (
    <article
      className={`projects-card${project.archived ? ' projects-card--archived' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="projects-card__head">
        <span
          className="projects-card__mark"
          style={project.archived ? undefined : { background: avatarColor(project.id) }}
          aria-hidden="true"
        >
          {initial(project.name)}
        </span>
        <h2 className="projects-card__title" id={titleId}>
          <Link to="/projects/$projectId" params={{ projectId: project.id }} className="projects-card__link" title={project.name}>
            {project.name}
          </Link>
        </h2>
        {onAction ? (
          <div className="projects-card__menu">
            <Menu
              label={`Opciones de «${project.name}»`}
              triggerIcon="dots-h"
              align="end"
              items={items}
              onSelect={(id) => onAction(id as ProjectAction, project)}
            />
          </div>
        ) : null}
      </div>
      {project.description ? (
        <p className="projects-card__description">{project.description}</p>
      ) : (
        <p className="projects-card__description projects-card__description--empty">Sin descripción</p>
      )}
      <div className="projects-card__footer">
        {project.members.length > 0 ? <AvatarGroup users={project.members} max={5} /> : null}
        <span className="projects-card__count">{membersLabel(project.members.length)}</span>
        {project.archived ? (
          <span className="projects-card__tag">
            <Tag>Archivado</Tag>
          </span>
        ) : null}
      </div>
    </article>
  );
}
