import type { IncomingMessage, ServerResponse } from 'http';

declare function handler(req: IncomingMessage, res: ServerResponse): unknown;

export default handler;
