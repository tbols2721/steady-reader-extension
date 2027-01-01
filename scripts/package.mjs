import { cp, mkdir, rm, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const destination = 'dist/steady-reader';
await rm(destination,{recursive:true,force:true});
await mkdir(destination,{recursive:true});
for (const file of ['manifest.json','background.js','reader.html','reader.css','README.md','VERIFICATION.md','THIRD_PARTY.md','LICENSE']) await copyFile(file,path.join(destination,file));
for (const folder of ['src','vendor']) await cp(folder,path.join(destination,folder),{recursive:true});
await rm('dist/steady-reader.zip',{force:true});
const result=spawnSync('python3',['-m','zipfile','-c','steady-reader.zip','steady-reader'],{cwd:'dist',stdio:'inherit'});
if (result.status !== 0) throw new Error('ZIP creation failed. Python 3 is required for packaging.');
// Verify the actual delivered archive contains each unchanged license/notice.
const verify=spawnSync('python3',['-c',`from pathlib import Path
from zipfile import ZipFile
files = ('LICENSE','THIRD_PARTY.md','vendor/Readability-LICENSE.md','vendor/DOMPurify-LICENSE')
with ZipFile('dist/steady-reader.zip') as z:
    for name in files:
        member='steady-reader/'+name
        if z.namelist().count(member)!=1: raise SystemExit('Missing or duplicate notice: '+name)
        if z.read(member)!=Path(name).read_bytes(): raise SystemExit('Notice differs: '+name)
print('Verified original and third-party license notices in install ZIP.')
`],{stdio:'inherit'});
if (verify.status !== 0) throw new Error('ZIP license verification failed.');
console.log(`Load unpacked: ${path.resolve(destination)}\nArchive: ${path.resolve('dist/steady-reader.zip')}`);
