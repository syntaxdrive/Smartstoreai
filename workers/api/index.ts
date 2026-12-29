/// <reference types="@cloudflare/workers-types" />

import { httpServerHandler } from 'cloudflare:node';
import { createServer } from 'node:http';
import { createApiApp } from '../../server/app.ts';

const port = 8787;
const server = createServer(createApiApp());
server.listen(port);

export default httpServerHandler({ port });
