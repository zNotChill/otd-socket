import { MessageDirection, type LanguageGenerator, type MessageSchema } from "./Language";
import { CSGen } from "./languages/CSGen";
import { KotlinGen } from "./languages/KotlinGen";
import { join } from "node:path";

const languages: LanguageGenerator[] = [
    new KotlinGen(),
    new CSGen(),
];

const schemas = new Map<MessageDirection, MessageSchema[]>([
    [MessageDirection.CLIENTBOUND, []],
    [MessageDirection.SERVERBOUND, []]
]);

for (const direction of Object.values(MessageDirection)) {
    const files = new Bun.Glob(`schema/${direction}/*.json`);

    for await (const path of files.scan(".")) {
        const schema = await Bun.file(path).json() as MessageSchema;

        schema.direction = direction;
        schemas.get(direction)!.push(schema);
    }
}

for (const language of languages) {
    const dir = join(import.meta.dir, "../../", language.outputDir);

    for (const direction of Object.values(MessageDirection)) {
        const currentSchemas = schemas.get(direction)!;

        for (const schema of currentSchemas) {
            await language.write(schema, join(dir, language.directionFolder(direction)));
        }

        await language.writeEvents(direction, currentSchemas, dir);
        await language.writeMessages(direction, currentSchemas, join(dir, language.directionFolder(direction)));
    }
}