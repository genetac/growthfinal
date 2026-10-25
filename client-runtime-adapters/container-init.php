<?php
declare(strict_types=1);
// Called by the container entrypoint, never through a public web route.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$app=(string)(getenv('CLIENT_APP_DIR') ?: '/var/www/almachaab-app');
$data=(string)(getenv('CLIENT_DATA_DIR') ?: '/var/lib/growthos-client');
$key=trim((string)getenv('APP_SECRET_KEY'));
if(strlen($key)<32)throw new RuntimeException('APP_SECRET_KEY must contain at least 32 characters.');
$origin=rtrim((string)(getenv('SITE_URL') ?: getenv('RENDER_EXTERNAL_URL') ?: 'http://localhost:'.(getenv('PORT') ?: '10000')),'/');
$url=parse_url($origin);
if(!$url||!in_array($url['scheme']??'', ['http','https'],true)||!isset($url['host'])||isset($url['user'])||isset($url['pass'])||isset($url['query'])||isset($url['fragment'])||!empty($url['path']))throw new RuntimeException('SITE_URL must be a canonical origin.');
if(($url['scheme']??'')==='http'&&!in_array($url['host'],['localhost','127.0.0.1'],true))throw new RuntimeException('Use HTTPS outside local development.');
if(!is_dir($data)&&!mkdir($data,0750,true))throw new RuntimeException('Cannot create the private data directory.');
if(!is_dir($data.'/uploads'))mkdir($data.'/uploads',0750,true);
$fresh=!is_file($data.'/custom.db');
$keyFile=$data.'/.application-key-hash';
if(is_file($keyFile)&&!hash_equals(trim((string)file_get_contents($keyFile)),hash('sha256',$key)))throw new RuntimeException('Application key changed. Restore the original APP_SECRET_KEY before starting.');
if(!is_file($keyFile)) { file_put_contents($keyFile,hash('sha256',$key)); chmod($keyFile,0600); }
$db=new PDO('sqlite:'.$data.'/custom.db',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
if($fresh)$db->exec((string)file_get_contents($app.'/data/seed.sql'));
$config=['app_secret_key'=>$key,'site_url'=>$origin,'db_path'=>$data.'/custom.db','upload_dir'=>$data.'/uploads','publish'=>[],'cron_token'=>(string)getenv('CRON_TOKEN'),'dev'=>($url['scheme']??'')==='http'];
file_put_contents($app.'/config.php',"<?php\nreturn ".var_export($config,true).";\n");chmod($app.'/config.php',0640);
require $app.'/bootstrap.php';
$row=$db->query("SELECT value FROM Setting WHERE key='admin'")->fetchColumn();
$admin=$row?json_decode((string)$row,true):[];
if(empty($admin['passwordHash'])){
    $pw=(string)(getenv('CLIENT_OWNER_PASSWORD') ?: getenv('ALMA_OWNER_PASSWORD'));
    if(mb_strlen($pw)<12)throw new RuntimeException('Set CLIENT_OWNER_PASSWORD with at least 12 characters for first startup.');
    Alma\Settings::set('admin',['passwordHash'=>Alma\Password::hash($pw),'secret'=>bin2hex(random_bytes(32)),'sessionVersion'=>1]);
}
$seeds=(string)(getenv('CLIENT_SEED_UPLOADS_DIR') ?: '/var/www/seed-uploads');
foreach(glob($seeds.'/*') ?: [] as $file){$target=$data.'/uploads/'.basename($file);if(is_file($file)&&!is_file($target))copy($file,$target);}
echo "Client data initialized; existing records and owner credentials are preserved.\n";
