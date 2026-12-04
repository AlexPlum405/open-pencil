//! Read-only detection of locally configured AI API keys and CLI configs for cold-start onboarding.
//!
//! Security boundary:
//! - `detect_local_ai_sources` NEVER returns raw API key values; it only returns presence metadata.
//! - `read_local_ai_env_key` is strictly whitelisted to known AI provider API key variable names
//!   and is invoked only when the user explicitly clicks "Import" in onboarding.

use serde::Serialize;
use std::path::{Path, PathBuf};

/// Allowed AI provider API key environment variables.
const ALLOWED_ENV_PROVIDERS: &[(&str, &str)] = &[
    ("anthropic", "ANTHROPIC_API_KEY"),
    ("openai", "OPENAI_API_KEY"),
    ("google", "GEMINI_API_KEY"),
    ("openrouter", "OPENROUTER_API_KEY"),
    ("deepseek", "DEEPSEEK_API_KEY"),
];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedEnvProvider {
    pub provider_id: String,
    pub env_var: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedCLIConfig {
    pub client_id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalAIDetectionResult {
    pub env_providers: Vec<DetectedEnvProvider>,
    pub cli_configs: Vec<DetectedCLIConfig>,
}

fn is_allowed_env_var(name: &str) -> bool {
    ALLOWED_ENV_PROVIDERS
        .iter()
        .any(|(_, env_var)| *env_var == name)
}

fn detect_cli_configs_in_home(home: &Path) -> Vec<DetectedCLIConfig> {
    let candidates: &[(&str, &str, &[&str])] = &[
        (
            "claude-code",
            "Claude Code",
            &[".claude/settings.json", ".claude.json"],
        ),
        (
            "codex",
            "Codex CLI",
            &[".codex/config.toml", ".codex/auth.json"],
        ),
        (
            "opencode",
            "OpenCode",
            &[".config/opencode/opencode.json", ".config/opencode/config.json"],
        ),
    ];

    let mut found = Vec::new();
    for (client_id, label, rel_paths) in candidates {
        if rel_paths.iter().any(|rel| home.join(rel).is_file()) {
            found.push(DetectedCLIConfig {
                client_id: (*client_id).to_string(),
                label: (*label).to_string(),
            });
        }
    }
    found
}

fn resolve_home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

/// Read-only probe returning only metadata about present AI API key env vars and CLI configs.
#[tauri::command]
pub fn detect_local_ai_sources() -> LocalAIDetectionResult {
    let mut env_providers = Vec::new();
    for (provider_id, env_var) in ALLOWED_ENV_PROVIDERS {
        if let Ok(val) = std::env::var(env_var) {
            if !val.trim().is_empty() {
                env_providers.push(DetectedEnvProvider {
                    provider_id: (*provider_id).to_string(),
                    env_var: (*env_var).to_string(),
                });
            }
        }
    }

    let cli_configs = resolve_home_dir()
        .map(|home| detect_cli_configs_in_home(&home))
        .unwrap_or_default();

    LocalAIDetectionResult {
        env_providers,
        cli_configs,
    }
}

/// Reads a single whitelisted AI provider API key from the process environment on explicit user action.
#[tauri::command]
pub fn read_local_ai_env_key(env_var: String) -> Result<Option<String>, String> {
    if !is_allowed_env_var(&env_var) {
        return Err(format!(
            "Environment variable '{env_var}' is not in the AI provider whitelist."
        ));
    }
    Ok(std::env::var(&env_var)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn whitelist_allows_known_ai_keys_and_rejects_arbitrary_env_vars() {
        assert!(is_allowed_env_var("ANTHROPIC_API_KEY"));
        assert!(is_allowed_env_var("OPENAI_API_KEY"));
        assert!(is_allowed_env_var("GEMINI_API_KEY"));
        assert!(is_allowed_env_var("OPENROUTER_API_KEY"));
        assert!(is_allowed_env_var("DEEPSEEK_API_KEY"));

        assert!(!is_allowed_env_var("PATH"));
        assert!(!is_allowed_env_var("HOME"));
        assert!(!is_allowed_env_var("AWS_SECRET_ACCESS_KEY"));
        assert!(read_local_ai_env_key("PATH".to_string()).is_err());
        assert!(read_local_ai_env_key("AWS_SECRET_ACCESS_KEY".to_string()).is_err());
    }

    #[test]
    fn detects_cli_configs_in_temp_home() {
        let dir = std::env::temp_dir().join(format!(
            "openpencil-env-detect-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".claude")).expect("create .claude");
        fs::write(dir.join(".claude/settings.json"), "{}").expect("write settings");

        let found = detect_cli_configs_in_home(&dir);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].client_id, "claude-code");

        let _ = fs::remove_dir_all(&dir);
    }
}
