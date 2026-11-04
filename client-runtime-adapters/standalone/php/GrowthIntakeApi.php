<?php
declare(strict_types=1);
namespace Alma\Api;

/** Kit routes for standalone intake on PHP (installed as almachaab-app/src/Api/GrowthIntakeApi.php):
 * GET/POST /api/admin/intake, GET /api/intake/form, POST /api/intake/submit — the same paths and pages as the Node kit. */
final class GrowthIntakeApi {
 private static function load():void{require_once ALMA_APP_DIR.'/src/Growth/Intake.php';}
 public static function admin():never{self::load();$r=\Alma\Growth\IntakeHttp::request();$d=\Alma\Growth\IntakeHttp::deps();
  \Alma\Growth\IntakeHttp::send($r['method']==='POST'?\Alma\Growth\IntakeHttp::adminPost($r,$d):\Alma\Growth\IntakeHttp::adminGet($r,$d));}
 public static function form():never{self::load();\Alma\Growth\IntakeHttp::send(\Alma\Growth\IntakeHttp::form(\Alma\Growth\IntakeHttp::request(),\Alma\Growth\IntakeHttp::deps()));}
 public static function submit():never{self::load();\Alma\Growth\IntakeHttp::send(\Alma\Growth\IntakeHttp::submit(\Alma\Growth\IntakeHttp::request(),\Alma\Growth\IntakeHttp::deps()));}
}
