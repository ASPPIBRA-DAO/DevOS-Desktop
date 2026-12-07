import './postfeed-native.css';

import type { UserPostMediaItem } from './types';

import React, { useId, useRef, useState } from 'react';

import { toast } from 'src/shared/components/snackbar';

import { PostfeedIcon, POSTFEED_SURFACE_VARS } from './postfeed-diamond';

// ----------------------------------------------------------------------

const MAX_POST_LENGTH = 280;
const MAX_FILES = 4;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

type Props = {
  onPost?: (content: string, mediaItems?: UserPostMediaItem[]) => void;
  inputRef?: React.Ref<HTMLTextAreaElement>;
};

function createAttachmentId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

export function ProfilePostInput({ onPost, inputRef }: Props) {
  const textareaId = useId();
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [content, setContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const assignTextareaRef = (node: HTMLTextAreaElement | null) => {
    localTextareaRef.current = node;
    if (typeof inputRef === 'function') {
      inputRef(node);
    } else if (inputRef && 'current' in inputRef) {
      (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
    }
  };

  const handleFilesChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const incomingFiles = Array.from(event.target.files ?? []);
    const validFiles: File[] = [];

    incomingFiles.forEach((file) => {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');

      if (!isImage && !isVideo) {
        toast.error(`"${file.name}": formato não suportado.`);
        return;
      }

      const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.size > maxBytes) {
        toast.error(`"${file.name}" excede ${maxBytes / (1024 * 1024)} MB.`);
        return;
      }

      validFiles.push(file);
    });

    setSelectedFiles((prev) => {
      const room = Math.max(0, MAX_FILES - prev.length);
      if (validFiles.length > room) {
        toast.warning(`Limite de ${MAX_FILES} arquivos por publicação.`);
      }
      return [...prev, ...validFiles.slice(0, room)];
    });

    event.target.value = '';
  };

  const handleRemoveFile = (targetFile: File) => {
    setSelectedFiles((prev) => prev.filter((item) => item !== targetFile));
  };

  const handleStartLive = () => {
    toast.info('Para iniciar uma transmissão ao vivo, conecte um serviço de streaming ao projeto.');
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = content.trim();

    if (!trimmed && selectedFiles.length === 0) {
      toast.warning('Escreva uma mensagem ou adicione uma imagem/vídeo.');
      localTextareaRef.current?.focus();
      return;
    }

    const mediaItems: UserPostMediaItem[] = selectedFiles.map((file) => ({
      id: createAttachmentId(),
      url: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : 'image',
      name: file.name,
    }));

    onPost?.(trimmed, mediaItems);
    setContent('');
    setSelectedFiles([]);
    toast.success('Publicação adicionada ao mural.');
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
              <div className="pf-identity__title">Comunicado na Rede</div>
              <div className="pf-identity__subtitle">ATUALIZAÇÕES DA REDE</div>
            </div>
          </div>

          <div className="pf-badge">
            <PostfeedIcon name="shield" />
            <span>Público • DAO</span>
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
                placeholder="Compartilhe uma atualização ou comunicado com a rede..."
                value={content}
                onChange={(event) => setContent(event.target.value)}
              />
            </div>

            {selectedFiles.length > 0 && (
              <div className="composer__attachments" aria-live="polite">
                {selectedFiles.map((file, idx) => {
                  const kind = file.type.startsWith('video/') ? 'Vídeo' : 'Imagem';
                  return (
                    <span key={`${file.name}-${file.lastModified}-${idx}`} className="pf-chip">
                      <span>
                        {kind}: {file.name}
                      </span>
                      <button
                        type="button"
                        className="pf-chip__remove"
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
                title="Em breve: requer serviço de streaming"
                onClick={handleStartLive}
              >
                <span className="pf-btn__icon pf-btn__icon--live" aria-hidden="true">
                  <PostfeedIcon name="video" />
                </span>
                <span>Transmissão</span>
              </button>

              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                hidden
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

              <button className="pf-btn pf-btn--primary" type="submit">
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
