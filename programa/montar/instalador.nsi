; Cria o Distopia-Bolastica.exe (o que a pessoa baixa). Quem chama este arquivo é o montar.js.
;
; Ele instala só para quem abriu, sem pedir senha de administrador, cria os atalhos e já abre o programa.
; Se esta versão já está instalada, ele só abre o programa: dá para usar sempre este mesmo arquivo.
; Aberto de dentro da pasta do servidor (a que tem o server.js), ele avisa o programa que este é o PC do dono.
; Os dados do servidor (contas, mensagens, figurinhas...) ficam em outro canto e este arquivo nunca mexe neles.

Unicode true
!ifdef RAPIDO
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
  SetCompressorDictSize 64
!endif
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "x64.nsh"

!define NOME "Distopia Bolastica"
!define EXE "${NOME}.exe"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\DistopiaBolastica"
!define LIGAR_JUNTO "Software\Microsoft\Windows\CurrentVersion"
!define FUNDO "211928"
!define TEXTO "F6EDE8"

Name "${NOME}"
Caption "${NOME}"
OutFile "${SAIDA}\Distopia-Bolastica.exe"
InstallDir "$LOCALAPPDATA\Programs\${NOME}"
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
AllowSkipFiles off
BrandingText " "
VIProductVersion "${VERSAO}.0"
VIAddVersionKey /LANG=1046 "ProductName" "${NOME}"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do ${NOME}"
VIAddVersionKey /LANG=1046 "CompanyName" "${NOME}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "${NOME}"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSAO}"

Var jaTinha

; ---------- A janelinha: só a barra de progresso ----------
!define MUI_ICON "..\telas\icone.ico"
!define MUI_UNICON "..\telas\icone.ico"
!define MUI_BGCOLOR "${FUNDO}"
!define MUI_TEXTCOLOR "${TEXTO}"
!define MUI_INSTFILESPAGE_PROGRESSBAR "colored"
!define MUI_INSTFILESPAGE_COLORS "FF6FAE ${FUNDO}"
!define MUI_PAGE_HEADER_TEXT "Instalando o ${NOME}"
!define MUI_PAGE_HEADER_SUBTEXT "Leva menos de um minuto, e ele abre sozinho no fim."
!define MUI_PAGE_CUSTOMFUNCTION_SHOW aparencia
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_HEADER_TEXT "Desinstalando o ${NOME}"
!define MUI_PAGE_HEADER_SUBTEXT " "
!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.aparencia
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

!macro aparencia un
  Function ${un}aparencia
    SetCtlColors $HWNDPARENT "${TEXTO}" "${FUNDO}"
    SetCtlColors $mui.InstFilesPage "${TEXTO}" "${FUNDO}"
    SetCtlColors $mui.InstFilesPage.Text "${TEXTO}" "${FUNDO}"
    ; a barra rosa (com o tema do Windows ela seria sempre verde)
    System::Call 'uxtheme::SetWindowTheme(p $mui.InstFilesPage.ProgressBar, w " ", w " ")'
    SendMessage $mui.InstFilesPage.ProgressBar ${PBM_SETBARCOLOR} 0 0xAE6FFF
    SendMessage $mui.InstFilesPage.ProgressBar ${PBM_SETBKCOLOR} 0 0x3D2833
    ; sem os botões e as linhas: não tem nada para escolher
    !insertmacro esconder 1
    !insertmacro esconder 2
    !insertmacro esconder 3
    !insertmacro esconder 1028
    !insertmacro esconder 1256
    !insertmacro esconder 1035
    !insertmacro esconder 1036
    ; e a janela fica baixinha, só com o que sobrou
    System::Call '*(i, i, i, i) p .r0'
    System::Call 'user32::GetWindowRect(p $HWNDPARENT, p r0)'
    System::Call '*$0(i .r1, i .r2, i .r3, i .r4)'
    System::Free $0
    IntOp $3 $3 - $1 ; largura
    IntOp $4 $4 - $2 ; altura
    IntOp $5 $4 * 27
    IntOp $5 $5 / 100
    IntOp $2 $2 + $5
    IntOp $4 $4 * 46
    IntOp $4 $4 / 100
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i r3, i r4, i 0x14)'
  FunctionEnd
!macroend
!macro esconder qual
  GetDlgItem $0 $HWNDPARENT ${qual}
  ShowWindow $0 ${SW_HIDE}
!macroend

; ---------- Fechar o programa que está aberto ----------
; Ele salva tudo antes de fechar. Aqui a gente espera o arquivo dele ficar livre.
!macro fecharPrograma un
  Function ${un}fecharPrograma
    ${IfNot} ${FileExists} "$INSTDIR\${EXE}"
      Return
    ${EndIf}
    DetailPrint "Fechando o ${NOME}..."
    ExecWait '"$INSTDIR\${EXE}" --fechar'
    StrCpy $R0 0
    ${Do}
      ClearErrors
      FileOpen $R1 "$INSTDIR\${EXE}" a
      ${IfNot} ${Errors}
        FileClose $R1
        ${ExitDo}
      ${EndIf}
      Sleep 250
      IntOp $R0 $R0 + 1
      ${If} $R0 > 60
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "O ${NOME} ainda está aberto. Feche ele (também no ícone perto do relógio) e clique em Repetir." /SD IDCANCEL IDRETRY +2
          Quit
        StrCpy $R0 0
      ${EndIf}
    ${Loop}
    ClearErrors
  FunctionEnd
!macroend
!insertmacro fecharPrograma ""
!insertmacro fecharPrograma "un."

Function abrirPrograma
  SetOutPath "$INSTDIR"
  ${If} ${FileExists} "$EXEDIR\server.js"
  ${AndIf} ${FileExists} "$EXEDIR\abrir-para-amigos.js"
    Exec '"$INSTDIR\${EXE}" --pasta="$EXEDIR"'
  ${Else}
    Exec '"$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

; ---------- Instalar ----------
Function .onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${NOME}" ; (o lugar é sempre este)
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONINFORMATION "O programa precisa do Windows 10 ou 11 de 64 bits.$\r$\n$\r$\nNeste computador, use o ${NOME} pelo navegador, com o mesmo link." /SD IDOK
    Quit
  ${EndIf}
  ; clicou duas vezes seguidas: só um instalador de cada vez
  System::Call 'kernel32::CreateMutexW(p 0, i 1, w "DistopiaBolasticaInstalador") p .r1 ?e'
  Pop $0
  ${If} $0 = 183
    Quit
  ${EndIf}
  ; esta versão já está instalada: só abre
  ReadRegStr $0 HKCU "${REG}" "DisplayVersion"
  ${If} $0 == "${VERSAO}"
  ${AndIf} ${FileExists} "$INSTDIR\${EXE}"
  ${AndIf} ${FileExists} "$INSTDIR\resources\app.asar"
  ${AndIf} ${FileExists} "$INSTDIR\resources.pak"
  ${AndIf} ${FileExists} "$INSTDIR\icudtl.dat"
    Call abrirPrograma
    SetErrorLevel 0
    Quit
  ${EndIf}
FunctionEnd

Section
  SetDetailsPrint textonly
  StrCpy $jaTinha 0
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    StrCpy $jaTinha 1
  ${EndIf}

  ; 1. copia tudo para uma pasta ao lado: se faltar espaço ou a luz cair no meio, a versão de antes continua inteira
  RMDir /r "$INSTDIR-novo"
  SetOutPath "$INSTDIR-novo"
  DetailPrint "Copiando os arquivos..."
  SetDetailsPrint none
  File /r "${SAIDA}\programa\*.*"
  WriteUninstaller "$INSTDIR-novo\Desinstalar.exe"
  SetDetailsPrint textonly
  SetOutPath "$TEMP"

  ; 2. troca a versão de antes pela nova
  Call fecharPrograma
  RMDir /r "$INSTDIR-velho"
  StrCpy $R0 0
  ${Do}
    ClearErrors
    ${If} ${FileExists} "$INSTDIR\*.*"
      Rename "$INSTDIR" "$INSTDIR-velho"
    ${EndIf}
    ${IfNot} ${Errors}
      Rename "$INSTDIR-novo" "$INSTDIR"
    ${EndIf}
    ${IfNot} ${Errors}
      ${ExitDo}
    ${EndIf}
    Sleep 300
    IntOp $R0 $R0 + 1
    ${If} $R0 > 30
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Não consegui trocar os arquivos do programa. Feche o ${NOME} e clique em Repetir. Se continuar, reinicie o computador e abra este arquivo de novo." /SD IDCANCEL IDRETRY +3
        Rename "$INSTDIR-velho" "$INSTDIR"
        Abort
      StrCpy $R0 0
    ${EndIf}
  ${Loop}
  ${IfNot} ${FileExists} "$INSTDIR-velho\server.js" ; (se alguém guardou a pasta do servidor ali dentro, ela fica)
    RMDir /r "$INSTDIR-velho"
  ${EndIf}

  ; 3. atalhos (o da área de trabalho só na primeira vez: quem apagou não quer ele de volta)
  SetOutPath "$INSTDIR"
  CreateShortCut "$SMPROGRAMS\${NOME}.lnk" "$INSTDIR\${EXE}"
  ${If} $jaTinha = 0
    CreateShortCut "$DESKTOP\${NOME}.lnk" "$INSTDIR\${EXE}"
  ${EndIf}

  ; 4. aparece em "Aplicativos instalados", com o botão de desinstalar
  WriteRegStr HKCU "${REG}" "DisplayName" "${NOME}"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${REG}" "Publisher" "${NOME}"
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${REG}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${REG}" "EstimatedSize" ${TAMANHO}
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1

  DetailPrint "Abrindo..."
  SetDetailsPrint none
  Call abrirPrograma
SectionEnd

; ---------- Desinstalar ----------
Section "Uninstall"
  SetDetailsPrint textonly
  ${IfNot} ${FileExists} "$INSTDIR\${EXE}"
    Abort
  ${EndIf}
  Call un.fecharPrograma
  DetailPrint "Apagando o programa..."
  SetOutPath "$TEMP"
  Delete "$DESKTOP\${NOME}.lnk"
  Delete "$SMPROGRAMS\${NOME}.lnk"
  DeleteRegValue HKCU "${LIGAR_JUNTO}\Run" "distopia.bolastica.programa"
  DeleteRegValue HKCU "${LIGAR_JUNTO}\Explorer\StartupApproved\Run" "distopia.bolastica.programa"
  DeleteRegKey HKCU "${REG}"
  RMDir /r "$INSTDIR"
  ${If} ${FileExists} "$LOCALAPPDATA\${NOME}\programa\*.*"
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também o seu login e o link que ficaram guardados neste computador?$\r$\n$\r$\n(Se o servidor fica neste computador, as contas e mensagens não são apagadas.)" /SD IDNO IDNO fim
    RMDir /r "$LOCALAPPDATA\${NOME}\programa"
    RMDir "$LOCALAPPDATA\${NOME}"
  ${EndIf}
  fim:
SectionEnd

!insertmacro aparencia ""
!insertmacro aparencia "un."
