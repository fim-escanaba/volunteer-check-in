; Inno Setup script for MIESC Volunteer Check-In.
; Build with scripts\build.ps1, which compiles the frontend and server first and
; passes AppVersion. To build by hand:
;   "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DAppVersion=0.1.0 installer\setup.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppName "MIESC Volunteer Check-In"
#define AppPublisher "FIM District Escanaba Event"
#define AppExe "miesc-volunteer-check-in.exe"
#define ServiceName "MIESCVolunteerCheckIn"
#define AppPort "8420"
#define AppUrl "http://localhost:" + AppPort + "/"
#define FirewallRule "MIESC Volunteer Check-In"
#define ServiceKey "SYSTEM\CurrentControlSet\Services\" + ServiceName

[Setup]
; Never change AppId: it is how upgrades find the existing installation.
AppId={{6F1C9C2E-8B5D-4E1A-9C47-2D3B6A8E5F10}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={autopf}\{#AppPublisher}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; Registering a Windows service needs administrator rights.
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=MIESCVolunteerCheckIn-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#AppName}
UninstallDisplayIcon={app}\{#AppExe}
SetupIconFile=..\server\app.ico

[Files]
Source: "..\server\target\release\{#AppExe}"; DestDir: "{app}"; Flags: ignoreversion
; The shortcuts' icon. A .url file can't take its icon from the .exe reliably.
Source: "..\server\app.ico"; DestDir: "{app}"; Flags: ignoreversion

[INI]
; Internet shortcuts (.url) open the default browser at the app's address.
Filename: "{autodesktop}\{#AppName}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#AppUrl}"
Filename: "{autodesktop}\{#AppName}.url"; Section: "InternetShortcut"; Key: "IconFile"; String: "{app}\app.ico"
Filename: "{autodesktop}\{#AppName}.url"; Section: "InternetShortcut"; Key: "IconIndex"; String: "0"
Filename: "{autoprograms}\{#AppName}.url"; Section: "InternetShortcut"; Key: "URL"; String: "{#AppUrl}"
Filename: "{autoprograms}\{#AppName}.url"; Section: "InternetShortcut"; Key: "IconFile"; String: "{app}\app.ico"
Filename: "{autoprograms}\{#AppName}.url"; Section: "InternetShortcut"; Key: "IconIndex"; String: "0"

[UninstallDelete]
Type: files; Name: "{autodesktop}\{#AppName}.url"
Type: files; Name: "{autoprograms}\{#AppName}.url"

[Run]
Filename: "{#AppUrl}"; Description: "Open {#AppName}"; Flags: shellexec postinstall nowait skipifsilent

[UninstallRun]
Filename: "{sys}\net.exe"; Parameters: "stop {#ServiceName}"; Flags: runhidden; RunOnceId: "StopService"
Filename: "{sys}\sc.exe"; Parameters: "delete {#ServiceName}"; Flags: runhidden; RunOnceId: "DeleteService"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#FirewallRule}"""; Flags: runhidden; RunOnceId: "DeleteFirewallRule"

[Code]
var
  NetworkPage: TWizardPage;
  NetworkCombo: TNewComboBox;

const
  NetworkLocal = 0;
  NetworkLan = 1;

{ The network access page: a dropdown choosing who can open the app. The
  choice is remembered for upgrades, and /NETWORK=local or /NETWORK=lan sets
  it on the command line (for example with /SILENT). }
procedure InitializeWizard();
var
  Prompt, Help: TNewStaticText;
  Choice: String;
begin
  NetworkPage := CreateCustomPage(wpSelectDir, 'Network access',
    'Choose which computers can open {#AppName}.');

  Prompt := TNewStaticText.Create(NetworkPage);
  Prompt.Parent := NetworkPage.Surface;
  Prompt.Caption := 'Allow access from:';

  NetworkCombo := TNewComboBox.Create(NetworkPage);
  NetworkCombo.Parent := NetworkPage.Surface;
  NetworkCombo.Style := csDropDownList;
  NetworkCombo.Top := Prompt.Top + Prompt.Height + ScaleY(6);
  NetworkCombo.Width := NetworkPage.SurfaceWidth;
  NetworkCombo.Items.Add('This computer only');
  NetworkCombo.Items.Add('This computer and other computers on the local network');

  Help := TNewStaticText.Create(NetworkPage);
  Help.Parent := NetworkPage.Surface;
  Help.Top := NetworkCombo.Top + NetworkCombo.Height + ScaleY(12);
  Help.Width := NetworkPage.SurfaceWidth;
  Help.AutoSize := False;
  Help.WordWrap := True;
  Help.Height := ScaleY(90);
  Help.Caption :=
    'Local network access lets other computers and tablets on the same network open the app at ' +
    'http://' + GetComputerNameString() + ':{#AppPort}/. Setup adds a Windows Firewall rule that ' +
    'allows port {#AppPort} from the local subnet only.' + #13#10#13#10 +
    'Change the default passwords before allowing network access. ' +
    'Run setup again at any time to change this.';

  Choice := Lowercase(ExpandConstant('{param:NETWORK|}'));
  if Choice = '' then
    Choice := GetPreviousData('NetworkAccess', 'local');
  if Choice = 'lan' then
    NetworkCombo.ItemIndex := NetworkLan
  else
    NetworkCombo.ItemIndex := NetworkLocal;
end;

function LanAccess(): Boolean;
begin
  Result := NetworkCombo.ItemIndex = NetworkLan;
end;

procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  if LanAccess() then
    SetPreviousData(PreviousDataKey, 'NetworkAccess', 'lan')
  else
    SetPreviousData(PreviousDataKey, 'NetworkAccess', 'local');
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo,
  MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := MemoDirInfo + NewLine + NewLine + 'Network access:' + NewLine + Space +
    NetworkCombo.Items[NetworkCombo.ItemIndex];
end;

procedure RunNetsh(const Params: String);
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\netsh.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

{ Binds the server to every network interface (VCI_BIND, through the service's
  environment) and opens the firewall for it, or undoes both. }
procedure ApplyNetworkAccess();
begin
  RunNetsh('advfirewall firewall delete rule name="{#FirewallRule}"');
  if LanAccess() then
  begin
    RegWriteMultiStringValue(HKLM, '{#ServiceKey}', 'Environment', 'VCI_BIND=0.0.0.0');
    RunNetsh('advfirewall firewall add rule name="{#FirewallRule}" dir=in action=allow ' +
      'protocol=TCP localport={#AppPort} remoteip=localsubnet profile=any ' +
      'program="' + ExpandConstant('{app}\{#AppExe}') + '" ' +
      'description="Lets computers on the local network open {#AppName}."');
  end
  else
    RegDeleteValue(HKLM, '{#ServiceKey}', 'Environment');
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpFinished) and LanAccess() then
    WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 +
      'Other computers on the network can open http://' + GetComputerNameString() + ':{#AppPort}/';
end;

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

// The database and log live in the data folder under the install folder, and
// hold volunteers' personal details. Version 0.1.0 kept them in
// %ProgramData%\MIESCVolunteerCheckIn; move that folder over if it exists and
// the install folder has no data folder yet.
procedure PrepareDataDir();
var
  OldDir, DataDir: String;
  ResultCode: Integer;
begin
  OldDir := ExpandConstant('{commonappdata}\MIESCVolunteerCheckIn');
  DataDir := ExpandConstant('{app}\data');
  if DirExists(OldDir) and not DirExists(DataDir) then
    if not RenameFile(OldDir, DataDir) then
      MsgBox('Existing data in ' + OldDir + ' could not be moved to ' + DataDir + '. ' +
             'Stop the {#AppName} service and move the folder by hand.', mbError, MB_OK);
  ForceDirectories(DataDir);
  { Only SYSTEM (the service) and Administrators can read or change the data.
    SIDs, not names, so this works on any Windows language. }
  Exec(ExpandConstant('{sys}\icacls.exe'),
    '"' + DataDir + '" /inheritance:r /grant:r *S-1-5-18:(OI)(CI)F *S-1-5-32-544:(OI)(CI)F',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec(ExpandConstant('{sys}\icacls.exe'), '"' + DataDir + '\*" /reset /T /C /Q',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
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
    PrepareDataDir();
    ApplyNetworkAccess();
    if RunSc('start {#ServiceName}') <> 0 then
      MsgBox('The {#AppName} service was installed but could not be started. ' +
             'See ' + ExpandConstant('{app}\data\server.log') + ' for details.', mbError, MB_OK);
  end;
end;

{ The app is installed under a publisher folder; remove that folder too once
  it's empty. RemoveDir leaves it alone if anything else is still in it. }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    RemoveDir(ExpandConstant('{autopf}\{#AppPublisher}'));
end;
