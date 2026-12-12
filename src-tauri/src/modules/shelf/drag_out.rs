use std::path::Path;
use std::thread;

#[cfg(windows)]
use std::mem::ManuallyDrop;

#[cfg(windows)]
use windows::{
    core::{implement, HRESULT},
    Win32::{
        Foundation::{
            BOOL, DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS,
            DV_E_FORMATETC, E_NOTIMPL, HGLOBAL, S_OK,
        },
        System::{
            Com::{
                IAdviseSink, IDataObject, IDataObject_Impl, IEnumFORMATETC, IEnumSTATDATA,
                DVASPECT_CONTENT, FORMATETC, STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE},
            Ole::{
                DoDragDrop, IDropSource, IDropSource_Impl, OleInitialize, OleUninitialize,
                DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK,
            },
            SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS},
        },
        UI::Shell::{SHCreateStdEnumFmtEtc, DROPFILES},
    },
};

#[cfg(windows)]
const CF_HDROP: u16 = 15;

/// Формирует блок памяти HGLOBAL со структурой DROPFILES (CF_HDROP) для одного или нескольких файлов
#[cfg(windows)]
unsafe fn build_hdrop_hglobal(paths: &[String]) -> windows::core::Result<HGLOBAL> {
    let mut utf16: Vec<u16> = Vec::new();
    for p in paths {
        utf16.extend(p.encode_utf16());
        utf16.push(0);
    }
    // Финальный двойной нулевой терминатор
    utf16.push(0);

    let header_size = std::mem::size_of::<DROPFILES>();
    let path_bytes = utf16.len() * 2;
    let total_size = header_size + path_bytes;

    let mut df = DROPFILES::default();
    df.pFiles = header_size as u32;
    df.fWide = BOOL(1);

    let hmem = GlobalAlloc(GMEM_MOVEABLE, total_size)?;
    let ptr = GlobalLock(hmem) as *mut u8;
    if ptr.is_null() {
        return Err(windows::core::Error::from(E_NOTIMPL));
    }

    std::ptr::copy_nonoverlapping((&df as *const DROPFILES) as *const u8, ptr, header_size);
    std::ptr::copy_nonoverlapping(utf16.as_ptr() as *const u8, ptr.add(header_size), path_bytes);
    let _ = GlobalUnlock(hmem);
    Ok(hmem)
}

#[cfg(windows)]
#[implement(IDropSource)]
struct ShelfDropSource;

#[cfg(windows)]
impl IDropSource_Impl for ShelfDropSource_Impl {
    fn QueryContinueDrag(&self, fescapepressed: BOOL, grfkeystate: MODIFIERKEYS_FLAGS) -> HRESULT {
        if fescapepressed.as_bool() {
            return DRAGDROP_S_CANCEL;
        }
        if (grfkeystate.0 & MK_LBUTTON.0) == 0 {
            return DRAGDROP_S_DROP;
        }
        S_OK
    }

    fn GiveFeedback(&self, _dweffect: DROPEFFECT) -> HRESULT {
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

#[cfg(windows)]
#[implement(IDataObject)]
struct ShelfDataObject {
    paths: Vec<String>,
}

#[cfg(windows)]
impl IDataObject_Impl for ShelfDataObject_Impl {
    fn GetData(&self, pformatetcin: *const FORMATETC) -> windows::core::Result<STGMEDIUM> {
        if pformatetcin.is_null() {
            return Err(DV_E_FORMATETC.into());
        }
        let fmt = unsafe { &*pformatetcin };
        if fmt.cfFormat != CF_HDROP || (fmt.tymed & (TYMED_HGLOBAL.0 as u32)) == 0 {
            return Err(DV_E_FORMATETC.into());
        }
        let hglobal = unsafe { build_hdrop_hglobal(&self.paths)? };
        Ok(STGMEDIUM {
            tymed: TYMED_HGLOBAL.0 as u32,
            u: STGMEDIUM_0 { hGlobal: hglobal },
            pUnkForRelease: ManuallyDrop::new(None),
        })
    }

    fn GetDataHere(
        &self,
        _pformatetc: *const FORMATETC,
        _pmedium: *mut STGMEDIUM,
    ) -> windows::core::Result<()> {
        Err(E_NOTIMPL.into())
    }

    fn QueryGetData(&self, pformatetc: *const FORMATETC) -> HRESULT {
        if pformatetc.is_null() {
            return DV_E_FORMATETC;
        }
        let fmt = unsafe { &*pformatetc };
        if fmt.cfFormat == CF_HDROP && (fmt.tymed & (TYMED_HGLOBAL.0 as u32)) != 0 {
            S_OK
        } else {
            DV_E_FORMATETC
        }
    }

    fn GetCanonicalFormatEtc(
        &self,
        _pformatectin: *const FORMATETC,
        pformatetcout: *mut FORMATETC,
    ) -> HRESULT {
        if !pformatetcout.is_null() {
            unsafe {
                (*pformatetcout).ptd = std::ptr::null_mut();
            }
        }
        E_NOTIMPL
    }

    fn SetData(
        &self,
        _pformatetc: *const FORMATETC,
        _pmedium: *const STGMEDIUM,
        _frelease: BOOL,
    ) -> windows::core::Result<()> {
        Err(E_NOTIMPL.into())
    }

    fn EnumFormatEtc(&self, _dwdirection: u32) -> windows::core::Result<IEnumFORMATETC> {
        let fmts = [FORMATETC {
            cfFormat: CF_HDROP,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        }];
        unsafe { SHCreateStdEnumFmtEtc(&fmts) }
    }

    fn DAdvise(
        &self,
        _pformatetc: *const FORMATETC,
        _advf: u32,
        _padvsink: Option<&IAdviseSink>,
    ) -> windows::core::Result<u32> {
        Err(E_NOTIMPL.into())
    }

    fn DUnadvise(&self, _dwconnection: u32) -> windows::core::Result<()> {
        Err(E_NOTIMPL.into())
    }

    fn EnumDAdvise(&self) -> windows::core::Result<IEnumSTATDATA> {
        Err(E_NOTIMPL.into())
    }
}

/// Запускает нативное перетаскивание файлов Windows (OLE DoDragDrop с CF_HDROP) в отдельном STA-потоке,
/// позволяя вытаскивать файлы с Полки прямо в Проводник, Telegram, Discord, браузер и другие окна
pub fn start_native_file_drag(paths: Vec<String>) -> Result<(), String> {
    let valid: Vec<String> = paths
        .into_iter()
        .filter(|p| !p.trim().is_empty() && Path::new(p).exists())
        .collect();

    if valid.is_empty() {
        return Err(
            crate::i18n::pick("Файлы не найдены на диске", "Files not found on disk").to_string(),
        );
    }

    #[cfg(windows)]
    {
        thread::spawn(move || unsafe {
            let ole_hr = OleInitialize(None);
            let data_obj: IDataObject = ShelfDataObject { paths: valid }.into();
            let drop_src: IDropSource = ShelfDropSource.into();
            let mut effect = DROPEFFECT(0);
            let _ = DoDragDrop(
                &data_obj,
                &drop_src,
                DROPEFFECT_COPY | DROPEFFECT_LINK,
                &mut effect,
            );
            if ole_hr.is_ok() {
                OleUninitialize();
            }
        });
    }

    Ok(())
}
