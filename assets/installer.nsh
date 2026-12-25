; Runs once the new version is in place, so nothing removed here is still needed.
!macro customInstall
  ; Setup's own copy of itself is only useful for differential updates, which Stand-In does not use.
  !ifdef APP_INSTALLER_STORE_FILE
    Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R0
    RMDir "$R0"
  !endif

  ; An interrupted in-app update leaves the previous version or a full download beside the install folder.
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${GetParent} "$INSTDIR" $R0
    FindFirst $R1 $R2 "$R0\.standin-stage-*"
    ${DoWhile} $R2 != ""
      RMDir /r "$R0\$R2"
      FindNext $R1 $R2
    ${Loop}
    FindClose $R1
  ${EndIf}
!macroend
