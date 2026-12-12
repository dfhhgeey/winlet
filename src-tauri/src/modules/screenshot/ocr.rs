/// Распознавание текста на экране через встроенный Windows OCR API (ru / en / языки профиля)
#[cfg(windows)]
pub fn recognize_rgba_text(width: u32, height: u32, rgba: &[u8]) -> Result<String, String> {
    use windows::{
        core::HSTRING,
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
        Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED},
    };

    if width == 0 || height == 0 || rgba.len() < (width as usize) * (height as usize) * 4 {
        return Err(crate::i18n::pick(
            "Некорректные данные изображения для OCR",
            "Invalid image data for OCR",
        )
        .to_string());
    }

    // Небольшой апскейл 2x улучшает распознавание мелкого шрифта интерфейса
    let (src_w, src_h, scaled_rgba): (u32, u32, std::borrow::Cow<'_, [u8]>) =
        if width < 140 || height < 48 {
            let nw = width * 2;
            let nh = height * 2;
            let mut up = vec![0u8; (nw as usize) * (nh as usize) * 4];
            for y in 0..nh as usize {
                let sy = y / 2;
                for x in 0..nw as usize {
                    let sx = x / 2;
                    let si = (sy * width as usize + sx) * 4;
                    let di = (y * nw as usize + x) * 4;
                    up[di..di + 4].copy_from_slice(&rgba[si..si + 4]);
                }
            }
            (nw, nh, std::borrow::Cow::Owned(up))
        } else {
            (width, height, std::borrow::Cow::Borrowed(rgba))
        };

    // Конвертация RGBA -> BGRA для SoftwareBitmap(BitmapPixelFormat::Bgra8)
    let mut bgra = vec![0u8; scaled_rgba.len()];
    for (src, dst) in scaled_rgba.chunks_exact(4).zip(bgra.chunks_exact_mut(4)) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
        dst[3] = src[3];
    }

    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let need_uninit = hr.is_ok();

    let run = || -> windows_core::Result<String> {
        let writer = DataWriter::new()?;
        writer.WriteBytes(&bgra)?;
        let buffer = writer.DetachBuffer()?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            src_w as i32,
            src_h as i32,
        )?;

        let run_with_engine = |engine: &OcrEngine| -> windows_core::Result<String> {
            let result = engine.RecognizeAsync(&bitmap)?.get()?;
            if let Ok(lines) = result.Lines() {
                let count = lines.Size().unwrap_or(0);
                if count > 0 {
                    let mut out = Vec::with_capacity(count as usize);
                    for i in 0..count {
                        if let Ok(line) = lines.GetAt(i) {
                            if let Ok(txt) = line.Text() {
                                let s = txt.to_string();
                                if !s.trim().is_empty() {
                                    out.push(s);
                                }
                            }
                        }
                    }
                    if !out.is_empty() {
                        return Ok(out.join("\n"));
                    }
                }
            }
            Ok(result.Text()?.to_string().trim().to_string())
        };

        // 1. Сначала пробуем языки профиля пользователя Windows
        if let Ok(profile_engine) = OcrEngine::TryCreateFromUserProfileLanguages() {
            if let Ok(txt) = run_with_engine(&profile_engine) {
                if !txt.trim().is_empty() {
                    return Ok(txt);
                }
            }
        }

        // 2. Если профиль пустой или текст не распознан — перебираем установленные (приоритет ru, затем en)
        let mut lang_tags = Vec::new();
        if let Ok(avail) = OcrEngine::AvailableRecognizerLanguages() {
            let len = avail.Size().unwrap_or(0);
            for i in 0..len {
                if let Ok(lang) = avail.GetAt(i) {
                    if let Ok(tag) = lang.LanguageTag() {
                        lang_tags.push(tag.to_string());
                    }
                }
            }
        }

        // Сортируем языки с приоритетом активного языка (en/ru)
        let en = crate::i18n::runtime_is_en();
        lang_tags.sort_by_key(|tag| {
            let lower = tag.to_lowercase();
            if lower.starts_with(if en { "en" } else { "ru" }) {
                0
            } else if lower.starts_with(if en { "ru" } else { "en" }) {
                1
            } else {
                2
            }
        });

        for tag in lang_tags {
            let htag = HSTRING::from(tag);
            if let Ok(lang) = Language::CreateLanguage(&htag) {
                if let Ok(engine) = OcrEngine::TryCreateFromLanguage(&lang) {
                    if let Ok(txt) = run_with_engine(&engine) {
                        if !txt.trim().is_empty() {
                            return Ok(txt);
                        }
                    }
                }
            }
        }

        Ok(String::new())
    };

    let res = run().map_err(|e| {
        if crate::i18n::runtime_is_en() {
            format!("Windows OCR error: {e}")
        } else {
            format!("Ошибка Windows OCR: {e}")
        }
    });

    if need_uninit {
        unsafe {
            CoUninitialize();
        }
    }

    res
}

#[cfg(not(windows))]
pub fn recognize_rgba_text(_width: u32, _height: u32, _rgba: &[u8]) -> Result<String, String> {
    Err(crate::i18n::pick(
        "Windows OCR доступен только на Windows",
        "Windows OCR is only available on Windows",
    )
    .to_string())
}
