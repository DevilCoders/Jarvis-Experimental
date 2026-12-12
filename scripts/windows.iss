[Setup]
AppId={{A4F15C82-720B-4287-8CF6-883F84E8C702}
AppName=J.A.R.V.I.S. Experimental
AppVersion={#AppVersion}
AppPublisher=DevilCoders
AppPublisherURL=https://github.com/DevilCoders/Jarvis-Experimental
DefaultDirName={localappdata}\Programs\Jarvis
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Jarvis.exe
WizardStyle=modern
OutputDir=..\release
OutputBaseFilename=Jarvis-Setup-x64
SignTool=jarvis
SignedUninstaller=yes
Compression=lzma2/fast
SolidCompression=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "..\release\Jarvis-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\J.A.R.V.I.S. Experimental"; Filename: "{app}\Jarvis.exe"
Name: "{autodesktop}\J.A.R.V.I.S. Experimental"; Filename: "{app}\Jarvis.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Jarvis.exe"; Description: "Launch J.A.R.V.I.S."; Flags: nowait postinstall skipifsilent
