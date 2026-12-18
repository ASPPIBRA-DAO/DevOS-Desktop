use std::fmt;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serializer;
use zeroize::Zeroizing;

/// Resposta IPC para segredos temporários.
///
/// Mantém o conteúdo encapsulado em `Zeroizing<String>` no backend Rust até o
/// fim da serialização e evita exposição acidental via `Debug`.
/// Serializa como uma string comum para manter compatibilidade total com o contrato IPC.
pub struct SecretString(Zeroizing<String>);

impl SecretString {
    pub fn new(value: Zeroizing<String>) -> Self {
        Self(value)
    }

    #[cfg(test)]
    pub(crate) fn as_str(&self) -> &str {
        self.0.as_str()
    }
}

impl fmt::Debug for SecretString {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SecretString(<REDACTED>)")
    }
}

impl serde::Serialize for SecretString {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        serializer.serialize_str(self.0.as_str())
    }
}

/// Serializa operações que alteram o estado estrutural do cofre
/// (`init_master_password`, `unlock_vault`, `lock_vault`, `rotate_vault_password`,
/// `restore_vault_backup`), prevenindo condições de corrida entre bloqueio,
/// desbloqueio, rotação e restauração.
///
/// Ordem canônica de locks:
/// `MaintenanceLock` -> `VaultSession` -> `StepUpLimiter` -> `CreationSessionStore` / `LocalDatabase`.
#[derive(Default)]
pub struct MaintenanceLock(pub Mutex<()>);

#[derive(Default)]
struct LimiterState {
    failures: u32,
    locked_until: Option<Instant>,
}

/// Limitador de tentativas com backoff exponencial em memória para ações
/// que exigem verificação da senha mestre (step-up auth e unlock).
#[derive(Default)]
pub struct StepUpLimiter {
    inner: Mutex<LimiterState>,
}

impl StepUpLimiter {
    const FREE_ATTEMPTS: u32 = 3;
    const MAX_DELAY: Duration = Duration::from_secs(900);

    fn ensure_not_locked(state: &LimiterState) -> Result<(), String> {
        if let Some(until) = state.locked_until {
            let now = Instant::now();
            if now < until {
                return Err(format!(
                    "VAULT_ERR_RATE_LIMITED: aguarde {}s antes de tentar novamente.",
                    (until - now).as_secs() + 1
                ));
            }
        }
        Ok(())
    }

    fn apply_failure(state: &mut LimiterState) {
        state.failures = state.failures.saturating_add(1);
        if state.failures > Self::FREE_ATTEMPTS {
            let exp = (state.failures - Self::FREE_ATTEMPTS).min(10);
            let delay = Duration::from_secs(5u64 << exp).min(Self::MAX_DELAY);
            state.locked_until = Some(Instant::now() + delay);
        }
    }

    /// Executa admissão, verificação criptográfica e atualização do backoff sob o mesmo lock,
    /// impedindo que múltiplas chamadas concorrentes ultrapassem a fase de admissão juntas.
    ///
    /// - `Ok(Some(value))`: senha válida -> zera falhas e retorna `Ok(value)`.
    /// - `Ok(None)`: senha inválida -> incrementa backoff e retorna `Err(wrong_password_msg)`.
    /// - `Err(err)`: erro interno/storage -> propaga sem alterar o contador de falhas.
    pub fn verify_with<T>(
        &self,
        wrong_password_msg: &str,
        verify: impl FnOnce() -> Result<Option<T>, String>,
    ) -> Result<T, String> {
        let mut state = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        Self::ensure_not_locked(&state)?;

        match verify()? {
            Some(value) => {
                *state = LimiterState::default();
                Ok(value)
            }
            None => {
                Self::apply_failure(&mut state);
                Err(wrong_password_msg.to_string())
            }
        }
    }

    /// Variante booleana de [`Self::verify_with`] para verificadores que retornam `Result<bool, String>`.
    pub fn verify_bool(
        &self,
        wrong_password_msg: &str,
        verify: impl FnOnce() -> Result<bool, String>,
    ) -> Result<(), String> {
        self.verify_with(wrong_password_msg, || {
            if verify()? { Ok(Some(())) } else { Ok(None) }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_step_up_limiter_backoff_and_reset() {
        let limiter = StepUpLimiter::default();

        for _ in 0..StepUpLimiter::FREE_ATTEMPTS {
            let err = limiter
                .verify_bool("Senha mestre incorreta.", || Ok(false))
                .expect_err("deve falhar com senha incorreta");
            assert_eq!(err, "Senha mestre incorreta.");
        }

        // A 4ª falha ativa o backoff
        assert!(
            limiter
                .verify_bool("Senha mestre incorreta.", || Ok(false))
                .is_err()
        );

        // Tentativa subsequente deve ser bloqueada antes mesmo de invocar o verificador
        let err = limiter
            .verify_bool("Senha mestre incorreta.", || {
                panic!("não deve executar verificador enquanto em backoff");
            })
            .expect_err("deve retornar rate limit");
        assert!(err.starts_with("VAULT_ERR_RATE_LIMITED:"));

        // Sucesso após expiração limpa o estado
        {
            let mut st = limiter.inner.lock().unwrap();
            st.locked_until = None;
        }
        assert!(
            limiter
                .verify_bool("Senha mestre incorreta.", || Ok(true))
                .is_ok()
        );
        assert_eq!(limiter.inner.lock().unwrap().failures, 0);
    }

    #[test]
    fn test_secret_string_serializes_as_str_and_redacts_debug() {
        let secret = SecretString::new(Zeroizing::new("segredo-teste".to_string()));
        assert_eq!(format!("{secret:?}"), "SecretString(<REDACTED>)");
        let serialized = serde_json::to_string(&secret).expect("deve serializar");
        assert_eq!(serialized, "\"segredo-teste\"");
    }
}
