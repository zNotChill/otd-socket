import { join } from "node:path";
import { dirToPascalCase, getComment, MessageDirection, opposite, toPascalCase, type LanguageGenerator, type MessageSchema } from "../Language";
import { mkdir } from "node:fs/promises";

export class KotlinGen implements LanguageGenerator {
    outputDir = "sdks/otdsocket-kotlin/protocol/src/commonMain/kotlin/me/znotchill/otdsocket/protocol"
    package = "me.znotchill.otdsocket.protocol"
    commentChar = "//"

    directionImport(direction: MessageDirection): string {
        if (direction == MessageDirection.SERVERBOUND)
            return "ServerBoundMessage"
        return "ClientBoundMessage"
    }
    directionFolder(direction: MessageDirection): string {
        if (direction == MessageDirection.SERVERBOUND)
            return "serverbound"
        return "clientbound"
    }

    schema(schema: MessageSchema): string {
        const name = toPascalCase(schema.name);

        const fields = Object.entries(schema.fields)
            .map(([name, type]) => `val ${name}: ${this.mapType(type)}`)
            .join(",\n    ");

        const directionImport = this.directionImport(schema.direction);
        return [
            `package ${this.package}.${schema.direction}`,
            `import kotlinx.serialization.Serializable`,
            `import kotlinx.serialization.SerialName`,
            `@Serializable`,
            `@SerialName("${schema.name}")`,
            `data class ${name}(`,
            `   ${fields}`,
            `) : ${directionImport}`
        ].join("\n");
    }

    events(direction: MessageDirection, schemas: MessageSchema[]): [string, string] {
        let className = dirToPascalCase(direction) + "Events";
        
        const schemaImports = schemas.map((schema) => {
            return `import ${this.package}.${schema.direction}.${toPascalCase(schema.name)}`;
        });

        return [[
            `package ${this.package}`,
            schemaImports.join("\n"),
            `import ${this.package}.${direction}.${dirToPascalCase(direction)}Message`,
            `class ${className} {`,
            schemas.map((schema) => {
                return `    var ${schema.name}: ((${toPascalCase(schema.name)}) -> Unit)? = null`
            }),

            "    " + this.dispatch(direction, schemas),
            `}`
        ].join("\n"), className];
    }

    dispatch(direction: MessageDirection, schemas: MessageSchema[]): string {
        return [
            `fun dispatch(message: ${dirToPascalCase(direction)}Message) {`,
            `        when (message) {`,
            schemas.map((schema) => {
                return `            is ${toPascalCase(schema.name)} -> ${schema.name}?.invoke(message)`
            }),
            `        }`,
            `    }`
        ].join("\n")
    }

    messages(direction: MessageDirection, schemas: MessageSchema[]): string {
        return [
            `package ${this.package}.${direction}`,
            `import kotlinx.serialization.Serializable`,
            `@Serializable`,
            `sealed interface ${dirToPascalCase(direction)}Message`
        ].join("\n")
    }

    mapType(type: string): string {
        switch (type) {
            case "number": return "Double";
            case "integer": return "Int";
            case "long": return "Long";
            case "boolean": return "Boolean";
            default: throw new Error(`Unknown type: ${type}`);
        }
    }

    async write(schema: MessageSchema, directory: string) {
        const name = toPascalCase(schema.name);

        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.kt`),
            getComment(this.commentChar) + this.schema(schema)
        );
    }

    async writeMessages(direction: MessageDirection, schemas: MessageSchema[], directory: string) {
        const name = dirToPascalCase(direction) + "Message";

        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.kt`),
            getComment(this.commentChar) + this.messages(direction, schemas)
        );
    }

    async writeEvents(direction: MessageDirection, schemas: MessageSchema[], directory: string) {
        await mkdir(directory, { recursive: true });
        const events = await this.events(direction, schemas);
        await Bun.write(
            join(directory, `${events[1]}.kt`),
            getComment(this.commentChar) + events[0]
        );
    }
}