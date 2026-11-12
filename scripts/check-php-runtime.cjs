const {spawnSync}=require('node:child_process');
const requiredPhpExtensions=['pdo_sqlite','sqlite3','curl','mbstring','openssl','sodium','intl','zip'];

function inspectPhpRuntime(run=spawnSync){
  const probe=run('php',['-r','echo json_encode(["version"=>PHP_VERSION,"versionId"=>PHP_VERSION_ID,"extensions"=>get_loaded_extensions(),"ini"=>php_ini_loaded_file()?:null]);'],{encoding:'utf8',timeout:10000,windowsHide:true});
  if(probe.error||probe.status!==0)return {ok:false,code:'php-unavailable',message:'PHP could not run. Install PHP 8.1+ CLI, add its directory to PATH, then open a new terminal and run npm run verify:php.',detail:probe.error?.code||`exit ${probe.status}`};
  let runtime;try{runtime=JSON.parse(probe.stdout);}catch{return {ok:false,code:'php-invalid-output',message:'PHP did not return a clean runtime report. Run php -v and php --ini, and resolve startup errors before testing.'};}
  if(!Number.isInteger(runtime.versionId)||runtime.versionId<80100||!Array.isArray(runtime.extensions))return {ok:false,code:'php-version',message:'PHP 8.1 or newer is required.',runtime};
  const loaded=new Set(runtime.extensions.map(name=>String(name).toLowerCase())),missing=requiredPhpExtensions.filter(name=>!loaded.has(name));
  if(missing.length)return {ok:false,code:'php-extensions',message:`Enable these extensions in the CLI php.ini: ${missing.join(', ')}. Use php --ini to find that file; rerun npm run verify:php.`,missing,runtime};
  return {ok:true,code:'ready',message:`PHP ${runtime.version} and all required CLI extensions are available.`,runtime};
}
function needsPhp(files){return files.some(file=>/(?:php|engagement|client-operations|marketing-email|merged-contact-privacy|loyalty)/.test(file));}
if(require.main===module){const result=inspectPhpRuntime();console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;}
module.exports={inspectPhpRuntime,requiredPhpExtensions,needsPhp};
