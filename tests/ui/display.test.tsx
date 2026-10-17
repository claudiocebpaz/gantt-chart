import { render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import {
  Alert,
  APP_NAME,
  AppLogo,
  Avatar,
  AvatarGroup,
  AvatarUpload,
  Card,
  EmptyState,
  Icon,
  ICON_NAMES,
  Page,
  PageHeader,
  ProgressBar,
  Spinner,
  Tag,
  avatarColor,
  describeUsers,
  PERSON_COLORS,
  useDocumentTitle,
  validateAvatarFile,
  type AvatarChange,
} from '@/ui';
import { renderUi } from './render';

const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function pngFile(name = 'foto.png'): File {
  const bytes = Uint8Array.from(atob(PNG_1PX), (c) => c.charCodeAt(0));
  return new File([bytes], name, { type: 'image/png' });
}

describe('Avatar', () => {
  it('sin foto muestra iniciales con color estable y nombre accesible', () => {
    renderUi(<Avatar user={{ id: 'u1', name: 'Ana Pérez' }} size={32} />);
    const avatar = screen.getByRole('img', { name: 'Ana Pérez' });
    expect(avatar.textContent).toBe('AP');
    expect(avatarColor('u1')).toBe(avatarColor('u1'));
  });

  it('color: las iniciales van en el color pedido (por ejemplo el de la persona en el Gantt), con texto blanco', () => {
    renderUi(<Avatar user={{ id: 'u1', name: 'Ana Pérez' }} color={PERSON_COLORS[1]} />);
    const initials = screen.getByRole('img', { name: 'Ana Pérez' }).querySelector('.wx-avatar-item')!;
    expect(getComputedStyle(initials).backgroundColor).toBe('rgb(194, 65, 12)');
    expect(getComputedStyle(initials).color).toBe('rgb(255, 255, 255)');
  });

  it('PERSON_COLORS: 10 colores distintos en hex', () => {
    expect(PERSON_COLORS).toHaveLength(10);
    expect(new Set(PERSON_COLORS).size).toBe(10);
    for (const c of PERSON_COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('con foto usa la imagen', () => {
    renderUi(<Avatar user={{ id: 'u1', name: 'Ana Pérez', avatarUrl: `data:image/png;base64,${PNG_1PX}` }} />);
    expect(screen.getByRole('img', { name: 'Ana Pérez' }).querySelector('img')).not.toBeNull();
  });

  it('decorativo no se anuncia', () => {
    const { container } = renderUi(<Avatar user={{ id: 'u1', name: 'Ana Pérez' }} decorative />);
    expect(screen.queryByRole('img', { name: 'Ana Pérez' })).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('AvatarGroup resume los nombres y limita la cantidad', () => {
    const users = ['Ana', 'Juan', 'Luz', 'Pía', 'Tomás'].map((name, i) => ({ id: `u${i}`, name }));
    renderUi(<AvatarGroup users={users} max={3} />);
    const group = screen.getByRole('img', { name: 'Ana, Juan, Luz y 2 más' });
    expect(group.textContent).toContain('+2');
    expect(describeUsers(['Ana'])).toBe('Ana');
    expect(describeUsers(['Ana', 'Juan'])).toBe('Ana y Juan');
  });
});

describe('AvatarUpload', () => {
  function Harness({ onChangeSpy }: { onChangeSpy: (c: AvatarChange) => void }) {
    const [value, setValue] = useState<AvatarChange>({ kind: 'keep' });
    return (
      <AvatarUpload
        user={{ id: 'u1', name: 'Ana Pérez' }}
        currentUrl={null}
        value={value}
        onChange={(c) => {
          setValue(c);
          onChangeSpy(c);
        }}
      />
    );
  }

  it('elegir una imagen informa el cambio y muestra la previsualización', async () => {
    const spy = vi.fn();
    const { container } = renderUi(<Harness onChangeSpy={spy} />);
    expect(screen.getByRole('button', { name: 'Subir foto' })).toBeTruthy();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(input, pngFile());
    const change = spy.mock.lastCall?.[0] as AvatarChange;
    expect(change.kind).toBe('set');
    expect(change.kind === 'set' && change.file.name).toBe('foto.png');
    await waitFor(() => expect(container.querySelector('.app-avatar-upload img')?.getAttribute('src')).toMatch(/^blob:/));
    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(spy).toHaveBeenLastCalledWith({ kind: 'remove' });
  });

  it('rechaza archivos que no son imagen o que pesan más de 5 MB', async () => {
    const spy = vi.fn();
    const { container } = renderUi(<Harness onChangeSpy={spy} />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    // `accept` filtra en el diálogo del sistema; se dispara el cambio a mano con un archivo inválido.
    const bad = new File(['hola'], 'notas.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [bad], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect((await screen.findByRole('alert')).textContent).toContain('JPG, PNG, WEBP o GIF de hasta 5 MB');
    expect(spy).not.toHaveBeenCalled();
    expect(validateAvatarFile(new File([new Uint8Array(6 * 1024 * 1024)], 'x.png', { type: 'image/png' }))).not.toBeNull();
    expect(validateAvatarFile(pngFile())).toBeNull();
  });
});

describe('Tag, Alert, EmptyState, Spinner, ProgressBar, Card, PageHeader', () => {
  it('Tag lleva texto y tono', () => {
    renderUi(<Tag tone="danger">Vencida</Tag>);
    expect(screen.getByText('Vencida').classList.contains('app-tag--danger')).toBe(true);
  });

  it('Alert danger se anuncia como alert; info como status', () => {
    renderUi(
      <>
        <Alert tone="danger" title="No pudimos guardar">
          Revisá tu conexión.
        </Alert>
        <Alert tone="info">Proyecto archivado.</Alert>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toContain('No pudimos guardar');
    expect(screen.getByRole('status').textContent).toContain('Proyecto archivado.');
  });

  it('EmptyState con título del nivel pedido, descripción y acciones', () => {
    renderUi(
      <EmptyState
        title="Todavía no hay proyectos"
        description="Creá el primero."
        headingLevel={1}
        actions={<button type="button">Nuevo proyecto</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Todavía no hay proyectos' })).toBeTruthy();
    expect(screen.getByText('Creá el primero.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nuevo proyecto' })).toBeTruthy();
  });

  it('Spinner anuncia su texto y respeta el delay', async () => {
    renderUi(<Spinner label="Cargando proyectos…" delay={50} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect((await screen.findByRole('status')).textContent).toBe('Cargando proyectos…');
  });

  it('ProgressBar expone valores ARIA y recorta a 0–100', () => {
    renderUi(<ProgressBar value={140} label="Avance de «Diseño»" showValue />);
    const bar = screen.getByRole('progressbar', { name: 'Avance de «Diseño»' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByText('100%')).toBeTruthy();
  });

  it('Page limita el ancho según la variante', () => {
    const { container } = renderUi(
      <Page width="narrow">
        <p>contenido</p>
      </Page>,
    );
    const page = container.querySelector<HTMLElement>('.app-page')!;
    expect(page.classList.contains('app-page--narrow')).toBe(true);
    expect(getComputedStyle(page).maxWidth).toBe('768px');
  });

  it('Card y PageHeader', () => {
    renderUi(
      <Card ariaLabel="Datos">
        <PageHeader title="Mi perfil" description="Tu nombre y tu foto." eyebrow="Cuenta" actions={<button type="button">Guardar</button>} />
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'Datos' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeTruthy();
    expect(screen.getByText('Tu nombre y tu foto.')).toBeTruthy();
  });
});

describe('Icon, logo y título', () => {
  it('Icon decorativo por defecto; con label se anuncia', () => {
    renderUi(
      <>
        <Icon name="plus" />
        <Icon name="sun" label="Tema claro" />
      </>,
    );
    expect(screen.getByRole('img', { name: 'Tema claro' })).toBeTruthy();
    expect(ICON_NAMES).toContain('plus');
  });

  it('cada ícono wxi existe en la fuente vendoreada', () => {
    const { container } = renderUi(
      <>
        {ICON_NAMES.map((name) => (
          <Icon key={name} name={name} />
        ))}
      </>,
    );
    for (const el of Array.from(container.querySelectorAll('i'))) {
      const content = getComputedStyle(el, '::before').content;
      expect(content, el.className).not.toBe('none');
    }
  });

  it('AppLogo y useDocumentTitle', () => {
    function Page() {
      useDocumentTitle('Mis tareas');
      return <AppLogo />;
    }
    render(<Page />);
    expect(screen.getByText(APP_NAME)).toBeTruthy();
    expect(document.title).toBe('Mis tareas · Gantt PM');
  });
});
