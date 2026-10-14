import { useEffect, useId, useRef, useState } from 'react';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Icon } from './Icon';

/** Cambio pendiente de la foto: dejarla como está, reemplazarla o quitarla. */
export type AvatarChange = { kind: 'keep' } | { kind: 'set'; file: File } | { kind: 'remove' };

export const AVATAR_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export interface AvatarUploadProps {
  /** Para las iniciales y el color cuando no hay foto. */
  user: { id: string; name: string };
  /** Foto guardada actualmente (URL del thumb grande), o null. */
  currentUrl: string | null;
  value: AvatarChange;
  onChange: (change: AvatarChange) => void;
  disabled?: boolean;
}

/** Valida tipo y tamaño. Devuelve el mensaje de error o null. */
export function validateAvatarFile(file: File): string | null {
  const okType = (AVATAR_ACCEPTED_TYPES as readonly string[]).includes(file.type);
  if (!okType || file.size > AVATAR_MAX_BYTES) {
    return 'Elegí una imagen JPG, PNG, WEBP o GIF de hasta 5 MB.';
  }
  return null;
}

/**
 * Foto de perfil con previsualización. No sube nada: informa el cambio pendiente y la pantalla lo guarda.
 */
export function AvatarUpload({ user, currentUrl, value, onChange, disabled }: AvatarUploadProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Libera la URL de la previsualización cuando cambia o al desmontar.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const shownUrl =
    value.kind === 'set' && preview?.file === value.file ? preview.url : value.kind === 'remove' ? null : currentUrl;
  const hasPhoto = Boolean(shownUrl);

  function pick(file: File | undefined) {
    if (!file) return;
    const problem = validateAvatarFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPreview({ file, url: URL.createObjectURL(file) });
    onChange({ kind: 'set', file });
  }

  return (
    <div className="app-avatar-upload">
      <Avatar user={{ ...user, avatarUrl: shownUrl }} size={96} decorative />
      <div className="app-avatar-upload__body">
        <div className="app-avatar-upload__actions">
          <input
            ref={inputRef}
            id={inputId}
            className="app-visually-hidden"
            type="file"
            accept={AVATAR_ACCEPTED_TYPES.join(',')}
            disabled={disabled}
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              pick(event.target.files?.[0]);
              // Permite volver a elegir el mismo archivo.
              event.target.value = '';
            }}
          />
          <Button icon="camera" disabled={disabled} onClick={() => inputRef.current?.click()}>
            {hasPhoto ? 'Cambiar foto' : 'Subir foto'}
          </Button>
          {hasPhoto ? (
            <Button
              variant="ghost"
              disabled={disabled}
              onClick={() => {
                setError(null);
                onChange({ kind: 'remove' });
              }}
            >
              Quitar
            </Button>
          ) : value.kind !== 'keep' ? (
            <Button variant="ghost" disabled={disabled} onClick={() => onChange({ kind: 'keep' })}>
              Deshacer
            </Button>
          ) : null}
        </div>
        {error ? (
          <p className="app-avatar-upload__error" role="alert">
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </p>
        ) : (
          <p className="app-avatar-upload__hint">JPG, PNG, WEBP o GIF, hasta 5 MB.</p>
        )}
      </div>
    </div>
  );
}
