| Case | Postboy masking today | gitleaks (all rules) | secretlint recommend |
|:--|:--|:--|:--|
| access_token field (control) | masked | generic-api-key | **missed** |
| refreshToken camelCase (control) | masked | generic-api-key | **missed** |
| AWS STS: AccessKeyId | **missed** | aws-access-token | **missed** |
| AWS STS: SecretAccessKey | **missed** | generic-api-key | aws |
| AWS STS: SessionToken | masked | generic-api-key | **missed** |
| JWT under "jwt" | **missed** | jwt | **missed** |
| GitHub PAT under "key" | **missed** | github-pat | github |
| Stripe live key under "secret_key" | **missed** | stripe-access-token | stripe |
| Slack bot token under "value" | **missed** | slack-bot-token | slack |
| Slack webhook URL | **missed** | slack-webhook-url | slack |
| DB URL with password | **missed** | **missed** | database-connection-string |
| RSA private key under "private_key" | **missed** | private-key | privatekey |
| SendGrid key under "credential" | **missed** | sendgrid-api-token | sendgrid |
| OpenAI key in "config.llm" | **missed** | openai-api-key | openai |
| Opaque token under "sid" | **missed** | **missed** | **missed** |
| Bearer token the response returns in a headers object | **missed** | **missed** | **missed** |
| token= in a plain-text body | **missed** | generic-api-key | **missed** |
postboy: caught 3/17 secrets; false alarms on 20/200 benign bodies
gitleaks: caught 14/17 secrets; false alarms on 50/200 benign bodies
gitleaksNoGeneric: caught 9/17 secrets; false alarms on 0/200 benign bodies
secretlint: caught 9/17 secrets; false alarms on 0/200 benign bodies
postboy+gitleaks: caught 14/17; false alarms 70/200
false alarms by kind: {
  'gitleaks: pagination cursors generic-api-key': 30,
  'gitleaks: public ids and keys generic-api-key': 20,
  'postboy: already masked or templated ': 20
}
personal data: [
  'email and phone: postboy kept, gitleaks none, secretlint none',
  'card number (Luhn-valid test card): postboy kept, gitleaks none, secretlint none',
  'national id style number: postboy kept, gitleaks none, secretlint none'
]
postboy changed benign bodies only where: [ 'already masked or templated' ]
postboy+gitleaksNoGeneric+secretlint 14/17 benign changed 0
postboy+gitleaksNoGeneric 12 missed: [
  'Opaque token under "sid"',
  'Bearer token the response returns in a headers object',
  'token= in a plain-text body'
]
