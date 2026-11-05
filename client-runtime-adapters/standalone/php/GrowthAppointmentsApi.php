<?php
declare(strict_types=1);
namespace Alma\Api;

/** Kit routes for standalone appointments on PHP (installed as almachaab-app/src/Api/GrowthAppointmentsApi.php):
 * GET/POST /api/admin/appointments, GET /api/appointments, POST /api/appointments/book — the same paths and pages as Node. */
final class GrowthAppointmentsApi {
 private static function load():void{require_once ALMA_APP_DIR.'/src/Growth/Appointments.php';}
 public static function admin():never{self::load();$r=\Alma\Growth\AppointmentsHttp::request();$d=\Alma\Growth\AppointmentsHttp::deps();
  \Alma\Growth\AppointmentsHttp::send($r['method']==='POST'?\Alma\Growth\AppointmentsHttp::adminPost($r,$d):\Alma\Growth\AppointmentsHttp::adminGet($r,$d));}
 public static function catalogue():never{self::load();\Alma\Growth\AppointmentsHttp::send(\Alma\Growth\AppointmentsHttp::catalogue(\Alma\Growth\AppointmentsHttp::request(),\Alma\Growth\AppointmentsHttp::deps()));}
 public static function book():never{self::load();\Alma\Growth\AppointmentsHttp::send(\Alma\Growth\AppointmentsHttp::book(\Alma\Growth\AppointmentsHttp::request(),\Alma\Growth\AppointmentsHttp::deps()));}
}
