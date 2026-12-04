//! Read-only detection and explicit one-click import of locally configured AI API keys and CLI
//! configs, ported from OpenCoworkAI/open-codesign's `apps/desktop/src/main/imports/` architecture.
//!
//! Supported CLI sources:
//! - Claude Code (`~/.claude/settings.json`)
//! - Codex CLI (`~/.codex/config.toml` + `~/.codex/auth.json`)
//! - Gemini CLI (`~/.gemini/.env`, fallback `~/.env`; blocks Vertex AI mode)
//! - OpenCode (`$XDG_DATA_HOME/opencode/auth.json` + `$XDG_CONFIG_HOME/opencode/{opencode,config}.json`)
//!
//! Security boundary:
//! - `detect_local_ai_sources` NEVER returns raw API key values; it only returns presence metadata.
//! - `read_local_ai_env_key` and `read_local_cli_credential` enforce a strict provider env-var
//!   allowlist (`ALLOWED_IMPORT_ENV_KEYS`), cap file reads at 512 KiB, and only run on explicit user
//!   click.

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Maximum config file size read during local credential import (512 KiB).
const MAX_IMPORT_FILE_BYTES: u64 = 512 * 1024;

/// Allowed AI provider API key environment variables (matches open-codesign allowlist).
const ALLOWED_ENV_PROVIDERS: &[(&str, &str)] = &[
    ("anthropic", "ANTHROPIC_API_KEY"),
    ("anthropic", "ANTHROPIC_AUTH_TOKEN"),
    ("openai", "OPENAI_API_KEY"),
    ("google", "GEMINI_API_KEY"),
    ("google", "GOOGLE_API_KEY"),
    ("openrouter", "OPENROUTER_API_KEY"),
    ("deepseek", "DEEPSEEK_API_KEY"),
    ("mistral", "MISTRAL_API_KEY"),
    ("groq", "GROQ_API_KEY"),
    ("xai", "XAI_API_KEY"),
    ("together", "TOGETHER_API_KEY"),
    ("fireworks", "FIREWORKS_API_KEY"),
    ("cerebras", "CEREBRAS_API_KEY"),
    ("ai-gateway", "AI_GATEWAY_API_KEY"),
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
    pub provider_id: String,
    pub has_api_key: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalAIDetectionResult {
    pub env_providers: Vec<DetectedEnvProvider>,
    pub cli_configs: Vec<DetectedCLIConfig>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedCLICredential {
    pub client_id: String,
    pub provider_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub api_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone)]
struct ParsedCLIEntry {
    client_id: String,
    label: String,
    provider_id: String,
    api_key: Option<String>,
    base_url: Option<String>,
    model: Option<String>,
    warnings: Vec<String>,
}

impl ParsedCLIEntry {
    fn to_metadata(&self) -> DetectedCLIConfig {
        DetectedCLIConfig {
            client_id: self.client_id.clone(),
            label: self.label.clone(),
            provider_id: self.provider_id.clone(),
            has_api_key: self.api_key.as_deref().is_some_and(|k| !k.is_empty()),
            base_url: self.base_url.clone(),
            model: self.model.clone(),
            warnings: self.warnings.clone(),
        }
    }

    fn to_credential(&self) -> ImportedCLICredential {
        ImportedCLICredential {
            client_id: self.client_id.clone(),
            provider_id: self.provider_id.clone(),
            api_key: self.api_key.clone(),
            base_url: self.base_url.clone(),
            model: self.model.clone(),
            warnings: self.warnings.clone(),
        }
    }
}

fn is_allowed_env_var(name: &str) -> bool {
    ALLOWED_ENV_PROVIDERS
        .iter()
        .any(|(_, env_var)| *env_var == name)
}

fn safe_read_import_file(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_IMPORT_FILE_BYTES {
        return None;
    }
    fs::read_to_string(path).ok()
}

fn non_empty(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
}

fn strip_quotes(value: &str) -> &str {
    let trimmed = value.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    }
}

/// Minimal `.env` parser matching open-codesign's `gemini-cli-config.ts`.
fn parse_dotenv(content: &str) -> HashMap<String, String> {
    let mut vars = HashMap::new();
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let without_export = line.strip_prefix("export ").map(str::trim_start).unwrap_or(line);
        let Some((key, raw_val)) = without_export.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty()
            || !key
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            continue;
        }
        vars.insert(key.to_string(), strip_quotes(raw_val).to_string());
    }
    vars
}

/// Parse `~/.claude/settings.json` (aligned with `claude-code-config.ts`).
fn parse_claude_code(home: &Path) -> Option<ParsedCLIEntry> {
    let settings_path = home.join(".claude/settings.json");
    let legacy_path = home.join(".claude.json");
    let raw = safe_read_import_file(&settings_path);
    if raw.is_none() && !legacy_path.is_file() {
        return None;
    }

    let mut warnings = Vec::new();
    let mut api_key = None;
    let mut base_url = None;
    let mut model = None;

    if let Some(content) = raw {
        match serde_json::from_str::<Value>(&content) {
            Ok(Value::Object(map)) => {
                if let Some(Value::Object(env_map)) = map.get("env") {
                    api_key = non_empty(
                        env_map
                            .get("ANTHROPIC_API_KEY")
                            .and_then(Value::as_str)
                            .or_else(|| env_map.get("ANTHROPIC_AUTH_TOKEN").and_then(Value::as_str)),
                    );
                    base_url = non_empty(env_map.get("ANTHROPIC_BASE_URL").and_then(Value::as_str));
                    model = non_empty(env_map.get("ANTHROPIC_MODEL").and_then(Value::as_str));
                }
            }
            Ok(_) => warnings.push("~/.claude/settings.json must be a JSON object.".to_string()),
            Err(err) => warnings.push(format!("Could not parse ~/.claude/settings.json: {err}")),
        }
    }

    if api_key.is_none() && legacy_path.is_file() {
        warnings.push(
            "Claude Code OAuth sessions cannot be reused directly; configure ANTHROPIC_API_KEY."
                .to_string(),
        );
    }

    Some(ParsedCLIEntry {
        client_id: "claude-code".to_string(),
        label: "Claude Code".to_string(),
        provider_id: "anthropic".to_string(),
        api_key,
        base_url,
        model,
        warnings,
    })
}

/// Minimal TOML extractor for `~/.codex/config.toml` (top-level keys + `[model_providers.<id>]`).
#[derive(Default)]
struct CodexTomlSummary {
    model: Option<String>,
    model_provider: Option<String>,
    providers: HashMap<String, HashMap<String, String>>,
}

fn parse_codex_toml(content: &str) -> CodexTomlSummary {
    let mut summary = CodexTomlSummary::default();
    let mut current_provider: Option<String> = None;

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let section = line[1..line.len() - 1].trim();
            if let Some(rest) = section.strip_prefix("model_providers.") {
                let id = strip_quotes(rest.trim()).to_string();
                current_provider = if id.is_empty() { None } else { Some(id) };
            } else {
                current_provider = None;
            }
            continue;
        }
        let Some((raw_k, raw_v)) = line.split_once('=') else {
            continue;
        };
        let key = raw_k.trim();
        let val = strip_quotes(raw_v).to_string();
        if let Some(ref provider_id) = current_provider {
            summary
                .providers
                .entry(provider_id.clone())
                .or_default()
                .insert(key.to_string(), val);
        } else if key == "model" {
            summary.model = non_empty(Some(&val));
        } else if key == "model_provider" {
            summary.model_provider = non_empty(Some(&val));
        }
    }
    summary
}

/// Parse `~/.codex/config.toml` and `~/.codex/auth.json` (aligned with `codex-config.ts`).
fn parse_codex(home: &Path, env_lookup: &dyn Fn(&str) -> Option<String>) -> Option<ParsedCLIEntry> {
    let toml_raw = safe_read_import_file(&home.join(".codex/config.toml"));
    let auth_raw = safe_read_import_file(&home.join(".codex/auth.json"));
    if toml_raw.is_none() && auth_raw.is_none() {
        return None;
    }

    let mut warnings = Vec::new();
    let mut api_key = auth_raw.and_then(|raw| {
        serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| non_empty(v.get("OPENAI_API_KEY").and_then(Value::as_str)))
    });
    let mut base_url = None;
    let mut model = None;
    let mut provider_id = "openai".to_string();

    if let Some(raw) = toml_raw {
        let parsed = parse_codex_toml(&raw);
        model = parsed.model;
        if let Some(active) = parsed.model_provider {
            if let Some(block) = parsed.providers.get(&active) {
                base_url = non_empty(block.get("base_url").map(String::as_str));
                if let Some(block_model) = non_empty(block.get("model").map(String::as_str)) {
                    model = model.or(Some(block_model));
                }
                if let Some(env_key) = non_empty(block.get("env_key").map(String::as_str)) {
                    if is_allowed_env_var(&env_key) {
                        if api_key.is_none() {
                            api_key = env_lookup(&env_key);
                        }
                    } else {
                        warnings.push(format!(
                            "Codex provider \"{active}\" references disallowed env_key \"{env_key}\"; ignored."
                        ));
                    }
                }
                if base_url.is_some() && active != "openai" {
                    provider_id = "openai-compatible".to_string();
                }
            }
        }
    }

    Some(ParsedCLIEntry {
        client_id: "codex".to_string(),
        label: "Codex CLI".to_string(),
        provider_id,
        api_key,
        base_url,
        model,
        warnings,
    })
}

/// Parse `~/.gemini/.env` (fallback `~/.env`), blocking Vertex AI mode (aligned with `gemini-cli-config.ts`).
fn parse_gemini_cli(home: &Path) -> Option<ParsedCLIEntry> {
    let gemini_env = safe_read_import_file(&home.join(".gemini/.env"));
    let home_env = safe_read_import_file(&home.join(".env"));
    if gemini_env.is_none() && home_env.is_none() {
        return None;
    }

    let gemini_vars = gemini_env.as_deref().map(parse_dotenv).unwrap_or_default();
    let home_vars = home_env.as_deref().map(parse_dotenv).unwrap_or_default();

    let is_vertex = gemini_vars
        .get("GOOGLE_GENAI_USE_VERTEXAI")
        .or_else(|| home_vars.get("GOOGLE_GENAI_USE_VERTEXAI"))
        .is_some_and(|v| v.eq_ignore_ascii_case("true") || v == "1");

    if is_vertex {
        return Some(ParsedCLIEntry {
            client_id: "gemini-cli".to_string(),
            label: "Gemini CLI".to_string(),
            provider_id: "google".to_string(),
            api_key: None,
            base_url: None,
            model: None,
            warnings: vec![
                "Gemini CLI is configured for Vertex AI; static GEMINI_API_KEY import is blocked."
                    .to_string(),
            ],
        });
    }

    let api_key = gemini_vars
        .get("GEMINI_API_KEY")
        .or_else(|| gemini_vars.get("GOOGLE_API_KEY"))
        .or_else(|| home_vars.get("GEMINI_API_KEY"))
        .or_else(|| home_vars.get("GOOGLE_API_KEY"))
        .and_then(|v| non_empty(Some(v.as_str())));

    if api_key.is_none() && gemini_env.is_none() {
        return None;
    }

    Some(ParsedCLIEntry {
        client_id: "gemini-cli".to_string(),
        label: "Gemini CLI".to_string(),
        provider_id: "google".to_string(),
        api_key,
        base_url: None,
        model: Some("gemini-2.5-flash".to_string()),
        warnings: Vec::new(),
    })
}

/// Parse OpenCode `$XDG_DATA_HOME/opencode/auth.json` + `$XDG_CONFIG_HOME/opencode/{opencode,config}.json`
/// (aligned with `opencode-config.ts`, importing only `type: "api"` entries).
fn parse_opencode(home: &Path, env_lookup: &dyn Fn(&str) -> Option<String>) -> Vec<ParsedCLIEntry> {
    let data_dir = env_lookup("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".local/share"))
        .join("opencode");
    let config_dir = env_lookup("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".config"))
        .join("opencode");

    let active_model = [config_dir.join("opencode.json"), config_dir.join("config.json")]
        .iter()
        .find_map(|path| safe_read_import_file(path))
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|v| non_empty(v.get("model").and_then(Value::as_str)));

    let auth_raw = safe_read_import_file(&data_dir.join("auth.json"));
    let Some(raw) = auth_raw else {
        return Vec::new();
    };
    let Ok(Value::Object(map)) = serde_json::from_str::<Value>(&raw) else {
        return Vec::new();
    };

    let supported: &[(&str, &str)] = &[
        ("anthropic", "Anthropic"),
        ("openai", "OpenAI"),
        ("google", "Google"),
        ("openrouter", "OpenRouter"),
        ("deepseek", "DeepSeek"),
    ];

    let mut entries = Vec::new();
    for (provider_id, provider_label) in supported {
        let Some(Value::Object(item)) = map.get(*provider_id) else {
            continue;
        };
        if item.get("type").and_then(Value::as_str) != Some("api") {
            continue;
        }
        let api_key = non_empty(item.get("key").and_then(Value::as_str));
        if api_key.is_none() {
            continue;
        }
        let model = active_model.as_deref().and_then(|m| {
            m.split_once('/')
                .filter(|(p, _)| p == provider_id)
                .map(|(_, rest)| rest.to_string())
        });
        entries.push(ParsedCLIEntry {
            client_id: "opencode".to_string(),
            label: format!("OpenCode · {provider_label}"),
            provider_id: (*provider_id).to_string(),
            api_key,
            base_url: None,
            model,
            warnings: Vec::new(),
        });
    }
    entries
}

fn scan_cli_entries(
    home: &Path,
    env_lookup: &dyn Fn(&str) -> Option<String>,
) -> Vec<ParsedCLIEntry> {
    let mut found = Vec::new();
    if let Some(entry) = parse_claude_code(home) {
        found.push(entry);
    }
    if let Some(entry) = parse_codex(home, env_lookup) {
        found.push(entry);
    }
    if let Some(entry) = parse_gemini_cli(home) {
        found.push(entry);
    }
    found.extend(parse_opencode(home, env_lookup));
    found
}

fn resolve_home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

fn process_env_lookup(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Read-only probe returning only metadata about present AI API key env vars and CLI configs.
/// Never returns raw API key values.
#[tauri::command]
pub fn detect_local_ai_sources() -> LocalAIDetectionResult {
    let mut env_providers = Vec::new();
    for (provider_id, env_var) in ALLOWED_ENV_PROVIDERS {
        if process_env_lookup(env_var).is_some() {
            env_providers.push(DetectedEnvProvider {
                provider_id: (*provider_id).to_string(),
                env_var: (*env_var).to_string(),
            });
        }
    }

    let cli_configs = resolve_home_dir()
        .map(|home| {
            scan_cli_entries(&home, &process_env_lookup)
                .iter()
                .map(ParsedCLIEntry::to_metadata)
                .collect()
        })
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
    Ok(process_env_lookup(&env_var))
}

/// Reads a parsed local CLI credential on explicit user click in onboarding/settings.
#[tauri::command]
pub fn read_local_cli_credential(
    client_id: String,
    provider_id: Option<String>,
) -> Result<Option<ImportedCLICredential>, String> {
    let Some(home) = resolve_home_dir() else {
        return Ok(None);
    };
    let entries = scan_cli_entries(&home, &process_env_lookup);
    let matched = entries.into_iter().find(|entry| {
        entry.client_id == client_id
            && provider_id
                .as_deref()
                .is_none_or(|pid| entry.provider_id == pid)
    });
    Ok(matched.map(|entry| entry.to_credential()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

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
    fn parses_claude_code_settings_json() {
        let dir = tempdir().expect("tempdir");
        fs::create_dir_all(dir.path().join(".claude")).expect("mkdir");
        fs::write(
            dir.path().join(".claude/settings.json"),
            r#"{"env":{"ANTHROPIC_API_KEY":"sk-ant-test","ANTHROPIC_BASE_URL":"https://proxy.example.com","ANTHROPIC_MODEL":"claude-sonnet-4-6"}}"#,
        )
        .expect("write");

        let entry = parse_claude_code(dir.path()).expect("claude entry");
        assert_eq!(entry.provider_id, "anthropic");
        assert_eq!(entry.api_key.as_deref(), Some("sk-ant-test"));
        assert_eq!(entry.base_url.as_deref(), Some("https://proxy.example.com"));
        assert_eq!(entry.model.as_deref(), Some("claude-sonnet-4-6"));
        assert!(entry.to_metadata().has_api_key);
    }

    #[test]
    fn parses_codex_toml_and_blocks_disallowed_env_key() {
        let dir = tempdir().expect("tempdir");
        fs::create_dir_all(dir.path().join(".codex")).expect("mkdir");
        fs::write(
            dir.path().join(".codex/config.toml"),
            r#"
model = "gpt-5"
model_provider = "custom"

[model_providers.custom]
base_url = "https://api.example.com/v1"
env_key = "AWS_SECRET_ACCESS_KEY"
"#,
        )
        .expect("write");

        let entry = parse_codex(dir.path(), &|_| Some("secret".to_string())).expect("codex");
        assert_eq!(entry.provider_id, "openai-compatible");
        assert_eq!(entry.api_key, None);
        assert_eq!(entry.base_url.as_deref(), Some("https://api.example.com/v1"));
        assert_eq!(entry.model.as_deref(), Some("gpt-5"));
        assert!(!entry.warnings.is_empty());
    }

    #[test]
    fn parses_gemini_cli_dotenv_and_blocks_vertex_mode() {
        let dir = tempdir().expect("tempdir");
        fs::create_dir_all(dir.path().join(".gemini")).expect("mkdir");
        fs::write(
            dir.path().join(".gemini/.env"),
            "export GEMINI_API_KEY=\"AIzaSyTestKey123\"\n",
        )
        .expect("write");

        let entry = parse_gemini_cli(dir.path()).expect("gemini");
        assert_eq!(entry.provider_id, "google");
        assert_eq!(entry.api_key.as_deref(), Some("AIzaSyTestKey123"));

        fs::write(
            dir.path().join(".gemini/.env"),
            "GOOGLE_GENAI_USE_VERTEXAI=true\nGEMINI_API_KEY=AIzaSyIgnored\n",
        )
        .expect("write vertex");
        let blocked = parse_gemini_cli(dir.path()).expect("vertex blocked");
        assert_eq!(blocked.api_key, None);
        assert!(!blocked.warnings.is_empty());
    }

    #[test]
    fn parses_opencode_api_entries_and_skips_oauth() {
        let dir = tempdir().expect("tempdir");
        fs::create_dir_all(dir.path().join(".local/share/opencode")).expect("mkdir data");
        fs::create_dir_all(dir.path().join(".config/opencode")).expect("mkdir cfg");
        fs::write(
            dir.path().join(".local/share/opencode/auth.json"),
            r#"{
              "openrouter": {"type": "api", "key": "sk-or-test"},
              "anthropic": {"type": "oauth", "access": "oauth-token"}
            }"#,
        )
        .expect("write auth");
        fs::write(
            dir.path().join(".config/opencode/opencode.json"),
            r#"{"model": "openrouter/anthropic/claude-sonnet-4.6"}"#,
        )
        .expect("write config");

        let entries = parse_opencode(dir.path(), &|_| None);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].provider_id, "openrouter");
        assert_eq!(entries[0].api_key.as_deref(), Some("sk-or-test"));
        assert_eq!(entries[0].model.as_deref(), Some("anthropic/claude-sonnet-4.6"));
    }
}
