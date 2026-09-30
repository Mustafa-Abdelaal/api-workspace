<?php

namespace App\Http\Requests;

/** The file import into a new project: the import body plus the new project's name. */
class ImportOpenApiIntoNewProjectRequest extends ImportOpenApiRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'name' => ['required', 'string', 'max:255'],
        ];
    }
}
