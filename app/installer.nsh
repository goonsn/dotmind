; Closes every copy of Mindspeck before its files are replaced. Assistants keep small bridges open that run from
; the same file. This runs as 32-bit, where Get-Process does not know the path of a 64-bit program. The usual check overlooks a single one of those, and the setup then fails without a word.
!macro customCheckAppRunning
  System::Call 'Kernel32::SetEnvironmentVariable(t "DOTMIND_EXE", t "$INSTDIR\${APP_EXECUTABLE_FILENAME}")i.r0'
  nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "$$e = $$env:DOTMIND_EXE; $$g = { @(Get-CimInstance Win32_Process | ? { $$_.ExecutablePath -eq $$e } | % { Get-Process -Id $$_.ProcessId -EA 0 }) }; & $$g | % { [void]$$_.CloseMainWindow() }; for ($$i = 0; $$i -lt 10 -and (& $$g | ? { $$_.MainWindowHandle -ne 0 }); $$i++) { sleep -m 400 }; for ($$i = 0; $$i -lt 12; $$i++) { $$l = & $$g; if (!$$l) { exit 0 }; $$l | Stop-Process -Force -EA 0; sleep -m 400 }; exit 1"`
  Pop $R0
  ${if} $R0 == "error"
    ; No PowerShell on this computer.
    nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    Sleep 500
  ${elseIf} $R0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "Mindspeck is still open and could not be closed. Close it, then run this setup again." /SD IDOK
    Quit
  ${endIf}
!macroend
