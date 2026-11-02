; TOKO PODOMORO installer (NSIS 3). docs/design.md section 11.2.
;
; Inputs (relative to this script; override with /D):
;   NODE_DIR  folder holding the portable Windows node.exe (x64, Node 26)   default: node
;   APP_DIR   staged app from `node installer/prepare.mjs`                  default: build\app
;   VERSION   shown in Apps & features and the setup file name              default: 0.0.0
; Build:  makensis /DVERSION=0.2.0 installer\toko-podomoro.nsi
; Output: installer\output\TokoPodomoro-Setup-<VERSION>.exe
;
; Installs to C:\Program Files\TokoPodomoro. Data lives in C:\ProgramData\TokoPodomoro and is
; never removed by the uninstaller.

Unicode true
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef NODE_DIR
  !define NODE_DIR "node"
!endif
!ifndef APP_DIR
  !define APP_DIR "build\app"
!endif

!if ! /FileExists "${NODE_DIR}\node.exe"
  !error "node.exe not found in ${NODE_DIR}. Download the Node 26 Windows x64 zip and copy node.exe there."
!endif
!if ! /FileExists "${APP_DIR}\main.js"
  !error "${APP_DIR}\main.js not found. Run: pnpm build && node installer/prepare.mjs"
!endif

!define APP_NAME "TOKO PODOMORO"
!define APP_KEY "TokoPodomoro"
!define PUBLISHER "TOKO PODOMORO"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}"
!define DATA_DIR "$COMMONPROGRAMDATA\${APP_KEY}"
; Server binary name once installed. The source file is still `node.exe` (standard Node 26
; Windows build); the installer renames it on the way out so the process is unique in Task
; Manager, kill-able by name, and never confused with another Node install on the PC.
!define SERVER_EXE "tokopodomoro-server.exe"
; Shortcuts run the launcher with wscript (no console window). Not $SYSDIR: this installer is a
; 32-bit program, where $SYSDIR is SysWOW64; the stored path must be the 64-bit System32.
!define LAUNCH_TARGET "$WINDIR\System32\wscript.exe"
!define LAUNCH_ICON "$INSTDIR\logo.ico"
!define LAUNCH_ARGS '"$INSTDIR\launcher.vbs"'

Name "${APP_NAME}"
!if ! /FileExists "output\*"
  !system 'mkdir output'
!endif
OutFile "output\TokoPodomoro-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\${APP_KEY}"
RequestExecutionLevel admin
ShowInstDetails show
ShowUninstDetails show

; Setup and uninstaller executable icons.
Icon "logo.ico"
UninstallIcon "logo.ico"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=0 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "FileDescription" "${APP_NAME} Setup"
VIAddVersionKey /LANG=0 "CompanyName" "${PUBLISHER}"
VIAddVersionKey /LANG=0 "LegalCopyright" "${PUBLISHER}"

!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"

!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Buka ${APP_NAME} sekarang"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"

; Stops a running TOKO PODOMORO server so its files can be replaced or removed. Only touches
; processes that belong to this install (unique binary name + path/cmdline match); other Node
; programs on the PC are left alone.
!macro StopServer
  DetailPrint "Menghentikan ${APP_NAME} yang sedang berjalan..."
  ; 1. Kill wscript.exe running our launcher.vbs (cmdline mentions the install key).
  nsExec::ExecToLog `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='wscript.exe'\" | Where-Object { $$_.CommandLine -like '*${APP_KEY}*' } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
  Pop $0
  ; 2. Kill our server binary by its unique name — covers every launch path.
  nsExec::ExecToLog `taskkill /F /IM ${SERVER_EXE} /T`
  Pop $0
  ; 3. Legacy sweep: older installs ran node.exe. Match by path or cmdline that mentions the
  ;    install key, so other node.exe processes on the PC are not touched.
  nsExec::ExecToLog `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $$_.ExecutablePath -like '*${APP_KEY}*' -or $$_.CommandLine -like '*${APP_KEY}*' } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
  Pop $0
  ; Give antivirus a moment to release the file handle after the kill.
  Sleep 2500
!macroend

; Writes the server binary with retries and a reboot-time fallback. Extracts to a .new sidecar
; so the running binary (if any) does not block extraction, then atomically renames into place;
; if the final rename cannot happen because the old file is still locked, Windows is asked to
; finish it on the next boot (MoveFileEx MOVEFILE_DELAY_UNTIL_REBOOT), and the Finish page
; offers a restart.
!macro InstallServerBinary
  SetOutPath "$INSTDIR\node"
  StrCpy $R0 0
  server_retry:
    ClearErrors
    SetOverwrite try
    File "/oname=${SERVER_EXE}.new" "${NODE_DIR}\node.exe"
    ${If} ${Errors}
      IntOp $R0 $R0 + 1
      ${If} $R0 < 5
        DetailPrint "Server binary terkunci, mencoba lagi dalam 2 detik ($R0/5)..."
        !insertmacro StopServer
        Sleep 2000
        Goto server_retry
      ${Else}
        DetailPrint "Peringatan: server binary tidak dapat ditulis sekarang."
      ${EndIf}
    ${EndIf}
  SetOverwrite on

  ; Remove old server binary (and legacy node.exe) in place; schedule for reboot if locked.
  Delete /REBOOTOK "$INSTDIR\node\${SERVER_EXE}"
  Delete /REBOOTOK "$INSTDIR\node\node.exe"
  ClearErrors
  Rename "$INSTDIR\node\${SERVER_EXE}.new" "$INSTDIR\node\${SERVER_EXE}"
  ${If} ${Errors}
    ; Target still locked. Schedule the rename for the next reboot and nudge the user.
    Rename /REBOOTOK "$INSTDIR\node\${SERVER_EXE}.new" "$INSTDIR\node\${SERVER_EXE}"
    DetailPrint "Server binary akan diganti saat PC di-restart."
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "${APP_NAME} membutuhkan Windows 64-bit."
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Function un.onInit
  SetRegView 64
FunctionEnd

Function LaunchApp
  Exec '"${LAUNCH_TARGET}" ${LAUNCH_ARGS}'
FunctionEnd

Section "Install"
  SetShellVarContext all
  !insertmacro StopServer

  ; Replace program files completely on upgrade; the data folder is not touched.
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\node"

  SetOutPath "$INSTDIR"
  File "launcher.vbs"
  File "logo.ico"
  SetOutPath "$INSTDIR\app"
  File /r "${APP_DIR}\*.*"
  ; Server binary last: it is the only file a running install can still have locked, and the
  ; macro handles retry + reboot-time replace on its own.
  !insertmacro InstallServerBinary

  ; Data folder: created here (by the admin) and made writable for every local user, because the
  ; server runs as the logged-in user. S-1-5-32-545 = BUILTIN\Users (any Windows language).
  CreateDirectory "${DATA_DIR}"
  nsExec::ExecToLog 'icacls "${DATA_DIR}" /grant *S-1-5-32-545:(OI)(CI)M /T /C /Q'
  Pop $0

  ; Shortcuts: desktop, Start Menu, and Startup (autostart on login, every user).
  SetOutPath "$INSTDIR"
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "${LAUNCH_TARGET}" '${LAUNCH_ARGS}' "${LAUNCH_ICON}" 0
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "${LAUNCH_TARGET}" '${LAUNCH_ARGS}' "${LAUNCH_ICON}" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\Hapus ${APP_NAME}.lnk" "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMSTARTUP\${APP_NAME}.lnk" "${LAUNCH_TARGET}" '${LAUNCH_ARGS}' "${LAUNCH_ICON}" 0

  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKLM "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext all
  !insertmacro StopServer

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMSTARTUP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\node"
  Delete "$INSTDIR\launcher.vbs"
  Delete "$INSTDIR\logo.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKLM "${UNINSTALL_KEY}"

  ; Data toko (database, config, backup) default DISIMPAN agar bisa dipakai lagi saat reinstall.
  ; Silent uninstall (/S) selalu menyimpan data — biar installer baru yang pakai quiet-uninstall
  ; sebelum install ulang tidak sengaja hapus data pelanggan.
  ; Folder nota PDF di %USERPROFILE%\Documents\TokoPodomoro\Nota\ tidak pernah disentuh.
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION \
      "Hapus juga data toko (produk, transaksi, pengaturan, backup) di ${DATA_DIR}?$\r$\n$\r$\nPilih Tidak untuk menyimpan data agar dapat dipakai kembali jika ${APP_NAME} dipasang ulang." \
      /SD IDNO IDYES wipe_data IDNO keep_data
    wipe_data:
      RMDir /r "${DATA_DIR}"
      DetailPrint "Data toko di ${DATA_DIR} ikut dihapus."
      Goto data_done
    keep_data:
      DetailPrint "Data toko tetap disimpan di ${DATA_DIR}"
    data_done:
  ${Else}
    DetailPrint "Data toko tetap disimpan di ${DATA_DIR}"
  ${EndIf}
SectionEnd
