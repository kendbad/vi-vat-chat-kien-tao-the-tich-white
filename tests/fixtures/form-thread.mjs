// Use the shipped worker entry point; adapt only the Node message transport.
import {parentPort} from 'node:worker_threads';
globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
await import('../../web/worker.js');
parentPort.on('message',data=>self.onmessage({data}));
