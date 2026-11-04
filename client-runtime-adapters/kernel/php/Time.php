<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Business-local time for the PHP client. Mirrors client-runtime-adapters/kernel/node/time.ts: DST-safe conversion between a
 * zone's wall clock and instants (UTC milliseconds), with the same "compatible" rule for skipped and repeated times. */
final class Time {
 private const DAY=86400000;
 private static array $zones=[];
 public static function validZone(mixed $zone):string{
  if(!is_string($zone)||strlen($zone)>64||$zone==='')V::bad('invalid_zone','A valid time zone is required.');
  try{self::zone($zone);}catch(\Throwable){V::bad('invalid_zone','A valid time zone is required.');}
  return $zone;
 }
 private static function zone(string $z):\DateTimeZone{if(!isset(self::$zones[$z])){$tz=new \DateTimeZone($z);if(count(self::$zones)<64)self::$zones[$z]=$tz;return $tz;}return self::$zones[$z];}
 /** Offset in milliseconds at an instant (whole seconds, as Intl reports it). */
 public static function offsetAt(string $zone,int $instant):int{$d=(new \DateTimeImmutable('@'.intdiv($instant-($instant%1000+1000)%1000,1000)))->setTimezone(self::zone($zone));return self::zone($zone)->getOffset($d)*1000;}
 public static function clockMinutes(mixed $v):int{return is_string($v)&&preg_match('/^([01]\d|2[0-3]):[0-5]\d$/',$v)===1?(int)substr($v,0,2)*60+(int)substr($v,3):-1;}
 /** Like Temporal "compatible": a skipped time moves forward, a repeated time takes the earlier instant. */
 public static function zonedInstant(string $zone,mixed $date,mixed $time):int{
  if(!V::isDate($date)||self::clockMinutes($time)<0)V::bad('invalid_time','A valid local date and time are required.');
  [$y,$m,$d]=array_map('intval',explode('-',$date));[$hh,$mm]=array_map('intval',explode(':',$time));$wall=gmmktime($hh,$mm,0,$m,$d,$y)*1000;
  $offsets=array_values(array_unique([self::offsetAt($zone,$wall-self::DAY),self::offsetAt($zone,$wall),self::offsetAt($zone,$wall+self::DAY)]));
  $matches=array_values(array_filter(array_map(fn($o)=>$wall-$o,$offsets),fn($i)=>$i+self::offsetAt($zone,$i)===$wall));sort($matches);
  return $matches?$matches[0]:$wall-self::offsetAt($zone,$wall-self::DAY);
 }
 public static function localParts(string $zone,int $instant):array{
  $wall=$instant+self::offsetAt($zone,$instant);$iso=V::isoMs($wall);
  return ['date'=>substr($iso,0,10),'time'=>substr($iso,11,5),'weekday'=>['sun','mon','tue','wed','thu','fri','sat'][(int)gmdate('w',intdiv($wall,1000))],'offsetMin'=>(int)round(($wall-$instant)/60000)];
 }
 public static function addDays(string $date,int $n):string{return substr(V::isoMs(V::stamp($date.'T00:00:00Z')+$n*self::DAY),0,10);}
 public static function weekdayOf(string $date):string{return ['sun','mon','tue','wed','thu','fri','sat'][(int)gmdate('w',intdiv(V::stamp($date.'T12:00:00Z'),1000))];}
}
