<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Workshop;
use Alma\Growth\{ScopedStore,V,Money};

/** Furniture workshop (PHP twin of ../store.ts and ../api.ts): configurator project revisions, parts, hardware, cut list,
 * guillotine sheet plans and an estimate in exact integers. Every step mirrors the Node pack so the stored JSON and its
 * SHA-256 are byte-identical across runtimes. */
final class Engine {
 public const ENGINE='growth-workshop/1.0.0';
 private const SOURCE_FORMAT='Baldų projektuoklė';private const SOURCE_SCHEMA=3;
 private const MAX_PIECES=1000;private const MAX_TOTAL=10_000_000_000_000;
 public const DEF_MAT=['T'=>160,'BT'=>30,'plW'=>28000,'plH'=>20700,'hdfW'=>28000,'hdfH'=>20700,'kerf'=>30,'minLeft'=>1500,'trim'=>['t'=>10,'b'=>10,'l'=>0,'r'=>0],'grain'=>'no'];
 private const RULE_IDS=['frGapS','frGapEdge','frGapMid','backGapH','backGapW','drShort','drLow','slide','fbLow','groove','shGap','shBack','doorMid','topOvS','topOvF','legDef'];
 public const DEF_RULES=['frGapS'=>35,'frGapEdge'=>30,'frGapMid'=>40,'backGapH'=>10,'backGapW'=>70,'drShort'=>200,'drLow'=>480,'slide'=>70,'fbLow'=>150,'groove'=>75,'shGap'=>10,'shBack'=>100,'doorMid'=>30,'topOvS'=>10,'topOvF'=>200,'legDef'=>1040];
 private const TYPES=['drawers','doors','open','panel'];
 private const META_KEYS=['shopName','shopContact','quoteNumber','quoteDate','validUntil','clientName','clientContact','deliveryAddress','dueDate','notes','terms'];
 private const PRICING_KEYS=['boardSheetPrice','hdfSheetPrice','hardwareCost','labourHours','hourlyRate','otherCost','markupPct','vatPct'];
 public const NAMES=['top'=>['Top','Viršus'],'side'=>['Side','Šoninė'],'bottom'=>['Bottom','Dugnas'],'back'=>['Back panel','Nugarėlė'],'shelf'=>['Shelf','Lentyna'],
  'drawer-front'=>['Drawer front','Stalčiaus fasadas'],'drawer-side'=>['Drawer side','Stalčiaus šonas'],'drawer-end'=>['Drawer front/back','Stalčiaus priekis / galas'],
  'drawer-bottom'=>['Drawer bottom','Stalčiaus dugnas'],'door'=>['Door','Durelės'],'panel'=>['Panel','Panelė'],'extra'=>['Extra part','Papildoma detalė']];
 public const CAL_EXPECT=[['top',5020,3800,2],['side',3640,3600,4],['bottom',5000,3570,2],['back',3950,4860,2],['drawer-front',4930,1930,4],['drawer-side',3400,1450,8],['drawer-end',4220,1300,8],['drawer-bottom',3400,4370,4]];
 private const ORDERS=['area','long','short','w','h','perim'];private const FITS=['bssf','baf','blsf'];

 private static function invalid(string $m):never{V::bad('invalid_project',$m);}
 public static function invalidProject(string $m):never{self::invalid($m);}
 /** A new module size from a request, in tenths of a millimetre, or null when not given. */
 public static function size(mixed $v,string $what):?int{return $v===null?null:self::scaled($v,10,0.1,30000,$what);}
 private static function isNum(mixed $v):bool{return (is_int($v)||is_float($v))&&is_finite((float)$v);}
 private static function scaled(mixed $v,int $scale,int|float $min,int|float $max,string $label):int{
  if(!self::isNum($v)||$v<$min||$v>$max)self::invalid("$label must be a number from $min to $max.");
  $x=$v*$scale;$r=round($x);if(abs($x-$r)>1e-6)self::invalid("$label has more decimals than allowed.");return (int)$r;
 }
 private static function count(mixed $v,int $min,int $max,string $label):int{
  $whole=is_int($v)||(is_float($v)&&is_finite($v)&&floor($v)==$v&&abs($v)<=9007199254740991);
  if(!$whole||$v<$min||$v>$max)self::invalid("$label must be a whole number from $min to $max.");return (int)$v;
 }
 /** Node counts UTF-16 code units, so the same limit is applied here. */
 private static function label(mixed $v,int $max,string $what):string{
  if($v===null)return '';
  if(!is_string($v)||intdiv(strlen(mb_convert_encoding($v,'UTF-16LE','UTF-8')),2)>$max||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\x{2028}\x{2029}]/u',$v)!==0)self::invalid("$what must be text of up to $max characters.");
  return V::trim($v);
 }
 private static function keys(array $v,array $allowed,string $what):array{foreach(array_keys($v) as $k)if(!in_array((string)$k,$allowed,true))self::invalid("$what has an unsupported field: $k.");return $v;}
 /** JSON objects decode to arrays here; an empty object and an empty list cannot be told apart, so both pass as an object. */
 private static function object(mixed $v,string $what):array{if(!is_array($v)||($v!==[]&&array_is_list($v)))self::invalid($what.' must be an object.');return $v;}
 private static function partId(mixed $v,string $what):string{if(!is_string($v)||preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$v)!==1)self::invalid($what.' must be lowercase letters, digits, - or _.');return $v;}

 /** @return array{input:array,name:string,notStored:list<string>} */
 public static function normalize(mixed $file,mixed $currencyCode):array{
  $code=Money::currency($currencyCode);$exp=Money::exponent($code);$o=self::object($file,'The project file');
  self::keys($o,['format','schemaVersion','exportedAt','name','mods','extras','mat','rules','meta','pricing'],'The project file');
  if(($o['format']??null)!==self::SOURCE_FORMAT||($o['schemaVersion']??null)!==self::SOURCE_SCHEMA)self::invalid('Use a project file exported by the configurator (format "'.self::SOURCE_FORMAT.'", schema '.self::SOURCE_SCHEMA.').');
  $notStored=[];if(array_key_exists('exportedAt',$o))$notStored[]='exportedAt';
  $name=self::label($o['name']??null,120,'The project name');
  if(!is_array($o['mods']??null)||!array_is_list($o['mods'])||count($o['mods'])>500)self::invalid('The module list is missing or has more than 500 modules.');
  $m0=array_key_exists('mat',$o)?self::object($o['mat'],'The material settings'):[];
  self::keys($m0,['T','BT','plW','plH','hdfW','hdfH','kerf','minLeft','trim','grain','colBody','colFront'],'The material settings');
  foreach(['colBody','colFront'] as $k)if(array_key_exists($k,$m0))$notStored[]='mat.'.$k;
  $t0=array_key_exists('trim',$m0)?self::object($m0['trim'],'The sheet trim'):[];self::keys($t0,['t','b','l','r'],'The sheet trim');
  $mm=fn(array $src,string $k,int $def,int $min,int $max,string $what)=>array_key_exists($k,$src)?self::scaled($src[$k],10,$min,$max,$what):$def;
  $D=self::DEF_MAT;
  $material=['T'=>$mm($m0,'T',$D['T'],0,50000,'Board thickness'),'BT'=>$mm($m0,'BT',$D['BT'],0,50000,'Back panel thickness'),'plW'=>$mm($m0,'plW',$D['plW'],0,50000,'Board sheet length'),'plH'=>$mm($m0,'plH',$D['plH'],0,50000,'Board sheet width'),
   'hdfW'=>$mm($m0,'hdfW',$D['hdfW'],0,50000,'HDF sheet length'),'hdfH'=>$mm($m0,'hdfH',$D['hdfH'],0,50000,'HDF sheet width'),'kerf'=>$mm($m0,'kerf',$D['kerf'],0,50000,'Saw kerf'),'minLeft'=>$mm($m0,'minLeft',$D['minLeft'],0,50000,'Minimum offcut'),
   'trim'=>['t'=>$mm($t0,'t',$D['trim']['t'],0,10000,'Sheet trim'),'b'=>$mm($t0,'b',$D['trim']['b'],0,10000,'Sheet trim'),'l'=>$mm($t0,'l',$D['trim']['l'],0,10000,'Sheet trim'),'r'=>$mm($t0,'r',$D['trim']['r'],0,10000,'Sheet trim')],
   'grain'=>!array_key_exists('grain',$m0)?$D['grain']:(($m0['grain']==='yes'||$m0['grain']==='no')?$m0['grain']:self::invalid('Grain must be "yes" or "no".'))];
  foreach(['T','BT','plW','plH','hdfW','hdfH','kerf'] as $k)if($material[$k]<=0)self::invalid('Material sizes and the saw kerf must be greater than zero.');
  $tr=$material['trim'];if($tr['l']+$tr['r']>=$material['plW']||$tr['t']+$tr['b']>=$material['plH']||$tr['l']+$tr['r']>=$material['hdfW']||$tr['t']+$tr['b']>=$material['hdfH'])self::invalid('The sheet trim cannot remove the whole sheet.');
  $r0=array_key_exists('rules',$o)?self::object($o['rules'],'The workshop rules'):[];self::keys($r0,self::RULE_IDS,'The workshop rules');
  $rules=[];foreach(self::RULE_IDS as $k)$rules[$k]=array_key_exists($k,$r0)?self::scaled($r0[$k],10,0,10000,'Workshop rule '.$k):self::DEF_RULES[$k];
  $ids=[];$modules=[];
  foreach($o['mods'] as $i=>$raw){$no=$i+1;
   $n=self::object($raw,"Module $no");self::keys($n,['id','name','type','x','y','w','h','d','legH','ovS','ovF','nDr','nDoor','nSh','qty'],"Module $no");
   if(!in_array($n['type']??null,self::TYPES,true))self::invalid("Module $no has an unknown type.");
   $id=array_key_exists('id',$n)?self::partId($n['id'],"Module $no ID"):'m'.$no;if(isset($ids[$id]))self::invalid("Module ID $id is used twice.");$ids[$id]=true;
   $v=fn(string $k,int $def)=>array_key_exists($k,$n)?$n[$k]:$def;
   $modules[]=['id'=>$id,'name'=>self::label($n['name']??null,120,"Module $no name"),'type'=>$n['type'],'x'=>self::scaled($v('x',0),10,-50000,50000,"Module $no position"),'y'=>self::scaled($v('y',0),10,0,50000,"Module $no position"),
    'w'=>self::scaled($v('w',600),10,0.1,30000,"Module $no width"),'h'=>self::scaled($v('h',720),10,0.1,30000,"Module $no height"),'d'=>self::scaled($v('d',560),10,0.1,30000,"Module $no depth"),
    'legH'=>self::scaled($v('legH',0),10,0,50000,"Module $no leg height"),'ovS'=>self::scaled($v('ovS',0),10,0,50000,"Module $no side overhang"),'ovF'=>self::scaled($v('ovF',0),10,0,50000,"Module $no front overhang"),
    'nDr'=>self::count($v('nDr',2),1,1000,"Module $no drawers"),'nDoor'=>self::count($v('nDoor',1),1,1000,"Module $no doors"),'nSh'=>self::count($v('nSh',1),0,1000,"Module $no shelves"),'qty'=>self::count($v('qty',1),1,1000,"Module $no quantity")];
  }
  if(array_key_exists('extras',$o)&&(!is_array($o['extras'])||!array_is_list($o['extras'])||count($o['extras'])>1000))self::invalid('The extra parts list is invalid or has more than 1000 rows.');
  $extras=[];
  foreach(($o['extras']??[]) as $j=>$raw){$no=$j+1;
   $x=self::object($raw,"Extra part $no");self::keys($x,['id','name','mat','a','b','q'],"Extra part $no");
   $id=array_key_exists('id',$x)?self::partId($x['id'],"Extra part $no ID"):'x'.$no;if(isset($ids[$id]))self::invalid("Part ID $id is used twice.");$ids[$id]=true;
   $mat=$x['mat']??null;if($mat!=='Plokštė'&&$mat!=='HDF')self::invalid("Extra part $no must use \"Plokštė\" or \"HDF\".");
   $extras[]=['id'=>$id,'name'=>self::label($x['name']??null,120,"Extra part $no name"),'material'=>$mat==='HDF'?'hdf':'board','a'=>self::scaled($x['a']??null,10,0.1,30000,"Extra part $no length"),'b'=>self::scaled($x['b']??null,10,0.1,30000,"Extra part $no width"),'qty'=>self::count($x['q']??null,1,10000,"Extra part $no quantity")];
  }
  if(array_key_exists('meta',$o)){$meta=self::object($o['meta'],'The meta block');foreach($meta as $k=>$val){if(!in_array((string)$k,self::META_KEYS,true))self::invalid('The meta block has an unsupported field: '.$k.'.');if($val!==''&&$val!==null)$notStored[]='meta.'.$k;}}
  $p0=array_key_exists('pricing',$o)?self::object($o['pricing'],'The pricing'):[];self::keys($p0,self::PRICING_KEYS,'The pricing');
  $money=fn(string $k,string $what)=>array_key_exists($k,$p0)?self::scaled($p0[$k],10**$exp,0,10_000_000,$what):0;
  $pricing=['boardSheetMinor'=>$money('boardSheetPrice','The board sheet price'),'hdfSheetMinor'=>$money('hdfSheetPrice','The HDF sheet price'),'hardwareMinor'=>$money('hardwareCost','The hardware cost'),
   'labourCentiHours'=>array_key_exists('labourHours',$p0)?self::scaled($p0['labourHours'],100,0,100_000,'Labour hours'):0,'hourlyRateMinor'=>$money('hourlyRate','The hourly rate'),'otherMinor'=>$money('otherCost','Other costs'),
   'markupBp'=>array_key_exists('markupPct',$p0)?self::scaled($p0['markupPct'],100,0,1000,'The markup percentage'):0,'vatBp'=>array_key_exists('vatPct',$p0)?self::scaled($p0['vatPct'],100,0,100,'The VAT percentage'):0];
  $input=['format'=>'growth-workshop-input/1','units'=>['length'=>'0.1mm','money'=>'minor','percent'=>'basis-points','hours'=>'0.01h'],'currency'=>$code,'material'=>$material,'rules'=>$rules,'modules'=>$modules,'extras'=>$extras,'pricing'=>$pricing];
  return ['input'=>$input,'name'=>$name,'notStored'=>$notStored];
 }

 private static function floorDiv(int $a,int $b):int{return (int)floor($a/$b);}
 /** One module's parts, exactly as the configurator's modParts, in tenths of a millimetre. */
 private static function moduleParts(array $m,array $R,array $M):array{
  $T=$M['T'];$BT=$M['BT'];$parts=[];$warnings=[];$info=['runner'=>0,'drawers'=>0,'doorH'=>0,'doors'=>0];
  $add=function(string $key,int $a,int $b,int $q,string $role,string $material='board',bool $own=false)use($m,&$parts,&$warnings):void{
   if($q<=0)return;[$english,$source]=self::NAMES[$key];$name=$own&&$m['name']!==''?$m['name']:$english;$src=$own&&$m['name']!==''?$m['name']:$source;
   $parts[]=['id'=>$m['id'].'.'.$key,'module'=>$m['id'],'key'=>$key,'name'=>$name,'source'=>$src,'material'=>$material,'a'=>$a,'b'=>$b,'perModule'=>$q,'moduleQty'=>$m['qty'],'total'=>$q*$m['qty'],'role'=>$role];
   if(!($a>0&&$b>0))$warnings[]=['module'=>$m['id'],'code'=>'non_positive','message'=>"$name: a dimension is zero or negative."];
  };
  $w=$m['w'];$h=$m['h'];$d=$m['d'];
  if($m['type']==='panel'){$add('panel',$h,$w,1,'front','board',true);return ['parts'=>$parts,'warnings'=>$warnings,'info'=>$info];}
  $leg=max(0,$m['legH']);$Hb=$h-$leg;$sideD=$d-$m['ovF'];$sideH=$Hb-2*$T;$innerW=$w-2*$T;
  if($sideH<=0||$innerW<=0||$sideD<=$BT)$warnings[]=['module'=>$m['id'],'code'=>'too_small','message'=>'The module is too small for its board thickness.'];
  $add('top',$w+2*$m['ovS'],$d,1,'body');$add('side',$sideH,$sideD,2,'body');$add('bottom',$w,$sideD-$BT,1,'body');$add('back',$Hb-$R['backGapH'],$w-2*$R['backGapW'],1,'body','hdf');
  $nSh=$m['type']==='doors'||$m['type']==='open'?max(0,$m['nSh']):0;
  if($nSh)$add('shelf',$innerW-2*$R['shGap'],$sideD-$R['shBack'],$nSh,'body');
  $fw=$w-2*$R['frGapS'];
  if($m['type']==='drawers'){
   $n=max(1,$m['nDr']);$gap=2*$R['frGapEdge']+($n-1)*$R['frGapMid'];$fh=self::floorDiv($Hb-$gap,$n*10)*10;
   $boxL=$sideD-$R['drShort'];$boxH=$fh-$R['drLow'];$fbW=$innerW-2*$R['slide']-2*$T;$fbH=$boxH-$R['fbLow'];
   $add('drawer-front',$fw,$fh,$n,'front');$add('drawer-side',$boxL,$boxH,2*$n,'box');$add('drawer-end',$fbW,$fbH,2*$n,'box');$add('drawer-bottom',$boxL,$fbW+2*$R['groove'],$n,'box','hdf');
   if($boxH<500)$warnings[]=['module'=>$m['id'],'code'=>'low_drawer','message'=>'The drawer box is only '.self::fmtMm($boxH).' mm high.'];
   $info['drawers']=$n;$info['runner']=max(2500,self::floorDiv($sideD-50,500)*500);
  }
  if($m['type']==='doors'){
   $n=max(1,$m['nDoor']);$dw=self::floorDiv($fw-($n-1)*$R['doorMid'],$n*10)*10;$dh=$Hb-2*$R['frGapEdge'];
   $add('door',$dh,$dw,$n,'front');$info['doorH']=$dh;$info['doors']=$n;
  }
  return ['parts'=>$parts,'warnings'=>$warnings,'info'=>$info];
 }
 public static function projectParts(array $input):array{
  $parts=[];$warnings=[];$runners=[];$legs=0;$hinges=0;$handles=0;
  foreach($input['modules'] as $m){
   $r=self::moduleParts($m,$input['rules'],$input['material']);$q=$m['qty'];array_push($parts,...$r['parts']);array_push($warnings,...$r['warnings']);
   if($m['type']!=='panel'&&$m['legH']>0)$legs+=4*$q;
   if($m['type']==='drawers'){$runners[$r['info']['runner']]=($runners[$r['info']['runner']]??0)+$r['info']['drawers']*$q;$handles+=$r['info']['drawers']*$q;}
   if($m['type']==='doors'){$hinges+=($r['info']['doorH']>15000?4:($r['info']['doorH']>10000?3:2))*$r['info']['doors']*$q;$handles+=$r['info']['doors']*$q;}
  }
  foreach($input['extras'] as $x)$parts[]=['id'=>$x['id'],'module'=>'','key'=>'extra','name'=>$x['name']!==''?$x['name']:self::NAMES['extra'][0],'source'=>$x['name']!==''?$x['name']:self::NAMES['extra'][1],'material'=>$x['material'],'a'=>$x['a'],'b'=>$x['b'],'perModule'=>$x['qty'],'moduleQty'=>1,'total'=>$x['qty'],'role'=>'extra'];
  $groups=[];
  foreach($parts as $l){
   $gi=null;foreach($groups as $i=>$g)if($g['material']===$l['material']&&$g['source']===$l['source']&&$g['a']===$l['a']&&$g['b']===$l['b']){$gi=$i;break;}
   if($gi===null){$groups[]=['material'=>$l['material'],'name'=>$l['name'],'source'=>$l['source'],'a'=>$l['a'],'b'=>$l['b'],'total'=>0,'parts'=>[],'modules'=>[]];$gi=count($groups)-1;}
   $groups[$gi]['total']+=$l['total'];if(!in_array($l['id'],$groups[$gi]['parts'],true))$groups[$gi]['parts'][]=$l['id'];if($l['module']!==''&&!in_array($l['module'],$groups[$gi]['modules'],true))$groups[$gi]['modules'][]=$l['module'];
  }
  ksort($runners);$list=[];foreach($runners as $length=>$n)$list[]=['length'=>(int)$length,'count'=>$n];
  return ['parts'=>$parts,'groups'=>$groups,'hardware'=>['legs'=>$legs,'runners'=>$list,'hinges'=>$hinges,'handles'=>$handles],'warnings'=>$warnings];
 }

 private static function cmp(string $key,array $x,array $y):int{return match($key){
  'area'=>$y['w']*$y['h']-$x['w']*$x['h'],
  'long'=>(max($y['w'],$y['h'])-max($x['w'],$x['h']))?:(min($y['w'],$y['h'])-min($x['w'],$x['h'])),
  'short'=>(min($y['w'],$y['h'])-min($x['w'],$x['h']))?:(max($y['w'],$y['h'])-max($x['w'],$x['h'])),
  'w'=>($y['w']-$x['w'])?:($y['h']-$x['h']),'h'=>($y['h']-$x['h'])?:($y['w']-$x['w']),'perim'=>($y['w']+$y['h'])-($x['w']+$x['h'])};}
 private static function ordered(array $items,string $key):array{$o=[];foreach($items as $i=>$it)$o[]=['it'=>$it,'i'=>$i];
  usort($o,fn($a,$b)=>(self::cmp($key,$a['it'],$b['it'])<=>0)?:($a['i']<=>$b['i']));return array_map(fn($x)=>$x['it'],$o);}
 /** The configurator's free guillotine placement with kerf, without its random elements (see store.ts guillotine: free
  * areas too small for every remaining piece are set aside, the free list keeps its creation order, sheets that cannot hold
  * the piece are skipped, and a run needing more sheets than the limit stops). Each sheet's lists are kept in flat arrays
  * and a sheet without free areas leaves the scan; this only makes PHP faster, the plan is the same. */
 private static function guillotine(array $list,int $W,int $H,int $kerf,int $split,string $fit,bool $rotate,int $limit=PHP_INT_MAX):?array{
  $n=count($list);$needW=[];$needH=[];$rest=[$n=>0];$mode=$fit==='baf'?1:($fit==='blsf'?2:0);$mw=PHP_INT_MAX;$mh=PHP_INT_MAX;
  for($i=$n-1;$i>=0;$i--){$it=$list[$i];if($rotate){$mw=min($mw,$it['w'],$it['h']);$mh=$mw;}else{$mw=min($mw,$it['w']);$mh=min($mh,$it['h']);}$needW[$i]=$mw;$needH[$i]=$mh;$rest[$i]=$rest[$i+1]+$it['w']*$it['h'];}
  $F=[];$S=[];$D=[];$DS=[];$P=[];$C=[];$xW=[];$xH=[];$xL=[];$xS=[];$open=[];$count=0;$seq=0;$liveArea=0;$sheetArea=$W*$H;
  for($i=0;$i<$n;$i++){
   if($limit!==PHP_INT_MAX&&$rest[$i]>$liveArea+($limit-$count)*$sheetArea)return null;
   $it=$list[$i];$iw=$it['w'];$ih=$it['h'];$ia=$iw*$ih;$iL=$iw>$ih?$iw:$ih;$iS=$iw>$ih?$ih:$iw;$nw=$needW[$i];$nh=$needH[$i];$two=$rotate&&$iw!==$ih;
   $found=false;$bs=0;$br=0;$bt=false;$b0=0;$b1=0;$closed=[];
   foreach($open as $si=>$_){
    if($rotate?($iL>$xL[$si]||$iS>$xS[$si]):($iw>$xW[$si]||$ih>$xH[$si]))continue;
    $fr=$F[$si];$dead=false;$keep=null;$keepSeq=null;
    foreach($fr as $j=>$r){$fw=$r[2];$fh=$r[3];
     if($rotate?($fw<$fh?$fw:$fh)<$nw:($fw<$nw||$fh<$nh)){
      if(!$dead){$dead=true;$keep=array_slice($fr,0,$j);$keepSeq=array_slice($S[$si],0,$j);}
      $D[$si][]=$r;$DS[$si][]=$S[$si][$j];$liveArea-=$fw*$fh;continue;}
     if($dead){$keep[]=$r;$keepSeq[]=$S[$si][$j];$ri=count($keep)-1;}else $ri=$j;
     if($iw<=$fw&&$ih<=$fh&&($fw===$iw||$fw-$iw>=$kerf)&&($fh===$ih||$fh-$ih>=$kerf)){$dw=$fw-$iw;$dh=$fh-$ih;$lo=$dw<$dh?$dw:$dh;$hi=$dw<$dh?$dh:$dw;
      if($mode===1){$s0=$fw*$fh-$ia;$s1=$lo;}elseif($mode===2){$s0=$hi;$s1=$lo;}else{$s0=$lo;$s1=$hi;}
      if(!$found||$s0<$b0||($s0===$b0&&$s1<$b1)){$found=true;$bs=$si;$br=$ri;$bt=false;$b0=$s0;$b1=$s1;}}
     if($two&&$ih<=$fw&&$iw<=$fh&&($fw===$ih||$fw-$ih>=$kerf)&&($fh===$iw||$fh-$iw>=$kerf)){$dw=$fw-$ih;$dh=$fh-$iw;$lo=$dw<$dh?$dw:$dh;$hi=$dw<$dh?$dh:$dw;
      if($mode===1){$s0=$fw*$fh-$ia;$s1=$lo;}elseif($mode===2){$s0=$hi;$s1=$lo;}else{$s0=$lo;$s1=$hi;}
      if(!$found||$s0<$b0||($s0===$b0&&$s1<$b1)){$found=true;$bs=$si;$br=$ri;$bt=true;$b0=$s0;$b1=$s1;}}
    }
    if($dead){$F[$si]=$keep;$S[$si]=$keepSeq;if($keep)self::bounds($keep,$si,$xW,$xH,$xL,$xS);else $closed[]=$si;}
   }
   foreach($closed as $c)unset($open[$c]);
   if(!$found){$rot=null;
    if($iw<=$W&&$ih<=$H&&($W===$iw||$W-$iw>=$kerf)&&($H===$ih||$H-$ih>=$kerf))$rot=false;
    elseif($two&&$ih<=$W&&$iw<=$H&&($W===$ih||$W-$ih>=$kerf)&&($H===$iw||$H-$iw>=$kerf))$rot=true;
    if($rot===null||$count>=$limit)return null;
    $bs=$count++;$F[$bs]=[[0,0,$W,$H]];$S[$bs]=[$seq++];$D[$bs]=[];$DS[$bs]=[];$P[$bs]=[];$C[$bs]=0;$open[$bs]=true;$liveArea+=$sheetArea;$br=0;$bt=$rot;}
   [$x,$y,$fw,$fh]=$F[$bs][$br];array_splice($F[$bs],$br,1);array_splice($S[$bs],$br,1);$liveArea-=$fw*$fh;
   $w=$bt?$ih:$iw;$h=$bt?$iw:$ih;$dx=$fw>$w?$fw-$w:0;$dy=$fh>$h?$fh-$h:0;
   $P[$bs][]=['group'=>$it['g'],'x'=>$x,'y'=>$y,'w'=>$w,'h'=>$h,'rotated'=>$bt];
   $new=[];
   if($split===0?$dx<$dy:$dx>=$dy){if($dy>0){$C[$bs]++;$new[]=[$x,$y+$h+$kerf,$fw,$dy-$kerf];}if($dx>0){$C[$bs]++;$new[]=[$x+$w+$kerf,$y,$dx-$kerf,$h];}}
   else{if($dx>0){$C[$bs]++;$new[]=[$x+$w+$kerf,$y,$dx-$kerf,$fh];}if($dy>0){$C[$bs]++;$new[]=[$x,$y+$h+$kerf,$w,$dy-$kerf];}}
   foreach($new as $r)if($r[2]>0&&$r[3]>0){$F[$bs][]=$r;$S[$bs][]=$seq++;$liveArea+=$r[2]*$r[3];}
   if($F[$bs])self::bounds($F[$bs],$bs,$xW,$xH,$xL,$xS);else unset($open[$bs]);
  }
  $out=[];
  for($si=0;$si<$count;$si++){$all=[];foreach($F[$si] as $j=>$r)$all[]=[$S[$si][$j],$r];foreach($D[$si] as $j=>$r)$all[]=[$DS[$si][$j],$r];usort($all,fn($a,$b)=>$a[0]<=>$b[0]);
   $out[]=['free'=>array_map(fn($x)=>$x[1],$all),'placed'=>$P[$si],'cuts'=>$C[$si]];}
  return $out;
 }
 /** The largest width, height, long side and short side among a sheet's free areas. */
 private static function bounds(array $free,int $si,array &$xW,array &$xH,array &$xL,array &$xS):void{$w=0;$h=0;$l=0;$m=0;
  foreach($free as $r){$a=$r[2];$b=$r[3];if($a>$w)$w=$a;if($b>$h)$h=$b;if($a<$b){$t=$a;$a=$b;$b=$t;}if($a>$l)$l=$a;if($b>$m)$m=$b;}$xW[$si]=$w;$xH[$si]=$h;$xL[$si]=$l;$xS[$si]=$m;}
 private static function transpose(array $sheets):array{return array_map(fn($s)=>['cuts'=>$s['cuts'],'placed'=>array_map(fn($p)=>['group'=>$p['group'],'x'=>$p['y'],'y'=>$p['x'],'w'=>$p['h'],'h'=>$p['w'],'rotated'=>$p['w']!==$p['h']?!$p['rotated']:$p['rotated']],$s['placed']),
  'free'=>array_map(fn($r)=>[$r[1],$r[0],$r[3],$r[2]],$s['free'])],$sheets);}
 /** Adjacent free rectangles with a shared full edge become one offcut (the configurator's mergeFree). */
 private static function mergeFree(array $rects):array{
  $out=array_values($rects);$changed=true;
  while($changed){$changed=false;$n=count($out);
   for($i=0;$i<$n&&!$changed;$i++)for($j=$i+1;$j<$n;$j++){$a=$out[$i];$b=$out[$j];
    if($a[1]===$b[1]&&$a[3]===$b[3]&&$a[0]+$a[2]===$b[0]){$out[$i][2]+=$b[2];array_splice($out,$j,1);$changed=true;break;}
    if($a[1]===$b[1]&&$a[3]===$b[3]&&$b[0]+$b[2]===$a[0]){$out[$i][0]=$b[0];$out[$i][2]+=$b[2];array_splice($out,$j,1);$changed=true;break;}
    if($a[0]===$b[0]&&$a[2]===$b[2]&&$a[1]+$a[3]===$b[1]){$out[$i][3]+=$b[3];array_splice($out,$j,1);$changed=true;break;}
    if($a[0]===$b[0]&&$a[2]===$b[2]&&$b[1]+$b[3]===$a[1]){$out[$i][1]=$b[1];$out[$i][3]+=$b[3];array_splice($out,$j,1);$changed=true;break;}
   }
  }
  return $out;
 }
 private static function measure(array $sheets,int $W,int $H,int $minLeft):array{
  $parts=0;$offcutArea=0;$cuts=0;$largest=null;$out=[];
  foreach($sheets as $s){$used=0;foreach($s['placed'] as $p)$used+=$p['w']*$p['h'];$parts+=$used;$cuts+=$s['cuts'];
   $offcuts=array_values(array_filter(self::mergeFree($s['free']),fn($r)=>$r[2]>=$minLeft&&$r[3]>=$minLeft));
   foreach($offcuts as $r){$a=$r[2]*$r[3];$offcutArea+=$a;if($largest===null||$a>$largest['w']*$largest['h'])$largest=['w'=>$r[2],'h'=>$r[3]];}
   $out[]=['placements'=>$s['placed'],'offcuts'=>$offcuts,'cuts'=>$s['cuts'],'partsArea'=>$used];}
  $total=count($sheets)*$W*$H;
  return ['sheets'=>$out,'summary'=>['sheets'=>count($sheets),'partsArea'=>$parts,'offcutArea'=>$offcutArea,'scrapArea'=>max(0,$total-$parts-$offcutArea),'largestOffcut'=>$largest,'cuts'=>$cuts]];
 }
 private static function better(array $a,array $b):bool{$A=$a['summary'];$B=$b['summary'];$big=fn($x)=>$x['largestOffcut']?$x['largestOffcut']['w']*$x['largestOffcut']['h']:0;
  return $A['sheets']!==$B['sheets']?$A['sheets']<$B['sheets']:($A['scrapArea']!==$B['scrapArea']?$A['scrapArea']<$B['scrapArea']:($big($A)!==$big($B)?$big($A)>$big($B):$A['cuts']<$B['cuts']));}
 private static function planMaterial(string $material,array $groups,array $M):array{
  $hdf=$material==='hdf';$W=($hdf?$M['hdfW']:$M['plW'])-$M['trim']['l']-$M['trim']['r'];$H=($hdf?$M['hdfH']:$M['plH'])-$M['trim']['t']-$M['trim']['b'];$rotate=$hdf||$M['grain']!=='yes';$kerf=$M['kerf'];
  $fits=fn(int $w,int $h)=>$w>0&&$h>0&&$w<=$W&&$h<=$H&&($W===$w||$W-$w>=$kerf)&&($H===$h||$H-$h>=$kerf);
  $items=[];$unplaced=[];
  foreach($groups as $i=>$g){if($g['material']!==$material)continue;if($fits($g['a'],$g['b'])||($rotate&&$fits($g['b'],$g['a'])))for($k=0;$k<$g['total'];$k++)$items[]=['g'=>$i,'w'=>$g['a'],'h'=>$g['b']];else $unplaced[]=['group'=>$i,'a'=>$g['a'],'b'=>$g['b'],'count'=>$g['total']];}
  if(count($items)>self::MAX_PIECES)V::bad('invalid_project','A sheet plan is limited to '.self::MAX_PIECES.' pieces per material.');
  $best=null;$strategy=null;$index=0;
  if($items)foreach($rotate?[false,true]:[false] as $across)foreach(self::ORDERS as $order){$list=self::ordered($items,$order);foreach([0,1] as $split)foreach(self::FITS as $fit){
   $limit=$best===null?PHP_INT_MAX:$best['summary']['sheets'];$run=$across?self::guillotine($list,$H,$W,$kerf,$split,$fit,$rotate,$limit):self::guillotine($list,$W,$H,$kerf,$split,$fit,$rotate,$limit);
   if($run!==null){$m=self::measure($across?self::transpose($run):$run,$W,$H,$M['minLeft']);if($best===null||self::better($m,$best)){$best=$m;$strategy=['index'=>$index,'order'=>$order,'split'=>$split,'fit'=>$fit,'across'=>$across];}}
   $index++;
  }}
  return ['material'=>$material,'thickness'=>$hdf?$M['BT']:$M['T'],'sheet'=>['w'=>$hdf?$M['hdfW']:$M['plW'],'h'=>$hdf?$M['hdfH']:$M['plH']],'usable'=>['w'=>$W,'h'=>$H],'rotation'=>$rotate,'pieces'=>count($items),'strategy'=>$strategy,'tried'=>$index,
   'sheets'=>$best?$best['sheets']:[],'summary'=>$best?$best['summary']:['sheets'=>0,'partsArea'=>0,'offcutArea'=>0,'scrapArea'=>0,'largestOffcut'=>null,'cuts'=>0],'unplaced'=>$unplaced];
 }
 private static function safeTotal(int|float ...$values):void{foreach($values as $v)if(!is_int($v)||$v>self::MAX_TOTAL||$v<-9007199254740991)V::bad('invalid_amount','The estimate is too large.');}
 private static function estimate(array $input,array $plans):array{
  $p=$input['pricing'];$ready=true;foreach($plans as $x)if($x['unplaced'])$ready=false;
  $sheetsOf=function(string $m)use($plans):int{foreach($plans as $x)if($x['material']===$m)return $x['summary']['sheets'];return 0;};
  $board=$sheetsOf('board');$hdf=$sheetsOf('hdf');$boardMinor=$ready?$board*$p['boardSheetMinor']:0;$hdfMinor=$ready?$hdf*$p['hdfSheetMinor']:0;$labourMinor=Money::share($p['hourlyRateMinor'],$p['labourCentiHours']*100);
  self::safeTotal($boardMinor,$hdfMinor,$labourMinor);
  $cost=$boardMinor+$hdfMinor+$p['hardwareMinor']+$labourMinor+$p['otherMinor'];self::safeTotal($cost);
  $markup=Money::share($cost,$p['markupBp']);$net=$cost+$markup;self::safeTotal($markup,$net);$vat=Money::share($net,$p['vatBp']);$total=$net+$vat;self::safeTotal($vat,$total);
  return ['currency'=>$input['currency'],'ready'=>$ready,'lines'=>[['key'=>'board-sheets','quantity'=>$board,'unitMinor'=>$p['boardSheetMinor'],'amountMinor'=>$boardMinor],['key'=>'hdf-sheets','quantity'=>$hdf,'unitMinor'=>$p['hdfSheetMinor'],'amountMinor'=>$hdfMinor],
   ['key'=>'hardware','quantity'=>1,'unitMinor'=>$p['hardwareMinor'],'amountMinor'=>$p['hardwareMinor']],['key'=>'labour','quantity'=>$p['labourCentiHours'],'unitMinor'=>$p['hourlyRateMinor'],'amountMinor'=>$labourMinor],['key'=>'other','quantity'=>1,'unitMinor'=>$p['otherMinor'],'amountMinor'=>$p['otherMinor']]],
   'costMinor'=>$cost,'markupBp'=>$p['markupBp'],'markupMinor'=>$markup,'netMinor'=>$net,'vatBp'=>$p['vatBp'],'vatMinor'=>$vat,'totalMinor'=>$total];
 }
 public static function calculate(array $input):array{
  $pp=self::projectParts($input);$plans=[];
  foreach(['board','hdf'] as $m){foreach($pp['groups'] as $g)if($g['material']===$m){$plans[]=self::planMaterial($m,$pp['groups'],$input['material']);break;}}
  return ['engine'=>self::ENGINE,'parts'=>$pp['parts'],'cutList'=>$pp['groups'],'hardware'=>$pp['hardware'],'warnings'=>$pp['warnings'],'plans'=>$plans,'estimate'=>self::estimate($input,$plans)];
 }
 public static function fmtMm(int $d):string{$a=abs($d);return ($d<0?'-':'').intdiv($a,10).($a%10?'.'.($a%10):'');}
 public static function mmValue(int $d):int|float{return $d%10===0?intdiv($d,10):$d/10;}
 public static function fmtBp(int $bp):string{return intdiv($bp,100).($bp%100?'.'.preg_replace('/0$/','',str_pad((string)($bp%100),2,'0',STR_PAD_LEFT)):'');}
 public static function pct(int $part,int $whole):string{if(!$whole)return '0.0 %';$t=intdiv($part*1000,$whole);return intdiv($t,10).'.'.($t%10).' %';}
}

final class Store extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS workshop_projects (
    tenant_id TEXT NOT NULL, number INTEGER NOT NULL CHECK(number>0), name TEXT NOT NULL, current_revision INTEGER NOT NULL CHECK(current_revision>0),
    created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,number));
   CREATE TABLE IF NOT EXISTS workshop_revisions (
    tenant_id TEXT NOT NULL, project_number INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), engine TEXT NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('import','resize')), change_json TEXT, input_json TEXT NOT NULL, input_sha256 TEXT NOT NULL, result_json TEXT NOT NULL, result_sha256 TEXT NOT NULL, ready INTEGER NOT NULL CHECK(ready IN (0,1)),
    currency TEXT NOT NULL, total_minor INTEGER NOT NULL, board_sheets INTEGER NOT NULL, hdf_sheets INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,project_number,revision));");
  self::appendOnly($this->db,'workshop_revisions');
 }
 private static function sheetCount(array $result,string $m):int{foreach($result['plans'] as $x)if($x['material']===$m)return $x['summary']['sheets'];return 0;}
 public function importProject(array $b,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$key=V::requestKey($b['requestKey']??null);
  $project=($b['project']??null)===null?null:V::whole($b['project'],1,999_999_999,'invalid_request','A project number');
  if($project===null&&($b['revision']??null)!==null)V::bad('invalid_request','Give a project number with a revision.');
  $expected=$project===null?null:V::whole($b['revision']??null,1,1_000_000,'invalid_request','The current revision');
  $n=Engine::normalize($b['file']??null,$b['currency']??null);$inputJson=V::json($n['input']);$inputSha=V::sha($inputJson);
  $result=Engine::calculate($n['input']);$resultJson=V::json($result);$resultSha=V::sha($resultJson);$name=$n['name'];
  return $this->command('workshop:import',$key,['project'=>$project,'revision'=>$expected,'name'=>$name,'inputSha'=>$inputSha],$now,function()use($project,$expected,$name,$who,$at,$inputJson,$inputSha,$resultJson,$resultSha,$result,$n){
   if($project===null){$number=$this->nextNumber('workshop-project');$revision=1;
    $this->run('INSERT INTO workshop_projects(tenant_id,number,name,current_revision,created_at,created_by,updated_at) VALUES(?,?,?,?,?,?,?)',$this->tenant,$number,$name,1,$at,$who,$at);}
   else{$row=$this->get('SELECT current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',$this->tenant,$project);if(!$row)V::bad('not_found','Project not found.');
    if((int)$row['current_revision']!==$expected)V::bad('stale_revision','This project has a newer revision. Reload it and import again.');
    $number=$project;$revision=$expected+1;$this->run('UPDATE workshop_projects SET name=?,current_revision=?,updated_at=? WHERE tenant_id=? AND number=?',$name,$revision,$at,$this->tenant,$number);}
   return $this->insertRevision($number,$revision,'import',null,$inputJson,$inputSha,$result,$resultJson,$resultSha,$who,$at)+['notStored'=>$n['notStored']];
  });
 }
 private function insertRevision(int $number,int $revision,string $source,?array $change,string $inputJson,string $inputSha,array $result,string $resultJson,string $resultSha,string $who,string $at):array{
  $e=$result['estimate'];$board=self::sheetCount($result,'board');$hdf=self::sheetCount($result,'hdf');
  $this->run('INSERT INTO workshop_revisions(tenant_id,project_number,revision,engine,source,change_json,input_json,input_sha256,result_json,result_sha256,ready,currency,total_minor,board_sheets,hdf_sheets,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
   $this->tenant,$number,$revision,Engine::ENGINE,$source,$change===null?null:V::json($change),$inputJson,$inputSha,$resultJson,$resultSha,$e['ready']?1:0,$e['currency'],$e['totalMinor'],$board,$hdf,$at,$who);
  return ['project'=>$number,'revision'=>$revision,'engine'=>Engine::ENGINE,'ready'=>$e['ready'],'boardSheets'=>$board,'hdfSheets'=>$hdf,'totalMinor'=>$e['totalMinor'],'currency'=>$e['currency'],'total'=>Money::format($e['totalMinor'],$e['currency']),
   'warnings'=>count($result['warnings']),'inputSha256'=>$inputSha,'resultSha256'=>$resultSha];
 }
 /** Changes one module's width, height or depth and saves the next revision (see store.ts resizeModule). */
 public function resizeModule(array $b,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$key=V::requestKey($b['requestKey']??null);
  $project=V::whole($b['project']??null,1,999_999_999,'invalid_request','A project number');$expected=V::whole($b['revision']??null,1,1_000_000,'invalid_request','The current revision');
  $module=$b['module']??null;if(!is_string($module)||preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$module)!==1)V::bad('invalid_request','A module ID is required.');
  $shiftRaw=$b['shift']??null;if($shiftRaw!==null&&!is_bool($shiftRaw))V::bad('invalid_request','Shift must be true or false.');
  $w=Engine::size($b['width']??null,'The width');$h=Engine::size($b['height']??null,'The height');$d=Engine::size($b['depth']??null,'The depth');$shift=$shiftRaw===true;
  if($w===null&&$h===null&&$d===null)V::bad('invalid_request','Give a new width, height or depth.');
  $row=$this->get('SELECT input_json FROM workshop_revisions WHERE tenant_id=? AND project_number=? AND revision=?',$this->tenant,$project,$expected);if(!$row)V::bad('not_found','Revision not found.');
  $input=json_decode((string)$row['input_json'],true);$mi=null;foreach($input['modules'] as $i=>$x)if($x['id']===$module){$mi=$i;break;}if($mi===null)V::bad('not_found','Module not found.');
  $m=$input['modules'][$mi];$from=['w'=>$m['w'],'h'=>$m['h'],'d'=>$m['d']];$to=['w'=>$w??$m['w'],'h'=>$h??$m['h'],'d'=>$d??$m['d']];
  if($to===$from)V::bad('invalid_request','The module already has this size.');
  $shifted=[];
  if($shift&&$to['w']!==$from['w']){$delta=$to['w']-$from['w'];$right=$m['x']+$from['w'];
   foreach($input['modules'] as $i=>$o)if($i!==$mi&&$o['x']>=$right&&$o['y']<$m['y']+$from['h']&&$m['y']<$o['y']+$o['h']){$input['modules'][$i]['x']+=$delta;if(abs($input['modules'][$i]['x'])>500000)Engine::invalidProject('A module would move outside the drawing.');$shifted[]=$o['id'];}}
  $input['modules'][$mi]['w']=$to['w'];$input['modules'][$mi]['h']=$to['h'];$input['modules'][$mi]['d']=$to['d'];
  $change=['module'=>$m['id'],'from'=>$from,'to'=>$to,'shifted'=>$shifted];$inputJson=V::json($input);$inputSha=V::sha($inputJson);$result=Engine::calculate($input);$resultJson=V::json($result);$resultSha=V::sha($resultJson);
  return $this->command('workshop:resize',$key,['project'=>$project,'revision'=>$expected,'module'=>$m['id'],'to'=>$to,'shift'=>$shift],$now,function()use($project,$expected,$change,$inputJson,$inputSha,$result,$resultJson,$resultSha,$who,$at){
   $head=$this->get('SELECT current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',$this->tenant,$project);if(!$head)V::bad('not_found','Project not found.');
   if((int)$head['current_revision']!==$expected)V::bad('stale_revision','This project has a newer revision. Reload it and try again.');
   $this->run('UPDATE workshop_projects SET current_revision=?,updated_at=? WHERE tenant_id=? AND number=?',$expected+1,$at,$this->tenant,$project);
   return $this->insertRevision($project,$expected+1,'resize',$change,$inputJson,$inputSha,$result,$resultJson,$resultSha,$who,$at)+['change'=>self::changeView($change)];
  });
 }
 private static function changeView(array $c):array{return ['module'=>$c['module'],'from'=>['width'=>Engine::mmValue($c['from']['w']),'height'=>Engine::mmValue($c['from']['h']),'depth'=>Engine::mmValue($c['from']['d'])],
  'to'=>['width'=>Engine::mmValue($c['to']['w']),'height'=>Engine::mmValue($c['to']['h']),'depth'=>Engine::mmValue($c['to']['d'])],'shifted'=>$c['shifted']];}
 private static function changeText(array $c):string{$parts=[];foreach([['w','width'],['h','height'],['d','depth']] as [$k,$label])if($c['from'][$k]!==$c['to'][$k])$parts[]=$label.' '.Engine::fmtMm($c['from'][$k]).' → '.Engine::fmtMm($c['to'][$k]).' mm';
  return $c['module'].': '.implode(', ',$parts).($c['shifted']?'; moved '.implode(', ',$c['shifted']):'');}
 public function modules(array $p):array{
  $r=$this->load($p);
  return ['modules'=>array_map(fn($m)=>['module'=>$m['id'],'name'=>$m['name'],'type'=>$m['type'],'width'=>Engine::mmValue($m['w']),'height'=>Engine::mmValue($m['h']),'depth'=>Engine::mmValue($m['d']),'quantity'=>$m['qty'],'x'=>Engine::mmValue($m['x']),'y'=>Engine::mmValue($m['y']),'project'=>$r['project'],'revision'=>$r['revision']],$r['input']['modules']),
   'project'=>$r['project'],'revision'=>$r['revision']];
 }
 private static function param(array $p,string $k,bool $required):?int{
  $v=$p[$k]??null;if($v===null||$v===''){if($required)V::bad('invalid_request',"The $k number is required.");return null;}
  if(!is_string($v)||preg_match('/^[1-9]\d{0,8}$/',$v)!==1)V::bad('invalid_request',"The $k must be a whole number.");return (int)$v;
 }
 public function projects():array{
  return array_map(fn($r)=>['project'=>(int)$r['number'],'name'=>(string)$r['name'],'revision'=>(int)$r['current_revision'],'boardSheets'=>(int)$r['board_sheets'],'hdfSheets'=>(int)$r['hdf_sheets'],'total'=>Money::format((int)$r['total_minor'],(string)$r['currency']),'totalMinor'=>(int)$r['total_minor'],'currency'=>(string)$r['currency'],'ready'=>(int)$r['ready']===1,'updatedAt'=>(string)$r['updated_at']],
   $this->all('SELECT p.number,p.name,p.current_revision,p.updated_at,r.ready,r.currency,r.total_minor,r.board_sheets,r.hdf_sheets FROM workshop_projects p
    JOIN workshop_revisions r ON r.tenant_id=p.tenant_id AND r.project_number=p.number AND r.revision=p.current_revision WHERE p.tenant_id=? ORDER BY p.number DESC LIMIT 200',$this->tenant));
 }
 public function revisions(array $p):array{
  $project=self::param($p,'project',true);if(!$this->get('SELECT 1 FROM workshop_projects WHERE tenant_id=? AND number=?',$this->tenant,$project))V::bad('not_found','Project not found.');
  return array_map(fn($r)=>['revision'=>(int)$r['revision'],'engine'=>(string)$r['engine'],'source'=>(string)$r['source'],'change'=>$r['change_json']===null?'':self::changeText(json_decode((string)$r['change_json'],true)),'createdAt'=>(string)$r['created_at'],'createdBy'=>(string)$r['created_by'],'ready'=>(int)$r['ready']===1,'boardSheets'=>(int)$r['board_sheets'],'hdfSheets'=>(int)$r['hdf_sheets'],
   'total'=>Money::format((int)$r['total_minor'],(string)$r['currency']),'totalMinor'=>(int)$r['total_minor'],'currency'=>(string)$r['currency'],'inputSha256'=>(string)$r['input_sha256'],'resultSha256'=>(string)$r['result_sha256']],
   $this->all('SELECT revision,engine,source,change_json,created_at,created_by,ready,currency,total_minor,board_sheets,hdf_sheets,input_sha256,result_sha256 FROM workshop_revisions WHERE tenant_id=? AND project_number=? ORDER BY revision DESC',$this->tenant,$project));
 }
 private function load(array $p):array{
  $project=self::param($p,'project',true);$asked=self::param($p,'revision',false);
  $head=$this->get('SELECT name,current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',$this->tenant,$project);if(!$head)V::bad('not_found','Project not found.');
  $row=$this->get('SELECT * FROM workshop_revisions WHERE tenant_id=? AND project_number=? AND revision=?',$this->tenant,$project,$asked??(int)$head['current_revision']);if(!$row)V::bad('not_found','Revision not found.');
  return ['project'=>$project,'name'=>(string)$head['name'],'revision'=>(int)$row['revision'],'row'=>$row,'input'=>json_decode((string)$row['input_json'],true),'result'=>json_decode((string)$row['result_json'],true)];
 }
 public function cutList(array $p):array{
  $r=$this->load($p);$M=$r['input']['material'];$pieces=0;foreach($r['result']['cutList'] as $g)$pieces+=$g['total'];
  return ['parts'=>array_map(fn($g)=>['material'=>$g['material']==='hdf'?'HDF':'Board','name'=>$g['name'],'length'=>Engine::mmValue($g['a']),'width'=>Engine::mmValue($g['b']),'quantity'=>$g['total'],'thickness'=>Engine::mmValue($g['material']==='hdf'?$M['BT']:$M['T']),'parts'=>implode(', ',$g['parts']),'modules'=>implode(', ',$g['modules'])],$r['result']['cutList']),
   'project'=>$r['project'],'name'=>$r['name'],'revision'=>$r['revision'],'engine'=>$r['result']['engine'],'pieces'=>$pieces,'warnings'=>$r['result']['warnings']];
 }
 public function sheets(array $p):array{
  $r=$this->load($p);$rows=[];$plans=[];
  foreach($r['result']['plans'] as $plan){foreach($plan['sheets'] as $i=>$s){$big=null;foreach($s['offcuts'] as $o)if($big===null||$o[2]*$o[3]>$big[2]*$big[3])$big=$o;
    $rows[]=['material'=>$plan['material']==='hdf'?'HDF':'Board','sheet'=>$i+1,'pieces'=>count($s['placements']),'used'=>Engine::pct($s['partsArea'],$plan['usable']['w']*$plan['usable']['h']),'largestOffcut'=>$big?Engine::fmtMm($big[2]).' × '.Engine::fmtMm($big[3]):'','offcuts'=>count($s['offcuts']),'cuts'=>$s['cuts']];}
   $plans[]=['material'=>$plan['material'],'sheets'=>$plan['summary']['sheets'],'pieces'=>$plan['pieces'],'usable'=>Engine::fmtMm($plan['usable']['w']).' × '.Engine::fmtMm($plan['usable']['h']),'rotation'=>$plan['rotation'],'strategy'=>$plan['strategy'],'tried'=>$plan['tried'],
    'scrap'=>Engine::pct($plan['summary']['scrapArea'],$plan['summary']['sheets']*$plan['usable']['w']*$plan['usable']['h']),'unplaced'=>array_map(fn($u)=>['name'=>$r['result']['cutList'][$u['group']]['name'],'length'=>Engine::mmValue($u['a']),'width'=>Engine::mmValue($u['b']),'count'=>$u['count']],$plan['unplaced'])];}
  return ['sheets'=>$rows,'plans'=>$plans,'project'=>$r['project'],'revision'=>$r['revision']];
 }
 public function hardware(array $p):array{
  $r=$this->load($p);$h=$r['result']['hardware'];$rows=[];
  if($h['legs'])$rows[]=['item'=>'Legs','size'=>'','quantity'=>$h['legs']];foreach($h['runners'] as $x)$rows[]=['item'=>'Drawer runners (pairs)','size'=>Engine::fmtMm($x['length']).' mm','quantity'=>$x['count']];
  if($h['hinges'])$rows[]=['item'=>'Hinges','size'=>'','quantity'=>$h['hinges']];if($h['handles'])$rows[]=['item'=>'Handles','size'=>'','quantity'=>$h['handles']];
  return ['hardware'=>$rows,'project'=>$r['project'],'revision'=>$r['revision']];
 }
 public function estimate(array $p):array{
  $r=$this->load($p);$e=$r['result']['estimate'];$f=fn(int $v)=>Money::format($v,$e['currency']);$titles=['board-sheets'=>'Board sheets','hdf-sheets'=>'HDF sheets','hardware'=>'Hardware','labour'=>'Labour','other'=>'Other costs'];
  $qty=fn(array $l)=>$l['key']==='labour'?intdiv($l['quantity'],100).'.'.str_pad((string)($l['quantity']%100),2,'0',STR_PAD_LEFT).' h':(str_ends_with($l['key'],'sheets')?$l['quantity'].($l['quantity']===1?' sheet':' sheets'):'');
  return ['lines'=>array_map(fn($l)=>['item'=>$titles[$l['key']],'quantity'=>$qty($l),'unit'=>$l['key']==='hardware'||$l['key']==='other'?'':$f($l['unitMinor']),'amount'=>$f($l['amountMinor']),'amountMinor'=>$l['amountMinor']],$e['lines']),
   'ready'=>$e['ready'],'cost'=>$f($e['costMinor']),'markup'=>$f($e['markupMinor']).' ('.Engine::fmtBp($e['markupBp']).' %)','net'=>$f($e['netMinor']),'vat'=>$f($e['vatMinor']).' ('.Engine::fmtBp($e['vatBp']).' %)','total'=>$f($e['totalMinor']),'totalMinor'=>$e['totalMinor'],'currency'=>$e['currency'],'project'=>$r['project'],'revision'=>$r['revision']];
 }
 public function exportRevision(array $p):array{
  $r=$this->load($p);$row=$r['row'];$sameEngine=(string)$row['engine']===Engine::ENGINE;
  return ['format'=>'growth-workshop-export/1','engine'=>(string)$row['engine'],'project'=>['number'=>$r['project'],'name'=>$r['name']],'revision'=>$r['revision'],'source'=>(string)$row['source'],'change'=>$row['change_json']===null?null:json_decode((string)$row['change_json'],true),'createdAt'=>(string)$row['created_at'],'createdBy'=>(string)$row['created_by'],
   'input'=>$r['input'],'inputSha256'=>(string)$row['input_sha256'],'result'=>$r['result'],'resultSha256'=>(string)$row['result_sha256'],
   'validation'=>['inputSha256Matches'=>V::sha((string)$row['input_json'])===$row['input_sha256'],'resultSha256Matches'=>V::sha((string)$row['result_json'])===$row['result_sha256'],'recalculated'=>$sameEngine?V::sha(V::json(Engine::calculate($r['input'])))===$row['result_sha256']:null,'currentEngine'=>Engine::ENGINE]];
 }
 public function calibration(array $p):array{
  $asked=self::param($p,'project',false)!==null;$src=$asked?$this->load($p)['input']:['material'=>Engine::DEF_MAT,'rules'=>Engine::DEF_RULES];$R=$src['rules'];
  $mod=['id'=>'calibration','name'=>'Komoda','type'=>'drawers','x'=>0,'y'=>0,'w'=>5000,'h'=>5000,'d'=>3800,'legH'=>$R['legDef'],'ovS'=>$R['topOvS'],'ovF'=>$R['topOvF'],'nDr'=>2,'nDoor'=>1,'nSh'=>1,'qty'=>2];
  $got=Engine::projectParts(['material'=>$src['material'],'rules'=>$R,'modules'=>[$mod],'extras'=>[]])['groups'];$rows=[];$passed=true;
  foreach(Engine::CAL_EXPECT as [$key,$a,$b,$q]){$g=null;foreach($got as $x)if($x['source']===Engine::NAMES[$key][1]){$g=$x;break;}
   $ok=$g!==null&&$g['a']===$a&&$g['b']===$b&&$g['total']===$q;$passed=$passed&&$ok;
   $rows[]=['part'=>Engine::NAMES[$key][0],'expected'=>Engine::fmtMm($a).' × '.Engine::fmtMm($b).' × '.$q,'actual'=>$g?Engine::fmtMm($g['a']).' × '.Engine::fmtMm($g['b']).' × '.$g['total']:'missing','ok'=>$ok];}
  return ['checks'=>$rows,'passed'=>$passed,'rules'=>$asked?'revision':'defaults'];
 }
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'projects'=>fn($c,$p)=>['projects'=>$c['store']->projects()],
  'revisions'=>fn($c,$p)=>['revisions'=>$c['store']->revisions($p)],
  'modules'=>fn($c,$p)=>$c['store']->modules($p),
  'cut-list'=>fn($c,$p)=>$c['store']->cutList($p),
  'sheets'=>fn($c,$p)=>$c['store']->sheets($p),
  'hardware'=>fn($c,$p)=>$c['store']->hardware($p),
  'estimate'=>fn($c,$p)=>$c['store']->estimate($p),
  'export'=>fn($c,$p)=>$c['store']->exportRevision($p),
  'calibration'=>fn($c,$p)=>$c['store']->calibration($p),
 ],
 'commands'=>[
  'import-project'=>fn($c,$b)=>$c['store']->importProject($b,$c['actor'],$c['now']),
  'resize-module'=>fn($c,$b)=>$c['store']->resizeModule($b,$c['actor'],$c['now']),
 ]];
