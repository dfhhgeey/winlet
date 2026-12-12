#[cfg(windows)]
use windows::{
    core::{w, PCWSTR},
    Win32::{
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
            COINIT_APARTMENTTHREADED,
        },
        UI::{
            Shell::{
                Common::COMDLG_FILTERSPEC, FileOpenDialog, IFileOpenDialog, ShellExecuteW,
                FOS_FILEMUSTEXIST, FOS_NODEREFERENCELINKS, SIGDN_FILESYSPATH,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
};

/// Запускает файл, программу или ярлык (.exe / .lnk) стандартным обработчиком Windows
#[cfg(windows)]
pub fn open_shell_item(path: &str) -> Result<(), String> {
    let wide_path: Vec<u16> = path.encode_utf16().chain(Some(0)).collect();
    let res = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(wide_path.as_ptr()),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    if (res.0 as isize) <= 32 {
        return Err(format!("Failed to open '{path}' (ShellExecute code {})", res.0 as isize));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_shell_item(_path: &str) -> Result<(), String> {
    Err("Supported on Windows only".to_string())
}

/// Открывает Windows Terminal (wt.exe), а если не установлен — PowerShell
#[cfg(windows)]
pub fn open_terminal() -> Result<(), String> {
    if open_shell_item("wt.exe").is_ok() {
        return Ok(());
    }
    open_shell_item("powershell.exe")
}

#[cfg(not(windows))]
pub fn open_terminal() -> Result<(), String> {
    Err("Supported on Windows only".to_string())
}

/// Открывает системный диалог выбора программы или ярлыка (.exe / .lnk) в STA COM потоке
#[cfg(windows)]
pub fn pick_shortcut_file_dialog(en: bool) -> Option<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    let picked = unsafe { run_file_open_dialog(en) };

    unsafe {
        CoUninitialize();
    }
    picked
}

#[cfg(windows)]
unsafe fn run_file_open_dialog(en: bool) -> Option<String> {
    let dialog: IFileOpenDialog =
        CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL).ok()?;

    let _ = dialog.SetTitle(if en {
        w!("Select an app or shortcut")
    } else {
        w!("Выберите приложение или ярлык")
    });
    if let Ok(mut opts) = dialog.GetOptions() {
        opts |= FOS_FILEMUSTEXIST | FOS_NODEREFERENCELINKS;
        let _ = dialog.SetOptions(opts);
    }

    let filters = [
        COMDLG_FILTERSPEC {
            pszName: if en {
                w!("Apps & shortcuts (*.exe; *.lnk)")
            } else {
                w!("Приложения и ярлыки (*.exe; *.lnk)")
            },
            pszSpec: w!("*.exe;*.lnk;*.bat;*.cmd;*.url"),
        },
        COMDLG_FILTERSPEC {
            pszName: if en {
                w!("All files (*.*)")
            } else {
                w!("Все файлы (*.*)")
            },
            pszSpec: w!("*.*"),
        },
    ];
    let _ = dialog.SetFileTypes(&filters);

    if dialog.Show(None).is_err() {
        return None;
    }

    let item = dialog.GetResult().ok()?;
    let pwstr = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
    let path = pwstr.to_string().ok();
    CoTaskMemFree(Some(pwstr.0 as *const core::ffi::c_void));
    path
}

#[cfg(not(windows))]
pub fn pick_shortcut_file_dialog(_en: bool) -> Option<String> {
    None
}
