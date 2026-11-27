import { mkdir } from "node:fs/promises";
import { dirToPascalCase, getComment, MessageDirection, toPascalCase, type LanguageGenerator, type MessageSchema } from "../Language";
import { join } from "node:path";

export class CSGen implements LanguageGenerator {
    outputDir = "OTDSocket/Protocol"
    namespace = "OTDSocket.Protocol"
    commentChar = "//"

    directionImport(direction: MessageDirection): string {
        if (direction == MessageDirection.SERVERBOUND)
            return "ServerBoundMessage"
        return "ClientBoundMessage"
    }

    directionFolder(direction: MessageDirection): string {
        if (direction == MessageDirection.SERVERBOUND)
            return "ServerBound"
        return "ClientBound"
    }

    schema(schema: MessageSchema): string {

        return [
            `namespace ${this.namespace}.${dirToPascalCase(schema.direction)};`,
            `public sealed record ${toPascalCase(schema.name)}(`,
            Object.entries(schema.fields)
                .map(([name, type]) => `    ${this.mapType(type)} ${toPascalCase(name)}`)
                .join(",\n"),
            `) : ${this.directionImport(schema.direction)};`
        ].join("\n");
    }

    events(direction: MessageDirection, schemas: MessageSchema[]): [string, string] {
        const className = dirToPascalCase(direction) + "Events";

        const messageImports = schemas.map(schema =>
            `using ${this.namespace}.${dirToPascalCase(schema.direction)};`
        );

        return [[
            ...messageImports,
            `namespace ${this.namespace};`,
            `public sealed class ${className}`,
            `{`,
            ...schemas.map(schema =>
                `    public event Action<${toPascalCase(schema.name)}> ${toPascalCase(schema.name)};`
            ),
            ``,
            `    ${this.dispatch(direction, schemas)}`,
            `}`
        ].join("\n"), className];
    }

    dispatch(direction: MessageDirection, schemas: MessageSchema[]): string {
        return [
            `public void Dispatch(${dirToPascalCase(direction)}Message message)`,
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

    messages(direction: MessageDirection, schemas: MessageSchema[]): string {
        return [
            `using System.Text.Json.Serialization;`,
            `namespace ${this.namespace}.${dirToPascalCase(direction)};`,
            `[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]`,
            ...schemas.map(schema =>
                `[JsonDerivedType(typeof(${toPascalCase(schema.name)}), "${schema.name}")]`
            ),
            `public abstract record ${dirToPascalCase(direction)}Message;`
        ].join("\n");
    }

    mapType(type: string): string {
        switch (type) {
            case "number": return "double";
            case "integer": return "int";
            case "long": return "long";
            case "boolean": return "bool";
            default: throw new Error(`Unknown type: ${type}`);
        }
    }

    
    async write(schema: MessageSchema, directory: string) {
        const name = toPascalCase(schema.name);
    
        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.cs`),
            getComment(this.commentChar) + this.schema(schema)
        );
    }
    
    async writeMessages(direction: MessageDirection, schemas: MessageSchema[], directory: string) {
        const name = dirToPascalCase(direction) + "Message";
    
        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.cs`),
            getComment(this.commentChar) + this.messages(direction, schemas)
        );
    }
    
    async writeEvents(direction: MessageDirection, schemas: MessageSchema[], directory: string) {
        await mkdir(directory, { recursive: true });
        const events = await this.events(direction, schemas);
        await Bun.write(
            join(directory, `${events[1]}.cs`),
            getComment(this.commentChar) + events[0]
        );
    }
}