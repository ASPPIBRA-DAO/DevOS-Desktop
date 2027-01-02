import type {
  SocialField,
  SocialLinks,
  SaveSocialLinks,
  SocialFormValues,
  SocialFieldConfig,
} from './account-socials-helpers';

import React, { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { Form, Field } from 'src/shared/components/hook-form';

import {
  ALLOWED_HOSTS,
  SOCIAL_FIELDS,
  MAX_URL_LENGTH,
  createDefaultValues,
  normalizeSocialLinks,
  getSafeExternalSocialUrl,
} from './account-socials-helpers';

export type { SocialField, SocialLinks, SaveSocialLinks, SocialFormValues, SocialFieldConfig };
export {
  ALLOWED_HOSTS,
  SOCIAL_FIELDS,
  MAX_URL_LENGTH,
  createDefaultValues,
  normalizeSocialLinks,
  getSafeExternalSocialUrl,
};

// ----------------------------------------------------------------------

type Props = {
  socialLinks?: SocialLinks | null;
  onSave?: SaveSocialLinks;
  canSave?: boolean;
  isVaultLocked?: boolean;
  isActive?: boolean;
};

// ----------------------------------------------------------------------

export function AccountSocials({
  socialLinks,
  onSave,
  canSave = true,
  isVaultLocked = false,
  isActive = true,
}: Props) {
  const methods = useForm<SocialFormValues>({
    defaultValues: createDefaultValues(socialLinks),
    mode: 'onBlur',
  });

  const {
    handleSubmit,
    reset,
    control,
    setValue,
    clearErrors,
    setError,
    formState: { isSubmitting, dirtyFields },
  } = methods;

  const facebook = socialLinks?.facebook;
  const instagram = socialLinks?.instagram;
  const linkedin = socialLinks?.linkedin;
  const twitter = socialLinks?.twitter;

  const watchedValues = useWatch({ control });
  const hasUnsavedChanges = Object.keys(dirtyFields).length > 0;
  const isEditable = canSave && !isVaultLocked && !isSubmitting;

  // Sincroniza os valores quando as propriedades externas mudarem, preservando campos modificados
  useEffect(() => {
    reset(
      createDefaultValues({
        facebook,
        instagram,
        linkedin,
        twitter,
      }),
      {
        keepDirtyValues: true,
      }
    );
  }, [reset, facebook, instagram, linkedin, twitter]);

  // Limpa erros e descarta alterações não salvas ao trancar o cofre ou sair da aba
  useEffect(() => {
    if (isVaultLocked || !isActive) {
      clearErrors();
      reset(
        createDefaultValues({
          facebook,
          instagram,
          linkedin,
          twitter,
        })
      );
    }
  }, [isVaultLocked, isActive, clearErrors, reset, facebook, instagram, linkedin, twitter]);

  const handleClearField = (fieldName: SocialField) => {
    if (!isEditable) return;
    setValue(fieldName, '', { shouldDirty: true, shouldTouch: true });
    clearErrors(fieldName);
  };

  const handleDiscard = () => {
    clearErrors();
    reset(
      createDefaultValues({
        facebook,
        instagram,
        linkedin,
        twitter,
      })
    );
    toast.info('Alterações não salvas descartadas.');
  };

  const onSubmit = handleSubmit(async (submittedValues) => {
    if (isVaultLocked) {
      toast.error('O cofre está bloqueado. Desbloqueie a sessão antes de salvar.');
      return;
    }

    clearErrors();

    const { values, errors } = normalizeSocialLinks(submittedValues);
    const invalidFields = Object.keys(errors) as SocialField[];

    if (invalidFields.length > 0) {
      invalidFields.forEach((field) => {
        const message = errors[field];
        if (message) {
          setError(field, {
            type: 'validate',
            message,
          });
        }
      });
      toast.error('Verifique as URLs informadas antes de continuar.');
      return;
    }

    // Não simula uma operação de persistência inexistente
    if (!onSave) {
      toast.error('O serviço de salvamento ainda não foi configurado.');
      return;
    }

    try {
      await onSave(values);
      // Atualiza a referência inicial do formulário após o sucesso
      reset(values);
      toast.success('Redes sociais salvas com sucesso!');
    } catch {
      toast.error('Não foi possível salvar suas redes sociais. Tente novamente.');
    }
  });

  return (
    <Form methods={methods} onSubmit={onSubmit}>
      <Card sx={{ width: 1, p: 4, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 1, fontWeight: 800 }}>
          Presença Digital
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
          Conecte seus perfis profissionais (apenas URLs HTTPS oficiais com caminho de perfil) para
          exibição no diretório institucional.
        </Typography>

        {isVaultLocked && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            O cofre criptográfico está bloqueado. Desbloqueie sua sessão com a chave mestre para
            editar ou remover seus links de redes sociais.
          </Alert>
        )}

        {!onSave && !isVaultLocked && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            O serviço de salvamento ainda não está conectado. Os dados não poderão ser persistidos até
            que a integração com a API seja configurada.
          </Alert>
        )}

        {hasUnsavedChanges && !isVaultLocked && (
          <Alert severity="info" sx={{ mb: 3 }}>
            Existem alterações ainda não salvas no formulário.
          </Alert>
        )}

        <Stack spacing={3}>
          {SOCIAL_FIELDS.map((field) => {
            const currentValue = watchedValues[field.name] ?? '';
            const safeExternalUrl = getSafeExternalSocialUrl(field.name, currentValue);

            return (
              <Field.Text
                key={field.name}
                name={field.name}
                label={field.label}
                placeholder={field.placeholder}
                type="url"
                autoComplete="url"
                disabled={!isEditable}
                slotProps={{
                  htmlInput: {
                    spellCheck: false,
                    autoCorrect: 'off',
                    autoCapitalize: 'none',
                  },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <Iconify width={22} icon={field.icon} sx={{ color: field.color }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <Stack direction="row" spacing={0.25}>
                          {currentValue.trim().length > 0 && (
                            <Tooltip title={`Limpar ${field.label}`} arrow>
                              <span>
                                <IconButton
                                  type="button"
                                  size="small"
                                  disabled={!isEditable}
                                  aria-label={`Limpar ${field.label}`}
                                  onClick={() => handleClearField(field.name)}
                                >
                                  <Iconify icon="solar:close-circle-bold-duotone" width={18} />
                                </IconButton>
                              </span>
                            </Tooltip>
                          )}

                          <Tooltip
                            title={
                              safeExternalUrl
                                ? `Abrir ${field.label} em nova aba`
                                : `Informe uma URL HTTPS válida de ${field.label}`
                            }
                            arrow
                          >
                            <span>
                              <IconButton
                                component={safeExternalUrl ? 'a' : 'button'}
                                {...(safeExternalUrl
                                  ? {
                                      href: safeExternalUrl,
                                      target: '_blank',
                                      rel: 'noopener noreferrer',
                                    }
                                  : { type: 'button', disabled: true })}
                                edge="end"
                                size="small"
                                aria-label={`Abrir ${field.label}`}
                              >
                                <Iconify icon="solar:link-bold-duotone" width={18} />
                              </IconButton>
                            </span>
                          </Tooltip>
                        </Stack>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            );
          })}
        </Stack>

        <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end', mt: 4 }}>
          {hasUnsavedChanges && !isVaultLocked && (
            <Button
              type="button"
              variant="outlined"
              color="inherit"
              size="large"
              disabled={isSubmitting}
              startIcon={<Iconify icon="solar:restart-bold-duotone" />}
              onClick={handleDiscard}
              sx={{ fontWeight: 700 }}
            >
              Descartar
            </Button>
          )}

          <Button
            type="submit"
            variant="contained"
            disabled={!isEditable || !onSave || !hasUnsavedChanges}
            size="large"
            startIcon={<Iconify icon="solar:diskette-bold-duotone" />}
            sx={{ px: 4, fontWeight: 800 }}
          >
            {isSubmitting ? 'Salvando...' : 'Salvar Redes'}
          </Button>
        </Stack>
      </Card>
    </Form>
  );
}

export default AccountSocials;
