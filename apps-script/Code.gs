/* Fotoclub De Sprengen: ledenportaal. Plaats CLUBLEDEN_FOLDER_ID in scripteigenschappen. */
const SESSION_SECONDS = 1800;
function doGet(){return HtmlService.createHtmlOutputFromFile('Login').setTitle('Fotoclub De Sprengen - Leden').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);}
function hash_(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');}
function setupPassword(){
 const p=PropertiesService.getScriptProperties(),pw=p.getProperty('SETUP_PASSWORD');
 if(!pw||pw.length<14)throw Error('Stel SETUP_PASSWORD in (minimaal 14 tekens).');
 const salt=Utilities.getUuid()+Utilities.getUuid();let digest=hash_(salt+pw);
 for(let i=0;i<1500;i++)digest=hash_(salt+digest);
 p.setProperties({LOGIN_SALT:salt,LOGIN_HASH:digest});p.deleteProperty('SETUP_PASSWORD');
 Logger.log('Nieuw wachtwoord ingesteld; tijdelijke eigenschap verwijderd.');
}
function validPassword_(password){
 const p=PropertiesService.getScriptProperties(),salt=p.getProperty('LOGIN_SALT'),expected=p.getProperty('LOGIN_HASH');
 if(!salt||!expected)return {ok:false,message:'Wachtwoord nog niet ingesteld.'};
 const pw=String(password||'');if(pw.length>256)return {ok:false,message:'Ongeldig wachtwoord.'};
 let digest=hash_(salt+pw);for(let i=0;i<1500;i++)digest=hash_(salt+digest);
 let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^digest.charCodeAt(i);
 return {ok:diff===0,message:diff===0?'Welkom bij de ledenpagina.':'Wachtwoord onjuist.'};
}
function login(password){
 const cache=CacheService.getScriptCache();const failures=Number(cache.get('LOGIN_FAILURES')||0);
 if(failures>=20)return {ok:false,message:'Te veel pogingen. Probeer later opnieuw.'};
 const result=validPassword_(password);
 if(!result.ok){cache.put('LOGIN_FAILURES',String(failures+1),300);return result;}
 cache.remove('LOGIN_FAILURES');
 const token=Utilities.getUuid()+Utilities.getUuid();cache.put('SESSION_'+hash_(token),'1',SESSION_SECONDS);
 return {ok:true,token:token,message:result.message};
}
function requireSession_(token){if(typeof token!=='string'||token.length>200||!CacheService.getScriptCache().get('SESSION_'+hash_(token)))throw Error('Sessie verlopen. Log opnieuw in.');}
function logout(token){if(typeof token==='string')CacheService.getScriptCache().remove('SESSION_'+hash_(token));return true;}
function root_(){const id=PropertiesService.getScriptProperties().getProperty('CLUBLEDEN_FOLDER_ID');if(!id)throw Error('Stel eerst CLUBLEDEN_FOLDER_ID in bij Scripteigenschappen.');return DriveApp.getFolderById(id);}
function findFolder_(id){
 const root=root_();if(!id||id===root.getId())return root;
 function walk(folder,depth){if(depth>12)return null;const it=folder.getFolders();while(it.hasNext()){const f=it.next();if(f.getId()===id)return f;const found=walk(f,depth+1);if(found)return found;}return null;}
 const found=walk(root,0);if(!found)throw Error('Deze map hoort niet bij Clubleden.');return found;
}
function listFolder(token,folderId){
 requireSession_(token);const f=findFolder_(folderId),folders=[],files=[];
 const dirs=f.getFolders();while(dirs.hasNext()){const d=dirs.next();folders.push({id:d.getId(),name:d.getName()});}
 const items=f.getFiles();while(items.hasNext()){const item=items.next();if(item.getMimeType()==='application/pdf')files.push({id:item.getId(),name:item.getName(),size:item.getSize()});}
 folders.sort((a,b)=>a.name.localeCompare(b.name,'nl',{numeric:true}));files.sort((a,b)=>a.name.localeCompare(b.name,'nl',{numeric:true}));
 return {id:f.getId(),name:f.getName(),folders:folders,files:files};
}
function getPdf(token,fileId){
 requireSession_(token);if(typeof fileId!=='string'||fileId.length>200)throw Error('Ongeldig bestand.');
 const root=root_();let allowed=false;
 function scan(folder,depth){if(depth>12)return;const it=folder.getFilesByType(MimeType.PDF);while(it.hasNext()){if(it.next().getId()===fileId){allowed=true;return;}}const dirs=folder.getFolders();while(dirs.hasNext()&&!allowed)scan(dirs.next(),depth+1);}
 scan(root,0);if(!allowed)throw Error('Dit document hoort niet bij Clubleden.');
 const f=DriveApp.getFileById(fileId);if(f.getSize()>8*1024*1024)throw Error('PDF is groter dan 8 MB. Gebruik voor dit bestand een andere beveiligde viewer.');
 return {name:f.getName(),base64:Utilities.base64Encode(f.getBlob().getBytes())};
}
