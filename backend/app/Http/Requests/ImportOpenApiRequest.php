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
        $rules = OpenApiImportDTO::rules();

        // The same rules, keyed here so the API document carries each field's example.
        return [
            ...$rules,
            /** @example false */
            'dry_run' => $rules['dry_run'],
            /** @example false */
            'override' => $rules['override'],
            /** @example null */
            'environment' => $rules['environment'],
            /** @example {"generator":"dedoc/scramble","commit":"4f2a9c1"} */
            'source' => $rules['source'],
            /** @example {"openapi":"3.1.0","info":{"title":"Orders API","version":"1.0.0"},"paths":{"/orders":{"get":{"summary":"List orders","responses":{"200":{"description":"The shop's orders.","content":{"application/json":{"example":{"data":[{"id":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y","status":"paid"}]}}}}}}}}} */
            'spec' => $rules['spec'],
        ];
    }

    public function messages(): array
    {
        return [
            'environment.prohibited' => 'Only the integration push takes an environment.',
        ];
    }
}
