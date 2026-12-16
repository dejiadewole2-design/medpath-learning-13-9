const { app, BrowserWindow, session, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
let mainWindow;
function createWindow(){
  mainWindow = new BrowserWindow({width:1360,height:900,minWidth:760,minHeight:600,title:'MedPath Learning',autoHideMenuBar:false,backgroundColor:'#0b1220',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  mainWindow.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//i.test(url))shell.openExternal(url);return {action:'deny'};});
  mainWindow.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('file://'))event.preventDefault();});
  mainWindow.loadFile(path.join(__dirname,'..','launch.html'));
  mainWindow.on('closed',()=>{mainWindow=null;});
}
function buildMenu(){
  const template=[
    {label:'File',submenu:[{label:'Quick actions',accelerator:'CmdOrCtrl+K',click:()=>mainWindow?.webContents.send('medpath:command-palette')},{type:'separator'},{role:'close'},{role:'quit'}]},
    {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
    {label:'View',submenu:[{role:'reload'},{role:'toggleDevTools'},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},
    {label:'Help',submenu:[{label:'About MedPath Learning',click:()=>dialog.showMessageBox(mainWindow,{type:'info',title:'About MedPath Learning',message:'MedPath Learning 14.2.2',detail:'A local-first academic learning workspace. Keep regular backups of your study data.'})}]}
  ];Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
ipcMain.handle('medpath:save-backup',async(_event,payload)=>{
  if(!payload||typeof payload.content!=='string'||payload.content.length>MAX_BACKUP_BYTES)throw new Error('Backup content is invalid or exceeds 25 MB.');
  let parsed;try{parsed=JSON.parse(payload.content);}catch{throw new Error('Backup content is not valid JSON.');}
  if(parsed.app!=='MedPath Learning'||parsed.backupType!=='full-application'||parsed.schemaVersion!==1||!parsed.records||typeof parsed.records!=='object')throw new Error('Unsupported MedPath backup format.');
  const result=await dialog.showSaveDialog(mainWindow,{title:'Save MedPath full backup',defaultPath:String(payload.fileName||'MedPath_Full_Backup.json').replace(/[\\/:*?"<>|]/g,'_'),filters:[{name:'MedPath backup',extensions:['json']}]});
  if(result.canceled||!result.filePath)return {canceled:true};
  await fs.writeFile(result.filePath,payload.content,{encoding:'utf8',flag:'w'});return {canceled:false,filePath:result.filePath};
});
ipcMain.handle('medpath:open-backup',async()=>{
  const result=await dialog.showOpenDialog(mainWindow,{title:'Restore MedPath full backup',properties:['openFile'],filters:[{name:'MedPath backup',extensions:['json']}]});
  if(result.canceled||!result.filePaths?.length)return {canceled:true};
  const stat=await fs.stat(result.filePaths[0]);if(stat.size>MAX_BACKUP_BYTES)throw new Error('Backup file exceeds 25 MB.');
  return {canceled:false,content:await fs.readFile(result.filePaths[0],'utf8')};
});
app.whenReady().then(()=>{buildMenu();const mediaPermissions=['media','microphone'];session.defaultSession.setPermissionCheckHandler((webContents,permission)=>{const ownApp=Boolean(webContents&&webContents.getURL().startsWith('file://'));return ownApp&&mediaPermissions.includes(permission);});session.defaultSession.setPermissionRequestHandler((webContents,permission,callback)=>{const ownApp=Boolean(webContents&&webContents.getURL().startsWith('file://'));callback(ownApp&&mediaPermissions.includes(permission));});createWindow();app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
