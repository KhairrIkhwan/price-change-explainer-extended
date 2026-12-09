#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif

[Setup]
AppId=PriceChangeExplainerExtended
AppName=Price Change Explainer Extended
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\PriceChangeExplainerExtended
DefaultGroupName=Price Change Explainer Extended
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=dist
OutputBaseFilename=PriceChangeExplainerExtended-{#AppVersion}-Windows-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes

[Files]
Source: "stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Price Change Explainer Extended"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File ""{app}\launch.ps1"""
Name: "{group}\Stop Price Change Explainer Extended"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File ""{app}\launch.ps1"" -Stop"

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File ""{app}\launch.ps1"""; Description: "Open Price Change Explainer Extended"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy RemoteSigned -File ""{app}\launch.ps1"" -Stop -NoBrowser"; Flags: runhidden; RunOnceId: "StopPriceChangeExplainerExtended"
