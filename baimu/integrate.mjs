import {cp,lstat,readFile,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

// Merge into a fresh build only. Never replace the original public directory
// and never follow an existing baimu directory or symlink.
export async function integrate(root){
 const source=await realpath(new URL('./dist/client/baimu',import.meta.url))
 const target=await realpath(root)
 const index=join(target,'index.html')
 const entry=await lstat(index)
 if(!entry.isFile()||!entry.size)throw Error('Se requiere el build original de Quechino con index.html.')
 const original=await readFile(index)
 const destination=join(target,'baimu')
 try{
  await lstat(destination)
  throw Error('El directorio baimu ya existe. Revisa la colisión antes de continuar.')
 }catch(e){if(e.code!=='ENOENT')throw e}
 await cp(source,destination,{recursive:true,force:false,errorOnExist:true})
 if(!(await readFile(index)).equals(original))throw Error('La portada de Quechino cambió. Cancela el despliegue.')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.argv[2])throw Error('Falta la carpeta de publicación existente.')
 await integrate(process.argv[2])
 console.log('Archivos de Báimù incorporados. Se conservó la portada original. Falta verificar las rutas dinámicas en la vista previa.')
}
