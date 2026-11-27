import { join } from "node:path";
import {
    SchemaCategory,
    type LanguageGenerator,
    type MessageSchema,
    type SchemaType
} from "./Language";
import { CSGen } from "./languages/CSGen";
import { KotlinGen } from "./languages/KotlinGen";
import { TSGen } from "./languages/TSGen";

const languages: LanguageGenerator[] = [
    new KotlinGen(),
    new CSGen(),
    new TSGen(),
];

const categories = [
    SchemaCategory.COMMON,
    SchemaCategory.CLIENTBOUND,
    SchemaCategory.SERVERBOUND
];

const schemas = new Map<SchemaCategory, MessageSchema[]>(
    categories.map(category => [category, []])
);

const schemaLookup = new Map<string, MessageSchema>();

for (const category of categories) {
    const files = new Bun.Glob(`schema/${category}/*.json`);

    for await (const path of files.scan(".")) {
        const schema = await Bun.file(path).json() as MessageSchema;

        if (schemaLookup.has(schema.name))
            throw new Error(`Duplicate schema name: ${schema.name}`);

        schema.category = category;
        schemas.get(category)!.push(schema);
        schemaLookup.set(schema.name, schema);
    }
}

function collectReferences(type: SchemaType): Set<string> {
    if (typeof type === "string") {
        switch (type) {
            case "number":
            case "integer":
            case "long":
            case "boolean":
            case "string":
                return new Set();

            default:
                return new Set([type]);
        }
    }

    if ("array" in type)
        return collectReferences(type.array);

    if ("map" in type)
        return collectReferences(type.map);

    throw new Error(`Unknown schema type: ${JSON.stringify(type)}`);
}

function resolveReferences(schema: MessageSchema): MessageSchema[] {
    const resolved = new Set<string>();

    function visit(current: MessageSchema) {
        for (const field of Object.values(current.fields)) {
            for (const reference of collectReferences(field)) {
                if (resolved.has(reference))
                    continue;

                const dependency = schemaLookup.get(reference);

                if (!dependency) {
                    throw new Error(
                        `Unknown schema reference "${reference}" in "${current.name}"`
                    );
                }

                resolved.add(reference);
                visit(dependency);
            }
        }
    }

    visit(schema);

    return [...resolved].map(name => schemaLookup.get(name)!);
}

for (const language of languages) {
    const dir = join(import.meta.dir, "../../", language.outputDir);

    for (const category of categories) {
        const messages = schemas.get(category)!;

        const catDir = join(dir, language.categoryFolder(category));
        
        for (const schema of messages) {
            const dependencies = resolveReferences(schema)
                .filter(dependency =>
                    dependency.category === SchemaCategory.COMMON
                );

            await language.write(
                schema,
                catDir,
                dependencies
            );
        }

        if (category !== SchemaCategory.COMMON) {
            await language.writeMessages(category, messages, catDir);
            await language.writeEvents(category, messages, catDir);
        }
    }
}
