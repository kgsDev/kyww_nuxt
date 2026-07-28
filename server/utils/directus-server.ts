import {
    createDirectus,
    readItems,
    readSingleton,
    rest,
    staticToken,
} from '@directus/sdk';
import type { Schema } from '~/types/schema';
const directusUrl = process.env.DIRECTUS_URL as string;
const directusServer = createDirectus<Schema>(directusUrl)
    .with(rest())
    .with(staticToken(process.env.DIRECTUS_SERVER_TOKEN as string));
export { directusServer, readItems, readSingleton, createItem, updateItem, withToken };
