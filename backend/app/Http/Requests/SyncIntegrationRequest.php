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
        return OpenApiImportDTO::pushRules();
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
