
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import {
    catToPascalCase,
    getComment,
    SchemaCategory,
    toPascalCase,
    type LanguageGenerator,
    type MessageSchema,
    type SchemaType
} from "../Language";

export class TSGen implements LanguageGenerator {
    outputDir = "sdks/typescript/src/protocol";
    commentChar = "//";

    categoryFolder(category: SchemaCategory): string {
        return category;
    }
    categoryImport(category: SchemaCategory): string | null {
        if (category === SchemaCategory.COMMON)
            return null;

        return `${catToPascalCase(category)}Message`;
    }

    collectReferences(type: SchemaType): Set<string> {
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
            return this.collectReferences(type.array);

        if ("map" in type)
            return this.collectReferences(type.map);

        throw new Error(`Unknown type: ${JSON.stringify(type)}`);
    }

    schema(schema: MessageSchema, imports: MessageSchema[]): string {
        const name = toPascalCase(schema.name);
        const isMessage = schema.category !== SchemaCategory.COMMON;

        const references = new Set<string>();

        for (const field of Object.values(schema.fields)) {
            for (const reference of this.collectReferences(field))
                references.add(reference);
        }

        const schemaImports = imports
            .filter(dependency => references.has(dependency.name))
            .map(dependency => {
                const path = dependency.category === SchemaCategory.COMMON
                    ? schema.category === SchemaCategory.COMMON
                        ? `./${toPascalCase(dependency.name)}`
                        : `../common/${toPascalCase(dependency.name)}`
                    : `./${toPascalCase(dependency.name)}`;

                return `import type { ${toPascalCase(dependency.name)} } from "${path}";`;
            });

        const fields = Object.entries(schema.fields)
            .map(([field, type]) =>
                `    ${field}: ${this.mapType(type)};`
            );

        if (isMessage)
            fields.unshift(`    type: "${schema.name}";`);

        return [
            ...schemaImports,
            schemaImports.length > 0 ? "" : undefined,
            `export interface ${name} {`,
            ...fields,
            `}`
        ].filter(line => line !== undefined).join("\n");
    }

    messages(category: SchemaCategory, schemas: MessageSchema[]): string {
        const name = `${catToPascalCase(category)}Message`;

        const imports = schemas.map(schema =>
            `import type { ${toPascalCase(schema.name)} } from "./${toPascalCase(schema.name)}";`
        );

        const types = schemas.length > 0
            ? schemas.map(schema => toPascalCase(schema.name)).join(" | ")
            : "never";

        return [
            ...imports,
            "",
            `export type ${name} = ${types};`
        ].join("\n");
    }

    events(category: SchemaCategory, schemas: MessageSchema[]): [string, string] {
        const className = `${catToPascalCase(category)}Events`;
        const messageName = `${catToPascalCase(category)}Message`;

        const imports = [
            `import type { ${messageName} } from "./${messageName}";`,
            ...schemas.map(schema =>
                `import type { ${toPascalCase(schema.name)} } from "./${toPascalCase(schema.name)}";`
            )
        ];

        const handlers = schemas.map(schema =>
            `    ${schema.name}?: (message: ${toPascalCase(schema.name)}) => void;`
        );

        return [[
            ...imports,
            "",
            `export class ${className} {`,
            ...handlers,
            "",
            this.dispatch(category, schemas),
            `}`
        ].join("\n"), className];
    }

    dispatch(category: SchemaCategory, schemas: MessageSchema[]): string {
        return [
            `dispatch(message: ${catToPascalCase(category)}Message): void {`,
            `    switch (message.type) {`,
            ...schemas.map(schema => [
                `        case "${schema.name}":`,
                `            this.${schema.name}?.(message);`,
                `            break;`
            ].join("\n")),
            `    }`,
            `}`
        ].join("\n");
    }

    mapType(type: SchemaType): string {
        if (typeof type !== "string") {
            if ("array" in type)
                return `${this.mapType(type.array)}[]`;

            if ("map" in type)
                return `Record<string, ${this.mapType(type.map)}>`;

            throw new Error(`Unknown type: ${JSON.stringify(type)}`);
        }

        switch (type) {
            case "number":
            case "integer":
            case "long":
                return "number";

            case "boolean":
                return "boolean";

            case "string":
                return "string";

            default:
                return toPascalCase(type);
        }
    }

    async write(
        schema: MessageSchema,
        directory: string,
        imports: MessageSchema[]
    ) {
        const name = toPascalCase(schema.name);

        await mkdir(directory, { recursive: true });

        await Bun.write(
            join(directory, `${name}.ts`),
            getComment(this.commentChar) + this.schema(schema, imports)
        );
    }

    async writeMessages(
        category: SchemaCategory,
        schemas: MessageSchema[],
        directory: string
    ) {
        const name = `${catToPascalCase(category)}Message`;

        await mkdir(directory, { recursive: true });

        await Bun.write(
            join(directory, `${name}.ts`),
            getComment(this.commentChar) + this.messages(category, schemas)
        );
    }

    async writeEvents(
        category: SchemaCategory,
        schemas: MessageSchema[],
        directory: string
    ) {
        await mkdir(directory, { recursive: true });

        const [content, name] = this.events(category, schemas);

        await Bun.write(
            join(directory, `${name}.ts`),
            getComment(this.commentChar) + content
        );
    }
}
