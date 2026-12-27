// Run on the Sprite by `node up.js desk`. Prints a one-time ticket for the owner's desk.
import { makeTicket } from './keys.js';
console.log(makeTicket(process.env.DATA ?? '/home/sprite/data'));
