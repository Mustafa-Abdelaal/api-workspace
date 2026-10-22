<?php

// Success-check facts for `/ux-audit tasks` (task-bank.md). Dev DB only. Run from the repo root after the testers:
//   docker compose exec -T app php artisan tinker --execute="$(sed 1d .claude/skills/ux-audit/tasks/check-results.php)"
// Prints, per tester, the state each core job's success check reads. The mock API's log covers the rest.

use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\EnvironmentAuthConfig;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\ProjectVariable;
use App\Models\ScenarioRun;
use App\Models\ScenarioSuite;
use App\Models\User;
use App\Models\VariableOverride;

$line = fn (string $label, $value) => print('  '.str_pad($label, 22).json_encode($value, JSON_UNESCAPED_SLASHES).PHP_EOL);

foreach (['switcher', 'newdev', 'qa', 'keys'] as $key) {
    $tester = User::where('email', "tb.$key@example.com")->first();
    $project = Project::where('name', 'Bookshop')
        ->whereHas('members', fn ($q) => $q->where('user_id', $tester->id))->latest()->first();
    echo "== $key  (project {$project->id})", PHP_EOL;

    $endpoints = Endpoint::where('project_id', $project->id)->with(['folder', 'resource'])->orderBy('created_at')->get();
    $names = $endpoints->pluck('name', 'id');
    $line('endpoints', $endpoints->map(fn ($e) => [$e->name, $e->method->value, $e->path, $e->folder?->name,
        $e->auth_type?->value, $e->resource?->name, $e->response_shape?->value, $e->chain_rules, $e->created_at->toTimeString()])->all());
    $line('resources', $project->resources()->with('fields')->get()
        ->map(fn ($r) => [$r->name, $r->fields->pluck('name')->all()])->all());
    $line('folders', $project->folders()->pluck('name')->all());
    $line('examples', EndpointExample::whereIn('endpoint_id', $endpoints->pluck('id'))->where('generated', false)
        ->get()->map(fn ($x) => [$names[$x->endpoint_id], $x->name, $x->response_status_code])->all());
    $line('project auth', [$project->default_auth_type, $project->default_auth_config]);
    $line('default headers', $project->defaultHeaders()->get(['key', 'value'])->toArray());
    $line('project variables', ProjectVariable::where('project_id', $project->id)->pluck('value', 'key')->all());
    $line('env variables', $project->environments()->with('variables')->get()
        ->mapWithKeys(fn ($env) => [$env->name => $env->variables->pluck('value', 'key')->all()])->all());
    $line('overrides', VariableOverride::where('project_id', $project->id)->where('user_id', $tester->id)->with('environment')
        ->get()->map(fn ($o) => [$o->environment?->name ?? 'all', $o->key, $o->value])->all());
    $line('login automation', EnvironmentAuthConfig::whereIn('environment_id', $project->environments()->pluck('id'))
        ->with('environment')->get()->map(fn ($c) => [$c->environment->name, $c->login_endpoint_id ? 'endpoint' : null,
            $c->token_path, $c->token_variable_key])->all());
    $line('members', ProjectMember::where('project_id', $project->id)->with('user')->get()
        ->map(fn ($m) => [$m->user->email, $m->role->value, $m->canEdit()])->all());
    $line('workflows', ScenarioSuite::where('project_id', $project->id)->with('steps')->get()
        ->map(fn ($s) => [$s->name, 'threads '.$s->thread_count, $s->steps->map(fn ($st) => [$st->label,
            ($st->endpoint_id ? $names[$st->endpoint_id] : 'custom'), $st->method->value, $st->url, $st->thread_count, $st->extract,
            $st->auth_type?->value, $st->auth_config, $st->headers])->all()])->all());
    $line('runs by tester', ScenarioRun::whereIn('scenario_suite_id', ScenarioSuite::where('project_id', $project->id)->pluck('id'))
        ->where('created_by', $tester->id)->with('suite')->get()->map(fn ($r) => [$r->suite->name, $r->passed,
            collect($r->steps)->map(fn ($s) => [$s['label'] ?? null, collect($s['threads'] ?? [])->pluck('responseStatus')->all()])->all()])->all());
    $line('other projects', Project::where('created_by', $tester->id)->where('name', '!=', 'Bookshop')
        ->get(['name', 'base_url', 'created_at'])->toArray());
}
