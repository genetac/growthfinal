<?php
declare(strict_types=1);
namespace Alma\Api;

/** Routes /api/admin/<id> and /api/<id> to the installed Growth module packs (installed as almachaab-app/src/Api/GrowthModulesApi.php). */
final class GrowthModulesApi {
 public static function admin(string $id):never{\Alma\Growth\Route::admin($id);}
 public static function public(string $id):never{\Alma\Growth\Route::public($id);}
}
