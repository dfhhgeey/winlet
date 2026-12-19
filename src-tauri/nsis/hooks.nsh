!macro NSIS_HOOK_POSTUNINSTALL
  ; Remove %APPDATA%\win-island when the user chooses to delete app data (never on /UPDATE)
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$APPDATA\win-island"
    RmDir /r "$LOCALAPPDATA\win-island"
  ${EndIf}
!macroend
