// Vitest's jsdom environment replaces the global Uint8Array with jsdom's, so a Node Buffer
// (which the Stellar SDK produces when hashing and signing) fails `instanceof Uint8Array`
// in the SDK's own byte checks. A real browser has one realm, so this only matters under
// test: point the global back at Node's constructor.
const NodeUint8Array = Object.getPrototypeOf(Buffer.prototype).constructor as typeof Uint8Array;
Object.assign(globalThis, { Uint8Array: NodeUint8Array });

// Building, signing and decoding transactions under jsdom can take over a second when the
// suite runs in parallel; the default 1 s findBy* timeout made the transfer tests flaky.
import { configure } from '@testing-library/react';
configure({ asyncUtilTimeout: 5000 });
