import { useNavigate } from 'react-router';
import { varAlpha } from 'minimal-shared/utils';
import React, { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Tooltip from '@mui/material/Tooltip';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import DialogTitle from '@mui/material/DialogTitle';
import { alpha, useTheme } from '@mui/material/styles';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import InputAdornment from '@mui/material/InputAdornment';

import { paths } from 'src/app/router/paths';

import { Iconify } from 'src/shared/components/iconify';


// ----------------------------------------------------------------------

export type ModuleStatus = 'active' | 'soon' | 'restricted';
export type ModuleCategory = 'operacional' | 'gestao';

export interface ModuleCardItem {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  fileTag: string;
  route: string;
  destinationPath?: string;
  status: ModuleStatus;
  statusLabel: string;
  category: ModuleCategory;
  icon: string;
  accent: 'cyan' | 'amber' | 'magenta';
  badges?: string[];
  features?: string[];
}

export const BANKING_MODULES: ModuleCardItem[] = [
  {
    id: 'overview',
    title: 'Visão Geral Bancária',
    subtitle: 'Overview',
    description:
      'Painel executivo consolidado com balanço, despesas e carrossel de transferência rápida.',
    fileTag: 'overview-banking-view.tsx',
    route: '/banking',
    destinationPath: paths.devos.wallets,
    status: 'active',
    statusLabel: 'Ativo',
    category: 'operacional',
    icon: 'solar:widget-5-bold-duotone',
    accent: 'cyan',
    features: ['Balanço consolidado multimoeda', 'Métricas de fluxo de caixa', 'Atalhos de remessa instantânea'],
  },
  {
    id: 'conta',
    title: 'Saldos & Custódia',
    subtitle: 'Conta e Assets',
    description:
      'Gestão patrimonial global, privacidade de saldos e sub-ledger de cripto e moedas fiduciárias.',
    fileTag: 'conta-view.tsx',
    route: '/banking/conta',
    status: 'active',
    statusLabel: 'Ativo',
    category: 'gestao',
    icon: 'solar:wallet-money-bold-duotone',
    accent: 'cyan',
    features: ['Cofre criptográfico seguro (BIP-39/BIP-44)', 'Privacidade de saldos on/off', 'Sub-ledger fiduciário pt-BR'],
  },
  {
    id: 'cartoes',
    title: 'Central Operacional de Cartões',
    subtitle: 'Cartões Físicos e Virtuais',
    description:
      'Gestão visual de cartões com autenticação Step-Up, cartões descartáveis e limites.',
    fileTag: 'banking-cartoes-view.tsx',
    route: '/banking/cartoes',
    status: 'active',
    statusLabel: 'Ativo',
    category: 'operacional',
    icon: 'solar:card-bold-duotone',
    accent: 'cyan',
    features: ['Cartões virtuais dinâmicos', 'Autenticação 3D Secure / Step-Up', 'Controle dinâmico de limites por categoria'],
  },
  {
    id: 'rede',
    title: 'Rede & Afiliados',
    subtitle: 'Programa de Indicação & DAO',
    description:
      'Grafo hierárquico de rede, fluxo de comissões multimoeda e governança DAO.',
    fileTag: 'banking-rede-view.tsx',
    route: '/banking/rede',
    status: 'active',
    statusLabel: 'Ativo',
    category: 'gestao',
    icon: 'solar:users-group-two-rounded-bold-duotone',
    accent: 'cyan',
    features: ['Árvore genealógica de afiliados', 'Comissionamento em tempo real', 'Votações de tesouraria da DAO'],
  },
  {
    id: 'transacoes',
    title: 'Extrato e Auditoria',
    subtitle: 'Transações & Ledger',
    description:
      'Livro-razão auditável e trilha de auditoria em conformidade rigorosa com a LGPD.',
    fileTag: 'banking-transacoes-view.tsx',
    route: '/banking/transacoes',
    destinationPath: paths.devos.ledger,
    status: 'active',
    statusLabel: 'Ativo',
    category: 'gestao',
    icon: 'solar:document-text-bold-duotone',
    accent: 'cyan',
    features: ['Extrato bancário autenticado com hash', 'Exportação em PDF/CSV/Typst', 'Pesquisa instantânea por associado'],
  },
  {
    id: 'receber',
    title: 'Módulo de Recebimento',
    subtitle: 'Inbound Gateway',
    description:
      'Geração rápida de cobranças instantâneas via Pix, Boletos e Transferências Múltiplas.',
    fileTag: 'receber/index.tsx',
    route: '/banking/receber',
    status: 'soon',
    statusLabel: 'Em Breve',
    category: 'operacional',
    icon: 'solar:qr-code-bold-duotone',
    accent: 'amber',
    features: ['Pix Copia e Cola / QR Code dinâmico', 'Geração de boletos com código de barras', 'Webhook de conciliação automática'],
  },
  {
    id: 'transferencias',
    title: 'Pagamentos & Remessas',
    subtitle: 'Outbound Gateway',
    description:
      'Central de envios para Pix, remessas internacionais SWIFT e Web3 Transfer.',
    fileTag: 'transferencias/index.tsx',
    route: '/banking/transferencias',
    status: 'soon',
    statusLabel: 'Em Breve',
    category: 'operacional',
    icon: 'solar:plain-bold-duotone',
    accent: 'amber',
    features: ['Envio Pix 24/7 com chave ou dados', 'Transferências Web3 cross-chain', 'Remessas internacionais SWIFT'],
  },
  {
    id: 'treasury',
    title: 'Tesouraria Bancária',
    subtitle: 'Institucional Admin',
    description:
      'Painel institucional de controle de liquidez, reservas cambiais e custódia total.',
    fileTag: 'treasury.tsx',
    route: '/banking/treasury',
    destinationPath: paths.devos.dao,
    status: 'restricted',
    statusLabel: 'Restrito Admin/Dev',
    category: 'gestao',
    icon: 'solar:city-bold-duotone',
    accent: 'magenta',
    features: ['Assinatura multifirmada (Multisig)', 'Controle de reservas cambiais', 'Auditoria formal de solvência'],
  },
  {
    id: 'payments',
    title: 'Gestão de Cobranças & Boletos',
    subtitle: 'Operações em Lote',
    description:
      'Painel de liquidação em lote, acompanhamento CNAB e métricas de inadimplência.',
    fileTag: 'payments.tsx',
    route: '/banking/payments',
    status: 'restricted',
    statusLabel: 'Restrito Admin/Dev',
    category: 'operacional',
    icon: 'solar:bill-list-bold-duotone',
    accent: 'magenta',
    features: ['Remessa e Retorno CNAB 240/400', 'Disparo de régua de cobrança', 'Relatório analítico de inadimplência'],
  },
];

// ----------------------------------------------------------------------

export function WalletsLandingView() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();

  const primaryText = isDark ? 'primary.light' : 'primary.dark';
  const primaryTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.primary.mainChannel, opacity)
      : alpha(theme.palette.primary.main, opacity);
  const infoTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.info.mainChannel, opacity)
      : alpha(theme.palette.info.main, opacity);
  const subtleBorder = theme.vars?.borders.subtle ?? theme.palette.divider;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | 'operacional' | 'gestao'>('all');
  const [copiedRoute, setCopiedRoute] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<ModuleCardItem | null>(null);

  // Contadores dinâmicos
  const counts = useMemo(() => {
    const total = BANKING_MODULES.length;
    const operacional = BANKING_MODULES.filter((m) => m.category === 'operacional').length;
    const gestao = BANKING_MODULES.filter((m) => m.category === 'gestao').length;
    return { total, operacional, gestao };
  }, []);

  // Filtragem combinada (categoria + termo de busca)
  const filteredModules = useMemo(() => BANKING_MODULES.filter((item) => {
    // Filtro de categoria
    if (activeCategory === 'operacional' && item.category !== 'operacional') return false;
    if (activeCategory === 'gestao' && item.category !== 'gestao') return false;

    // Filtro de busca textual
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.route.toLowerCase().includes(q) ||
      item.fileTag.toLowerCase().includes(q)
    );
  }), [activeCategory, searchQuery]);

  const handleCopyRoute = (route: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(route);
      setCopiedRoute(route);
      setTimeout(() => setCopiedRoute(null), 2000);
    }
  };

  const handleAccess = (module: ModuleCardItem) => {
    if (module.destinationPath) {
      navigate(module.destinationPath);
    } else {
      setSelectedModule(module);
    }
  };

  return (
    <Box
      sx={{
        position: 'relative',
        minHeight: '100%',
        pb: 8,
        pt: { xs: 2, md: 3 },
        px: { xs: 2, sm: 3, md: 5 },
        color: 'text.primary',
      }}
    >
      {/* 🌌 Aura luminosa de fundo (Bloom degradê institucional Binance Gold & Carbon) */}
      <Box
        sx={{
          position: 'absolute',
          top: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '85%',
          height: 380,
          background: `radial-gradient(ellipse 65% 55% at 50% 0%, ${primaryTint(0.16)} 0%, ${infoTint(0.08)} 45%, transparent 75%)`,
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <Box sx={{ position: 'relative', zIndex: 1, maxWidth: 1320, mx: 'auto' }}>
        {/* ================================================================ */}
        {/* 1. CABEÇALHO HERO CENTRALIZADO                                    */}
        {/* ================================================================ */}
        <Box sx={{ textAlign: 'center', mb: { xs: 3, md: 4.5 } }}>
          {/* Micro-Pill Tag */}
          <Chip
            size="small"
            label="ID: Navegador do Sistema Integrado / Banking"
            icon={<Iconify icon="solar:shield-check-bold-duotone" width={14} sx={{ color: primaryText }} />}
            sx={{
              mb: 2,
              px: 1.25,
              py: 0.5,
              fontSize: '0.72rem',
              fontWeight: 800,
              fontFamily: theme.typography.fontSecondaryFamily,
              letterSpacing: '1px',
              textTransform: 'uppercase',
              color: primaryText,
              bgcolor: primaryTint(0.08),
              border: `1px solid ${primaryTint(0.28)}`,
              boxShadow: `0 0 16px ${primaryTint(0.18)}`,
              backdropFilter: 'blur(8px)',
            }}
          />

          {/* Título Principal com Gradiente */}
          <Typography
            variant="h3"
            sx={{
              fontWeight: 900,
              fontSize: { xs: '1.85rem', sm: '2.5rem', md: '2.85rem' },
              lineHeight: 1.15,
              letterSpacing: '-0.8px',
              mb: 1.5,
            }}
          >
            Explore todas as soluções do seu{' '}
            <Box
              component="span"
              sx={{
                display: 'block',
                background: `linear-gradient(90deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.light} 40%, ${theme.palette.info.main} 80%, ${theme.palette.success.main} 100%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: `drop-shadow(0 2px 14px ${primaryTint(0.32)})`,
              }}
            >
              Banco Digital & Custódia DeFi
            </Box>
          </Typography>

          {/* Subtítulo Descritivo */}
          <Typography
            variant="body1"
            sx={{
              color: 'text.secondary',
              maxWidth: 780,
              mx: 'auto',
              fontSize: { xs: '0.9rem', md: '1.02rem' },
              lineHeight: 1.6,
            }}
          >
            Acesso centralizado a painéis de controle, extratos auditáveis, gestão de cartões de alto limite, rede de afiliados e ferramentas institucionais de tesouraria.
          </Typography>
        </Box>

        {/* ================================================================ */}
        {/* 2. BARRA DE CONTROLE: BUSCA E FILTROS                            */}
        {/* ================================================================ */}
        <Card
          sx={{
            mb: 4,
            p: 1.25,
            bgcolor: theme.vars?.surfaces.translucent ?? theme.palette.background.paper,
            backgroundImage: 'none',
            backdropFilter: 'blur(16px)',
            border: `1px solid ${subtleBorder}`,
            boxShadow: theme.vars?.customShadows.z8,
            borderRadius: '16px',
            '&::before': {
              display: 'none',
            },
          }}
        >
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={1.5}
            sx={{ alignItems: 'center', justifyContent: 'space-between' }}
          >
            {/* Campo de Busca em Tempo Real */}
            <TextField
              fullWidth
              size="small"
              placeholder="Buscar por módulo, funcionalidade ou rota (ex: /conta, Pix, cartões)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Iconify icon="solar:magnifer-bold-duotone" width={20} sx={{ color: primaryText }} />
                    </InputAdornment>
                  ),
                  endAdornment: searchQuery ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setSearchQuery('')} sx={{ color: 'text.secondary' }}>
                        <Iconify icon="solar:close-circle-bold-duotone" width={16} />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
                },
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                  borderRadius: '12px',
                  color: 'text.primary',
                  fontSize: '0.92rem',
                  '& fieldset': {
                    borderColor: subtleBorder,
                  },
                  '&:hover fieldset': {
                    borderColor: primaryTint(0.4),
                  },
                  '&.Mui-focused fieldset': {
                    borderColor: 'primary.main',
                    boxShadow: `0 0 12px ${primaryTint(0.25)}`,
                  },
                },
                '& input::placeholder': {
                  color: 'text.disabled',
                  opacity: 1,
                },
              }}
            />

            {/* Abas / Botões de Filtro */}
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0, width: { xs: '100%', md: 'auto' } }}>
              <Button
                variant={activeCategory === 'all' ? 'contained' : 'outlined'}
                onClick={() => setActiveCategory('all')}
                sx={{
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 2,
                  py: 0.9,
                  ...(activeCategory === 'all'
                    ? {
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      boxShadow: theme.vars?.customShadows.primary,
                      '&:hover': { bgcolor: 'primary.light' },
                    }
                    : {
                      color: 'text.secondary',
                      borderColor: subtleBorder,
                      bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                      '&:hover': { borderColor: primaryTint(0.4), color: 'text.primary' },
                    }),
                }}
              >
                Todas ({counts.total})
              </Button>

              <Button
                variant={activeCategory === 'operacional' ? 'contained' : 'outlined'}
                onClick={() => setActiveCategory('operacional')}
                sx={{
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 2,
                  py: 0.9,
                  ...(activeCategory === 'operacional'
                    ? {
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      boxShadow: theme.vars?.customShadows.primary,
                      '&:hover': { bgcolor: 'primary.light' },
                    }
                    : {
                      color: 'text.secondary',
                      borderColor: subtleBorder,
                      bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                      '&:hover': { borderColor: primaryTint(0.4), color: 'text.primary' },
                    }),
                }}
              >
                Operacional ({counts.operacional})
              </Button>

              <Button
                variant={activeCategory === 'gestao' ? 'contained' : 'outlined'}
                onClick={() => setActiveCategory('gestao')}
                sx={{
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 2,
                  py: 0.9,
                  ...(activeCategory === 'gestao'
                    ? {
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      boxShadow: theme.vars?.customShadows.primary,
                      '&:hover': { bgcolor: 'primary.light' },
                    }
                    : {
                      color: 'text.secondary',
                      borderColor: subtleBorder,
                      bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                      '&:hover': { borderColor: primaryTint(0.4), color: 'text.primary' },
                    }),
                }}
              >
                Gestão & Ativos ({counts.gestao})
              </Button>
            </Stack>
          </Stack>
        </Card>

        {/* ================================================================ */}
        {/* 3. GRID DE CARDS DO MÓDULO BANCÁRIO                              */}
        {/* ================================================================ */}
        {filteredModules.length === 0 ? (
          <Card
            sx={{
              p: 6,
              textAlign: 'center',
              bgcolor: theme.vars?.surfaces.translucent ?? theme.palette.background.paper,
              border: `1px solid ${subtleBorder}`,
              borderRadius: '16px',
            }}
          >
            <Iconify icon="solar:magnifer-bold-duotone" width={48} sx={{ color: 'text.disabled', mb: 2 }} />
            <Typography variant="h6" sx={{ color: 'text.primary', mb: 1 }}>
              Nenhum módulo encontrado
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
              Nenhuma funcionalidade bate com o termo &quot;{searchQuery}&quot;.
            </Typography>
            <Button
              variant="outlined"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              sx={{ borderColor: 'primary.main', color: primaryText }}
            >
              Limpar Filtros
            </Button>
          </Card>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                lg: 'repeat(3, 1fr)',
              },
              gap: 2.75,
            }}
          >
            {filteredModules.map((item) => {
              const isCyan = item.accent === 'cyan';
              const isAmber = item.accent === 'amber';

              const topBorderColor = isCyan
                ? `linear-gradient(90deg, ${theme.palette.info.main} 0%, ${theme.palette.info.dark} 100%)`
                : isAmber
                  ? `linear-gradient(90deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`
                  : `linear-gradient(90deg, ${theme.palette.error.main} 0%, ${theme.palette.warning.main} 100%)`;

              const iconBoxBg = isCyan
                ? infoTint(0.1)
                : isAmber
                  ? primaryTint(0.1)
                  : alpha(theme.palette.error.main, 0.1);

              const iconColor = isCyan
                ? theme.palette.info.main
                : isAmber
                  ? primaryText
                  : theme.palette.error.main;

              const badgeColor = isCyan
                ? theme.palette.success.main
                : isAmber
                  ? primaryText
                  : theme.palette.error.main;
              const badgeBg = isCyan
                ? alpha(theme.palette.success.main, 0.08)
                : isAmber
                  ? primaryTint(0.08)
                  : alpha(theme.palette.error.main, 0.08);
              const badgeBorder = isCyan
                ? alpha(theme.palette.success.main, 0.3)
                : isAmber
                  ? primaryTint(0.3)
                  : alpha(theme.palette.error.main, 0.3);

              return (
                <Card
                  key={item.id}
                  onClick={() => handleAccess(item)}
                  sx={{
                    position: 'relative',
                    p: 2.75,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: 290,
                    borderRadius: '16px',
                    bgcolor: theme.vars?.surfaces.primary ?? theme.palette.background.paper,
                    backgroundImage: 'none',
                    backdropFilter: 'blur(16px)',
                    border: `1px solid ${subtleBorder}`,
                    boxShadow: theme.vars?.customShadows.card,
                    cursor: 'pointer',
                    transition: 'all 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
                    overflow: 'hidden',

                    // 💎 Borda superior de destaque colorida (isolada da máscara global do MuiCard)
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 'auto',
                      height: '3px',
                      padding: 0,
                      borderRadius: 0,
                      WebkitMask: 'none',
                      WebkitMaskComposite: 'source-over',
                      maskComposite: 'add',
                      background: topBorderColor,
                    },

                    '&:hover': {
                      transform: 'translateY(-4px)',
                      borderColor: isCyan
                        ? infoTint(0.4)
                        : isAmber
                          ? primaryTint(0.4)
                          : alpha(theme.palette.error.main, 0.4),
                      boxShadow: isCyan
                        ? `0 20px 48px -8px ${infoTint(0.25)}`
                        : isAmber
                          ? `0 20px 48px -8px ${primaryTint(0.25)}`
                          : `0 20px 48px -8px ${alpha(theme.palette.error.main, 0.25)}`,
                    },
                  }}
                >
                  <Box>
                    {/* Linha Superior: Ícone + Status Badge */}
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        mb: 2.25,
                      }}
                    >
                      {/* Box do Ícone */}
                      <Box
                        sx={{
                          width: 44,
                          height: 44,
                          borderRadius: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: iconBoxBg,
                          border: `1px solid ${alpha(iconColor, 0.25)}`,
                          boxShadow: `0 0 14px ${alpha(iconColor, 0.15)}`,
                        }}
                      >
                        <Iconify icon={item.icon} width={24} sx={{ color: iconColor }} />
                      </Box>

                      {/* Status Badge */}
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.75,
                          px: 1.25,
                          py: 0.4,
                          borderRadius: '20px',
                          bgcolor: badgeBg,
                          border: `1px solid ${badgeBorder}`,
                        }}
                      >
                        <Box
                          sx={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            bgcolor: badgeColor,
                            boxShadow: `0 0 6px ${badgeColor}`,
                          }}
                        />
                        <Typography
                          variant="caption"
                          sx={{
                            color: badgeColor,
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            letterSpacing: '0.3px',
                          }}
                        >
                          {item.statusLabel}
                        </Typography>
                      </Box>
                    </Box>

                    {/* Título e Categoria Subtitle */}
                    <Typography
                      variant="h6"
                      sx={{
                        fontWeight: 800,
                        fontSize: '1.08rem',
                        lineHeight: 1.25,
                        color: 'text.primary',
                        mb: 0.5,
                      }}
                    >
                      {item.title}
                    </Typography>

                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        color: 'text.disabled',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                        mb: 1.25,
                      }}
                    >
                      {item.subtitle}
                    </Typography>

                    {/* Descrição */}
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.secondary',
                        fontSize: '0.84rem',
                        lineHeight: 1.55,
                        mb: 2,
                      }}
                    >
                      {item.description}
                    </Typography>

                    {/* Tag de Arquivo Fonte / Componente */}
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.75,
                        px: 1.2,
                        py: 0.4,
                        borderRadius: '6px',
                        bgcolor: primaryTint(0.06),
                        border: `1px solid ${primaryTint(0.18)}`,
                        mb: 2.5,
                      }}
                    >
                      <Iconify icon="solar:bolt-bold-duotone" width={12} sx={{ color: primaryText }} />
                      <Typography
                        variant="caption"
                        sx={{
                          fontFamily: 'var(--font-monospace)',
                          color: primaryText,
                          fontSize: '0.72rem',
                          fontWeight: 600,
                        }}
                      >
                        {item.fileTag}
                      </Typography>
                    </Box>
                  </Box>

                  {/* Linha Inferior: Rota + Ações */}
                  <Box
                    sx={{
                      pt: 1.75,
                      borderTop: `1px solid ${subtleBorder}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    {/* Display da Rota com Botão de Copiar */}
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                      <Typography
                        variant="caption"
                        sx={{
                          fontFamily: 'var(--font-monospace)',
                          color: 'text.disabled',
                          fontSize: '0.75rem',
                        }}
                      >
                        {item.route}
                      </Typography>

                      <Tooltip
                        title={copiedRoute === item.route ? 'Copiado!' : 'Copiar Rota'}
                        arrow
                      >
                        <IconButton
                          size="small"
                          onClick={(e) => handleCopyRoute(item.route, e)}
                          sx={{
                            p: 0.5,
                            color: copiedRoute === item.route ? 'success.main' : 'text.disabled',
                            '&:hover': { color: primaryText },
                          }}
                        >
                          <Iconify
                            icon={copiedRoute === item.route ? 'solar:check-read-bold-duotone' : 'solar:copy-bold-duotone'}
                            width={14}
                          />
                        </IconButton>
                      </Tooltip>
                    </Stack>

                    {/* Botão Acessar */}
                    <Button
                      size="small"
                      endIcon={<Iconify icon="solar:double-alt-arrow-right-bold-duotone" width={14} />}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAccess(item);
                      }}
                      sx={{
                        color: iconColor,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        textTransform: 'none',
                        px: 1.25,
                        py: 0.4,
                        bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                        border: `1px solid ${subtleBorder}`,
                        borderRadius: '8px',
                        '&:hover': {
                          bgcolor: iconBoxBg,
                          borderColor: iconColor,
                        },
                      }}
                    >
                      Acessar
                    </Button>
                  </Box>
                </Card>
              );
            })}
          </Box>
        )}
      </Box>

      {/* ================================================================ */}
      {/* 4. MODAL DETALHADO DO MÓDULO SELECIONADO                         */}
      {/* ================================================================ */}
      <Dialog
        open={Boolean(selectedModule)}
        onClose={() => setSelectedModule(null)}
        maxWidth="sm"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              bgcolor: theme.vars?.surfaces.elevated ?? theme.palette.background.paper,
              border: `1px solid ${theme.vars?.borders.institutional ?? primaryTint(0.3)}`,
              borderRadius: '18px',
              boxShadow: theme.vars?.customShadows.dialog,
              color: 'text.primary',
              p: 1,
            },
          },
        }}
      >
        {selectedModule && (
          <>
            <DialogTitle sx={{ pb: 1, pt: 2, px: 3 }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: primaryTint(0.1),
                    border: `1px solid ${primaryTint(0.25)}`,
                  }}
                >
                  <Iconify icon={selectedModule.icon} width={22} sx={{ color: primaryText }} />
                </Box>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                    {selectedModule.title}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 600 }}>
                    {selectedModule.subtitle} • {selectedModule.route}
                  </Typography>
                </Box>
              </Stack>
            </DialogTitle>

            <DialogContent sx={{ px: 3, py: 2 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
                {selectedModule.description}
              </Typography>

              {/* Status e Arquivo */}
              <Box
                sx={{
                  p: 2,
                  borderRadius: '12px',
                  bgcolor: theme.vars?.surfaces.secondary ?? theme.palette.background.neutral,
                  border: `1px solid ${subtleBorder}`,
                  mb: 2.5,
                }}
              >
                <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 1.25 }}>
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    Status Operacional:
                  </Typography>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'success.main' }}>
                    {selectedModule.statusLabel}
                  </Typography>
                </Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 1.25 }}>
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    Arquivo Fonte:
                  </Typography>
                  <Typography variant="caption" sx={{ fontFamily: 'var(--font-monospace)', color: primaryText }}>
                    src/modules/wallets/{selectedModule.fileTag}
                  </Typography>
                </Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    Nível de Segurança:
                  </Typography>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: primaryText }}>
                    Cofre Local Hardware (Tauri AES-256-GCM)
                  </Typography>
                </Stack>
              </Box>

              {/* Recursos Inclusos */}
              {selectedModule.features && (
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, mb: 1, display: 'block' }}>
                    RECURSOS DISPONÍVEIS NESTE MÓDULO:
                  </Typography>
                  <Stack spacing={0.75}>
                    {selectedModule.features.map((feat, idx) => (
                      <Stack key={idx} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        <Iconify icon="solar:check-circle-bold-duotone" width={16} sx={{ color: 'success.main' }} />
                        <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.82rem' }}>
                          {feat}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              )}
            </DialogContent>

            <DialogActions sx={{ px: 3, pb: 2.5 }}>
              <Button onClick={() => setSelectedModule(null)} sx={{ color: 'text.secondary' }}>
                Fechar
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={() => {
                  setSelectedModule(null);
                  if (selectedModule.destinationPath) {
                    navigate(selectedModule.destinationPath);
                  }
                }}
                sx={{
                  fontWeight: 700,
                }}
              >
                Abrir Módulo
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
}
