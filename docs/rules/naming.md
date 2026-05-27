# Naming Rules

| Concept      | Convention                |
|--------------|---------------------------|
| Controller   | `[Domain]Controller`      |
| Form Request | `[Action][Domain]Request` |
| Resource     | `[Domain]Resource`        |
| Service      | `[Domain]Service`         |
| Action       | `[Action][Domain]Action`  |
| Model        | Singular PascalCase       |
| Enum         | PascalCase                |

---

# DTO Naming

| Domain           | DTO               |
|------------------|-------------------|
| Project          | ProjectDTO        |
| Endpoint         | EndpointDTO       |
| Resource         | ResourceDTO       |
| RequestDTO model | EndpointSchemaDTO |

---

# Abbreviation Casing

Multi-letter abbreviations are fully uppercase.

Correct:
- DTO
- API
- URL
- HTTP
- ID

Examples:

```text
RequestDTO
StoreRequestDTORequest
requestDTO()
````

Forbidden:

```text
RequestDto
requestDto()
```

---

# Variable Naming

Injected dependency variable names must mirror class names in camelCase.

Correct:

```php
private readonly EndpointService $endpointService
```

Wrong:

```php
private readonly EndpointService $endpoints
```

````