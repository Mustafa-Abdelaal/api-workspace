<?php
// Runs Postboy's real OpenApiMapper (copied from backend/app at the pinned commit) on a spec file and
// prints the endpoints and Resources as JSON. Illuminate\Support\Str is shimmed: it only names endpoints.
namespace Illuminate\Support { if (!class_exists(Str::class)) { class Str { public static function singular($w){return rtrim($w,'s');} public static function plural($w){return $w.'s';} } } }
namespace {
spl_autoload_register(function ($c) {
    $base = $GLOBALS['argv'][1];
    if (str_starts_with($c, 'App\\')) { $f = $base.'/app/'.str_replace('\\','/',substr($c,4)).'.php'; if (is_file($f)) require $f; }
});
$spec = json_decode(shell_exec('python3 -c "import sys,yaml,json;print(json.dumps(yaml.safe_load(open(sys.argv[1]))))" '.escapeshellarg($argv[2])), true);
$plan = (new App\Services\SourceSync\OpenApiMapper())->map($spec);
$f = fn($x) => ['name'=>$x->name,'type'=>$x->type,'required'=>$x->required,'nullable'=>$x->nullable,'enum_values'=>$x->enumValues,'resource_key'=>$x->resourceKey,'description'=>$x->description,'enum_labels'=>$x->enumLabels,'example'=>$x->example];
echo json_encode([
  'endpoints' => array_map(fn($e) => ['key'=>$e->key,'request'=>array_map($f,$e->requestFields),'resource'=>$e->responseResourceKey,'inline'=>$e->inlineResponse? ['key'=>$e->inlineResponse->sourceKey,'fields'=>array_map($f,$e->inlineResponse->fields)]:null,'shape'=>$e->responseShape,'wrapped'=>$e->responseWrapped,'extra'=>array_map($f,$e->responseFields),'status'=>$e->successStatus,'query'=>$e->queryParamDocs], $plan->endpoints),
  'resources' => array_map(fn($r) => ['key'=>$r->sourceKey,'fields'=>array_map($f,$r->fields)], $plan->resources),
], JSON_PRETTY_PRINT);
}
