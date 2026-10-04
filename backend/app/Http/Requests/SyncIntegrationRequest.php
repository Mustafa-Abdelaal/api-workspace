<?php

namespace App\Http\Requests;

use App\DataTransferObjects\OpenApiImportDTO;
use Illuminate\Foundation\Http\FormRequest;

/** The push body (wire contract, `docs/source-sync.md` §4). Authorization is the integration token,
 *  checked by `AuthenticateIntegration` before this runs. */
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
}
