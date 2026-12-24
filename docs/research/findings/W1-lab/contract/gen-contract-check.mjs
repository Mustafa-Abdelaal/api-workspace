// W1 lab: emit one type assertion per field for every frontend interface X that has a backend schema XResource
// (or a hand-mapped name). tsc then reports each field the frontend reads that the API document lacks or types
// differently. Usage: node gen-contract-check.mjs <frontend/src/types dir> <api.d.ts> <out.ts>
import ts from 'typescript' // run from a folder with typescript installed
import fs from 'node:fs'
import path from 'node:path'

const [typesDir, apiDts, out] = process.argv.slice(2)
const api = fs.readFileSync(apiDts, 'utf8')
const schemaNames = new Set([...api.matchAll(/^ {8}([A-Za-z0-9_]+): \{/gm)].map((m) => m[1]))
const MAP = { AdminProject: 'AdminProjectResource', DTO: 'RequestDTOResource' }
const lines = [`import type { components } from '${apiDts.replace(/\.d\.ts$/, '')}'`, `type S = components['schemas']`]
let pairs = 0, fields = 0
for (const file of fs.readdirSync(typesDir).filter((f) => f.endsWith('.ts'))) {
  const src = ts.createSourceFile(file, fs.readFileSync(path.join(typesDir, file), 'utf8'), ts.ScriptTarget.Latest)
  for (const st of src.statements) {
    if (!ts.isInterfaceDeclaration(st)) continue
    const name = st.name.text
    const schema = MAP[name] ?? (schemaNames.has(name + 'Resource') ? name + 'Resource' : null)
    if (!schema || !schemaNames.has(schema)) continue
    pairs++
    const alias = `F_${name}`
    lines.push(`import type { ${name} as ${alias} } from '@/types/${file.replace(/\.ts$/, '')}'`)
    for (const m of st.members) {
      if (!ts.isPropertySignature(m) || !m.name || !ts.isIdentifier(m.name)) continue
      const k = m.name.text
      fields++
      // The API value must fit what the frontend declares it reads.
      lines.push(`export const ${name}__${k}: ${alias}['${k}'] = null as unknown as S['${schema}']['${k}']`)
    }
  }
}
fs.writeFileSync(out, lines.join('\n') + '\n')
console.log(`pairs=${pairs} fields=${fields} -> ${out}`)
