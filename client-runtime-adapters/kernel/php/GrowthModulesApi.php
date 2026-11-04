<?php
declare(strict_types=1);
namespace Alma\Api;

/** Routes /api/admin/<id>, /api/<id> and /api/<id>/webhook to the installed Growth module packs (installed as almachaab-app/src/Api/GrowthModulesApi.php). */
final class GrowthModulesApi {
 public static function admin(string $id):never{\Alma\Growth\Route::admin($id);}
 public static function public(string $id):never{\Alma\Growth\Route::public($id);}
 /** Webhook lives in Route.php, so that file is loaded first. */
 public static function webhook(string $id):never{class_exists(\Alma\Growth\Route::class);\Alma\Growth\Webhook::handle($id,'POST');}
 public static function webhookGet(string $id):never{class_exists(\Alma\Growth\Route::class);\Alma\Growth\Webhook::handle($id,'GET');}
}
