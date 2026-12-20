; Установщик electron-builder подключает этот файл автоматически.
; Не меняем явный выбор другой программы для .wmap.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\Stilus.Map" "" "Stilus Map"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Stilus.Map\DefaultIcon" "" '"$appExe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\Stilus.Map\shell\open\command" "" '"$appExe" "%1"'
  WriteRegNone SHELL_CONTEXT "Software\Classes\.wmap\OpenWithProgids" "Stilus.Map"
  ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.wmap" ""
  ${If} $0 == ""
    WriteRegStr SHELL_CONTEXT "Software\Classes\.wmap" "" "Stilus.Map"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  ReadRegStr $0 SHELL_CONTEXT "Software\Classes\Stilus.Map\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
    DeleteRegKey SHELL_CONTEXT "Software\Classes\Stilus.Map"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.wmap\OpenWithProgids" "Stilus.Map"
    DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\.wmap\OpenWithProgids"
    ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.wmap" ""
    ${If} $0 == "Stilus.Map"
      DeleteRegValue SHELL_CONTEXT "Software\Classes\.wmap" ""
    ${EndIf}
    DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\.wmap"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${EndIf}
!macroend
