use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::future::Future;
use std::pin::Pin;
use std::sync::Mutex;
use std::time::Duration;

/// Максимальное число переводов в оперативном кэше
const MAX_CACHE_ENTRIES: usize = 120;

/// Запрос на перевод текста через абстрактный провайдер
#[derive(Debug, Clone)]
pub struct TranslateRequest {
    pub text: String,
    pub source_lang: String,
    pub target_lang: String,
}

/// Результат перевода, возвращаемый фронтенду
#[derive(Debug, Clone, Serialize)]
pub struct TranslateResponse {
    pub translated_text: String,
    pub detected_source: String,
    pub target_lang: String,
    pub provider: String,
    pub from_cache: bool,
}

/// Заменяемый интерфейс провайдера перевода (позволяет легко подключать новые API)
pub trait TranslationProvider: Send + Sync {
    fn name(&self) -> &'static str;

    fn translate<'a>(
        &'a self,
        client: &'a reqwest::Client,
        req: &'a TranslateRequest,
    ) -> Pin<Box<dyn Future<Output = Result<TranslateResponse, TranslateError>> + Send + 'a>>;
}

/// Типизированные ошибки перевода для понятных сообщений пользователю
#[derive(Debug, Clone)]
pub enum TranslateError {
    Network,
    Timeout,
    RateLimited,
    Provider(String),
}

impl TranslateError {
    pub fn to_user_message(&self) -> String {
        let en = crate::i18n::runtime_is_en();
        match self {
            TranslateError::Network => if en {
                "No network connection. Check your internet and try again."
            } else {
                "Нет подключения к сети. Проверьте интернет и повторите попытку."
            }
            .to_string(),
            TranslateError::Timeout => if en {
                "Translation server did not respond in time. Try again."
            } else {
                "Сервер перевода не ответил вовремя. Попробуйте ещё раз."
            }
            .to_string(),
            TranslateError::RateLimited => if en {
                "Too many translation requests. Wait a few seconds."
            } else {
                "Слишком много запросов к переводчику. Подождите несколько секунд."
            }
            .to_string(),
            TranslateError::Provider(msg) => {
                if en {
                    format!("Translation error: {msg}")
                } else {
                    format!("Ошибка перевода: {msg}")
                }
            }
        }
    }
}

/// Простой ограниченный кэш последних переводов (FIFO/LRU по ключу)
#[derive(Default)]
struct TranslationCache {
    map: HashMap<String, TranslateResponse>,
    order: VecDeque<String>,
}

impl TranslationCache {
    fn get(&self, key: &str) -> Option<TranslateResponse> {
        self.map.get(key).cloned().map(|mut res| {
            res.from_cache = true;
            res
        })
    }

    fn insert(&mut self, key: String, value: TranslateResponse) {
        if self.map.contains_key(&key) {
            self.map.insert(key, value);
            return;
        }
        if self.order.len() >= MAX_CACHE_ENTRIES {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.map.insert(key, value);
    }
}

/// Сервис перевода: хранит цепочку заменяемых провайдеров и кэш последних результатов
pub struct TranslationServiceState {
    client: reqwest::Client,
    providers: Vec<Box<dyn TranslationProvider>>,
    cache: Mutex<TranslationCache>,
}

impl Default for TranslationServiceState {
    fn default() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(9))
            .connect_timeout(Duration::from_secs(5))
            .user_agent("WinIsland/0.1.0")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let providers: Vec<Box<dyn TranslationProvider>> = vec![
            Box::new(GoogleGtxProvider),
            Box::new(MyMemoryProvider),
        ];

        Self {
            client,
            providers,
            cache: Mutex::new(TranslationCache::default()),
        }
    }
}

impl TranslationServiceState {
    /// Переводит текст с учётом автоопределения направления RU↔EN, кэша и резервного провайдера
    pub async fn translate(
        &self,
        raw_text: String,
        raw_source: String,
        raw_target: String,
    ) -> Result<TranslateResponse, String> {
        let en = crate::i18n::runtime_is_en();
        let trimmed = raw_text.trim();
        if trimmed.is_empty() {
            return Err(if en {
                "Enter text to translate"
            } else {
                "Введите текст для перевода"
            }
            .to_string());
        }
        if trimmed.chars().count() > 8000 {
            return Err(if en {
                "Text is too long (maximum 8000 characters per translation)"
            } else {
                "Слишком длинный текст (максимум 8000 символов за один перевод)"
            }
            .to_string());
        }

        let source_norm = normalize_lang(&raw_source);
        let target_norm = normalize_lang(&raw_target);

        // Умное направление по умолчанию RU↔EN: кириллицу переводим на английский, остальное на русский
        let (effective_source, effective_target, auto_pair) = if target_norm == "auto" {
            if source_norm == "ru" {
                ("ru".to_string(), "en".to_string(), true)
            } else if source_norm != "auto" {
                (source_norm.clone(), "ru".to_string(), true)
            } else if is_predominantly_cyrillic(trimmed) {
                ("auto".to_string(), "en".to_string(), true)
            } else {
                ("auto".to_string(), "ru".to_string(), true)
            }
        } else {
            (source_norm.clone(), target_norm.clone(), false)
        };

        let cache_key = format!(
            "{}|{}|{}",
            effective_source, effective_target, trimmed
        );
        if let Ok(guard) = self.cache.lock() {
            if let Some(hit) = guard.get(&cache_key) {
                return Ok(hit);
            }
        }

        let mut req = TranslateRequest {
            text: raw_text.clone(),
            source_lang: effective_source.clone(),
            target_lang: effective_target.clone(),
        };

        let mut response = self.run_providers(&req).await?;

        // Если в режиме RU↔EN определённый язык совпал с целевым — автоматически переворачиваем пару
        if auto_pair
            && !response.detected_source.is_empty()
            && same_lang(&response.detected_source, &req.target_lang)
        {
            let flipped_target = if same_lang(&response.detected_source, "ru") {
                "en"
            } else {
                "ru"
            };
            req.source_lang = response.detected_source.clone();
            req.target_lang = flipped_target.to_string();
            if let Ok(flipped) = self.run_providers(&req).await {
                response = flipped;
            }
        }

        if let Ok(mut guard) = self.cache.lock() {
            guard.insert(cache_key, response.clone());
        }

        Ok(response)
    }

    async fn run_providers(&self, req: &TranslateRequest) -> Result<TranslateResponse, String> {
        let mut last_err: Option<TranslateError> = None;

        for provider in &self.providers {
            match provider.translate(&self.client, req).await {
                Ok(res) => return Ok(res),
                Err(err) => {
                    // Если сети нет вообще, не тратим время на повторный таймаут по другим провайдерам
                    let is_net = matches!(err, TranslateError::Network);
                    last_err = Some(err);
                    if is_net {
                        break;
                    }
                }
            }
        }

        Err(last_err.map(|e| e.to_user_message()).unwrap_or_else(|| {
            crate::i18n::pick("Не удалось выполнить перевод", "Translation failed").to_string()
        }))
    }
}

/// Основной бесплатный провайдер перевода без ключа (Google Translate gtx)
struct GoogleGtxProvider;

impl TranslationProvider for GoogleGtxProvider {
    fn name(&self) -> &'static str {
        "Google"
    }

    fn translate<'a>(
        &'a self,
        client: &'a reqwest::Client,
        req: &'a TranslateRequest,
    ) -> Pin<Box<dyn Future<Output = Result<TranslateResponse, TranslateError>> + Send + 'a>> {
        Box::pin(async move {
            let form_params = [
                ("client", "gtx"),
                ("dt", "t"),
                ("sl", req.source_lang.as_str()),
                ("tl", req.target_lang.as_str()),
                ("q", req.text.as_str()),
            ];

            let resp = client
                .post("https://translate.googleapis.com/translate_a/single")
                .form(&form_params)
                .send()
                .await
                .map_err(classify_reqwest_error)?;

            if resp.status().as_u16() == 429 {
                return Err(TranslateError::RateLimited);
            }
            if !resp.status().is_success() {
                return Err(TranslateError::Provider(format!(
                    "HTTP {}",
                    resp.status().as_u16()
                )));
            }

            let json: serde_json::Value = resp.json().await.map_err(|e| {
                TranslateError::Provider(if crate::i18n::runtime_is_en() {
                    format!("Invalid response: {e}")
                } else {
                    format!("Некорректный ответ: {e}")
                })
            })?;

            let segments = json.get(0).and_then(|v| v.as_array()).ok_or_else(|| {
                TranslateError::Provider(
                    crate::i18n::pick("Пустой ответ от сервера", "Empty server response")
                        .to_string(),
                )
            })?;

            let mut out = String::new();
            for seg in segments {
                if let Some(piece) = seg.get(0).and_then(|v| v.as_str()) {
                    out.push_str(piece);
                }
            }

            if out.trim().is_empty() {
                return Err(TranslateError::Provider(
                    crate::i18n::pick(
                        "Не удалось получить текст перевода",
                        "Failed to extract translated text",
                    )
                    .to_string(),
                ));
            }

            let detected = json
                .get(2)
                .and_then(|v| v.as_str())
                .map(normalize_lang)
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| {
                    if req.source_lang == "auto" {
                        guess_script_lang(&req.text).to_string()
                    } else {
                        req.source_lang.clone()
                    }
                });

            Ok(TranslateResponse {
                translated_text: out,
                detected_source: detected,
                target_lang: req.target_lang.clone(),
                provider: self.name().to_string(),
                from_cache: false,
            })
        })
    }
}

/// Резервный бесплатный провайдер перевода без ключа (MyMemory API)
struct MyMemoryProvider;

#[derive(Debug, Deserialize)]
struct MyMemoryApiResp {
    #[serde(rename = "responseData")]
    response_data: Option<MyMemoryData>,
    #[serde(rename = "responseStatus")]
    response_status: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct MyMemoryData {
    #[serde(rename = "translatedText")]
    translated_text: Option<String>,
}

impl TranslationProvider for MyMemoryProvider {
    fn name(&self) -> &'static str {
        "MyMemory"
    }

    fn translate<'a>(
        &'a self,
        client: &'a reqwest::Client,
        req: &'a TranslateRequest,
    ) -> Pin<Box<dyn Future<Output = Result<TranslateResponse, TranslateError>> + Send + 'a>> {
        Box::pin(async move {
            // MyMemory требует явный исходный язык и ограничен ~500 байтами на GET-запрос
            if req.text.len() > 480 {
                return Err(TranslateError::Provider(
                    crate::i18n::pick(
                        "Резервный провайдер поддерживает до 500 символов",
                        "Fallback provider supports up to 500 characters",
                    )
                    .to_string(),
                ));
            }

            let src = if req.source_lang == "auto" {
                guess_script_lang(&req.text).to_string()
            } else {
                req.source_lang.clone()
            };
            let pair = format!("{src}|{}", req.target_lang);

            let resp = client
                .get("https://api.mymemory.translated.net/get")
                .query(&[("q", req.text.as_str()), ("langpair", pair.as_str())])
                .send()
                .await
                .map_err(classify_reqwest_error)?;

            if resp.status().as_u16() == 429 {
                return Err(TranslateError::RateLimited);
            }
            if !resp.status().is_success() {
                return Err(TranslateError::Provider(format!(
                    "HTTP {}",
                    resp.status().as_u16()
                )));
            }

            let parsed: MyMemoryApiResp = resp.json().await.map_err(|e| {
                TranslateError::Provider(if crate::i18n::runtime_is_en() {
                    format!("Invalid response: {e}")
                } else {
                    format!("Некорректный ответ: {e}")
                })
            })?;

            let status_code = parsed
                .response_status
                .as_ref()
                .and_then(|v| v.as_u64().or_else(|| v.as_str()?.parse::<u64>().ok()))
                .unwrap_or(200);
            if status_code == 429 {
                return Err(TranslateError::RateLimited);
            }

            let translated = parsed
                .response_data
                .and_then(|d| d.translated_text)
                .unwrap_or_default();

            if translated.trim().is_empty() {
                return Err(TranslateError::Provider(
                    crate::i18n::pick("Пустой ответ от MyMemory", "Empty response from MyMemory")
                        .to_string(),
                ));
            }

            Ok(TranslateResponse {
                translated_text: translated,
                detected_source: src,
                target_lang: req.target_lang.clone(),
                provider: self.name().to_string(),
                from_cache: false,
            })
        })
    }
}

fn classify_reqwest_error(err: reqwest::Error) -> TranslateError {
    if err.is_timeout() {
        TranslateError::Timeout
    } else if err.is_connect() || err.is_request() {
        TranslateError::Network
    } else {
        TranslateError::Provider(err.to_string())
    }
}

fn normalize_lang(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("auto") {
        return "auto".to_string();
    }
    if trimmed.eq_ignore_ascii_case("zh-cn") || trimmed.eq_ignore_ascii_case("zh") {
        return "zh-CN".to_string();
    }
    trimmed.to_lowercase()
}

fn same_lang(a: &str, b: &str) -> bool {
    let base_a = a.split('-').next().unwrap_or(a).to_lowercase();
    let base_b = b.split('-').next().unwrap_or(b).to_lowercase();
    base_a == base_b
}

/// Определяет, преобладает ли кириллица в тексте (для автопереключения RU↔EN)
fn is_predominantly_cyrillic(text: &str) -> bool {
    let mut cyr = 0usize;
    let mut other_alpha = 0usize;
    for ch in text.chars() {
        if ('\u{0400}'..='\u{04FF}').contains(&ch) {
            cyr += 1;
        } else if ch.is_alphabetic() {
            other_alpha += 1;
        }
    }
    cyr > 0 && cyr >= other_alpha
}

fn guess_script_lang(text: &str) -> &'static str {
    if is_predominantly_cyrillic(text) {
        "ru"
    } else {
        "en"
    }
}
