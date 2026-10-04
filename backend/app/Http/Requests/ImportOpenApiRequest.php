<?php

namespace App\Http\Requests;

use App\DataTransferObjects\OpenApiImportDTO;
use Illuminate\Foundation\Http\FormRequest;

/** The file import body: the push's wrapper (ADR 028 §1). A bare OpenAPI file is wrapped as
 *  `{ spec }` by the Import dialog before it is sent. */
class ImportOpenApiRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return OpenApiImportDTO::rules();
    }

    public function messages(): array
    {
        return [
            'environment.prohibited' => 'Only the integration push takes an environment.',
        ];
    }
}
