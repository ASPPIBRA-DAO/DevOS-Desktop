import './postfeed-native.css';

import type { UserPostMediaItem } from './types';

import React, { useId, useRef, useState, useEffect } from 'react';

import { toast } from 'src/shared/components/snackbar';

import { PostfeedIcon, POSTFEED_SURFACE_VARS } from './postfeed-diamond';
import {
  MAX_POST_LENGTH,
  sanitizeFeedText,
  createFeedEntityId,
  MAX_FILES_PER_POST,
  validatePostMediaFile,
  MEDIA_ACCEPT_ATTRIBUTE,
} from './profile-feed-storage';

// ----------------------------------------------------------------------

type Props = {
  onPost?: (content: string, mediaItems?: UserPostMediaItem[]) => void;
  inputRef?: React.Ref<HTMLTextAreaElement>;
  disabled?: boolean;
};

export function ProfilePostInput({ onPost, inputRef, disabled = false }: Props) {
  const textareaId = useId();
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [content, setContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  useEffect(() => {
    if (disabled) {
      setContent('');
      setSelectedFiles([]);
    }
  }, [disabled]);

  const assignTextareaRef = (node: HTMLTextAreaElement | null) => {
    localTextareaRef.current = node;
    if (typeof inputRef === 'function') {
      inputRef(node);
    } else if (inputRef && 'current' in inputRef) {
      (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
    }
  };

  const handleFilesChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) {
      event.target.value = '';
      return;
    }

    const incomingFiles = Array.from(event.target.files ?? []);
    const validFiles: File[] = [];

    incomingFiles.forEach((file) => {
      const check = validatePostMediaFile(file);
      if (!check.valid) {
        toast.error(check.reason);
        return;
      }

      validFiles.push(file);
    });

    setSelectedFiles((prev) => {
      const room = Math.max(0, MAX_FILES_PER_POST - prev.length);
      if (validFiles.length > room) {
        toast.warning(`Limite de ${MAX_FILES_PER_POST} arquivos por publicação.`);
      }
      return [...prev, ...validFiles.slice(0, room)];
    });

    event.target.value = '';
  };

  const handleRemoveFile = (targetFile: File) => {
    if (disabled) return;
    setSelectedFiles((prev) => prev.filter((item) => item !== targetFile));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;

    const sanitized = sanitizeFeedText(content, MAX_POST_LENGTH, true);

    if (!sanitized && selectedFiles.length === 0) {
      toast.warning('Escreva uma mensagem ou adicione uma imagem/vídeo.');
      localTextareaRef.current?.focus();
      return;
    }

    const mediaItems: UserPostMediaItem[] = selectedFiles.map((file) => ({
      id: createFeedEntityId(),
      url: URL.createObjectURL(file),
      type: file.type.toLowerCase().startsWith('video/') ? 'video' : 'image',
      name: file.name,
    }));

    onPost?.(sanitized, mediaItems);
    setContent('');
    setSelectedFiles([]);

    if (mediaItems.length > 0) {
      toast.info(
        'Publicação adicionada ao mural local. Os anexos de mídia ficam visíveis apenas nesta sessão.'
      );
    } else {
      toast.success('Publicação adicionada ao mural local.');
    }
  };

  const isCounterWarning = content.length > MAX_POST_LENGTH * 0.9;

  return (
    <article
      className="devos-native-card postfeed-card postfeed-card--composer"
      data-component="network-composer"
      data-zone="outer-shell"
      style={POSTFEED_SURFACE_VARS}
    >
      <div className="card__inlay" data-zone="inlay-frame">
        <div className="card__diamond" aria-hidden="true" />

        <header className="card__header carbon-slot" data-zone="header-slot">
          <div className="pf-identity">
            <div className="pf-identity__icon" aria-hidden="true">
              <PostfeedIcon name="edit" />
            </div>
            <div>
              <div className="pf-identity__title">Mural do Titular</div>
              <div className="pf-identity__subtitle">NOTAS E ATUALIZAÇÕES LOCAIS</div>
            </div>
          </div>

          <div className="pf-badge">
            <PostfeedIcon name="shield" />
            <span>Mural Local</span>
          </div>
        </header>

        <hr className="card__divider" />

        <form className="composer__form" onSubmit={handleSubmit}>
          <div className="card__body composer__body" data-zone="body-slot">
            <div className="composer__field">
              <label htmlFor={textareaId} className="pf-sr-only">
                Texto da publicação
              </label>
              <textarea
                ref={assignTextareaRef}
                id={textareaId}
                className="composer__input"
                maxLength={MAX_POST_LENGTH}
                disabled={disabled}
                placeholder={
                  disabled
                    ? 'Desbloqueie o cofre para escrever no mural local...'
                    : 'Registre uma nota ou atualização no seu mural local...'
                }
                value={content}
                onChange={(event) => setContent(event.target.value)}
              />
            </div>

            {selectedFiles.length > 0 && (
              <div className="composer__attachments" aria-live="polite">
                {selectedFiles.map((file, idx) => {
                  const kind = file.type.toLowerCase().startsWith('video/') ? 'Vídeo' : 'Imagem';
                  return (
                    <span key={`${file.name}-${file.lastModified}-${idx}`} className="pf-chip">
                      <span>
                        {kind}: {file.name}
                      </span>
                      <button
                        type="button"
                        className="pf-chip__remove"
                        disabled={disabled}
                        aria-label={`Remover ${file.name}`}
                        onClick={() => handleRemoveFile(file)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <footer className="card__footer carbon-slot composer__footer" data-zone="footer-slot">
            <div className="composer__actions">
              <button
                className="pf-btn pf-btn--carbon pf-btn--pill"
                type="button"
                disabled={disabled}
                onClick={() => mediaInputRef.current?.click()}
              >
                <span className="pf-btn__icon pf-btn__icon--image" aria-hidden="true">
                  <PostfeedIcon name="image" />
                </span>
                <span>Imagem/Vídeo</span>
              </button>

              <button
                className="pf-btn pf-btn--carbon pf-btn--pill"
                type="button"
                disabled
                title="Disponível em breve"
                aria-label="Transmissão ao vivo disponível em breve"
              >
                <span className="pf-btn__icon pf-btn__icon--live" aria-hidden="true">
                  <PostfeedIcon name="video" />
                </span>
                <span>Transmissão (Em breve)</span>
              </button>

              <input
                ref={mediaInputRef}
                type="file"
                accept={MEDIA_ACCEPT_ATTRIBUTE}
                multiple
                hidden
                disabled={disabled}
                onChange={handleFilesChange}
              />
            </div>

            <div className="composer__submit">
              <span
                className={`composer__counter${isCounterWarning ? ' is-warning' : ''}`}
                aria-live="polite"
              >
                {content.length}/{MAX_POST_LENGTH}
              </span>

              <button className="pf-btn pf-btn--primary" type="submit" disabled={disabled}>
                <span>Publicar</span>
                <PostfeedIcon name="send" />
              </button>
            </div>
          </footer>
        </form>
      </div>
    </article>
  );
}
