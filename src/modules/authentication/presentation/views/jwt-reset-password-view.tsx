import * as z from 'zod';
import { useForm } from 'react-hook-form';
import { varAlpha } from 'minimal-shared/utils';
import { zodResolver } from '@hookform/resolvers/zod';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Button from '@mui/material/Button';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { paths } from 'src/app/router/paths';
import { useRouter } from 'src/app/router/hooks';
import { RouterLink } from 'src/app/router/components';

import { toast } from 'src/shared/components/snackbar';
import { Iconify } from 'src/shared/components/iconify';
import { Form, Field, schemaUtils } from 'src/shared/components/hook-form';

import { PasswordIcon } from 'src/assets/icons';

import { getErrorMessage } from '../../utils/error-message';
import { IdentitySessionService } from '../../application/identity-session.service';

// ----------------------------------------------------------------------

export type ResetPasswordSchemaType = z.infer<typeof ResetPasswordSchema>;

export const ResetPasswordSchema = z.object({
  email: schemaUtils.email(),
});

// ----------------------------------------------------------------------

export function JwtResetPasswordView() {
  const theme = useTheme();
  const router = useRouter();

  const defaultValues: ResetPasswordSchemaType = {
    email: '',
  };

  const methods = useForm({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues,
  });

  const {
    handleSubmit,
    formState: { isSubmitting },
  } = methods;

  const onSubmit = handleSubmit(async (data) => {
    try {
      await IdentitySessionService.forgotPassword(data.email);
      toast.success('Se o e-mail existir, enviaremos o link.');
      router.push(paths.auth.jwt.updatePassword);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  });

  const renderForm = () => (
    <Box sx={{ gap: 3, display: 'flex', flexDirection: 'column' }}>
      <Field.Text
        name="email"
        label="E-mail de Recuperação"
        placeholder="usuario@mundodigital.com"
        autoFocus
        slotProps={{
          inputLabel: {
            shrink: true,
            sx: {
              fontFamily: 'var(--font-orbitron), sans-serif',
              fontWeight: 600,
              color: 'var(--palette-primary-main)',
            },
          },
          input: {
            sx: {
              borderRadius: 1,
              bgcolor: varAlpha(theme.vars.palette.background.paperChannel, 0.72),
              '& input': {
                fontFamily: 'var(--font-orbitron), sans-serif',
                color: theme.vars.palette.text.primary,
                '&:-webkit-autofill': {
                  WebkitBoxShadow: `0 0 0 100px ${theme.vars.palette.background.paper} inset`,
                  WebkitTextFillColor: theme.vars.palette.text.primary,
                  transition: 'background-color 5000s ease-in-out 0s',
                },
              },
              '& fieldset': { borderColor: theme.vars.borders.institutional },
              '&:hover fieldset': { borderColor: `${theme.vars.palette.primary.main} !important` },
              '&.Mui-focused fieldset': { borderColor: `${theme.vars.palette.primary.main} !important` },
            },
          },
        }}
      />

      <Button
        fullWidth
        size="large"
        type="submit"
        variant="contained"
        loading={isSubmitting}
        sx={{
          height: 60,
          fontSize: 18,
          fontFamily: 'var(--font-orbitron), sans-serif',
          fontWeight: 900,
          letterSpacing: '0.15em',
          textTransform: 'uppercase',
          bgcolor: varAlpha(theme.vars.palette.background.paperChannel, 0.9),
          color: 'var(--palette-text-primary)',
          position: 'relative',
          border: 'none',
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            padding: '1.5px',
            background: `linear-gradient(180deg, 
              ${theme.vars.palette.primary.main} 0%, 
              ${varAlpha(theme.vars.palette.common.whiteChannel, 0.05)} 50%, 
              ${theme.vars.palette.primary.dark} 100%
            )`,
            WebkitMask:
              'linear-gradient(rgb(255 255 255) 0 0) content-box, linear-gradient(rgb(255 255 255) 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
            pointerEvents: 'none',
          },
          transition: theme.transitions.create(['all']),
          '&:hover': {
            bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.12),
            transform: 'scale(1.03)',
            boxShadow: `0 0 25px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.4)}`,
          },
        }}
      >
        ENVIAR SOLICITAÇÃO
      </Button>
    </Box>
  );

  return (
    <Box
      sx={{
        width: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
      }}
    >
      <Box sx={{ mb: 2, textAlign: 'center' }}>
        <Box sx={{ mb: 3, display: 'flex', justifyContent: 'center' }}>
          <PasswordIcon
            sx={{
              width: 64,
              height: 64,
              color: 'var(--palette-primary-main)',
              filter: `drop-shadow(0 0 15px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.4)})`,
            }}
          />
        </Box>
        <Typography
          variant="h5"
          sx={{
            color: 'var(--palette-primary-main)',
            mb: 1,
            fontWeight: 900,
            fontFamily: 'var(--font-orbitron), sans-serif',
          }}
        >
          ESQUECEU A SENHA?
        </Typography>
        <Typography variant="body2" sx={{ color: 'var(--palette-text-secondary)', fontSize: 13 }}>
          Insira o e-mail associado à sua conta e enviaremos um link de recuperação.
        </Typography>
      </Box>

      <Form methods={methods} onSubmit={onSubmit}>
        {renderForm()}
      </Form>

      <Box sx={{ mt: 2, textAlign: 'center' }}>
        <Link
          component={RouterLink}
          href={paths.auth.jwt.signIn}
          sx={{
            color: 'primary.main',
            fontWeight: 800,
            fontFamily: 'var(--font-orbitron), sans-serif',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            fontSize: 13,
          }}
        >
          <Iconify icon="eva:arrow-ios-back-fill" />
          VOLTAR PARA O LOGIN
        </Link>
      </Box>
    </Box>
  );
}
