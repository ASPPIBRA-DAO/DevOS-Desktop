//! Limites e sanitização compartilhados pelo módulo `wallets`.

/// Tamanho máximo (em bytes) de rótulos, alvos e identificadores de rede.
pub(crate) const MAX_METADATA_LEN: usize = 128;

fn is_disallowed_metadata_char(c: char) -> bool {
    c.is_control()
        || (c.is_whitespace() && c != ' ')
        || ('\u{E000}'..='\u{F8FF}').contains(&c)
        || matches!(
            c,
            '\u{00AD}'
                | '\u{034F}'
                | '\u{061C}'
                | '\u{115F}'..='\u{1160}'
                | '\u{17B4}'..='\u{17B5}'
                | '\u{180B}'..='\u{180F}'
                | '\u{200B}'..='\u{200F}'
                | '\u{2028}'..='\u{202E}'
                | '\u{2060}'..='\u{206F}'
                | '\u{3164}'
                | '\u{FE00}'..='\u{FE0F}'
                | '\u{FEFF}'
                | '\u{FFA0}'
                | '\u{FFF0}'..='\u{FFFB}'
                | '\u{E0000}'..='\u{E0FFF}'
        )
}

/// Valida e normaliza metadados textuais: aplica `trim`, impõe limite de tamanho
/// e rejeita caracteres de controle, espaços não-ASCII, caracteres invisíveis,
/// formatação bidirecional, seletores de variação e faixa de uso privado (anti-spoofing).
pub(crate) fn sanitize_metadata(raw: &str, allow_empty: bool) -> Option<&str> {
    let trimmed = raw.trim();
    if (trimmed.is_empty() && !allow_empty) || trimmed.len() > MAX_METADATA_LEN {
        return None;
    }

    if trimmed.chars().any(is_disallowed_metadata_char) {
        return None;
    }

    Some(trimmed)
}
