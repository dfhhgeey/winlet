/// Декодирует QR-код из буфера RGBA8888 (проверяя обычный и инвертированный контраст)
pub fn decode_qr_from_rgba(width: u32, height: u32, rgba: &[u8]) -> Option<String> {
    if width < 8 || height < 8 || rgba.len() < (width as usize) * (height as usize) * 4 {
        return None;
    }

    let w = width as usize;
    let h = height as usize;
    let mut luma = vec![0u8; w * h];
    for (i, px) in rgba.chunks_exact(4).take(w * h).enumerate() {
        let r = px[0] as u32;
        let g = px[1] as u32;
        let b = px[2] as u32;
        luma[i] = ((77 * r + 150 * g + 29 * b) >> 8) as u8;
    }

    if let Some(decoded) = try_decode_luma(w, h, &luma) {
        return Some(decoded);
    }

    // Повторная попытка с инверсией для светлых QR-кодов на тёмном фоне
    for v in &mut luma {
        *v = 255 - *v;
    }
    try_decode_luma(w, h, &luma)
}

fn try_decode_luma(width: usize, height: usize, luma: &[u8]) -> Option<String> {
    let mut prepared = rqrr::PreparedImage::prepare_from_greyscale(width, height, |x, y| {
        luma[y * width + x]
    });
    let grids = prepared.detect_grids();
    for grid in grids {
        if let Ok((_meta, content)) = grid.decode() {
            let trimmed = content.trim().to_string();
            if !trimmed.is_empty() {
                return Some(trimmed);
            }
        }
    }
    None
}
