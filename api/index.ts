import type { IncomingMessage, ServerResponse } from 'http';
import appHandler from './_bundle.mjs';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return appHandler(req, res);
}
