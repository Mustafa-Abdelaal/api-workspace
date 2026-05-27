<?php

namespace App\Enums;

enum FieldType: string
{
    case String = 'string';
    case Integer = 'integer';
    case Number = 'number';
    case Boolean = 'boolean';
    case ArrayType = 'array';
    case ObjectType = 'object';
    case Enum = 'enum';
}
