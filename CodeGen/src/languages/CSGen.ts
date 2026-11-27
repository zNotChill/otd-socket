import { mkdir } from "node:fs/promises";
import { catToPascalCase, getComment, MessageDirection, SchemaCategory, toPascalCase, type LanguageGenerator, type MessageSchema, type SchemaType } from "../Language";
import { join } from "node:path";

export class CSGen implements LanguageGenerator {
    outputDir = "OTDSocket/Protocol"
    namespace = "OTDSocket.Protocol"
    commentChar = "//"

    categoryImport(category: SchemaCategory): string | null {
        if (category == SchemaCategory.SERVERBOUND)
            return "ServerBoundMessage"
        if (category == SchemaCategory.COMMON)
            return null
        return "ClientBoundMessage"
    }

    categoryFolder(category: SchemaCategory): string {
        if (category == SchemaCategory.SERVERBOUND)
            return "ServerBound"
        if (category == SchemaCategory.CLIENTBOUND)
            return "ClientBound"
        return "Common"
    }

    schema(schema: MessageSchema, imports: MessageSchema[]): string {
        const name = toPascalCase(schema.name);

        const fields = Object.entries(schema.fields)
            .map(([name, type]) => `    ${this.mapType(type)} ${toPascalCase(name)}`)
            .join(",\n")

        const directionImport = this.categoryImport(schema.category);

        return [
            imports.length > 0 ? `using ${this.namespace}.${catToPascalCase(SchemaCategory.COMMON)};` : "",
            `namespace ${this.namespace}.${catToPascalCase(schema.category)};`,
            `public sealed record ${name}(`,
            fields,
            `)` + (directionImport ? ` : ${directionImport}` : "") + ";"
        ].join("\n");
    }

    events(category: SchemaCategory, schemas: MessageSchema[]): [string, string] {
        const className = catToPascalCase(category) + "Events";
        return [[
            `namespace ${this.namespace}.${catToPascalCase(category)};`,
            `public sealed class ${className}`,
            `{`,
            schemas.map(schema =>
                `    public event Action<${toPascalCase(schema.name)}> ${toPascalCase(schema.name)};`
            ).join("\n"),
            ``,
            `    ${this.dispatch(category, schemas)}`,
            `}`
        ].join("\n"), className];
    }

    dispatch(category: SchemaCategory, schemas: MessageSchema[]): string {
        return [
            `public void Dispatch(${catToPascalCase(category)}Message message)`,
            `    {`,
            `        switch (message)`,
            `        {`,
            ...schemas.map(schema => [
                `            case ${toPascalCase(schema.name)} value:`,
                `                ${toPascalCase(schema.name)}?.Invoke(value);`,
                `                break;`
            ].join("\n")),
            `        }`,
            `    }`
        ].join("\n");
    }

    messages(category: SchemaCategory, schemas: MessageSchema[]): string {
        return [
            `using System.Text.Json.Serialization;`,
            `namespace ${this.namespace}.${catToPascalCase(category)};`,
            `[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]`,
            ...schemas.map(schema =>
                `[JsonDerivedType(typeof(${toPascalCase(schema.name)}), "${schema.name}")]`
            ),
            `public abstract record ${catToPascalCase(category)}Message;`
        ].join("\n");
    }

    mapType(type: SchemaType): string {
        if (typeof type !== "string") {
            if ("array" in type)
                return `List<${this.mapType(type.array)}>`;

            if ("map" in type)
                return `Dictionary<string, ${this.mapType(type.map)}>`;

            throw new Error(`Unknown type: ${JSON.stringify(type)}`);
        }

        switch (type) {
            case "number": return "double";
            case "integer": return "int";
            case "long": return "long";
            case "boolean": return "bool";
            case "string": return "string";
            default: return toPascalCase(type);
        }
    }
    
    async write(schema: MessageSchema, directory: string, imports: MessageSchema[]) {
        const name = toPascalCase(schema.name);
    
        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.cs`),
            getComment(this.commentChar) + this.schema(schema, imports)
        );
    }
    
    async writeMessages(category: SchemaCategory, schemas: MessageSchema[], directory: string) {
        const name = catToPascalCase(category) + "Message";
    
        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.cs`),
            getComment(this.commentChar) + this.messages(category, schemas)
        );
    }
    
    async writeEvents(category: SchemaCategory, schemas: MessageSchema[], directory: string) {
        await mkdir(directory, { recursive: true });
        const events = await this.events(category, schemas);
        await Bun.write(
            join(directory, `${events[1]}.cs`),
            getComment(this.commentChar) + events[0]
        );
    }
}