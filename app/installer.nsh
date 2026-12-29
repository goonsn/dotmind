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

; Only when Mindspeck is really removed, not when a new version replaces it. The files are still there at this point.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Takes the lines out of Claude Code and Google's tools that would start a program that is gone.
    nsExec::Exec /TIMEOUT=20000 `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --unlink`
    Pop $R0
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/S" $R1
    ${if} ${Errors}
      MessageBox MB_OK "Mindspeck is being removed. Your notes stay on this computer, in the folder .dotmind in your user folder.$\r$\n$\r$\nIf you added Mindspeck to the Claude app, remove it there too, under Settings, Extensions."
    ${endIf}
    ClearErrors
  ${endIf}
!macroend
