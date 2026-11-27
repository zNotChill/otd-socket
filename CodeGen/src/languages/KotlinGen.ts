import { join } from "node:path";
import { catToPascalCase as catToPascalCase, getComment, MessageDirection, opposite, SchemaCategory, toPascalCase, type LanguageGenerator, type MessageSchema, type SchemaType } from "../Language";
import { mkdir } from "node:fs/promises";

export class KotlinGen implements LanguageGenerator {
    outputDir = "sdks/otdsocket-kotlin/protocol/src/commonMain/kotlin/me/znotchill/otdsocket/protocol"
    package = "me.znotchill.otdsocket.protocol"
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
            return "serverbound"
        if (category == SchemaCategory.CLIENTBOUND)
            return "clientbound"
        return "common"
    }
    schema(schema: MessageSchema, imports: MessageSchema[]): string {
        const name = toPascalCase(schema.name);

        const fields = Object.entries(schema.fields)
            .map(([name, type]) => `val ${name}: ${this.mapType(type)}`)
            .join(",\n    ");

        const directionImport = this.categoryImport(schema.category);

        const isEmpty = Object.keys(schema.fields).length === 0;
        const declaration = isEmpty ? "data object" : "data class";
        const inheritance = (directionImport ? ` : ${directionImport}` : "")

        return [
            `package ${this.package}.${this.categoryFolder(schema.category)}`,
            `import kotlinx.serialization.Serializable`,
            `import kotlinx.serialization.SerialName`,
            imports.map((iSchema) =>
                `import ${this.package}.${iSchema.category}.${toPascalCase(iSchema.name)}`
            ),
            `@Serializable`,
            `@SerialName("${schema.name}")`,
            isEmpty
                ? `${declaration} ${name}${inheritance}`
                : `${declaration} ${name}(\n    ${fields}\n)${inheritance}`,
        ].join("\n");
    }

    events(category: SchemaCategory, schemas: MessageSchema[]): [string, string] {
        let className = catToPascalCase(category) + "Events";
        
        const schemaImports = schemas.map((schema) => {
            return `import ${this.package}.${schema.category}.${toPascalCase(schema.name)}`;
        });

        return [[
            `package ${this.package}.${this.categoryFolder(category)}`,
            schemaImports.join("\n"),
            `import ${this.package}.${category}.${catToPascalCase(category)}Message`,
            `class ${className} {`,
            schemas.map(schema =>
                `    var ${schema.name}: ((${toPascalCase(schema.name)}) -> Unit)? = null`
            ).join("\n"),

            "    " + this.dispatch(category, schemas),
            `}`
        ].join("\n"), className];
    }

    dispatch(category: SchemaCategory, schemas: MessageSchema[]): string {
        return [
            `fun dispatch(message: ${catToPascalCase(category)}Message) {`,
            `        when (message) {`,
            schemas.map((schema) => 
                `            is ${toPascalCase(schema.name)} -> ${schema.name}?.invoke(message)`
            ).join("\n"),
            `        }`,
            `    }`
        ].join("\n")
    }

    messages(category: SchemaCategory, schemas: MessageSchema[]): string {
        return [
            `package ${this.package}.${category}`,
            `import kotlinx.serialization.Serializable`,
            `@Serializable`,
            `sealed interface ${catToPascalCase(category)}Message`
        ].join("\n")
    }

    mapType(type: SchemaType): string {
        if (typeof type !== "string") {
            if ("array" in type)
                return `List<${this.mapType(type.array)}>`;

            if ("map" in type)
                return `Map<String, ${this.mapType(type.map)}>`;

            throw new Error(`Unknown type: ${JSON.stringify(type)}`);
        }

        switch (type) {
            case "number": return "Double";
            case "integer": return "Int";
            case "long": return "Long";
            case "boolean": return "Boolean";
            case "string": return "String";
            default: return toPascalCase(type);
        }
    }

    async write(schema: MessageSchema, directory: string, imports: MessageSchema[]) {
        const name = toPascalCase(schema.name);

        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.kt`),
            getComment(this.commentChar) + this.schema(schema, imports)
        );
    }

    async writeMessages(category: SchemaCategory, schemas: MessageSchema[], directory: string) {
        const name = catToPascalCase(category) + "Message";

        await mkdir(directory, { recursive: true });
        await Bun.write(
            join(directory, `${name}.kt`),
            getComment(this.commentChar) + this.messages(category, schemas)
        );
    }

    async writeEvents(category: SchemaCategory, schemas: MessageSchema[], directory: string) {
        await mkdir(directory, { recursive: true });
        const events = await this.events(category, schemas);
        await Bun.write(
            join(directory, `${events[1]}.kt`),
            getComment(this.commentChar) + events[0]
        );
    }
}