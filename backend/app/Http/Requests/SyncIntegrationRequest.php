<?php

namespace App\Http\Requests;

use App\DataTransferObjects\OpenApiImportDTO;
use App\Models\IntegrationUserToken;
use App\Services\EnvironmentService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/** The push body (wire contract, `docs/source-sync.md` §4). Authorization is the sync code, checked
 *  by `AuthenticateIntegration` before this runs. Which environments a push may name depends on the
 *  kind of code (ADR 037 §2): a personal code only its member's `local`, the project code anything
 *  but `local`. */
class SyncIntegrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $rules = OpenApiImportDTO::pushRules();

        // The same rules, keyed here so the API document carries each field's example. `spec` is a
        // free-form object, so its example is a small hand-written document (one path, one 200).
        return [
            ...$rules,
            /** @example true */
            'dry_run' => $rules['dry_run'],
            /** @example false */
            'override' => $rules['override'],
            /** @example staging */
            'environment' => $rules['environment'],
            /** @example {"generator":"dedoc/scramble","commit":"4f2a9c1"} */
            'source' => $rules['source'],
            /** @example {"openapi":"3.1.0","info":{"title":"Orders API","version":"1.0.0"},"paths":{"/orders":{"get":{"summary":"List orders","responses":{"200":{"description":"The shop's orders.","content":{"application/json":{"example":{"data":[{"id":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y","status":"paid"}]}}}}}}}}} */
            'spec' => $rules['spec'],
            /** @example false */
            'allow_mass_delete' => $rules['allow_mass_delete'],
        ];
    }

    /** @return list<\Closure(Validator): void> */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $environment = $this->input('environment');
                $personal = $this->attributes->get('integrationUserToken') instanceof IntegrationUserToken;

                if ($personal && $environment !== null && $environment !== EnvironmentService::LOCAL_NAME) {
                    $validator->errors()->add('environment', 'A personal code pushes only to your local environment: send "environment": "local" or leave it out.');
                } elseif (! $personal && $environment === EnvironmentService::LOCAL_NAME) {
                    $validator->errors()->add('environment', 'The project code can\'t push to a local environment. Push with your personal code instead.');
                }
            },
        ];
    }
}
