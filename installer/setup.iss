; Inno Setup script for Volunteer Check-In.
; Build with scripts\build.ps1, which compiles the frontend and server first and
; passes AppVersion. To build by hand:
;   "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DAppVersion=0.1.0 installer\setup.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppName "Volunteer Check-In"
#define AppExe "volunteer-check-in.exe"
#define ServiceName "VolunteerCheckIn"
#define AppPort "8420"
#define AppUrl "http://localhost:" + AppPort + "/"

[Setup]
; Never change AppId: it is how upgrades find the existing installation.
AppId={{6F1C9C2E-8B5D-4E1A-9C47-2D3B6A8E5F10}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=FIM District Escanaba Event
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; Registering a Windows service needs administrator rights.
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=VolunteerCheckIn-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#AppName}
UninstallDisplayIcon={app}\{#AppExe}

[Files]
Source: "..\server\target\release\{#AppExe}"; DestDir: "{app}"; Flags: ignoreversion

[INI]
; Internet shortcuts (.url) open the default browser at the app's address.
Filename: "{autodesktop}\{#AppName}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#AppUrl}"
Filename: "{autoprograms}\{#AppName}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#AppUrl}"

[UninstallDelete]
Type: files; Name: "{autodesktop}\{#AppName}.url"
Type: files; Name: "{autoprograms}\{#AppName}.url"

[Run]
Filename: "{#AppUrl}"; Description: "Open {#AppName}"; Flags: shellexec postinstall nowait skipifsilent

[UninstallRun]
Filename: "{sys}\net.exe"; Parameters: "stop {#ServiceName}"; Flags: runhidden; RunOnceId: "StopService"
Filename: "{sys}\sc.exe"; Parameters: "delete {#ServiceName}"; Flags: runhidden; RunOnceId: "DeleteService"

[Code]
function RunSc(const Params: String): Integer;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\sc.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := ResultCode;
end;

procedure StopService();
var
  ResultCode: Integer;
begin
  { net stop waits for the service to finish stopping, unlike sc stop. }
  Exec(ExpandConstant('{sys}\net.exe'), 'stop {#ServiceName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

{ On upgrade, stop the running service so its executable can be replaced. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopService();
  Result := '';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  BinPath: String;
begin
  if CurStep = ssPostInstall then
  begin
    BinPath := '"\"' + ExpandConstant('{app}\{#AppExe}') + '\" service"';
    { "create" fails harmlessly on upgrade, so "config" brings an existing service up to date. }
    RunSc('create {#ServiceName} binPath= ' + BinPath + ' start= auto DisplayName= "{#AppName}"');
    RunSc('config {#ServiceName} binPath= ' + BinPath + ' start= auto DisplayName= "{#AppName}"');
    RunSc('description {#ServiceName} "Local server for {#AppName}. Serves {#AppUrl}"');
    { Restart automatically if the server crashes. }
    RunSc('failure {#ServiceName} reset= 86400 actions= restart/5000/restart/5000/restart/30000');
    if RunSc('start {#ServiceName}') <> 0 then
      MsgBox('The {#AppName} service was installed but could not be started. ' +
             'See %ProgramData%\VolunteerCheckIn\server.log for details.', mbError, MB_OK);
  end;
end;
